"""The staff-only API behind the Admin section of the mobile app: dashboard, orders and products.

Only users with is_staff can use it; everyone else gets 403. It follows the same rules as the Django admin:
an order moves Confirmed > Shipped > Delivered (or is cancelled), Shipped needs a courier, and cancelling a
Confirmed order puts its items back in stock. The Django admin stays the place for everything else.
"""

from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.exceptions import ApiError
from catalog.models import Product, ProductVariant
from catalog.serializers import money

from .models import Order, Payment

# What an order can become next. Kept the same as the Django admin (orders/admin.py).
NEXT_STATUSES = {
    Order.Status.PENDING_PAYMENT: [Order.Status.CANCELLED],
    Order.Status.CONFIRMED: [Order.Status.SHIPPED, Order.Status.CANCELLED],
    Order.Status.SHIPPED: [Order.Status.DELIVERED, Order.Status.CANCELLED],
    Order.Status.DELIVERED: [],
    Order.Status.CANCELLED: [],
}
CANCELLED_BY_STAFF = 'Cancelled by admin'
LOW_STOCK = 5
PAGE_SIZE = 20


class IsStaff(BasePermission):
    message = 'Only staff can use this.'

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active and user.is_staff)


class StaffView(APIView):
    permission_classes = [IsAuthenticated, IsStaff]
    schema = None  # staff endpoints are left out of the public API docs page


def _page(request):
    try:
        offset = max(int(request.query_params.get('offset', 0)), 0)
    except ValueError:
        offset = 0
    return offset, offset + PAGE_SIZE


def _label(status):
    return dict(Order.Status.choices).get(status, status)


def _order_row(order):
    first = next(iter(order.items.all()), None)
    count = sum(i.quantity for i in order.items.all())
    return {
        'id': order.id,
        'order_number': order.order_number,
        'status': order.status,
        'status_label': _label(order.status),
        'total_amount': money(order.total_amount),
        'customer': order.recipient_name or order.user.name or order.user.email,
        'email': order.user.email,
        'summary': (first.product_name + (f' +{len(order.items.all()) - 1} more' if len(order.items.all()) > 1 else '')) if first else '',
        'item_count': count,
        'created_at': order.created_at.isoformat(),
    }


def _order_detail(order):
    data = _order_row(order)
    data.update({
        'phone': order.phone,
        'address': ', '.join(p for p in [order.address_line1, order.address_line2, order.landmark, order.city, order.state, order.pincode] if p),
        'courier_name': order.courier_name,
        'tracking_number': order.tracking_number,
        'coupon_code': order.coupon_code,
        'coupon_discount': money(order.coupon_discount),
        'bundle_discount': money(order.bundle_discount),
        'delivery_fee': money(order.delivery_fee),
        'items': [
            {
                'id': i.id, 'product_name': i.product_name, 'colour': i.colour, 'size': i.size, 'sku': i.sku,
                'quantity': i.quantity, 'price': money(i.price), 'image_url': i.image_url,
            }
            for i in order.items.all()
        ],
        'payments': [
            {'id': p.id, 'status': p.status, 'method': p.method, 'amount': money(p.amount), 'created_at': p.created_at.isoformat()}
            for p in order.payments.all()
        ],
        'events': [{'status': e.status, 'status_label': _label(e.status), 'changed_at': e.changed_at.isoformat(), 'note': e.note} for e in order.events.all()],
        'next_statuses': [{'value': s.value, 'label': s.label} for s in NEXT_STATUSES.get(order.status, [])],
    })
    return data


def _orders():
    return Order.objects.select_related('user').prefetch_related('items', 'payments', 'events')


class StaffDashboardView(StaffView):
    def get(self, request):
        today = timezone.localdate()
        placed = Order.objects.exclude(status=Order.Status.PENDING_PAYMENT).filter(created_at__date=today)
        sales = placed.exclude(status=Order.Status.CANCELLED).aggregate(total=Sum('total_amount'))['total'] or Decimal('0')
        low = (
            ProductVariant.objects.filter(is_active=True, product__is_active=True, stock__lte=LOW_STOCK)
            .select_related('product', 'colour', 'size').order_by('stock', 'product__name')[:10]
        )
        counts = dict(Order.objects.values_list('status').annotate(n=Count('id')))
        return Response({
            'orders_today': placed.count(),
            'sales_today': money(sales),
            'to_ship': counts.get(Order.Status.CONFIRMED, 0),
            'shipped': counts.get(Order.Status.SHIPPED, 0),
            'out_of_stock': ProductVariant.objects.filter(is_active=True, product__is_active=True, stock=0).count(),
            'low_stock': [_variant_row(v) for v in low],
        })


class StaffOrdersView(StaffView):
    def get(self, request):
        qs = _orders()
        status = request.query_params.get('status', '').strip()
        if status:
            if status not in Order.Status.values:
                raise ApiError('invalid_status', 'Unknown status.', 400)
            qs = qs.filter(status=status)
        else:
            qs = qs.exclude(status=Order.Status.PENDING_PAYMENT)  # unpaid carts are noise; filter for them on purpose
        q = request.query_params.get('q', '').strip()
        if q:
            qs = qs.filter(Q(order_number__icontains=q) | Q(user__email__icontains=q) | Q(phone__icontains=q) | Q(recipient_name__icontains=q) | Q(tracking_number__icontains=q))
        start, end = _page(request)
        rows = list(qs.order_by('-created_at')[start:end + 1])
        return Response({'results': [_order_row(o) for o in rows[:PAGE_SIZE]], 'has_more': len(rows) > PAGE_SIZE})


class StaffOrderDetailView(StaffView):
    def get(self, request, order_id):
        order = _orders().filter(pk=order_id).first()
        if not order:
            raise ApiError('not_found', 'Order not found.', 404)
        return Response(_order_detail(order))


class StaffOrderStatusView(StaffView):
    """Body: {"status": "shipped", "courier_name": "...", "tracking_number": "..."}"""

    @transaction.atomic
    def post(self, request, order_id):
        order = Order.objects.select_for_update().filter(pk=order_id).first()
        if not order:
            raise ApiError('not_found', 'Order not found.', 404)
        new = str(request.data.get('status', '')).strip()
        allowed = [s.value for s in NEXT_STATUSES.get(order.status, [])]
        if new not in allowed:
            nice = ', '.join(_label(s) for s in allowed) or 'nothing'
            raise ApiError('invalid_status_change', f'A {_label(order.status).lower()} order can only become: {nice}.', 400)

        was = order.status
        courier = str(request.data.get('courier_name', order.courier_name) or '').strip()[:80]
        tracking = str(request.data.get('tracking_number', order.tracking_number) or '').strip()[:60]
        if new == Order.Status.SHIPPED and not courier:
            raise ApiError('courier_required', 'Enter the courier name before marking the order Shipped.', 400)

        order.status = new
        order.courier_name, order.tracking_number = courier, tracking
        order.save(update_fields=['status', 'courier_name', 'tracking_number', 'updated_at'])

        warnings = []
        if new != Order.Status.CANCELLED:
            order.record_status(by=request.user)
        else:
            order.record_status(by=request.user, note=CANCELLED_BY_STAFF)
            if was == Order.Status.CONFIRMED:
                items = list(order.items.all())
                variants = {v.id: v for v in ProductVariant.objects.select_for_update().filter(pk__in=[i.variant_id for i in items])}
                for item in items:
                    variant = variants[item.variant_id]
                    variant.stock += item.quantity
                    variant.save(update_fields=['stock'])
                warnings.append('The items were put back in stock.')
            elif was == Order.Status.SHIPPED:
                warnings.append('This order had already shipped, so the stock was NOT changed. Add the items back if they return.')
            if order.payments.filter(status=Payment.Status.PAID).exists():
                warnings.append(f'The customer paid {money(order.total_amount)}. Refund it in Razorpay, then mark the payment Refunded in the Django admin.')

        order = _orders().get(pk=order.pk)
        return Response({**_order_detail(order), 'warnings': warnings})


def _variant_row(v):
    name = v.product.name
    detail = ' / '.join(x for x in [v.colour.name if v.colour_id else '', v.size.name if v.size_id else ''] if x)
    return {
        'id': v.id, 'product_id': v.product_id, 'product_name': name, 'detail': detail, 'sku': v.sku,
        'price': money(v.price), 'mrp': money(v.mrp), 'stock': v.stock,
        'is_active': v.is_active, 'product_active': v.product.is_active,
    }


class StaffProductsView(StaffView):
    """Every version (colour/size) of every product, so price and stock are one tap away."""

    def get(self, request):
        qs = ProductVariant.objects.select_related('product', 'colour', 'size')
        q = request.query_params.get('q', '').strip()
        if q:
            qs = qs.filter(Q(product__name__icontains=q) | Q(sku__icontains=q))
        if request.query_params.get('low_stock') == '1':
            qs = qs.filter(stock__lte=LOW_STOCK)
        start, end = _page(request)
        rows = list(qs.order_by('product__name', 'id')[start:end + 1])
        return Response({'results': [_variant_row(v) for v in rows[:PAGE_SIZE]], 'has_more': len(rows) > PAGE_SIZE})


def _decimal(value, field):
    try:
        number = Decimal(str(value)).quantize(Decimal('0.01'))
    except (InvalidOperation, ValueError):
        raise ApiError('invalid_number', f'Enter a valid number for {field}.', 400)
    return number


class StaffVariantView(StaffView):
    """Body: any of {"price", "mrp", "stock", "is_active"}. Prices are checked by the same rules as the admin."""

    @transaction.atomic
    def patch(self, request, variant_id):
        variant = ProductVariant.objects.select_for_update().select_related('product', 'colour', 'size').filter(pk=variant_id).first()
        if not variant:
            raise ApiError('not_found', 'Product version not found.', 404)
        data = request.data
        if 'price' in data:
            variant.price = _decimal(data['price'], 'price')
        if 'mrp' in data:
            variant.mrp = _decimal(data['mrp'], 'MRP')
        if 'stock' in data:
            raw = str(data['stock']).strip()
            if not raw.isdigit():
                raise ApiError('invalid_stock', 'Stock must be a whole number, 0 or more.', 400)
            variant.stock = int(raw)
        if 'is_active' in data:
            variant.is_active = bool(data['is_active'])
        if variant.price <= 0:
            raise ApiError('invalid_price', 'The price must be above 0.', 400)
        if variant.mrp < variant.price:
            raise ApiError('invalid_mrp', 'The MRP cannot be lower than the selling price.', 400)
        try:
            variant.full_clean(exclude=['colour', 'size'])
        except ValidationError as e:
            raise ApiError('invalid_variant', '; '.join(m for ms in e.message_dict.values() for m in ms), 400)
        variant.save()
        return Response(_variant_row(variant))


class StaffProductView(StaffView):
    """Body: {"is_active": true/false} hides or shows a whole product (it is hidden, never deleted)."""

    def patch(self, request, product_id):
        product = Product.objects.filter(pk=product_id).first()
        if not product:
            raise ApiError('not_found', 'Product not found.', 404)
        if 'is_active' in request.data:
            product.is_active = bool(request.data['is_active'])
            product.save(update_fields=['is_active'])
        return Response({'id': product.id, 'is_active': product.is_active})

// The Admin section of the app (staff only): the shapes of the data and the small helpers that load it.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { api } from './api';
import { useAuth } from './auth';
import type { OrderStatus } from './types';

export type StaffVariant = {
  id: number;
  product_id: number;
  product_name: string;
  detail: string; // "Blue / M"
  sku: string;
  price: string;
  mrp: string;
  stock: number;
  is_active: boolean;
  product_active: boolean;
};

export type StaffDashboard = {
  orders_today: number;
  sales_today: string;
  to_ship: number;
  shipped: number;
  out_of_stock: number;
  low_stock: StaffVariant[];
};

export type StaffOrderRow = {
  id: number;
  order_number: string;
  status: OrderStatus;
  status_label: string;
  total_amount: string;
  customer: string;
  email: string;
  summary: string;
  item_count: number;
  created_at: string;
};

export type StaffOrder = StaffOrderRow & {
  phone: string;
  address: string;
  courier_name: string;
  tracking_number: string;
  coupon_code: string;
  coupon_discount: string;
  bundle_discount: string;
  delivery_fee: string;
  items: { id: number; product_name: string; colour: string; size: string; sku: string; quantity: number; price: string; image_url: string }[];
  payments: { id: number; status: string; method: string; amount: string; created_at: string }[];
  events: { status: OrderStatus; status_label: string; changed_at: string; note: string }[];
  next_statuses: { value: OrderStatus; label: string }[];
  warnings?: string[];
};

type Page<T> = { results: T[]; has_more: boolean };

export function useIsStaff() {
  const { status, user } = useAuth();
  return status === 'signedIn' && !!user?.is_staff;
}

export function useStaffDashboard() {
  const isStaff = useIsStaff();
  return useQuery({ queryKey: ['staff', 'dashboard'], enabled: isStaff, queryFn: async () => (await api.get<StaffDashboard>('staff/dashboard/')).data });
}

export function useStaffOrders(status: string, q: string) {
  const isStaff = useIsStaff();
  return useInfiniteQuery({
    queryKey: ['staff', 'orders', status, q],
    enabled: isStaff,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => (await api.get<Page<StaffOrderRow>>('staff/orders/', { params: { status, q, offset: pageParam } })).data,
    getNextPageParam: (last, pages) => (last.has_more ? pages.reduce((n, p) => n + p.results.length, 0) : undefined),
  });
}

export function useStaffOrder(id: number) {
  const isStaff = useIsStaff();
  return useQuery({ queryKey: ['staff', 'order', id], enabled: isStaff && Number.isFinite(id), queryFn: async () => (await api.get<StaffOrder>(`staff/orders/${id}/`)).data });
}

export function useStaffProducts(q: string, lowStock: boolean) {
  const isStaff = useIsStaff();
  return useInfiniteQuery({
    queryKey: ['staff', 'products', q, lowStock],
    enabled: isStaff,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      (await api.get<Page<StaffVariant>>('staff/products/', { params: { q, low_stock: lowStock ? 1 : undefined, offset: pageParam } })).data,
    getNextPageParam: (last, pages) => (last.has_more ? pages.reduce((n, p) => n + p.results.length, 0) : undefined),
  });
}

// Admin > one order: who, what, where, payment, the timeline, and the buttons that move it along.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { StaffGate } from '@/components/staff-gate';
import { StatusBadge } from '@/components/status-badge';
import { TextField } from '@/components/text-field';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { api, getErrorMessage } from '@/lib/api';
import { formatDateTime, formatRupees } from '@/lib/format';
import { useStaffOrder } from '@/lib/staff';
import type { StaffOrder } from '@/lib/staff';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

// Alert.alert does nothing in a web browser, so the browser's own confirm box is used there.
function confirmAction(title: string, message: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: 'No', style: 'cancel' },
    { text: 'Yes', style: 'destructive', onPress: onYes },
  ]);
}

function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

function OrderPage({ id }: { id: number }) {
  const queryClient = useQueryClient();
  const { data: order, isLoading, isError, error, refetch, isRefetching } = useStaffOrder(id);
  const [courier, setCourier] = useState('');
  const [tracking, setTracking] = useState('');
  const [formError, setFormError] = useState('');

  const change = useMutation({
    mutationFn: async (body: { status: string; courier_name?: string; tracking_number?: string }) =>
      (await api.post<StaffOrder>(`staff/orders/${id}/status/`, body)).data,
    onSuccess: (updated) => {
      queryClient.setQueryData(['staff', 'order', id], updated);
      queryClient.invalidateQueries({ queryKey: ['staff', 'orders'] });
      queryClient.invalidateQueries({ queryKey: ['staff', 'dashboard'] });
      if (updated.warnings?.length) notify('Done', updated.warnings.join('\n\n'));
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={Colors.navy} />
      </View>
    );
  }
  if (isError || !order) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{getErrorMessage(error)}</Text>
        <Button title="Try again" variant="secondary" onPress={() => refetch()} style={styles.cta} />
      </View>
    );
  }

  const move = (status: string) => {
    setFormError('');
    const body: { status: string; courier_name?: string; tracking_number?: string } = { status };
    if (status === 'shipped') {
      const name = (courier || order.courier_name).trim();
      if (!name) {
        setFormError('Enter the courier name first.');
        return;
      }
      body.courier_name = name;
      body.tracking_number = (tracking || order.tracking_number).trim();
    }
    if (status === 'cancelled') {
      confirmAction('Cancel this order?', `${order.order_number} will be cancelled and the customer will be told. This cannot be undone.`, () => change.mutate(body));
      return;
    }
    change.mutate(body);
  };

  const canShip = order.next_statuses.some((s) => s.value === 'shipped');

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}>
      <Stack.Screen options={{ title: order.order_number }} />

      <View style={styles.card}>
        <View style={styles.topRow}>
          <StatusBadge status={order.status} label={order.status_label} />
          <Text style={styles.total}>{formatRupees(order.total_amount)}</Text>
        </View>
        <Text style={styles.meta}>Placed {formatDateTime(order.created_at)}</Text>
      </View>

      {order.next_statuses.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.heading}>Move this order</Text>
          {canShip && (
            <>
              <TextField label="Courier name" value={courier || order.courier_name} onChangeText={setCourier} placeholder="For example DTDC" />
              <TextField label="Tracking number (optional)" value={tracking || order.tracking_number} onChangeText={setTracking} autoCapitalize="characters" />
            </>
          )}
          {formError ? <Text style={styles.error}>{formError}</Text> : null}
          {order.next_statuses.map((s) => (
            <Button
              key={s.value}
              title={s.value === 'shipped' ? 'Mark as shipped' : s.value === 'delivered' ? 'Mark as delivered' : 'Cancel order'}
              variant={s.value === 'cancelled' ? 'danger' : 'primary'}
              loading={change.isPending && change.variables?.status === s.value}
              disabled={change.isPending}
              onPress={() => move(s.value)}
              style={styles.action}
            />
          ))}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.heading}>Customer</Text>
        <Text style={styles.text}>{order.customer}</Text>
        <Text style={styles.meta}>{order.email}</Text>
        <Text style={styles.meta}>{order.phone}</Text>
        <Text style={[styles.text, styles.gap]}>{order.address}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>Items</Text>
        {order.items.map((i) => (
          <View key={i.id} style={styles.item}>
            <View style={styles.flex}>
              <Text style={styles.text}>{i.product_name}</Text>
              <Text style={styles.meta}>
                {[i.colour, i.size].filter(Boolean).join(' / ')} {i.sku}
              </Text>
            </View>
            <Text style={styles.text}>
              {i.quantity} x {formatRupees(i.price)}
            </Text>
          </View>
        ))}
        {Number(order.bundle_discount) > 0 && <Row label="Bundle saving" value={`-${formatRupees(order.bundle_discount)}`} />}
        {Number(order.coupon_discount) > 0 && <Row label={`Coupon ${order.coupon_code}`} value={`-${formatRupees(order.coupon_discount)}`} />}
        <Row label="Delivery" value={Number(order.delivery_fee) > 0 ? formatRupees(order.delivery_fee) : 'Free'} />
        <Row label="Total" value={formatRupees(order.total_amount)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>Payment</Text>
        {order.payments.length === 0 ? <Text style={styles.meta}>No payment yet.</Text> : null}
        {order.payments.map((p) => (
          <Row key={p.id} label={`${p.status}${p.method ? ` (${p.method})` : ''}`} value={formatRupees(p.amount)} />
        ))}
        {order.courier_name ? <Row label="Courier" value={`${order.courier_name}${order.tracking_number ? ` · ${order.tracking_number}` : ''}`} /> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>Timeline</Text>
        {order.events.map((e, idx) => (
          <Text key={idx} style={styles.meta}>
            {formatDateTime(e.changed_at)} · {e.status_label}
            {e.note ? ` · ${e.note}` : ''}
          </Text>
        ))}
      </View>
    </ScrollView>
  );
}

export default function AdminOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <StaffGate>
      <OrderPage id={Number(id)} />
    </StaffGate>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.md, paddingBottom: Spacing.xl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg, backgroundColor: Colors.background },
  message: { fontSize: FontSize.body, color: Colors.textMuted, textAlign: 'center' },
  cta: { marginTop: Spacing.lg, alignSelf: 'stretch' },
  card: { backgroundColor: Colors.white, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  total: { fontSize: FontSize.title, fontWeight: '700', color: Colors.text },
  heading: { fontSize: FontSize.title - 2, fontWeight: '700', color: Colors.text, marginBottom: Spacing.sm },
  text: { fontSize: FontSize.body + 1, color: Colors.text },
  meta: { fontSize: FontSize.body, color: Colors.textMuted, marginTop: 2 },
  gap: { marginTop: Spacing.sm },
  error: { color: Colors.error, marginBottom: Spacing.sm },
  action: { marginTop: Spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.xs },
  rowLabel: { fontSize: FontSize.body, color: Colors.textMuted, textTransform: 'capitalize' },
  rowValue: { fontSize: FontSize.body, color: Colors.text, fontWeight: '600' },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.xs },
});

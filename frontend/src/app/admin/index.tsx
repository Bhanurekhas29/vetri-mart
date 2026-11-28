// Admin home (staff only): today's numbers, shortcuts to Orders and Products, and what is running low.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { StaffGate } from '@/components/staff-gate';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { getErrorMessage } from '@/lib/api';
import { ADMIN_URL } from '@/lib/config';
import { formatRupees } from '@/lib/format';
import { useStaffDashboard } from '@/lib/staff';

function Tile({ label, value, onPress, warn }: { label: string; value: string | number; onPress?: () => void; warn?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${label}: ${value}`} style={styles.tile}>
      <View style={styles.tileCard}>
        <Text style={[styles.tileValue, warn && styles.tileWarn]}>{value}</Text>
        <Text style={styles.tileLabel}>{label}</Text>
      </View>
    </Pressable>
  );
}

function Dashboard() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useStaffDashboard();

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={Colors.navy} />
      </View>
    );
  }
  if (isError || !data) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{getErrorMessage(error)}</Text>
        <Button title="Try again" variant="secondary" onPress={() => refetch()} style={styles.cta} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}>
      <Text style={styles.heading}>Today</Text>
      <View style={styles.tiles}>
        <Tile label="Orders today" value={data.orders_today} />
        <Tile label="Sales today" value={formatRupees(data.sales_today)} />
        <Tile label="To ship" value={data.to_ship} onPress={() => router.push({ pathname: '/admin/orders', params: { status: 'confirmed' } })} warn={data.to_ship > 0} />
        <Tile label="On the way" value={data.shipped} onPress={() => router.push({ pathname: '/admin/orders', params: { status: 'shipped' } })} />
      </View>

      <View style={styles.links}>
        <Pressable style={styles.link} onPress={() => router.push('/admin/orders')} accessibilityRole="button">
          <Ionicons name="receipt-outline" size={22} color={Colors.navy} />
          <Text style={styles.linkText}>All orders</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
        </Pressable>
        <Pressable style={styles.link} onPress={() => router.push('/admin/products')} accessibilityRole="button">
          <Ionicons name="cube-outline" size={22} color={Colors.navy} />
          <Text style={styles.linkText}>Products, prices and stock</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
        </Pressable>
        <Pressable style={styles.link} onPress={() => Linking.openURL(ADMIN_URL)} accessibilityRole="link" accessibilityLabel="Open the full admin panel in the browser">
          <Ionicons name="globe-outline" size={22} color={Colors.navy} />
          <View style={styles.linkBody}>
            <Text style={styles.linkText}>Full admin panel</Text>
            <Text style={styles.linkHint} numberOfLines={1}>
              Opens {ADMIN_URL} in the browser
            </Text>
          </View>
          <Ionicons name="open-outline" size={18} color={Colors.textMuted} />
        </Pressable>
      </View>

      <Text style={styles.heading}>Running low</Text>
      {data.out_of_stock > 0 && <Text style={styles.alert}>{data.out_of_stock} product version(s) are out of stock.</Text>}
      {data.low_stock.length === 0 ? (
        <Text style={styles.message}>Everything has enough stock.</Text>
      ) : (
        data.low_stock.map((v) => (
          <Pressable key={v.id} style={styles.lowRow} onPress={() => router.push({ pathname: '/admin/products', params: { q: v.sku } })} accessibilityRole="button">
            <View style={styles.linkBody}>
              <Text style={styles.lowName} numberOfLines={1}>
                {v.product_name}
              </Text>
              {v.detail ? <Text style={styles.lowMeta}>{v.detail}</Text> : null}
            </View>
            <Text style={[styles.lowStock, v.stock === 0 && styles.tileWarn]}>{v.stock === 0 ? 'Out' : `${v.stock} left`}</Text>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

export default function AdminHome() {
  return (
    <StaffGate>
      <Dashboard />
    </StaffGate>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.md, paddingBottom: Spacing.xl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg, backgroundColor: Colors.background },
  message: { fontSize: FontSize.body, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.sm },
  cta: { marginTop: Spacing.lg, alignSelf: 'stretch' },
  heading: { fontSize: FontSize.heading - 2, fontWeight: '700', color: Colors.text, marginTop: Spacing.md, marginBottom: Spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -Spacing.xs },
  tile: { width: '50%', padding: Spacing.xs },
  tileCard: { backgroundColor: Colors.white, borderRadius: Radius.md, padding: Spacing.md },
  tileValue: { fontSize: 24, fontWeight: '700', color: Colors.navy },
  tileWarn: { color: Colors.error },
  tileLabel: { marginTop: 2, fontSize: FontSize.body, color: Colors.textMuted },
  links: { marginTop: Spacing.md, backgroundColor: Colors.white, borderRadius: Radius.md, overflow: 'hidden' },
  link: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  linkText: { flex: 1, marginLeft: Spacing.md, fontSize: FontSize.title - 2, color: Colors.text },
  linkBody: { flex: 1, backgroundColor: 'transparent' },
  linkHint: { marginLeft: Spacing.md, fontSize: FontSize.caption + 1, color: Colors.textMuted, marginTop: 2 },
  alert: { color: Colors.error, fontWeight: '600', marginBottom: Spacing.sm },
  lowRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, padding: Spacing.md, marginBottom: Spacing.xs, borderRadius: Radius.md },
  lowName: { fontSize: FontSize.body + 1, fontWeight: '600', color: Colors.text },
  lowMeta: { fontSize: FontSize.caption + 1, color: Colors.textMuted, marginTop: 2 },
  lowStock: { fontSize: FontSize.body + 1, fontWeight: '700', color: Colors.text },
});

// Admin > Orders: every order, newest first, with status chips and a search box.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { StaffGate } from '@/components/staff-gate';
import { StatusBadge } from '@/components/status-badge';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { getErrorMessage } from '@/lib/api';
import { formatDateTime, formatRupees } from '@/lib/format';
import { useStaffOrders } from '@/lib/staff';

const CHIPS = [
  { value: '', label: 'All' },
  { value: 'confirmed', label: 'To ship' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'pending_payment', label: 'Unpaid' },
];

function Orders() {
  const params = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState(params.status ?? '');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const { data, isLoading, isError, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useStaffOrders(status, q);
  const rows = data?.pages.flatMap((p) => p.results) ?? [];

  return (
    <View style={styles.container}>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={Colors.textMuted} />
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => setQ(text.trim())}
          returnKeyType="search"
          placeholder="Order number, name, email or phone"
          placeholderTextColor={Colors.textMuted}
          autoCapitalize="none"
          style={styles.searchInput}
        />
        {text ? (
          <Pressable
            onPress={() => {
              setText('');
              setQ('');
            }}
            hitSlop={8}
            accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {CHIPS.map((chip) => {
            const active = chip.value === status;
            return (
              <Pressable key={chip.label} onPress={() => setStatus(chip.value)} accessibilityRole="button" accessibilityState={{ selected: active }} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.navy} />
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Text style={styles.message}>{getErrorMessage(error)}</Text>
          <Button title="Try again" variant="secondary" onPress={() => refetch()} style={styles.cta} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(o) => String(o.id)}
          refreshing={false}
          onRefresh={() => refetch()}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={<Text style={styles.message}>No orders found.</Text>}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={Colors.navy} style={styles.footer} /> : undefined}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/admin/order/${item.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`Order ${item.order_number}, ${item.status_label}, ${formatRupees(item.total_amount)}, ${item.customer}`}
              style={styles.card}>
              <View style={styles.topRow}>
                <Text style={styles.number}>{item.order_number}</Text>
                <Text style={styles.total}>{formatRupees(item.total_amount)}</Text>
              </View>
              <Text style={styles.summary} numberOfLines={1}>
                {item.summary}
              </Text>
              <View style={styles.bottomRow}>
                <StatusBadge status={item.status} label={item.status_label} />
                <Text style={styles.meta} numberOfLines={1}>
                  {item.customer} · {formatDateTime(item.created_at)}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

export default function AdminOrders() {
  return (
    <StaffGate>
      <Orders />
    </StaffGate>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  message: { fontSize: FontSize.body, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.lg },
  cta: { marginTop: Spacing.lg, alignSelf: 'stretch' },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, margin: Spacing.md, marginBottom: Spacing.sm, borderRadius: Radius.md, paddingHorizontal: Spacing.md, minHeight: 44, borderWidth: 1, borderColor: Colors.border },
  searchInput: { flex: 1, marginLeft: Spacing.sm, fontSize: FontSize.body + 1, color: Colors.text },
  chips: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
  chip: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 6, marginRight: Spacing.sm, backgroundColor: Colors.white },
  chipActive: { borderColor: Colors.navy, backgroundColor: Colors.navy },
  chipText: { fontSize: FontSize.body, color: Colors.text },
  chipTextActive: { color: Colors.white, fontWeight: '700' },
  card: { backgroundColor: Colors.white, marginTop: Spacing.sm, padding: Spacing.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between' },
  number: { fontSize: FontSize.body + 1, fontWeight: '700', color: Colors.navy },
  total: { fontSize: FontSize.body + 1, fontWeight: '700', color: Colors.text },
  summary: { marginTop: 4, fontSize: FontSize.body, color: Colors.text },
  bottomRow: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.sm },
  meta: { flex: 1, marginLeft: Spacing.sm, fontSize: FontSize.caption + 1, color: Colors.textMuted },
  footer: { marginVertical: Spacing.md },
});

// Admin > Products: every version (colour/size) with its price and stock. Tap one to change them.
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { StaffGate } from '@/components/staff-gate';
import { TextField } from '@/components/text-field';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { api, getErrorMessage } from '@/lib/api';
import { formatRupees } from '@/lib/format';
import { useStaffProducts } from '@/lib/staff';
import type { StaffVariant } from '@/lib/staff';

function Editor({ variant, onClose }: { variant: StaffVariant; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [price, setPrice] = useState(variant.price);
  const [mrp, setMrp] = useState(variant.mrp);
  const [stock, setStock] = useState(String(variant.stock));
  const [active, setActive] = useState(variant.is_active);
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: async () => (await api.patch<StaffVariant>(`staff/variants/${variant.id}/`, { price, mrp, stock, is_active: active })).data,
    onSuccess: () => {
      queryClient.invalidateQueries(); // refresh everything, so the shop screens also show the new price and stock
      onClose();
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} transparent>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={styles.flex}>
              <Text style={styles.sheetTitle} numberOfLines={2}>
                {variant.product_name}
              </Text>
              <Text style={styles.meta}>
                {variant.detail ? `${variant.detail} · ` : ''}
                {variant.sku}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <Ionicons name="close" size={26} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            <TextField label="Selling price (₹)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
            <TextField label="MRP (₹)" value={mrp} onChangeText={setMrp} keyboardType="decimal-pad" hint="The printed price. It cannot be lower than the selling price." />
            <TextField label="Stock" value={stock} onChangeText={setStock} keyboardType="number-pad" />
            <View style={styles.switchRow}>
              <Text style={styles.text}>Available to shoppers</Text>
              <Switch value={active} onValueChange={setActive} trackColor={{ true: Colors.navy }} />
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button title="Save" loading={save.isPending} onPress={() => { setError(''); save.mutate(); }} style={styles.save} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Products() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(params.q ?? '');
  const [q, setQ] = useState(params.q ?? '');
  const [low, setLow] = useState(false);
  const [editing, setEditing] = useState<StaffVariant | null>(null);
  const { data, isLoading, isError, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useStaffProducts(q, low);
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
          placeholder="Product name or SKU"
          placeholderTextColor={Colors.textMuted}
          autoCapitalize="none"
          style={styles.searchInput}
        />
        {text ? (
          <Pressable onPress={() => { setText(''); setQ(''); }} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.chips}>
        <Pressable onPress={() => setLow((v) => !v)} accessibilityRole="button" accessibilityState={{ selected: low }} style={[styles.chip, low && styles.chipActive]}>
          <Text style={[styles.chipText, low && styles.chipTextActive]}>Low stock only</Text>
        </Pressable>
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
          keyExtractor={(v) => String(v.id)}
          refreshing={false}
          onRefresh={() => refetch()}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={<Text style={styles.message}>Nothing found.</Text>}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={Colors.navy} style={styles.footer} /> : undefined}
          renderItem={({ item }) => (
            <Pressable onPress={() => setEditing(item)} accessibilityRole="button" accessibilityLabel={`Edit ${item.product_name} ${item.detail}`} style={styles.card}>
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={2}>
                  {item.product_name}
                </Text>
                <Text style={styles.meta}>
                  {item.detail ? `${item.detail} · ` : ''}
                  {item.sku}
                </Text>
                {!item.is_active || !item.product_active ? <Text style={styles.off}>Hidden from shoppers</Text> : null}
              </View>
              <View style={styles.right}>
                <Text style={styles.price}>{formatRupees(item.price)}</Text>
                <Text style={[styles.stock, item.stock <= 5 && styles.stockLow]}>{item.stock === 0 ? 'Out of stock' : `${item.stock} in stock`}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
      {editing ? <Editor key={editing.id} variant={editing} onClose={() => setEditing(null)} /> : null}
    </View>
  );
}

export default function AdminProducts() {
  return (
    <StaffGate>
      <Products />
    </StaffGate>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  message: { fontSize: FontSize.body, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.lg },
  cta: { marginTop: Spacing.lg, alignSelf: 'stretch' },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, margin: Spacing.md, marginBottom: Spacing.sm, borderRadius: Radius.md, paddingHorizontal: Spacing.md, minHeight: 44, borderWidth: 1, borderColor: Colors.border },
  searchInput: { flex: 1, marginLeft: Spacing.sm, fontSize: FontSize.body + 1, color: Colors.text },
  chips: { flexDirection: 'row', paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
  chip: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 6, backgroundColor: Colors.white },
  chipActive: { borderColor: Colors.navy, backgroundColor: Colors.navy },
  chipText: { fontSize: FontSize.body, color: Colors.text },
  chipTextActive: { color: Colors.white, fontWeight: '700' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, marginTop: Spacing.sm, padding: Spacing.md },
  name: { fontSize: FontSize.body + 1, fontWeight: '600', color: Colors.text },
  meta: { fontSize: FontSize.caption + 1, color: Colors.textMuted, marginTop: 2 },
  off: { fontSize: FontSize.caption + 1, color: Colors.error, fontWeight: '600', marginTop: 2 },
  right: { alignItems: 'flex-end', marginLeft: Spacing.md },
  price: { fontSize: FontSize.body + 1, fontWeight: '700', color: Colors.text },
  stock: { fontSize: FontSize.caption + 1, color: Colors.textMuted, marginTop: 2 },
  stockLow: { color: Colors.error, fontWeight: '700' },
  footer: { marginVertical: Spacing.md },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: Colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.lg, maxHeight: '85%' },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.md },
  sheetTitle: { fontSize: FontSize.title, fontWeight: '700', color: Colors.text },
  text: { fontSize: FontSize.body + 1, color: Colors.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: Spacing.md },
  error: { color: Colors.error, marginBottom: Spacing.sm },
  save: { marginBottom: Spacing.md },
});

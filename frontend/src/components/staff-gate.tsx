// Wraps every Admin screen: customers (and guests) who somehow open one see a polite message instead.
// The real protection is on the server, which refuses every staff request from a non-staff user.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Spacing } from '@/constants/theme';
import { useIsStaff } from '@/lib/staff';

export function StaffGate({ children }: { children: React.ReactNode }) {
  const isStaff = useIsStaff();
  if (isStaff) return <>{children}</>;
  return (
    <View style={styles.center}>
      <Ionicons name="lock-closed-outline" size={48} color={Colors.textMuted} />
      <Text style={styles.title}>Staff only</Text>
      <Text style={styles.message}>This section is for the Vetri Mart team.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg, backgroundColor: Colors.background },
  title: { fontSize: FontSize.heading, fontWeight: '600', color: Colors.text, marginTop: Spacing.md },
  message: { fontSize: FontSize.body, color: Colors.textMuted, marginTop: Spacing.sm, textAlign: 'center' },
});

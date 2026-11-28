// The Vetri Mart logo (orange VM with a cart). The picture has a transparent background, so it works on navy and on light screens.
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ImageStyle } from 'react-native';

import { Colors } from '@/constants/theme';

const LOGO = require('../../assets/branding/logo.png');
const RATIO = 1134 / 496; // width / height of the picture

type Props = { width?: number; style?: StyleProp<ImageStyle> };

export function Logo({ width = 120, style }: Props) {
  return (
    <Image
      source={LOGO}
      style={[{ width, height: width / RATIO }, style]}
      contentFit="contain"
      accessibilityLabel="Vetri Mart"
      alt="Vetri Mart"
    />
  );
}

// The logo together with the app name. `row` puts the name beside the logo, `column` puts it underneath.
export function LogoWithName({ width = 64, layout = 'row', fontSize = 20 }: { width?: number; layout?: 'row' | 'column'; fontSize?: number }) {
  return (
    <View style={layout === 'row' ? styles.row : styles.column} accessibilityRole="header" accessibilityLabel="Vetri Mart">
      <Logo width={width} />
      <Text style={[styles.name, { fontSize }, layout === 'row' ? styles.nameRow : styles.nameColumn]}>
        Vetri<Text style={styles.accent}>Mart</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  column: { alignItems: 'center' },
  name: { fontWeight: '700', color: Colors.white },
  nameRow: { marginLeft: 8 },
  nameColumn: { marginTop: 4 },
  accent: { color: Colors.orange },
});

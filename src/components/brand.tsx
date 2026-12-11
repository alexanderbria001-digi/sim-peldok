import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppText } from './app-text';

type BrandLockupProps = {
  size?: number;
  tone?: 'light' | 'dark';
  style?: StyleProp<ViewStyle>;
};

export function BrandMark({ size = 32 }: { size?: number }) {
  return <Image
    source={require('../../assets/simpel-dok-logo.png')}
    style={{ width: size, height: size }}
    resizeMode="contain"
    accessibilityLabel="Logo SIMPEL-DOK dengan monogram BPS dan simbol petir"
  />;
}

export function BrandLockup({ size = 32, tone = 'dark', style }: BrandLockupProps) {
  return <View style={[styles.lockup, style]}>
    <BrandMark size={size} />
    <AppText style={[styles.name, tone === 'light' && styles.nameLight]}>
      SIMPEL<AppText style={[styles.nameAccent, tone === 'light' && styles.nameAccentLight]}>-DOK</AppText>
    </AppText>
  </View>;
}

const styles = StyleSheet.create({
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  name: { color: '#10233A', fontSize: 15, fontWeight: '800', letterSpacing: 0.5 },
  nameLight: { color: '#FFFFFF' },
  nameAccent: { color: '#087A55' },
  nameAccentLight: { color: '#8CE4C2' },
});

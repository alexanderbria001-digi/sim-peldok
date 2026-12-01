import { createContext, useContext } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '../lib/theme';

export const AndroidNavigationContext = createContext<() => void>(() => undefined);

export function useAndroidNavigationMenu() {
  return useContext(AndroidNavigationContext);
}

export function AndroidMenuButton() {
  const openMenu = useAndroidNavigationMenu();

  return <Pressable
    accessibilityRole="button"
    accessibilityLabel="Buka menu navigasi"
    accessibilityHint="Menu memuat tautan halaman dan tombol keluar."
    onPress={openMenu}
    android_ripple={{ color: 'rgba(47,111,237,0.14)' }}
    style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
  >
    <View style={styles.icon}>
      <View style={styles.line} />
      <View style={styles.line} />
      <View style={styles.line} />
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.blueLine, borderRadius: 11, backgroundColor: colors.surface },
  buttonPressed: { backgroundColor: colors.blueSoft },
  icon: { width: 20, gap: 4 },
  line: { height: 2, width: 20, borderRadius: 2, backgroundColor: colors.blueDeep },
});

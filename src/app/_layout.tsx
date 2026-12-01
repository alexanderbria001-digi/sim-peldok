import { colors } from '../lib/theme';
import { Redirect, usePathname, useRouter } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AccessibilityInfo, ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { useFonts } from 'expo-font';
import { AppText as Text } from '../components/app-text';
import { BrandLockup } from '../components/brand';
import { AndroidNavigationContext } from '../components/android-navigation';
import { initializeDatabase } from '../lib/local/sqlite';
import { SessionProvider, useSession } from '../lib/session';
import { Stack } from '../lib/navigation-stack';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    InterVariable: require('../../assets/fonts/InterVariable.ttf'),
    ManropeVariable: require('../../assets/fonts/ManropeVariable.ttf'),
  });

  if (!fontsLoaded && !fontError && Platform.OS !== 'web') {
    return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Menyiapkan SIMPEL-DOK…</Text></View>;
  }

  return (
    <SQLiteProvider databaseName="simpel.db" onInit={initializeDatabase}>
      <SessionProvider>
        <SafeAreaProvider>
          <SafeAreaView style={styles.appFrame} edges={Platform.OS === 'android' ? ['top'] : []}>
            <StatusBar style="dark" />
            <RootNavigator />
          </SafeAreaView>
        </SafeAreaProvider>
      </SessionProvider>
    </SQLiteProvider>
  );
}

function RootNavigator() {
  const { user, ready, logout } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const menuOpen = openMenuPath === pathname;
  const openMenu = useCallback(() => setOpenMenuPath(pathname), [pathname]);
  const publicRoutes = ['/login', '/register', '/verify-email', '/forgot-password', '/reset-password', '/auth-action'];
  const isPublic = publicRoutes.includes(pathname);
  const authEntry = pathname === '/login' || pathname === '/register';

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => { if (active) setReduceMotion(enabled); })
      .catch(() => undefined);

    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  if (!ready) return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Menyiapkan SIMPEL-DOK…</Text></View>;
  if (!user && !isPublic) return <Redirect href="/login" />;
  if (user && authEntry) return <Redirect href={user.role === 'admin' ? '/admin' : '/'} />;
  if (user?.role !== 'admin' && pathname.startsWith('/admin')) return <Redirect href="/" />;

  const goTo = (path: '/' | '/calendar' | '/profile' | '/conflicts' | '/admin' | '/admin/audit' | '/admin/holidays') => {
    setOpenMenuPath(null);
    router.replace(path);
  };

  return <View style={styles.navigatorRoot}>
    <View style={styles.stackViewport}>
      <AndroidNavigationContext.Provider value={openMenu}>
        <Stack screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.page },
          animation: reduceMotion ? 'none' : 'fade_from_bottom',
        }} />
      </AndroidNavigationContext.Provider>
    </View>

    {menuOpen ? <View style={[StyleSheet.absoluteFill, styles.menuLayer]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Tutup menu navigasi" onPress={() => setOpenMenuPath(null)} style={[StyleSheet.absoluteFill, styles.menuBackdrop]} />
      <View style={styles.drawerPanel}>
        <View style={styles.drawerHeader}>
          <View style={styles.drawerBrand}><BrandLockup size={32} /><Text style={styles.drawerTitle}>Menu navigasi</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Tutup menu navigasi" onPress={() => setOpenMenuPath(null)} style={styles.drawerClose}><Text style={styles.drawerCloseText}>×</Text></Pressable>
        </View>
        <ScrollView style={styles.drawerItems} contentContainerStyle={styles.drawerItemsContent} showsVerticalScrollIndicator={false}>
          <MobileMenuItem code="01" label="Ruang kerja" selected={pathname === '/'} onPress={() => goTo('/')} />
          <MobileMenuItem code="02" label="Kalender" selected={pathname === '/calendar'} onPress={() => goTo('/calendar')} />
          <MobileMenuItem code="03" label="Profil pegawai" selected={pathname === '/profile'} onPress={() => goTo('/profile')} />
          <MobileMenuItem code="04" label="Konflik versi" selected={pathname === '/conflicts'} onPress={() => goTo('/conflicts')} />
          {user?.role === 'admin' ? <>
            <Text style={styles.drawerSectionLabel}>PENGELOLAAN KANTOR</Text>
            <MobileMenuItem code="AD" label="Ruang admin" selected={pathname === '/admin'} onPress={() => goTo('/admin')} />
            <MobileMenuItem code="05" label="Catatan perubahan" selected={pathname === '/admin/audit'} onPress={() => goTo('/admin/audit')} />
            <MobileMenuItem code="06" label="Kalender hari libur" selected={pathname === '/admin/holidays'} onPress={() => goTo('/admin/holidays')} />
          </> : null}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="Keluar dari akun" onPress={() => { setOpenMenuPath(null); void logout(); }} style={styles.drawerLogout}>
          <Text style={styles.drawerLogoutText}>Keluar dari akun</Text>
        </Pressable>
      </View>
    </View> : null}
  </View>;
}

function MobileMenuItem({ code, label, selected, onPress }: { code: string; label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [styles.drawerItem, selected && styles.drawerItemSelected, pressed && styles.drawerItemPressed]}>
    <Text style={[styles.drawerCode, selected && styles.drawerCodeSelected]}>{code}</Text>
    <Text style={[styles.drawerLabel, selected && styles.drawerLabelSelected]}>{label}</Text>
    {selected ? <View style={styles.drawerActiveMark} /> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  appFrame: { flex: 1, backgroundColor: colors.page },
  navigatorRoot: { flex: 1, backgroundColor: colors.page },
  stackViewport: { flex: 1 },
  menuLayer: { flex: 1, flexDirection: 'row', zIndex: 20, elevation: 20 },
  menuBackdrop: { backgroundColor: 'rgba(8, 24, 38, 0.46)' },
  drawerPanel: { width: 304, maxWidth: '86%', height: '100%', paddingHorizontal: 17, paddingTop: 18, paddingBottom: 18, backgroundColor: colors.surface, borderRightWidth: 2, borderRightColor: colors.blueLine, elevation: 18 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingBottom: 17, borderBottomWidth: 1, borderBottomColor: colors.line },
  drawerBrand: { gap: 8 },
  drawerTitle: { color: colors.ink, fontSize: 19, fontWeight: '700', marginTop: 3 },
  drawerClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.blueSoft },
  drawerCloseText: { color: colors.blueDeep, fontSize: 26, lineHeight: 30 },
  drawerItems: { flex: 1, paddingTop: 15 },
  drawerItemsContent: { gap: 6, paddingBottom: 10 },
  drawerSectionLabel: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.8, marginTop: 15, marginBottom: 3 },
  drawerItem: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderWidth: 1.5, borderColor: 'transparent', borderRadius: 10, backgroundColor: colors.surface },
  drawerItemPressed: { backgroundColor: colors.blueSoft },
  drawerItemSelected: { backgroundColor: colors.blueDeep, borderColor: colors.blue },
  drawerCode: { minWidth: 25, color: colors.accent, fontSize: 10, fontWeight: '700' },
  drawerCodeSelected: { color: colors.accentBright },
  drawerLabel: { flex: 1, color: colors.inkSoft, fontSize: 13, fontWeight: '500' },
  drawerLabelSelected: { color: colors.surface },
  drawerActiveMark: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accentBright },
  drawerLogout: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.dangerSoft, borderRadius: 10, backgroundColor: colors.surface },
  drawerLogoutText: { color: colors.danger, fontSize: 12, fontWeight: '600' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { color: colors.muted, fontSize: 13 },
});

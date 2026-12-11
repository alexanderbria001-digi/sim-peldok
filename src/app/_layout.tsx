import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors, glassSurface, pageBackground } from '../lib/theme';
import { Redirect, usePathname, useRouter } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useEffect, useState } from 'react';
import { useFonts } from 'expo-font';
import { AppText as Text } from '../components/app-text';
import { BrandLockup } from '../components/brand';
import { ToastProvider, useToast } from '../components/toast';
import { initializeDatabase } from '../lib/local/sqlite';
import { firebaseErrorMessage, SessionProvider, useSession } from '../lib/session';
import { Stack } from '../lib/navigation-stack';
import { WorkspaceSyncProvider } from '../lib/workspace-sync';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    InterVariable: require('../../assets/fonts/InterVariable.ttf'),
    ManropeVariable: require('../../assets/fonts/ManropeVariable.ttf'),
  });

  if (!fontsLoaded && !fontError && Platform.OS !== 'web') {
    return <StartupLoading />;
  }

  return (
    <SQLiteProvider databaseName="simpel.db" onInit={initializeDatabase}>
      <SessionProvider>
        <SafeAreaProvider>
          <SafeAreaView style={styles.appFrame} edges={Platform.OS === 'android' ? ['top'] : []}>
            <StatusBar style="dark" />
            <ToastProvider>
              <WorkspaceSyncProvider>
                <RootNavigator />
              </WorkspaceSyncProvider>
            </ToastProvider>
          </SafeAreaView>
        </SafeAreaProvider>
      </SessionProvider>
    </SQLiteProvider>
  );
}

function StartupLoading() {
  return <View style={styles.loadingScreen}>
    <StatusBar style="dark" />
    <View style={styles.loadingCard}>
      <View style={styles.loadingBrand}><BrandLockup size={48} /></View>
      <View style={styles.loadingIndicatorRow}>
        <View style={styles.loadingIndicatorWell}><ActivityIndicator size="large" color={colors.blue} /></View>
        <View style={styles.loadingCopy}>
          <Text style={styles.loadingTitle}>Menyiapkan SIMPEL-DOK</Text>
          <Text style={styles.loadingText}>Memuat akun dan ruang kerja Anda.</Text>
        </View>
      </View>
      <View style={styles.loadingFoot}>
        <View style={styles.loadingFootMark} />
        <Text style={styles.loadingFootText}>Draft tersimpan tetap aman di perangkat.</Text>
      </View>
    </View>
  </View>;
}

function RootNavigator() {
  const { user, ready, logout } = useSession();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const showToast = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [drawerOpenPath, setDrawerOpenPath] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const desktopWeb = Platform.OS === 'web' && width >= 1120;
  const smallViewport = width < 400;
  const compactNative = Platform.OS !== 'web' && width >= 400 && width < 720;
  const drawerWidth = desktopWeb ? 292 : Math.min(304, Math.max(Math.min(260, width - 48), width * 0.86));
  const drawerPeek = compactNative ? 32 : 24;
  const drawerOpen = drawerOpenPath === pathname;
  const [drawerTranslate] = useState(() => new Animated.Value(-(drawerWidth - drawerPeek)));
  const [scrimOpacity] = useState(() => new Animated.Value(0));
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

  useEffect(() => {
    const targetX = drawerOpen ? 0 : -(drawerWidth - drawerPeek);
    if (reduceMotion) {
      drawerTranslate.setValue(targetX);
      scrimOpacity.setValue(drawerOpen ? 1 : 0);
      return undefined;
    }

    const nativeDriver = Platform.OS !== 'web';
    const transition = Animated.parallel([
      Animated.timing(drawerTranslate, {
        toValue: targetX,
        duration: drawerOpen ? 280 : 200,
        easing: drawerOpen ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
        useNativeDriver: nativeDriver,
      }),
      Animated.timing(scrimOpacity, {
        toValue: drawerOpen ? 1 : 0,
        duration: drawerOpen ? 220 : 160,
        easing: Easing.out(Easing.quad),
        useNativeDriver: nativeDriver,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [drawerOpen, drawerPeek, drawerTranslate, drawerWidth, reduceMotion, scrimOpacity]);

  if (!ready) return <StartupLoading />;
  if (!user && !isPublic) return <Redirect href="/login" />;
  if (user && authEntry) return <Redirect href={user.role === 'admin' ? '/admin' : '/'} />;
  if (user?.role !== 'admin' && pathname.startsWith('/admin')) return <Redirect href="/" />;

  const goTo = (path: '/' | '/calendar' | '/profile' | '/more' | '/conflicts' | '/admin' | '/admin/audit' | '/admin/holidays') => {
    setDrawerOpenPath(null);
    router.replace(path);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setDrawerOpenPath(null);
    try {
      await logout();
      showToast('Anda sudah keluar dari akun.');
    } catch (error) {
      showToast(`Keluar dari akun belum berhasil. ${firebaseErrorMessage(error)}`, 'error');
    } finally {
      setLoggingOut(false);
    }
  };

  return <View style={styles.navigatorRoot}>
    <View style={[styles.stackViewport, user && !isPublic && compactNative && styles.stackViewportCompactNative]}>
      <Stack screenOptions={{
        headerShown: false,
        contentStyle: Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : { backgroundColor: 'transparent' },
        animation: reduceMotion ? 'none' : 'fade_from_bottom',
      }} />
    </View>

    {user && !isPublic && !smallViewport ? <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.drawerLayer]}>
      <Animated.View pointerEvents={drawerOpen ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.drawerScrim, { opacity: scrimOpacity }]}>
        <Pressable feedback={false} accessibilityRole="button" accessibilityLabel="Tutup drawer navigasi" onPress={() => setDrawerOpenPath(null)} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View accessibilityViewIsModal={drawerOpen} aria-modal={drawerOpen} style={[styles.drawerPanel, { width: drawerWidth, transform: [{ translateX: drawerTranslate }] }]}>
        <View accessibilityElementsHidden={!drawerOpen} importantForAccessibility={drawerOpen ? 'auto' : 'no-hide-descendants'} aria-hidden={!drawerOpen} style={styles.drawerContent}>
        <View style={styles.drawerHeader}>
          <View style={styles.drawerBrand}><BrandLockup size={32} /><Text style={styles.drawerTitle}>Menu navigasi</Text></View>
          <Pressable hoverScale={1.006} pressScale={0.99} accessibilityRole="button" accessibilityLabel="Tutup drawer navigasi" onPress={() => setDrawerOpenPath(null)} style={styles.drawerClose}><Text style={styles.drawerCloseText}>×</Text></Pressable>
        </View>
        <ScrollView style={styles.drawerItems} contentContainerStyle={styles.drawerItemsContent} showsVerticalScrollIndicator={false}>
          <DrawerMenuItem code="01" label="Ruang kerja" selected={pathname === '/' || pathname.startsWith('/report/')} onPress={() => goTo('/')} />
          <DrawerMenuItem code="02" label="Kalender" selected={pathname === '/calendar'} onPress={() => goTo('/calendar')} />
          <DrawerMenuItem code="03" label="Profil pegawai" selected={pathname === '/profile'} onPress={() => goTo('/profile')} />
          <DrawerMenuItem code="07" label="Menu lainnya" selected={pathname === '/more'} onPress={() => goTo('/more')} />
          <DrawerMenuItem code="04" label="Konflik versi" selected={pathname === '/conflicts'} onPress={() => goTo('/conflicts')} />
          {user.role === 'admin' ? <>
            <Text style={styles.drawerSectionLabel}>PENGELOLAAN KANTOR</Text>
            <DrawerMenuItem code="AD" label="Ruang admin" selected={pathname === '/admin'} onPress={() => goTo('/admin')} />
            <DrawerMenuItem code="05" label="Catatan perubahan" selected={pathname === '/admin/audit'} onPress={() => goTo('/admin/audit')} />
            <DrawerMenuItem code="06" label="Kalender hari libur" selected={pathname === '/admin/holidays'} onPress={() => goTo('/admin/holidays')} />
          </> : null}
        </ScrollView>
        <View style={styles.drawerFooter}>
          <View style={styles.drawerUserMark}><Text style={styles.drawerUserMarkText}>{user.role === 'admin' ? 'A' : 'P'}</Text></View>
          <View style={styles.drawerUserCopy}><Text style={styles.drawerUserName}>{user.role === 'admin' ? 'Admin kantor' : 'Pegawai'}</Text><Text style={styles.drawerUserRole}>Akun aktif</Text></View>
          <Pressable hoverScale={1.006} pressScale={0.99} accessibilityRole="button" accessibilityLabel="Keluar dari akun" disabled={loggingOut} onPress={() => void handleLogout()} style={[styles.drawerLogout, loggingOut && styles.drawerLogoutDisabled]}><Text style={styles.drawerLogoutText}>{loggingOut ? '…' : 'Keluar'}</Text></Pressable>
        </View>
        </View>
        <View pointerEvents="none" style={styles.drawerPeekRail} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={drawerOpen ? 'Tutup drawer navigasi' : 'Buka drawer navigasi'}
          accessibilityHint="Drawer berada di sisi kiri layar dan tetap terlihat sedikit saat tertutup."
          accessibilityState={{ expanded: drawerOpen }}
          hoverScale={1.006}
          pressScale={0.99}
          onPress={() => setDrawerOpenPath(drawerOpen ? null : pathname)}
          android_ripple={{ color: 'rgba(47,111,237,0.14)' }}
          style={({ pressed }) => [styles.drawerHandle, compactNative && styles.drawerHandleCompactNative, pressed && styles.drawerHandlePressed]}
        >
          <View style={[styles.drawerHandleIcon, compactNative && styles.drawerHandleIconCompactNative]}>
            <View style={styles.drawerHandleRail} />
            <Text style={styles.drawerHandleArrow}>{drawerOpen ? '‹' : '›'}</Text>
          </View>
          {!compactNative ? <Text style={styles.drawerHandleLabel}>{drawerOpen ? 'TUTUP' : 'MENU'}</Text> : null}
        </Pressable>
      </Animated.View>
    </View> : null}
    {user && !isPublic && smallViewport ? <View style={[styles.bottomNavigation, { paddingBottom: Math.max(6, insets.bottom) }]}>
      <BottomNavigationItem icon="⌂" label="Beranda" selected={pathname === '/' || pathname.startsWith('/report/')} onPress={() => goTo('/')} />
      <BottomNavigationItem icon="▦" label="Kalender" selected={pathname === '/calendar'} onPress={() => goTo('/calendar')} />
      <BottomNavigationItem icon="◉" label="Profil" selected={pathname === '/profile'} onPress={() => goTo('/profile')} />
      <BottomNavigationItem icon="•••" label="Menu" selected={['/more', '/conflicts', '/restore-requests'].includes(pathname) || pathname.startsWith('/admin')} onPress={() => goTo('/more')} />
    </View> : null}
  </View>;
}

function BottomNavigationItem({ icon, label, selected, onPress }: { icon: string; label: string; selected: boolean; onPress: () => void }) {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected }}
    onPress={onPress}
    style={({ pressed }) => [styles.bottomNavigationItem, selected && styles.bottomNavigationItemSelected, pressed && styles.bottomNavigationItemPressed]}
  >
    <Text style={[styles.bottomNavigationIcon, selected && styles.bottomNavigationIconSelected]}>{icon}</Text>
    <Text numberOfLines={1} style={[styles.bottomNavigationLabel, selected && styles.bottomNavigationLabelSelected]}>{label}</Text>
  </Pressable>;
}

function DrawerMenuItem({ code, label, selected, onPress }: { code: string; label: string; selected: boolean; onPress: () => void }) {
  return <Pressable hoverScale={1.006} pressScale={0.99} accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [styles.drawerItem, selected && styles.drawerItemSelected, pressed && styles.drawerItemPressed]}>
    <Text style={[styles.drawerCode, selected && styles.drawerCodeSelected]}>{code}</Text>
    <Text style={[styles.drawerLabel, selected && styles.drawerLabelSelected]}>{label}</Text>
    {selected ? <View style={styles.drawerActiveMark} /> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  appFrame: { flex: 1, backgroundColor: colors.page, ...pageBackground },
  navigatorRoot: { flex: 1, backgroundColor: 'transparent' },
  stackViewport: { flex: 1, minWidth: 0 },
  stackViewportCompactNative: { marginLeft: 32 },
  bottomNavigation: { minHeight: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 4, paddingHorizontal: 8, paddingTop: 5, backgroundColor: 'rgba(255,255,255,0.98)', borderTopWidth: 1, borderTopColor: colors.blueLine, boxShadow: '0 -4px 18px rgba(23,59,112,0.08)', zIndex: 20 },
  bottomNavigationItem: { flex: 1, minWidth: 44, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 4, borderRadius: 12 },
  bottomNavigationItemSelected: { backgroundColor: colors.blueSoft },
  bottomNavigationItemPressed: { opacity: 0.78, transform: [{ scale: 0.97 }] },
  bottomNavigationIcon: { minHeight: 20, color: colors.muted, fontSize: 18, lineHeight: 21, fontWeight: '600', textAlign: 'center' },
  bottomNavigationIconSelected: { color: colors.blueDeep },
  bottomNavigationLabel: { color: colors.muted, fontSize: 10, lineHeight: 13, fontWeight: '600' },
  bottomNavigationLabelSelected: { color: colors.blueDeep },
  drawerLayer: { zIndex: 100, elevation: 24 },
  drawerScrim: { zIndex: 0, backgroundColor: 'rgba(8, 24, 38, 0.46)' },
  drawerPanel: { position: 'absolute', top: 0, bottom: 0, left: 0, zIndex: 1, paddingHorizontal: 17, paddingTop: 18, paddingBottom: 18, backgroundColor: colors.surface, borderRightWidth: 2, borderRightColor: colors.blueLine, elevation: 26, boxShadow: '10px 0 30px rgba(8,24,38,0.20)', ...(Platform.OS !== 'web' ? glassSurface : {}) },
  drawerContent: { flex: 1 },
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
  drawerFooter: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 9, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 },
  drawerUserMark: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.blueSoft, borderWidth: 1, borderColor: colors.blueLine },
  drawerUserMarkText: { color: colors.blueDeep, fontSize: 13, fontWeight: '700' },
  drawerUserCopy: { flex: 1 },
  drawerUserName: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  drawerUserRole: { color: colors.muted, fontSize: 10, marginTop: 2 },
  drawerLogout: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 9, borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 8 },
  drawerLogoutDisabled: { opacity: 0.6 },
  drawerLogoutText: { color: colors.danger, fontSize: 10, fontWeight: '600' },
  drawerPeekRail: { position: 'absolute', top: 0, right: 0, bottom: 0, width: 4, backgroundColor: colors.blue },
  drawerHandle: { position: 'absolute', top: '44%', right: -28, width: 56, height: 78, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1.5, borderColor: colors.blueLine, borderLeftWidth: 0, borderTopRightRadius: 16, borderBottomRightRadius: 16, backgroundColor: colors.surface, elevation: 28, boxShadow: '8px 4px 18px rgba(8,24,38,0.16)' },
  drawerHandleCompactNative: { right: 0, width: 32, height: 72, gap: 0, borderTopRightRadius: 12, borderBottomRightRadius: 12 },
  drawerHandlePressed: { backgroundColor: colors.blueSoft },
  drawerHandleIcon: { width: 34, height: 32, flexDirection: 'row', alignItems: 'center', borderRadius: 10, overflow: 'hidden', backgroundColor: colors.blueDeep },
  drawerHandleIconCompactNative: { width: 27, height: 32, borderRadius: 8 },
  drawerHandleRail: { width: 5, alignSelf: 'stretch', backgroundColor: colors.accentBright },
  drawerHandleArrow: { flex: 1, color: colors.surface, fontSize: 22, lineHeight: 28, fontWeight: '600', textAlign: 'center', marginTop: -2 },
  drawerHandleLabel: { color: colors.blueDeep, fontSize: 8, lineHeight: 11, fontWeight: '700', letterSpacing: 0.8 },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 36, backgroundColor: colors.page, ...pageBackground },
  loadingCard: { width: '100%', maxWidth: 470, paddingHorizontal: 25, paddingVertical: 25, borderWidth: 1, borderRadius: 22, ...glassSurface },
  loadingBrand: { alignItems: 'flex-start', marginBottom: 24 },
  loadingIndicatorRow: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  loadingIndicatorWell: { width: 58, height: 58, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(37,99,235,0.12)', borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.72)' },
  loadingCopy: { flex: 1, minWidth: 0 },
  loadingTitle: { color: colors.ink, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  loadingText: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 3 },
  loadingFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(37,99,235,0.12)', paddingTop: 15, marginTop: 22 },
  loadingFootMark: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  loadingFootText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
});

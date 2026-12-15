import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors, glassSurface, pageBackground } from '../lib/theme';
import { Redirect, useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AccessibilityInfo, ActivityIndicator, Animated, BackHandler, Easing, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useEffect, useState } from 'react';
import { useFonts } from 'expo-font';
import { AppText as Text } from '../components/app-text';
import { BrandLockup } from '../components/brand';
import { ToastProvider, useToast } from '../components/toast';
import { initializeDatabase } from '../lib/local/sqlite';
import { firebaseErrorMessage, SessionProvider, useSession } from '../lib/session';
import { Stack } from '../lib/navigation-stack';
import { WorkspaceSyncProvider } from '../lib/workspace-sync';
import { documentTypes, isDocumentKind, type DocumentKind } from '../lib/document-types';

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
  const { type } = useGlobalSearchParams<{ type?: string }>();
  const router = useRouter();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [drawerOpenPath, setDrawerOpenPath] = useState<string | null>(null);
  const [drawerHandleHovered, setDrawerHandleHovered] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const desktopWeb = Platform.OS === 'web' && width >= 1120;
  const smallViewport = width < 400;
  const useBottomNavigation = smallViewport || Platform.OS !== 'web';
  const useDrawerNavigation = !smallViewport && Platform.OS === 'web';
  const drawerWidth = desktopWeb ? 292 : Math.min(304, Math.max(Math.min(260, width - 48), width * 0.86));
  const drawerPeek = 14;
  const drawerOpen = drawerOpenPath === pathname;
  const [drawerTranslate] = useState(() => new Animated.Value(-(drawerWidth - drawerPeek)));
  const [scrimOpacity] = useState(() => new Animated.Value(0));
  const publicRoutes = ['/login', '/register', '/verify-email', '/forgot-password', '/reset-password', '/auth-action'];
  const isPublic = publicRoutes.includes(pathname);
  const authEntry = pathname === '/login' || pathname === '/register';
  const selectedDocumentKind: DocumentKind | null = isDocumentKind(type) ? type : null;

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

  useEffect(() => {
    if (Platform.OS !== 'android' || !user || pathname !== '/' || !selectedDocumentKind) return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.dismissTo('/documents');
      return true;
    });

    return () => subscription.remove();
  }, [pathname, router, selectedDocumentKind, user]);

  if (!ready) return <StartupLoading />;
  if (!user && !isPublic) return <Redirect href="/login" />;
  if (user && authEntry) return <Redirect href="/documents" />;
  if (user?.role !== 'admin' && pathname.startsWith('/admin')) return <Redirect href="/documents" />;

  const goTo = (path: '/' | '/calendar' | '/profile' | '/more' | '/conflicts' | '/admin' | '/admin/audit' | '/admin/holidays') => {
    setDrawerOpenPath(null);
    if (path === '/' && !selectedDocumentKind) {
      router.replace('/documents');
      return;
    }
    const destination = selectedDocumentKind ? { pathname: path, params: { type: selectedDocumentKind } } as never : path;
    if (path === '/' || path === '/calendar') {
      router.navigate(destination as never);
      return;
    }
    router.replace(destination as never);
  };

  const goToDocument = (kind: DocumentKind) => {
    setDrawerOpenPath(null);
    router.replace({ pathname: '/', params: { type: kind } });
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
    <View style={styles.stackViewport}>
      <Stack screenOptions={({ route }) => {
        return {
          headerShown: false,
          contentStyle: Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : { backgroundColor: 'transparent' },
          animation: reduceMotion ? 'none' : 'fade',
          animationDuration: reduceMotion ? 0 : 180,
          animationTypeForReplace: 'push',
        };
      }} />
    </View>

    {user && !isPublic && pathname !== '/documents' && useDrawerNavigation ? <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.drawerLayer]}>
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
          <Text style={styles.drawerSectionLabel}>JENIS DOKUMEN</Text>
          {documentTypes.map((document) => <DrawerMenuItem
            key={document.kind}
            code={document.code}
            label={document.name}
            selected={selectedDocumentKind === document.kind && (pathname === '/' || pathname.startsWith('/report/'))}
            onPress={() => goToDocument(document.kind)}
          />)}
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
          pressScale={1}
          onPress={() => setDrawerOpenPath(drawerOpen ? null : pathname)}
          onHoverIn={() => setDrawerHandleHovered(Platform.OS === 'web')}
          onHoverOut={() => setDrawerHandleHovered(false)}
          android_ripple={{ color: 'rgba(47,111,237,0.14)' }}
          style={({ pressed }) => [styles.drawerHandle, drawerHandleHovered && styles.drawerHandleHovered, pressed && styles.drawerHandlePressed]}
        >
          <Text style={styles.drawerHandleArrow}>{drawerOpen ? '‹' : '›'}</Text>
        </Pressable>
      </Animated.View>
    </View> : null}
    {user && !isPublic && pathname !== '/documents' && useBottomNavigation ? <View style={[styles.bottomNavigation, { paddingBottom: Math.max(6, insets.bottom) }]}>
      <BottomNavigationItem icon="⌂" label="Beranda" selected={pathname === '/' || pathname.startsWith('/report/')} onPress={() => goTo('/')} />
      <BottomNavigationItem icon="▦" label="Kalender" selected={pathname === '/calendar'} onPress={() => goTo('/calendar')} />
      <BottomNavigationItem icon="◉" label="Profil" selected={pathname === '/profile'} onPress={() => goTo('/profile')} />
      <BottomNavigationItem icon="•••" label="Menu" selected={['/more', '/conflicts', '/restore-requests'].includes(pathname) || pathname.startsWith('/admin')} onPress={() => goTo('/more')} />
    </View> : null}
  </View>;
}

function BottomNavigationItem({ icon, label, selected, onPress }: { icon: string; label: string; selected: boolean; onPress: () => void }) {
  const [hovered, setHovered] = useState(false);
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected }}
    onPress={onPress}
    hoverScale={1}
    onHoverIn={() => setHovered(Platform.OS === 'web')}
    onHoverOut={() => setHovered(false)}
    style={({ pressed }) => [styles.bottomNavigationItem, hovered && styles.bottomNavigationItemHovered, selected && styles.bottomNavigationItemSelected, pressed && styles.bottomNavigationItemPressed]}
  >
    <Text style={[styles.bottomNavigationIcon, selected && styles.bottomNavigationIconSelected]}>{icon}</Text>
    <Text numberOfLines={1} style={[styles.bottomNavigationLabel, selected && styles.bottomNavigationLabelSelected]}>{label}</Text>
  </Pressable>;
}

function DrawerMenuItem({ code, label, selected, onPress }: { code: string; label: string; selected: boolean; onPress: () => void }) {
  const [hovered, setHovered] = useState(false);
  return <Pressable hoverScale={1} pressScale={0.99} accessibilityRole="button" accessibilityState={{ selected }} onHoverIn={() => setHovered(Platform.OS === 'web')} onHoverOut={() => setHovered(false)} onPress={onPress} style={({ pressed }) => [styles.drawerItem, hovered && styles.drawerItemHovered, selected && styles.drawerItemSelected, pressed && styles.drawerItemPressed]}>
    <Text style={[styles.drawerCode, selected && styles.drawerCodeSelected]}>{code}</Text>
    <Text style={[styles.drawerLabel, selected && styles.drawerLabelSelected]}>{label}</Text>
    {selected ? <View style={styles.drawerActiveMark} /> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  appFrame: { flex: 1, backgroundColor: '#BCE7DF', ...pageBackground },
  navigatorRoot: { flex: 1, backgroundColor: 'transparent' },
  stackViewport: { flex: 1, minWidth: 0 },
  bottomNavigation: { minHeight: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 4, paddingHorizontal: 8, paddingTop: 5, backgroundColor: 'rgba(247,252,252,0.76)', backgroundImage: 'linear-gradient(120deg, rgba(255,255,255,0.9), rgba(247,252,252,0.74) 55%, rgba(165,236,229,0.28))', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(18px) saturate(150%)', boxShadow: '0 -8px 24px rgba(14,76,67,0.12), inset 0 1px 0 rgba(255,255,255,0.94)', zIndex: 20 },
  bottomNavigationItem: { flex: 1, minWidth: 44, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 4, borderRadius: 12 },
  bottomNavigationItemSelected: { backgroundColor: colors.blueSoft },
  bottomNavigationItemHovered: { borderWidth: 1, borderColor: 'rgba(6,170,147,0.46)', backgroundColor: 'rgba(227,248,244,0.72)' },
  bottomNavigationItemPressed: { opacity: 0.78, transform: [{ scale: 0.97 }] },
  bottomNavigationIcon: { minHeight: 20, color: colors.muted, fontSize: 18, lineHeight: 21, fontWeight: '600', textAlign: 'center' },
  bottomNavigationIconSelected: { color: colors.blueDeep },
  bottomNavigationLabel: { color: colors.muted, fontSize: 10, lineHeight: 13, fontWeight: '600' },
  bottomNavigationLabelSelected: { color: colors.blueDeep },
  drawerLayer: { zIndex: 100, elevation: 24 },
  drawerScrim: { zIndex: 0, backgroundColor: 'rgba(8, 24, 38, 0.46)' },
  drawerPanel: { position: 'absolute', top: 12, bottom: 12, left: 12, zIndex: 1, paddingHorizontal: 17, paddingTop: 17, paddingBottom: 14, backgroundColor: 'rgba(247,252,252,0.82)', backgroundImage: 'linear-gradient(150deg, rgba(255,255,255,0.96), rgba(247,252,252,0.82) 55%, rgba(165,236,229,0.36))', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.96)', borderRadius: 25, backdropFilter: 'blur(24px) saturate(165%)', elevation: 26, boxShadow: '12px 10px 36px rgba(14,76,67,0.2), inset 0 1px 0 rgba(255,255,255,0.98)', ...(Platform.OS !== 'web' ? glassSurface : {}) },
  drawerContent: { flex: 1 },
  drawerHeader: { minHeight: 86, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(14,76,67,0.11)' },
  drawerBrand: { gap: 8 },
  drawerTitle: { color: colors.ink, fontSize: 19, fontWeight: '700', marginTop: 3 },
  drawerClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.blueSoft },
  drawerCloseText: { color: colors.blueDeep, fontSize: 26, lineHeight: 30 },
  drawerItems: { flex: 1, paddingTop: 12 },
  drawerItemsContent: { gap: 7, paddingBottom: 12 },
  drawerSectionLabel: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 1.05, marginTop: 14, marginBottom: 3, paddingHorizontal: 6 },
  drawerItem: { minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, borderWidth: 1.5, borderColor: 'transparent', borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.24)' },
  drawerItemHovered: { borderColor: 'rgba(6,170,147,0.44)', backgroundColor: 'rgba(227,248,244,0.78)' },
  drawerItemPressed: { backgroundColor: 'rgba(227,248,244,0.94)' },
  drawerItemSelected: { backgroundColor: colors.blueDeep, borderColor: 'rgba(96,228,214,0.78)', boxShadow: '0 5px 16px rgba(14,76,67,0.2)' },
  drawerCode: { minWidth: 25, color: colors.accent, fontSize: 10, fontWeight: '700' },
  drawerCodeSelected: { color: colors.accentBright },
  drawerLabel: { flex: 1, color: colors.inkSoft, fontSize: 13, fontWeight: '500' },
  drawerLabelSelected: { color: colors.surface },
  drawerActiveMark: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accentBright },
  drawerFooter: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 9, borderTopWidth: 1, borderTopColor: 'rgba(14,76,67,0.12)', paddingHorizontal: 5, paddingTop: 12 },
  drawerUserMark: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.blueSoft, borderWidth: 1, borderColor: colors.blueLine },
  drawerUserMarkText: { color: colors.blueDeep, fontSize: 13, fontWeight: '700' },
  drawerUserCopy: { flex: 1 },
  drawerUserName: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  drawerUserRole: { color: colors.muted, fontSize: 10, marginTop: 2 },
  drawerLogout: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 9, borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 8 },
  drawerLogoutDisabled: { opacity: 0.6 },
  drawerLogoutText: { color: colors.danger, fontSize: 10, fontWeight: '600' },
  drawerPeekRail: { position: 'absolute', top: 16, right: 1, bottom: 16, width: 3, borderRadius: 2, backgroundColor: colors.accent },
  drawerHandle: { position: 'absolute', top: '46%', right: -18, width: 36, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.98)', borderRadius: 14, backgroundColor: 'rgba(247,252,252,0.94)', backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.98), rgba(227,248,244,0.92))', backdropFilter: 'blur(18px) saturate(150%)', elevation: 28, boxShadow: '5px 4px 16px rgba(14,76,67,0.18)', transitionDuration: '180ms', transitionProperty: 'transform, box-shadow, background-color' },
  drawerHandleHovered: { transform: [{ translateX: 2 }], boxShadow: '10px 8px 28px rgba(14,76,67,0.26)' },
  drawerHandlePressed: { backgroundColor: colors.accentSoft, transform: [{ scale: 0.97 }] },
  drawerHandleArrow: { color: colors.blueDeep, fontSize: 25, lineHeight: 30, fontWeight: '600', textAlign: 'center', marginTop: -2 },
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

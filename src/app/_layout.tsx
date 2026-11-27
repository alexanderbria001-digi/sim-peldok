import { colors } from '../lib/theme';
import { Redirect, usePathname } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AccessibilityInfo, ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { useEffect, useState } from 'react';
import { useFonts } from 'expo-font';
import { AppText as Text } from '../components/app-text';
import { initializeDatabase } from '../lib/local/sqlite';
import { SessionProvider, useSession } from '../lib/session';
import { Stack } from '../lib/navigation-stack';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    InterVariable: require('../../assets/fonts/InterVariable.ttf'),
  });

  if (!fontsLoaded && !fontError && Platform.OS !== 'web') {
    return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Menyiapkan SIMPEL…</Text></View>;
  }

  return (
    <SQLiteProvider databaseName="simpel.db" onInit={initializeDatabase}>
      <SessionProvider>
        <SafeAreaProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </SafeAreaProvider>
      </SessionProvider>
    </SQLiteProvider>
  );
}

function RootNavigator() {
  const { user, ready } = useSession();
  const pathname = usePathname();
  const [reduceMotion, setReduceMotion] = useState(false);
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

  if (!ready) return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Menyiapkan SIMPEL…</Text></View>;
  if (!user && !isPublic) return <Redirect href="/login" />;
  if (user && authEntry) return <Redirect href={user.role === 'admin' ? '/admin' : '/'} />;
  if (user?.role !== 'admin' && pathname.startsWith('/admin')) return <Redirect href="/" />;

  return (
    <Stack screenOptions={{
      headerShown: false,
      contentStyle: { backgroundColor: colors.page },
      animation: reduceMotion ? 'none' : 'fade_from_bottom',
    }} />
  );
}

const styles = StyleSheet.create({ loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }, loadingText: { color: colors.muted, fontSize: 13 } });

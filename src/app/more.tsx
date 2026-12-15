import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { AppText as Text } from '../components/app-text';
import { PageHeader } from '../components/ui';
import { firebaseErrorMessage, useSession } from '../lib/session';
import { useToast } from '../components/toast';
import { colors, glassSurface, shadows } from '../lib/theme';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { documentTypes } from '../lib/document-types';

type MenuDestination = '/conflicts' | '/restore-requests' | '/admin' | '/admin/audit' | '/admin/holidays';

export default function MoreScreen() {
  const { user, logout } = useSession();
  const router = useRouter();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const showToast = useToast();
  const [loggingOut, setLoggingOut] = useState(false);
  const admin = user?.role === 'admin';
  const generalItems: { title: string; description: string; destination: MenuDestination; marker: string }[] = [
    { title: 'Konflik versi', description: 'Tinjau draft yang perlu diselaraskan antarperangkat.', destination: '/conflicts', marker: '↻' },
    { title: 'Draft tersembunyi', description: 'Lihat draft yang disembunyikan dari ruang kerja.', destination: '/restore-requests', marker: '◷' },
  ];
  const adminItems: { title: string; description: string; destination: MenuDestination; marker: string }[] = [
    { title: 'Ruang admin', description: 'Bantu pegawai mengelola dan melanjutkan draft.', destination: '/admin', marker: 'AD' },
    { title: 'Catatan perubahan', description: 'Lihat perubahan yang dilakukan pada draft.', destination: '/admin/audit', marker: '≡' },
    { title: 'Kalender hari libur', description: 'Kelola hari libur yang digunakan pada pengingat.', destination: '/admin/holidays', marker: '▦' },
  ];

  const open = (destination: MenuDestination) => router.replace(destination);
  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      showToast('Anda sudah keluar dari akun.');
    } catch (error) {
      showToast(`Keluar dari akun belum berhasil. ${firebaseErrorMessage(error)}`, 'error');
    } finally {
      setLoggingOut(false);
    }
  };

  return <ScrollView contentContainerStyle={styles.content}>
    <PageHeader eyebrow="NAVIGASI SIMPEL-DOK" title="Menu lainnya" description="Akses fitur tambahan dan pengelolaan kantor." />
    <MenuSection title="JENIS DOKUMEN">
      {documentTypes.map((document) => <MenuRow
        key={document.kind}
        title={document.name}
        description={document.available ? 'Buka ruang kerja dan daftar draft Perjadin.' : 'Formulir belum tersedia.'}
        marker={document.code}
        selected={type === document.kind}
        onPress={() => router.replace({ pathname: '/', params: { type: document.kind } })}
      />)}
    </MenuSection>
    <MenuSection title="FITUR PEGAWAI">
      {generalItems.map((item) => <MenuRow key={item.destination} {...item} onPress={() => open(item.destination)} />)}
    </MenuSection>
    {admin ? <MenuSection title="PENGELOLAAN KANTOR">
      {adminItems.map((item) => <MenuRow key={item.destination} {...item} onPress={() => open(item.destination)} />)}
    </MenuSection> : null}
    <View style={styles.accountCard}>
      <View style={styles.accountMark}><Text style={styles.accountMarkText}>{admin ? 'A' : 'P'}</Text></View>
      <View style={styles.accountCopy}>
        <Text style={styles.accountName}>{admin ? 'Admin kantor' : 'Pegawai'}</Text>
        <Text style={styles.accountRole}>Akun aktif</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Keluar dari akun" disabled={loggingOut} onPress={() => void handleLogout()} style={({ pressed }) => [styles.logout, pressed && styles.logoutPressed, loggingOut && styles.disabled]}>
        {loggingOut ? <ActivityIndicator size="small" color={colors.danger} /> : <Text style={styles.logoutText}>Keluar</Text>}
      </Pressable>
    </View>
  </ScrollView>;
}

function MenuSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.section}>
    <Text style={styles.sectionTitle}>{title}</Text>
    <View style={styles.sectionCard}>{children}</View>
  </View>;
}

function MenuRow({ title, description, marker, onPress, selected = false }: { title: string; description: string; marker: string; onPress: () => void; selected?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [styles.menuRow, selected && styles.menuRowSelected, pressed && styles.menuRowPressed]}>
    <View style={[styles.menuMarker, selected && styles.menuMarkerSelected]}><Text style={styles.menuMarkerText}>{marker}</Text></View>
    <View style={styles.menuCopy}>
      <Text style={styles.menuTitle}>{title}</Text>
      <Text style={styles.menuDescription}>{description}</Text>
    </View>
    <Text style={styles.menuArrow}>›</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 28 },
  section: { marginBottom: 18 },
  sectionTitle: { color: colors.blueDeep, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, marginBottom: 8 },
  sectionCard: { overflow: 'hidden', borderWidth: 1.5, borderColor: colors.line, borderRadius: 15, backgroundColor: colors.surface, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) },
  menuRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  menuRowPressed: { backgroundColor: colors.blueSoft },
  menuRowSelected: { backgroundColor: colors.blueSoft },
  menuMarker: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11, borderWidth: 1, borderColor: colors.blueLine, backgroundColor: colors.blueSoft },
  menuMarkerSelected: { borderColor: colors.blue, backgroundColor: colors.surface },
  menuMarkerText: { color: colors.blueDeep, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  menuCopy: { flex: 1, minWidth: 0 },
  menuTitle: { color: colors.ink, fontSize: 14, lineHeight: 18, fontWeight: '700' },
  menuDescription: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 3 },
  menuArrow: { color: colors.blue, fontSize: 25, lineHeight: 30, paddingHorizontal: 3 },
  accountCard: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 14, backgroundColor: colors.surface, ...(Platform.OS !== 'web' ? glassSurface : {}) },
  accountMark: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.blueSoft },
  accountMarkText: { color: colors.blueDeep, fontSize: 14, fontWeight: '700' },
  accountCopy: { flex: 1 },
  accountName: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  accountRole: { color: colors.muted, fontSize: 11, marginTop: 2 },
  logout: { minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 11, borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 10, backgroundColor: colors.dangerSoft },
  logoutPressed: { opacity: 0.78, transform: [{ scale: 0.97 }] },
  logoutText: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});

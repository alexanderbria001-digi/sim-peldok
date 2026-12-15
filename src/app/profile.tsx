import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors, pageBackground } from '../lib/theme';
import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from '../components/app-text';
import { useToast } from '../components/toast';
import { ActionButton, PageHeader, SurfaceCard } from '../components/ui';
import { useSQLiteContext } from 'expo-sqlite';
import { getProfile, saveProfile } from '../lib/local/sqlite';
import { type EmployeeProfile } from '../lib/report';
import { useSession } from '../lib/session';
import { isDocumentKind } from '../lib/document-types';

export default function ProfileScreen() {
  const database = useSQLiteContext();
  const router = useRouter();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const returnToWorkspace = isDocumentKind(type) ? { pathname: '/' as const, params: { type } } : '/documents';
  const session = useSession();
  const showToast = useToast();
  const { width } = useWindowDimensions();
  const smallPhone = width < 380;
  const [profile, setProfile] = useState<EmployeeProfile>({ name: '', nip: '', position: '' });
  useEffect(() => { void getProfile(database).then(setProfile); }, [database]);

  const update = (key: keyof EmployeeProfile, value: string) => { setProfile((current) => ({ ...current, [key]: value })); };
  const save = async () => {
    try {
      await saveProfile(database, profile);
      if (session.user) {
        try {
          await session.updateProfile(profile);
          showToast('Profil tersimpan ke akun dan perangkat.');
        } catch {
          showToast('Profil tersimpan di perangkat. Sinkronisasi server akan dicoba lagi nanti.', 'info');
        }
      } else showToast('Profil tersimpan di perangkat. Perubahan akun menunggu login.', 'info');
    } catch (error) {
      showToast(`Profil belum berhasil disimpan. ${error instanceof Error ? error.message : 'Coba kembali.'}`, 'error');
    }
  };

  return <ScrollView style={Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : undefined} contentContainerStyle={[styles.page, smallPhone && styles.pageSmallPhone]}>
    <PageHeader eyebrow="PENGATURAN" title="Profil pegawai" description="Identitas ini menjadi pilihan awal saat membuat laporan."  />
    <View style={[styles.profileLayout, smallPhone && styles.profileLayoutSmallPhone]}>
      <SurfaceCard style={[styles.card, smallPhone && styles.cardSmallPhone]}>
        <View style={styles.cardIntro}><Text style={styles.cardEyebrow}>IDENTITAS BAWAAN</Text><Text style={styles.cardTitle}>Data pegawai</Text><Text style={styles.cardDescription}>Informasi ini mengisi otomatis laporan saat Anda memilih “Saya sendiri”.</Text></View>
        <View style={styles.profileFields}>
          <Field compact={smallPhone} label="Nama lengkap" placeholder="Contoh: Adam Alexander Bria" value={profile.name} onChangeText={(text) => update('name', text)} />
          <Field compact={smallPhone} label="NIP" placeholder="Masukkan NIP atau -" value={profile.nip} onChangeText={(text) => update('nip', text)} />
          <Field compact={smallPhone} label="Jabatan" placeholder="Contoh: Statistisi Ahli Pertama" value={profile.position} onChangeText={(text) => update('position', text)} />
        </View>
        <View style={styles.note}><Text style={styles.noteText}>Anda tetap dapat mencantumkan identitas pegawai lain langsung di setiap laporan.</Text></View>
        <View style={styles.actions}><Pressable accessibilityRole="button" accessibilityLabel="Kembali ke beranda" style={styles.cancel} onPress={() => router.replace(returnToWorkspace)}><Text style={styles.cancelText}>← Kembali</Text></Pressable><ActionButton label="Simpan profil" onPress={() => void save()} variant="secondary" style={styles.save} /></View>
      </SurfaceCard>
      <View style={[styles.profileAside, smallPhone && styles.profileAsideSmallPhone]}>
        <View style={styles.asideMark}><Text style={styles.asideMarkText}>ID</Text></View>
        <Text style={styles.asideTitle}>Satu profil, banyak laporan</Text>
        <Text style={styles.asideCopy}>Nama, NIP, dan jabatan di sini menjadi nilai awal. Setiap draft tetap dapat menggunakan pegawai lain sebagai penandatangan.</Text>
        <View style={styles.asideDivider} />
        <Text style={styles.asideLabel}>Yang tersimpan</Text>
        <Text style={styles.asideValue}>Nama · NIP · Jabatan</Text>
      </View>
    </View>
  </ScrollView>;
}

function Field(props: { label: string; placeholder: string; value: string; onChangeText: (text: string) => void; compact?: boolean }) {
  return <View style={[styles.field, props.compact && styles.fieldCompact]}><Text style={styles.label}>{props.label}</Text><TextInput value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder} placeholderTextColor={colors.mutedSoft} style={styles.input} /></View>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 22, paddingVertical: 24, width: '100%', maxWidth: 1160, alignSelf: 'center' },
  pageSmallPhone: { width: '100%', maxWidth: '100%', minWidth: 0, alignSelf: 'stretch', paddingHorizontal: 12, paddingVertical: 14 },
  profileLayout: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 },
  profileLayoutSmallPhone: { width: '100%', minWidth: 0, flexDirection: 'column', flexWrap: 'nowrap', gap: 12 },
  card: { flex: 1, flexBasis: 620, minWidth: 0, borderRadius: 14, borderWidth: 1, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.accent, padding: 22, ...(Platform.OS === 'web' ? { backgroundColor: 'rgba(247,252,252,0.68)', borderColor: 'rgba(255,255,255,0.94)', borderRadius: 18, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 8px 22px rgba(14,76,67,0.07), inset 0 1px 0 rgba(255,255,255,0.92)' } : {}) },
  cardSmallPhone: { width: '100%', maxWidth: '100%', minWidth: 0, flex: 0, flexBasis: 'auto', alignSelf: 'stretch', padding: 15 },
  cardIntro: { marginBottom: 19, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: colors.line },
  cardEyebrow: { color: colors.blue, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  cardTitle: { color: colors.ink, fontSize: 20, fontWeight: '700', marginTop: 5 },
  cardDescription: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  profileFields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flexGrow: 1, flexBasis: 260, minWidth: 220, marginBottom: 3 },
  fieldCompact: { flexBasis: '100%', minWidth: 0 },
  label: { color: colors.inkSoft, fontSize: 13, fontWeight: '600', marginBottom: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, color: colors.inkSoft, fontSize: 15, backgroundColor: colors.surface },
  note: { backgroundColor: colors.blueSoft, padding: 13, borderWidth: 1, borderColor: colors.blueLine, borderLeftWidth: 3, borderLeftColor: colors.blue, borderRadius: 9, marginTop: 16, marginBottom: 12 },
  noteText: { color: colors.blueDeep, fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 9, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  cancel: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 14, backgroundColor: colors.surface },
  cancelText: { color: colors.danger, fontWeight: '600', fontSize: 13 },
  save: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.blueDeep, borderRadius: 9, paddingHorizontal: 16 },
  profileAside: { flex: 0.7, flexBasis: 260, minWidth: 240, padding: 20, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 14, backgroundColor: colors.surfaceTint, ...(Platform.OS === 'web' ? { borderRadius: 18, boxShadow: '0 8px 24px rgba(24, 52, 92, 0.04)' } : {}) },
  profileAsideSmallPhone: { width: '100%', maxWidth: '100%', minWidth: 0, flex: 0, flexBasis: 'auto', alignSelf: 'stretch', padding: 16 },
  asideMark: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.blueDeep },
  asideMarkText: { color: colors.surface, fontSize: 11, fontWeight: '700' },
  asideTitle: { color: colors.ink, fontSize: 17, lineHeight: 23, fontWeight: '700', marginTop: 16 },
  asideCopy: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: 7 },
  asideDivider: { height: 1, backgroundColor: colors.blueLine, marginVertical: 17 },
  asideLabel: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  asideValue: { color: colors.blueDeep, fontSize: 13, fontWeight: '700', marginTop: 5 },
});

import { colors, shadows } from '../lib/theme';
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from '../components/app-text';
import { AndroidMenuButton } from '../components/android-navigation';
import { useSQLiteContext } from 'expo-sqlite';
import { getProfile, saveProfile } from '../lib/local/sqlite';
import { type EmployeeProfile } from '../lib/report';
import { useSession } from '../lib/session';

export default function ProfileScreen() {
  const database = useSQLiteContext();
  const router = useRouter();
  const session = useSession();
  const [profile, setProfile] = useState<EmployeeProfile>({ name: '', nip: '', position: '' });
  const [saved, setSaved] = useState('');
  useEffect(() => { void getProfile(database).then(setProfile); }, [database]);

  const update = (key: keyof EmployeeProfile, value: string) => { setSaved(''); setProfile((current) => ({ ...current, [key]: value })); };
  const save = async () => {
    await saveProfile(database, profile);
    if (session.user) {
      try { await session.updateProfile(profile); setSaved('Profil tersimpan ke akun dan perangkat.'); }
      catch { setSaved('Profil tersimpan di perangkat. Sinkronisasi server akan dicoba lagi nanti.'); }
    } else setSaved('Profil tersimpan di perangkat. Perubahan akun menunggu login.');
  };

  return <ScrollView contentContainerStyle={styles.page}>
    <View style={styles.header}><View style={styles.headerCopy}><Text style={styles.kicker}>PENGATURAN</Text><Text style={styles.title}>Profil pegawai</Text><Text style={styles.subtitle}>Identitas ini akan menjadi pilihan awal saat membuat laporan.</Text></View><AndroidMenuButton /></View>
    <View style={styles.card}>
      <Field label="Nama lengkap" placeholder="Contoh: Adam Alexander Bria" value={profile.name} onChangeText={(text) => update('name', text)} />
      <Field label="NIP" placeholder="Masukkan NIP atau -" value={profile.nip} onChangeText={(text) => update('nip', text)} />
      <Field label="Jabatan" placeholder="Contoh: Statistisi Ahli Pertama" value={profile.position} onChangeText={(text) => update('position', text)} />
      <View style={styles.note}><Text style={styles.noteText}>Identitas akun menjadi pilihan awal pada laporan. Anda tetap dapat mengisi identitas pegawai lain langsung pada setiap laporan.</Text></View>
      {saved ? <Text style={styles.savedText}>{saved}</Text> : null}
      <View style={styles.actions}><Pressable accessibilityRole="button" accessibilityLabel="Kembali ke beranda" style={styles.cancel} onPress={() => router.replace('/')}><Text style={styles.cancelText}>← Kembali</Text></Pressable><Pressable style={styles.save} onPress={() => void save()}><Text style={styles.saveText}>Simpan profil</Text></Pressable></View>
    </View>
  </ScrollView>;
}

function Field(props: { label: string; placeholder: string; value: string; onChangeText: (text: string) => void }) {
  return <View style={styles.field}><Text style={styles.label}>{props.label}</Text><TextInput value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder} placeholderTextColor={colors.mutedSoft} style={styles.input} /></View>;
}

const styles = StyleSheet.create({ page: { paddingHorizontal: 10, paddingVertical: 10, width: '100%', maxWidth: 900, alignSelf: 'center' }, header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 18, padding: 18, backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, ...shadows.raised }, headerCopy: { flex: 1, minWidth: 0 }, kicker: { color: colors.accentBright, fontSize: 12, fontWeight: '700', letterSpacing: 0.3 }, title: { color: colors.surface, fontSize: 30, fontWeight: '700', marginTop: 5 }, subtitle: { color: '#E7EEFF', fontSize: 14, lineHeight: 20, marginTop: 5 }, card: { backgroundColor: colors.surface, borderRadius: 13, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 5, borderLeftColor: colors.accent, padding: 18, ...shadows.card }, field: { marginBottom: 16 }, label: { color: colors.inkSoft, fontSize: 13, fontWeight: '500', marginBottom: 6 }, input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, color: colors.inkSoft, fontSize: 15, backgroundColor: colors.surface }, note: { backgroundColor: colors.blueSoft, padding: 11, borderLeftWidth: 3, borderLeftColor: colors.blue, marginBottom: 10 }, noteText: { color: colors.blueDeep, fontSize: 13, lineHeight: 18 }, savedText: { color: colors.success, fontSize: 13, marginBottom: 12 }, actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 9 }, cancel: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 14, backgroundColor: colors.surface }, cancelText: { color: colors.danger, fontWeight: '500', fontSize: 13 }, save: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 16 }, saveText: { color: colors.surface, fontWeight: '500', fontSize: 13 } });

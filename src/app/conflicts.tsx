import { colors, shadows } from '../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AndroidMenuButton } from '../components/android-navigation';
import { useSQLiteContext } from 'expo-sqlite';
import { useSession } from '../lib/session';
import { getLocalConflicts, type LocalConflict } from '../lib/local/sqlite';
import { resolveDraftConflict, synchronizeDrafts } from '../lib/sync';

export default function ConflictsScreen() {
  const database = useSQLiteContext(); const session = useSession(); const router = useRouter();
  const [conflicts, setConflicts] = useState<LocalConflict[]>([]); const [loading, setLoading] = useState(true); const [busyId, setBusyId] = useState(''); const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    if (session.user && !session.offline) {
      try { await synchronizeDrafts(database, session.user); } catch { /* Retain the local conflict copy for offline review. */ }
    }
    setConflicts(await getLocalConflicts(database, session.user?.role === 'admin' ? undefined : session.user?.id)); setLoading(false);
  }, [database, session.offline, session.user]);
  useFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));

  const choose = async (conflict: LocalConflict, strategy: 'server' | 'client') => {
    if (!session.user) return;
    setBusyId(conflict.conflictId); setMessage('');
    try { await resolveDraftConflict(database, conflict, session.user, strategy); setConflicts(await getLocalConflicts(database, session.user.role === 'admin' ? undefined : session.user.id)); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Konflik belum berhasil diselesaikan. Sinkronkan ulang lalu coba kembali.'); }
    finally { setBusyId(''); }
  };

  return <ScrollView contentContainerStyle={styles.page}>
    <Link href={session.user?.role === 'admin' ? '/admin' : '/'} asChild><Pressable style={styles.back}><Text style={styles.backText}>← Kembali</Text></Pressable></Link>
    <View style={styles.pageHero}><View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.kicker}>SINKRONISASI</Text><Text style={styles.title}>Tinjau konflik versi</Text><Text style={styles.subtitle}>SIMPEL-DOK menyimpan kedua versi saat perubahan dari dua perangkat atau pengguna bersamaan. Pilih versi yang dipakai atau gabungkan dengan mengedit.</Text></View><AndroidMenuButton /></View></View>
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
    {loading ? <ActivityIndicator color={colors.accent} /> : conflicts.length === 0 ? <View style={styles.card}><Text style={styles.cardTitle}>Tidak ada konflik terbuka</Text><Text style={styles.body}>Draft Anda tersinkron tanpa perubahan yang saling bertabrakan.</Text></View> : conflicts.map((item) => <View key={item.conflictId} style={styles.card}>
      <Text style={styles.cardTitle}>{item.localData.employeeName || 'Laporan tanpa nama'} · {item.localData.purpose || 'Tujuan belum diisi'}</Text>
      <Text style={styles.body}>Versi server {item.serverVersion} dibanding perubahan perangkat. Terjadi {new Date(item.createdAt).toLocaleString('id-ID')}.</Text>
      <View style={styles.compare}><View style={styles.versionServer}><Text style={styles.versionTitleServer}>Versi server</Text><Text style={styles.body}>Nama: {item.serverData.employeeName || '—'}</Text><Text style={styles.body}>Tujuan: {item.serverData.purpose || '—'}</Text><Text style={styles.body}>Kegiatan: {item.serverData.activities.length}</Text></View><View style={styles.versionLocal}><Text style={styles.versionTitleLocal}>Versi perangkat</Text><Text style={styles.body}>Nama: {item.localData.employeeName || '—'}</Text><Text style={styles.body}>Tujuan: {item.localData.purpose || '—'}</Text><Text style={styles.body}>Kegiatan: {item.localData.activities.length}</Text></View></View>
      <View style={styles.actions}>
        <Pressable disabled={Boolean(busyId)} style={styles.outlineButton} onPress={() => void choose(item, 'server')}><Text style={styles.outlineText}>{busyId === item.conflictId ? 'Menyimpan…' : 'Gunakan server'}</Text></Pressable>
        <Pressable disabled={Boolean(busyId)} style={styles.outlineButton} onPress={() => void choose(item, 'client')}><Text style={styles.outlineText}>Gunakan perangkat</Text></Pressable>
        <Pressable style={styles.primaryButton} onPress={() => router.push({ pathname: '/report/[id]', params: { id: item.draftId, conflictId: item.conflictId } })}><Text style={styles.primaryText}>Edit gabungan</Text></Pressable>
      </View>
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({ page: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 42, width: '100%', maxWidth: 1280, alignSelf: 'center' }, pageHero: { backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, padding: 18, marginBottom: 16, ...shadows.raised }, back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 12 }, backText: { color: colors.blue, fontSize: 13, fontWeight: '500' }, kicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 0.3, fontWeight: '600' }, title: { color: colors.surface, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 5 }, subtitle: { color: '#E7EEFF', fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 0, maxWidth: 820 }, notice: { backgroundColor: colors.warningSoft, borderRadius: 9, padding: 12, marginBottom: 12 }, noticeText: { color: colors.warning, fontSize: 12 }, card: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.warning, borderRadius: 13, padding: 18, marginBottom: 12, ...shadows.card }, cardTitle: { color: colors.inkSoft, fontSize: 16, fontWeight: '500' }, body: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 }, compare: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }, versionServer: { flex: 1, minWidth: 220, backgroundColor: colors.successSoft, borderLeftWidth: 3, borderLeftColor: colors.success, padding: 11 }, versionTitleServer: { color: colors.success, fontSize: 14, fontWeight: '600', marginBottom: 5 }, versionLocal: { flex: 1, minWidth: 220, backgroundColor: colors.blueSoft, borderLeftWidth: 3, borderLeftColor: colors.blue, padding: 11 }, versionTitleLocal: { color: colors.blueDeep, fontSize: 14, fontWeight: '600', marginBottom: 5 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }, outlineButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12 }, outlineText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, primaryButton: { minHeight: 46, justifyContent: 'center', backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 14 }, primaryText: { color: colors.surface, fontSize: 13, fontWeight: '500' } });

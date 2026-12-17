import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors, glassSurface, pageBackground, shadows } from '../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { PageHeader } from '../components/ui';
import { useToast } from '../components/toast';
import { useSQLiteContext } from 'expo-sqlite';
import { useSession } from '../lib/session';
import { getLocalConflicts, saveLocalConflict, type LocalConflict } from '../lib/local/sqlite';
import { clearDraftConflictAsAdmin, resolveDraftConflict } from '../lib/sync';

import { useWorkspaceFocusEffect } from '../lib/workspace-sync';

export default function ConflictsScreen() {
  const database = useSQLiteContext(); const session = useSession(); const router = useRouter();
  const showToast = useToast();
  const { width } = useWindowDimensions();
  const smallPhone = width < 380;
  const [conflicts, setConflicts] = useState<LocalConflict[]>([]); const [loading, setLoading] = useState(true); const [busyId, setBusyId] = useState(''); const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    setConflicts(await getLocalConflicts(database, session.user?.role === 'admin' ? undefined : session.user?.id)); setLoading(false);
  }, [database, session.user]);
  useWorkspaceFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));

  const choose = async (conflict: LocalConflict, strategy: 'server' | 'client') => {
    if (!session.user) return;
    setBusyId(conflict.conflictId); setMessage('');
    try {
      await resolveDraftConflict(database, conflict, session.user, strategy);
      setConflicts(await getLocalConflicts(database, session.user.role === 'admin' ? undefined : session.user.id));
      showToast(strategy === 'server' ? 'Versi server diterapkan. Konflik selesai.' : 'Versi perangkat diterapkan. Konflik selesai.');
    }
    catch (error) { const message = error instanceof Error ? error.message : 'Konflik belum berhasil diselesaikan. Sinkronkan ulang lalu coba kembali.'; setMessage(message); showToast(message, 'error'); }
    finally { setBusyId(''); }
  };

  const activateExports = async (conflict: LocalConflict) => {
    setBusyId(conflict.conflictId); setMessage('');
    try {
      await saveLocalConflict(database, { ...conflict, exportEnabled: true });
      showToast('Ekspor untuk versi perangkat diaktifkan.', 'info');
      router.push({ pathname: '/report/[id]', params: { id: conflict.draftId, conflictId: conflict.conflictId } });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Fitur ekspor belum berhasil diaktifkan. Coba kembali.';
      setMessage(message);
      showToast(message, 'error');
    } finally { setBusyId(''); }
  };

  const markCleared = async (conflict: LocalConflict) => {
    if (session.user?.role !== 'admin') return;
    setBusyId(conflict.conflictId); setMessage('');
    try {
      await clearDraftConflictAsAdmin(database, conflict, session.user);
      await refresh();
      showToast('Konflik ditandai selesai. Versi server tetap digunakan.');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Konflik belum berhasil ditandai selesai. Sinkronkan ulang lalu coba kembali.';
      setMessage(errorMessage);
      showToast(errorMessage, 'error');
    } finally { setBusyId(''); }
  };

  return <ScrollView style={Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : undefined} contentContainerStyle={[styles.page, smallPhone && styles.pageSmallPhone]}>
    <Link href={session.user?.role === 'admin' ? '/admin' : '/'} asChild><Pressable style={styles.back}><Text style={styles.backText}>← Kembali</Text></Pressable></Link>
    <PageHeader eyebrow="SINKRONISASI" title="Tinjau konflik versi" description="SIMPEL-DOK menyimpan kedua versi saat perubahan dari dua perangkat atau pengguna bersamaan. Pilih versi yang dipakai atau gabungkan dengan mengedit."  />
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
    {loading ? <ActivityIndicator color={colors.accent} /> : conflicts.length === 0 ? <View style={[styles.card, smallPhone && styles.cardSmallPhone]}><Text style={styles.cardTitle}>Tidak ada konflik terbuka</Text><Text style={styles.body}>Draft Anda tersinkron tanpa perubahan yang saling bertabrakan.</Text></View> : conflicts.map((item) => <View key={item.conflictId} style={[styles.card, smallPhone && styles.cardSmallPhone]}>
      <Text style={styles.cardTitle}>{item.localData.employeeName || 'Laporan tanpa nama'} · {item.localData.purpose || 'Tujuan belum diisi'}</Text>
      <Text style={styles.body}>Versi server {item.serverVersion} dibanding perubahan perangkat. Terjadi {new Date(item.createdAt).toLocaleString('id-ID')}.</Text>
      {session.user?.role === 'admin' ? <Text style={styles.adminClearHint}>Menandai selesai akan mempertahankan versi server; perubahan dari perangkat tidak diterapkan.</Text> : null}
      <View style={[styles.compare, smallPhone && styles.compareSmallPhone]}><View style={[styles.versionServer, smallPhone && styles.versionSmallPhone]}><Text style={styles.versionTitleServer}>Versi server</Text><Text style={styles.body}>Nama: {item.serverData.employeeName || '—'}</Text><Text style={styles.body}>Tujuan: {item.serverData.purpose || '—'}</Text><Text style={styles.body}>Kegiatan: {item.serverData.activities.length}</Text></View><View style={[styles.versionLocal, smallPhone && styles.versionSmallPhone]}><Text style={styles.versionTitleLocal}>Versi perangkat</Text><Text style={styles.body}>Nama: {item.localData.employeeName || '—'}</Text><Text style={styles.body}>Tujuan: {item.localData.purpose || '—'}</Text><Text style={styles.body}>Kegiatan: {item.localData.activities.length}</Text></View></View>
      <View style={styles.actions}>
        {session.user?.role === 'admin' ? <Pressable accessibilityRole="button" accessibilityLabel="Tandai konflik ini selesai" disabled={Boolean(busyId)} style={styles.clearConflictButton} onPress={() => void markCleared(item)}><Text style={styles.clearConflictText}>{busyId === item.conflictId ? 'Menandai selesai…' : 'Tandai selesai'}</Text></Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Aktifkan fitur ekspor untuk versi perangkat" disabled={Boolean(busyId)} style={styles.exportEnableButton} onPress={() => void activateExports(item)}><Text style={styles.exportEnableText}>{busyId === item.conflictId ? 'Mengaktifkan…' : 'Aktifkan Fitur Ekspor'}</Text></Pressable>
        <Pressable disabled={Boolean(busyId)} style={styles.outlineButton} onPress={() => void choose(item, 'server')}><Text style={styles.outlineText}>{busyId === item.conflictId ? 'Menyimpan…' : 'Gunakan server'}</Text></Pressable>
        <Pressable disabled={Boolean(busyId)} style={styles.outlineButton} onPress={() => void choose(item, 'client')}><Text style={styles.outlineText}>Gunakan perangkat</Text></Pressable>
        <Pressable style={styles.primaryButton} onPress={() => router.push({ pathname: '/report/[id]', params: { id: item.draftId, conflictId: item.conflictId } })}><Text style={styles.primaryText}>Edit gabungan</Text></Pressable>
      </View>
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({ page: { paddingHorizontal: 18, paddingTop: 24, paddingBottom: 42, width: '100%', maxWidth: 1280, alignSelf: 'center' }, pageSmallPhone: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 }, pageHero: { backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, padding: 18, marginBottom: 16, ...shadows.raised }, back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 12 }, backText: { color: colors.blue, fontSize: 13, fontWeight: '500' }, kicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 0.3, fontWeight: '600' }, title: { color: colors.surface, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 5 }, subtitle: { color: colors.onHeroMuted, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 0, maxWidth: 820 }, notice: { backgroundColor: colors.warningSoft, borderRadius: 9, padding: 12, marginBottom: 12 }, noticeText: { color: colors.warning, fontSize: 12 }, card: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.warning, borderRadius: 13, padding: 18, marginBottom: 12, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}), ...(Platform.OS === 'web' ? { backgroundColor: 'rgba(247,252,252,0.68)', borderColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderRadius: 16, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 9px 24px rgba(14,76,67,0.075), inset 0 1px 0 rgba(255,255,255,0.92)' } : {}) }, cardSmallPhone: { padding: 13, borderRadius: 11 }, cardTitle: { color: colors.inkSoft, fontSize: 16, fontWeight: '500' }, body: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 }, adminClearHint: { color: colors.warning, fontSize: 12, lineHeight: 18, marginTop: 9 }, compare: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }, compareSmallPhone: { flexDirection: 'column' }, versionServer: { flex: 1, minWidth: 220, backgroundColor: colors.successSoft, borderLeftWidth: 3, borderLeftColor: colors.success, borderRadius: 9, padding: 12 }, versionTitleServer: { color: colors.success, fontSize: 14, fontWeight: '600', marginBottom: 5 }, versionLocal: { flex: 1, minWidth: 220, backgroundColor: colors.blueSoft, borderLeftWidth: 3, borderLeftColor: colors.blue, borderRadius: 9, padding: 12 }, versionTitleLocal: { color: colors.blueDeep, fontSize: 14, fontWeight: '600', marginBottom: 5 }, versionSmallPhone: { flexBasis: '100%', minWidth: 0 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }, clearConflictButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.successSoft, borderWidth: 1, borderColor: colors.success, borderRadius: 9, paddingHorizontal: 12 }, clearConflictText: { color: colors.success, fontSize: 12, fontWeight: '600' }, exportEnableButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.successSoft, borderWidth: 1, borderColor: colors.success, borderRadius: 9, paddingHorizontal: 12 }, exportEnableText: { color: colors.success, fontSize: 12, fontWeight: '600' }, outlineButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12 }, outlineText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, primaryButton: { minHeight: 46, justifyContent: 'center', backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 14 }, primaryText: { color: colors.surface, fontSize: 13, fontWeight: '500' } });

import { colors } from '../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { apiRequest } from '../lib/remote/api';
import { useSession } from '../lib/session';
import { restoreRequestedDraft } from '../lib/sync';

type HiddenDraft = { id: string; title: string; purpose: string; deadlineDate: string | null; hiddenAt: string; restoreRequested: boolean };

export default function RestoreRequestsScreen() {
  const session = useSession();
  const [drafts, setDrafts] = useState<HiddenDraft[]>([]); const [loading, setLoading] = useState(true); const [pendingId, setPendingId] = useState(''); const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    try { const result = await apiRequest<{ drafts: HiddenDraft[] }>('/api/drafts/hidden', { token: session.token }); setDrafts(result.drafts); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Daftar draft tersembunyi tidak dapat dimuat.'); }
    finally { setLoading(false); }
  }, [session.token]);
  useFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));
  const request = async (draft: HiddenDraft) => {
    setPendingId(draft.id); setMessage('');
    try { const result = await restoreRequestedDraft(session.token, draft.id); setMessage(result.message); await refresh(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Permintaan belum berhasil dikirim.'); }
    finally { setPendingId(''); }
  };
  return <ScrollView contentContainerStyle={styles.page}>
    <Link href="/" asChild><Pressable style={styles.back}><Text style={styles.backText}>← Kembali ke laporan</Text></Pressable></Link>
    <Text style={styles.kicker}>DRAFT TERSEMBUNYI</Text><Text style={styles.title}>Minta admin menampilkan draft</Text><Text style={styles.subtitle}>Draft belum lengkap disembunyikan dari daftar utama setelah tiga hari kerja sejak perjalanan berakhir. Draft tetap tersimpan untuk admin sampai dipulihkan atau dihapus.</Text>
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
    {loading ? <ActivityIndicator color={colors.accent} /> : drafts.length === 0 ? <View style={styles.card}><Text style={styles.cardTitle}>Tidak ada draft tersembunyi</Text><Text style={styles.body}>Draft yang perlu dilanjutkan belum melewati batas waktu.</Text></View> : drafts.map((draft) => <View key={draft.id} style={styles.card}>
      <View style={{ flex: 1 }}><Text style={styles.cardTitle}>{draft.title || 'Laporan tanpa nama'}</Text><Text style={styles.body}>{draft.purpose || 'Tujuan belum diisi'}{draft.deadlineDate ? ` · Batas penyelesaian ${draft.deadlineDate}` : ''}</Text></View>
      <Pressable disabled={draft.restoreRequested || Boolean(pendingId)} onPress={() => void request(draft)} style={[styles.button, draft.restoreRequested && styles.buttonDisabled]}><Text style={styles.buttonText}>{pendingId === draft.id ? 'Mengirim…' : draft.restoreRequested ? 'Menunggu admin' : 'Minta tampilkan'}</Text></Pressable>
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({ page: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 40, width: '100%', maxWidth: 1080, alignSelf: 'center' }, back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 12 }, backText: { color: colors.blue, fontSize: 13, fontWeight: '500' }, kicker: { color: colors.blueDeep, fontSize: 12, letterSpacing: 0.3, fontWeight: '600' }, title: { color: colors.ink, fontSize: 30, lineHeight: 36, fontWeight: '500', marginTop: 5 }, subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 20, maxWidth: 760 }, notice: { backgroundColor: colors.successSoft, borderRadius: 6, padding: 12, marginBottom: 12 }, noticeText: { color: colors.success, fontSize: 12 }, card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 8, padding: 16, marginBottom: 10 }, cardTitle: { color: colors.inkSoft, fontSize: 15, fontWeight: '500' }, body: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 }, button: { minHeight: 46, justifyContent: 'center', backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 14 }, buttonDisabled: { backgroundColor: colors.mutedSoft }, buttonText: { color: colors.surface, fontSize: 13, fontWeight: '500' } });

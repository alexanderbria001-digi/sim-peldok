import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors, glassSurface, pageBackground, shadows } from '../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { PageHeader } from '../components/ui';
import { useToast } from '../components/toast';
import { firebaseErrorMessage, listHiddenDrafts } from '../lib/cloud';
import { useSession } from '../lib/session';
import { restoreRequestedDraft } from '../lib/sync';

type HiddenDraft = { id: string; title: string; purpose: string; deadlineDate: string | null; hiddenAt: string; restoreRequested: boolean };

export default function RestoreRequestsScreen() {
  const session = useSession();
  const showToast = useToast();
  const { width } = useWindowDimensions();
  const smallPhone = width < 380;
  const [drafts, setDrafts] = useState<HiddenDraft[]>([]); const [loading, setLoading] = useState(true); const [pendingId, setPendingId] = useState(''); const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    try { if (!session.user) return; setDrafts(await listHiddenDrafts(session.user)); }
    catch (error) { setMessage(firebaseErrorMessage(error)); }
    finally { setLoading(false); }
  }, [session.user]);
  useFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));
  const request = async (draft: HiddenDraft) => {
    setPendingId(draft.id); setMessage('');
    try { if (!session.user) return; const result = await restoreRequestedDraft(session.user, draft.id); setMessage(''); showToast(result, 'info'); await refresh(); }
    catch (error) { const message = firebaseErrorMessage(error); setMessage(message); showToast(message, 'error'); }
    finally { setPendingId(''); }
  };
  return <ScrollView style={Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : undefined} contentContainerStyle={[styles.page, smallPhone && styles.pageSmallPhone]}>
    <Link href="/" asChild><Pressable style={styles.back}><Text style={styles.backText}>← Kembali ke laporan</Text></Pressable></Link>
    <PageHeader eyebrow="DRAFT TERSEMBUNYI" title="Minta admin menampilkan draft" description="Draft belum lengkap disembunyikan dari daftar utama setelah tiga hari kerja sejak perjalanan berakhir. Draft tetap tersimpan untuk admin sampai dipulihkan atau dihapus."  />
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
    {loading ? <ActivityIndicator color={colors.accent} /> : drafts.length === 0 ? <View style={[styles.card, smallPhone && styles.cardSmallPhone]}><Text style={styles.cardTitle}>Tidak ada draft tersembunyi</Text><Text style={styles.body}>Draft yang perlu dilanjutkan belum melewati batas waktu.</Text></View> : drafts.map((draft) => <View key={draft.id} style={[styles.card, smallPhone && styles.cardSmallPhone]}>
      <View style={styles.cardCopy}><Text style={styles.cardTitle}>{draft.title || 'Laporan tanpa nama'}</Text><Text style={styles.body}>{draft.purpose || 'Tujuan belum diisi'}{draft.deadlineDate ? ` · Batas penyelesaian ${draft.deadlineDate}` : ''}</Text></View>
      <Pressable disabled={draft.restoreRequested || Boolean(pendingId)} onPress={() => void request(draft)} style={[styles.button, smallPhone && styles.buttonSmallPhone, draft.restoreRequested && styles.buttonDisabled]}><Text style={styles.buttonText}>{pendingId === draft.id ? 'Mengirim…' : draft.restoreRequested ? 'Menunggu admin' : 'Minta tampilkan'}</Text></Pressable>
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({ page: { paddingHorizontal: 18, paddingTop: 24, paddingBottom: 40, width: '100%', maxWidth: 1080, alignSelf: 'center' }, pageSmallPhone: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 }, pageHero: { backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, padding: 18, marginBottom: 16, ...shadows.raised }, back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 12 }, backText: { color: colors.blue, fontSize: 13, fontWeight: '500' }, kicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 0.3, fontWeight: '600' }, title: { color: colors.surface, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 5 }, subtitle: { color: colors.onHeroMuted, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 0, maxWidth: 760 }, notice: { backgroundColor: colors.successSoft, borderRadius: 9, padding: 12, marginBottom: 12 }, noticeText: { color: colors.success, fontSize: 12 }, card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 13, padding: 17, marginBottom: 10, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}), ...(Platform.OS === 'web' ? { backgroundColor: 'rgba(247,252,252,0.68)', borderColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderRadius: 15, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 9px 22px rgba(14,76,67,0.075), inset 0 1px 0 rgba(255,255,255,0.92)' } : {}) }, cardSmallPhone: { padding: 12 }, cardCopy: { flex: 1, minWidth: 0 }, cardTitle: { color: colors.inkSoft, fontSize: 15, fontWeight: '500' }, body: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 }, button: { minHeight: 46, justifyContent: 'center', backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 14 }, buttonSmallPhone: { width: '100%' }, buttonDisabled: { backgroundColor: colors.mutedSoft }, buttonText: { color: colors.surface, fontSize: 13, fontWeight: '500', textAlign: 'center' } });

import { InteractivePressable as Pressable } from '../../components/interactive-pressable';
import { colors, glassSurface, pageBackground, shadows } from '../../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text } from '../../components/app-text';
import { PageHeader } from '../../components/ui';
import { firebaseErrorMessage, listAuditEntries, type AuditEntry } from '../../lib/cloud';
import { useSession } from '../../lib/session';

const actionLabels: Record<string, string> = {
  'draft.edited_by_admin': 'Admin mengubah draft', 'draft.edited_by_employee': 'Pegawai mengubah draft', 'draft.conflict_detected': 'Konflik versi ditemukan',
  'draft.conflict_merged': 'Konflik digabung', 'draft.conflict_kept_server': 'Versi server dipilih', 'draft.conflict_kept_client': 'Versi perangkat dipilih',
  'draft.conflict_cleared_by_admin': 'Admin menandai konflik selesai',
  'draft.restore_requested': 'Pegawai meminta pemulihan draft', 'draft.restored_by_admin': 'Admin memulihkan draft', 'draft.permanently_deleted_by_admin': 'Admin menghapus draft permanen',
  'account.created_by_admin': 'Admin membuat akun', 'account.activated_by_admin': 'Admin mengaktifkan akun', 'account.deactivated_by_admin': 'Admin menonaktifkan akun',
  'password.reset_started_by_admin': 'Admin memulai reset sandi', 'account.profile_updated': 'Pegawai memperbarui profil', 'holiday.calendar_updated': 'Admin memperbarui kalender libur', 'holiday.removed': 'Admin menghapus hari libur',
};

export default function AdminAuditScreen() {
  const params = useLocalSearchParams<{ draftId?: string }>(); const session = useSession();
  const { width } = useWindowDimensions();
  const smallPhone = width < 380;
  const [entries, setEntries] = useState<AuditEntry[]>([]); const [loading, setLoading] = useState(true); const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    try {
      if (!session.user) return;
      setEntries(await listAuditEntries(session.user, params.draftId));
    } catch (error) { setMessage(firebaseErrorMessage(error)); }
    finally { setLoading(false); }
  }, [params.draftId, session.user]);
  useFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));
  return <ScrollView style={Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : undefined} contentContainerStyle={[styles.page, smallPhone && styles.pageSmallPhone]}>
    <Link href="/admin" asChild><Pressable style={styles.back}><Text style={styles.backText}>← Kembali ke ruang admin</Text></Pressable></Link>
    <PageHeader eyebrow="AKUNTABILITAS" title={params.draftId ? 'Riwayat draft' : 'Catatan perubahan'} description="Setiap perubahan mencatat pelaku, peran, waktu, tindakan, dan nama isian yang berubah."  />
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
    {loading ? <ActivityIndicator color={colors.accent} /> : entries.length === 0 ? <View style={[styles.card, smallPhone && styles.cardSmallPhone]}><Text style={styles.actor}>Belum ada catatan</Text></View> : entries.map((entry) => <View style={[styles.card, smallPhone && styles.cardSmallPhone, entry.actorRole === 'admin' ? styles.adminCard : entry.actorRole === 'system' ? styles.systemCard : styles.employeeCard]} key={entry.id}>
      <View style={styles.cardHeader}><Text style={styles.action}>{actionLabels[entry.action] || entry.action.replaceAll('.', ' ')}</Text><Text style={[styles.role, entry.actorRole === 'admin' && styles.adminRole]}>{entry.actorRole === 'admin' ? 'ADMIN' : entry.actorRole === 'employee' ? 'PEGAWAI' : 'SISTEM'}</Text></View>
      <Text style={styles.actor}>{entry.actorName} · @{entry.actor}</Text>
      <Text style={styles.detail}>{new Date(entry.createdAt).toLocaleString('id-ID')} · {entry.entityType}{entry.entityId ? ` · ${entry.entityId}` : ''}</Text>
      {entry.fields.length ? <Text style={styles.fields}>Isian: {entry.fields.join(', ')}</Text> : null}
    </View>)}
  </ScrollView>;
}

const webCard = Platform.OS === 'web' ? { backgroundColor: 'rgba(247,252,252,0.68)', borderColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderRadius: 15, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 8px 22px rgba(14,76,67,0.07), inset 0 1px 0 rgba(255,255,255,0.92)' } : {};

const styles = StyleSheet.create({ page: { paddingHorizontal: 18, paddingTop: 24, paddingBottom: 44, width: '100%', maxWidth: 1200, alignSelf: 'center' }, pageSmallPhone: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 }, pageHero: { backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, padding: 18, marginBottom: 16, ...shadows.raised }, back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 12 }, backText: { color: colors.blue, fontSize: 13, fontWeight: '500' }, kicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 0.3, fontWeight: '600' }, title: { color: colors.surface, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 5 }, subtitle: { color: colors.onHeroMuted, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 0, maxWidth: 760 }, notice: { backgroundColor: colors.dangerSoft, padding: 12, borderRadius: 9, marginBottom: 12 }, noticeText: { color: colors.danger, fontSize: 12 }, card: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 13, padding: 16, marginBottom: 10, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}), ...webCard }, cardSmallPhone: { padding: 12, borderRadius: 11 }, adminCard: { borderLeftColor: colors.accent }, systemCard: { borderLeftColor: colors.mutedSoft }, employeeCard: { borderLeftColor: colors.blue }, cardHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, action: { color: colors.inkSoft, fontSize: 14, fontWeight: '500', flex: 1 }, role: { color: colors.blueDeep, backgroundColor: colors.blueSoft, paddingHorizontal: 7, paddingVertical: 5, borderRadius: 3, fontSize: 10, fontWeight: '600' }, adminRole: { color: colors.success, backgroundColor: colors.successSoft }, actor: { color: colors.muted, fontSize: 13, marginTop: 7 }, detail: { color: colors.muted, fontSize: 12, marginTop: 5 }, fields: { color: colors.inkSoft, fontSize: 12, lineHeight: 18, marginTop: 7 } });

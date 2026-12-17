import { InteractivePressable as Pressable } from '../../components/interactive-pressable';
import { colors, glassSurface, pageBackground, shadows } from '../../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View, Platform, useWindowDimensions } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from '../../components/app-text';
import { PageHeader } from '../../components/ui';
import { useToast } from '../../components/toast';
import { useSQLiteContext } from 'expo-sqlite';
import { adminSendPasswordReset, createAdminAccount, deleteAdminDraft, firebaseErrorMessage, listAdminDrafts, listAdminUsers, restoreAdminDraft, setAdminUserActive, type AdminDraft, type AdminUser } from '../../lib/cloud';
import { isComplete } from '../../lib/report';
import { useSession } from '../../lib/session';
import { getSyncMeta, removeDraft, saveDraft, setSyncMeta } from '../../lib/local/sqlite';
import { useWorkspaceSync } from '../../lib/workspace-sync';

type FormData = { username: string; email: string; name: string; nip: string; position: string };
const emptyForm: FormData = { username: '', email: '', name: '', nip: '-', position: '' };

export default function AdminHomeScreen() {
  const database = useSQLiteContext(); const router = useRouter(); const session = useSession();
  const showToast = useToast();
  const { width } = useWindowDimensions();
  const smallPhone = width < 380;
  const { syncing } = useWorkspaceSync();
  const [users, setUsers] = useState<AdminUser[]>([]); const [drafts, setDrafts] = useState<AdminDraft[]>([]); const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true); const [busyId, setBusyId] = useState(''); const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    if (!session.user) return;
    try {
      const [nextUsers, nextDrafts] = await Promise.all([listAdminUsers(), listAdminDrafts(session.user)]);
      setUsers(nextUsers); setDrafts(nextDrafts);
    } catch (error) { setMessage(firebaseErrorMessage(error)); }
    finally { setLoading(false); }
  }, [session.user]);
  useFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));

  const openDraft = async (draft: AdminDraft) => {
    setBusyId(draft.id);
    try {
      const meta = await getSyncMeta(database, draft.id);
      if (meta?.syncState !== 'dirty' && meta?.syncState !== 'conflict' && (!meta || meta.remoteVersion <= draft.version)) {
        await saveDraft(database, draft.data, { markDirty: false, ownerUserId: draft.ownerUserId });
        await setSyncMeta(database, {
          draftId: draft.id, ownerUserId: draft.ownerUserId, remoteVersion: draft.version,
          syncState: draft.hidden ? 'hidden' : 'clean', hidden: draft.hidden,
          restoreRequested: draft.restoreRequested, lastSyncedAt: new Date().toISOString(),
        });
      }
      router.push(`/report/${draft.id}`);
    } catch (error) {
      showToast(firebaseErrorMessage(error), 'error');
    } finally {
      setBusyId('');
    }
  };

  const createAccount = async () => {
    if (!session.user) return;
    setBusy(true); setMessage('');
    try {
      const result = await createAdminAccount(form, session.user);
      setForm(emptyForm); setMessage(''); showToast(result); await refresh();
    } catch (error) { const message = firebaseErrorMessage(error); setMessage(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  };

  const userAction = async (id: string, action: 'activate' | 'deactivate' | 'password-reset') => {
    if (!session.user) return;
    setBusyId(id); setMessage('');
    try {
      const result = action === 'password-reset'
        ? await adminSendPasswordReset(id, session.user)
        : await setAdminUserActive(id, action === 'activate', session.user);
      setMessage(''); showToast(result); await refresh();
    } catch (error) { const message = firebaseErrorMessage(error); setMessage(message); showToast(message, 'error'); }
    finally { setBusyId(''); }
  };

  const draftAction = async (draft: AdminDraft, action: 'restore' | 'delete') => {
    if (!session.user) return;
    setBusyId(draft.id); setMessage('');
    try {
      if (action === 'restore') await restoreAdminDraft(draft.id, session.user);
      else {
        await deleteAdminDraft(draft.id, session.user);
        await removeDraft(database, draft.id);
      }
      setMessage(''); showToast(action === 'restore' ? 'Draft kembali terlihat oleh pegawai.' : 'Draft dihapus permanen.'); await refresh();
    } catch (error) { const message = firebaseErrorMessage(error); setMessage(message); showToast(message, 'error'); }
    finally { setBusyId(''); }
  };

  const confirmDelete = (draft: AdminDraft) => {
    if (Platform.OS === 'web') { if (globalThis.confirm(`Hapus permanen draft ${draft.data.employeeName || draft.id}?`)) void draftAction(draft, 'delete'); return; }
    Alert.alert('Hapus draft permanen?', `Draft ${draft.data.employeeName || draft.id} dan versinya akan dihapus.`, [
      { text: 'Batal', style: 'cancel' }, { text: 'Hapus permanen', style: 'destructive', onPress: () => void draftAction(draft, 'delete') },
    ]);
  };

  return <ScrollView style={Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : undefined} contentContainerStyle={[styles.page, smallPhone && styles.pageSmallPhone]}>
    <PageHeader eyebrow="PENGELOLAAN KANTOR" title="Ruang admin SIMPEL-DOK" description="Kelola akun, bantu draft pegawai, dan tinjau jejak perubahan."  />
    <View style={styles.nav}><Link href="/" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Tampilan pengguna</Text></Pressable></Link><Link href="/admin/audit" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Catatan perubahan</Text></Pressable></Link><Link href="/admin/holidays" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Kalender hari libur</Text></Pressable></Link><Link href="/conflicts" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Konflik versi</Text></Pressable></Link></View>
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
    <View style={styles.stats}><Stat label="Akun" value={users.length} accent={colors.blue} /><Stat label="Draft" value={drafts.length} accent={colors.accent} /><Stat label="Tersembunyi" value={drafts.filter((draft) => draft.hidden).length} accent={colors.warning} /><Stat label="Akun nonaktif" value={users.filter((user) => user.emailVerified && !user.active).length} accent={colors.blueDeep} /></View>

    <View style={[styles.section, styles.createSection]}><View style={[styles.sectionHeader, styles.createSectionHead]}><View><Text style={styles.sectionTitle}>Daftarkan pegawai</Text><Text style={styles.sectionHint}>Pegawai menerima email verifikasi dan tautan untuk membuat kata sandi.</Text></View></View>
      <View style={styles.formGrid}>{(['username','email','name','nip','position'] as const).map((key) => <Field key={key} label={{ username:'Username unik',email:'Email pemulihan',name:'Nama lengkap',nip:'NIP',position:'Jabatan' }[key]} value={form[key]} onChangeText={(value) => setForm((old) => ({ ...old, [key]: value }))} />)}</View>
      <Pressable disabled={busy || !form.username || !form.email || !form.name} style={[styles.primary, (busy || !form.username || !form.email || !form.name) && styles.disabled]} onPress={() => void createAccount()}><Text style={styles.primaryText}>{busy ? 'Mendaftarkan…' : 'Buat akun pegawai'}</Text></Pressable>
    </View>

    <View style={[styles.section, styles.accountSection]}><View style={[styles.sectionHeader, styles.accountSectionHead]}><View><Text style={styles.sectionTitle}>Akun pegawai</Text><Text style={styles.sectionHint}>Akun aktif otomatis setelah verifikasi email. Admin dapat menonaktifkan atau mengaktifkannya kembali.</Text></View></View>
      {loading ? <ActivityIndicator color={colors.accent} /> : users.filter((user) => user.role !== 'admin').map((user) => <View key={user.id} style={styles.rowCard}><View style={[styles.rowMain, smallPhone && styles.rowMainSmallPhone]}><Text style={styles.rowTitle}>{user.name} · @{user.username}</Text><Text style={styles.rowMeta}>{user.email} · {user.emailVerified ? 'Email terverifikasi' : 'Email belum diverifikasi'} · {user.active ? 'Aktif' : user.emailVerified ? 'Dinonaktifkan' : 'Menunggu verifikasi'}</Text></View><View style={styles.rowActions}>{user.emailVerified && !user.active ? <SmallButton label="Aktifkan" onPress={() => void userAction(user.id, 'activate')} busy={busyId === user.id} /> : null}{user.active ? <SmallButton label="Nonaktifkan" onPress={() => void userAction(user.id, 'deactivate')} busy={busyId === user.id} /> : null}{user.emailVerified ? <SmallButton label="Reset sandi" onPress={() => void userAction(user.id, 'password-reset')} busy={busyId === user.id} /> : null}</View></View>)}
    </View>

    <View style={[styles.section, styles.draftsSection]}><View style={[styles.sectionHeader, styles.draftsSectionHead]}><View><Text style={styles.sectionTitle}>Semua draft pegawai</Text><Text style={styles.sectionHint}>Admin dapat mengedit dan mengekspor. Perubahan dicatat terpisah dari pegawai.</Text></View><Pressable style={styles.refreshTouch} onPress={() => void refresh()}><Text style={styles.refresh}>Muat ulang</Text></Pressable></View>
      {loading ? <ActivityIndicator color={colors.accent} /> : drafts.length === 0 ? <Text style={styles.empty}>Belum ada draft tersinkron.</Text> : drafts.map((draft) => <View key={draft.id} style={styles.rowCard}>
        <Pressable style={[styles.rowMain, smallPhone && styles.rowMainSmallPhone]} disabled={syncing || !!busyId} onPress={() => void openDraft(draft)}><Text style={styles.rowTitle}>{draft.data.employeeName || 'Laporan tanpa nama'} · {draft.data.purpose || 'Tujuan belum diisi'}</Text><Text style={styles.rowMeta}>Pemilik @{draft.ownerUsername} · v{draft.version} · {isComplete(draft.data) ? 'Lengkap' : 'Belum lengkap'}{draft.hidden ? ` · Tersembunyi sejak ${draft.deadlineDate || 'tenggat'}` : ''}{draft.restoreRequested ? ' · Meminta pemulihan' : ''}</Text><Text style={styles.editLink}>Buka draft untuk membantu atau ekspor</Text></Pressable>
        <View style={styles.rowActions}><Link href={{ pathname: '/admin/audit', params: { draftId: draft.id } }} asChild><Pressable style={styles.smallButton}><Text style={styles.smallButtonText}>Riwayat</Text></Pressable></Link>{draft.hidden ? <SmallButton label="Pulihkan" onPress={() => void draftAction(draft, 'restore')} busy={busyId === draft.id} /> : null}<SmallButton label="Hapus" danger onPress={() => confirmDelete(draft)} busy={busyId === draft.id} /></View>
      </View>)}
    </View>
  </ScrollView>;
}

function Field({ label, value, onChangeText }: { label: string; value: string; onChangeText: (value: string) => void }) { return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={label} placeholderTextColor={colors.mutedSoft} autoCapitalize="none" style={styles.input} /></View>; }
function SmallButton({ label, onPress, busy, danger = false }: { label: string; onPress: () => void; busy?: boolean; danger?: boolean }) { return <Pressable disabled={busy} onPress={onPress} style={[styles.smallButton, danger && styles.dangerButton]}><Text style={[styles.smallButtonText, danger && styles.dangerText]}>{busy ? '…' : label}</Text></Pressable>; }
function Stat({ label, value, accent }: { label: string; value: number; accent: string }) {
  const web = Platform.OS === 'web';
  return <View style={[styles.stat, web && styles.statWeb]}>
    {web ? <>
      <View style={[styles.statAccent, { backgroundColor: accent }]} />
      <View style={styles.statCopy}><Text style={[styles.statLabel, styles.statLabelWeb]}>{label}</Text><Text style={[styles.statValue, styles.statValueWeb]}>{value}</Text></View>
    </> : <View style={[styles.statHead, { backgroundColor: accent }]}><Text style={styles.statLabel}>{label}</Text><Text style={styles.statValue}>{value}</Text></View>}
  </View>;
}

const webSection = Platform.OS === 'web' ? { backgroundColor: 'rgba(247,252,252,0.68)', borderColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderRadius: 16, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 9px 24px rgba(14,76,67,0.07), inset 0 1px 0 rgba(255,255,255,0.92)' } : {};

const styles = StyleSheet.create({ pageSmallPhone: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 }, rowMainSmallPhone: { flexBasis: '100%', minWidth: 0 }, page: { paddingHorizontal: 18, paddingTop: 24, paddingBottom: 48, width: '100%', maxWidth: 1400, alignSelf: 'center' }, header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 18, padding: 20, backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 16, ...shadows.raised }, kicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 1, fontWeight: '700' }, title: { color: colors.surface, fontSize: 30, fontWeight: '700', marginTop: 5 }, subtitle: { color: colors.onHeroMuted, fontSize: 14, lineHeight: 20, marginTop: 5 }, logout: { minHeight: 44, justifyContent: 'center', borderWidth: 1.5, borderColor: colors.surface, backgroundColor: colors.surface, borderRadius: 9, paddingHorizontal: 13 }, logoutText: { color: colors.danger, fontSize: 12, fontWeight: '600' }, nav: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }, navButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.blueSoft, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 9, paddingHorizontal: 12 }, navText: { color: colors.blue, fontSize: 12, fontWeight: '500' }, notice: { backgroundColor: colors.successSoft, borderRadius: 9, padding: 12, marginBottom: 14 }, noticeText: { color: colors.success, fontSize: 12 }, devLinkTouch: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, devLink: { color: colors.blue, fontSize: 12, fontWeight: '500' }, stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }, stat: { flexGrow: 1, minWidth: 120, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 13, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) }, statHead: { minHeight: 92, justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 14, borderTopLeftRadius: 11, borderTopRightRadius: 11 }, statValue: { color: colors.surface, fontSize: 25, fontWeight: '700' }, statLabel: { color: colors.surface, fontSize: 12, fontWeight: '700' }, section: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 14, padding: 18, marginBottom: 15, ...shadows.card, ...webSection, ...(Platform.OS !== 'web' ? glassSurface : {}) }, createSection: { borderTopWidth: 4, borderTopColor: colors.accent }, accountSection: { borderTopWidth: 4, borderTopColor: colors.blue }, draftsSection: { borderTopWidth: 4, borderTopColor: colors.ink }, sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginHorizontal: -18, marginTop: -18, marginBottom: 14, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.blueLine, borderTopLeftRadius: 12, borderTopRightRadius: 12 }, createSectionHead: { backgroundColor: colors.accentSoft }, accountSectionHead: { backgroundColor: colors.blueSoft }, draftsSectionHead: { backgroundColor: colors.surfaceTint }, sectionTitle: { color: colors.inkSoft, fontSize: 17, fontWeight: '500' }, sectionHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 4 }, formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, field: { flexGrow: 1, flexBasis: 185, marginBottom: 7 }, label: { color: colors.inkSoft, fontSize: 12, fontWeight: '500', marginBottom: 5 }, input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, color: colors.inkSoft, fontSize: 14, backgroundColor: colors.surface }, primary: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: 9, paddingHorizontal: 14, marginTop: 3 }, primaryText: { color: colors.surface, fontSize: 12, fontWeight: '500' }, disabled: { opacity: 0.5 }, rowCard: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 13 }, rowMain: { flex: 1, minWidth: 240 }, rowTitle: { color: colors.inkSoft, fontSize: 14, fontWeight: '500' }, rowMeta: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }, editLink: { color: colors.blue, fontSize: 11, fontWeight: '500', marginTop: 5 }, rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }, smallButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 10 }, smallButtonText: { color: colors.muted, fontSize: 11, fontWeight: '500' }, dangerButton: { borderColor: colors.dangerSoft }, dangerText: { color: colors.danger }, refreshTouch: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }, refresh: { color: colors.blue, fontSize: 12, fontWeight: '500' }, empty: { color: colors.mutedSoft, fontSize: 12, paddingVertical: 10 },

  statWeb: { flexGrow: 1, flexBasis: 190, minWidth: 150, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: 'rgba(255,255,255,0.84)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.94)', borderRadius: 12, backdropFilter: 'blur(16px) saturate(150%)', boxShadow: '0 5px 16px rgba(14,76,67,0.06), inset 0 1px 0 rgba(255,255,255,0.95)' },
  statAccent: { width: 4, height: 39, borderRadius: 2 },
  statCopy: { flex: 1, minWidth: 0 },
  statLabelWeb: { color: colors.muted, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  statValueWeb: { color: colors.ink, fontSize: 27, lineHeight: 32, marginTop: 1 },
 });

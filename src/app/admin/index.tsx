import { colors } from '../../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View, Platform } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from '../../components/app-text';
import { useSQLiteContext } from 'expo-sqlite';
import { apiRequest, ApiError } from '../../lib/remote/api';
import { isComplete, type ReportDraft } from '../../lib/report';
import { useSession } from '../../lib/session';
import { saveDraft, setSyncMeta, type SessionUser } from '../../lib/local/sqlite';
import { synchronizeDrafts } from '../../lib/sync';

type AdminUser = SessionUser & { createdAt: string; updatedAt: string };
type AdminDraft = { id: string; ownerUserId: string; ownerUsername: string; ownerName: string; data: ReportDraft; version: number; isComplete: boolean; hidden: boolean; restoreRequested: boolean; deadlineDate: string | null; updatedAt: string };
type FormData = { username: string; email: string; name: string; nip: string; position: string };
const emptyForm: FormData = { username: '', email: '', name: '', nip: '-', position: '' };

export default function AdminHomeScreen() {
  const database = useSQLiteContext(); const router = useRouter(); const session = useSession();
  const [users, setUsers] = useState<AdminUser[]>([]); const [drafts, setDrafts] = useState<AdminDraft[]>([]); const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true); const [busyId, setBusyId] = useState(''); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const [devLink, setDevLink] = useState('');

  const refresh = useCallback(async () => {
    if (!session.user) return;
    try {
      await synchronizeDrafts(database, session.user, session.token);
      const [userResult, draftResult] = await Promise.all([
        apiRequest<{ users: AdminUser[] }>('/api/admin/users', { token: session.token }),
        apiRequest<{ drafts: AdminDraft[] }>('/api/admin/drafts', { token: session.token }),
      ]);
      setUsers(userResult.users); setDrafts(draftResult.drafts);
      for (const remote of draftResult.drafts) {
        await saveDraft(database, remote.data, { markDirty: false, ownerUserId: remote.ownerUserId });
        await setSyncMeta(database, { draftId: remote.id, ownerUserId: remote.ownerUserId, remoteVersion: remote.version, syncState: remote.hidden ? 'hidden' : 'clean', hidden: remote.hidden, restoreRequested: remote.restoreRequested, lastSyncedAt: new Date().toISOString() });
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Data admin belum dapat dimuat.'); }
    finally { setLoading(false); }
  }, [database, session.token, session.user]);
  useFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));

  const createAccount = async () => {
    setBusy(true); setMessage(''); setDevLink('');
    try {
      const result = await apiRequest<{ message: string; developmentLink?: string }>('/api/admin/users', { method: 'POST', token: session.token, body: form });
      setForm(emptyForm); setMessage(result.message); setDevLink(result.developmentLink || ''); await refresh();
    } catch (error) { setMessage(error instanceof ApiError ? error.message : 'Akun belum berhasil dibuat.'); }
    finally { setBusy(false); }
  };

  const userAction = async (id: string, action: 'activate' | 'deactivate' | 'password-reset') => {
    setBusyId(id); setMessage(''); setDevLink('');
    try {
      const result = await apiRequest<{ message?: string; developmentLink?: string }>(`/api/admin/users/${encodeURIComponent(id)}/${action}`, { method: 'POST', token: session.token, body: {} });
      setMessage(result.message || (action === 'activate' ? 'Akun berhasil diaktifkan.' : action === 'deactivate' ? 'Akun dinonaktifkan.' : 'Tautan reset telah dikirim.'));
      setDevLink(result.developmentLink || ''); await refresh();
    } catch (error) { setMessage(error instanceof ApiError ? error.message : 'Perubahan akun belum berhasil.'); }
    finally { setBusyId(''); }
  };

  const draftAction = async (draft: AdminDraft, action: 'restore' | 'delete') => {
    setBusyId(draft.id); setMessage('');
    try {
      if (action === 'restore') await apiRequest(`/api/admin/drafts/${encodeURIComponent(draft.id)}/restore`, { method: 'POST', token: session.token, body: {} });
      else await apiRequest(`/api/admin/drafts/${encodeURIComponent(draft.id)}`, { method: 'DELETE', token: session.token });
      setMessage(action === 'restore' ? 'Draft kembali terlihat oleh pegawai.' : 'Draft dihapus permanen.'); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Perubahan draft belum berhasil.'); }
    finally { setBusyId(''); }
  };

  const confirmDelete = (draft: AdminDraft) => {
    if (Platform.OS === 'web') { if (globalThis.confirm(`Hapus permanen draft ${draft.data.employeeName || draft.id}?`)) void draftAction(draft, 'delete'); return; }
    Alert.alert('Hapus draft permanen?', `Draft ${draft.data.employeeName || draft.id} dan versinya akan dihapus.`, [
      { text: 'Batal', style: 'cancel' }, { text: 'Hapus permanen', style: 'destructive', onPress: () => void draftAction(draft, 'delete') },
    ]);
  };

  const showDevLink = (href: string) => {
    try { const oobCode = new URL(href).searchParams.get('oobCode') || ''; router.push({ pathname: href.includes('/reset-password') ? '/reset-password' : '/verify-email', params: { oobCode } }); }
    catch { setMessage('Tautan lokal tidak dapat dibuka. Periksa log server SIMPEL.'); }
  };

  return <ScrollView contentContainerStyle={styles.page}>
    <View style={styles.header}><View><Text style={styles.kicker}>PENGELOLAAN KANTOR</Text><Text style={styles.title}>Ruang admin SIMPEL</Text><Text style={styles.subtitle}>Kelola akun, bantu draft pegawai, dan tinjau jejak perubahan.</Text></View><Pressable style={styles.logout} onPress={() => void session.logout()}><Text style={styles.logoutText}>Keluar</Text></Pressable></View>
    <View style={styles.nav}><Link href="/" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Tampilan pengguna</Text></Pressable></Link><Link href="/admin/audit" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Catatan perubahan</Text></Pressable></Link><Link href="/admin/holidays" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Kalender hari libur</Text></Pressable></Link><Link href="/conflicts" asChild><Pressable style={styles.navButton}><Text style={styles.navText}>Konflik versi</Text></Pressable></Link></View>
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text>{devLink ? <Pressable style={styles.devLinkTouch} onPress={() => showDevLink(devLink)}><Text style={styles.devLink}>Buka tautan lokal</Text></Pressable> : null}</View> : null}
    <View style={styles.stats}><Stat label="Akun" value={users.length} accent={colors.blue} /><Stat label="Draft" value={drafts.length} accent={colors.accent} /><Stat label="Tersembunyi" value={drafts.filter((draft) => draft.hidden).length} accent={colors.warning} /><Stat label="Menunggu aktivasi" value={users.filter((user) => user.emailVerified && !user.active).length} accent={colors.blueDeep} /></View>

    <View style={[styles.section, styles.createSection]}><View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>Daftarkan pegawai</Text><Text style={styles.sectionHint}>Pegawai menerima email verifikasi dan membuat kata sandi setelah akun diaktifkan.</Text></View></View>
      <View style={styles.formGrid}>{(['username','email','name','nip','position'] as const).map((key) => <Field key={key} label={{ username:'Username unik',email:'Email pemulihan',name:'Nama lengkap',nip:'NIP',position:'Jabatan' }[key]} value={form[key]} onChangeText={(value) => setForm((old) => ({ ...old, [key]: value }))} />)}</View>
      <Pressable disabled={busy || !form.username || !form.email || !form.name} style={[styles.primary, (busy || !form.username || !form.email || !form.name) && styles.disabled]} onPress={() => void createAccount()}><Text style={styles.primaryText}>{busy ? 'Mendaftarkan…' : 'Buat akun pegawai'}</Text></Pressable>
    </View>

    <View style={[styles.section, styles.accountSection]}><View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>Akun pegawai</Text><Text style={styles.sectionHint}>Verifikasi email harus selesai sebelum admin dapat mengaktifkan akun.</Text></View></View>
      {loading ? <ActivityIndicator color={colors.accent} /> : users.filter((user) => user.role !== 'admin').map((user) => <View key={user.id} style={styles.rowCard}><View style={styles.rowMain}><Text style={styles.rowTitle}>{user.name} · @{user.username}</Text><Text style={styles.rowMeta}>{user.email} · {user.emailVerified ? 'Email terverifikasi' : 'Email belum diverifikasi'} · {user.active ? 'Aktif' : 'Belum aktif'}</Text></View><View style={styles.rowActions}>{user.emailVerified && !user.active ? <SmallButton label="Aktifkan" onPress={() => void userAction(user.id, 'activate')} busy={busyId === user.id} /> : null}{user.active ? <SmallButton label="Nonaktifkan" onPress={() => void userAction(user.id, 'deactivate')} busy={busyId === user.id} /> : null}{user.emailVerified ? <SmallButton label="Reset sandi" onPress={() => void userAction(user.id, 'password-reset')} busy={busyId === user.id} /> : null}</View></View>)}
    </View>

    <View style={[styles.section, styles.draftsSection]}><View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>Semua draft pegawai</Text><Text style={styles.sectionHint}>Admin dapat mengedit dan mengekspor. Perubahan dicatat terpisah dari pegawai.</Text></View><Pressable style={styles.refreshTouch} onPress={() => void refresh()}><Text style={styles.refresh}>Muat ulang</Text></Pressable></View>
      {loading ? <ActivityIndicator color={colors.accent} /> : drafts.length === 0 ? <Text style={styles.empty}>Belum ada draft tersinkron.</Text> : drafts.map((draft) => <View key={draft.id} style={styles.rowCard}>
        <Pressable style={styles.rowMain} onPress={() => router.push(`/report/${draft.id}`)}><Text style={styles.rowTitle}>{draft.data.employeeName || 'Laporan tanpa nama'} · {draft.data.purpose || 'Tujuan belum diisi'}</Text><Text style={styles.rowMeta}>Pemilik @{draft.ownerUsername} · v{draft.version} · {isComplete(draft.data) ? 'Lengkap' : 'Belum lengkap'}{draft.hidden ? ` · Tersembunyi sejak ${draft.deadlineDate || 'tenggat'}` : ''}{draft.restoreRequested ? ' · Meminta pemulihan' : ''}</Text><Text style={styles.editLink}>Buka draft untuk membantu atau ekspor</Text></Pressable>
        <View style={styles.rowActions}><Link href={{ pathname: '/admin/audit', params: { draftId: draft.id } }} asChild><Pressable style={styles.smallButton}><Text style={styles.smallButtonText}>Riwayat</Text></Pressable></Link>{draft.hidden ? <SmallButton label="Pulihkan" onPress={() => void draftAction(draft, 'restore')} busy={busyId === draft.id} /> : null}<SmallButton label="Hapus" danger onPress={() => confirmDelete(draft)} busy={busyId === draft.id} /></View>
      </View>)}
    </View>
  </ScrollView>;
}

function Field({ label, value, onChangeText }: { label: string; value: string; onChangeText: (value: string) => void }) { return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={label} placeholderTextColor={colors.mutedSoft} autoCapitalize="none" style={styles.input} /></View>; }
function SmallButton({ label, onPress, busy, danger = false }: { label: string; onPress: () => void; busy?: boolean; danger?: boolean }) { return <Pressable disabled={busy} onPress={onPress} style={[styles.smallButton, danger && styles.dangerButton]}><Text style={[styles.smallButtonText, danger && styles.dangerText]}>{busy ? '…' : label}</Text></Pressable>; }
function Stat({ label, value, accent }: { label: string; value: number; accent: string }) { return <View style={[styles.stat, { borderTopColor: accent }]}><Text style={styles.statValue}>{value}</Text><Text style={[styles.statLabel, { color: accent }]}>{label}</Text></View>; }

const styles = StyleSheet.create({ page: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 48, width: '100%', maxWidth: 1400, alignSelf: 'center' }, header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 18, paddingBottom: 15, borderBottomWidth: 2, borderBottomColor: colors.blueLine }, kicker: { color: colors.blue, fontSize: 12, letterSpacing: 1, fontWeight: '600' }, title: { color: colors.ink, fontSize: 30, fontWeight: '500', marginTop: 5 }, subtitle: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 5 }, logout: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 13 }, logoutText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, nav: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }, navButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.blueSoft, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 6, paddingHorizontal: 12 }, navText: { color: colors.blue, fontSize: 12, fontWeight: '500' }, notice: { backgroundColor: colors.successSoft, borderRadius: 6, padding: 12, marginBottom: 14 }, noticeText: { color: colors.success, fontSize: 12 }, devLinkTouch: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, devLink: { color: colors.blue, fontSize: 12, fontWeight: '500' }, stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }, stat: { flexGrow: 1, minWidth: 120, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderTopWidth: 4, borderTopColor: colors.blue, borderRadius: 8, paddingVertical: 14, paddingHorizontal: 14 }, statValue: { color: colors.ink, fontSize: 25, fontWeight: '500' }, statLabel: { color: colors.muted, fontSize: 13, marginTop: 5, fontWeight: '500' }, section: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 8, padding: 16, marginBottom: 14 }, createSection: { borderTopWidth: 4, borderTopColor: colors.accent }, accountSection: { borderTopWidth: 4, borderTopColor: colors.blue }, draftsSection: { borderTopWidth: 4, borderTopColor: colors.ink }, sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 11 }, sectionTitle: { color: colors.inkSoft, fontSize: 17, fontWeight: '500' }, sectionHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 4 }, formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, field: { flexGrow: 1, flexBasis: 185, marginBottom: 7 }, label: { color: colors.inkSoft, fontSize: 12, fontWeight: '500', marginBottom: 5 }, input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 12, color: colors.inkSoft, fontSize: 14, backgroundColor: colors.surface }, primary: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: 6, paddingHorizontal: 14, marginTop: 3 }, primaryText: { color: colors.surface, fontSize: 12, fontWeight: '500' }, disabled: { opacity: 0.5 }, rowCard: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 13 }, rowMain: { flex: 1, minWidth: 240 }, rowTitle: { color: colors.inkSoft, fontSize: 14, fontWeight: '500' }, rowMeta: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }, editLink: { color: colors.blue, fontSize: 11, fontWeight: '500', marginTop: 5 }, rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }, smallButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 10 }, smallButtonText: { color: colors.muted, fontSize: 11, fontWeight: '500' }, dangerButton: { borderColor: colors.dangerSoft }, dangerText: { color: colors.danger }, refreshTouch: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }, refresh: { color: colors.blue, fontSize: 12, fontWeight: '500' }, empty: { color: colors.mutedSoft, fontSize: 12, paddingVertical: 10 } });

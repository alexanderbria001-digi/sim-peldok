import { colors } from '../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { Alert, Platform, ScrollView, StyleSheet, Pressable, View, useWindowDimensions } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { useSQLiteContext } from 'expo-sqlite';
import { getDrafts, getLocalConflicts, getProfile, getSyncMeta, getSyncMetas, removeDraft } from '../lib/local/sqlite';
import { formatDate, isComplete, tripDays, type EmployeeProfile, type ReportDraft } from '../lib/report';
import { useSession } from '../lib/session';
import { synchronizeDrafts } from '../lib/sync';
import { firebaseErrorMessage, hideOwnedDraft } from '../lib/cloud';

const documentTypes = [
  {
    code: '01',
    shortName: 'Perjadin',
    tabLabel: 'Perjadin',
    name: 'Laporan Perjalanan Dinas',
    available: true,
    description: 'Susun laporan perjalanan dinas menggunakan format kantor, lalu unduh hasilnya dalam PDF, XLSX, atau Word.',
  },
  {
    code: '02',
    shortName: 'Surat Keputusan',
    tabLabel: 'SK',
    name: 'Surat Keputusan (SK)',
    available: false,
    description: 'Jenis dokumen ini akan tersedia setelah format dan kebutuhan isian surat keputusan ditetapkan.',
  },
  {
    code: '03',
    shortName: 'Surat Tugas',
    tabLabel: 'ST',
    name: 'Surat Tugas (ST)',
    available: false,
    description: 'Jenis dokumen ini akan tersedia setelah format dan kebutuhan isian surat tugas ditetapkan.',
  },
] as const;

export default function HomeScreen() {
  return <EmployeeDashboard />;
}

function EmployeeDashboard() {
  const session = useSession();
  const database = useSQLiteContext();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 840;
  const dashboardFourColumns = width >= 900;
  const [drafts, setDrafts] = useState<ReportDraft[]>([]);
  const [profile, setProfile] = useState<EmployeeProfile>({ name: '', nip: '', position: '' });
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('Belum disinkronkan');
  const [conflictCount, setConflictCount] = useState(0);
  const [activeDocumentIndex, setActiveDocumentIndex] = useState(0);
  const [busyDraftId, setBusyDraftId] = useState('');
  const [draftActionMessage, setDraftActionMessage] = useState('');
  const [draftActionIsError, setDraftActionIsError] = useState(false);

  const refresh = useCallback(async () => {
    if (!session.user) return;
    setSyncing(true);
    let message = 'Sinkronisasi…';
    try {
      const result = await synchronizeDrafts(database, session.user);
      message = result.conflicts ? `${result.conflicts} konflik perlu ditinjau` : 'Tersinkron ke akun';
    } catch {
      message = 'Offline · perubahan tersimpan di perangkat';
    }
    const [allDrafts, nextProfile, metas, conflicts] = await Promise.all([
      getDrafts(database, session.user.id), getProfile(database), getSyncMetas(database), getLocalConflicts(database, session.user.role === 'admin' ? undefined : session.user.id),
    ]);
    setDrafts(allDrafts.filter((draft) => !metas[draft.id]?.hidden));
    setProfile(nextProfile);
    setConflictCount(conflicts.length);
    setSyncMessage(message);
    setSyncing(false);
  }, [database, session.user]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const hideDraftFromWorkspace = useCallback(async (draft: ReportDraft) => {
    if (!session.user) return;
    setBusyDraftId(draft.id);
    setDraftActionMessage('');
    setDraftActionIsError(false);
    try {
      await synchronizeDrafts(database, session.user);
      const meta = await getSyncMeta(database, draft.id);
      if (meta?.syncState === 'conflict') throw new Error('Selesaikan konflik versi draft ini sebelum menghapusnya dari daftar.');
      await hideOwnedDraft(draft.id, session.user);
      await removeDraft(database, draft.id);
      setDrafts((current) => current.filter((item) => item.id !== draft.id));
      setDraftActionMessage('Draft dihapus dari daftar Anda. Admin kantor masih dapat melihatnya.');
    } catch (error) {
      setDraftActionMessage(firebaseErrorMessage(error));
      setDraftActionIsError(true);
    } finally {
      setBusyDraftId('');
    }
  }, [database, session.user]);

  const confirmHideDraft = (draft: ReportDraft) => {
    const message = `Draft ${draft.employeeName || 'ini'} akan dihapus dari daftar Anda. Admin kantor tetap dapat melihatnya dan dapat memunculkannya kembali.`;
    if (Platform.OS === 'web') {
      if (globalThis.confirm(message)) void hideDraftFromWorkspace(draft);
      return;
    }
    Alert.alert('Hapus draft dari daftar?', message, [
      { text: 'Batal', style: 'cancel' },
      { text: 'Hapus draft', style: 'destructive', onPress: () => void hideDraftFromWorkspace(draft) },
    ]);
  };

  const ready = drafts.filter(isComplete).length;
  const incomplete = drafts.length - ready;
  const completionPercent = drafts.length ? Math.round((ready / drafts.length) * 100) : 0;
  const readyBarWidth = drafts.length ? `${completionPercent}%` : '0%';
  const incompleteBarWidth = drafts.length ? `${100 - completionPercent}%` : '0%';
  const activeDocument = documentTypes[activeDocumentIndex] ?? documentTypes[0];
  const moveDocument = (direction: -1 | 1) => {
    setActiveDocumentIndex((current) => (current + direction + documentTypes.length) % documentTypes.length);
  };

  return (
    <View style={styles.page}>
      {wide && <View style={styles.sidebar}>
        <View style={styles.brandLockup}><View style={styles.brandRule} /><View><Text style={styles.brandName}>SIMPEL</Text><Text style={styles.brandCaption}>Sistem Penyusunan E-Laporan</Text></View></View>
        <View style={styles.navGroup}>
          <View style={styles.navActive}><Text style={styles.navIndex}>01</Text><Text style={styles.navActiveText}>Ruang kerja</Text></View>
          <Link href="/profile" asChild><Pressable style={styles.navItem}><Text style={styles.navIndex}>02</Text><Text style={styles.navText}>Profil pegawai</Text></Pressable></Link>
          {session.user?.role === 'admin' ? <Link href="/admin" asChild><Pressable style={styles.navItem}><Text style={styles.navIndex}>AD</Text><Text style={styles.navText}>Ruang admin</Text></Pressable></Link> : null}
        </View>
        <View style={styles.sidebarFoot}><Text style={styles.sidebarFootText}>MVP SIMPEL</Text><Text style={styles.sidebarFootSmall}>Dokumen kerja kantor dalam satu ruang</Text></View>
      </View>}
      <ScrollView contentContainerStyle={[styles.content, wide && styles.wideContent]}>
        <View style={[styles.topbar, !wide && styles.topbarMobile]}>
          <View>
            {!wide && <View style={styles.brandInline}><View style={styles.brandRuleSmall} /><Text style={styles.brandNameSmall}>SIMPEL</Text></View>}
            <Text style={styles.pageKicker}>{session.user?.role === 'admin' ? 'TAMPILAN PENGGUNA · ADMIN' : 'RUANG KERJA PEGAWAI'}</Text>
            <Text style={styles.pageTitle}>Beranda SIMPEL</Text>
            <Text style={styles.pageSubtitle}>Pilih jenis dokumen atau lanjutkan draft yang tersimpan.</Text>
          </View>
          <View style={styles.accountActions}>
            <Link href="/profile" asChild><Pressable style={styles.profileButton}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{profile.name ? profile.name.trim().charAt(0).toUpperCase() : 'P'}</Text></View>
              <View style={styles.profileButtonText}><Text style={styles.profileName} numberOfLines={1}>{profile.name || 'Lengkapi profil'}</Text><Text style={styles.profilePosition} numberOfLines={1}>{profile.position || 'Profil pegawai'}</Text></View>
            </Pressable></Link>
            <Pressable accessibilityRole="button" accessibilityLabel="Keluar dari akun" style={styles.logoutButton} onPress={() => void session.logout()}><Text style={styles.logoutButtonText}>Keluar</Text></Pressable>
          </View>
        </View>

        <View style={styles.dashboard}>
          <View style={styles.dashboardHeading}>
            <View>
              <Text style={styles.dashboardKicker}>RINGKASAN DRAFT</Text>
              <Text style={styles.dashboardTitle}>Pantau progres laporan</Text>
            </View>
            <Text style={styles.dashboardHint}>Diperbarui saat beranda dibuka</Text>
          </View>
          <View style={styles.dashboardGrid}>
            <DashboardMetric compact={!dashboardFourColumns} label="Total draft" value={drafts.length} note="Draft tersimpan" accent={colors.blue} />
            <DashboardMetric compact={!dashboardFourColumns} label="Siap cetak" value={ready} note="Isian wajib lengkap" accent={colors.accent} />
            <DashboardMetric compact={!dashboardFourColumns} label="Belum selesai" value={incomplete} note="Perlu dilanjutkan" accent={colors.warning} />
            <DashboardMetric compact={!dashboardFourColumns} label="Penyelesaian" value={`${completionPercent}%`} note="Draft siap cetak" accent={colors.blueDeep} />
          </View>
          <View style={styles.dashboardChart}>
            <View style={styles.dashboardChartHeading}>
              <View style={styles.dashboardChartCopy}>
                <Text style={styles.dashboardChartTitle}>Komposisi draft</Text>
                <Text style={styles.dashboardChartSubtitle}>{drafts.length ? `${ready} dari ${drafts.length} draft siap dicetak` : 'Buat draft untuk mulai melihat progres'}</Text>
              </View>
              <Text style={styles.dashboardChartPercent}>{completionPercent}%</Text>
            </View>
            <View accessible accessibilityLabel={`${ready} draft siap cetak dan ${incomplete} draft belum selesai`} style={styles.dashboardBar}>
              <View style={[styles.dashboardBarReady, { width: readyBarWidth }]} />
              <View style={[styles.dashboardBarIncomplete, { width: incompleteBarWidth }]} />
            </View>
            <View style={styles.dashboardLegend}>
              <View style={styles.dashboardLegendItem}><View style={styles.dashboardLegendReadyDot} /><Text style={styles.dashboardLegendText}>Siap cetak <Text style={styles.dashboardLegendValue}>{ready}</Text></Text></View>
              <View style={styles.dashboardLegendItem}><View style={styles.dashboardLegendIncompleteDot} /><Text style={styles.dashboardLegendText}>Belum selesai <Text style={styles.dashboardLegendValue}>{incomplete}</Text></Text></View>
            </View>
          </View>
        </View>

        <View style={styles.documentCarousel}>
          <View style={styles.carouselHeader}>
            <View style={styles.carouselHeading}>
              <Text style={styles.carouselKicker}>JENIS DOKUMEN</Text>
              <Text style={styles.carouselTitle}>Pilih dokumen untuk disusun</Text>
            </View>
            <View style={styles.carouselControls}>
              <Pressable accessibilityRole="button" accessibilityLabel="Jenis dokumen sebelumnya" style={styles.carouselControl} onPress={() => moveDocument(-1)}>
                <Text style={styles.carouselControlText}>Sebelumnya</Text>
              </Pressable>
              <Text style={styles.carouselCount}>{String(activeDocumentIndex + 1).padStart(2, '0')} / {String(documentTypes.length).padStart(2, '0')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Jenis dokumen berikutnya" style={styles.carouselControl} onPress={() => moveDocument(1)}>
                <Text style={styles.carouselControlText}>Berikutnya</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.documentSlide, wide && styles.documentSlideWide]}>
            <View style={styles.documentSlideMain}>
              <View style={styles.documentSlideMeta}>
                <Text style={styles.documentCode}>{activeDocument.code} / 03</Text>
                <View style={[styles.availabilityTag, activeDocument.available ? styles.availabilityTagReady : styles.availabilityTagPlanned]}>
                  <Text style={[styles.availabilityText, activeDocument.available ? styles.availabilityTextReady : styles.availabilityTextPlanned]}>
                    {activeDocument.available ? 'TERSEDIA' : 'BELUM TERSEDIA'}
                  </Text>
                </View>
              </View>
              <Text style={styles.documentTitle}>{activeDocument.name}</Text>
              <Text style={styles.documentDescription}>{activeDocument.description}</Text>
              {activeDocument.available ? (
                <Pressable style={styles.primaryButton} onPress={() => router.push('/report/new')}>
                  <Text style={styles.primaryButtonText}>Buat laporan perjalanan dinas</Text>
                </Pressable>
              ) : (
                <View style={styles.plannedNote}>
                  <Text style={styles.plannedNoteLabel}>Rencana jenis dokumen</Text>
                  <Text style={styles.plannedNoteText}>Format dan alur pengisian akan mengikuti kebutuhan dokumen yang ditetapkan.</Text>
                </View>
              )}
            </View>
            <View style={[styles.documentSlideAside, wide && styles.documentSlideWideAside]}>
              <Text style={styles.asideLabel}>{activeDocument.available ? 'KETERSEDIAAN' : 'TAHAP SAAT INI'}</Text>
              <Text style={styles.asideValue}>{activeDocument.available ? 'Siap digunakan' : 'Menunggu format'}</Text>
              <View style={styles.asideRule} />
              <Text style={styles.asideLabel}>{activeDocument.available ? 'HASIL DOKUMEN' : 'JENIS DOKUMEN'}</Text>
              <Text style={styles.asideValue}>{activeDocument.available ? 'PDF, XLSX, dan Word' : activeDocument.shortName}</Text>
              {activeDocument.available ? <Text style={styles.asideHint}>Draft dapat disimpan offline dan disinkronkan saat koneksi tersedia.</Text> : null}
              <View style={styles.syncStatus}><View style={styles.syncStatusDot} /><Text style={styles.syncStatusText}>{syncMessage}</Text></View>
            </View>
          </View>

          <View style={styles.carouselPagination}>
            {documentTypes.map((document, index) => {
              const selected = index === activeDocumentIndex;
              return <Pressable key={document.code} accessibilityRole="button" accessibilityLabel={`Tampilkan ${document.name}`} accessibilityState={{ selected }} onPress={() => setActiveDocumentIndex(index)} style={[styles.paginationItem, selected && styles.paginationItemSelected]}>
                <Text style={[styles.paginationCode, selected && styles.paginationTextSelected]}>{document.code}</Text>
                <Text numberOfLines={1} style={[styles.paginationName, selected && styles.paginationTextSelected]}>{document.tabLabel}</Text>
              </Pressable>;
            })}
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <View><Text style={styles.sectionTitle}>Draft laporan perjalanan dinas</Text><Text style={styles.sectionSubtitle}>Lanjutkan penyusunan yang tersimpan.</Text></View>
          <View style={styles.countPill}><Text style={styles.countPillText}>{drafts.length} draft</Text></View>
        </View>

        <View style={styles.workspaceActions}>
          {session.user?.role === 'admin' ? <Link href="/admin" asChild><Pressable style={styles.workspaceAction}><Text style={styles.workspaceActionText}>Ruang admin</Text></Pressable></Link> : null}
          <Pressable style={styles.workspaceAction} disabled={syncing} onPress={() => void refresh()}><Text style={styles.workspaceActionText}>{syncing ? 'Menyinkronkan…' : 'Sinkronkan'}</Text></Pressable>
          <Pressable style={styles.workspaceAction} onPress={() => router.push('/restore-requests')}><Text style={styles.workspaceActionText}>Draft tersembunyi</Text></Pressable>
          {conflictCount > 0 && <Pressable style={styles.conflictAction} onPress={() => router.push('/conflicts')}><Text style={styles.conflictActionText}>{conflictCount} konflik</Text></Pressable>}
        </View>
        {draftActionMessage ? <View style={[styles.draftActionNotice, draftActionIsError && styles.draftActionNoticeError]}><Text style={[styles.draftActionNoticeText, draftActionIsError && styles.draftActionNoticeErrorText]}>{draftActionMessage}</Text></View> : null}

        {incomplete > 0 && <View style={styles.reminder}><View style={styles.reminderIcon}><Text style={styles.reminderIconText}>!</Text></View><View style={{ flex: 1 }}><Text style={styles.reminderTitle}>Ada {incomplete} draft yang belum selesai</Text><Text style={styles.reminderText}>Lengkapi isian wajib dan minimal satu rincian kegiatan sebelum ekspor.</Text></View></View>}

        {drafts.length === 0 ? <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>SPD</Text></View>
          <Text style={styles.emptyTitle}>Belum ada draft laporan</Text>
          <Text style={styles.emptyText}>Mulai dari laporan perjalanan dinas pertama Anda. Draft dapat disimpan dan dilanjutkan nanti.</Text>
          <Pressable style={styles.secondaryButton} onPress={() => router.push('/report/new')}><Text style={styles.secondaryButtonText}>Buat laporan pertama</Text></Pressable>
        </View> : <View style={styles.draftList}>
          {drafts.map((draft) => {
            const complete = isComplete(draft);
            const days = tripDays(draft);
            return <View style={styles.draftCard} key={draft.id}>
              <Pressable style={styles.draftMain} onPress={() => router.push(`/report/${draft.id}`)}>
                <View style={[styles.draftIcon, complete && styles.draftIconComplete]}><Text style={[styles.draftIconText, complete && styles.draftIconTextComplete]}>SPD</Text></View>
                <View style={styles.draftDetails}>
                  <Text style={styles.draftName}>{draft.employeeName || 'Laporan tanpa nama'}</Text>
                  <Text style={styles.draftMeta}>{draft.purpose || 'Tujuan belum diisi'}{draft.tripStart ? ` · ${formatDate(draft.tripStart)}` : ''}{days ? ` · ${days} hari` : ''}</Text>
                </View>
                <View style={[styles.statusTag, complete ? styles.completeTag : styles.incompleteTag]}><Text style={[styles.statusTagText, complete ? styles.completeTagText : styles.incompleteTagText]}>{complete ? 'Siap ekspor' : 'Belum selesai'}</Text></View>
                <Text style={styles.draftArrow}>Buka</Text>
              </Pressable>
              <View style={[styles.draftFoot, styles.draftFootActions]}>
                <Text style={styles.updatedText}>Disimpan {new Date(draft.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Hapus draft ${draft.employeeName || 'tanpa nama'} dari daftar Anda`}
                  accessibilityHint="Draft tetap dapat dilihat oleh admin kantor."
                  disabled={busyDraftId !== '' || syncing}
                  style={[styles.removeDraftButton, (busyDraftId !== '' || syncing) && styles.removeDraftButtonDisabled]}
                  onPress={() => confirmHideDraft(draft)}
                >
                  <Text style={styles.removeDraftButtonText}>{busyDraftId === draft.id ? 'Menghapus…' : 'Hapus draft'}</Text>
                </Pressable>
              </View>
            </View>;
          })}
        </View>}

        <View style={styles.footerNote}><Text style={styles.footerNoteText}>Draft tersimpan di perangkat dan disinkronkan saat koneksi tersedia.</Text></View>
      </ScrollView>
    </View>
  );
}

function DashboardMetric({ compact, label, value, note, accent }: { compact: boolean; label: string; value: string | number; note: string; accent: string }) {
  return (
    <View style={[styles.dashboardMetric, compact && styles.dashboardMetricCompact, { borderTopColor: accent }]}>
      <Text style={[styles.dashboardMetricLabel, { color: accent }]}>{label}</Text>
      <Text style={styles.dashboardMetricValue}>{value}</Text>
      <Text style={styles.dashboardMetricNote}>{note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', backgroundColor: colors.page },
  sidebar: { width: 244, backgroundColor: colors.ink, paddingHorizontal: 22, paddingTop: 32, paddingBottom: 24 },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 11 }, brandRule: { width: 4, height: 44, backgroundColor: colors.accentBright },
  brandName: { color: colors.surface, fontSize: 19, fontWeight: '600', letterSpacing: 1.3 },
  brandCaption: { color: colors.mutedSoft, fontSize: 12, lineHeight: 17, marginTop: 4, maxWidth: 175 }, navGroup: { marginTop: 48, gap: 8 },
  navActive: { minHeight: 44, flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.blueDeep, paddingHorizontal: 13, borderRadius: 6 },
  navActiveText: { color: colors.surface, fontSize: 14, fontWeight: '500' }, navItem: { minHeight: 44, flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 13 },
  navText: { color: colors.line, fontSize: 14 }, navIndex: { color: colors.accentBright, fontSize: 10, width: 22, fontWeight: '600', letterSpacing: 0.3 },
  sidebarFoot: { marginTop: 'auto', borderTopWidth: 1, borderTopColor: colors.inkSoft, paddingTop: 16 }, sidebarFootText: { color: colors.line, fontWeight: '500', fontSize: 12 }, sidebarFootSmall: { color: colors.mutedSoft, fontSize: 12, lineHeight: 16, marginTop: 6 },
  content: { paddingHorizontal: 10, paddingTop: 17, paddingBottom: 44, width: '100%', maxWidth: 1320, alignSelf: 'center' }, wideContent: { paddingHorizontal: 21, paddingTop: 34 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.blueLine, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 16, marginBottom: 20, gap: 12 },
  brandInline: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 17 }, brandRuleSmall: { width: 3, height: 22, backgroundColor: colors.blue }, brandNameSmall: { color: colors.ink, fontWeight: '600', letterSpacing: 1 },
  pageKicker: { color: colors.blue, fontSize: 12, letterSpacing: 1.25, fontWeight: '600' }, pageTitle: { color: colors.ink, fontSize: 26, lineHeight: 32, fontWeight: '500', marginTop: 5 }, pageSubtitle: { color: colors.muted, fontSize: 14, marginTop: 5 },
  profileButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: 8, maxWidth: 250 }, avatar: { width: 34, height: 34, borderRadius: 6, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.blueDeep, fontWeight: '600', fontSize: 14 }, profileButtonText: { flex: 1 }, profileName: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' }, profilePosition: { color: colors.mutedSoft, fontSize: 12, marginTop: 2 },
  topbarMobile: { alignItems: 'stretch', flexDirection: 'column' }, accountActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }, logoutButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 6, paddingHorizontal: 12 }, logoutButtonText: { color: colors.danger, fontSize: 12, fontWeight: '500' },
  dashboard: { marginBottom: 23 }, dashboardHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10, marginBottom: 12 }, dashboardKicker: { color: colors.blue, fontSize: 10, fontWeight: '600', letterSpacing: 1 }, dashboardTitle: { color: colors.ink, fontSize: 20, lineHeight: 26, fontWeight: '500', marginTop: 3 }, dashboardHint: { color: colors.mutedSoft, fontSize: 11 },
  dashboardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, dashboardMetric: { flexGrow: 1, flexBasis: '22%', minWidth: 142, minHeight: 118, justifyContent: 'space-between', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderTopWidth: 4, borderTopColor: colors.blue, borderRadius: 10, padding: 14 }, dashboardMetricCompact: { flexBasis: '47%', minWidth: 0 }, dashboardMetricLabel: { fontSize: 11, fontWeight: '600', letterSpacing: 0.35 }, dashboardMetricValue: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '600', marginTop: 10 }, dashboardMetricNote: { color: colors.muted, fontSize: 10, lineHeight: 14, marginTop: 3 },
  dashboardChart: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.blueLine, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 10, padding: 15, marginTop: 11 }, dashboardChartHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }, dashboardChartCopy: { flex: 1 }, dashboardChartTitle: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' }, dashboardChartSubtitle: { color: colors.muted, fontSize: 11, marginTop: 3 }, dashboardChartPercent: { color: colors.blueDeep, fontSize: 22, fontWeight: '600' }, dashboardBar: { height: 12, flexDirection: 'row', overflow: 'hidden', backgroundColor: colors.surfaceMuted, borderRadius: 6, marginTop: 14 }, dashboardBarReady: { height: '100%', backgroundColor: colors.accent }, dashboardBarIncomplete: { height: '100%', backgroundColor: colors.warning },
  dashboardLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 11 }, dashboardLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 }, dashboardLegendReadyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }, dashboardLegendIncompleteDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warning }, dashboardLegendText: { color: colors.muted, fontSize: 11 }, dashboardLegendValue: { color: colors.inkSoft, fontWeight: '600' },
  documentCarousel: { marginBottom: 8 }, carouselHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginBottom: 12 }, carouselHeading: { flex: 1, minWidth: 220 }, carouselKicker: { color: colors.blue, fontSize: 11, fontWeight: '600', letterSpacing: 1 }, carouselTitle: { color: colors.ink, fontSize: 19, lineHeight: 25, fontWeight: '500', marginTop: 4 },
  carouselControls: { flexDirection: 'row', alignItems: 'center', gap: 7 }, carouselControl: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }, carouselControlText: { color: colors.blueDeep, fontSize: 11, fontWeight: '500' }, carouselCount: { color: colors.blueDeep, fontSize: 11, fontWeight: '600', minWidth: 43, textAlign: 'center' },
  documentSlide: { minHeight: 260, flexDirection: 'column', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 6, overflow: 'hidden' }, documentSlideWide: { flexDirection: 'row' }, documentSlideMain: { flex: 1, padding: 22, justifyContent: 'center' }, documentSlideMeta: { flexDirection: 'row', alignItems: 'center', gap: 10 }, documentCode: { color: colors.blueDeep, fontSize: 11, fontWeight: '600', letterSpacing: 0.8 }, availabilityTag: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 3 }, availabilityTagReady: { backgroundColor: colors.successSoft }, availabilityTagPlanned: { backgroundColor: colors.blueSoft }, availabilityText: { fontSize: 10, fontWeight: '600', letterSpacing: 0.4 }, availabilityTextReady: { color: colors.success }, availabilityTextPlanned: { color: colors.blueDeep },
  documentTitle: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '500', marginTop: 14, maxWidth: 630 }, documentDescription: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 9, maxWidth: 610 }, primaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, paddingHorizontal: 16, borderRadius: 6, alignSelf: 'flex-start', marginTop: 18 }, primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '500' },
  plannedNote: { borderLeftWidth: 2, borderLeftColor: colors.blue, paddingLeft: 11, marginTop: 18 }, plannedNoteLabel: { color: colors.blueDeep, fontSize: 12, fontWeight: '500' }, plannedNoteText: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 }, documentSlideAside: { minHeight: 100, padding: 18, backgroundColor: colors.blueSoft, borderTopWidth: 1, borderTopColor: colors.blueLine }, documentSlideWideAside: { width: 238, justifyContent: 'center', borderTopWidth: 0, borderLeftWidth: 1, borderLeftColor: colors.blueLine }, asideLabel: { color: colors.blueDeep, fontSize: 10, fontWeight: '600', letterSpacing: 0.7 }, asideValue: { color: colors.inkSoft, fontSize: 14, fontWeight: '500', marginTop: 4 }, asideRule: { height: 1, backgroundColor: colors.blueLine, marginVertical: 13 }, asideHint: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 8 }, syncStatus: { flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: 1, borderTopColor: colors.blueLine, paddingTop: 10, marginTop: 12 }, syncStatusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent }, syncStatusText: { color: colors.muted, fontSize: 10, flexShrink: 1 },
  carouselPagination: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12 }, paginationItem: { minHeight: 60, minWidth: 90, flex: 1, flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 4, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 }, paginationItemSelected: { borderColor: colors.blue, backgroundColor: colors.blueSoft }, paginationCode: { color: colors.mutedSoft, fontSize: 10, fontWeight: '600' }, paginationName: { color: colors.muted, fontSize: 12, fontWeight: '600' }, paginationTextSelected: { color: colors.blueDeep, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 23, marginBottom: 13 }, sectionTitle: { color: colors.inkSoft, fontSize: 17, fontWeight: '500' }, sectionSubtitle: { color: colors.mutedSoft, fontSize: 12, marginTop: 4 }, countPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4, backgroundColor: colors.line }, countPillText: { color: colors.muted, fontSize: 12, fontWeight: '500' },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, backgroundColor: colors.warningSoft, borderRadius: 8, borderWidth: 1, borderColor: colors.warningSoft, marginBottom: 12 }, reminderIcon: { width: 25, height: 25, borderRadius: 8, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center' }, reminderIconText: { color: colors.warning, fontWeight: '600' }, reminderTitle: { color: colors.warning, fontSize: 12, fontWeight: '500' }, reminderText: { color: colors.warning, fontSize: 12, marginTop: 3, lineHeight: 15 },
  emptyCard: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 8, alignItems: 'center', paddingHorizontal: 20, paddingVertical: 25 }, emptyIcon: { width: 46, height: 46, borderRadius: 6, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }, emptyIconText: { color: colors.accent, fontSize: 13, fontWeight: '600' }, emptyTitle: { color: colors.inkSoft, fontSize: 14, fontWeight: '500', marginTop: 12 }, emptyText: { color: colors.mutedSoft, fontSize: 12, lineHeight: 17, textAlign: 'center', maxWidth: 350, marginTop: 5 }, secondaryButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.accent, borderRadius: 6, paddingHorizontal: 14, marginTop: 15 }, secondaryButtonText: { color: colors.accent, fontWeight: '500', fontSize: 12 },
  draftList: { gap: 10 }, draftCard: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 2, borderRadius: 8, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 9 }, draftMain: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 11 }, draftIcon: { width: 37, height: 37, borderRadius: 4, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' }, draftIconText: { color: colors.mutedSoft, fontSize: 10, fontWeight: '600' }, draftIconComplete: { backgroundColor: colors.accentSoft }, draftIconTextComplete: { color: colors.accent }, draftDetails: { flex: 1 }, draftName: { color: colors.inkSoft, fontWeight: '500', fontSize: 13 }, draftMeta: { color: colors.mutedSoft, fontSize: 12, marginTop: 4 }, statusTag: { borderRadius: 4, paddingVertical: 5, paddingHorizontal: 8 }, incompleteTag: { backgroundColor: colors.warningSoft }, completeTag: { backgroundColor: colors.successSoft }, statusTagText: { fontSize: 11, fontWeight: '500' }, incompleteTagText: { color: colors.warning }, completeTagText: { color: colors.success }, draftArrow: { color: colors.accent, fontSize: 12, fontWeight: '500', marginLeft: 2 }, draftFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', borderTopWidth: 1, borderTopColor: colors.line, marginTop: 9, paddingTop: 8, paddingLeft: 48 }, updatedText: { color: colors.mutedSoft, fontSize: 11 },
  footerNote: { marginTop: 16, alignItems: 'center' }, footerNoteText: { color: colors.mutedSoft, fontSize: 11 },
  draftFootActions: { justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  removeDraftButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 6, paddingHorizontal: 11 },
  removeDraftButtonDisabled: { opacity: 0.55 },
  removeDraftButtonText: { color: colors.danger, fontSize: 11, fontWeight: '500' },
  draftActionNotice: { borderLeftWidth: 3, borderLeftColor: colors.blue, backgroundColor: colors.blueSoft, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  draftActionNoticeText: { color: colors.blueDeep, fontSize: 12, lineHeight: 17 },
  draftActionNoticeError: { borderLeftColor: colors.danger, backgroundColor: colors.dangerSoft },
  draftActionNoticeErrorText: { color: colors.danger },
  workspaceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 11 }, workspaceAction: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 11 }, workspaceActionText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, conflictAction: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.warningSoft, borderColor: colors.warningSoft, borderWidth: 1, borderRadius: 6, paddingHorizontal: 11 }, conflictActionText: { color: colors.warning, fontSize: 12, fontWeight: '500' },
});

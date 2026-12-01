import { colors, shadows } from '../lib/theme';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { Alert, Animated, Easing, Platform, ScrollView, StyleSheet, Pressable, View, useWindowDimensions } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { BrandLockup } from '../components/brand';
import { useSQLiteContext } from 'expo-sqlite';
import { getDrafts, getLocalConflicts, getProfile, getSyncMeta, getSyncMetas, removeDraft, saveDraft } from '../lib/local/sqlite';
import { destinationTypeLabel, duplicateReportDraft, formatDate, isComplete, tripDays, type EmployeeProfile, type ReportDraft } from '../lib/report';
import { useSession } from '../lib/session';
import { synchronizeDrafts } from '../lib/sync';
import { firebaseErrorMessage, hideOwnedDraft } from '../lib/cloud';
import { AndroidMenuButton } from '../components/android-navigation';
import { DatePickerField } from '../components/date-picker-field';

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

function documentAccent(index: number) {
  if (index === 0) return colors.accent;
  if (index === 1) return colors.blue;
  return colors.warning;
}

function documentAccentSoft(index: number) {
  if (index === 0) return colors.accentSoft;
  if (index === 1) return colors.blueSoft;
  return colors.warningSoft;
}

type DraftIdentityFilter = 'all' | 'self' | 'other';
type DraftDateFilter = 'all' | '3days' | '1week' | '1month' | 'custom';
type DraftSortOrder = 'desc' | 'asc';
type DraftFilterOption = { value: string; label: string };

const identityFilterOptions: DraftFilterOption[] = [
  { value: 'all', label: 'Semua identitas' },
  { value: 'self', label: 'Saya sendiri' },
  { value: 'other', label: 'Pegawai lain' },
];

const dateFilterOptions: DraftFilterOption[] = [
  { value: 'all', label: 'Semua tanggal' },
  { value: '3days', label: '3 hari terakhir' },
  { value: '1week', label: '1 minggu terakhir' },
  { value: '1month', label: '1 bulan terakhir' },
  { value: 'custom', label: 'Pilih rentang tanggal' },
];

const sortFilterOptions: DraftFilterOption[] = [
  { value: 'desc', label: 'Terbaru dahulu' },
  { value: 'asc', label: 'Terlama dahulu' },
];

function draftCreationTime(draft: ReportDraft) {
  const createdAt = Date.parse(draft.createdAt || '');
  if (Number.isFinite(createdAt)) return createdAt;
  const updatedAt = Date.parse(draft.updatedAt || '');
  return Number.isFinite(updatedAt) ? updatedAt : 0;
}

function isoDateBoundary(value: string, endOfDay = false) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
  if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return null;
  return date.getTime();
}

function dateFilterStart(filter: DraftDateFilter, now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (filter === '3days') start.setDate(start.getDate() - 2);
  if (filter === '1week') start.setDate(start.getDate() - 6);
  if (filter === '1month') {
    const day = start.getDate();
    const previousMonth = new Date(start.getFullYear(), start.getMonth() - 1, 1);
    const lastDay = new Date(previousMonth.getFullYear(), previousMonth.getMonth() + 1, 0).getDate();
    previousMonth.setDate(Math.min(day, lastDay));
    return previousMonth.getTime();
  }
  return start.getTime();
}

export default function HomeScreen() {
  return <EmployeeDashboard />;
}

function EmployeeDashboard() {
  const session = useSession();
  const database = useSQLiteContext();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 840;
  const compact = width < 560;
  const dashboardFourColumns = width >= 900;
  const [drafts, setDrafts] = useState<ReportDraft[]>([]);
  const [profile, setProfile] = useState<EmployeeProfile>({ name: '', nip: '', position: '' });
  const [identityFilter, setIdentityFilter] = useState<DraftIdentityFilter>('all');
  const [dateFilter, setDateFilter] = useState<DraftDateFilter>('all');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [sortOrder, setSortOrder] = useState<DraftSortOrder>('desc');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [openFilter, setOpenFilter] = useState<'identity' | 'date' | 'sort' | 'employee' | null>(null);
  const [filterNow, setFilterNow] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('Belum disinkronkan');
  const [conflictCount, setConflictCount] = useState(0);
  const [activeDocumentIndex, setActiveDocumentIndex] = useState(0);
  const [carouselProgress] = useState(() => new Animated.Value(1));
  const [carouselDirection, setCarouselDirection] = useState<-1 | 1>(1);
  const carouselTransitioning = useRef(false);
  const [busyDraftId, setBusyDraftId] = useState('');
  const [busyDraftAction, setBusyDraftAction] = useState<'duplicate' | 'delete' | ''>('');
  const [draftActionMessage, setDraftActionMessage] = useState('');
  const [draftActionIsError, setDraftActionIsError] = useState(false);

  const employeeNames = useMemo(() => {
    const names = new Map<string, string>();
    drafts.forEach((draft) => {
      const name = draft.employeeName.trim();
      if (name) names.set(name.toLocaleLowerCase('id-ID'), name);
    });
    return [...names.values()].sort((left, right) => left.localeCompare(right, 'id'));
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    const from = dateFilter === 'custom' && createdFrom ? isoDateBoundary(createdFrom) : null;
    const to = dateFilter === 'custom' && createdTo ? isoDateBoundary(createdTo, true) : null;
    if (from !== null && to !== null && from > to) return [];
    const now = filterNow;
    const quickStart = dateFilter !== 'all' && dateFilter !== 'custom' && now ? dateFilterStart(dateFilter, now) : null;
    const filtered = drafts.filter((draft) => {
      if (identityFilter !== 'all' && draft.identityMode !== identityFilter) return false;
      if (employeeFilter && draft.employeeName.trim().toLocaleLowerCase('id-ID') !== employeeFilter.toLocaleLowerCase('id-ID')) return false;
      const createdAt = draftCreationTime(draft);
      if (quickStart !== null && (createdAt < quickStart || createdAt > now)) return false;
      if (dateFilter === 'custom') {
        if (createdFrom && (from === null || createdAt < from)) return false;
        if (createdTo && (to === null || createdAt > to)) return false;
      }
      return true;
    });
    return filtered.sort((left, right) => (draftCreationTime(left) - draftCreationTime(right)) * (sortOrder === 'asc' ? 1 : -1));
  }, [createdFrom, createdTo, dateFilter, drafts, employeeFilter, filterNow, identityFilter, sortOrder]);

  const refresh = useCallback(async () => {
    if (!session.user) return;
    setFilterNow(Date.now());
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
    setBusyDraftAction('delete');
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
      setBusyDraftAction('');
    }
  }, [database, session.user]);

  const duplicateDraft = useCallback(async (draft: ReportDraft) => {
    if (!session.user) return;
    setBusyDraftId(draft.id);
    setBusyDraftAction('duplicate');
    setDraftActionMessage('');
    setDraftActionIsError(false);
    try {
      const copy = duplicateReportDraft(draft);
      const saved = await saveDraft(database, copy, { ownerUserId: session.user.id });
      setDrafts((current) => [saved, ...current]);
      setDraftActionMessage('Salinan draft berhasil dibuat.');
      if (!session.offline) {
        try {
          await synchronizeDrafts(database, session.user);
          setSyncMessage('Tersinkron ke akun');
        } catch {
          setDraftActionMessage('Salinan draft tersimpan di perangkat dan akan disinkronkan saat koneksi tersedia.');
        }
      }
    } catch (error) {
      setDraftActionMessage(firebaseErrorMessage(error));
      setDraftActionIsError(true);
    } finally {
      setBusyDraftId('');
      setBusyDraftAction('');
    }
  }, [database, session.offline, session.user]);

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

  const employeeFilterOptions = useMemo(() => [
    { value: '', label: 'Semua nama' },
    ...employeeNames.map((name) => ({ value: name, label: name })),
  ], [employeeNames]);
  const activeFilterOptions = openFilter === 'identity'
    ? identityFilterOptions
    : openFilter === 'date'
      ? dateFilterOptions
      : openFilter === 'sort'
        ? sortFilterOptions
        : openFilter === 'employee' ? employeeFilterOptions : [];
  const activeFilterTitle = openFilter === 'identity'
    ? 'Pilih identitas laporan'
    : openFilter === 'date'
      ? 'Pilih tanggal pembuatan'
      : openFilter === 'sort'
        ? 'Urutkan tanggal pembuatan'
        : 'Pilih nama dari draft';
  const activeFilterValue = openFilter === 'identity'
    ? identityFilter
    : openFilter === 'date'
      ? dateFilter
      : openFilter === 'sort' ? sortOrder : employeeFilter;
  const filterValueLabel = (filter: 'identity' | 'date' | 'sort' | 'employee') => {
    if (filter === 'identity') return identityFilterOptions.find((option) => option.value === identityFilter)?.label ?? 'Semua identitas';
    if (filter === 'date') return dateFilterOptions.find((option) => option.value === dateFilter)?.label ?? 'Semua tanggal';
    if (filter === 'sort') return sortFilterOptions.find((option) => option.value === sortOrder)?.label ?? 'Terbaru dahulu';
    return employeeFilter || 'Semua nama';
  };
  const chooseFilterOption = (value: string) => {
    if (openFilter === 'identity') setIdentityFilter(value as DraftIdentityFilter);
    if (openFilter === 'date') {
      const nextDateFilter = value as DraftDateFilter;
      setDateFilter(nextDateFilter);
      if (nextDateFilter !== 'custom') {
        setCreatedFrom('');
        setCreatedTo('');
      }
    }
    if (openFilter === 'sort') setSortOrder(value as DraftSortOrder);
    if (openFilter === 'employee') setEmployeeFilter(value);
    setOpenFilter(null);
  };
  const resetDraftFilters = () => {
    setIdentityFilter('all');
    setDateFilter('all');
    setCreatedFrom('');
    setCreatedTo('');
    setSortOrder('desc');
    setEmployeeFilter('');
    setOpenFilter(null);
  };
  const filtersActive = identityFilter !== 'all' || dateFilter !== 'all' || createdFrom !== '' || createdTo !== '' || sortOrder !== 'desc' || employeeFilter !== '';
  const dateRangeInvalid = dateFilter === 'custom' && Boolean(createdFrom && createdTo) && (isoDateBoundary(createdFrom) ?? 0) > (isoDateBoundary(createdTo, true) ?? 0);

  const ready = drafts.filter(isComplete).length;
  const incomplete = drafts.length - ready;
  const completionPercent = drafts.length ? Math.round((ready / drafts.length) * 100) : 0;
  const readyBarWidth = drafts.length ? `${completionPercent}%` : '0%';
  const incompleteBarWidth = drafts.length ? `${100 - completionPercent}%` : '0%';
  const activeDocument = documentTypes[activeDocumentIndex] ?? documentTypes[0];
  const transitionDocument = (nextIndex: number, direction: -1 | 1) => {
    if (carouselTransitioning.current || nextIndex === activeDocumentIndex) return;
    carouselTransitioning.current = true;
    setCarouselDirection(direction);
    const useNativeDriver = Platform.OS !== 'web';
    carouselProgress.stopAnimation();
    carouselProgress.setValue(0);
    setActiveDocumentIndex(nextIndex);
    Animated.timing(carouselProgress, {
      toValue: 1,
      duration: 300,
      easing: Easing.out(Easing.cubic),
      useNativeDriver,
    }).start(() => { carouselTransitioning.current = false; });
  };
  const moveDocument = (direction: -1 | 1) => {
    transitionDocument((activeDocumentIndex + direction + documentTypes.length) % documentTypes.length, direction);
  };

  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={[styles.content, wide && styles.wideContent]}>
        <View style={[styles.topbar, !wide && styles.topbarMobile]}>
          <View>
            <BrandLockup size={28} tone="light" style={styles.brandInline} />
            <Text style={styles.pageKicker}>{session.user?.role === 'admin' ? 'TAMPILAN PENGGUNA · ADMIN' : 'RUANG KERJA PEGAWAI'}</Text>
            <Text style={styles.pageTitle}>Beranda SIMPEL-DOK</Text>
            <Text style={styles.pageSubtitle}>Pilih jenis dokumen atau lanjutkan draft yang tersimpan.</Text>
          </View>
          <View style={styles.accountActions}>
            <Link href="/profile" asChild><Pressable style={styles.profileButton}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{profile.name ? profile.name.trim().charAt(0).toUpperCase() : 'P'}</Text></View>
              <View style={styles.profileButtonText}><Text style={styles.profileName} numberOfLines={1}>{profile.name || 'Lengkapi profil'}</Text><Text style={styles.profilePosition} numberOfLines={1}>{profile.position || 'Profil pegawai'}</Text></View>
            </Pressable></Link>
            <AndroidMenuButton />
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
            <DashboardMetric compact={!dashboardFourColumns} label="Belum selesai" value={incomplete} note="Perlu dilanjutkan" accent={colors.danger} />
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
              <CarouselControl direction="previous" onPress={() => moveDocument(-1)} />
              <Text style={styles.carouselCount}>{String(activeDocumentIndex + 1).padStart(2, '0')} / {String(documentTypes.length).padStart(2, '0')}</Text>
              <CarouselControl direction="next" onPress={() => moveDocument(1)} />
            </View>
          </View>

          <Animated.View style={[styles.documentSlide, wide && styles.documentSlideWide, { borderLeftColor: documentAccent(activeDocumentIndex), opacity: carouselProgress.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0.35, 1, 1] }), transform: [{ translateX: carouselProgress.interpolate({ inputRange: [0, 1], outputRange: [carouselDirection * 24, 0] }) }, { scale: carouselProgress.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] }) }] }]}>
            <View style={styles.documentSlideMain}>
              <View style={[styles.documentSlideMeta, { backgroundColor: documentAccentSoft(activeDocumentIndex), borderColor: documentAccent(activeDocumentIndex) }]}>
                <Text style={[styles.documentCode, { color: documentAccent(activeDocumentIndex) }]}>{activeDocument.code} / 03</Text>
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
            <View style={[styles.documentSlideAside, wide && styles.documentSlideWideAside, { backgroundColor: documentAccentSoft(activeDocumentIndex) }]}>
              <Text style={styles.asideLabel}>{activeDocument.available ? 'KETERSEDIAAN' : 'TAHAP SAAT INI'}</Text>
              <Text style={styles.asideValue}>{activeDocument.available ? 'Siap digunakan' : 'Menunggu format'}</Text>
              <View style={styles.asideRule} />
              <Text style={styles.asideLabel}>{activeDocument.available ? 'HASIL DOKUMEN' : 'JENIS DOKUMEN'}</Text>
              <Text style={styles.asideValue}>{activeDocument.available ? 'PDF, XLSX, dan Word' : activeDocument.shortName}</Text>
              {activeDocument.available ? <Text style={styles.asideHint}>Draft dapat disimpan offline dan disinkronkan saat koneksi tersedia.</Text> : null}
              <View style={styles.syncStatus}><View style={styles.syncStatusDot} /><Text style={styles.syncStatusText}>{syncMessage}</Text></View>
            </View>
          </Animated.View>

          <View style={styles.carouselPagination}>
            {documentTypes.map((document, index) => {
              const selected = index === activeDocumentIndex;
              const accent = documentAccent(index);
              return <Pressable key={document.code} accessibilityRole="button" accessibilityLabel={`Tampilkan ${document.name}`} accessibilityState={{ selected }} onPress={() => transitionDocument(index, index >= activeDocumentIndex ? 1 : -1)} style={[styles.paginationItem, { borderLeftColor: accent, borderLeftWidth: 5 }, selected && { borderColor: accent, backgroundColor: documentAccentSoft(index) }]}>
                <Text style={[styles.paginationCode, selected && styles.paginationTextSelected, selected && { color: accent }]}>{document.code}</Text>
                <Text numberOfLines={1} style={[styles.paginationName, selected && styles.paginationTextSelected, selected && { color: accent }]}>{document.tabLabel}</Text>
              </Pressable>;
            })}
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <View><Text style={styles.sectionTitle}>Draft laporan perjalanan dinas</Text><Text style={styles.sectionSubtitle}>Lanjutkan penyusunan yang tersimpan.</Text></View>
          <View style={styles.countPill}><Text style={styles.countPillText}>{filteredDrafts.length} dari {drafts.length} draft</Text></View>
        </View>

        <View style={styles.workspaceActions}>
          <Link href="/calendar" asChild><Pressable style={styles.workspaceAction}><Text style={styles.workspaceActionText}>Kalender</Text></Pressable></Link>
          {session.user?.role === 'admin' ? <Link href="/admin" asChild><Pressable style={styles.workspaceAction}><Text style={styles.workspaceActionText}>Ruang admin</Text></Pressable></Link> : null}
          <Pressable style={styles.workspaceAction} disabled={syncing} onPress={() => void refresh()}><Text style={styles.workspaceActionText}>{syncing ? 'Menyinkronkan…' : 'Sinkronkan'}</Text></Pressable>
          <Pressable style={styles.workspaceAction} onPress={() => router.push('/restore-requests')}><Text style={styles.workspaceActionText}>Draft tersembunyi</Text></Pressable>
          {conflictCount > 0 && <Pressable style={styles.conflictAction} onPress={() => router.push('/conflicts')}><Text style={styles.conflictActionText}>{conflictCount} konflik</Text></Pressable>}
        </View>

        {drafts.length > 0 && <View style={styles.filterCard}>
          <View style={styles.filterCardHeader}>
           <View><Text style={styles.filterTitle}>Saring daftar draft</Text><Text style={styles.filterHint}>Identitas pegawai pada laporan; tanggal memakai tanggal pembuatan.</Text></View>
            {filtersActive ? <Pressable accessibilityRole="button" onPress={resetDraftFilters} style={styles.clearFilterButton}><Text style={styles.clearFilterText}>Atur ulang</Text></Pressable> : null}
          </View>
          <View style={styles.filterControls}>
             <FilterTrigger label="Identitas pegawai" value={filterValueLabel('identity')} expanded={openFilter === 'identity'} onPress={() => setOpenFilter((current) => current === 'identity' ? null : 'identity')} />
            <FilterTrigger label="Tanggal dibuat" value={filterValueLabel('date')} expanded={openFilter === 'date'} onPress={() => setOpenFilter((current) => current === 'date' ? null : 'date')} />
            <FilterTrigger label="Urutan tanggal" value={filterValueLabel('sort')} expanded={openFilter === 'sort'} onPress={() => setOpenFilter((current) => current === 'sort' ? null : 'sort')} />
            <FilterTrigger label="Nama pegawai" value={filterValueLabel('employee')} expanded={openFilter === 'employee'} onPress={() => setOpenFilter((current) => current === 'employee' ? null : 'employee')} />
          </View>
          {openFilter ? <View style={styles.filterOptionsPanel}>
            <Text style={styles.filterOptionsTitle}>{activeFilterTitle}</Text>
            {openFilter === 'employee'
              ? <ScrollView style={styles.employeeOptionsScroll} contentContainerStyle={styles.employeeOptions} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {activeFilterOptions.map((option) => <FilterOptionButton key={`${openFilter}-${option.value || 'all'}`} label={option.label} selected={option.value === activeFilterValue} onPress={() => chooseFilterOption(option.value)} />)}
              </ScrollView>
              : <View style={styles.filterOptions}>
                {activeFilterOptions.map((option) => <FilterOptionButton key={`${openFilter}-${option.value}`} label={option.label} selected={option.value === activeFilterValue} onPress={() => chooseFilterOption(option.value)} />)}
              </View>}
          </View> : null}
          {dateFilter === 'custom' ? <View style={styles.customDateSection}>
            <Text style={styles.customDateHint}>Pilih tanggal pembuatan awal, akhir, atau keduanya.</Text>
            <View style={[styles.customDateRange, compact && styles.customDateRangeCompact]}>
              <View style={styles.customDateField}><Text style={styles.customDateLabel}>Dari tanggal</Text><DatePickerField value={createdFrom} onChangeText={setCreatedFrom} accessibilityLabel="Tanggal pembuatan mulai" format="iso" /></View>
              <View style={styles.customDateField}><Text style={styles.customDateLabel}>Sampai tanggal</Text><DatePickerField value={createdTo} onChangeText={setCreatedTo} accessibilityLabel="Tanggal pembuatan sampai" format="iso" /></View>
            </View>
            {dateRangeInvalid ? <Text style={styles.filterError}>Tanggal awal harus sama dengan atau sebelum tanggal akhir.</Text> : null}
          </View> : null}
        </View>}

        {draftActionMessage ? <View style={[styles.draftActionNotice, draftActionIsError && styles.draftActionNoticeError]}><Text style={[styles.draftActionNoticeText, draftActionIsError && styles.draftActionNoticeErrorText]}>{draftActionMessage}</Text></View> : null}

        {incomplete > 0 && <View style={styles.reminder}><View style={styles.reminderIcon}><Text style={styles.reminderIconText}>!</Text></View><View style={{ flex: 1 }}><Text style={styles.reminderTitle}>Ada {incomplete} draft yang belum selesai</Text><Text style={styles.reminderText}>Lengkapi isian wajib dan minimal satu rincian kegiatan sebelum ekspor.</Text></View></View>}

        {drafts.length === 0 ? <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>SPD</Text></View>
          <Text style={styles.emptyTitle}>Belum ada draft laporan</Text>
          <Text style={styles.emptyText}>Mulai dari laporan perjalanan dinas pertama Anda. Draft dapat disimpan dan dilanjutkan nanti.</Text>
          <Pressable style={styles.secondaryButton} onPress={() => router.push('/report/new')}><Text style={styles.secondaryButtonText}>Buat laporan pertama</Text></Pressable>
        </View> : filteredDrafts.length === 0 ? <View style={styles.emptyFilterCard}>
          <Text style={styles.emptyFilterTitle}>Tidak ada draft yang cocok</Text>
          <Text style={styles.emptyFilterText}>Ubah pilihan filter atau atur ulang untuk melihat seluruh draft.</Text>
          <Pressable accessibilityRole="button" onPress={resetDraftFilters} style={styles.clearFilterButton}><Text style={styles.clearFilterText}>Atur ulang filter</Text></Pressable>
        </View> : <View style={styles.draftList}>
          {filteredDrafts.map((draft) => {
            const complete = isComplete(draft);
            const days = tripDays(draft);
            return <View style={styles.draftCard} key={draft.id}>
              <Pressable style={styles.draftMain} onPress={() => router.push(`/report/${draft.id}`)}>
                <View style={[styles.draftIcon, complete && styles.draftIconComplete]}><Text style={[styles.draftIconText, complete && styles.draftIconTextComplete]}>SPD</Text></View>
                <View style={styles.draftDetails}>
                  <Text style={styles.draftName}>{draft.employeeName || 'Laporan tanpa nama'}</Text>
                  <Text style={styles.draftMeta}>{draft.purpose || 'Tujuan belum diisi'}{draft.tripStart ? ` · ${formatDate(draft.tripStart)}` : ''}{days ? ` · ${days} hari` : ''}</Text>
                  <Text style={styles.draftDestination}>{destinationTypeLabel(draft.villageType) || 'Desa/kelurahan'} {draft.village?.trim() || 'belum diisi'} · Kecamatan {draft.district?.trim() || 'belum diisi'}</Text>
                </View>
                <View style={[styles.statusTag, complete ? styles.completeTag : styles.incompleteTag]}><Text style={[styles.statusTagText, complete ? styles.completeTagText : styles.incompleteTagText]}>{complete ? 'Siap ekspor' : 'Belum selesai'}</Text></View>
                <Text style={styles.draftArrow}>Buka</Text>
              </Pressable>
              <View style={[styles.draftFoot, styles.draftFootActions]}>
                <Text style={styles.updatedText}>Disimpan {new Date(draft.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</Text>
                <View style={styles.draftActionButtons}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Duplikasi draft ${draft.employeeName || 'tanpa nama'}`}
                    accessibilityHint="Membuat salinan draft baru tanpa mengubah draft ini."
                    disabled={busyDraftId !== '' || syncing}
                    style={[styles.duplicateDraftButton, (busyDraftId !== '' || syncing) && styles.removeDraftButtonDisabled]}
                    onPress={() => void duplicateDraft(draft)}
                  >
                    <Text style={styles.duplicateDraftButtonText}>{busyDraftId === draft.id && busyDraftAction === 'duplicate' ? 'Menyalin…' : 'Duplikasi'}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Hapus draft ${draft.employeeName || 'tanpa nama'} dari daftar Anda`}
                    accessibilityHint="Draft tetap dapat dilihat oleh admin kantor."
                    disabled={busyDraftId !== '' || syncing}
                    style={[styles.removeDraftButton, (busyDraftId !== '' || syncing) && styles.removeDraftButtonDisabled]}
                    onPress={() => confirmHideDraft(draft)}
                  >
                    <Text style={styles.removeDraftButtonText}>{busyDraftId === draft.id && busyDraftAction === 'delete' ? 'Menghapus…' : 'Hapus draft'}</Text>
                  </Pressable>
                </View>
              </View>
            </View>;
          })}
        </View>}

        <View style={styles.footerNote}><Text style={styles.footerNoteText}>Draft tersimpan di perangkat dan disinkronkan saat koneksi tersedia.</Text></View>
      </ScrollView>
    </View>
  );
}

function CarouselControl({ direction, onPress }: { direction: 'previous' | 'next'; onPress: () => void }) {
  const [hovered, setHovered] = useState(false);
  const isNext = direction === 'next';
  const label = isNext ? 'Berikutnya' : 'Sebelumnya';
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={`Jenis dokumen ${label.toLowerCase()}`}
    onPress={onPress}
    onHoverIn={() => setHovered(true)}
    onHoverOut={() => setHovered(false)}
    android_ripple={{ color: isNext ? 'rgba(255,255,255,0.18)' : 'rgba(47,111,237,0.14)' }}
    style={({ pressed }) => [styles.carouselControl, isNext ? styles.carouselControlNext : styles.carouselControlPrevious, hovered && styles.carouselControlHovered, pressed && styles.carouselControlPressed]}
  >
    {!isNext ? <View style={styles.carouselArrow}><Text style={styles.carouselArrowText}>‹</Text></View> : null}
    <Text style={[styles.carouselControlText, isNext && styles.carouselControlTextNext]}>{label}</Text>
    {isNext ? <View style={[styles.carouselArrow, styles.carouselArrowNext]}><Text style={styles.carouselArrowText}>›</Text></View> : null}
  </Pressable>;
}

function FilterTrigger({ label, value, expanded, onPress }: { label: string; value: string; expanded: boolean; onPress: () => void }) {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={`${label}: ${value}`}
    accessibilityState={{ expanded }}
    onPress={onPress}
    style={({ pressed }) => [styles.filterTrigger, expanded && styles.filterTriggerExpanded, pressed && styles.filterTriggerPressed]}
  >
    <View style={styles.filterTriggerCopy}>
      <Text style={styles.filterTriggerLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.filterTriggerValue} numberOfLines={1}>{value}</Text>
    </View>
    <Text style={styles.filterChevron}>{expanded ? '⌃' : '⌄'}</Text>
  </Pressable>;
}

function FilterOptionButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected }}
    onPress={onPress}
    style={({ pressed }) => [styles.filterOption, selected && styles.filterOptionSelected, pressed && styles.filterOptionPressed]}
  >
    <Text style={[styles.filterOptionText, selected && styles.filterOptionTextSelected]}>{label}</Text>
    {selected ? <Text style={styles.filterOptionCheck}>✓</Text> : null}
  </Pressable>;
}

function DashboardMetric({ compact, label, value, note, accent }: { compact: boolean; label: string; value: string | number; note: string; accent: string }) {
  return (
    <View style={[styles.dashboardMetric, compact && styles.dashboardMetricCompact]}>
      <View style={[styles.dashboardMetricHead, { backgroundColor: accent }]}>
        <Text style={styles.dashboardMetricLabel}>{label}</Text>
        <Text style={styles.dashboardMetricValue}>{value}</Text>
      </View>
      <Text style={styles.dashboardMetricNote}>{note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'column', backgroundColor: colors.page },
  content: { paddingHorizontal: 10, paddingTop: 17, paddingBottom: 44, width: '100%', maxWidth: 1320, alignSelf: 'center' }, wideContent: { paddingHorizontal: 21, paddingTop: 34 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 16, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 22, gap: 12, ...shadows.raised },
  brandInline: { marginBottom: 17 },
  pageKicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 1.25, fontWeight: '700' }, pageTitle: { color: colors.surface, fontSize: 27, lineHeight: 34, fontWeight: '700', marginTop: 5 }, pageSubtitle: { color: '#E7EEFF', fontSize: 14, marginTop: 5 },
  profileButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 9, padding: 8, maxWidth: 250 }, avatar: { width: 34, height: 34, borderRadius: 9, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.blueDeep, fontWeight: '600', fontSize: 14 }, profileButtonText: { flex: 1 }, profileName: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' }, profilePosition: { color: colors.mutedSoft, fontSize: 12, marginTop: 2 },
  topbarMobile: { alignItems: 'stretch', flexDirection: 'column' }, accountActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  dashboard: { marginBottom: 23 }, dashboardHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10, marginBottom: 12 }, dashboardKicker: { color: colors.blue, fontSize: 10, fontWeight: '600', letterSpacing: 1 }, dashboardTitle: { color: colors.ink, fontSize: 20, lineHeight: 26, fontWeight: '500', marginTop: 3 }, dashboardHint: { color: colors.mutedSoft, fontSize: 11 },
  dashboardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, dashboardMetric: { flexGrow: 1, flexBasis: '22%', minWidth: 142, minHeight: 126, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 14, ...shadows.card }, dashboardMetricCompact: { flexBasis: '47%', minWidth: 0 }, dashboardMetricHead: { minHeight: 91, justifyContent: 'space-between', paddingHorizontal: 15, paddingTop: 13, paddingBottom: 12, borderTopLeftRadius: 12, borderTopRightRadius: 12 }, dashboardMetricLabel: { color: colors.surface, fontSize: 11, fontWeight: '700', letterSpacing: 0.35 }, dashboardMetricValue: { color: colors.surface, fontSize: 28, lineHeight: 34, fontWeight: '700' }, dashboardMetricNote: { color: colors.muted, fontSize: 10, lineHeight: 14, marginTop: 0, paddingHorizontal: 15, paddingVertical: 11 },
  dashboardChart: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.blueLine, borderLeftWidth: 5, borderLeftColor: colors.blue, borderRadius: 14, padding: 16, marginTop: 12, ...shadows.card }, dashboardChartHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }, dashboardChartCopy: { flex: 1 }, dashboardChartTitle: { color: colors.inkSoft, fontSize: 13, fontWeight: '600' }, dashboardChartSubtitle: { color: colors.muted, fontSize: 11, marginTop: 3 }, dashboardChartPercent: { color: colors.blueDeep, fontSize: 22, fontWeight: '700' }, dashboardBar: { height: 12, flexDirection: 'row', overflow: 'hidden', backgroundColor: colors.surfaceMuted, borderRadius: 8, marginTop: 14 }, dashboardBarReady: { height: '100%', backgroundColor: colors.successBright }, dashboardBarIncomplete: { height: '100%', backgroundColor: colors.danger },
  dashboardLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 11 }, dashboardLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 }, dashboardLegendReadyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.successBright }, dashboardLegendIncompleteDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger }, dashboardLegendText: { color: colors.muted, fontSize: 11 }, dashboardLegendValue: { color: colors.inkSoft, fontWeight: '600' },
  documentCarousel: { marginBottom: 8 }, carouselHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginBottom: 12 }, carouselHeading: { flex: 1, minWidth: 220 }, carouselKicker: { color: colors.blue, fontSize: 11, fontWeight: '600', letterSpacing: 1 }, carouselTitle: { color: colors.ink, fontSize: 19, lineHeight: 25, fontWeight: '500', marginTop: 4 },
  carouselControls: { flexDirection: 'row', alignItems: 'center', gap: 8 }, carouselCount: { color: colors.blueDeep, fontSize: 11, fontWeight: '700', minWidth: 43, textAlign: 'center' },
  carouselControl: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10, borderWidth: 1.5, borderRadius: 999, ...shadows.card }, carouselControlPrevious: { backgroundColor: colors.surface, borderColor: colors.blueLine }, carouselControlNext: { backgroundColor: colors.blueDeep, borderColor: colors.blue }, carouselControlHovered: { borderColor: colors.blue, transform: [{ translateY: -1 }], ...shadows.raised }, carouselControlPressed: { opacity: 0.88, transform: [{ scale: 0.97 }] }, carouselArrow: { width: 25, height: 25, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blueSoft }, carouselArrowNext: { backgroundColor: colors.accentBright }, carouselArrowText: { color: colors.blueDeep, fontSize: 21, lineHeight: 23, fontWeight: '600', marginTop: -2 }, carouselControlText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' }, carouselControlTextNext: { color: colors.surface },
  documentSlide: { minHeight: 260, flexDirection: 'column', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.blueLine, borderLeftWidth: 6, borderLeftColor: colors.blue, borderRadius: 16, overflow: 'hidden', ...shadows.raised }, documentSlideWide: { flexDirection: 'row' }, documentSlideMain: { flex: 1, padding: 24, justifyContent: 'center' }, documentSlideMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1, borderRadius: 10, marginBottom: 4 }, documentCode: { color: colors.blueDeep, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 }, availabilityTag: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7 }, availabilityTagReady: { backgroundColor: colors.successSoft }, availabilityTagPlanned: { backgroundColor: colors.blueSoft }, availabilityText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 }, availabilityTextReady: { color: colors.success }, availabilityTextPlanned: { color: colors.blueDeep },
  documentTitle: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '500', marginTop: 14, maxWidth: 630 }, documentDescription: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 9, maxWidth: 610 }, primaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, paddingHorizontal: 16, borderRadius: 10, alignSelf: 'flex-start', marginTop: 18, ...shadows.card }, primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '500' },
  plannedNote: { borderLeftWidth: 2, borderLeftColor: colors.blue, paddingLeft: 11, marginTop: 18 }, plannedNoteLabel: { color: colors.blueDeep, fontSize: 12, fontWeight: '500' }, plannedNoteText: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 }, documentSlideAside: { minHeight: 100, padding: 18, backgroundColor: colors.blueSoft, borderTopWidth: 1, borderTopColor: colors.blueLine }, documentSlideWideAside: { width: 238, justifyContent: 'center', borderTopWidth: 0, borderLeftWidth: 1, borderLeftColor: colors.blueLine }, asideLabel: { color: colors.blueDeep, fontSize: 10, fontWeight: '600', letterSpacing: 0.7 }, asideValue: { color: colors.inkSoft, fontSize: 14, fontWeight: '500', marginTop: 4 }, asideRule: { height: 1, backgroundColor: colors.blueLine, marginVertical: 13 }, asideHint: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 8 }, syncStatus: { flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: 1, borderTopColor: colors.blueLine, paddingTop: 10, marginTop: 12 }, syncStatusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent }, syncStatusText: { color: colors.muted, fontSize: 10, flexShrink: 1 },
  carouselPagination: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12 }, paginationItem: { minHeight: 60, minWidth: 90, flex: 1, flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 4, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9, ...shadows.card }, paginationItemSelected: { borderColor: colors.blue, backgroundColor: colors.blueSoft }, paginationCode: { color: colors.mutedSoft, fontSize: 10, fontWeight: '600' }, paginationName: { color: colors.muted, fontSize: 12, fontWeight: '600' }, paginationTextSelected: { color: colors.blueDeep, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 23, marginBottom: 13, paddingHorizontal: 13, paddingVertical: 11, backgroundColor: colors.blueSoft, borderWidth: 1.5, borderColor: colors.blueLine, borderLeftWidth: 5, borderLeftColor: colors.accent, borderRadius: 11 }, sectionTitle: { color: colors.blueDeep, fontSize: 17, fontWeight: '600' }, sectionSubtitle: { color: colors.muted, fontSize: 12, marginTop: 4 }, countPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.blueLine, backgroundColor: colors.surface }, countPillText: { color: colors.blueDeep, fontSize: 12, fontWeight: '600' },
  filterCard: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.blueLine, borderLeftWidth: 5, borderLeftColor: colors.blue, borderRadius: 13, padding: 12, marginBottom: 12, ...shadows.card },
  filterCardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 11 },
  filterTitle: { color: colors.inkSoft, fontSize: 13, fontWeight: '600' }, filterHint: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 3, maxWidth: 430 },
  clearFilterButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 9, borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 8, backgroundColor: colors.surface }, clearFilterText: { color: colors.danger, fontSize: 11, fontWeight: '600' },
  filterControls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterTrigger: { minHeight: 58, flexGrow: 1, flexBasis: '22%', minWidth: 145, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1.5, borderColor: colors.blueLine, borderRadius: 9, backgroundColor: colors.blueSoft }, filterTriggerExpanded: { borderColor: colors.blue, backgroundColor: '#E4EDFF' }, filterTriggerPressed: { opacity: 0.82 }, filterTriggerCopy: { flex: 1, minWidth: 0 }, filterTriggerLabel: { color: colors.muted, fontSize: 10, fontWeight: '500' }, filterTriggerValue: { color: colors.blueDeep, fontSize: 12, fontWeight: '600', marginTop: 3 }, filterChevron: { color: colors.blueDeep, fontSize: 17, lineHeight: 20, fontWeight: '700' },
  filterOptionsPanel: { padding: 10, marginTop: 10, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.line, borderRadius: 9 }, filterOptionsTitle: { color: colors.inkSoft, fontSize: 11, fontWeight: '600', marginBottom: 7 }, filterOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  filterOption: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.surface }, filterOptionSelected: { borderColor: colors.blue, backgroundColor: colors.blueSoft }, filterOptionPressed: { opacity: 0.78 }, filterOptionText: { color: colors.inkSoft, fontSize: 12, fontWeight: '500' }, filterOptionTextSelected: { color: colors.blueDeep, fontWeight: '600' }, filterOptionCheck: { color: colors.blue, fontSize: 14, fontWeight: '700' },
  employeeOptionsScroll: { maxHeight: 220 }, employeeOptions: { gap: 6 },
  customDateSection: { marginTop: 11, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line }, customDateHint: { color: colors.muted, fontSize: 11, lineHeight: 15, marginBottom: 8 }, customDateRange: { flexDirection: 'row', gap: 9 }, customDateRangeCompact: { flexDirection: 'column' }, customDateField: { flex: 1, minWidth: 0, gap: 5 }, customDateLabel: { color: colors.inkSoft, fontSize: 11, fontWeight: '600' }, filterError: { color: colors.danger, fontSize: 11, marginTop: 7 },
  emptyFilterCard: { alignItems: 'flex-start', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.blueLine, borderRadius: 13, padding: 16, ...shadows.card }, emptyFilterTitle: { color: colors.inkSoft, fontSize: 14, fontWeight: '600' }, emptyFilterText: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, backgroundColor: colors.warningSoft, borderRadius: 8, borderWidth: 1, borderColor: colors.warningSoft, marginBottom: 12 }, reminderIcon: { width: 25, height: 25, borderRadius: 8, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center' }, reminderIconText: { color: colors.warning, fontWeight: '600' }, reminderTitle: { color: colors.warning, fontSize: 12, fontWeight: '500' }, reminderText: { color: colors.warning, fontSize: 12, marginTop: 3, lineHeight: 15 },
  emptyCard: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 14, alignItems: 'center', paddingHorizontal: 20, paddingVertical: 25, ...shadows.card }, emptyIcon: { width: 46, height: 46, borderRadius: 9, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }, emptyIconText: { color: colors.accent, fontSize: 13, fontWeight: '600' }, emptyTitle: { color: colors.inkSoft, fontSize: 14, fontWeight: '500', marginTop: 12 }, emptyText: { color: colors.mutedSoft, fontSize: 12, lineHeight: 17, textAlign: 'center', maxWidth: 350, marginTop: 5 }, secondaryButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.accent, borderRadius: 9, paddingHorizontal: 14, marginTop: 15 }, secondaryButtonText: { color: colors.accent, fontWeight: '500', fontSize: 12 },
  draftList: { gap: 10 }, draftCard: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 2, borderRadius: 13, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 10, ...shadows.card }, draftMain: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 11, marginHorizontal: -5, paddingHorizontal: 9, paddingVertical: 9, backgroundColor: colors.blueSoft, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 10 }, draftIcon: { width: 37, height: 37, borderRadius: 9, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }, draftIconText: { color: colors.blueDeep, fontSize: 10, fontWeight: '700' }, draftIconComplete: { backgroundColor: colors.successSoft }, draftIconTextComplete: { color: colors.success }, draftDetails: { flex: 1 }, draftName: { color: colors.inkSoft, fontWeight: '600', fontSize: 13 }, draftMeta: { color: colors.mutedSoft, fontSize: 12, marginTop: 4 }, draftDestination: { color: colors.blueDeep, fontSize: 11, marginTop: 4 }, statusTag: { borderRadius: 4, paddingVertical: 5, paddingHorizontal: 8 }, incompleteTag: { backgroundColor: colors.warningSoft }, completeTag: { backgroundColor: colors.successSoft }, statusTagText: { fontSize: 11, fontWeight: '500' }, incompleteTagText: { color: colors.warning }, completeTagText: { color: colors.success }, draftArrow: { color: colors.accent, fontSize: 12, fontWeight: '500', marginLeft: 2 }, draftFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', borderTopWidth: 1, borderTopColor: colors.line, marginTop: 9, paddingTop: 8, paddingLeft: 48 }, updatedText: { color: colors.mutedSoft, fontSize: 11 },
  footerNote: { marginTop: 16, alignItems: 'center' }, footerNoteText: { color: colors.mutedSoft, fontSize: 11 },
  draftFootActions: { justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }, draftActionButtons: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  duplicateDraftButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blueSoft, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 9, paddingHorizontal: 11 },
  duplicateDraftButtonText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' },
  removeDraftButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 9, paddingHorizontal: 11 },
  removeDraftButtonDisabled: { opacity: 0.55 },
  removeDraftButtonText: { color: colors.danger, fontSize: 11, fontWeight: '500' },
  draftActionNotice: { borderLeftWidth: 3, borderLeftColor: colors.blue, backgroundColor: colors.blueSoft, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  draftActionNoticeText: { color: colors.blueDeep, fontSize: 12, lineHeight: 17 },
  draftActionNoticeError: { borderLeftColor: colors.danger, backgroundColor: colors.dangerSoft },
  draftActionNoticeErrorText: { color: colors.danger },
  workspaceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 11 }, workspaceAction: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 11 }, workspaceActionText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, conflictAction: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.warningSoft, borderColor: colors.warningSoft, borderWidth: 1, borderRadius: 9, paddingHorizontal: 11 }, conflictActionText: { color: colors.warning, fontSize: 12, fontWeight: '500' },
});

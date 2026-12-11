import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors, glassSurface, liquidGlassSurface, pageBackground, shadows } from '../lib/theme';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { ActionButton, PageHeader } from '../components/ui';
import { useSQLiteContext } from 'expo-sqlite';
import { getDrafts, getLocalConflicts, getProfile, getSyncMeta, getSyncMetas, removeDraft, saveDraft } from '../lib/local/sqlite';
import { destinationTypeLabel, duplicateReportDraft, formatDate, isComplete, tripDays, type EmployeeProfile, type ReportDraft } from '../lib/report';
import { useSession } from '../lib/session';
import { useWorkspaceFocusEffect, useWorkspaceSync } from '../lib/workspace-sync';
import { firebaseErrorMessage, hideOwnedDraft } from '../lib/cloud';
import { useToast } from '../components/toast';
import { DatePickerField } from '../components/date-picker-field';

const documentTypes = [
  {
    code: '01',
    kind: 'perjadin',
    shortName: 'Perjadin',
    tabLabel: 'Perjadin',
    name: 'Laporan Perjalanan Dinas',
    available: true,
    description: 'Susun laporan perjalanan dinas menggunakan format kantor, lalu unduh hasilnya dalam PDF, XLSX, atau Word.',
  },
  {
    code: '02',
    kind: 'sk',
    shortName: 'Surat Keputusan',
    tabLabel: 'SK',
    name: 'Surat Keputusan (SK)',
    available: false,
    description: 'Jenis dokumen ini akan tersedia setelah format dan kebutuhan isian surat keputusan ditetapkan.',
  },
  {
    code: '03',
    kind: 'st',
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

const carouselScrollerWebStyle = {
  overflowX: 'auto',
  scrollSnapType: 'x mandatory',
  scrollBehavior: 'smooth',
  overscrollBehaviorX: 'contain',
  scrollbarWidth: 'none',
} as any;
const carouselSlideWebStyle = { scrollSnapAlign: 'center', scrollSnapStop: 'always' } as any;

function carouselPeekForWidth(width: number) {
  return Math.min(56, Math.max(width < 400 ? 14 : 20, width * (width < 400 ? 0.055 : 0.085)));
}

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
  const showToast = useToast();
  const database = useSQLiteContext();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 840;
  const compact = width < 560;
  const smallPhone = width < 400;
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
  const { syncing, statusMessage, synchronize } = useWorkspaceSync();
  const [conflictCount, setConflictCount] = useState(0);
  const [activeDocumentIndex, setActiveDocumentIndex] = useState(0);
  const [carouselViewportWidth, setCarouselViewportWidth] = useState(0);
  const carouselRef = useRef<ComponentRef<typeof ScrollView>>(null);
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

  useWorkspaceFocusEffect(useCallback(() => {
    if (!session.user) return;
    let active = true;
    const user = session.user;
    setFilterNow(Date.now());
    void Promise.all([
      getDrafts(database, user.id), getProfile(database), getSyncMetas(database),
      getLocalConflicts(database, user.role === 'admin' ? undefined : user.id),
    ]).then(([localDrafts, nextProfile, metas, conflicts]) => {
      if (!active) return;
      setDrafts(localDrafts.filter((draft) => !metas[draft.id]?.hidden));
      setProfile(nextProfile);
      setConflictCount(conflicts.length);
    }).catch(() => { if (active) showToast('Daftar draft belum dapat dibuka.', 'error'); });
    return () => { active = false; };
  }, [database, session.user, showToast]));

  const hideDraftFromWorkspace = useCallback(async (draft: ReportDraft) => {
    if (!session.user) return;
    setBusyDraftId(draft.id);
    setBusyDraftAction('delete');
    setDraftActionMessage('');
    setDraftActionIsError(false);
    try {
      const meta = await getSyncMeta(database, draft.id);
      if (meta?.syncState === 'conflict') throw new Error('Selesaikan konflik versi draft ini sebelum menghapusnya dari daftar.');
      if (!meta?.remoteVersion || meta.syncState === 'dirty') throw new Error('Tekan Sinkronkan sebelum menghapus draft ini agar admin memiliki salinan terbaru.');
      await hideOwnedDraft(draft.id, session.user);
      await removeDraft(database, draft.id);
      setDrafts((current) => current.filter((item) => item.id !== draft.id));
      setDraftActionMessage('');
      const syncNotice = await synchronize({ silent: true });
      const refreshedMeta = await getSyncMeta(database, draft.id);
      showToast(refreshedMeta?.syncState === 'hidden'
        ? 'Draft dihapus dari daftar Anda. Admin kantor tetap dapat melihatnya.'
        : syncNotice.tone === 'error'
          ? 'Draft sudah dihapus dari daftar Anda. Perangkat lain akan diperbarui saat sinkronisasi berikutnya.'
          : 'Draft dihapus dari daftar Anda. Sinkronisasi antarperangkat sedang disegarkan.',
      refreshedMeta?.syncState === 'hidden' ? 'success' : 'info');
    } catch (error) {
      const message = firebaseErrorMessage(error);
      setDraftActionMessage(message);
      setDraftActionIsError(true);
      showToast(message, 'error');
    } finally {
      setBusyDraftId('');
      setBusyDraftAction('');
    }
  }, [database, session.user, showToast, synchronize]);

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
      setDraftActionMessage('');
      const syncNotice = await synchronize({ silent: true });
      const refreshedMeta = await getSyncMeta(database, saved.id);
      showToast(refreshedMeta?.syncState === 'clean'
        ? 'Draft berhasil diduplikasi dan disinkronkan.'
        : syncNotice.tone === 'error'
          ? 'Salinan tersimpan di perangkat. Sinkronisasi akan dicoba kembali saat koneksi tersedia.'
          : 'Salinan tersimpan di perangkat dan menunggu koneksi untuk disinkronkan.',
      refreshedMeta?.syncState === 'clean' ? 'success' : 'info');
    } catch (error) {
      const message = firebaseErrorMessage(error);
      setDraftActionMessage(message);
      setDraftActionIsError(true);
      showToast(message, 'error');
    } finally {
      setBusyDraftId('');
      setBusyDraftAction('');
    }
  }, [database, session.user, showToast, synchronize]);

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
  const carouselGap = 8;
  const carouselPeek = carouselViewportWidth > 0 ? carouselPeekForWidth(carouselViewportWidth) : 0;
  const carouselSidePadding = carouselViewportWidth > 0 ? carouselPeek + carouselGap : 0;
  const carouselSlideWidth = carouselViewportWidth > 0 ? carouselViewportWidth - carouselSidePadding * 2 : 0;
  const carouselSnapInterval = carouselSlideWidth > 0 ? carouselSlideWidth + carouselGap : 0;
  const transitionDocument = (nextIndex: number) => {
    const index = Math.max(0, Math.min(documentTypes.length - 1, nextIndex));
    setActiveDocumentIndex(index);
    if (carouselSnapInterval > 0) carouselRef.current?.scrollTo({ x: index * carouselSnapInterval, animated: true });
  };
  const moveDocument = (direction: -1 | 1) => {
    transitionDocument((activeDocumentIndex + direction + documentTypes.length) % documentTypes.length);
  };
  const updateCarouselIndex = (offsetX: number) => {
    if (carouselSnapInterval <= 0) return;
    const index = Math.max(0, Math.min(documentTypes.length - 1, Math.round(offsetX / carouselSnapInterval)));
    setActiveDocumentIndex((current) => current === index ? current : index);
  };
  const handleCarouselLayout = (nextWidth: number) => {
    if (nextWidth <= 0 || Math.abs(nextWidth - carouselViewportWidth) < 1) return;
    setCarouselViewportWidth(nextWidth);
    const nextPeek = carouselPeekForWidth(nextWidth);
    const nextSidePadding = nextPeek + carouselGap;
    const nextSlideWidth = nextWidth - nextSidePadding * 2;
    requestAnimationFrame(() => carouselRef.current?.scrollTo({ x: activeDocumentIndex * (nextSlideWidth + carouselGap), animated: false }));
  };

  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={[styles.content, styles.contentReworked, wide && styles.wideContent, wide && styles.wideContentReworked, smallPhone && styles.contentSmallPhone]}>
        <PageHeader
          brand
          eyebrow={session.user?.role === 'admin' ? 'TAMPILAN PENGGUNA · ADMIN' : 'RUANG KERJA PEGAWAI'}
          title="Beranda SIMPEL-DOK"
          description="Pilih jenis dokumen atau lanjutkan draft yang tersimpan."
          rightContent={<View style={styles.accountActions}>
            <Pressable
              hoverScale={1.006}
              accessibilityRole="button"
              accessibilityLabel={syncing ? 'Sedang menyinkronkan draft' : 'Sinkronkan draft'}
              accessibilityState={{ busy: syncing, disabled: syncing }}
              disabled={syncing}
              onPress={() => void synchronize()}
              style={({ pressed }) => [
                styles.headerSyncButton,
                Platform.OS === 'web' && styles.headerSyncButtonWeb,
                pressed && styles.headerSyncPressed,
                syncing && styles.headerSyncBusy,
              ]}
            >
              <View style={styles.headerSyncIconWell}>
                {syncing
                  ? <ActivityIndicator size="small" color={colors.surface} />
                  : <Text style={styles.headerSyncIcon}>↻</Text>}
              </View>
              {!compact && <Text style={styles.headerSyncLabel}>{syncing ? 'Menyinkronkan…' : 'Sinkronkan'}</Text>}
            </Pressable>
            <Link href="/profile" asChild><Pressable hoverScale={1.006} style={styles.profileButton}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{profile.name ? profile.name.trim().charAt(0).toUpperCase() : 'P'}</Text></View>
              <View style={styles.profileButtonText}><Text style={styles.profileName} numberOfLines={1}>{profile.name || 'Lengkapi profil'}</Text><Text style={styles.profilePosition} numberOfLines={1}>{profile.position || 'Profil pegawai'}</Text></View>
            </Pressable></Link>

          </View>}
        />

        <View style={[styles.overviewGrid, wide && styles.overviewGridWide]}>
        <View style={[styles.dashboard, styles.dashboardPanel, smallPhone && styles.dashboardPanelSmallPhone]}>
          <View style={styles.dashboardHeading}>
            <View>
              <Text style={styles.dashboardKicker}>RINGKASAN DRAFT</Text>
              <Text style={styles.dashboardTitle}>Progres laporan</Text>
            </View>
            <Text style={styles.dashboardHint}>Saat beranda dibuka</Text>
          </View>
          <View style={[styles.dashboardGrid, styles.dashboardGridReworked, smallPhone && styles.dashboardGridSmallPhone]}>
            <DashboardMetric smallPhone={smallPhone} label="Total draft" value={drafts.length} note="Tersimpan" accent={colors.blue} />
            <DashboardMetric smallPhone={smallPhone} label="Siap cetak" value={ready} note="Isian lengkap" accent={colors.accent} />
            <DashboardMetric smallPhone={smallPhone} label="Belum selesai" value={incomplete} note="Perlu dilanjutkan" accent={colors.danger} />
            <DashboardMetric smallPhone={smallPhone} label="Penyelesaian" value={`${completionPercent}%`} note="Siap cetak" accent={colors.blueDeep} />
          </View>
          <View style={[styles.dashboardChart, styles.progressPanel]}>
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

        <View style={[styles.documentCarousel, styles.documentPanel, wide && styles.documentPanelWide, smallPhone && styles.documentPanelSmallPhone]}>
          <View style={[styles.carouselHeader, styles.documentPanelHeader, smallPhone && styles.carouselHeaderSmallPhone]}>
            <View style={[styles.carouselHeading, smallPhone && styles.carouselHeadingSmallPhone]}>
              <Text style={styles.carouselKicker}>JENIS DOKUMEN</Text>
              <Text style={[styles.carouselTitle, smallPhone && styles.carouselTitleSmallPhone]}>Apa yang ingin Anda susun?</Text>
              {!smallPhone ? <Text style={styles.documentPanelHint}>Geser kartu ke samping atau gunakan tombol untuk berpindah. Draft tersimpan dapat dilanjutkan di bawah.</Text> : null}
            </View>
            <View style={styles.carouselControls}>
              <CarouselControl compact={smallPhone} direction="previous" onPress={() => moveDocument(-1)} />
              <Text style={styles.carouselCount}>{String(activeDocumentIndex + 1).padStart(2, '0')} / {String(documentTypes.length).padStart(2, '0')}</Text>
              <CarouselControl compact={smallPhone} direction="next" onPress={() => moveDocument(1)} />
            </View>
          </View>

          <View style={styles.carouselViewport} onLayout={(event) => handleCarouselLayout(event.nativeEvent.layout.width)}>
            <ScrollView
              ref={carouselRef}
              horizontal
              nestedScrollEnabled
              snapToInterval={Platform.OS === 'web' || carouselSnapInterval <= 0 ? undefined : carouselSnapInterval}
              snapToAlignment={Platform.OS === 'web' ? undefined : 'start'}
              decelerationRate={Platform.OS === 'web' ? undefined : 'normal'}
              disableIntervalMomentum={false}
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={(event) => updateCarouselIndex(event.nativeEvent.contentOffset.x)}
              onMomentumScrollEnd={(event) => updateCarouselIndex(event.nativeEvent.contentOffset.x)}
              style={[styles.carouselScroller, Platform.OS === 'web' && carouselScrollerWebStyle]}
              contentContainerStyle={[styles.carouselScrollerContent, { paddingHorizontal: carouselSidePadding, gap: carouselGap }]}
            >
              {documentTypes.map((document, index) => {
                const accent = documentAccent(index);
                const accentSoft = documentAccentSoft(index);
                const documentConflicts = document.kind === 'perjadin' ? conflictCount : 0;
                const documentStatusMessage = statusMessage.toLocaleLowerCase('id-ID').includes('konflik perlu ditinjau')
                  ? `${documentConflicts} konflik perlu ditinjau`
                  : statusMessage;
                return <View key={document.code} style={[styles.carouselSlidePage, carouselViewportWidth > 0 ? { width: carouselSlideWidth } : styles.carouselSlidePageInitial, Platform.OS === 'web' && carouselSlideWebStyle]}>
                  <View style={[styles.documentSlide, styles.documentSlideReworked, smallPhone && styles.documentSlideSmallPhone, wide && styles.documentSlideWide, { borderLeftColor: accent }]}>
                  <View style={[styles.documentSlideMain, styles.documentSlideMainReworked, smallPhone && styles.documentSlideMainSmallPhone]}>
                      <View style={[styles.documentSlideMeta, smallPhone && styles.documentSlideMetaSmallPhone, { backgroundColor: accentSoft, borderColor: accent }]}>
                        <Text style={[styles.documentCode, smallPhone && styles.documentCodeSmallPhone, { color: accent }]}>{document.code} / 03</Text>
                        <View style={[styles.availabilityTag, smallPhone && styles.availabilityTagSmallPhone, document.available ? styles.availabilityTagReady : styles.availabilityTagPlanned]}>
                          <Text style={[styles.availabilityText, smallPhone && styles.availabilityTextSmallPhone, document.available ? styles.availabilityTextReady : styles.availabilityTextPlanned]}>
                            {document.available ? 'TERSEDIA' : 'BELUM TERSEDIA'}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.documentTitle, smallPhone && styles.documentTitleSmallPhone]}>{document.name}</Text>
                      <Text style={[styles.documentDescription, smallPhone && styles.documentDescriptionSmallPhone]}>{document.description}</Text>
                      {document.available ? (
                        <ActionButton label="Buat laporan perjalanan dinas" onPress={() => router.push('/report/new')} variant="secondary" style={[styles.primaryButton, smallPhone && styles.primaryButtonSmallPhone]} />
                      ) : (
                        <View style={[styles.plannedNote, smallPhone && styles.plannedNoteSmallPhone]}>
                          <Text style={[styles.plannedNoteLabel, smallPhone && styles.plannedNoteLabelSmallPhone]}>Rencana jenis dokumen</Text>
                          <Text style={[styles.plannedNoteText, smallPhone && styles.plannedNoteTextSmallPhone]}>Format dan alur pengisian akan mengikuti kebutuhan dokumen yang ditetapkan.</Text>
                        </View>
                      )}
                    </View>
                    <View style={[styles.documentSlideAside, styles.documentSlideAsideReworked, smallPhone && styles.documentSlideAsideSmallPhone, wide && styles.documentSlideWideAside, { backgroundColor: accentSoft }]}>
                      <Text style={[styles.asideLabel, smallPhone && styles.asideLabelSmallPhone]}>{document.available ? 'KETERSEDIAAN' : 'TAHAP SAAT INI'}</Text>
                      <Text style={[styles.asideValue, smallPhone && styles.asideValueSmallPhone]}>{document.available ? 'Siap digunakan' : 'Menunggu format'}</Text>
                      <View style={[styles.asideRule, smallPhone && styles.asideRuleSmallPhone]} />
                      <Text style={[styles.asideLabel, smallPhone && styles.asideLabelSmallPhone]}>{document.available ? 'HASIL DOKUMEN' : 'JENIS DOKUMEN'}</Text>
                      <Text style={[styles.asideValue, smallPhone && styles.asideValueSmallPhone]}>{document.available ? 'PDF, XLSX, dan Word' : document.shortName}</Text>
                      {document.available ? <Text style={[styles.asideHint, smallPhone && styles.asideHintSmallPhone]}>Draft dapat disimpan saat offline.</Text> : null}
                      <View style={[styles.syncStatus, smallPhone && styles.syncStatusSmallPhone]}><View style={styles.syncStatusDot} /><Text style={[styles.syncStatusText, smallPhone && styles.syncStatusTextSmallPhone]}>{syncing ? 'Sedang menyinkronkan…' : documentStatusMessage}</Text></View>
                    </View>
                  </View>
                </View>;
              })}
            </ScrollView>
          </View>

          <View style={[styles.carouselPagination, styles.carouselPaginationReworked, smallPhone && styles.carouselPaginationSmallPhone]}>
            {documentTypes.map((document, index) => {
              const selected = index === activeDocumentIndex;
              const accent = documentAccent(index);
              return <Pressable key={document.code} accessibilityRole="button" accessibilityLabel={`Tampilkan ${document.name}`} accessibilityState={{ selected }} onPress={() => transitionDocument(index)} style={[styles.paginationItem, styles.paginationItemReworked, smallPhone && styles.paginationItemSmallPhone, { borderLeftColor: accent, borderLeftWidth: 5 }, selected && { borderColor: accent, backgroundColor: documentAccentSoft(index) }]}>
                <Text style={[styles.paginationCode, selected && styles.paginationTextSelected, selected && { color: accent }]}>{document.code}</Text>
                <Text numberOfLines={1} style={[styles.paginationName, selected && styles.paginationTextSelected, selected && { color: accent }]}>{document.tabLabel}</Text>
              </Pressable>;
            })}
          </View>
        </View>

        </View>

        <View style={styles.workspaceSection}>
        <View style={[styles.sectionHeader, styles.workspaceHeading]}>
          <View><Text style={styles.sectionTitle}>Draft laporan perjalanan dinas</Text><Text style={styles.sectionSubtitle}>Lanjutkan penyusunan yang tersimpan.</Text></View>
          <View style={styles.countPill}><Text style={styles.countPillText}>{filteredDrafts.length} dari {drafts.length} draft</Text></View>
        </View>

        <View style={[styles.workspaceActions, styles.workspaceActionsReworked]}>
          <Link href="/calendar" asChild><Pressable style={styles.workspaceAction}><Text style={styles.workspaceActionText}>Kalender</Text></Pressable></Link>
          {session.user?.role === 'admin' ? <Link href="/admin" asChild><Pressable style={styles.workspaceAction}><Text style={styles.workspaceActionText}>Ruang admin</Text></Pressable></Link> : null}
          <Pressable style={styles.workspaceAction} onPress={() => router.push('/restore-requests')}><Text style={styles.workspaceActionText}>Draft tersembunyi</Text></Pressable>
        </View>

        {drafts.length > 0 && <View style={[styles.filterCard, styles.filterPanel]}>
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

        {drafts.length === 0 ? <View style={[styles.emptyCard, styles.emptyCardReworked]}>
          <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>SPD</Text></View>
          <Text style={styles.emptyTitle}>Belum ada draft laporan</Text>
          <Text style={styles.emptyText}>Mulai dari laporan perjalanan dinas pertama Anda. Draft dapat disimpan dan dilanjutkan nanti.</Text>
          <Pressable style={styles.secondaryButton} onPress={() => router.push('/report/new')}><Text style={styles.secondaryButtonText}>Buat laporan pertama</Text></Pressable>
        </View> : filteredDrafts.length === 0 ? <View style={[styles.emptyFilterCard, styles.emptyFilterCardReworked]}>
          <Text style={styles.emptyFilterTitle}>Tidak ada draft yang cocok</Text>
          <Text style={styles.emptyFilterText}>Ubah pilihan filter atau atur ulang untuk melihat seluruh draft.</Text>
          <Pressable accessibilityRole="button" onPress={resetDraftFilters} style={styles.clearFilterButton}><Text style={styles.clearFilterText}>Atur ulang filter</Text></Pressable>
        </View> : <View style={styles.draftList}>
          {filteredDrafts.map((draft) => {
            const complete = isComplete(draft);
            const days = tripDays(draft);
            return <View style={[styles.draftCard, styles.draftCardReworked]} key={draft.id}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Buka draft laporan ${draft.employeeName || 'tanpa nama'}`}
                style={({ pressed }) => [styles.draftMain, styles.draftMainReworked, smallPhone && styles.draftMainSmallPhone, pressed && styles.draftMainPressed]}
                onPress={() => router.push(`/report/${draft.id}`)}
              >
                {smallPhone ? (
                  <>
                    <View style={styles.draftIdentitySmallPhone}>
                      <View style={[styles.draftIcon, styles.draftIconSmallPhone, complete && styles.draftIconComplete]}><Text style={[styles.draftIconText, complete && styles.draftIconTextComplete]}>SPD</Text></View>
                      <View style={[styles.draftDetails, styles.draftDetailsReworked]}>
                        <Text numberOfLines={2} style={[styles.draftName, styles.draftNameSmallPhone]}>{draft.employeeName || 'Laporan tanpa nama'}</Text>
                        <Text numberOfLines={2} style={[styles.draftMeta, styles.draftMetaSmallPhone]}>{draft.purpose || 'Tujuan belum diisi'}{draft.tripStart ? ` · ${formatDate(draft.tripStart)}` : ''}{days ? ` · ${days} hari` : ''}</Text>
                        <Text numberOfLines={2} style={[styles.draftDestination, styles.draftDestinationSmallPhone]}>{destinationTypeLabel(draft.villageType) || 'Desa/kelurahan'} {draft.village?.trim() || 'belum diisi'} · Kecamatan {draft.district?.trim() || 'belum diisi'}</Text>
                      </View>
                    </View>
                    <View style={styles.draftStatusSmallPhone}>
                      <View style={[styles.statusTag, styles.statusTagSmallPhone, complete ? styles.completeTag : styles.incompleteTag]}><Text style={[styles.statusTagText, complete ? styles.completeTagText : styles.incompleteTagText]}>{complete ? 'Siap ekspor' : 'Belum selesai'}</Text></View>
                      <Text style={styles.draftArrow}>Buka laporan ›</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={[styles.draftIcon, complete && styles.draftIconComplete]}><Text style={[styles.draftIconText, complete && styles.draftIconTextComplete]}>SPD</Text></View>
                    <View style={[styles.draftDetails, styles.draftDetailsReworked]}>
                      <Text style={styles.draftName}>{draft.employeeName || 'Laporan tanpa nama'}</Text>
                      <Text style={styles.draftMeta}>{draft.purpose || 'Tujuan belum diisi'}{draft.tripStart ? ` · ${formatDate(draft.tripStart)}` : ''}{days ? ` · ${days} hari` : ''}</Text>
                      <Text style={styles.draftDestination}>{destinationTypeLabel(draft.villageType) || 'Desa/kelurahan'} {draft.village?.trim() || 'belum diisi'} · Kecamatan {draft.district?.trim() || 'belum diisi'}</Text>
                    </View>
                    <View style={[styles.statusTag, complete ? styles.completeTag : styles.incompleteTag]}><Text style={[styles.statusTagText, complete ? styles.completeTagText : styles.incompleteTagText]}>{complete ? 'Siap ekspor' : 'Belum selesai'}</Text></View>
                    <Text style={styles.draftArrow}>Buka</Text>
                  </>
                )}
              </Pressable>
              <View style={[styles.draftFoot, styles.draftFootActions, smallPhone && styles.draftFootSmallPhone]}>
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

        </View>

        <View style={styles.footerNote}><Text style={styles.footerNoteText}>Tekan Sinkronkan untuk memperbarui draft dan kalender di akun Anda.</Text></View>
      </ScrollView>
    </View>
  );
}

function CarouselControl({ direction, onPress, compact = false }: { direction: 'previous' | 'next'; onPress: () => void; compact?: boolean }) {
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
    style={({ pressed }) => [styles.carouselControl, styles.carouselControlNative, compact && styles.carouselControlCompact, isNext ? styles.carouselControlNext : styles.carouselControlPrevious, hovered && styles.carouselControlHovered, pressed && styles.carouselControlPressed]}
  >
    {!isNext ? <View style={[styles.carouselArrow, compact && styles.carouselArrowCompact]}><Text style={styles.carouselArrowText}>‹</Text></View> : null}
    {!compact ? <Text style={[styles.carouselControlText, isNext && styles.carouselControlTextNext]}>{label}</Text> : null}
    {isNext ? <View style={[styles.carouselArrow, styles.carouselArrowNext, compact && styles.carouselArrowCompact]}><Text style={styles.carouselArrowText}>›</Text></View> : null}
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

function DashboardMetric({ label, value, note, accent, smallPhone }: { label: string; value: string | number; note: string; accent: string; smallPhone: boolean }) {
  return (
    <View style={[styles.dashboardMetric, styles.metricCard, smallPhone && styles.metricCardSmallPhone]}>
      <View style={[styles.dashboardMetricHead, styles.metricHead]}>
        <View style={[styles.metricAccent, { backgroundColor: accent }]} />
        <Text style={[styles.dashboardMetricLabel, styles.metricLabel]}>{label}</Text>
      </View>
      <Text style={[styles.dashboardMetricValue, styles.metricValue]}>{value}</Text>
      <Text style={[styles.dashboardMetricNote, styles.metricNote]}>{note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'column', backgroundColor: colors.page, ...(Platform.OS === 'web' ? pageBackground : {}) },
  content: { paddingHorizontal: 16, paddingTop: 22, paddingBottom: 44, width: '100%', maxWidth: 1320, alignSelf: 'center' }, wideContent: { paddingHorizontal: 28, paddingTop: 32 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 16, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 22, gap: 12, ...shadows.raised },
  brandInline: { marginBottom: 17 },
  pageKicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 1.25, fontWeight: '700' }, pageTitle: { color: colors.surface, fontSize: 27, lineHeight: 34, fontWeight: '700', marginTop: 5 }, pageSubtitle: { color: '#E7EEFF', fontSize: 14, marginTop: 5 },
  profileButton: { minHeight: 44, flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 9, padding: 8, maxWidth: 250 }, avatar: { width: 34, height: 34, borderRadius: 9, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.blueDeep, fontWeight: '600', fontSize: 14 }, profileButtonText: { flexShrink: 1, minWidth: 0 }, profileName: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' }, profilePosition: { color: colors.mutedSoft, fontSize: 12, marginTop: 2 },
  topbarMobile: { alignItems: 'stretch', flexDirection: 'column' },
  accountActions: { flexDirection: 'row', maxWidth: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  headerSyncButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minWidth: 48, minHeight: 48, paddingHorizontal: 10, borderWidth: 1.5, borderRadius: 14,
    borderColor: 'rgba(37,99,235,0.24)', backgroundColor: 'rgba(255,255,255,0.84)',
    ...shadows.button,
  },
  headerSyncButtonWeb: { boxShadow: '0 6px 16px rgba(37,99,235,0.11), inset 0 1px 0 rgba(255,255,255,0.96)', transitionDuration: '160ms', transitionProperty: 'background-color, border-color, box-shadow' },
  headerSyncIconWell: { width: 29, height: 29, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.blueDeep },
  headerSyncIcon: { color: colors.surface, fontSize: 22, lineHeight: 26, fontWeight: '700' },
  headerSyncLabel: { color: colors.blueDeep, fontSize: 12, fontWeight: '700' },
  headerSyncPressed: { borderColor: colors.blue, backgroundColor: 'rgba(237,244,255,0.96)' },
  headerSyncBusy: { opacity: 0.82 },
  dashboard: { marginBottom: 23 }, dashboardHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10, marginBottom: 12 }, dashboardKicker: { color: colors.blue, fontSize: 10, fontWeight: '600', letterSpacing: 1 }, dashboardTitle: { color: colors.ink, fontSize: 20, lineHeight: 26, fontWeight: '500', marginTop: 3 }, dashboardHint: { color: colors.mutedSoft, fontSize: 11 },
  dashboardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, dashboardMetric: { flexGrow: 1, flexBasis: '22%', minWidth: 142, minHeight: 126, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 14, ...shadows.card, ...(Platform.OS === 'web' ? { backgroundColor: 'rgba(255,255,255,0.66)', borderColor: 'rgba(255,255,255,0.96)', backdropFilter: 'blur(14px)', boxShadow: '0 12px 28px rgba(30,58,100,0.085), inset 0 1px 0 rgba(255,255,255,0.96)', backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.88) 0%, rgba(239,246,255,0.68) 62%, rgba(233,248,240,0.72) 100%)' } : {}) }, dashboardMetricCompact: { flexBasis: '47%', minWidth: 0 }, dashboardMetricHead: { minHeight: 91, justifyContent: 'space-between', paddingHorizontal: 15, paddingTop: 13, paddingBottom: 12, borderTopLeftRadius: 12, borderTopRightRadius: 12 }, dashboardMetricLabel: { color: colors.surface, fontSize: 11, fontWeight: '700', letterSpacing: 0.35 }, dashboardMetricValue: { color: colors.surface, fontSize: 28, lineHeight: 34, fontWeight: '700' }, dashboardMetricNote: { color: colors.muted, fontSize: 10, lineHeight: 14, marginTop: 0, paddingHorizontal: 15, paddingVertical: 11 },
  dashboardChart: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.blueLine, borderLeftWidth: 5, borderLeftColor: colors.blue, borderRadius: 14, padding: 16, marginTop: 12, ...shadows.card, ...(Platform.OS === 'web' ? { backgroundColor: 'rgba(255,255,255,0.68)', borderColor: 'rgba(255,255,255,0.96)', backdropFilter: 'blur(14px)', boxShadow: '0 12px 28px rgba(30,58,100,0.08), inset 0 1px 0 rgba(255,255,255,0.96)', backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.86) 0%, rgba(239,246,255,0.68) 65%, rgba(233,248,240,0.70) 100%)' } : {}) }, dashboardChartHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }, dashboardChartCopy: { flex: 1 }, dashboardChartTitle: { color: colors.inkSoft, fontSize: 13, fontWeight: '600' }, dashboardChartSubtitle: { color: colors.muted, fontSize: 11, marginTop: 3 }, dashboardChartPercent: { color: colors.blueDeep, fontSize: 22, fontWeight: '700' }, dashboardBar: { height: 12, flexDirection: 'row', overflow: 'hidden', backgroundColor: colors.surfaceMuted, borderRadius: 8, marginTop: 14 }, dashboardBarReady: { height: '100%', backgroundColor: colors.successBright }, dashboardBarIncomplete: { height: '100%', backgroundColor: colors.danger },
  dashboardLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 11 }, dashboardLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 }, dashboardLegendReadyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.successBright }, dashboardLegendIncompleteDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger }, dashboardLegendText: { color: colors.muted, fontSize: 11 }, dashboardLegendValue: { color: colors.inkSoft, fontWeight: '600' },
  documentCarousel: { marginBottom: 8 }, carouselHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginBottom: 12 }, carouselHeading: { flex: 1, minWidth: 220 }, carouselKicker: { color: colors.blue, fontSize: 11, fontWeight: '600', letterSpacing: 1 }, carouselTitle: { color: colors.ink, fontSize: 19, lineHeight: 25, fontWeight: '500', marginTop: 4 },
  carouselControls: { flexDirection: 'row', alignItems: 'center', gap: 8 }, carouselCount: { color: colors.blueDeep, fontSize: 11, fontWeight: '700', minWidth: 43, textAlign: 'center' },
  carouselControl: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10, borderWidth: 1.5, borderRadius: 999, ...shadows.button }, carouselControlPrevious: { backgroundColor: colors.surface, borderColor: colors.blueLine }, carouselControlNext: { backgroundColor: colors.blueDeep, borderColor: colors.blue }, carouselControlHovered: { borderColor: colors.blue, transform: [{ translateY: -1 }], ...shadows.raised }, carouselControlPressed: { opacity: 0.88, transform: [{ scale: 0.97 }] }, carouselArrow: { width: 25, height: 25, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blueSoft }, carouselArrowNext: { backgroundColor: colors.accentBright }, carouselArrowText: { color: colors.blueDeep, fontSize: 21, lineHeight: 23, fontWeight: '600', marginTop: -2 }, carouselControlText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' }, carouselControlTextNext: { color: colors.surface },
  documentSlide: { minHeight: 260, flexDirection: 'column', borderWidth: 2, borderLeftWidth: 6, borderLeftColor: colors.blue, borderRadius: 16, overflow: 'hidden', ...shadows.raised, ...glassSurface }, documentSlideWide: { flexDirection: 'row' }, documentSlideMain: { flex: 1, padding: 24, justifyContent: 'center' }, documentSlideMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1, borderRadius: 10, marginBottom: 4 }, documentCode: { color: colors.blueDeep, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 }, availabilityTag: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7 }, availabilityTagReady: { backgroundColor: colors.successSoft }, availabilityTagPlanned: { backgroundColor: colors.blueSoft }, availabilityText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 }, availabilityTextReady: { color: colors.success }, availabilityTextPlanned: { color: colors.blueDeep },
  documentTitle: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '500', marginTop: 14, maxWidth: 630 }, documentDescription: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 9, maxWidth: 610 }, primaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, paddingHorizontal: 16, borderRadius: 10, alignSelf: 'flex-start', marginTop: 18, ...shadows.button }, primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '500' },
  plannedNote: { borderLeftWidth: 2, borderLeftColor: colors.blue, paddingLeft: 11, marginTop: 18 }, plannedNoteLabel: { color: colors.blueDeep, fontSize: 12, fontWeight: '500' }, plannedNoteText: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 }, documentSlideAside: { minHeight: 100, padding: 18, backgroundColor: colors.blueSoft, borderTopWidth: 1, borderTopColor: colors.blueLine }, documentSlideWideAside: { width: 238, justifyContent: 'center', borderTopWidth: 0, borderLeftWidth: 1, borderLeftColor: colors.blueLine }, asideLabel: { color: colors.blueDeep, fontSize: 10, fontWeight: '600', letterSpacing: 0.7 }, asideValue: { color: colors.inkSoft, fontSize: 14, fontWeight: '500', marginTop: 4 }, asideRule: { height: 1, backgroundColor: colors.blueLine, marginVertical: 13 }, asideHint: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 8 }, syncStatus: { flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: 1, borderTopColor: colors.blueLine, paddingTop: 10, marginTop: 12 }, syncStatusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent }, syncStatusText: { color: colors.muted, fontSize: 10, flexShrink: 1 },
  carouselPagination: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12 }, paginationItem: { minHeight: 60, minWidth: 90, flex: 1, flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 4, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9, ...shadows.button }, paginationItemSelected: { borderColor: colors.blue, backgroundColor: colors.blueSoft }, paginationCode: { color: colors.mutedSoft, fontSize: 10, fontWeight: '600' }, paginationName: { color: colors.muted, fontSize: 12, fontWeight: '600' }, paginationTextSelected: { color: colors.blueDeep, fontWeight: '600' },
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
  emptyCard: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 14, alignItems: 'center', paddingHorizontal: 20, paddingVertical: 25, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) }, emptyIcon: { width: 46, height: 46, borderRadius: 9, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }, emptyIconText: { color: colors.accent, fontSize: 13, fontWeight: '600' }, emptyTitle: { color: colors.inkSoft, fontSize: 14, fontWeight: '500', marginTop: 12 }, emptyText: { color: colors.mutedSoft, fontSize: 12, lineHeight: 17, textAlign: 'center', maxWidth: 350, marginTop: 5 }, secondaryButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.accent, borderRadius: 9, paddingHorizontal: 14, marginTop: 15 }, secondaryButtonText: { color: colors.accent, fontWeight: '500', fontSize: 12 },
  draftList: { gap: 10 }, draftCard: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 2, borderRadius: 13, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 10, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) }, draftMain: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 11, marginHorizontal: -5, paddingHorizontal: 9, paddingVertical: 9, backgroundColor: colors.blueSoft, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 10 }, draftIcon: { width: 37, height: 37, borderRadius: 9, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }, draftIconText: { color: colors.blueDeep, fontSize: 10, fontWeight: '700' }, draftIconComplete: { backgroundColor: colors.successSoft }, draftIconTextComplete: { color: colors.success }, draftDetails: { flex: 1 }, draftName: { color: colors.inkSoft, fontWeight: '600', fontSize: 13 }, draftMeta: { color: colors.mutedSoft, fontSize: 12, marginTop: 4 }, draftDestination: { color: colors.blueDeep, fontSize: 11, marginTop: 4 }, statusTag: { borderRadius: 4, paddingVertical: 5, paddingHorizontal: 8 }, incompleteTag: { backgroundColor: colors.warningSoft }, completeTag: { backgroundColor: colors.successSoft }, statusTagText: { fontSize: 11, fontWeight: '500' }, incompleteTagText: { color: colors.warning }, completeTagText: { color: colors.success }, draftArrow: { color: colors.accent, fontSize: 12, fontWeight: '500', marginLeft: 2 }, draftFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', borderTopWidth: 1, borderTopColor: colors.line, marginTop: 9, paddingTop: 8, paddingLeft: 48 }, updatedText: { color: colors.mutedSoft, fontSize: 11 },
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
  workspaceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 11 }, workspaceAction: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 11 }, workspaceActionText: { color: colors.muted, fontSize: 12, fontWeight: '500' },

  contentReworked: { paddingHorizontal: 18, paddingTop: 22, paddingBottom: 48 },
  contentSmallPhone: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 },
  wideContentReworked: { paddingHorizontal: 30, paddingTop: 28 },
  overviewGrid: { flexDirection: 'column', gap: 16, marginBottom: 24 },
  overviewGridWide: { flexDirection: 'column', alignItems: 'stretch' },
  documentPanel: { flexGrow: 0, flexShrink: 1, minWidth: 0, marginBottom: 0, padding: 19, borderWidth: 1, borderRadius: 18, ...shadows.card, ...liquidGlassSurface },
  documentPanelSmallPhone: { padding: 12, borderRadius: 15 },
  documentPanelWide: { width: '100%' },
  documentPanelHeader: { alignItems: 'flex-start', marginBottom: 14 },
  carouselHeadingSmallPhone: { minWidth: 0, flexBasis: '100%' },
  carouselHeaderSmallPhone: { gap: 8, marginBottom: 10 },
  carouselTitleSmallPhone: { fontSize: 17, lineHeight: 22 },
  documentPanelHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5, maxWidth: 520 },
  carouselViewport: { width: '100%', overflow: 'hidden' },
  carouselScroller: { width: '100%', flexGrow: 0 },
  carouselScrollerContent: { alignItems: 'stretch' },
  carouselSlidePage: { flexShrink: 0 },
  carouselSlidePageInitial: { width: '100%' },
  documentSlideReworked: { minHeight: 220, backgroundColor: '#E1EAF4', borderWidth: 1, borderColor: '#C4D2E3', borderLeftWidth: 4, borderRadius: 15, shadowColor: colors.blueDeep, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.09, shadowRadius: 14, elevation: 2, ...(Platform.OS !== 'web' ? liquidGlassSurface : {}), ...(Platform.OS === 'web' ? { backgroundColor: 'rgba(225,234,247,0.96)', borderColor: 'rgba(185,201,224,0.92)', boxShadow: '0 14px 30px rgba(23,59,112,0.14), inset 0 1px 0 rgba(255,255,255,0.85)', backgroundImage: 'linear-gradient(125deg, rgba(231,238,249,0.96) 0%, rgba(220,231,245,0.94) 62%, rgba(217,235,226,0.94) 100%)', backdropFilter: 'blur(15px)' } : {}) },
  documentSlideMainReworked: { padding: 18, justifyContent: 'center' },
  documentSlideMainSmallPhone: { padding: 11 },
  documentTitleSmallPhone: { fontSize: 21, lineHeight: 26, marginTop: 10 },
  documentDescriptionSmallPhone: { fontSize: 12, lineHeight: 17, marginTop: 6 },
  documentSlideSmallPhone: { minHeight: 0, borderLeftWidth: 3, borderRadius: 12 },
  documentSlideMetaSmallPhone: { paddingHorizontal: 8, paddingVertical: 7, borderRadius: 8 },
  documentCodeSmallPhone: { fontSize: 10, paddingHorizontal: 7, paddingVertical: 4 },
  availabilityTagSmallPhone: { paddingHorizontal: 7, paddingVertical: 5 },
  availabilityTextSmallPhone: { fontSize: 9, letterSpacing: 0.15 },
  primaryButtonSmallPhone: { minHeight: 44, marginTop: 12, paddingHorizontal: 11 },
  plannedNoteSmallPhone: { marginTop: 12, paddingLeft: 8 },
  plannedNoteLabelSmallPhone: { fontSize: 11 },
  plannedNoteTextSmallPhone: { fontSize: 10, lineHeight: 14 },
  documentSlideAsideSmallPhone: { padding: 11 },
  asideLabelSmallPhone: { fontSize: 9, letterSpacing: 0.45 },
  asideValueSmallPhone: { fontSize: 12, lineHeight: 16 },
  asideRuleSmallPhone: { marginVertical: 8 },
  asideHintSmallPhone: { fontSize: 10, lineHeight: 14, marginTop: 6 },
  syncStatusSmallPhone: { gap: 5, paddingTop: 7, marginTop: 8 },
  syncStatusTextSmallPhone: { fontSize: 9 },
  documentSlideAsideReworked: { minHeight: 0, padding: 15, borderTopWidth: 0, borderLeftWidth: 0, borderTopColor: colors.line },
  carouselPaginationReworked: { marginTop: 10, gap: 8 },
  paginationItemReworked: { minHeight: 54, minWidth: 78, borderWidth: 1.5, borderRadius: 10, shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0, ...(Platform.OS === 'web' ? { boxShadow: 'none' } : {}) },
  carouselPaginationSmallPhone: { gap: 6, marginTop: 8 },
  paginationItemSmallPhone: { minHeight: 48, minWidth: 0, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 9 },
  carouselControlCompact: { width: 44, minWidth: 44, minHeight: 44, paddingHorizontal: 0, borderRadius: 13 },
  carouselArrowCompact: { width: 28, height: 28, borderRadius: 9 },
  dashboardPanel: { flexGrow: 0, flexShrink: 1, minWidth: 0, width: '100%', marginBottom: 0, padding: 20, borderWidth: 1, borderTopWidth: 4, borderTopColor: colors.blue, borderRadius: 18, ...shadows.card, ...liquidGlassSurface },
  dashboardPanelSmallPhone: { padding: 13, borderRadius: 15 },
  dashboardHeadingReworked: { alignItems: 'center', marginBottom: 14 },
  dashboardGridReworked: { gap: 10, justifyContent: 'space-between' },
  dashboardGridSmallPhone: { gap: 8 },
  metricCard: { flexGrow: 1, flexBasis: '22%', minWidth: 142, minHeight: 116, padding: 13, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.line, borderRadius: 13, shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0, ...(Platform.OS !== 'web' ? glassSurface : {}), ...(Platform.OS === 'web' ? { boxShadow: '0 3px 12px rgba(27, 57, 93, 0.035)' } : {}) },
  metricCardSmallPhone: { flexBasis: '47%', minWidth: 0, minHeight: 100, padding: 10 },
  metricHead: { minHeight: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 7, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  metricAccent: { width: 8, height: 8, borderRadius: 4 },
  metricLabel: { color: colors.inkSoft, fontSize: 12, fontWeight: '600', letterSpacing: 0 },
  metricValue: { color: colors.ink, fontSize: 24, lineHeight: 30, fontWeight: '700', marginTop: 7 },
  metricNote: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 0, paddingHorizontal: 0, paddingVertical: 0 },
  progressPanel: { backgroundColor: '#F5F8FF', borderWidth: 1, borderColor: colors.blueLine, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 13, padding: 14, marginTop: 13, shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0, ...(Platform.OS !== 'web' ? glassSurface : {}), ...(Platform.OS === 'web' ? { boxShadow: 'none' } : {}) },
  workspaceSection: { marginTop: 4 },
  workspaceHeading: { marginTop: 0, marginBottom: 12, paddingHorizontal: 15, paddingVertical: 13, backgroundColor: colors.surfaceTint, borderWidth: 1, borderColor: colors.blueLine, borderLeftWidth: 4, borderLeftColor: colors.blue, borderRadius: 12 },
  workspaceActionsReworked: { padding: 10, marginBottom: 12, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.line, borderRadius: 12 },
  filterPanel: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderLeftWidth: 3, borderLeftColor: colors.blue, borderRadius: 12, padding: 13, shadowOpacity: 0.03, shadowRadius: 5, elevation: 1, ...(Platform.OS === 'web' ? { boxShadow: '0 2px 6px rgba(23, 59, 112, 0.04)' } : {}) },
  draftCardReworked: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 13, paddingTop: 12, paddingBottom: 10, shadowOpacity: 0.035, shadowRadius: 6, elevation: 1, ...(Platform.OS === 'web' ? { backgroundColor: 'rgba(255,255,255,0.80)', borderColor: 'rgba(255,255,255,0.94)', backdropFilter: 'blur(9px)', boxShadow: '0 8px 20px rgba(30,58,100,0.065), inset 0 1px 0 rgba(255,255,255,0.92)' } : {}) },
  draftMainReworked: { backgroundColor: colors.surfaceTint, borderWidth: 0, borderLeftWidth: 3, borderLeftColor: colors.blue, borderRadius: 11, marginHorizontal: 0, paddingHorizontal: 12, paddingVertical: 11 },
  draftMainSmallPhone: { flexDirection: 'column', alignItems: 'stretch', gap: 0, paddingHorizontal: 10, paddingVertical: 10 },
  draftIdentitySmallPhone: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  draftIconSmallPhone: { width: 32, height: 32, borderRadius: 8 },
  draftNameSmallPhone: { fontSize: 12, lineHeight: 17 },
  draftMetaSmallPhone: { fontSize: 11, lineHeight: 15, marginTop: 3 },
  draftDestinationSmallPhone: { fontSize: 11, lineHeight: 15, marginTop: 3 },
  draftStatusSmallPhone: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 9, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.blueLine },
  statusTagSmallPhone: { paddingVertical: 4, paddingHorizontal: 7 },
  draftFootSmallPhone: { paddingLeft: 0, alignItems: 'flex-start' },
  draftDetailsReworked: { minWidth: 0 },
  draftMainPressed: { backgroundColor: colors.blueSoft, opacity: 0.9 },
  emptyCardReworked: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, shadowOpacity: 0.035, shadowRadius: 6, elevation: 1, ...(Platform.OS === 'web' ? { boxShadow: '0 3px 9px rgba(23, 59, 112, 0.045)' } : {}) },
  emptyFilterCardReworked: { backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.line, borderRadius: 12, shadowOpacity: 0, elevation: 0, ...(Platform.OS === 'web' ? { boxShadow: 'none' } : {}) },
  carouselControlNative: { borderRadius: 11, shadowOpacity: 0, shadowRadius: 0, elevation: 0, ...(Platform.OS === 'web' ? { boxShadow: 'none' } : {}) },

});

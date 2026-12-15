import { InteractivePressable as Pressable } from '../../components/interactive-pressable';
import { colors, glassSurface, pageBackground, shadows } from '../../lib/theme';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Image, Platform, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from '../../components/app-text';
import { PageHeader } from '../../components/ui';
import { DatePickerField } from '../../components/date-picker-field';
import { TimePickerField } from '../../components/time-picker-field';
import { useToast } from '../../components/toast';
import { DestinationTypePicker } from '../../components/destination-type-picker';
import { useSQLiteContext } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { exportPdf, exportXlsx } from '../../lib/export';
import { documentationPhotoBudget, getDocumentationPhotos, maxDocumentationPhotos } from '../../lib/documentation';
import { destinationTypeLabel, destinationVillagePlaceholder, formatDate, getActivityDescriptionOptions, getPdfOrientation, groupActivitiesByDate, isComplete, missingRequired, newActivity, nextActivityTemplate, normalizeActivityTemplates, parseDate, reportActivityDescription, synchronizeActivityDatesWithTrip, tripDays, type Activity, type ActivityDescriptionOption, type DocumentationPhoto, type ReportDraft } from '../../lib/report';
import { prepareReportPhoto, reportPhotoUri } from '../../lib/report-photo';
import { hasSelfPerjadinOnDate, type CalendarEntry } from '../../lib/calendar';
import { getCalendarEntries, getDraft, getDrafts, getLocalConflicts, getProfile, getSyncMeta, saveDraft, saveLocalConflict } from '../../lib/local/sqlite';
import { useSession } from '../../lib/session';
import { getDraftConflict, resolveDraftConflict } from '../../lib/sync';
import { useWorkspaceSync } from '../../lib/workspace-sync';

type FieldProps = { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; required?: boolean; hint?: string; multiline?: boolean; dateFormat?: 'report'; timePicker?: boolean; disabled?: boolean; fullWidth?: boolean; isDateMarked?: (dateKey: string) => boolean };

export default function ReportEditorScreen() {
  const { id, conflictId } = useLocalSearchParams<{ id: string; conflictId?: string }>();
  return <ReportEditor key={JSON.stringify([id, conflictId])} id={id} conflictId={conflictId} />;
}

function ReportEditor({ id, conflictId }: { id: string; conflictId?: string }) {
  const database = useSQLiteContext();
  const router = useRouter();
  const session = useSession();
  const { startupSettled } = useWorkspaceSync();
  const ownerId = session.user?.id;
  const ownerFilter = session.user?.role === 'admin' ? undefined : ownerId;
  const showToast = useToast();
  const { width } = useWindowDimensions();
  const [draft, setDraft] = useState<ReportDraft | null>(null);
  const [calendarDrafts, setCalendarDrafts] = useState<ReportDraft[]>([]);
  const [calendarEntries, setCalendarEntries] = useState<CalendarEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | 'docx' | null>(null);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [photoMessage, setPhotoMessage] = useState('');
  const [message, setMessage] = useState('');
  const [hasConflict, setHasConflict] = useState(false);
  const [conflictExportEnabled, setConflictExportEnabled] = useState(false);
  const wide = width >= 930;
  const compact = width < 480;
  const smallPhone = width < 400;

  useEffect(() => {
    if (!startupSettled || !ownerId) return;
    let active = true;
    void (async () => {
      const [stored, localConflicts, meta, ownDrafts, ownEntries] = await Promise.all([
        getDraft(database, String(id), ownerFilter),
        getLocalConflicts(database, ownerFilter),
        getSyncMeta(database, String(id)),
        getDrafts(database, ownerId),
        getCalendarEntries(database, ownerId),
      ]);
      const conflict = conflictId ? localConflicts.find((item) => item.conflictId === String(conflictId)) ?? null : null;
      if (active) {
        const loadedDraft = conflict?.localData ?? stored;
        const normalizedDraft = loadedDraft ? normalizeActivityTemplates(loadedDraft) : null;
        setDraft(normalizedDraft && tripDays(normalizedDraft) === 1
          ? synchronizeActivityDatesWithTrip(normalizedDraft)
          : normalizedDraft);
        setCalendarDrafts(ownDrafts);
        setCalendarEntries(ownEntries);
        setHasConflict(localConflicts.some((item) => item.draftId === String(id)) || meta?.syncState === 'conflict');
        setConflictExportEnabled(localConflicts.some((item) => item.draftId === String(id) && item.exportEnabled));
        setLoading(false);
      }
    })().catch(() => {
      if (active) {
        setDraft(null);
        setLoading(false);
        setMessage('Gagal membaca draft dari perangkat.');
      }
    });
    return () => { active = false; };
  }, [database, id, conflictId, ownerFilter, ownerId, startupSettled]);

  const completed = useMemo(() => draft ? isComplete(draft) : false, [draft]);
  const missing = useMemo(() => draft ? missingRequired(draft) : [], [draft]);
  const photos = useMemo(() => draft ? getDocumentationPhotos(draft) : [], [draft]);
  const activityGroups = draft ? groupActivitiesByDate(draft.activities) : [];
  const signatureSectionNumber = String(3 + activityGroups.length).padStart(2, '0');
  const documentationSectionNumber = String(4 + activityGroups.length).padStart(2, '0');
  const isCalendarDateMarked = useCallback((dateKey: string) => hasSelfPerjadinOnDate(calendarDrafts, calendarEntries, dateKey), [calendarDrafts, calendarEntries]);
  const update = useCallback(<K extends keyof ReportDraft>(key: K, value: ReportDraft[K]) => {
    setDraft((current) => current ? ({ ...current, [key]: value }) : current);
    setSavedAt(null);
    setMessage('');
  }, []);

  const chooseIdentityMode = async (mode: 'self' | 'other') => {
    if (mode === 'other') {
      update('identityMode', mode);
      return;
    }
    const profile = await getProfile(database);
    setDraft((current) => current ? {
      ...current,
      identityMode: 'self',
      employeeName: profile.name,
      nip: profile.nip,
      position: profile.position,
    } : current);
    setSavedAt(null);
    setMessage('');
  };

  const updateTripDate = (key: 'tripStart' | 'tripEnd', value: string) => {
    setDraft((current) => {
      if (!current) return current;
      const next: ReportDraft = {
        ...current,
        [key]: value,
      };
      if (key === 'tripStart') {
        const date = parseDate(value);
        next.titleYear = date && !current.titleYearEdited ? String(date.getFullYear()) : current.titleYear;
      }
      return synchronizeActivityDatesWithTrip(next);
    });
    setSavedAt(null);
    setMessage('');
  };

  const updateDateStart = (value: string) => updateTripDate('tripStart', value);

  const updateActivity = <K extends keyof Activity>(activityId: string, key: K, value: Activity[K]) => {
    setDraft((current) => current ? ({ ...current, activities: current.activities.map((activity, index) => {
      if (activity.id !== activityId || (index === 0 && key === 'description' && !activity.descriptionEditable)) return activity;
      const updated = { ...activity, [key]: value } as Activity;
      return key === 'date' ? { ...updated, dateAuto: false } : updated;
    }) }) : current);
    setSavedAt(null);
  };

  const toggleActivityDescriptionEditing = (activity: Activity) => {
    setDraft((current) => current ? ({
      ...current,
      activities: current.activities.map((item) => {
        if (item.id !== activity.id) return item;
        const template = item.descriptionTemplate ?? (current.activities[0]?.id === item.id ? 'destination' : 'custom');
        if (item.descriptionManual && !item.descriptionEditable && template !== 'custom') {
          const options = getActivityDescriptionOptions(item, current.purpose);
          const selectedOption = options.find((option) => option.value === item.descriptionOption)
            ?? options.find((option) => option.value === 'default');
          return {
            ...item,
            descriptionEditable: false,
            descriptionManual: false,
            description: template === 'destination' ? '' : template === 'ishoma' ? 'Ishoma' : selectedOption?.label ?? item.description,
          };
        }
        if (!item.descriptionEditable) {
          return {
            ...item,
            descriptionEditable: true,
            descriptionManual: true,
            description: reportActivityDescription(current, item),
          };
        }
        return { ...item, descriptionEditable: false, descriptionManual: true };
      }),
    }) : current);
    setSavedAt(null);
    setMessage('');
  };

  const selectActivityDescriptionOption = (activityId: string, value: ActivityDescriptionOption) => {
    setDraft((current) => {
      if (!current) return current;
      const index = current.activities.findIndex((activity) => activity.id === activityId);
      if (index < 0) return current;
      const activity = current.activities[index];
      const option = getActivityDescriptionOptions(activity, current.purpose).find((item) => item.value === value);
      if (!option) return current;
      return {
        ...current,
        activityTemplateVersion: 1,
        activities: current.activities.map((item) => item.id === activityId ? {
          ...item,
          description: option.label,
          descriptionOption: value,
          descriptionEditable: false,
          descriptionManual: false,
        } : item),
      };
    });
    setSavedAt(null);
    setMessage('');
  };

  const duplicateActivity = (activityId: string) => {
    setDraft((current) => {
      if (!current) return current;
      const index = current.activities.findIndex((item) => item.id === activityId);
      if (index < 0) return current;
      const source = current.activities[index];
      const manualOverride = Boolean(source.descriptionEditable || source.descriptionManual) && source.descriptionTemplate !== 'custom';
      const duplicated: Activity = {
        ...source,
        id: newActivity(source.date).id,
        description: manualOverride ? reportActivityDescription(current, source) : source.description,
        descriptionTemplate: manualOverride ? 'custom' : source.descriptionTemplate,
        descriptionEditable: false,
      };
      return { ...current, activities: [...current.activities.slice(0, index + 1), duplicated, ...current.activities.slice(index + 1)] };
    });
    setSavedAt(null);
    setMessage('');
  };

  const moveActivity = (activityId: string, direction: -1 | 1, groupActivityIds: string[]) => {
    setDraft((current) => {
      if (!current) return current;
      const index = current.activities.findIndex((item) => item.id === activityId);
      const groupIdSet = new Set(groupActivityIds);
      const groupIndices = current.activities.flatMap((item, itemIndex) => groupIdSet.has(item.id) ? [itemIndex] : []);
      const groupPosition = groupIndices.indexOf(index);
      const targetIndex = groupIndices[groupPosition + direction];
      if (index < 0 || groupPosition < 0 || targetIndex === undefined) return current;
      const activities = [...current.activities];
      [activities[index], activities[targetIndex]] = [activities[targetIndex], activities[index]];
      return { ...current, activities };
    });
    setSavedAt(null);
    setMessage('');
  };

  const updateActivityGroupDate = (activityIds: string[], value: string) => {
    const activityIdSet = new Set(activityIds);
    setDraft((current) => current ? synchronizeActivityDatesWithTrip({
      ...current,
      activities: current.activities.map((activity) => activityIdSet.has(activity.id)
        ? { ...activity, date: value, dateAuto: false }
        : activity),
    }) : current);
    setSavedAt(null);
    setMessage('');
  };

  const addActivityToGroup = (date: string) => {
    setDraft((current) => current ? {
      ...current,
      activities: [...current.activities, newActivity(date, nextActivityTemplate(current.activities), !date)],
    } : current);
    setSavedAt(null);
    setMessage('');
  };

  const updatePhotos = (draftId: string, nextPhotos: DocumentationPhoto[]) => {
    setDraft((current) => current?.id === draftId ? { ...current, documentationPhoto: null, documentationPhotos: nextPhotos } : current);
    setSavedAt(null);
    setMessage('');
  };

  const chooseDocumentationPhotos = async () => {
    const remainingSlots = maxDocumentationPhotos - photos.length;
    if (!draft || processingPhotos || exporting || remainingSlots <= 0) return;
    setProcessingPhotos(true);
    setPhotoMessage('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remainingSlots,
        orderedSelection: true,
      });
      if (result.canceled) return;

      const usedBudget = photos.reduce((sum, photo) => sum + photo.base64.length, 0);
      const photoLimit = Math.min(documentationPhotoBudget / maxDocumentationPhotos, Math.floor((documentationPhotoBudget - usedBudget) / remainingSlots));
      const selected = result.assets.slice(0, remainingSlots);
      const prepared: DocumentationPhoto[] = [];
      for (const asset of selected) {
        try {
          prepared.push(await prepareReportPhoto(asset.uri, photoLimit));
        } catch {
          // Keep the photos that could be processed when another one fails.
        }
      }
      const failedCount = selected.length - prepared.length;
      if (prepared.length) updatePhotos(draft.id, [...photos, ...prepared]);
      if (prepared.length) showToast(`${prepared.length} foto ditambahkan. Simpan draft untuk menyimpan foto di perangkat.`, 'info');
      const photoIssues = [
        failedCount ? `${failedCount} foto gagal diproses. Coba pilih foto lain.` : '',
        result.assets.length > remainingSlots ? `Batas ${maxDocumentationPhotos} foto per draft.` : '',
      ].filter(Boolean).join(' ');
      setPhotoMessage(photoIssues);
      if (!prepared.length && failedCount) showToast(photoIssues, 'error');
    } catch {
      setPhotoMessage('Galeri foto gagal dibuka. Coba lagi.');
      showToast('Galeri foto gagal dibuka. Coba lagi.', 'error');
    } finally {
      setProcessingPhotos(false);
    }
  };

  const saveConflictExportDraft = async (report: ReportDraft) => {
    const ownerFilter = session.user?.role === 'admin' ? undefined : session.user?.id;
    const conflicts = await getLocalConflicts(database, ownerFilter);
    const conflict = (conflictId ? conflicts.find((item) => item.conflictId === String(conflictId)) : null)
      ?? conflicts.find((item) => item.draftId === report.id && item.exportEnabled)
      ?? null;
    const meta = await getSyncMeta(database, report.id);
    if (!conflict && meta?.syncState === 'conflict') throw new Error('Data konflik tidak tersedia di perangkat. Buka kembali menu konflik lalu aktifkan ekspor lagi.');
    const updated = await saveDraft(database, report, {
      markDirty: false,
      ownerUserId: conflict?.ownerUserId ?? (session.user?.role === 'employee' ? session.user.id : undefined),
    });
    if (conflict) await saveLocalConflict(database, { ...conflict, localData: updated });
    return updated;
  };

  const save = async () => {
    if (!draft || processingPhotos) return;
    if (conflictExportEnabled && hasConflict) {
      try {
        const updated = await saveConflictExportDraft(draft);
        setDraft(updated);
        setSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
        setMessage('');
        showToast('Versi perangkat tersimpan. Konflik tetap terbuka dan belum disinkronkan.', 'info');
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Draft belum berhasil disimpan.';
        setMessage(errorMessage);
        showToast(errorMessage, 'error');
      }
      return;
    }
    if (conflictId && hasConflict) {
      const conflict = await getDraftConflict(database, String(conflictId), session.user?.role === 'admin' ? undefined : session.user?.id);
      if (!conflict) { setHasConflict(false); setMessage('Konflik sudah ditangani pada perangkat lain. Sinkronkan ulang sebelum melanjutkan.'); showToast('Konflik sudah ditangani pada perangkat lain. Sinkronkan ulang sebelum melanjutkan.', 'info'); return; }
      try {
        if (!session.user) throw new Error('Masuk kembali untuk menyelesaikan konflik.');
        await resolveDraftConflict(database, conflict, session.user, 'merged', draft);
        const updated = await saveDraft(database, draft, { markDirty: false, ownerUserId: conflict.ownerUserId });
        setHasConflict(false);
        setDraft(updated);
        setSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
        setMessage('');
        showToast('Gabungan perubahan tersimpan dan konflik selesai.');
      } catch {
        await saveDraft(database, draft, { markDirty: false, ownerUserId: conflict.ownerUserId });
        const updatedConflict = { ...conflict, localData: draft, localMergePending: true };
        await saveLocalConflict(database, updatedConflict);
        setDraft(draft);
        setMessage('Gabungan tersimpan di perangkat. Sinkronkan kembali saat online untuk menuntaskan konflik.');
        showToast('Gabungan tersimpan di perangkat. Sinkronkan kembali saat online untuk menuntaskan konflik.', 'info');
      }
      return;
    }
    try {
      const updated = await saveDraft(database, draft, { ownerUserId: ownerFilter });
      setDraft(updated);
      setSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      setMessage('');
      showToast('Draft tersimpan di perangkat. Perubahan akan dikirim saat sinkronisasi berikutnya.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Draft gagal disimpan di perangkat.', 'error');
    }
  };

  const doExport = async (kind: 'pdf' | 'xlsx' | 'docx') => {
    if (!draft || !completed || (hasConflict && !conflictExportEnabled) || processingPhotos || exporting) return;
    const exportingConflictVersion = hasConflict && conflictExportEnabled;
    setExporting(kind);
    setMessage('');
    try {
      const reportToExport = exportingConflictVersion
        ? await saveConflictExportDraft(draft)
        : await saveDraft(database, draft, { ownerUserId: session.user?.role === 'employee' ? session.user.id : undefined });
      if (session.user && !exportingConflictVersion) {
        const currentMeta = await getSyncMeta(database, reportToExport.id);
        if (currentMeta?.syncState === 'conflict') {
          setHasConflict(true);
          setMessage('Ekspor ditahan karena ada konflik versi. Selesaikan konflik terlebih dahulu.');
          showToast('Ekspor ditahan karena ada konflik versi. Selesaikan konflik terlebih dahulu.', 'info');
          return;
        }
      }
      let pdfDelivery: 'downloaded' | 'shared' | 'saved' | null = null;
      if (kind === 'pdf') pdfDelivery = await exportPdf(reportToExport);
      else if (kind === 'xlsx') await exportXlsx(reportToExport);
      else {
        const { exportDocx } = await import('../../lib/export-docx');
        await exportDocx(reportToExport);
      }
      const format = kind === 'docx' ? 'Dokumen Word' : kind.toUpperCase();
      let completionMessage: string;
      let completionTone: 'success' | 'info' = 'success';
      if (Platform.OS === 'android') {
        completionMessage = exportingConflictVersion ? `${format} versi perangkat tersimpan di folder Download. Konflik tetap terbuka.` : `${format} tersimpan di folder Download.`;
      } else if (pdfDelivery === 'downloaded') {
        completionMessage = exportingConflictVersion ? 'PDF versi perangkat berhasil diunduh. Konflik tetap terbuka.' : 'PDF berhasil diunduh.';
      } else if (pdfDelivery === 'shared') {
        completionMessage = exportingConflictVersion ? 'PDF versi perangkat siap dibagikan atau disimpan. Konflik tetap terbuka.' : 'PDF siap dibagikan atau disimpan.';
        completionTone = 'info';
      } else if (pdfDelivery === 'saved') {
        completionMessage = exportingConflictVersion ? 'PDF versi perangkat dibuat di penyimpanan sementara. Konflik tetap terbuka.' : 'PDF dibuat di penyimpanan sementara perangkat.';
        completionTone = 'info';
      } else {
        completionMessage = exportingConflictVersion ? `${format} versi perangkat berhasil dibuat. Konflik tetap terbuka.` : `${format} berhasil dibuat dan dapat diedit.`;
      }
      setMessage('');
      showToast(completionMessage, completionTone);
    } catch (error) {
      const errorMessage = `Ekspor gagal. ${error instanceof Error ? error.message : 'Silakan coba lagi.'}`;
      setMessage(errorMessage);
      showToast(errorMessage, 'error');
    } finally {
      setExporting(null);
    }
  };

  if (loading) return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Membuka draft…</Text></View>;
  if (!draft) return <View style={styles.loading}><Text style={styles.loadingText}>{message || 'Draft tidak ditemukan.'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Kembali ke laporan" onPress={() => router.replace({ pathname: '/', params: { type: 'perjadin' } })} style={styles.navigationBackButton}><Text style={styles.navigationBackText}>← Kembali ke laporan</Text></Pressable></View>;

  const duration = tripDays(draft);
  const canExport = completed && (!hasConflict || conflictExportEnabled) && !processingPhotos && !exporting;
  return <View style={styles.page}>
    <ScrollView contentContainerStyle={[styles.content, wide && styles.wideContent, smallPhone && styles.contentSmallPhone]} keyboardShouldPersistTaps="handled">
      <View style={styles.topRow}>
        <Link href={{ pathname: '/', params: { type: 'perjadin' } }} asChild><Pressable accessibilityRole="button" accessibilityLabel="Kembali ke daftar draft" style={styles.navigationBackButton}><Text style={styles.navigationBackText}>← Kembali</Text></Pressable></Link>
        <View style={[styles.saveState, savedAt ? styles.saveStateDone : null]}><View style={[styles.saveDot, savedAt ? styles.saveDotDone : null]} /><Text style={styles.saveStateText}>{savedAt ? `Tersimpan ${savedAt}` : 'Perubahan belum disimpan'}</Text></View>
      </View>
      <PageHeader eyebrow="LAPORAN PERJALANAN DINAS" title="Susun laporan" description="Isian tersimpan di perangkat. Anda dapat melanjutkan saat offline."  />

      <View style={styles.infoStrip}><View style={styles.infoIcon}><Text style={styles.infoIconText}>i</Text></View><Text style={styles.infoText}>Daftar penerima tetap mengikuti format kantor. Isian nama, NIP, jabatan, nomor surat tugas, periode, dan kegiatan akan dimasukkan ke dokumen.</Text></View>

      <View style={[styles.editorOverviewGrid, wide && styles.editorOverviewGridWide]}>
      <Section style={wide && styles.identitySectionWide} number="01" title="Identitas pegawai" description="Pilih identitas pegawai dan lengkapi waktu perjadin serta tahun judul.">
        <View style={[styles.choiceRow, compact && styles.choiceColumn]}>
          <Choice compact={compact} active={draft.identityMode === 'self'} title="Saya sendiri" subtitle="Gunakan identitas profil" onPress={() => void chooseIdentityMode('self')} />
          <Choice compact={compact} active={draft.identityMode === 'other'} title="Pegawai lain" subtitle="Isi identitas secara manual" onPress={() => void chooseIdentityMode('other')} />
        </View>
        {draft.identityMode === 'self' && <View style={styles.inlineNote}><Text style={styles.inlineNoteText}>Identitas saat ini: {draft.employeeName || 'nama belum diisi'}{draft.position ? ` · ${draft.position}` : ''}</Text><Link href="/profile" asChild><Pressable style={styles.inlineLinkTouch}><Text style={styles.inlineLink}>Ubah profil</Text></Pressable></Link></View>}
        <View style={styles.formGrid}>
          <Field label="Nama lengkap" required disabled={draft.identityMode === 'self'} value={draft.employeeName} onChangeText={(value) => update('employeeName', value)} placeholder="Nama pegawai pada laporan" hint={draft.identityMode === 'self' ? 'Mengikuti profil pegawai.' : undefined} />
          <Field label="NIP" required disabled={draft.identityMode === 'self'} value={draft.nip} onChangeText={(value) => update('nip', value)} placeholder="NIP atau -" hint={draft.identityMode === 'self' ? 'Mengikuti profil pegawai.' : 'Isi - jika NIP tidak tersedia.'} />
          <Field label="Jabatan" required disabled={draft.identityMode === 'self'} value={draft.position} onChangeText={(value) => update('position', value)} placeholder="Jabatan pegawai" hint={draft.identityMode === 'self' ? 'Mengikuti profil pegawai.' : undefined} />
          <View style={styles.formPeriodBreak} />
          <Field label="Tanggal mulai perjadin" required dateFormat="report" value={draft.tripStart} onChangeText={updateDateStart} isDateMarked={isCalendarDateMarked} hint="Pilih tanggal dari kalender." />
          <Field label="Tanggal akhir perjadin" required dateFormat="report" value={draft.tripEnd} onChangeText={(value) => updateTripDate('tripEnd', value)} isDateMarked={isCalendarDateMarked} hint="Pilih tanggal dari kalender." />
          <View style={styles.durationBox}><Text style={styles.durationLabel}>Lama Perjadin</Text><Text style={styles.durationValue}>{duration ? `${duration} hari` : 'Diisi otomatis'}</Text><Text style={styles.durationHint}>Dihitung dari tanggal mulai dan akhir perjadin.</Text></View>
          <Field label="Tahun pada judul" required value={draft.titleYear} onChangeText={(value) => { update('titleYear', value); update('titleYearEdited', true); }} placeholder="Tahun" hint="Mengikuti tahun tanggal mulai, tetap dapat diubah." />
        </View>
      </Section>

      <Section style={wide && styles.tripSectionWide} number="02" title="Informasi perjalanan" description="Periode kegiatan dan waktu perjalanan diisi terpisah. Lama perjalanan dihitung otomatis.">
        <View style={styles.formGrid}>
          <Field label="Nomor surat tugas pada SPD" required value={draft.taskNumber} onChangeText={(value) => update('taskNumber', value)} placeholder="Contoh: B-1150D/15020/KP.650/2026" />
          <View style={[styles.field, styles.activityTypeField]}>
            <Text style={styles.fieldLabel}>Jenis kegiatan<Text style={styles.required}> *</Text></Text>
            <View style={[styles.choiceRow, styles.activityTypeChoiceRow, compact && styles.choiceColumn]}>
              <Choice compact={compact} style={!compact && styles.activityTypeChoice} active={draft.activityType === 'pengawasan_pencacahan'} title="Pengawasan Pencacahan" onPress={() => update('activityType', 'pengawasan_pencacahan')} />
              <Choice compact={compact} style={!compact && styles.activityTypeChoice} active={draft.activityType === 'pencacahan'} title="Pencacahan" onPress={() => update('activityType', 'pencacahan')} />
              <Choice compact={compact} style={!compact && styles.activityTypeChoice} active={draft.activityType === 'pemutakhiran'} title="Pemutakhiran" onPress={() => update('activityType', 'pemutakhiran')} />
              <Choice compact={compact} style={!compact && styles.activityTypeChoice} active={draft.activityType === 'pengawasan_pemutakhiran'} title="Pengawasan Pemutakhiran" onPress={() => update('activityType', 'pengawasan_pemutakhiran')} />
            </View>
          </View>
          <Field fullWidth label="Nama kegiatan" required value={draft.purpose} onChangeText={(value) => update('purpose', value)} placeholder="Contoh: Survei Penyempurnaan Diagram Timbang Nilai Tukar Petani" />
          <View style={styles.formPeriodGroup}>
            <View style={[styles.datePair, wide && styles.datePairWide, compact && styles.pairColumn]}>
              <Field label="Tanggal mulai kegiatan" dateFormat="report" value={draft.purposeStart ?? ''} onChangeText={(value) => update('purposeStart', value)} isDateMarked={isCalendarDateMarked} hint="Opsional. Pilih tanggal dari kalender." />
              <Field label="Tanggal akhir kegiatan" dateFormat="report" value={draft.purposeEnd ?? ''} onChangeText={(value) => update('purposeEnd', value)} isDateMarked={isCalendarDateMarked} hint="Opsional. Pilih tanggal dari kalender." />
            </View>
          </View>
          <DestinationTypePicker required value={draft.villageType ?? 'desa'} onChange={(value) => update('villageType', value)} />
          <Field label={`${destinationTypeLabel(draft.villageType) || 'Nama desa/kelurahan'} tujuan`} required disabled={draft.villageType === ''} value={draft.village ?? ''} onChangeText={(value) => update('village', value)} placeholder={destinationVillagePlaceholder(draft.villageType)} />
          <Field label="Kecamatan tujuan" required value={draft.district} onChangeText={(value) => update('district', value)} placeholder="Contoh: Bangko" />
        </View>
      </Section>
      </View>

      {activityGroups.map((group, groupIndex) => {
        const groupActivityIds = group.activities.map((activity) => activity.id);
        const groupDate = group.activities[0]?.date ?? '';
        return <Section
          key={group.dateKey}
          number={String(3 + groupIndex).padStart(2, '0')}
          title={`Rincian kegiatan${group.dateLabel ? ` · ${group.dateLabel}` : ''}`}
          description="Semua kegiatan pada tanggal ini berada dalam satu blok."
        >
          <View style={styles.activityGroupDateRow}>
            <Field
              fullWidth
              label="Tanggal blok kegiatan"
              required
              dateFormat="report"
              disabled={duration === 1}
              value={duration === 1 ? formatDate(groupDate || draft.tripStart) : groupDate}
              onChangeText={(value) => updateActivityGroupDate(groupActivityIds, value)}
              isDateMarked={isCalendarDateMarked}
              hint={duration === 1
                ? 'Otomatis mengikuti tanggal mulai perjadin.'
                : duration && duration > 1
                  ? 'Mengubah tanggal akan memindahkan semua kegiatan dalam blok ini.'
                  : 'Isi periode perjadin untuk mengatur blok tanggal otomatis.'}
            />
          </View>
          {group.activities.map((activity, groupActivityIndex) => {
            const activityIndex = draft.activities.findIndex((item) => item.id === activity.id);
            const canDelete = group.activities.length > 1 || (activityGroups.length === 1 && draft.activities.length > 1);
            return <View key={activity.id} style={[styles.activityCard, smallPhone && styles.activityCardSmallPhone]}>
              <View style={styles.activityHead}>
                <View style={styles.activityNumber}><Text style={styles.activityNumberText}>{String(groupActivityIndex + 1).padStart(2, '0')}</Text></View>
                <View style={styles.activityHeading}>
                  <Text style={styles.activityTitle}>Kegiatan {groupActivityIndex + 1}</Text>
                  {!smallPhone && <Text style={styles.activitySubtitle}>Rincian kegiatan pada {group.dateLabel || 'tanggal yang dipilih'}.</Text>}
                </View>
                <View style={[styles.activityActions, smallPhone && styles.activityActionsSmallPhone]}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Pindahkan kegiatan ${groupActivityIndex + 1} ke atas`} accessibilityHint="Mengubah urutan kegiatan pada tanggal ini." disabled={groupActivityIndex === 0} onPress={() => moveActivity(activity.id, -1, groupActivityIds)} style={[styles.activityActionButton, styles.activityActionButtonInline, smallPhone && styles.activityActionButtonSmallPhone, groupActivityIndex === 0 && styles.activityActionDisabled]}><Text style={styles.activityArrow}>↑</Text></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Pindahkan kegiatan ${groupActivityIndex + 1} ke bawah`} accessibilityHint="Mengubah urutan kegiatan pada tanggal ini." disabled={groupActivityIndex === group.activities.length - 1} onPress={() => moveActivity(activity.id, 1, groupActivityIds)} style={[styles.activityActionButton, styles.activityActionButtonInline, smallPhone && styles.activityActionButtonSmallPhone, groupActivityIndex === group.activities.length - 1 && styles.activityActionDisabled]}><Text style={styles.activityArrow}>↓</Text></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Duplikasi kegiatan ${groupActivityIndex + 1}`} onPress={() => duplicateActivity(activity.id)} style={[styles.activityActionButton, styles.activityDuplicateButton, styles.activityActionButtonInline, smallPhone && styles.activityDuplicateButtonSmallPhone]}><Text style={[styles.activityDuplicateText, smallPhone && styles.activityIconSmallPhone]}>{smallPhone ? '⧉' : 'Duplikasi'}</Text></Pressable>
                  {canDelete && <Pressable accessibilityRole="button" accessibilityLabel={`Hapus kegiatan ${groupActivityIndex + 1}`} onPress={() => update('activities', draft.activities.filter((item) => item.id !== activity.id))} style={[styles.activityActionButton, styles.activityDeleteButton, styles.activityActionButtonInline, smallPhone && styles.activityDeleteButtonSmallPhone]}><Text style={[styles.activityDeleteText, smallPhone && styles.activityIconSmallPhone]}>{smallPhone ? '×' : 'Hapus'}</Text></Pressable>}
                </View>
              </View>
              <View style={styles.formGrid}>
                <View style={[styles.timePair, wide && styles.timePairWide, compact && styles.pairColumn]}><Field label="Mulai" required timePicker value={activity.startTime} onChangeText={(value) => updateActivity(activity.id, 'startTime', value)} /><Field label="Selesai" required timePicker value={activity.endTime} onChangeText={(value) => updateActivity(activity.id, 'endTime', value)} /></View>
                <ActivityDescriptionField
                  draft={draft}
                  activity={activity}
                  index={activityIndex}
                  compact={compact}
                  onChangeText={(value) => updateActivity(activity.id, 'description', value)}
                  onOptionChange={(value) => selectActivityDescriptionOption(activity.id, value)}
                  onToggleEdit={() => toggleActivityDescriptionEditing(activity)}
                />
                <Field label="Permasalahan" value={activity.problem} onChangeText={(value) => updateActivity(activity.id, 'problem', value)} placeholder="Kosongkan bila tidak ada; dokumen akan menampilkan -" multiline />
                <Field label="Solusi" value={activity.solution} onChangeText={(value) => updateActivity(activity.id, 'solution', value)} placeholder="Kosongkan bila tidak ada; dokumen akan menampilkan -" multiline />
              </View>
            </View>;
          })}
          <Pressable accessibilityRole="button" style={styles.addActivity} onPress={() => addActivityToGroup(groupDate)}><Text style={styles.addText}>Tambah kegiatan pada tanggal ini</Text></Pressable>
        </Section>;
      })}

      <Section number={signatureSectionNumber} title="Pembuatan dan tanda tangan" description="Tempat diisi manual. Identitas tanda tangan mengikuti pegawai pada laporan.">
        <View style={styles.formGrid}>
          <Field label="Tanggal pembuatan laporan" required dateFormat="report" value={draft.reportDate} onChangeText={(value) => update('reportDate', value)} isDateMarked={isCalendarDateMarked} hint="Pilih tanggal dari kalender." />
          <Field label="Tempat pembuatan laporan" required value={draft.place} onChangeText={(value) => update('place', value)} placeholder="Contoh: Bangko" hint="Diisi setiap kali membuat laporan." />
        </View>
        <View style={styles.signaturePreview}><Text style={styles.signatureLabel}>TANDA TANGAN PADA DOKUMEN</Text><Text style={styles.signatureName}>{draft.employeeName || 'Nama pegawai'}</Text><Text style={styles.signatureNip}>NIP. {draft.nip || '-'}</Text></View>
      </Section>

      <Section number={documentationSectionNumber} title="Dokumentasi pengawasan" description="Foto opsional muncul setelah penandatanganan pada ekspor PDF dan Word.">
        <View style={styles.photoToolbar}>
          <Text style={styles.photoHint}>{photos.length} dari {maxDocumentationPhotos} foto</Text>
          <Pressable accessibilityRole="button" disabled={processingPhotos || Boolean(exporting) || photos.length >= maxDocumentationPhotos} onPress={() => void chooseDocumentationPhotos()} style={[styles.photoButton, (processingPhotos || Boolean(exporting) || photos.length >= maxDocumentationPhotos) && styles.photoButtonDisabled]}>
            <Text style={styles.photoButtonText}>{processingPhotos ? 'Memproses foto…' : 'Tambah foto'}</Text>
          </Pressable>
        </View>
        {photos.length > 0 ? <View style={styles.photoGrid}>
          {photos.map((photo, index) => <View key={index} style={[styles.photoPanel, !compact && styles.photoPanelWide]}>
          <Image source={{ uri: reportPhotoUri(photo) }} style={[styles.photoPreview, smallPhone && styles.photoPreviewSmallPhone]} resizeMode="contain" accessibilityLabel={`Foto dokumentasi ${index + 1}`} />
            <View style={styles.photoActions}>
              <Text style={styles.photoHint}>Foto {index + 1}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Hapus foto ${index + 1}`} disabled={processingPhotos || Boolean(exporting)} onPress={() => {
                updatePhotos(draft.id, photos.filter((_, photoIndex) => photoIndex !== index));
                setPhotoMessage('');
                showToast('Foto dihapus. Simpan draft untuk menyimpan perubahan.', 'info');
              }} style={[styles.photoRemoveButton, (processingPhotos || Boolean(exporting)) && styles.photoButtonDisabled]}>
                <Text style={styles.photoRemoveText}>Hapus</Text>
              </Pressable>
            </View>
          </View>)}
        </View> : null}
        {photoMessage ? <Text accessibilityLiveRegion="polite" style={styles.photoHint}>{photoMessage}</Text> : null}
      </Section>

      <Section number="06" title="Orientasi PDF" description="Pilih arah halaman PDF. Orientasi landscape digunakan sebagai pilihan awal.">
        <View style={[styles.choiceRow, compact && styles.choiceColumn]}>
          <Choice compact={compact} active={getPdfOrientation(draft) === 'landscape'} title="Landscape" subtitle="Halaman melebar · pilihan awal" onPress={() => update('pdfOrientation', 'landscape')} />
          <Choice compact={compact} active={getPdfOrientation(draft) === 'portrait'} title="Portrait" subtitle="Halaman tegak" onPress={() => update('pdfOrientation', 'portrait')} />
        </View>
      </Section>

      <View style={[styles.exportCard, smallPhone && styles.exportCardSmallPhone]}>
        <View style={styles.exportHeader}><View style={{ flex: 1 }}><Text style={styles.exportTitle}>Simpan dan ekspor</Text><Text style={styles.exportSubtitle}>{hasConflict ? conflictExportEnabled ? `Ekspor versi perangkat aktif${completed ? '' : ', tetapi isian wajib perlu dilengkapi terlebih dahulu'}. Konflik tetap terbuka.` : 'Selesaikan konflik versi sebelum mengekspor.' : 'Ekspor tersedia setelah isian wajib lengkap dan ada satu rincian kegiatan.'}</Text></View><View style={[styles.readyBadge, completed && (!hasConflict || conflictExportEnabled) && styles.readyBadgeOk]}><Text style={[styles.readyBadgeText, completed && (!hasConflict || conflictExportEnabled) && styles.readyBadgeTextOk]}>{hasConflict ? 'Konflik versi' : completed ? 'Siap ekspor' : 'Belum lengkap'}</Text></View></View>
        {hasConflict && <View style={styles.missingBox}><Text style={styles.missingTitle}>{conflictExportEnabled ? 'Ekspor versi perangkat aktif' : 'Perubahan lain ditemukan'}</Text><Text style={styles.missingText}>{conflictExportEnabled ? 'File akan dibuat dari versi perangkat ini. Konflik tetap terbuka dan ekspor tidak menyinkronkan atau mengganti versi server.' : 'Periksa versi server dan perangkat, atau simpan gabungannya. Ekspor sementara dinonaktifkan.'}</Text><Pressable style={styles.backButton} onPress={() => router.push('/conflicts')}><Text style={styles.backText}>Buka peninjauan konflik</Text></Pressable></View>}
        {!completed && <View style={styles.missingBox}><Text style={styles.missingTitle}>Lengkapi {missing.length} isian berikut:</Text><Text style={styles.missingText}>{missing.slice(0, 5).join(' · ')}{missing.length > 5 ? ` · dan ${missing.length - 5} lainnya` : ''}</Text></View>}
        {message ? <Text style={[styles.message, message.toLowerCase().includes('gagal') ? styles.messageError : null]}>{message}</Text> : null}
        <View style={[styles.exportActions, smallPhone && styles.exportActionsSmallPhone]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Simpan draft" disabled={processingPhotos} style={[styles.saveDraftButton, smallPhone && styles.exportActionSmallPhone, processingPhotos && styles.photoButtonDisabled]} onPress={() => void save()}><Text style={[styles.saveDraftText, smallPhone && styles.exportActionTextSmallPhone]}>{smallPhone ? 'Simpan' : 'Simpan draft'}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={exporting === 'pdf' ? 'Menyiapkan unduhan PDF' : 'Unduh PDF'} accessibilityState={{ busy: exporting === 'pdf', disabled: !canExport }} disabled={!canExport} style={[styles.exportButton, smallPhone && styles.exportActionSmallPhone, (!completed || (hasConflict && !conflictExportEnabled) || processingPhotos) && styles.disabledButton]} onPress={() => void doExport('pdf')}><Text style={[styles.exportButtonText, smallPhone && styles.exportActionTextSmallPhone]}>{exporting === 'pdf' ? smallPhone ? '…' : 'Menyiapkan…' : smallPhone ? 'PDF' : 'Unduh PDF'}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={exporting === 'xlsx' ? 'Menyiapkan unduhan XLSX' : 'Unduh XLSX'} accessibilityState={{ busy: exporting === 'xlsx', disabled: !canExport }} disabled={!canExport} style={[styles.exportButtonOutline, smallPhone && styles.exportActionSmallPhone, (!completed || (hasConflict && !conflictExportEnabled) || processingPhotos) && styles.disabledOutline]} onPress={() => void doExport('xlsx')}><Text style={[styles.exportOutlineText, smallPhone && styles.exportActionTextSmallPhone, (!completed || (hasConflict && !conflictExportEnabled) || processingPhotos) && styles.disabledText]}>{exporting === 'xlsx' ? smallPhone ? '…' : 'Menyiapkan…' : smallPhone ? 'XLSX' : 'Unduh XLSX'}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={exporting === 'docx' ? 'Menyiapkan unduhan Word' : 'Unduh Word'} accessibilityState={{ busy: exporting === 'docx', disabled: !canExport }} disabled={!canExport} style={[styles.exportButtonOutline, smallPhone && styles.exportActionSmallPhone, (!completed || (hasConflict && !conflictExportEnabled) || processingPhotos) && styles.disabledOutline]} onPress={() => void doExport('docx')}><Text style={[styles.exportOutlineText, smallPhone && styles.exportActionTextSmallPhone, (!completed || (hasConflict && !conflictExportEnabled) || processingPhotos) && styles.disabledText]}>{exporting === 'docx' ? smallPhone ? '…' : 'Menyiapkan…' : smallPhone ? 'Word' : 'Unduh Word'}</Text></Pressable>
        </View>
      </View>
      <View style={styles.footer}><Text style={styles.footerText}>{savedAt ? `Draft tersimpan di perangkat ini pukul ${savedAt}.` : 'Simpan draft untuk menyimpan proses pengisian di perangkat ini.'}</Text></View>
    </ScrollView>
  </View>;
}

function Section(props: { number: string; title: string; description: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions();
  const smallPhone = width < 400;
  const accent = props.number === '01' || props.number === '04' ? colors.accent : colors.blue;
  const accentSoft = props.number === '01' || props.number === '04' ? colors.accentSoft : colors.blueSoft;
  return <View style={[styles.section, Platform.OS === 'web' && styles.sectionWeb, props.style, { borderLeftColor: accent }]}><View style={[styles.sectionHeader, Platform.OS === 'web' && styles.sectionHeaderWeb, smallPhone && styles.sectionHeaderSmallPhone]}><View style={[styles.sectionNumber, { backgroundColor: accentSoft }]}><Text style={[styles.sectionNumberText, { color: accent }]}>{props.number}</Text></View><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.sectionTitle}>{props.title}</Text><Text style={styles.sectionDescription}>{props.description}</Text></View></View><View style={[styles.sectionBody, smallPhone && styles.sectionBodySmallPhone]}>{props.children}</View></View>;
}

function ActivityDescriptionField({ draft, activity, index, compact, onChangeText, onOptionChange, onToggleEdit }: {
  draft: ReportDraft;
  activity: Activity;
  index: number;
  compact: boolean;
  onChangeText: (value: string) => void;
  onOptionChange: (value: ActivityDescriptionOption) => void;
  onToggleEdit: () => void;
}) {
  const description = reportActivityDescription(draft, activity);
  const options = activity.descriptionManual ? [] : getActivityDescriptionOptions(activity, draft.purpose);
  const template = activity.descriptionTemplate ?? (index === 0 ? 'destination' : 'custom');
  const editable = Boolean(activity.descriptionEditable);
  const toggleLabel = editable
    ? 'Simpan uraian'
    : activity.descriptionManual && template !== 'custom'
      ? 'Gunakan pilihan'
      : 'Edit manual';

  return <View style={[styles.field, styles.activityTypeField, styles.activityDescriptionField]}>
    <View style={styles.activityDescriptionHeader}>
      <Text style={[styles.fieldLabel, styles.activityDescriptionLabel]}>Uraian kegiatan{!description.trim() && <Text style={styles.required}> *</Text>}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={toggleLabel === 'Edit manual' ? `Aktifkan edit manual kegiatan ${index + 1}` : `${toggleLabel} untuk kegiatan ${index + 1}`} accessibilityState={{ expanded: editable }} onPress={onToggleEdit} style={styles.activityDescriptionEditButton}>
        <Text style={styles.activityDescriptionEditText}>{toggleLabel}</Text>
      </Pressable>
    </View>
    {options.length > 0 ? <View style={[styles.choiceRow, compact && styles.choiceColumn, styles.activityDescriptionOptions]}>
      {options.map((option) => <Choice key={option.value} compact={compact} active={description.trim() === option.label} title={option.label} onPress={() => onOptionChange(option.value)} />)}
    </View> : null}
    {editable
      ? <TextInput accessibilityLabel={`Uraian kegiatan ${index + 1}`} value={activity.description} onChangeText={onChangeText} placeholder="Tulis uraian kegiatan" placeholderTextColor={colors.mutedSoft} style={[styles.input, styles.textArea]} multiline textAlignVertical="top" />
      : <View accessible accessibilityLabel={`Uraian kegiatan ${index + 1}: ${description}`} style={[styles.input, styles.textArea, styles.activityDescriptionReadOnly]}><Text style={styles.activityDescriptionReadOnlyText}>{description || 'Aktifkan Edit manual untuk mengisi uraian.'}</Text></View>}
    <Text style={styles.hint}>{editable
      ? 'Edit manual aktif. Gunakan tombol di atas untuk kembali ke pilihan uraian.'
      : options.length
        ? 'Pilih variasi uraian atau aktifkan Edit manual.'
        : template === 'custom'
          ? 'Aktifkan Edit manual untuk mengisi atau mengubah uraian.'
          : 'Uraian mengikuti template. Aktifkan Edit manual bila perlu.'}</Text>
  </View>;
}

function Field({ label, value, onChangeText, placeholder, required, hint, multiline, dateFormat, timePicker, disabled, fullWidth, isDateMarked }: FieldProps) {
  return <View style={[styles.field, fullWidth && styles.fieldFullWidth]}><Text style={styles.fieldLabel}>{label}{required ? <Text style={styles.required}> *</Text> : null}</Text>{disabled ? <View style={[styles.input, styles.inputDisabled, multiline && styles.textArea]}><Text style={{ color: value ? colors.inkSoft : colors.mutedSoft, fontSize: 14 }}>{value || placeholder || ''}</Text></View> : dateFormat ? <DatePickerField value={value} onChangeText={onChangeText} accessibilityLabel={label} format={dateFormat} isDateMarked={isDateMarked} /> : timePicker ? <TimePickerField value={value} onChangeText={onChangeText} accessibilityLabel={label} /> : <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedSoft} style={[styles.input, multiline && styles.textArea]} multiline={multiline} textAlignVertical={multiline ? 'top' : 'center'} />}{hint ? <Text style={styles.hint}>{hint}</Text> : null}</View>;
}

function Choice(props: { compact: boolean; active: boolean; title: string; subtitle?: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={props.title} accessibilityState={{ selected: props.active }} onPress={props.onPress} style={[styles.choice, props.compact && styles.choiceCompact, props.style, props.active && styles.choiceActive]}><View style={[styles.radio, props.active && styles.radioActive]}>{props.active && <View style={styles.radioDot} />}</View><View style={{ flex: 1 }}><Text style={[styles.choiceTitle, props.active && styles.choiceTitleActive]}>{props.title}</Text>{props.subtitle ? <Text style={styles.choiceSubtitle}>{props.subtitle}</Text> : null}</View></Pressable>;
}

const activityControlStyles = {
  activityActions: { flexDirection: 'row' as const, flexWrap: 'nowrap' as const, alignItems: 'center' as const, justifyContent: 'flex-end' as const, gap: 4, marginLeft: 12, flexShrink: 0 },
  activityActionsSmallPhone: { gap: 3, marginLeft: 10 },
  activityActionButton: { minWidth: 40, minHeight: 40, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 9, backgroundColor: colors.surface },
  activityActionButtonInline: { minWidth: 36, minHeight: 36, paddingHorizontal: 6, borderRadius: 8 },
  activityActionButtonSmallPhone: { minWidth: 28, minHeight: 30, paddingHorizontal: 3, borderRadius: 7 },
  activityDuplicateButtonSmallPhone: { minWidth: 28 },
  activityDeleteButtonSmallPhone: { minWidth: 28 },
  activityIconSmallPhone: { fontSize: 16, lineHeight: 18, textAlign: 'center' as const },
  activityActionDisabled: { opacity: 0.42 },
  activityArrow: { color: colors.blueDeep, fontSize: 17, fontWeight: '700' as const },
  activityDuplicateButton: { minWidth: 84, backgroundColor: colors.blueSoft },
  activityDuplicateText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' as const },
  activityDeleteButton: { minWidth: 62, borderColor: colors.dangerSoft },
  activityDeleteText: { color: colors.danger, fontSize: 11, fontWeight: '600' as const },
  activityDescriptionField: { flexBasis: '100%' as const, minWidth: 0 },
  activityDescriptionHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 8, marginBottom: 7 },
  activityDescriptionLabel: { flex: 1, marginBottom: 0 },
  activityDescriptionEditButton: { minHeight: 38, justifyContent: 'center' as const, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 8, backgroundColor: colors.surface },
  activityDescriptionEditText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' as const },
  activityDescriptionOptions: { marginBottom: 9 },
  activityDescriptionReadOnly: { justifyContent: 'flex-start' as const, backgroundColor: colors.blueSoft, borderColor: colors.blueLine },
  activityDescriptionReadOnlyText: { color: colors.ink, fontSize: 14, lineHeight: 20 },
};

const styles = StyleSheet.create({
  ...activityControlStyles,
  page: { flex: 1, backgroundColor: colors.page, ...(Platform.OS === 'web' ? pageBackground : {}) }, content: { width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 22, paddingBottom: 52 }, contentSmallPhone: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 }, wideContent: { paddingHorizontal: 28, paddingTop: 30 },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginBottom: 17, gap: 8 }, backButton: { minHeight: 44, justifyContent: 'center', paddingRight: 8 }, backText: { color: colors.blueDeep, fontSize: 13, fontWeight: '500' }, navigationBackButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 14 }, navigationBackText: { color: colors.danger, fontWeight: '500', fontSize: 13 }, saveState: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 8, backgroundColor: colors.warningSoft, borderRadius: 4 }, saveStateDone: { backgroundColor: colors.successSoft }, saveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warning }, saveDotDone: { backgroundColor: colors.accent }, saveStateText: { color: colors.muted, fontSize: 11 },
  titleBlock: { marginBottom: 18, padding: 18, backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, ...shadows.raised }, kicker: { color: colors.accentBright, fontSize: 12, fontWeight: '700', letterSpacing: 0.3 }, title: { color: colors.surface, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 5 }, subtitle: { color: '#E7EEFF', fontSize: 14, lineHeight: 20, marginTop: 5 }, infoStrip: { flexDirection: 'row', gap: 9, alignItems: 'center', backgroundColor: colors.blueSoft, borderColor: colors.blueLine, borderWidth: 1, borderRadius: 8, padding: 11, marginBottom: 15 }, infoIcon: { width: 20, height: 20, borderRadius: 7, backgroundColor: colors.blueLine, alignItems: 'center', justifyContent: 'center' }, infoIconText: { color: colors.blueDeep, fontSize: 12, fontWeight: '600' }, infoText: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 14 },
  section: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderLeftWidth: 4, borderRadius: 16, marginBottom: 14, overflow: 'hidden', ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) }, sectionWeb: { backgroundColor: 'rgba(247,252,252,0.7)', borderColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderLeftWidth: 4, borderRadius: 14, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 9px 24px rgba(14,76,67,0.075), inset 0 1px 0 rgba(255,255,255,0.92)' }, sectionHeader: { flexDirection: 'row', gap: 11, alignItems: 'center', paddingHorizontal: 18, paddingTop: 17, paddingBottom: 15, backgroundColor: colors.blueSoft, borderBottomWidth: 1, borderBottomColor: colors.blueLine }, sectionHeaderWeb: { backgroundColor: 'rgba(230,245,243,0.82)', paddingTop: 16, paddingBottom: 14 }, sectionNumber: { width: 29, height: 29, borderRadius: 4, backgroundColor: colors.blueLine, alignItems: 'center', justifyContent: 'center' }, sectionNumberText: { color: colors.blueDeep, fontSize: 12, fontWeight: '700' }, sectionTitle: { color: colors.inkSoft, fontSize: 16, fontWeight: '600' }, sectionDescription: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 }, sectionBody: { borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 20 }, sectionHeaderSmallPhone: { gap: 9, paddingHorizontal: 13, paddingTop: 14, paddingBottom: 13 }, sectionBodySmallPhone: { paddingHorizontal: 13, paddingTop: 14, paddingBottom: 16 },
  editorOverviewGrid: { flexDirection: 'column', gap: 0 }, editorOverviewGridWide: { flexDirection: 'column', alignItems: 'stretch', gap: 14 }, identitySectionWide: { width: '100%', minWidth: 0 }, tripSectionWide: { width: '100%', minWidth: 0 },
  choiceRow: { flexDirection: 'row', gap: 9, marginBottom: 12 }, activityTypeChoiceRow: { flexWrap: 'wrap' }, activityTypeChoice: { flex: 0, flexBasis: '48%' }, choiceColumn: { flexDirection: 'column' }, choice: { minHeight: 52, flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 10, flexDirection: 'row', gap: 9, alignItems: 'center' }, choiceCompact: { flex: 0, width: '100%' }, choiceActive: { borderColor: colors.blue, backgroundColor: colors.blueSoft }, radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }, radioActive: { borderColor: colors.blue }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue }, choiceTitle: { color: colors.muted, fontSize: 12, fontWeight: '500' }, choiceTitleActive: { color: colors.blue }, choiceSubtitle: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 }, inlineNote: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.surfaceMuted, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4, marginBottom: 11 }, inlineNoteText: { color: colors.muted, fontSize: 11, flex: 1 }, inlineLinkTouch: { minHeight: 44, justifyContent: 'center', paddingLeft: 10 }, inlineLink: { color: colors.blue, fontWeight: '500', fontSize: 11 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, field: { flexGrow: 1, flexBasis: '47%', minWidth: 180, marginBottom: 2 }, fieldFullWidth: { flexBasis: '100%', minWidth: 0 }, activityTypeField: { flexBasis: '100%', minWidth: 0 }, formPeriodGroup: { flexGrow: 1, flexBasis: '100%', minWidth: 0 }, formPeriodBreak: { flexBasis: '100%', height: 0 }, fieldLabel: { color: colors.ink, fontSize: 14, fontWeight: '600', marginBottom: 7 }, required: { color: colors.danger }, input: { minHeight: 50, borderWidth: 1.5, borderColor: colors.line, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 10, color: colors.ink, fontSize: 15, backgroundColor: colors.surface }, inputDisabled: { backgroundColor: colors.surfaceMuted, borderColor: colors.blueLine, color: colors.ink }, textArea: { minHeight: 96, paddingTop: 12 }, hint: { color: colors.muted, fontSize: 11, marginTop: 5, lineHeight: 16 }, datePair: { flexGrow: 1, flexBasis: '100%', flexDirection: 'row', gap: 10 }, pairColumn: { flexDirection: 'column' }, datePairWide: { flexBasis: '100%' }, durationBox: { minWidth: 180, flexGrow: 1, flexBasis: '47%', borderWidth: 1, borderColor: colors.blueLine, borderRadius: 9, backgroundColor: colors.blueSoft, padding: 10, justifyContent: 'center' }, durationLabel: { color: colors.muted, fontSize: 10, fontWeight: '500' }, durationValue: { color: colors.blueDeep, fontSize: 13, fontWeight: '600', marginTop: 3 }, durationHint: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 },
  activityGroupDateRow: { flexDirection: 'row', marginBottom: 10 },
  activityCard: { borderWidth: 1.5, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.blueLine, borderRadius: 15, padding: 16, marginBottom: 14, backgroundColor: colors.surface, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) }, activityCardSmallPhone: { padding: 11, borderRadius: 12 }, activityHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 11 }, activityNumber: { width: 27, height: 27, borderRadius: 4, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }, activityNumberText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' }, activityHeading: { flex: 1, minWidth: 0 }, activityTitle: { color: colors.inkSoft, fontSize: 12, fontWeight: '500' }, activitySubtitle: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 }, removeActivity: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }, removeText: { color: colors.danger, fontSize: 11, fontWeight: '500' }, timePair: { flexDirection: 'row', gap: 8, flexGrow: 1, flexBasis: '100%' }, timePairWide: { flexBasis: '100%' }, addActivity: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderColor: colors.accent }, addText: { color: colors.accent, fontSize: 14, fontWeight: '500' },
  signaturePreview: { marginTop: 13, backgroundColor: colors.surfaceMuted, borderRadius: 8, padding: 11 }, signatureLabel: { color: colors.mutedSoft, fontSize: 10, fontWeight: '600', letterSpacing: 0.7 }, signatureName: { color: colors.inkSoft, fontSize: 12, fontWeight: '500', marginTop: 6 }, signatureNip: { color: colors.mutedSoft, fontSize: 11, marginTop: 3 },
  photoToolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoPanel: { width: '100%', borderWidth: 1.5, borderColor: colors.blueLine, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface },
  photoPanelWide: { width: '48%' },
  photoPreview: { width: '100%', height: 160, backgroundColor: colors.surfaceMuted }, photoPreviewSmallPhone: { height: 132 },
  photoActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12 },
  photoHint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  photoButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 8, borderWidth: 1.5, borderColor: colors.blue, backgroundColor: colors.blueSoft, paddingHorizontal: 14 },
  photoButtonDisabled: { opacity: 0.6 },
  photoButtonText: { color: colors.blueDeep, fontSize: 12, fontWeight: '600' },
  photoRemoveButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  photoRemoveText: { color: colors.danger, fontSize: 12, fontWeight: '500' },
  exportCard: { backgroundColor: colors.accentSoft, borderWidth: 2, borderColor: colors.accentSoft, borderLeftWidth: 4, borderLeftColor: colors.accent, borderRadius: 14, padding: 18, marginTop: 1, ...shadows.card }, exportCardSmallPhone: { width: '100%', maxWidth: '100%', minWidth: 0, alignSelf: 'stretch', padding: 12 }, exportHeader: { flexDirection: 'row', gap: 9, alignItems: 'center' }, exportTitle: { color: colors.ink, fontSize: 17, fontWeight: '500' }, exportSubtitle: { color: colors.inkSoft, fontSize: 13, lineHeight: 18, marginTop: 4 }, readyBadge: { backgroundColor: colors.warningSoft, paddingVertical: 6, paddingHorizontal: 9, borderRadius: 4 }, readyBadgeOk: { backgroundColor: colors.successSoft }, readyBadgeText: { color: colors.warning, fontWeight: '500', fontSize: 10 }, readyBadgeTextOk: { color: colors.success }, missingBox: { backgroundColor: colors.warningSoft, borderRadius: 9, padding: 10, marginTop: 12 }, missingTitle: { color: colors.warning, fontSize: 11, fontWeight: '500' }, missingText: { color: colors.warning, fontSize: 10, marginTop: 4, lineHeight: 14 }, message: { color: colors.success, fontSize: 11, marginTop: 10 }, messageError: { color: colors.danger }, exportActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }, exportActionsSmallPhone: { width: '100%', maxWidth: '100%', alignSelf: 'stretch', flexWrap: 'nowrap', justifyContent: 'flex-start', gap: 6, marginTop: 11, alignItems: 'stretch' }, exportActionSmallPhone: { width: '24%', maxWidth: 62, flexBasis: '24%', flexGrow: 0, flexShrink: 1, minWidth: 42, minHeight: 44, alignItems: 'center', paddingHorizontal: 1, borderRadius: 8 }, exportActionTextSmallPhone: { fontSize: 10, lineHeight: 14, fontWeight: '600', textAlign: 'center' }, saveDraftButton: { minHeight: 44, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: colors.blueLine, paddingHorizontal: 13 }, saveDraftText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, exportButton: { minHeight: 44, justifyContent: 'center', borderRadius: 9, backgroundColor: colors.accent, paddingHorizontal: 16 }, exportButtonText: { color: colors.surface, fontSize: 12, fontWeight: '500' }, exportButtonOutline: { minHeight: 44, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: colors.blue, paddingHorizontal: 16 }, exportOutlineText: { color: colors.blueDeep, fontSize: 12, fontWeight: '500' }, disabledButton: { backgroundColor: colors.line }, disabledOutline: { borderColor: colors.line }, disabledText: { color: colors.mutedSoft }, footer: { alignItems: 'center', paddingTop: 14 }, footerText: { color: colors.mutedSoft, fontSize: 11 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }, loadingText: { color: colors.muted, fontSize: 12 }
});

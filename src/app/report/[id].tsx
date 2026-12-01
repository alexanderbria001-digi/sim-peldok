import { colors, shadows } from '../../lib/theme';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from '../../components/app-text';
import { AndroidMenuButton } from '../../components/android-navigation';
import { DatePickerField } from '../../components/date-picker-field';
import { TimePickerField } from '../../components/time-picker-field';
import { DestinationTypePicker } from '../../components/destination-type-picker';
import { useSQLiteContext } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { exportPdf, exportXlsx } from '../../lib/export';
import { documentationPhotoBudget, getDocumentationPhotos, maxDocumentationPhotos } from '../../lib/documentation';
import { destinationTypeLabel, destinationVillagePlaceholder, isComplete, missingRequired, newActivity, parseDate, tripDays, type Activity, type DocumentationPhoto, type ReportDraft } from '../../lib/report';
import { prepareReportPhoto, reportPhotoUri } from '../../lib/report-photo';
import { hasSelfPerjadinOnDate, type CalendarEntry } from '../../lib/calendar';
import { getCalendarEntries, getDraft, getDrafts, getProfile, getSyncMeta, saveDraft, saveLocalConflict } from '../../lib/local/sqlite';
import { useSession } from '../../lib/session';
import { getDraftConflict, resolveDraftConflict, synchronizeCalendarEntries, synchronizeDrafts } from '../../lib/sync';

type FieldProps = { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; required?: boolean; hint?: string; multiline?: boolean; dateFormat?: 'report'; timePicker?: boolean; disabled?: boolean; isDateMarked?: (dateKey: string) => boolean };

export default function ReportEditorScreen() {
  const { id, conflictId } = useLocalSearchParams<{ id: string; conflictId?: string }>();
  const database = useSQLiteContext();
  const router = useRouter();
  const session = useSession();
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
  const wide = width >= 930;
  const compact = width < 480;

  useEffect(() => {
    let active = true;
    void (async () => {
      const conflict = conflictId ? await getDraftConflict(database, String(conflictId), session.user?.role === 'admin' ? undefined : session.user?.id) : null;
      const loaded = conflict?.localData ?? await getDraft(database, String(id), session.user?.role === 'admin' ? undefined : session.user?.id);
      const meta = await getSyncMeta(database, String(id));
      const ownerId = session.user?.id;
      const [ownDrafts, ownEntries] = ownerId
        ? await Promise.all([getDrafts(database, ownerId), getCalendarEntries(database, ownerId)])
        : [[], []];
      if (active) {
        setDraft(loaded);
        setCalendarDrafts(ownDrafts);
        setCalendarEntries(ownEntries);
        setHasConflict(Boolean(conflict) || meta?.syncState === 'conflict');
        setLoading(false);
      }
      if (session.user) {
        await Promise.allSettled([synchronizeDrafts(database, session.user), synchronizeCalendarEntries(database, session.user)]);
        const [syncedDrafts, syncedEntries] = await Promise.all([getDrafts(database, session.user.id), getCalendarEntries(database, session.user.id)]);
        if (active) { setCalendarDrafts(syncedDrafts); setCalendarEntries(syncedEntries); }
      }
    })();
    return () => { active = false; };
  }, [database, id, conflictId, session.user]);

  const completed = useMemo(() => draft ? isComplete(draft) : false, [draft]);
  const missing = useMemo(() => draft ? missingRequired(draft) : [], [draft]);
  const photos = useMemo(() => draft ? getDocumentationPhotos(draft) : [], [draft]);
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

  const updateDateStart = (value: string) => {
    setDraft((current) => {
      if (!current) return current;
      const date = parseDate(value);
      return {
        ...current,
        tripStart: value,
        titleYear: date && !current.titleYearEdited ? String(date.getFullYear()) : current.titleYear,
        activities: current.activities.map((activity) => activity.date ? activity : { ...activity, date: value }),
      };
    });
    setSavedAt(null);
    setMessage('');
  };

  const updateActivity = (activityId: string, key: keyof Activity, value: string) => {
    setDraft((current) => current ? ({ ...current, activities: current.activities.map((activity) => activity.id === activityId ? { ...activity, [key]: value } : activity) }) : current);
    setSavedAt(null);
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
      setPhotoMessage([
        prepared.length ? `${prepared.length} foto ditambahkan. Simpan draft untuk menyinkronkannya.` : '',
        failedCount ? `${failedCount} foto gagal diproses. Coba pilih foto lain.` : '',
        result.assets.length > remainingSlots ? `Batas ${maxDocumentationPhotos} foto per draft.` : '',
      ].filter(Boolean).join(' '));
    } catch {
      setPhotoMessage('Galeri foto gagal dibuka. Coba lagi.');
    } finally {
      setProcessingPhotos(false);
    }
  };

  const save = async () => {
    if (!draft || processingPhotos) return;
    if (conflictId && hasConflict) {
      const conflict = await getDraftConflict(database, String(conflictId), session.user?.role === 'admin' ? undefined : session.user?.id);
      if (!conflict) { setHasConflict(false); setMessage('Konflik sudah ditangani pada perangkat lain. Sinkronkan ulang sebelum melanjutkan.'); return; }
      try {
        if (!session.user) throw new Error('Masuk kembali untuk menyelesaikan konflik.');
        await resolveDraftConflict(database, conflict, session.user, 'merged', draft);
        const updated = await saveDraft(database, draft, { markDirty: false, ownerUserId: conflict.ownerUserId });
        setHasConflict(false);
        setDraft(updated);
        setSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
        setMessage('Gabungan perubahan tersimpan dan konflik selesai.');
      } catch {
        await saveDraft(database, draft, { markDirty: false, ownerUserId: conflict.ownerUserId });
        const updatedConflict = { ...conflict, localData: draft, localMergePending: true };
        await saveLocalConflict(database, updatedConflict);
        setDraft(draft);
        setMessage('Gabungan tersimpan di perangkat. Sinkronkan kembali saat online untuk menuntaskan konflik.');
      }
      return;
    }
    const updated = await saveDraft(database, draft, { ownerUserId: session.user?.role === 'employee' ? session.user.id : undefined });
    setDraft(updated);
    setSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
    setMessage('Draft tersimpan di perangkat ini.');
    if (session.user) {
      try {
        const result = await synchronizeDrafts(database, session.user);
        if (result.conflicts) { setHasConflict(true); setMessage('Draft aman di perangkat. Konflik versi perlu ditinjau sebelum ekspor.'); }
        else setMessage('Draft tersimpan dan tersinkron ke akun.');
      } catch { setMessage('Draft tersimpan di perangkat. Sinkronisasi akan dicoba lagi saat koneksi tersedia.'); }
    }
  };

  const doExport = async (kind: 'pdf' | 'xlsx' | 'docx') => {
    if (!draft || !completed || hasConflict || processingPhotos || exporting) return;
    setExporting(kind);
    setMessage('');
    try {
      await saveDraft(database, draft, { ownerUserId: session.user?.role === 'employee' ? session.user.id : undefined });
      if (session.user) {
        try {
          await synchronizeDrafts(database, session.user);
          const currentMeta = await getSyncMeta(database, draft.id);
          if (currentMeta?.syncState === 'conflict') {
            setHasConflict(true);
            setMessage('Ekspor ditahan karena ada konflik versi. Selesaikan konflik terlebih dahulu.');
            return;
          }
        } catch { /* Local export remains available while the server is offline. */ }
      }
      let pdfDelivery: 'downloaded' | 'shared' | 'saved' | null = null;
      if (kind === 'pdf') pdfDelivery = await exportPdf(draft);
      else if (kind === 'xlsx') await exportXlsx(draft);
      else {
        const { exportDocx } = await import('../../lib/export-docx');
        await exportDocx(draft);
      }
      const format = kind === 'docx' ? 'Dokumen Word' : kind.toUpperCase();
      if (Platform.OS === 'android') {
        setMessage(`${format} tersimpan di folder Download.`);
      } else if (pdfDelivery === 'downloaded') {
        setMessage('PDF berhasil diunduh.');
      } else if (pdfDelivery === 'shared') {
        setMessage('PDF siap dibagikan atau disimpan.');
      } else if (pdfDelivery === 'saved') {
        setMessage('PDF dibuat di penyimpanan sementara perangkat.');
      } else {
        setMessage(`${format} berhasil dibuat dan dapat diedit.`);
      }
    } catch (error) {
      setMessage(`Ekspor gagal. ${error instanceof Error ? error.message : 'Silakan coba lagi.'}`);
    } finally {
      setExporting(null);
    }
  };

  if (loading) return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Membuka draft…</Text></View>;
  if (!draft) return <View style={styles.loading}><Text style={styles.loadingText}>Draft tidak ditemukan.</Text><Pressable accessibilityRole="button" accessibilityLabel="Kembali ke laporan" onPress={() => router.replace('/')} style={styles.navigationBackButton}><Text style={styles.navigationBackText}>← Kembali ke laporan</Text></Pressable></View>;

  const duration = tripDays(draft);
  const canExport = completed && !hasConflict && !processingPhotos && !exporting;
  return <View style={styles.page}>
    <ScrollView contentContainerStyle={[styles.content, wide && styles.wideContent]} keyboardShouldPersistTaps="handled">
      <View style={styles.topRow}>
        <Link href="/" asChild><Pressable accessibilityRole="button" accessibilityLabel="Kembali ke daftar draft" style={styles.navigationBackButton}><Text style={styles.navigationBackText}>← Kembali</Text></Pressable></Link>
        <View style={[styles.saveState, savedAt ? styles.saveStateDone : null]}><View style={[styles.saveDot, savedAt ? styles.saveDotDone : null]} /><Text style={styles.saveStateText}>{savedAt ? `Tersimpan ${savedAt}` : 'Perubahan belum disimpan'}</Text></View>
      </View>
      <View style={styles.titleBlock}><View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.kicker}>LAPORAN PERJALANAN DINAS</Text><Text style={styles.title}>Susun laporan</Text><Text style={styles.subtitle}>Isian tersimpan di perangkat. Anda dapat melanjutkan saat offline.</Text></View><AndroidMenuButton /></View></View>

      <View style={styles.infoStrip}><View style={styles.infoIcon}><Text style={styles.infoIconText}>i</Text></View><Text style={styles.infoText}>Daftar penerima tetap mengikuti format kantor. Isian nama, NIP, jabatan, nomor surat tugas, periode, dan kegiatan akan dimasukkan ke dokumen.</Text></View>

      <Section number="01" title="Identitas pegawai" description="Pilih identitas yang tercantum pada laporan.">
        <View style={[styles.choiceRow, compact && styles.choiceColumn]}>
          <Choice compact={compact} active={draft.identityMode === 'self'} title="Saya sendiri" subtitle="Gunakan identitas profil" onPress={() => void chooseIdentityMode('self')} />
          <Choice compact={compact} active={draft.identityMode === 'other'} title="Pegawai lain" subtitle="Isi identitas secara manual" onPress={() => void chooseIdentityMode('other')} />
        </View>
        {draft.identityMode === 'self' && <View style={styles.inlineNote}><Text style={styles.inlineNoteText}>Identitas saat ini: {draft.employeeName || 'nama belum diisi'}{draft.position ? ` · ${draft.position}` : ''}</Text><Link href="/profile" asChild><Pressable style={styles.inlineLinkTouch}><Text style={styles.inlineLink}>Ubah profil</Text></Pressable></Link></View>}
        <View style={styles.formGrid}>
          <Field label="Nama lengkap" required disabled={draft.identityMode === 'self'} value={draft.employeeName} onChangeText={(value) => update('employeeName', value)} placeholder="Nama pegawai pada laporan" hint={draft.identityMode === 'self' ? 'Mengikuti profil pegawai.' : undefined} />
          <Field label="NIP" required disabled={draft.identityMode === 'self'} value={draft.nip} onChangeText={(value) => update('nip', value)} placeholder="NIP atau -" hint={draft.identityMode === 'self' ? 'Mengikuti profil pegawai.' : 'Isi - jika NIP tidak tersedia.'} />
          <Field label="Jabatan" required disabled={draft.identityMode === 'self'} value={draft.position} onChangeText={(value) => update('position', value)} placeholder="Jabatan pegawai" hint={draft.identityMode === 'self' ? 'Mengikuti profil pegawai.' : undefined} />
        </View>
      </Section>

      <Section number="02" title="Informasi perjalanan" description="Durasi perjalanan dihitung otomatis dari tanggal mulai dan akhir.">
        <View style={styles.formGrid}>
          <Field label="Nomor surat tugas pada SPD" required value={draft.taskNumber} onChangeText={(value) => update('taskNumber', value)} placeholder="Contoh: B-1150D/15020/KP.650/2026" />
          <Field label="Tujuan perjadin" required value={draft.purpose} onChangeText={(value) => update('purpose', value)} placeholder="Contoh: Pengawasan NTP Tahun 2026" />
          <DestinationTypePicker required value={draft.villageType ?? 'desa'} onChange={(value) => update('villageType', value)} />
          <Field label={`${destinationTypeLabel(draft.villageType) || 'Nama desa/kelurahan'} tujuan`} required disabled={draft.villageType === ''} value={draft.village ?? ''} onChangeText={(value) => update('village', value)} placeholder={destinationVillagePlaceholder(draft.villageType)} />
          <Field label="Kecamatan tujuan" required value={draft.district} onChangeText={(value) => update('district', value)} placeholder="Contoh: Bangko" />
          <View style={[styles.datePair, wide && styles.datePairWide, compact && styles.pairColumn]}>
            <Field label="Tanggal mulai" required dateFormat="report" value={draft.tripStart} onChangeText={updateDateStart} isDateMarked={isCalendarDateMarked} hint="Pilih tanggal dari kalender." />
            <Field label="Tanggal akhir" required dateFormat="report" value={draft.tripEnd} onChangeText={(value) => update('tripEnd', value)} isDateMarked={isCalendarDateMarked} hint="Pilih tanggal dari kalender." />
          </View>
          <View style={styles.durationBox}><Text style={styles.durationLabel}>Lama perjalanan</Text><Text style={styles.durationValue}>{duration ? `${duration} hari` : 'Diisi otomatis'}</Text><Text style={styles.durationHint}>Dihitung termasuk tanggal mulai dan akhir.</Text></View>
          <Field label="Tahun pada judul" required value={draft.titleYear} onChangeText={(value) => { update('titleYear', value); update('titleYearEdited', true); }} placeholder="Tahun" hint="Mengikuti tahun tanggal mulai, tetap dapat diubah." />
        </View>
      </Section>

      <Section number="03" title="Rincian kegiatan" description="Tambahkan satu rincian untuk setiap kegiatan atau rentang waktu.">
        {draft.activities.map((activity, index) => <View key={activity.id} style={styles.activityCard}>
          <View style={styles.activityHead}><View style={styles.activityNumber}><Text style={styles.activityNumberText}>{String(index + 1).padStart(2, '0')}</Text></View><View style={{ flex: 1 }}><Text style={styles.activityTitle}>Kegiatan {index + 1}</Text><Text style={styles.activitySubtitle}>Tanggal dan rentang waktu dapat berbeda pada setiap kegiatan.</Text></View>{draft.activities.length > 1 && <Pressable style={styles.removeActivity} onPress={() => update('activities', draft.activities.filter((item) => item.id !== activity.id))}><Text style={styles.removeText}>Hapus</Text></Pressable>}</View>
          <View style={styles.formGrid}>
            <Field label="Tanggal kegiatan" required dateFormat="report" value={activity.date} onChangeText={(value) => updateActivity(activity.id, 'date', value)} isDateMarked={isCalendarDateMarked} hint="Pilih tanggal dari kalender." />
            <View style={[styles.timePair, wide && styles.timePairWide, compact && styles.pairColumn]}><Field label="Mulai" required timePicker value={activity.startTime} onChangeText={(value) => updateActivity(activity.id, 'startTime', value)} /><Field label="Selesai" required timePicker value={activity.endTime} onChangeText={(value) => updateActivity(activity.id, 'endTime', value)} /></View>
            <Field label="Uraian kegiatan" required value={activity.description} onChangeText={(value) => updateActivity(activity.id, 'description', value)} placeholder="Jelaskan kegiatan yang dilakukan" multiline />
            <Field label="Permasalahan" value={activity.problem} onChangeText={(value) => updateActivity(activity.id, 'problem', value)} placeholder="Kosongkan bila tidak ada; dokumen akan menampilkan -" multiline />
            <Field label="Solusi" value={activity.solution} onChangeText={(value) => updateActivity(activity.id, 'solution', value)} placeholder="Kosongkan bila tidak ada; dokumen akan menampilkan -" multiline />
          </View>
        </View>)}
        <Pressable style={styles.addActivity} onPress={() => update('activities', [...draft.activities, newActivity(draft.tripStart)])}><Text style={styles.addText}>Tambah rincian kegiatan</Text></Pressable>
      </Section>

      <Section number="04" title="Pembuatan dan tanda tangan" description="Tempat diisi manual. Identitas tanda tangan mengikuti pegawai pada laporan.">
        <View style={styles.formGrid}>
          <Field label="Tanggal pembuatan laporan" required dateFormat="report" value={draft.reportDate} onChangeText={(value) => update('reportDate', value)} isDateMarked={isCalendarDateMarked} hint="Pilih tanggal dari kalender." />
          <Field label="Tempat pembuatan laporan" required value={draft.place} onChangeText={(value) => update('place', value)} placeholder="Contoh: Bangko" hint="Diisi setiap kali membuat laporan." />
        </View>
        <View style={styles.signaturePreview}><Text style={styles.signatureLabel}>TANDA TANGAN PADA DOKUMEN</Text><Text style={styles.signatureName}>{draft.employeeName || 'Nama pegawai'}</Text><Text style={styles.signatureNip}>NIP. {draft.nip || '-'}</Text></View>
      </Section>

      <Section number="05" title="Dokumentasi pengawasan" description="Foto opsional muncul setelah penandatanganan pada ekspor PDF dan Word.">
        <View style={styles.photoToolbar}>
          <Text style={styles.photoHint}>{photos.length} dari {maxDocumentationPhotos} foto</Text>
          <Pressable accessibilityRole="button" disabled={processingPhotos || Boolean(exporting) || photos.length >= maxDocumentationPhotos} onPress={() => void chooseDocumentationPhotos()} style={[styles.photoButton, (processingPhotos || Boolean(exporting) || photos.length >= maxDocumentationPhotos) && styles.photoButtonDisabled]}>
            <Text style={styles.photoButtonText}>{processingPhotos ? 'Memproses foto…' : 'Tambah foto'}</Text>
          </Pressable>
        </View>
        {photos.length > 0 ? <View style={styles.photoGrid}>
          {photos.map((photo, index) => <View key={index} style={[styles.photoPanel, !compact && styles.photoPanelWide]}>
            <Image source={{ uri: reportPhotoUri(photo) }} style={styles.photoPreview} resizeMode="contain" accessibilityLabel={`Foto dokumentasi ${index + 1}`} />
            <View style={styles.photoActions}>
              <Text style={styles.photoHint}>Foto {index + 1}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Hapus foto ${index + 1}`} disabled={processingPhotos || Boolean(exporting)} onPress={() => {
                updatePhotos(draft.id, photos.filter((_, photoIndex) => photoIndex !== index));
                setPhotoMessage('Foto dihapus. Simpan draft untuk menyimpan perubahan.');
              }} style={[styles.photoRemoveButton, (processingPhotos || Boolean(exporting)) && styles.photoButtonDisabled]}>
                <Text style={styles.photoRemoveText}>Hapus</Text>
              </Pressable>
            </View>
          </View>)}
        </View> : null}
        {photoMessage ? <Text accessibilityLiveRegion="polite" style={styles.photoHint}>{photoMessage}</Text> : null}
      </Section>

      <View style={styles.exportCard}>
        <View style={styles.exportHeader}><View style={{ flex: 1 }}><Text style={styles.exportTitle}>Simpan dan ekspor</Text><Text style={styles.exportSubtitle}>{hasConflict ? 'Selesaikan konflik versi sebelum mengekspor.' : 'Ekspor tersedia setelah isian wajib lengkap dan ada satu rincian kegiatan.'}</Text></View><View style={[styles.readyBadge, completed && !hasConflict && styles.readyBadgeOk]}><Text style={[styles.readyBadgeText, completed && !hasConflict && styles.readyBadgeTextOk]}>{hasConflict ? 'Konflik versi' : completed ? 'Siap ekspor' : 'Belum lengkap'}</Text></View></View>
        {hasConflict && <View style={styles.missingBox}><Text style={styles.missingTitle}>Perubahan lain ditemukan</Text><Text style={styles.missingText}>Periksa versi server dan perangkat, atau simpan gabungannya. Ekspor sementara dinonaktifkan.</Text><Pressable style={styles.backButton} onPress={() => router.push('/conflicts')}><Text style={styles.backText}>Buka peninjauan konflik</Text></Pressable></View>}
        {!completed && <View style={styles.missingBox}><Text style={styles.missingTitle}>Lengkapi {missing.length} isian berikut:</Text><Text style={styles.missingText}>{missing.slice(0, 5).join(' · ')}{missing.length > 5 ? ` · dan ${missing.length - 5} lainnya` : ''}</Text></View>}
        {message ? <Text style={[styles.message, message.toLowerCase().includes('gagal') ? styles.messageError : null]}>{message}</Text> : null}
        <View style={styles.exportActions}>
          <Pressable disabled={processingPhotos} style={[styles.saveDraftButton, processingPhotos && styles.photoButtonDisabled]} onPress={() => void save()}><Text style={styles.saveDraftText}>Simpan draft</Text></Pressable>
          <Pressable disabled={!canExport} style={[styles.exportButton, (!completed || hasConflict || processingPhotos) && styles.disabledButton]} onPress={() => void doExport('pdf')}><Text style={styles.exportButtonText}>{exporting === 'pdf' ? 'Menyiapkan…' : 'Unduh PDF'}</Text></Pressable>
          <Pressable disabled={!canExport} style={[styles.exportButtonOutline, (!completed || hasConflict || processingPhotos) && styles.disabledOutline]} onPress={() => void doExport('xlsx')}><Text style={[styles.exportOutlineText, (!completed || hasConflict || processingPhotos) && styles.disabledText]}>{exporting === 'xlsx' ? 'Menyiapkan…' : 'Unduh XLSX'}</Text></Pressable>
          <Pressable disabled={!canExport} style={[styles.exportButtonOutline, (!completed || hasConflict || processingPhotos) && styles.disabledOutline]} onPress={() => void doExport('docx')}><Text style={[styles.exportOutlineText, (!completed || hasConflict || processingPhotos) && styles.disabledText]}>{exporting === 'docx' ? 'Menyiapkan…' : 'Unduh Word'}</Text></Pressable>
        </View>
      </View>
      <View style={styles.footer}><Text style={styles.footerText}>{savedAt ? `Draft tersimpan di perangkat ini pukul ${savedAt}.` : 'Simpan draft untuk menyimpan proses pengisian di perangkat ini.'}</Text></View>
    </ScrollView>
  </View>;
}

function Section(props: { number: string; title: string; description: string; children: ReactNode }) {
  const accent = props.number === '01' || props.number === '04' ? colors.accent : colors.blue;
  const accentSoft = props.number === '01' || props.number === '04' ? colors.accentSoft : colors.blueSoft;
  return <View style={[styles.section, { borderLeftColor: accent }]}><View style={styles.sectionHeader}><View style={[styles.sectionNumber, { backgroundColor: accentSoft }]}><Text style={[styles.sectionNumberText, { color: accent }]}>{props.number}</Text></View><View style={{ flex: 1 }}><Text style={styles.sectionTitle}>{props.title}</Text><Text style={styles.sectionDescription}>{props.description}</Text></View></View><View style={styles.sectionBody}>{props.children}</View></View>;
}

function Field({ label, value, onChangeText, placeholder, required, hint, multiline, dateFormat, timePicker, disabled, isDateMarked }: FieldProps) {
  return <View style={styles.field}><Text style={styles.fieldLabel}>{label}{required ? <Text style={styles.required}> *</Text> : null}</Text>{disabled ? <View style={[styles.input, styles.inputDisabled, multiline && styles.textArea]}><Text style={{ color: value ? colors.inkSoft : colors.mutedSoft, fontSize: 14 }}>{value || placeholder || ''}</Text></View> : dateFormat ? <DatePickerField value={value} onChangeText={onChangeText} accessibilityLabel={label} format={dateFormat} isDateMarked={isDateMarked} /> : timePicker ? <TimePickerField value={value} onChangeText={onChangeText} accessibilityLabel={label} /> : <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedSoft} style={[styles.input, multiline && styles.textArea]} multiline={multiline} textAlignVertical={multiline ? 'top' : 'center'} />}{hint ? <Text style={styles.hint}>{hint}</Text> : null}</View>;
}

function Choice(props: { compact: boolean; active: boolean; title: string; subtitle: string; onPress: () => void }) {
  return <Pressable onPress={props.onPress} style={[styles.choice, props.compact && styles.choiceCompact, props.active && styles.choiceActive]}><View style={[styles.radio, props.active && styles.radioActive]}>{props.active && <View style={styles.radioDot} />}</View><View style={{ flex: 1 }}><Text style={[styles.choiceTitle, props.active && styles.choiceTitleActive]}>{props.title}</Text><Text style={styles.choiceSubtitle}>{props.subtitle}</Text></View></Pressable>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page }, content: { width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 8, paddingTop: 15, paddingBottom: 45 }, wideContent: { paddingHorizontal: 17, paddingTop: 26 },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginBottom: 17, gap: 8 }, backButton: { minHeight: 44, justifyContent: 'center', paddingRight: 8 }, backText: { color: colors.blueDeep, fontSize: 13, fontWeight: '500' }, navigationBackButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 14 }, navigationBackText: { color: colors.danger, fontWeight: '500', fontSize: 13 }, saveState: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 8, backgroundColor: colors.warningSoft, borderRadius: 4 }, saveStateDone: { backgroundColor: colors.successSoft }, saveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warning }, saveDotDone: { backgroundColor: colors.accent }, saveStateText: { color: colors.muted, fontSize: 11 },
  titleBlock: { marginBottom: 18, padding: 18, backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, ...shadows.raised }, kicker: { color: colors.accentBright, fontSize: 12, fontWeight: '700', letterSpacing: 0.3 }, title: { color: colors.surface, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 5 }, subtitle: { color: '#E7EEFF', fontSize: 14, lineHeight: 20, marginTop: 5 }, infoStrip: { flexDirection: 'row', gap: 9, alignItems: 'center', backgroundColor: colors.blueSoft, borderColor: colors.blueLine, borderWidth: 1, borderRadius: 8, padding: 11, marginBottom: 15 }, infoIcon: { width: 20, height: 20, borderRadius: 7, backgroundColor: colors.blueLine, alignItems: 'center', justifyContent: 'center' }, infoIconText: { color: colors.blueDeep, fontSize: 12, fontWeight: '600' }, infoText: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 14 },
  section: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderRadius: 14, marginBottom: 14, overflow: 'hidden', ...shadows.card }, sectionHeader: { flexDirection: 'row', gap: 11, alignItems: 'center', paddingHorizontal: 15, paddingTop: 14, paddingBottom: 12, backgroundColor: colors.blueSoft, borderBottomWidth: 1, borderBottomColor: colors.blueLine }, sectionNumber: { width: 29, height: 29, borderRadius: 4, backgroundColor: colors.blueLine, alignItems: 'center', justifyContent: 'center' }, sectionNumberText: { color: colors.blueDeep, fontSize: 12, fontWeight: '700' }, sectionTitle: { color: colors.inkSoft, fontSize: 16, fontWeight: '600' }, sectionDescription: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 }, sectionBody: { borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 15, paddingTop: 14, paddingBottom: 15 },
  choiceRow: { flexDirection: 'row', gap: 9, marginBottom: 12 }, choiceColumn: { flexDirection: 'column' }, choice: { minHeight: 52, flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 10, flexDirection: 'row', gap: 9, alignItems: 'center' }, choiceCompact: { flex: 0, width: '100%' }, choiceActive: { borderColor: colors.blue, backgroundColor: colors.blueSoft }, radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }, radioActive: { borderColor: colors.blue }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue }, choiceTitle: { color: colors.muted, fontSize: 12, fontWeight: '500' }, choiceTitleActive: { color: colors.blue }, choiceSubtitle: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 }, inlineNote: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.surfaceMuted, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4, marginBottom: 11 }, inlineNoteText: { color: colors.muted, fontSize: 11, flex: 1 }, inlineLinkTouch: { minHeight: 44, justifyContent: 'center', paddingLeft: 10 }, inlineLink: { color: colors.blue, fontWeight: '500', fontSize: 11 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, field: { flexGrow: 1, flexBasis: '47%', minWidth: 180, marginBottom: 2 }, fieldLabel: { color: colors.inkSoft, fontSize: 13, fontWeight: '500', marginBottom: 6 }, required: { color: colors.danger }, input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, color: colors.inkSoft, fontSize: 14, backgroundColor: colors.surface }, inputDisabled: { backgroundColor: colors.surfaceMuted, borderColor: colors.blueLine, color: colors.ink }, textArea: { minHeight: 80, paddingTop: 9 }, hint: { color: colors.muted, fontSize: 11, marginTop: 5, lineHeight: 16 }, datePair: { flexGrow: 1, flexBasis: '100%', flexDirection: 'row', gap: 10 }, pairColumn: { flexDirection: 'column' }, datePairWide: { flexBasis: '47%' }, durationBox: { minWidth: 180, flexGrow: 1, flexBasis: '47%', borderWidth: 1, borderColor: colors.blueLine, borderRadius: 9, backgroundColor: colors.blueSoft, padding: 10, justifyContent: 'center' }, durationLabel: { color: colors.muted, fontSize: 10, fontWeight: '500' }, durationValue: { color: colors.blueDeep, fontSize: 13, fontWeight: '600', marginTop: 3 }, durationHint: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 },
  activityCard: { borderWidth: 2, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.blueLine, borderRadius: 12, padding: 14, marginBottom: 12, backgroundColor: colors.surface, ...shadows.card }, activityHead: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 11 }, activityNumber: { width: 27, height: 27, borderRadius: 4, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' }, activityNumberText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' }, activityTitle: { color: colors.inkSoft, fontSize: 12, fontWeight: '500' }, activitySubtitle: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 }, removeActivity: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }, removeText: { color: colors.danger, fontSize: 11, fontWeight: '500' }, timePair: { flexDirection: 'row', gap: 8, flexGrow: 1, flexBasis: '100%' }, timePairWide: { flexBasis: '47%' }, addActivity: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderColor: colors.accent }, addText: { color: colors.accent, fontSize: 14, fontWeight: '500' },
  signaturePreview: { marginTop: 13, backgroundColor: colors.surfaceMuted, borderRadius: 8, padding: 11 }, signatureLabel: { color: colors.mutedSoft, fontSize: 10, fontWeight: '600', letterSpacing: 0.7 }, signatureName: { color: colors.inkSoft, fontSize: 12, fontWeight: '500', marginTop: 6 }, signatureNip: { color: colors.mutedSoft, fontSize: 11, marginTop: 3 },
  photoToolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoPanel: { width: '100%', borderWidth: 1.5, borderColor: colors.blueLine, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface },
  photoPanelWide: { width: '48%' },
  photoPreview: { width: '100%', height: 160, backgroundColor: colors.surfaceMuted },
  photoActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12 },
  photoHint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  photoButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 8, borderWidth: 1.5, borderColor: colors.blue, backgroundColor: colors.blueSoft, paddingHorizontal: 14 },
  photoButtonDisabled: { opacity: 0.6 },
  photoButtonText: { color: colors.blueDeep, fontSize: 12, fontWeight: '600' },
  photoRemoveButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  photoRemoveText: { color: colors.danger, fontSize: 12, fontWeight: '500' },
  exportCard: { backgroundColor: colors.accentSoft, borderWidth: 2, borderColor: colors.accentSoft, borderLeftWidth: 4, borderLeftColor: colors.accent, borderRadius: 14, padding: 18, marginTop: 1, ...shadows.card }, exportHeader: { flexDirection: 'row', gap: 9, alignItems: 'center' }, exportTitle: { color: colors.ink, fontSize: 17, fontWeight: '500' }, exportSubtitle: { color: colors.inkSoft, fontSize: 13, lineHeight: 18, marginTop: 4 }, readyBadge: { backgroundColor: colors.warningSoft, paddingVertical: 6, paddingHorizontal: 9, borderRadius: 4 }, readyBadgeOk: { backgroundColor: colors.successSoft }, readyBadgeText: { color: colors.warning, fontWeight: '500', fontSize: 10 }, readyBadgeTextOk: { color: colors.success }, missingBox: { backgroundColor: colors.warningSoft, borderRadius: 9, padding: 10, marginTop: 12 }, missingTitle: { color: colors.warning, fontSize: 11, fontWeight: '500' }, missingText: { color: colors.warning, fontSize: 10, marginTop: 4, lineHeight: 14 }, message: { color: colors.success, fontSize: 11, marginTop: 10 }, messageError: { color: colors.danger }, exportActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }, saveDraftButton: { minHeight: 44, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: colors.blueLine, paddingHorizontal: 13 }, saveDraftText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, exportButton: { minHeight: 44, justifyContent: 'center', borderRadius: 9, backgroundColor: colors.accent, paddingHorizontal: 16 }, exportButtonText: { color: colors.surface, fontSize: 12, fontWeight: '500' }, exportButtonOutline: { minHeight: 44, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: colors.blue, paddingHorizontal: 16 }, exportOutlineText: { color: colors.blueDeep, fontSize: 12, fontWeight: '500' }, disabledButton: { backgroundColor: colors.line }, disabledOutline: { borderColor: colors.line }, disabledText: { color: colors.mutedSoft }, footer: { alignItems: 'center', paddingTop: 14 }, footerText: { color: colors.mutedSoft, fontSize: 11 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }, loadingText: { color: colors.muted, fontSize: 12 }
});

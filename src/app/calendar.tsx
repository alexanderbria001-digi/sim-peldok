import { useCallback, useMemo, useState, type ComponentProps } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText as Text, AppTextInput as TextInput } from '../components/app-text';
import { BrandMark } from '../components/brand';
import { DestinationTypePicker } from '../components/destination-type-picker';
import { AndroidMenuButton } from '../components/android-navigation';
import { colors, shadows } from '../lib/theme';
import { calendarDateFromKey, calendarDateKey, calendarDateLabel, calendarDocumentLabel, calendarDocumentShortLabel, reportActivityHasDate, reportCoversDate, reportDateFromCalendarKey, type CalendarDocumentType, type CalendarEntry, type CalendarEvent } from '../lib/calendar';
import { getCalendarEntries, getDrafts, getProfile, saveCalendarEntry, saveDraft } from '../lib/local/sqlite';
import { destinationTypeLabel, destinationVillagePlaceholder, newActivity, newReport, type DestinationType, type ReportDraft } from '../lib/report';
import { useSession } from '../lib/session';
import { synchronizeCalendarEntries, synchronizeDrafts } from '../lib/sync';

const weekDays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const monthFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });

function typeColor(type: CalendarDocumentType) {
  if (type === 'perjadin') return colors.accent;
  if (type === 'sk') return colors.blue;
  return colors.warning;
}

function typeSoftColor(type: CalendarDocumentType) {
  if (type === 'perjadin') return colors.accentSoft;
  if (type === 'sk') return colors.blueSoft;
  return colors.warningSoft;
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createMonthDays(month: Date): ({ key: string; date: number } | null)[] {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const offset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const length = new Date(year, monthIndex + 1, 0).getDate();
  return [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length }, (_, index) => {
      const date = index + 1;
      return { key: calendarDateKey(new Date(year, monthIndex, date)), date };
    }),
  ];
}

function buildEvents(drafts: ReportDraft[], entries: CalendarEntry[], keys: string[]) {
  const eventMap = new Map<string, CalendarEvent[]>();
  const draftById = new Map(drafts.map((draft) => [draft.id, draft]));
  const add = (event: CalendarEvent) => eventMap.set(event.date, [...(eventMap.get(event.date) ?? []), event]);

  entries.filter((entry) => !entry.deleted && entry.documentType === 'perjadin').forEach((entry) => {
    const linkedDraft = entry.draftId ? draftById.get(entry.draftId) : undefined;
    if (!linkedDraft || linkedDraft.identityMode !== 'self') return;
    const destination = [entry.village && `${destinationTypeLabel(entry.villageType) || 'Desa'} ${entry.village}`, entry.district && `Kecamatan ${entry.district}`].filter(Boolean).join(' · ');
    const detail = linkedDraft
      ? ['Draft tersedia di Ruang kerja', destination || `Pegawai: ${linkedDraft.employeeName || 'belum diisi'}`].join(' · ')
      : destination || `Rencana ${calendarDocumentLabel(entry.documentType)}`;
    add({
      id: `plan:${entry.id}`,
      date: entry.date,
      documentType: entry.documentType,
      title: entry.note,
      detail,
      draftId: entry.draftId ?? undefined,
      isPlan: true,
    });
  });

  drafts.filter((draft) => draft.identityMode === 'self').forEach((draft) => {
    const keysWithDraft = keys.filter((key) => reportCoversDate(draft.tripStart, draft.tripEnd, key) || reportActivityHasDate(draft.activities, key));
    keysWithDraft.forEach((key) => {
      const replacedByPlan = entries.some((entry) => !entry.deleted && entry.documentType === 'perjadin' && entry.date === key && entry.draftId === draft.id);
      if (replacedByPlan) return;
      const destination = [draft.village && `${destinationTypeLabel(draft.villageType) || 'Desa'} ${draft.village}`, draft.district && `Kecamatan ${draft.district}`].filter(Boolean).join(' · ');
      const title = draft.purpose.trim() || draft.employeeName.trim() || 'Perjalanan dinas';
      add({
        id: `draft:${draft.id}:${key}`,
        date: key,
        documentType: 'perjadin',
        title,
        detail: [draft.employeeName && `Pegawai: ${draft.employeeName}`, destination].filter(Boolean).join(' · ') || 'Draft laporan perjalanan dinas',
        draftId: draft.id,
        isPlan: false,
      });
    });
  });

  eventMap.forEach((events) => events.sort((left, right) => Number(right.isPlan) - Number(left.isPlan) || left.title.localeCompare(right.title, 'id')));
  return eventMap;
}

export default function CalendarScreen() {
  const database = useSQLiteContext();
  const session = useSession();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 1000;
  const compact = width < 430;
  const today = new Date();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => calendarDateKey(today));
  const [entries, setEntries] = useState<CalendarEntry[]>([]);
  const [drafts, setDrafts] = useState<ReportDraft[]>([]);
  const [profile, setProfile] = useState({ name: '', nip: '', position: '' });
  const [note, setNote] = useState('');
  const [village, setVillage] = useState('');
  const [villageType, setVillageType] = useState<DestinationType | ''>('');
  const [district, setDistrict] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState('');
  const [syncMessage, setSyncMessage] = useState('Menampilkan data perangkat ini');
  const [message, setMessage] = useState('');

  const days = useMemo(() => createMonthDays(month), [month]);
  const keys = useMemo(() => days.flatMap((item) => item ? [item.key] : []), [days]);
  const eventMap = useMemo(() => buildEvents(drafts, entries, keys), [drafts, entries, keys]);
  const selectedEvents = eventMap.get(selectedDate) ?? [];
  const entriesForSelectedDate = entries.filter((entry) => !entry.deleted && entry.documentType === 'perjadin' && entry.date === selectedDate);
  const isToday = selectedDate === calendarDateKey(today);

  const loadLocal = useCallback(async () => {
    const ownerId = session.user?.id;
    if (!ownerId) {
      setEntries([]);
      setDrafts([]);
      setProfile(await getProfile(database));
      return;
    }
    const [nextEntries, nextDrafts, nextProfile] = await Promise.all([
      getCalendarEntries(database, ownerId),
      getDrafts(database, ownerId),
      getProfile(database),
    ]);
    setEntries(nextEntries);
    setDrafts(nextDrafts);
    setProfile(nextProfile);
  }, [database, session.user?.id]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await loadLocal();
    } catch {
      setSyncMessage('Agenda lokal belum dapat dibuka');
      return;
    } finally {
      setLoading(false);
    }
    if (!session.user) { setSyncMessage('Tersimpan pada perangkat'); return; }
    try {
      await synchronizeDrafts(database, session.user);
      await synchronizeCalendarEntries(database, session.user);
      setSyncMessage('Tersinkron ke akun');
    } catch { setSyncMessage('Offline · perubahan tersimpan di perangkat'); }
    try { await loadLocal(); } catch { setSyncMessage('Agenda lokal belum dapat diperbarui'); }
  }, [database, loadLocal, session.user]);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const changeMonth = (delta: -1 | 1) => {
    const nextMonth = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    const selected = calendarDateFromKey(selectedDate);
    const selectedDay = Math.min(selected?.getDate() ?? 1, new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate());
    setMonth(nextMonth);
    setSelectedDate(calendarDateKey(new Date(nextMonth.getFullYear(), nextMonth.getMonth(), selectedDay)));
  };

  const selectDate = (key: string) => {
    setSelectedDate(key);
    setMessage('');
  };

  const submitPlan = async () => {
    if (saving || !note.trim()) {
      if (!note.trim()) setMessage('Tulis catatan atau nama rencana terlebih dahulu.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const now = new Date().toISOString();
      const date = reportDateFromCalendarKey(selectedDate);
      const newDraft = newReport(profile);
      const report: ReportDraft = {
        ...newDraft,
        purpose: note.trim(),
        village: village.trim(),
        villageType,
        district: district.trim() || newDraft.district,
        tripStart: date,
        tripEnd: date,
        titleYear: String(calendarDateFromKey(selectedDate)?.getFullYear() ?? new Date().getFullYear()),
        titleYearEdited: false,
        activities: [newActivity(date)],
        updatedAt: now,
      };
      const savedDraft = await saveDraft(database, report, { ownerUserId: session.user?.id });

      const entry: CalendarEntry = {
        id: makeId(),
        ownerUserId: session.user?.id ?? null,
        date: selectedDate,
        documentType: 'perjadin',
        note: note.trim(),
        draftId: savedDraft.id,
        village: village.trim(),
        villageType: villageType || undefined,
        district: district.trim(),
        createdAt: now,
        updatedAt: now,
        deleted: false,
      };
      await saveCalendarEntry(database, entry);
      setEntries(await getCalendarEntries(database, session.user?.id));
      setDrafts(await getDrafts(database, session.user?.id));
      setNote('');
      setVillage('');
      setVillageType('');
      setDistrict('');
      setMessage('Rencana tersimpan dan draft Perjadin ditambahkan ke Ruang kerja.');

      if (session.user) {
        try {
          await synchronizeDrafts(database, session.user);
          await synchronizeCalendarEntries(database, session.user);
          setSyncMessage('Tersinkron ke akun');
        } catch {
          setSyncMessage('Offline · perubahan tersimpan di perangkat');
        }
        await loadLocal();
      }
    } catch (error) {
      setMessage(`Rencana belum tersimpan. ${error instanceof Error ? error.message : 'Coba kembali.'}`);
    } finally {
      setSaving(false);
    }
  };

  const removePlan = async (entry: CalendarEntry) => {
    setRemovingId(entry.id);
    const deleted = await saveCalendarEntry(database, { ...entry, deleted: true });
    setEntries((current) => current.map((item) => item.id === entry.id ? deleted : item));
    if (session.user) {
      try {
        await synchronizeCalendarEntries(database, session.user);
        setSyncMessage('Tersinkron ke akun');
      } catch {
        setSyncMessage('Offline · perubahan tersimpan di perangkat');
      }
    }
    setRemovingId('');
  };

  const confirmRemovePlan = (entry: CalendarEntry) => {
    const messageText = entry.draftId
      ? 'Catatan rencana akan dikeluarkan dari kalender. Draft laporan tetap tersimpan di Ruang kerja dan tanggal perjadin tetap muncul.'
      : 'Catatan rencana ini akan dikeluarkan dari kalender.';
    if (Platform.OS === 'web') {
      if (globalThis.confirm(messageText)) void removePlan(entry);
      return;
    }
    Alert.alert('Hapus catatan kalender?', messageText, [
      { text: 'Batal', style: 'cancel' },
      { text: 'Hapus catatan', style: 'destructive', onPress: () => void removePlan(entry) },
    ]);
  };

  return <View style={styles.page}>
    <ScrollView contentContainerStyle={[styles.content, compact && styles.contentCompact]}>
      <View style={styles.topbar}>
        <View style={styles.titleCopy}>
          <View style={styles.brandLine}><BrandMark size={24} /><Text style={styles.brand}>SIMPEL-DOK</Text><Text style={styles.brandContext}>PERENCANAAN KANTOR</Text></View>
          <Text style={styles.kicker}>DOKUMEN & KEGIATAN</Text>
          <Text style={styles.title}>Kalender</Text>
          <Text style={styles.subtitle}>Tanggal perjalanan dari draft dan catatan rencana dalam satu agenda.</Text>
        </View>
        <View style={styles.topActions}>
          <Text style={styles.syncLabel}>{syncMessage}</Text>
          <FocusablePressable disabled={saving} accessibilityRole="button" accessibilityLabel="Sinkronkan kalender" onPress={() => void refresh()} style={styles.syncButton}><Text style={styles.syncButtonText}>Sinkronkan</Text></FocusablePressable>
          <FocusablePressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.backButton}><Text style={styles.backText}>← Beranda</Text></FocusablePressable>
          <AndroidMenuButton />
        </View>
      </View>

      {loading && <View style={styles.loadingBanner}><ActivityIndicator size="small" color={colors.blue} /><Text style={styles.loadingText}>Memuat agenda tersimpan…</Text></View>}

      <View style={[styles.columns, wide && styles.columnsWide]}>
        <View style={[styles.calendarPanel, wide && styles.calendarPanelWide, compact && styles.calendarPanelCompact]}>
          <View style={styles.monthHeader}>
            <View><Text style={styles.panelKicker}>KALENDER BULANAN</Text><Text style={styles.monthTitle}>{monthFormat.format(month)}</Text></View>
            <View style={styles.monthControls}>
              <FocusablePressable accessibilityRole="button" accessibilityLabel="Bulan sebelumnya" onPress={() => changeMonth(-1)} style={styles.monthButton}><Text style={styles.monthButtonText}>←</Text></FocusablePressable>
              <FocusablePressable accessibilityRole="button" accessibilityLabel="Bulan berikutnya" onPress={() => changeMonth(1)} style={styles.monthButton}><Text style={styles.monthButtonText}>→</Text></FocusablePressable>
            </View>
          </View>

          <View style={styles.weekRow}>{weekDays.map((day) => <Text key={day} style={styles.weekDay}>{day}</Text>)}</View>
          <View style={styles.dayGrid}>
            {days.map((item, index) => {
              if (!item) return <View key={`blank-${index}`} style={styles.dayCellBlank} />;
              const events = eventMap.get(item.key) ?? [];
              const types = [...new Set(events.map((event) => event.documentType))];
              const selected = item.key === selectedDate;
              const current = item.key === calendarDateKey(today);
              return <FocusablePressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={`${calendarDateLabel(item.key)}, ${events.length} agenda`}
                accessibilityState={{ selected }}
                onPress={() => selectDate(item.key)}
                style={[styles.dayCell, selected && styles.dayCellSelected, current && styles.dayCellToday]}
              >
                <Text style={[styles.dayNumber, selected && styles.dayNumberSelected, current && !selected && styles.dayNumberToday]}>{item.date}</Text>
                <View style={styles.dayMarkers}>
                  {types.slice(0, 3).map((type) => <View key={type} style={[styles.dayMarker, { backgroundColor: typeColor(type) }]} />)}
                  {events.length > 3 && <Text style={styles.moreMarker}>+{events.length - 3}</Text>}
                </View>
              </FocusablePressable>;
            })}
          </View>

          <View style={styles.legend}>
            <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: colors.accent }]} /><Text style={styles.legendText}>Perjalanan dinas</Text></View>
          </View>
        </View>

        <View style={[styles.agendaPanel, wide && styles.agendaPanelWide]}>
          <View style={styles.agendaHeader}>
            <View><Text style={styles.agendaKicker}>AGENDA TANGGAL</Text><Text style={styles.agendaDate}>{calendarDateLabel(selectedDate)}</Text></View>
            {isToday && <View style={styles.todayBadge}><Text style={styles.todayBadgeText}>HARI INI</Text></View>}
          </View>

          {selectedEvents.length === 0
            ? <View style={styles.emptyAgenda}><View style={styles.emptyLine} /><Text style={styles.emptyTitle}>Belum ada agenda</Text><Text style={styles.emptyText}>Tambahkan catatan rencana atau pilih tanggal lain.</Text></View>
            : <View style={styles.eventList}>{selectedEvents.map((event) => <CalendarEventRow
              key={event.id}
              event={event}
              onOpen={() => event.draftId && router.push(`/report/${event.draftId}`)}
              onDelete={event.isPlan ? () => {
                const entry = entriesForSelectedDate.find((item) => `plan:${item.id}` === event.id);
                if (entry) confirmRemovePlan(entry);
              } : undefined}
              removing={Boolean(entriesForSelectedDate.find((entry) => `plan:${entry.id}` === event.id && removingId === entry.id))}
            />)}</View>}

          <View style={styles.planForm}>
            <View style={styles.formHeading}><View><Text style={styles.formTitle}>Catat rencana Perjadin</Text><Text style={styles.formHint}>Rencana ini membuat draft laporan</Text></View><Text style={styles.formDate}>{calendarDateLabel(selectedDate, { day: 'numeric', month: 'short' })}</Text></View>
            <Text style={styles.formLabel}>Catatan / nama rencana</Text>
            <TextInput accessibilityLabel="Catatan atau nama rencana" value={note} onChangeText={(value) => { setNote(value); setMessage(''); }} placeholder="Contoh: Pendataan dan pengawasan lapangan" placeholderTextColor={colors.muted} multiline textAlignVertical="top" style={styles.noteInput} />
            <Text style={styles.locationHint}>Tujuan dapat dilengkapi sekarang atau nanti di Ruang kerja.</Text>
            <DestinationTypePicker value={villageType} onChange={setVillageType} />
            <View style={styles.destinationFields}>
              <View style={styles.destinationField}><Text style={styles.formLabel}>{destinationTypeLabel(villageType) || 'Desa/kelurahan'} tujuan</Text><TextInput accessibilityLabel={`${destinationTypeLabel(villageType) || 'Desa atau kelurahan'} tujuan`} editable={Boolean(villageType)} value={village} onChangeText={setVillage} placeholder={destinationVillagePlaceholder(villageType)} placeholderTextColor={colors.muted} style={[styles.input, !villageType && styles.inputDisabled]} /></View>
              <View style={styles.destinationField}><Text style={styles.formLabel}>Kecamatan</Text><TextInput accessibilityLabel="Kecamatan tujuan" value={district} onChangeText={setDistrict} placeholder="Contoh: Bangko" placeholderTextColor={colors.muted} style={styles.input} /></View>
            </View>
            {message ? <Text style={[styles.feedback, message.includes('belum tersimpan') && styles.feedbackError]}>{message}</Text> : null}
            <FocusablePressable accessibilityRole="button" accessibilityLabel="Simpan rencana dan buat draft Perjadin" disabled={saving || !note.trim()} onPress={() => void submitPlan()} style={[styles.submitButton, (saving || !note.trim()) && styles.submitButtonDisabled, { backgroundColor: colors.accent }]}>
              <Text style={styles.submitButtonText}>{saving ? 'Menyimpan…' : 'Simpan rencana & buat draft'}</Text>
            </FocusablePressable>
          </View>
        </View>
      </View>
    </ScrollView>
  </View>;
}

function FocusablePressable(props: ComponentProps<typeof Pressable>) {
  const [focused, setFocused] = useState(false);
  const { style, onFocus, onBlur, ...rest } = props;
  return <Pressable
    {...rest}
    focusable
    onFocus={(event) => { setFocused(true); onFocus?.(event); }}
    onBlur={(event) => { setFocused(false); onBlur?.(event); }}
    style={(state) => [typeof style === 'function' ? style(state) : style, focused && styles.focusedControl, state.pressed && styles.pressedControl]}
  />;
}

function CalendarEventRow({ event, onOpen, onDelete, removing }: { event: CalendarEvent; onOpen: () => void; onDelete?: () => void; removing: boolean }) {
  const content = <View style={[styles.eventRow, { borderLeftColor: typeColor(event.documentType) }]}>
    <View style={styles.eventTopline}><View style={[styles.eventType, { backgroundColor: typeSoftColor(event.documentType) }]}><Text style={[styles.eventTypeText, { color: typeColor(event.documentType) }]}>{calendarDocumentShortLabel(event.documentType)}</Text></View><Text style={styles.eventStatus}>{event.isPlan ? 'RENCANA' : 'DARI DRAFT'}</Text></View>
    <Text style={styles.eventTitle}>{event.title || calendarDocumentLabel(event.documentType)}</Text>
    {event.detail ? <Text style={styles.eventDetail}>{event.detail}</Text> : null}
    {event.draftId && <Text style={styles.openDraftText}>Buka draft laporan →</Text>}
    {onDelete && <FocusablePressable accessibilityRole="button" accessibilityLabel={`Hapus catatan ${event.title}`} onPress={(e) => { e.stopPropagation(); onDelete(); }} disabled={removing} style={styles.deletePlan}><Text style={styles.deletePlanText}>{removing ? 'Menghapus…' : 'Hapus catatan'}</Text></FocusablePressable>}
  </View>;

  return event.draftId
    ? <FocusablePressable accessibilityRole="button" accessibilityLabel={`Buka draft ${event.title}`} onPress={onOpen}>{content}</FocusablePressable>
    : content;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  content: { width: '100%', maxWidth: 1360, alignSelf: 'center', paddingHorizontal: 14, paddingTop: 18, paddingBottom: 48 }, contentCompact: { paddingHorizontal: 4 }, loadingBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12, borderWidth: 1, borderColor: colors.blueLine, backgroundColor: colors.blueSoft }, loadingText: { color: colors.blueDeep, fontSize: 11 }, focusedControl: { borderColor: colors.blueDeep, borderWidth: 2 }, pressedControl: { opacity: 0.84 },
  topbar: { backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 18, ...shadows.raised, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 },
  titleCopy: { flex: 1, minWidth: 240 }, brandLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }, brand: { color: colors.surface, fontSize: 13, fontWeight: '700', letterSpacing: 1.1 }, brandContext: { color: '#DCE8FF', fontSize: 10, letterSpacing: 0.8, marginLeft: 5 }, kicker: { color: colors.accentBright, fontSize: 11, fontWeight: '700', letterSpacing: 1.1 }, title: { color: colors.surface, fontSize: 27, lineHeight: 34, fontWeight: '700', marginTop: 3 }, subtitle: { color: '#E7EEFF', fontSize: 13, lineHeight: 19, marginTop: 4 },
  topActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }, syncLabel: { color: '#E7EEFF', fontSize: 11 }, syncButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1.5, borderColor: colors.surface, borderRadius: 9, backgroundColor: colors.surface }, syncButtonText: { color: colors.blueDeep, fontSize: 12, fontWeight: '600' }, backButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1.5, borderColor: colors.surface, borderRadius: 9, backgroundColor: colors.surface }, backText: { color: colors.inkSoft, fontSize: 12, fontWeight: '600' },
  columns: { flexDirection: 'column', gap: 14 }, columnsWide: { flexDirection: 'row', alignItems: 'flex-start' }, calendarPanel: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 14, padding: 16, ...shadows.card }, calendarPanelWide: { flex: 1.08, minWidth: 0 }, calendarPanelCompact: { paddingHorizontal: 0 }, agendaPanel: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 14, padding: 16, ...shadows.card }, agendaPanelWide: { flex: 0.92, minWidth: 320 },
  monthHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15, marginHorizontal: 0, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.blueSoft }, panelKicker: { color: colors.blueDeep, fontSize: 10, fontWeight: '700', letterSpacing: 0.9 }, agendaKicker: { color: colors.accentBright, fontSize: 10, fontWeight: '700', letterSpacing: 0.9 }, monthTitle: { color: colors.ink, fontSize: 20, fontWeight: '600', textTransform: 'capitalize', marginTop: 4 }, monthControls: { flexDirection: 'row', gap: 6 }, monthButton: { minWidth: 44, minHeight: 44, borderWidth: 1.5, borderColor: colors.line, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }, monthButtonText: { color: colors.blueDeep, fontSize: 18 },
  weekRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.line, paddingBottom: 8 }, weekDay: { flex: 1, color: colors.muted, fontSize: 10, fontWeight: '600', textAlign: 'center' }, dayGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: 5 }, dayCellBlank: { flexBasis: `${100 / 7}%`, minHeight: 49 }, dayCell: { flexBasis: `${100 / 7}%`, minHeight: 49, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent', paddingVertical: 4 }, dayCellSelected: { backgroundColor: colors.blueSoft, borderColor: colors.blue, borderRadius: 9 }, dayCellToday: { borderColor: colors.accent }, dayNumber: { color: colors.inkSoft, fontSize: 12, fontWeight: '500' }, dayNumberSelected: { color: colors.blueDeep, fontWeight: '600' }, dayNumberToday: { color: colors.accent, fontWeight: '600' }, dayMarkers: { minHeight: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, marginTop: 2 }, dayMarker: { width: 5, height: 5, borderRadius: 3 }, moreMarker: { color: colors.muted, fontSize: 8 },
  legend: { borderTopWidth: 1, borderColor: colors.line, marginTop: 9, paddingTop: 11, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 }, legendDot: { width: 7, height: 7, borderRadius: 4 }, legendText: { color: colors.muted, fontSize: 10 },
  agendaHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: 12, marginBottom: 5, backgroundColor: colors.blueDeep, borderLeftWidth: 4, borderLeftColor: colors.accentBright, borderRadius: 10 }, agendaDate: { color: colors.surface, fontSize: 18, fontWeight: '700', marginTop: 4 }, todayBadge: { backgroundColor: colors.accentBright, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 }, todayBadgeText: { color: colors.blueDeep, fontSize: 9, fontWeight: '600', letterSpacing: 0.6 },
  emptyAgenda: { minHeight: 110, justifyContent: 'center', alignItems: 'flex-start', paddingVertical: 15 }, emptyLine: { width: 35, height: 3, backgroundColor: colors.blue, marginBottom: 11 }, emptyTitle: { color: colors.inkSoft, fontSize: 14, fontWeight: '500' }, emptyText: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 4 }, eventList: { gap: 8, paddingTop: 10, paddingBottom: 12 }, eventRow: { borderWidth: 1.5, borderColor: colors.line, borderLeftWidth: 4, borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 12, ...shadows.card }, eventTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, eventType: { paddingHorizontal: 7, paddingVertical: 4 }, eventTypeText: { fontSize: 9, fontWeight: '600', letterSpacing: 0.5 }, eventStatus: { color: colors.muted, fontSize: 8, fontWeight: '600', letterSpacing: 0.5 }, eventTitle: { color: colors.inkSoft, fontSize: 13, lineHeight: 18, fontWeight: '500', marginTop: 7 }, eventDetail: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 4 }, openDraftText: { color: colors.blueDeep, fontSize: 10, fontWeight: '500', marginTop: 7 }, deletePlan: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingRight: 8, marginTop: 3 }, deletePlanText: { color: colors.danger, fontSize: 10, fontWeight: '500' },
  planForm: { borderTopWidth: 2, borderColor: colors.blueLine, paddingTop: 13, marginTop: 5 }, formHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, formTitle: { color: colors.ink, fontSize: 15, fontWeight: '500' }, formHint: { color: colors.muted, fontSize: 10, lineHeight: 14, marginTop: 2 }, formDate: { color: colors.blueDeep, fontSize: 10, fontWeight: '500' }, formLabel: { color: colors.inkSoft, fontSize: 11, fontWeight: '500', marginBottom: 5 }, typeOptions: { flexDirection: 'row', gap: 6, marginBottom: 12 }, typeOption: { minHeight: 44, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 4 }, typeDot: { width: 6, height: 6, borderRadius: 4 }, typeOptionText: { color: colors.muted, fontSize: 9, fontWeight: '600', letterSpacing: 0.25 }, noteInput: { minHeight: 76, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 9, color: colors.inkSoft, backgroundColor: colors.surface, fontSize: 12, marginBottom: 10 }, locationHint: { color: colors.muted, fontSize: 10, lineHeight: 14, marginBottom: 9 }, destinationFields: { flexDirection: 'row', gap: 8, marginBottom: 7 }, destinationField: { flex: 1, minWidth: 0 }, input: { minHeight: 44, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 9, color: colors.inkSoft, fontSize: 11 }, inputDisabled: { backgroundColor: colors.surfaceMuted, color: colors.mutedSoft }, feedback: { color: colors.success, fontSize: 11, lineHeight: 15, marginTop: 4, marginBottom: 8 }, feedbackError: { color: colors.danger }, submitButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, borderRadius: 10, marginTop: 5, ...shadows.card }, submitButtonDisabled: { opacity: 0.5 }, submitButtonText: { color: colors.surface, fontSize: 12, fontWeight: '500', textAlign: 'center' }, upcomingHint: { color: colors.muted, fontSize: 10, lineHeight: 14, marginTop: 7 },
});


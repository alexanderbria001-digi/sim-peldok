import { InteractivePressable as Pressable } from '../../components/interactive-pressable';
import { colors, glassSurface, pageBackground, shadows } from '../../lib/theme';
import { useCallback, useState } from 'react';
import { Link, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from '../../components/app-text';
import { PageHeader } from '../../components/ui';
import { useToast } from '../../components/toast';
import { DatePickerField } from '../../components/date-picker-field';
import { deleteHoliday, ensureHolidaySeed, firebaseErrorMessage, listHolidays, saveHoliday } from '../../lib/cloud';
import { useSession } from '../../lib/session';

type Holiday = { date: string; name: string; kind: string; source: string; updated_at?: string };

export default function AdminHolidaysScreen() {
  const session = useSession(); const [year, setYear] = useState(String(new Date().getFullYear())); const [holidays, setHolidays] = useState<Holiday[]>([]);
  const { width } = useWindowDimensions();
  const smallPhone = width < 380;
  const showToast = useToast();
  const [date, setDate] = useState(''); const [name, setName] = useState(''); const [kind, setKind] = useState<'national' | 'closure'>('national');
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    if (!/^\d{4}$/.test(year)) { setMessage('Masukkan tahun 4 digit.'); setLoading(false); return; }
    try {
      if (session.user) await ensureHolidaySeed(session.user);
      const result = await listHolidays(Number(year)); setHolidays(result.holidays); setMessage(result.seedSource);
    }
    catch (error) { setMessage(firebaseErrorMessage(error)); }
    finally { setLoading(false); }
  }, [session.user, year]);
  useFocusEffect(useCallback(() => { setLoading(true); void refresh(); }, [refresh]));
  const add = async () => {
    if (!session.user) return;
    setBusy(true);
    try { await saveHoliday({ date, name, kind }, session.user); setDate(''); setName(''); setMessage(''); showToast('Kalender hari kerja berhasil diperbarui.'); await refresh(); }
    catch (error) { const message = firebaseErrorMessage(error); setMessage(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  };
  const remove = async (item: Holiday) => {
    if (!session.user) return;
    setBusy(true);
    try { await deleteHoliday(item.date, session.user); setMessage(''); showToast('Hari libur dihapus. Tenggat draft akan dihitung ulang pada sinkronisasi berikutnya.'); await refresh(); }
    catch (error) { const message = firebaseErrorMessage(error); setMessage(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  };
  return <ScrollView style={Platform.OS === 'web' ? { backgroundColor: colors.page, ...pageBackground } : undefined} contentContainerStyle={[styles.page, smallPhone && styles.pageSmallPhone]}>
    <Link href="/admin" asChild><Pressable style={styles.back}><Text style={styles.backText}>← Kembali ke ruang admin</Text></Pressable></Link>
    <PageHeader eyebrow="KALENDER KERJA" title="Hari libur dan tenggat draft" description="Tenggat tiga hari kerja melewati Sabtu, Minggu, dan tanggal dalam kalender ini. Tanggal kalender nasional awal mengikuti SKB resmi; admin dapat menambahkan atau mengoreksi tanggal."  />
    {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
    <View style={[styles.card, styles.yearCard, smallPhone && styles.cardSmallPhone]}><Text style={styles.sectionTitle}>Tahun kalender</Text><View style={styles.yearRow}><TextInput value={year} onChangeText={setYear} keyboardType="number-pad" maxLength={4} style={styles.yearInput} /><Pressable onPress={() => { setLoading(true); void refresh(); }} style={styles.button}><Text style={styles.buttonText}>Tampilkan</Text></Pressable></View></View>
    <View style={[styles.card, styles.addCard, smallPhone && styles.cardSmallPhone]}><Text style={styles.sectionTitle}>Tambahkan hari non-kerja</Text><Text style={styles.hint}>Pilih tanggal pada kalender. “Libur nasional” sudah terpasang dari kalender resmi; “Penutupan kantor” menandai hari lain kantor tidak beroperasi.</Text>
      <View style={styles.kindRow}><Pressable onPress={() => setKind('national')} style={[styles.kindOption, kind === 'national' && styles.kindActive]}><Text style={[styles.kindText, kind === 'national' && styles.kindTextActive]}>Libur nasional</Text></Pressable><Pressable onPress={() => setKind('closure')} style={[styles.kindOption, kind === 'closure' && styles.kindActive]}><Text style={[styles.kindText, kind === 'closure' && styles.kindTextActive]}>Penutupan kantor</Text></Pressable></View>
      <View style={styles.formRow}><View style={styles.dateFieldWrap}><Text style={styles.formLabel}>Tanggal</Text><DatePickerField value={date} onChangeText={setDate} accessibilityLabel="Tanggal hari non-kerja" format="iso" /></View><View style={styles.nameFieldWrap}><Text style={styles.formLabel}>Nama hari non-kerja</Text><TextInput value={name} onChangeText={setName} placeholder="Contoh: Libur bersama" style={styles.formInput} /></View></View>
      <Pressable disabled={busy || !date || !name} onPress={() => void add()} style={[styles.button, (busy || !date || !name) && styles.disabled]}><Text style={styles.buttonText}>{busy ? 'Menyimpan…' : 'Simpan kalender'}</Text></Pressable>
    </View>
    <View style={[styles.card, styles.holidayListCard, smallPhone && styles.cardSmallPhone]}><Text style={styles.sectionTitle}>Tanggal tercatat · {holidays.length}</Text>
      {loading ? <ActivityIndicator color={colors.accent} /> : holidays.length === 0 ? <Text style={styles.hint}>Belum ada tanggal untuk tahun ini.</Text> : holidays.map((holiday) => <View key={holiday.date} style={styles.holidayRow}><View style={{ flex: 1 }}><Text style={styles.holidayDate}>{holiday.date}</Text><Text style={styles.holidayName}>{holiday.name}</Text><Text style={styles.hint}>{holiday.kind === 'closure' ? 'Penutupan kantor' : 'Libur nasional'} · {holiday.source}</Text></View><Pressable disabled={busy} onPress={() => void remove(holiday)} style={styles.removeButton}><Text style={styles.removeText}>Hapus</Text></Pressable></View>)}
    </View>
  </ScrollView>;
}

const webCard = Platform.OS === 'web' ? { backgroundColor: 'rgba(247,252,252,0.68)', borderColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderRadius: 15, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 8px 22px rgba(14,76,67,0.07), inset 0 1px 0 rgba(255,255,255,0.92)' } : {};

const styles = StyleSheet.create({ page: { paddingHorizontal: 18, paddingTop: 24, paddingBottom: 45, width: '100%', maxWidth: 1100, alignSelf: 'center' }, pageSmallPhone: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 }, pageHero: { backgroundColor: colors.blueDeep, borderWidth: 2, borderColor: colors.blue, borderLeftWidth: 6, borderLeftColor: colors.accentBright, borderRadius: 15, padding: 18, marginBottom: 16, ...shadows.raised }, back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 12 }, backText: { color: colors.blue, fontSize: 13, fontWeight: '500' }, kicker: { color: colors.accentBright, fontSize: 12, letterSpacing: 0.3, fontWeight: '600' }, title: { color: colors.surface, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 5 }, subtitle: { color: colors.onHeroMuted, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 0, maxWidth: 840 }, notice: { backgroundColor: colors.successSoft, padding: 12, borderRadius: 9, marginBottom: 12 }, noticeText: { color: colors.success, fontSize: 12 }, card: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.line, borderRadius: 13, padding: 17, marginBottom: 12, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}), ...webCard }, cardSmallPhone: { padding: 12, borderRadius: 11 }, yearCard: { borderTopWidth: 4, borderTopColor: colors.blue }, addCard: { borderTopWidth: 4, borderTopColor: colors.accent }, holidayListCard: { borderTopWidth: 4, borderTopColor: colors.inkSoft }, sectionTitle: { color: colors.inkSoft, fontSize: 16, fontWeight: '500' }, hint: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }, yearRow: { flexDirection: 'row', gap: 8, marginTop: 9 }, yearInput: { width: 105, minHeight: 44, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 10, color: colors.inkSoft }, button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: 9, paddingHorizontal: 14, marginTop: 10 }, buttonText: { color: colors.surface, fontSize: 12, fontWeight: '500' }, kindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 }, kindOption: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12 }, kindActive: { backgroundColor: colors.blueSoft, borderColor: colors.blue }, kindText: { color: colors.muted, fontSize: 11 }, kindTextActive: { color: colors.blueDeep, fontWeight: '500' }, formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }, dateFieldWrap: { flexGrow: 1, flexBasis: 170, gap: 5 }, nameFieldWrap: { flexGrow: 2, flexBasis: 170, gap: 5 }, formLabel: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' }, formInput: { minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, color: colors.inkSoft, fontSize: 14 }, disabled: { opacity: 0.5 }, holidayRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 9, marginTop: 6 }, holidayDate: { color: colors.blueDeep, fontSize: 14, fontWeight: '500' }, holidayName: { color: colors.inkSoft, fontSize: 14, marginTop: 3 }, removeButton: { minHeight: 44, minWidth: 56, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.dangerSoft, borderRadius: 9, paddingHorizontal: 9 }, removeText: { color: colors.danger, fontSize: 11, fontWeight: '500' } });

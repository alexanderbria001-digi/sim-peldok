import { InteractivePressable as Pressable } from './interactive-pressable';
import { useMemo, useState } from 'react';
import { Modal, Platform, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { AppText } from './app-text';
import { colors, glassSurface, shadows } from '../lib/theme';
import { parseDate, toIndonesianDate } from '../lib/report';
import { calendarDateKey } from '../lib/calendar';

type DateFormat = 'report' | 'iso';

type DatePickerFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
  format?: DateFormat;
  style?: StyleProp<ViewStyle>;
  isDateMarked?: (dateKey: string) => boolean;
};

const weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function parsePickerDate(value: string, format: DateFormat): Date | null {
  if (format === 'report') return parseDate(value);
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.getFullYear() === Number(match[1])
    && date.getMonth() === Number(match[2]) - 1
    && date.getDate() === Number(match[3])
    ? date
    : null;
}

function formatPickerDate(date: Date, format: DateFormat) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return format === 'iso' ? `${year}-${month}-${day}` : `${day}-${month}-${year}`;
}

function sameDay(left: Date | null, right: Date) {
  return Boolean(left)
    && left?.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate();
}

function CalendarMark() {
  return <View style={styles.calendarMark} accessibilityElementsHidden>
    <View style={styles.calendarBindingRow}><View style={styles.calendarBinding} /><View style={styles.calendarBinding} /></View>
    <View style={styles.calendarDivider} />
    <View style={styles.calendarDots}><View style={styles.calendarDot} /><View style={styles.calendarDot} /><View style={styles.calendarDot} /></View>
  </View>;
}

export function DatePickerField({ value, onChangeText, accessibilityLabel, format = 'report', style, isDateMarked }: DatePickerFieldProps) {
  const { width } = useWindowDimensions();
  const smallPhone = width < 360;
  const selectedDate = useMemo(() => parsePickerDate(value, format), [format, value]);
  const [open, setOpen] = useState(false);
  const [hoveredDateKey, setHoveredDateKey] = useState('');
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const initial = selectedDate ?? new Date();
    return new Date(initial.getFullYear(), initial.getMonth(), 1, 12);
  });
  const today = new Date();
  const monthLabel = useMemo(() => new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(visibleMonth), [visibleMonth]);
  const days = useMemo(() => {
    if (!open) return [];
    const firstDayOffset = (new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, index) => new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth(),
      index - firstDayOffset + 1,
      12,
    ));
  }, [open, visibleMonth]);

  const openCalendar = () => {
    const current = selectedDate ?? new Date();
    setVisibleMonth(new Date(current.getFullYear(), current.getMonth(), 1, 12));
    setOpen(true);
  };

  const selectDate = (date: Date) => {
    onChangeText(formatPickerDate(date, format));
    setOpen(false);
  };

  const moveMonth = (amount: number) => {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1, 12));
  };

  return <>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}, ${selectedDate ? toIndonesianDate(selectedDate) : 'belum dipilih'}. Buka kalender.`}
      accessibilityHint="Pilih tanggal pada kalender yang muncul."
      onPress={openCalendar}
      style={[styles.field, style]}
    >
      <AppText style={[styles.fieldValue, !selectedDate && styles.placeholder]} numberOfLines={1}>
        {selectedDate ? toIndonesianDate(selectedDate) : 'Pilih tanggal'}
      </AppText>
      <CalendarMark />
    </Pressable>

    {open && <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => setOpen(false)}
      statusBarTranslucent
    >
      <View style={[styles.overlay, smallPhone && styles.overlaySmallPhone]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup kalender"
          onPress={() => setOpen(false)}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.dialog, smallPhone && styles.dialogSmallPhone]} accessibilityViewIsModal>
          <View style={styles.dialogHeading}>
            <View>
              <AppText style={styles.dialogKicker}>KALENDER</AppText>
              <AppText accessibilityRole="header" style={[styles.dialogTitle, smallPhone && styles.dialogTitleSmallPhone]}>Pilih tanggal</AppText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tutup kalender"
              onPress={() => setOpen(false)}
              style={styles.closeButton}
            >
              <AppText style={styles.closeText}>×</AppText>
            </Pressable>
          </View>

          <View style={styles.monthNavigation}>
            <Pressable accessibilityRole="button" accessibilityLabel="Bulan sebelumnya" onPress={() => moveMonth(-1)} style={styles.monthButton}>
              <AppText style={styles.monthArrow}>‹</AppText>
            </Pressable>
            <AppText accessibilityLiveRegion="polite" style={styles.monthLabel}>{monthLabel}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Bulan berikutnya" onPress={() => moveMonth(1)} style={styles.monthButton}>
              <AppText style={styles.monthArrow}>›</AppText>
            </Pressable>
          </View>

          <View style={styles.weekdayRow}>
            {weekdays.map((weekday) => <AppText key={weekday} style={styles.weekday}>{weekday}</AppText>)}
          </View>

          <View style={styles.dayGrid}>
            {days.map((date) => {
              const dateKey = calendarDateKey(date);
              const inCurrentMonth = date.getMonth() === visibleMonth.getMonth();
              const selected = sameDay(selectedDate, date);
              const isToday = sameDay(today, date);
              const marked = inCurrentMonth && Boolean(isDateMarked?.(calendarDateKey(date)));
              return <Pressable
                key={`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`}
                accessibilityRole="button"
                accessibilityLabel={`${toIndonesianDate(date)}${marked ? ', ada draft atau rencana Perjadin' : ''}`}
                accessibilityState={{ selected, disabled: !inCurrentMonth }}
                disabled={!inCurrentMonth}
                onPress={() => selectDate(date)}
                onHoverIn={() => { if (Platform.OS === 'web') setHoveredDateKey(dateKey); }}
                onHoverOut={() => setHoveredDateKey((key) => key === dateKey ? '' : key)}
                style={[styles.dayButton, hoveredDateKey === dateKey && !selected && styles.dayButtonHovered, selected && styles.selectedDay, isToday && !selected && styles.todayDay]}
              >
                <View style={styles.dayContent}>
                  <AppText style={[
                    styles.dayText,
                    !inCurrentMonth && styles.outsideMonth,
                    selected && styles.selectedDayText,
                    isToday && !selected && styles.todayText,
                  ]}>{date.getDate()}</AppText>
                  <View style={[styles.markedDayDot, marked && styles.markedDayDotVisible, marked && selected && styles.markedDayDotSelected]} />
                </View>
              </Pressable>;
            })}
          </View>

          <View style={styles.markedDateLegend}><View style={styles.markedDateLegendDot} /><AppText style={styles.markedDateLegendText}>Ada draft atau rencana Perjadin</AppText></View>

          <View style={styles.dialogFooter}>
            <AppText style={styles.selectionHint}>{selectedDate ? toIndonesianDate(selectedDate) : 'Belum ada tanggal dipilih'}</AppText>
            <Pressable accessibilityRole="button" onPress={() => selectDate(today)} style={styles.todayButton}>
              <AppText style={styles.todayButtonText}>Hari ini</AppText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>}
  </>;
}

const styles = StyleSheet.create({
  field: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, backgroundColor: colors.surface },
  fieldValue: { flex: 1, color: colors.inkSoft, fontSize: 14 },
  placeholder: { color: colors.mutedSoft },
  calendarMark: { width: 19, height: 18, borderWidth: 1.5, borderColor: colors.blueDeep, borderRadius: 4, paddingHorizontal: 3, paddingBottom: 3 },
  calendarBindingRow: { position: 'absolute', top: -3, left: 3, right: 3, flexDirection: 'row', justifyContent: 'space-between' },
  calendarBinding: { width: 2, height: 5, borderRadius: 1, backgroundColor: colors.accent },
  calendarDivider: { height: 1.5, backgroundColor: colors.blueDeep, marginTop: 5 },
  calendarDots: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calendarDot: { width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: colors.blue },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, backgroundColor: 'rgba(0, 30, 43, 0.42)' },
  overlaySmallPhone: { paddingHorizontal: 10 },
  dialog: { width: '100%', maxWidth: 380, padding: 20, borderWidth: 2, borderTopWidth: 4, borderTopColor: colors.blue, borderRadius: 15, ...shadows.raised, ...glassSurface },
  dialogSmallPhone: { padding: 14, borderRadius: 13 },
  dialogHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dialogKicker: { color: colors.blueDeep, fontSize: 11, fontWeight: '600', letterSpacing: 0.3 },
  dialogTitle: { color: colors.ink, fontSize: 21, fontWeight: '500', marginTop: 3 },
  dialogTitleSmallPhone: { fontSize: 19 },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: colors.blueSoft },
  closeText: { color: colors.blueDeep, fontSize: 27, lineHeight: 30 },
  monthNavigation: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  monthButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.blueLine, borderRadius: 8 },
  monthArrow: { color: colors.blueDeep, fontSize: 26, lineHeight: 30 },
  monthLabel: { color: colors.inkSoft, fontSize: 16, fontWeight: '500', textTransform: 'capitalize' },
  weekdayRow: { flexDirection: 'row', marginTop: 5 },
  weekday: { width: '14.2857%', paddingVertical: 8, color: colors.muted, fontSize: 11, fontWeight: '500', textAlign: 'center' },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayButton: { width: '14.2857%', height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  dayButtonHovered: { borderWidth: 1.5, borderColor: colors.accent, backgroundColor: colors.accentSoft },
  dayContent: { alignItems: 'center', justifyContent: 'center', gap: 1 },
  dayText: { color: colors.inkSoft, fontSize: 14, textAlign: 'center' },
  markedDayDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  markedDayDotVisible: { backgroundColor: colors.accent },
  markedDayDotSelected: { backgroundColor: colors.surface },
  outsideMonth: { color: colors.mutedSoft },
  selectedDay: { backgroundColor: colors.accent },
  selectedDayText: { color: colors.surface, fontWeight: '600' },
  todayDay: { borderWidth: 1.5, borderColor: colors.blue },
  todayText: { color: colors.blueDeep, fontWeight: '600' },
  markedDateLegend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 7 },
  markedDateLegendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  markedDateLegendText: { color: colors.muted, fontSize: 10 },
  dialogFooter: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 8, paddingTop: 8 },
  selectionHint: { flex: 1, color: colors.muted, fontSize: 12 },
  todayButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.blueSoft },
  todayButtonText: { color: colors.blueDeep, fontSize: 13, fontWeight: '500' },
});

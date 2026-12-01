import { createElement, useState, type ChangeEvent, type CSSProperties } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { colors, shadows } from '../lib/theme';

type TimePickerFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
};

function parseTime(value: string) {
  const match = value.trim().match(/^(\d{1,2})[.:](\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59 ? { hours, minutes } : null;
}

function pickerTime(value: string) {
  const selectedTime = parseTime(value);
  const date = new Date();
  date.setHours(selectedTime?.hours ?? date.getHours(), selectedTime?.minutes ?? date.getMinutes(), 0, 0);
  return { hours: date.getHours(), minutes: date.getMinutes() };
}

function browserTime(value: string) {
  const time = parseTime(value);
  return time ? `${String(time.hours).padStart(2, '0')}:${String(time.minutes).padStart(2, '0')}` : '';
}

function ClockMark() {
  return <View style={styles.clockMark} accessibilityElementsHidden>
    <View style={styles.clockHandVertical} />
    <View style={styles.clockHandHorizontal} />
  </View>;
}

export function TimePickerField({ value, onChangeText, accessibilityLabel }: TimePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [pendingTime, setPendingTime] = useState(() => pickerTime(value));

  const openPicker = () => {
    setPendingTime(pickerTime(value));
    setOpen(true);
  };

  if (Platform.OS === 'web') {
    const inputStyle: CSSProperties = {
      boxSizing: 'border-box',
      width: '100%',
      minWidth: 0,
      minHeight: 48,
      border: `1px solid ${colors.line}`,
      borderRadius: 9,
      padding: '9px 12px',
      color: value ? colors.inkSoft : colors.mutedSoft,
      backgroundColor: colors.surface,
      fontFamily: 'InterVariable, sans-serif',
      fontSize: 14,
    };

    return createElement('input', {
      type: 'time',
      step: 60,
      value: browserTime(value),
      'aria-label': accessibilityLabel,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        const selected = event.currentTarget.value;
        onChangeText(selected ? selected.replace(':', '.') : '');
      },
      style: inputStyle,
    });
  }

  return <>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}, ${value || 'belum dipilih'}. Buka pemilih waktu.`}
      accessibilityHint="Pilih jam dan menit pada pemilih waktu."
      onPress={openPicker}
      style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}
    >
      <AppText style={[styles.fieldValue, !value && styles.placeholder]} numberOfLines={1}>
        {value || 'Pilih waktu'}
      </AppText>
      <ClockMark />
    </Pressable>

    <Modal
      visible={open}
      transparent
      animationType="none"
      onRequestClose={() => setOpen(false)}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup pemilih waktu"
          onPress={() => setOpen(false)}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.dialog} accessibilityViewIsModal>
          <AppText accessibilityRole="header" style={styles.dialogTitle}>Pilih waktu</AppText>
          <AppText style={styles.selectedTime}>{String(pendingTime.hours).padStart(2, '0')}.{String(pendingTime.minutes).padStart(2, '0')}</AppText>
          <View style={styles.numberPickers}>
            <NumberColumn
              label="Jam"
              values={Array.from({ length: 24 }, (_, hour) => hour)}
              value={pendingTime.hours}
              format={(hour) => String(hour).padStart(2, '0')}
              onSelect={(hours) => setPendingTime((current) => ({ ...current, hours }))}
            />
            <NumberColumn
              label="Menit"
              values={Array.from({ length: 60 }, (_, minute) => minute)}
              value={pendingTime.minutes}
              format={(minute) => String(minute).padStart(2, '0')}
              onSelect={(minutes) => setPendingTime((current) => ({ ...current, minutes }))}
            />
          </View>
          <View style={styles.dialogActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setOpen(false)}
              style={({ pressed }) => [styles.cancelButton, pressed && styles.actionPressed]}
            >
              <AppText style={styles.cancelText}>Batal</AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onChangeText(`${String(pendingTime.hours).padStart(2, '0')}.${String(pendingTime.minutes).padStart(2, '0')}`);
                setOpen(false);
              }}
              style={({ pressed }) => [styles.confirmButton, pressed && styles.confirmPressed]}
            >
              <AppText style={styles.confirmText}>Gunakan waktu</AppText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  </>;
}

type NumberColumnProps = {
  label: string;
  values: number[];
  value: number;
  format: (value: number) => string;
  onSelect: (value: number) => void;
};

function NumberColumn({ label, values, value, format, onSelect }: NumberColumnProps) {
  return <View style={styles.numberColumn}>
    <AppText style={styles.columnLabel}>{label}</AppText>
    <ScrollView style={styles.numberList} contentContainerStyle={styles.numberGrid} showsVerticalScrollIndicator>
      {values.map((item) => {
        const selected = item === value;
        return <Pressable
          key={item}
          accessibilityRole="button"
          accessibilityLabel={`${format(item)} ${label.toLowerCase()}`}
          accessibilityState={{ selected }}
          onPress={() => onSelect(item)}
          style={[styles.numberOption, selected && styles.numberOptionSelected]}
        >
          <AppText style={[styles.numberText, selected && styles.numberTextSelected]}>{format(item)}</AppText>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  field: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 12, backgroundColor: colors.surface },
  fieldPressed: { backgroundColor: colors.blueSoft, borderColor: colors.blue },
  fieldValue: { flex: 1, color: colors.inkSoft, fontSize: 14 },
  placeholder: { color: colors.mutedSoft },
  clockMark: { width: 19, height: 19, borderWidth: 1.5, borderColor: colors.blueDeep, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  clockHandVertical: { position: 'absolute', top: 3, width: 1.5, height: 5, backgroundColor: colors.blueDeep },
  clockHandHorizontal: { position: 'absolute', top: 7, left: 8, width: 5, height: 1.5, backgroundColor: colors.accent },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, backgroundColor: 'rgba(0, 30, 43, 0.42)' },
  dialog: { width: '100%', maxWidth: 380, padding: 18, borderWidth: 2, borderColor: colors.line, borderTopWidth: 4, borderTopColor: colors.blue, borderRadius: 15, backgroundColor: colors.surface, ...shadows.raised },
  dialogTitle: { color: colors.ink, fontSize: 20, fontWeight: '500' },
  selectedTime: { marginTop: 5, color: colors.blueDeep, fontSize: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
  numberPickers: { flexDirection: 'row', gap: 12, height: 300, marginTop: 14 },
  numberColumn: { flex: 1, minWidth: 0 },
  columnLabel: { marginBottom: 6, color: colors.muted, fontSize: 12, fontWeight: '600' },
  numberList: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 10 },
  numberGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 5 },
  numberOption: { width: '25%', minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7 },
  numberOptionSelected: { backgroundColor: colors.blueDeep },
  numberText: { color: colors.inkSoft, fontSize: 14, fontVariant: ['tabular-nums'] },
  numberTextSelected: { color: colors.surface, fontWeight: '600' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  cancelButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 9 },
  actionPressed: { backgroundColor: colors.blueSoft, borderColor: colors.blue },
  cancelText: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' },
  confirmButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 9, backgroundColor: colors.blueDeep },
  confirmPressed: { backgroundColor: colors.ink },
  confirmText: { color: colors.surface, fontSize: 13, fontWeight: '500' },
});

import { createElement, useState, type ChangeEvent, type CSSProperties } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { AppText } from './app-text';
import { colors } from '../lib/theme';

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

function formatStoredTime(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}.${String(date.getMinutes()).padStart(2, '0')}`;
}

function pickerDate(value: string) {
  const selectedTime = parseTime(value);
  const date = new Date();
  date.setHours(selectedTime?.hours ?? date.getHours(), selectedTime?.minutes ?? date.getMinutes(), 0, 0);
  return date;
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
  const [pendingTime, setPendingTime] = useState(() => pickerDate(value));

  const openPicker = () => {
    setPendingTime(pickerDate(value));
    setOpen(true);
  };

  if (Platform.OS === 'web') {
    const inputStyle: CSSProperties = {
      boxSizing: 'border-box',
      width: '100%',
      minWidth: 0,
      minHeight: 48,
      border: `1px solid ${colors.line}`,
      borderRadius: 6,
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

    {open && Platform.OS === 'android' && <DateTimePicker
      value={pendingTime}
      mode="time"
      is24Hour
      presentation="dialog"
      accentColor={colors.blue}
      positiveButton={{ label: 'Pilih' }}
      negativeButton={{ label: 'Batal' }}
      onValueChange={(_event, selectedTime) => {
        setOpen(false);
        onChangeText(formatStoredTime(selectedTime));
      }}
      onDismiss={() => setOpen(false)}
    />}

    {Platform.OS === 'ios' && <Modal
      visible={open}
      transparent
      animationType="fade"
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
          <DateTimePicker
            value={pendingTime}
            mode="time"
            display="spinner"
            locale="id_ID"
            themeVariant="light"
            accentColor={colors.blue}
            style={styles.picker}
            onValueChange={(_event, selectedTime) => setPendingTime(selectedTime)}
          />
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
                onChangeText(formatStoredTime(pendingTime));
                setOpen(false);
              }}
              style={({ pressed }) => [styles.confirmButton, pressed && styles.confirmPressed]}
            >
              <AppText style={styles.confirmText}>Gunakan waktu</AppText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>}
  </>;
}

const styles = StyleSheet.create({
  field: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 12, backgroundColor: colors.surface },
  fieldPressed: { backgroundColor: colors.blueSoft, borderColor: colors.blue },
  fieldValue: { flex: 1, color: colors.inkSoft, fontSize: 14 },
  placeholder: { color: colors.mutedSoft },
  clockMark: { width: 19, height: 19, borderWidth: 1.5, borderColor: colors.blueDeep, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  clockHandVertical: { position: 'absolute', top: 3, width: 1.5, height: 5, backgroundColor: colors.blueDeep },
  clockHandHorizontal: { position: 'absolute', top: 7, left: 8, width: 5, height: 1.5, backgroundColor: colors.accent },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, backgroundColor: 'rgba(0, 30, 43, 0.42)' },
  dialog: { width: '100%', maxWidth: 380, padding: 18, borderWidth: 2, borderColor: colors.line, borderTopWidth: 4, borderTopColor: colors.blue, borderRadius: 12, backgroundColor: colors.surface },
  dialogTitle: { color: colors.ink, fontSize: 20, fontWeight: '500' },
  picker: { height: 220, alignSelf: 'center' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  cancelButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 6 },
  actionPressed: { backgroundColor: colors.blueSoft, borderColor: colors.blue },
  cancelText: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' },
  confirmButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 6, backgroundColor: colors.blueDeep },
  confirmPressed: { backgroundColor: colors.ink },
  confirmText: { color: colors.surface, fontSize: 13, fontWeight: '500' },
});

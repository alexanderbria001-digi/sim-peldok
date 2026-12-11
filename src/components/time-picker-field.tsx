import { InteractivePressable as Pressable } from './interactive-pressable';
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { AppText } from './app-text';
import { colors, glassSurface, shadows } from '../lib/theme';

const PICKER_HEIGHT = 180;
const PICKER_ROW_HEIGHT = 36;
const PICKER_CYCLES = 5;
const PICKER_CENTER_CYCLE = Math.floor(PICKER_CYCLES / 2);
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);

type TimePickerFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
};

function pickerTime(value: string) {
  const match = value.trim().match(/^(\d{1,2})[.:](\d{2})$/);
  const hours = Number(match?.[1]);
  const minutes = Number(match?.[2]);
  return match && hours <= 23 && minutes <= 59
    ? { hours, minutes }
    : { hours: new Date().getHours(), minutes: new Date().getMinutes() };
}

function ClockMark() {
  return <View style={styles.clockMark} accessibilityElementsHidden>
    <View style={styles.clockHandVertical} />
    <View style={styles.clockHandHorizontal} />
  </View>;
}

export function TimePickerField({ value, onChangeText, accessibilityLabel }: TimePickerFieldProps) {
  const { width } = useWindowDimensions();
  const smallPhone = width < 360;
  const [open, setOpen] = useState(false);
  const [pendingTime, setPendingTime] = useState(() => pickerTime(value));

  const openPicker = () => {
    setPendingTime(pickerTime(value));
    setOpen(true);
  };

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
      <View style={[styles.overlay, smallPhone && styles.overlaySmallPhone]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup pemilih waktu"
          onPress={() => setOpen(false)}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.dialog, smallPhone && styles.dialogSmallPhone]} accessibilityViewIsModal>
          <AppText accessibilityRole="header" style={[styles.dialogTitle, smallPhone && styles.dialogTitleSmallPhone]}>Pilih waktu</AppText>
          <AppText style={styles.selectedTime}>{String(pendingTime.hours).padStart(2, '0')}.{String(pendingTime.minutes).padStart(2, '0')}</AppText>
          <View style={[styles.numberPickers, smallPhone && styles.numberPickersSmallPhone]}>
            <NumberColumn
              label="Jam"
              values={HOURS}
              value={pendingTime.hours}
              format={(hour) => String(hour).padStart(2, '0')}
              onSelect={(hours) => setPendingTime((current) => ({ ...current, hours }))}
            />
            <NumberColumn
              label="Menit"
              values={MINUTES}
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
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const positioned = useRef(false);
  const recenterDirection = useRef<'top' | 'bottom' | null>(null);
  const lastSelected = useRef(value);
  const cycleHeight = values.length * PICKER_ROW_HEIGHT;
  const initialIndex = PICKER_CENTER_CYCLE * values.length + value;

  useEffect(() => {
    lastSelected.current = value;
  }, [value]);

  const onWheelScroll = (offset: number) => {
    let index = Math.round(offset / PICKER_ROW_HEIGHT);
    if (index < values.length) {
      if (recenterDirection.current !== 'top') {
        recenterDirection.current = 'top';
        scrollRef.current?.scrollTo({ y: offset + cycleHeight * 2, animated: false });
      }
      index += values.length * 2;
    } else if (index >= values.length * (PICKER_CYCLES - 1)) {
      if (recenterDirection.current !== 'bottom') {
        recenterDirection.current = 'bottom';
        scrollRef.current?.scrollTo({ y: Math.max(0, offset - cycleHeight * 2), animated: false });
      }
      index -= values.length * 2;
    } else {
      recenterDirection.current = null;
    }
    const selected = values[((index % values.length) + values.length) % values.length];
    if (selected !== lastSelected.current) {
      lastSelected.current = selected;
      onSelect(selected);
    }
  };

  return <View style={styles.numberColumn}>
    <AppText style={styles.columnLabel}>{label}</AppText>
    <View style={styles.wheelFrame}>
      <ScrollView
        ref={scrollRef}
        style={styles.numberList}
        contentContainerStyle={styles.wheelContent}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        nestedScrollEnabled
        snapToInterval={PICKER_ROW_HEIGHT}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onContentSizeChange={() => {
          if (!positioned.current && scrollRef.current) {
            positioned.current = true;
            scrollRef.current.scrollTo({ y: initialIndex * PICKER_ROW_HEIGHT, animated: false });
          }
        }}
        onScroll={(event) => onWheelScroll(event.nativeEvent.contentOffset.y)}
      >
        {Array.from({ length: values.length * PICKER_CYCLES }, (_, index) => {
          const item = values[index % values.length];
          const selected = item === value;
          return <Pressable
            key={`${index}-${item}`}
            accessibilityRole="button"
            accessibilityLabel={`${format(item)} ${label.toLowerCase()}`}
            accessibilityState={{ selected }}
            onPress={() => {
              lastSelected.current = item;
              onSelect(item);
              scrollRef.current?.scrollTo({ y: index * PICKER_ROW_HEIGHT, animated: false });
            }}
            style={styles.wheelOption}
          >
            <AppText style={[styles.numberText, selected && styles.numberTextSelected]}>{format(item)}</AppText>
          </Pressable>;
        })}
      </ScrollView>
      <View pointerEvents="none" style={styles.wheelSelectedBand} />
      <View pointerEvents="none" style={styles.wheelFadeTop}>
        <View style={styles.fadeStrong} />
        <View style={styles.fadeMedium} />
        <View style={styles.fadeLight} />
        <View style={styles.fadeSoft} />
      </View>
      <View pointerEvents="none" style={styles.wheelFadeBottom}>
        <View style={styles.fadeSoft} />
        <View style={styles.fadeLight} />
        <View style={styles.fadeMedium} />
        <View style={styles.fadeStrong} />
      </View>
    </View>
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
  overlaySmallPhone: { paddingHorizontal: 10 },
  dialog: { width: '100%', maxWidth: 380, padding: 18, borderWidth: 2, borderTopWidth: 4, borderTopColor: colors.blue, borderRadius: 15, ...shadows.raised, ...glassSurface },
  dialogSmallPhone: { padding: 13, borderRadius: 13 },
  dialogTitle: { color: colors.ink, fontSize: 20, fontWeight: '500' },
  dialogTitleSmallPhone: { fontSize: 18 },
  selectedTime: { marginTop: 5, color: colors.blueDeep, fontSize: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
  numberPickers: { flexDirection: 'row', gap: 12, height: 206, marginTop: 14 },
  numberPickersSmallPhone: { gap: 8, marginTop: 10 },
  numberColumn: { flex: 1, minWidth: 0 },
  columnLabel: { marginBottom: 6, color: colors.muted, fontSize: 12, fontWeight: '600' },
  wheelFrame: { height: PICKER_HEIGHT, position: 'relative', overflow: 'hidden', borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: colors.surface },
  numberList: { height: PICKER_HEIGHT },
  wheelContent: { paddingVertical: (PICKER_HEIGHT - PICKER_ROW_HEIGHT) / 2 },
  wheelOption: { height: PICKER_ROW_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  wheelSelectedBand: { position: 'absolute', top: (PICKER_HEIGHT - PICKER_ROW_HEIGHT) / 2, left: 0, right: 0, height: PICKER_ROW_HEIGHT, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.blueLine, backgroundColor: 'rgba(37, 99, 235, 0.06)' },
  wheelFadeTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 40 },
  wheelFadeBottom: { position: 'absolute', right: 0, bottom: 0, left: 0, height: 40 },
  fadeStrong: { height: 10, backgroundColor: 'rgba(255, 255, 255, 0.9)' },
  fadeMedium: { height: 10, backgroundColor: 'rgba(255, 255, 255, 0.7)' },
  fadeLight: { height: 10, backgroundColor: 'rgba(255, 255, 255, 0.4)' },
  fadeSoft: { height: 10, backgroundColor: 'rgba(255, 255, 255, 0.16)' },
  numberText: { color: colors.inkSoft, fontSize: 14, fontVariant: ['tabular-nums'] },
  numberTextSelected: { color: colors.blueDeep, fontWeight: '700' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  cancelButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 9 },
  actionPressed: { backgroundColor: colors.blueSoft, borderColor: colors.blue },
  cancelText: { color: colors.inkSoft, fontSize: 13, fontWeight: '500' },
  confirmButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 9, backgroundColor: colors.blueDeep },
  confirmPressed: { backgroundColor: colors.ink },
  confirmText: { color: colors.surface, fontSize: 13, fontWeight: '500' },
});

import { InteractivePressable as Pressable } from './interactive-pressable';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { AppText, AppTextInput } from './app-text';
import { colors } from '../lib/theme';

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

function parseManualPart(value: string, maximum: number) {
  if (!/^\d{1,2}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed <= maximum ? parsed : null;
}

function padded(value: number) {
  return String(value).padStart(2, '0');
}

function parseTime(value: string) {
  const match = value.trim().match(/^(\d{1,2})[.:](\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59 ? { hours, minutes } : null;
}

function formatTime(hours: number, minutes: number) {
  return `${padded(hours)}.${padded(minutes)}`;
}

export function TimePickerField({ value, onChangeText, accessibilityLabel }: TimePickerFieldProps) {
  const { width } = useWindowDimensions();
  const smallPhone = width < 360;
  const [openPart, setOpenPart] = useState<'hours' | 'minutes' | null>(null);
  const [manualHoursOverride, setManualHoursOverride] = useState<string | null>(null);
  const [manualMinutesOverride, setManualMinutesOverride] = useState<string | null>(null);
  const currentTime = parseTime(value);
  const wheelTime = currentTime ?? pickerTime(value);
  const manualHours = manualHoursOverride ?? (currentTime ? padded(currentTime.hours) : '');
  const manualMinutes = manualMinutesOverride ?? (currentTime ? padded(currentTime.minutes) : '');

  const changeManualPart = (part: 'hours' | 'minutes', text: string) => {
    if (!/^\d{0,2}$/.test(text)) return;
    if (part === 'hours') setManualHoursOverride(text);
    else setManualMinutesOverride(text);
    const parsed = parseManualPart(text, part === 'hours' ? 23 : 59);
    if (parsed === null) return;
    const hours = part === 'hours' ? parsed : currentTime?.hours ?? 0;
    const minutes = part === 'minutes' ? parsed : currentTime?.minutes ?? 0;
    onChangeText(formatTime(hours, minutes));
  };

  const normalizeManualPart = (part: 'hours' | 'minutes') => {
    if (part === 'hours') setManualHoursOverride(null);
    else setManualMinutesOverride(null);
  };

  const chooseWheelValue = (selected: number) => {
    const hours = openPart === 'hours' ? selected : wheelTime.hours;
    const minutes = openPart === 'minutes' ? selected : wheelTime.minutes;
    setManualHoursOverride(null);
    setManualMinutesOverride(null);
    onChangeText(formatTime(hours, minutes));
  };

  return <View style={styles.timePickerRoot}>
    <View style={styles.field}>
      <AppTextInput
        accessibilityLabel={`${accessibilityLabel}, jam`}
        value={manualHours}
        onChangeText={(text) => changeManualPart('hours', text)}
        onFocus={() => setOpenPart('hours')}
        onBlur={() => normalizeManualPart('hours')}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={2}
        selectTextOnFocus
        placeholder="JJ"
        placeholderTextColor={colors.mutedSoft}
        style={[styles.manualInput, manualHours !== '' && parseManualPart(manualHours, 23) === null && styles.manualInputInvalid]}
      />
      <AppText style={styles.timeSeparator}>:</AppText>
      <AppTextInput
        accessibilityLabel={`${accessibilityLabel}, menit`}
        value={manualMinutes}
        onChangeText={(text) => changeManualPart('minutes', text)}
        onFocus={() => setOpenPart('minutes')}
        onBlur={() => normalizeManualPart('minutes')}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={2}
        selectTextOnFocus
        placeholder="MM"
        placeholderTextColor={colors.mutedSoft}
        style={[styles.manualInput, manualMinutes !== '' && parseManualPart(manualMinutes, 59) === null && styles.manualInputInvalid]}
      />
    </View>
    {openPart ? <View style={[styles.dropdownPanel, smallPhone && styles.dropdownPanelSmallPhone]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Tutup pilihan waktu" onPress={() => setOpenPart(null)} style={styles.dropdownClose}><AppText style={styles.dropdownCloseText}>×</AppText></Pressable>
      <NumberColumn
        label={openPart === 'hours' ? 'Jam' : 'Menit'}
        values={openPart === 'hours' ? HOURS : MINUTES}
        value={openPart === 'hours' ? wheelTime.hours : wheelTime.minutes}
        format={(number) => padded(number)}
        onSelect={chooseWheelValue}
      />
    </View> : null}
  </View>;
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
  const selectionSource = useRef<'wheel' | null>(null);
  const recenterDirection = useRef<'top' | 'bottom' | null>(null);
  const lastSelected = useRef(value);
  const cycleHeight = values.length * PICKER_ROW_HEIGHT;
  const initialIndex = PICKER_CENTER_CYCLE * values.length + value;

  useEffect(() => {
    lastSelected.current = value;
    if (selectionSource.current === 'wheel') {
      selectionSource.current = null;
      return;
    }
    if (positioned.current && scrollRef.current) {
      const targetIndex = PICKER_CENTER_CYCLE * values.length + value;
      scrollRef.current.scrollTo({ y: targetIndex * PICKER_ROW_HEIGHT, animated: false });
    }
  }, [value, values.length]);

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
      selectionSource.current = 'wheel';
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
              if (item !== lastSelected.current) {
                lastSelected.current = item;
                selectionSource.current = 'wheel';
                onSelect(item);
              }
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
  timePickerRoot: { width: '100%' },
  field: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 7, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 8, backgroundColor: colors.surface },
  manualInput: { width: 42, minWidth: 36, minHeight: 36, height: 36, paddingHorizontal: 4, paddingVertical: 3, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 7, color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], textAlign: 'center' },
  manualInputInvalid: { borderColor: colors.danger },
  timeSeparator: { color: colors.muted, fontSize: 15, fontWeight: '700', marginHorizontal: -3 },
  dropdownPanel: { position: 'relative', marginTop: 6, padding: 10, borderWidth: 1, borderColor: colors.blueLine, borderRadius: 11, backgroundColor: colors.surface, elevation: 4 },
  dropdownPanelSmallPhone: { padding: 8 },
  dropdownClose: { position: 'absolute', top: 5, right: 5, zIndex: 2, width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: colors.blueSoft },
  dropdownCloseText: { color: colors.blueDeep, fontSize: 19, lineHeight: 21, fontWeight: '700' },
  numberColumn: { flex: 1, minWidth: 0 },
  columnLabel: { marginBottom: 6, paddingRight: 36, color: colors.muted, fontSize: 12, fontWeight: '600' },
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
});

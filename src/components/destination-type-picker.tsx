import { InteractivePressable as Pressable } from './interactive-pressable';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText as Text } from './app-text';
import { colors } from '../lib/theme';
import type { DestinationType } from '../lib/report';

type Props = {
  value: DestinationType | '';
  onChange: (value: DestinationType) => void;
  required?: boolean;
  label?: string;
};

const choices: { value: DestinationType; label: string }[] = [
  { value: 'desa', label: 'Desa' },
  { value: 'kelurahan', label: 'Kelurahan' },
];

export function DestinationTypePicker({ value, onChange, required = false, label = 'Jenis wilayah tujuan' }: Props) {
  const { width } = useWindowDimensions();
  const smallPhone = width < 360;
  return <View style={styles.container}>
    <Text style={styles.label}>{label}{required ? <Text style={styles.required}> *</Text> : null}</Text>
    <View style={[styles.options, smallPhone && styles.optionsSmallPhone]}>
      {choices.map((choice) => {
        const selected = value === choice.value;
        return <Pressable
          key={choice.value}
          accessibilityRole="radio"
          accessibilityLabel={choice.label}
          accessibilityState={{ checked: selected }}
          onPress={() => onChange(choice.value)}
          style={[styles.option, smallPhone && styles.optionSmallPhone, selected && styles.optionSelected]}
        >
          <View style={[styles.indicator, selected && styles.indicatorSelected]}>
            {selected ? <View style={styles.dot} /> : null}
          </View>
          <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{choice.label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { width: '100%', marginBottom: 2 },
  label: { color: colors.inkSoft, fontSize: 13, fontWeight: '500', marginBottom: 6 },
  required: { color: colors.danger },
  options: { flexDirection: 'row', gap: 9 },
  optionsSmallPhone: { flexDirection: 'column', gap: 6 },
  option: { minHeight: 46, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  optionSmallPhone: { flex: 0, minHeight: 44, paddingHorizontal: 10 },
  optionSelected: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  indicator: { width: 17, height: 17, borderRadius: 9, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  indicatorSelected: { borderColor: colors.blue },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue },
  optionText: { color: colors.muted, fontSize: 13, fontWeight: '500' },
  optionTextSelected: { color: colors.blueDeep },
});

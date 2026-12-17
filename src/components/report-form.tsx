import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { colors, glassSurface, shadows } from '../lib/theme';
import { formatDate, getActivityDescriptionOptions, reportActivityDescription, type Activity, type ActivityDateGroup, type ActivityDescriptionOption, type ReportDraft } from '../lib/report';
import { AppText as Text, AppTextInput as TextInput } from './app-text';
import { DatePickerField } from './date-picker-field';
import { InteractivePressable as Pressable } from './interactive-pressable';
import { TimePickerField } from './time-picker-field';

type FieldProps = { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; required?: boolean; hint?: string; multiline?: boolean; dateFormat?: 'report'; timePicker?: boolean; disabled?: boolean; fullWidth?: boolean; isDateMarked?: (dateKey: string) => boolean };

type ActivityDetailsProps = {
  activityGroups: ActivityDateGroup[];
  draft: ReportDraft;
  duration: number | null;
  wide: boolean;
  compact: boolean;
  smallPhone: boolean;
  isCalendarDateMarked: (dateKey: string) => boolean;
  updateActivityGroupDate: (ids: string[], value: string) => void;
  moveActivity: (id: string, direction: -1 | 1, ids: string[]) => void;
  duplicateActivity: (id: string) => void;
  removeActivity: (id: string) => void;
  updateActivity: <K extends keyof Activity>(id: string, key: K, value: Activity[K]) => void;
  selectActivityDescriptionOption: (id: string, value: ActivityDescriptionOption) => void;
  toggleActivityDescriptionEditing: (activity: Activity) => void;
  addActivityToGroup: (date: string) => void;
};

export function ActivityDetails({
  activityGroups, draft, duration, wide, compact, smallPhone, isCalendarDateMarked,
  updateActivityGroupDate, moveActivity, duplicateActivity, removeActivity, updateActivity,
  selectActivityDescriptionOption, toggleActivityDescriptionEditing, addActivityToGroup,
}: ActivityDetailsProps) {
  return <>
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
                {canDelete && <Pressable accessibilityRole="button" accessibilityLabel={`Hapus kegiatan ${groupActivityIndex + 1}`} onPress={() => removeActivity(activity.id)} style={[styles.activityActionButton, styles.activityDeleteButton, styles.activityActionButtonInline, smallPhone && styles.activityDeleteButtonSmallPhone]}><Text style={[styles.activityDeleteText, smallPhone && styles.activityIconSmallPhone]}>{smallPhone ? '×' : 'Hapus'}</Text></Pressable>}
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
  </>;
}

export function Section(props: { number: string; title: string; description: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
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

export function Field({ label, value, onChangeText, placeholder, required, hint, multiline, dateFormat, timePicker, disabled, fullWidth, isDateMarked }: FieldProps) {
  return <View style={[styles.field, fullWidth && styles.fieldFullWidth]}><Text style={styles.fieldLabel}>{label}{required ? <Text style={styles.required}> *</Text> : null}</Text>{disabled ? <View style={[styles.input, styles.inputDisabled, multiline && styles.textArea]}><Text style={{ color: value ? colors.inkSoft : colors.mutedSoft, fontSize: 14 }}>{value || placeholder || ''}</Text></View> : dateFormat ? <DatePickerField value={value} onChangeText={onChangeText} accessibilityLabel={label} format={dateFormat} isDateMarked={isDateMarked} /> : timePicker ? <TimePickerField value={value} onChangeText={onChangeText} accessibilityLabel={label} /> : <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedSoft} style={[styles.input, multiline && styles.textArea]} multiline={multiline} textAlignVertical={multiline ? 'top' : 'center'} />}{hint ? <Text style={styles.hint}>{hint}</Text> : null}</View>;
}

export function Choice(props: { compact: boolean; active: boolean; title: string; subtitle?: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={props.title} accessibilityState={{ selected: props.active }} onPress={props.onPress} style={[styles.choice, props.compact && styles.choiceCompact, props.style, props.active && styles.choiceActive]}><View style={[styles.radio, props.active && styles.radioActive]}>{props.active && <View style={styles.radioDot} />}</View><View style={{ flex: 1 }}><Text style={[styles.choiceTitle, props.active && styles.choiceTitleActive]}>{props.title}</Text>{props.subtitle ? <Text style={styles.choiceSubtitle}>{props.subtitle}</Text> : null}</View></Pressable>;
}

const styles = StyleSheet.create({
  section: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderLeftWidth: 4, borderRadius: 16, marginBottom: 14, overflow: 'hidden', ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) },
  sectionWeb: { backgroundColor: 'rgba(247,252,252,0.7)', borderColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderLeftWidth: 4, borderRadius: 14, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 9px 24px rgba(14,76,67,0.075), inset 0 1px 0 rgba(255,255,255,0.92)' },
  sectionHeader: { flexDirection: 'row', gap: 11, alignItems: 'center', paddingHorizontal: 18, paddingTop: 17, paddingBottom: 15, backgroundColor: colors.blueSoft, borderBottomWidth: 1, borderBottomColor: colors.blueLine },
  sectionHeaderWeb: { backgroundColor: 'rgba(230,245,243,0.82)', paddingTop: 16, paddingBottom: 14 },
  sectionNumber: { width: 29, height: 29, borderRadius: 4, backgroundColor: colors.blueLine, alignItems: 'center', justifyContent: 'center' },
  sectionNumberText: { color: colors.blueDeep, fontSize: 12, fontWeight: '700' },
  sectionTitle: { color: colors.inkSoft, fontSize: 16, fontWeight: '600' },
  sectionDescription: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  sectionBody: { borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 20 },
  sectionHeaderSmallPhone: { gap: 9, paddingHorizontal: 13, paddingTop: 14, paddingBottom: 13 },
  sectionBodySmallPhone: { paddingHorizontal: 13, paddingTop: 14, paddingBottom: 16 },
  choiceRow: { flexDirection: 'row', gap: 9, marginBottom: 12 },
  choiceColumn: { flexDirection: 'column' },
  choice: { minHeight: 52, flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 10, flexDirection: 'row', gap: 9, alignItems: 'center' },
  choiceCompact: { flex: 0, width: '100%' },
  choiceActive: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: colors.blue },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue },
  choiceTitle: { color: colors.muted, fontSize: 12, fontWeight: '500' },
  choiceTitleActive: { color: colors.blue },
  choiceSubtitle: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { flexGrow: 1, flexBasis: '47%', minWidth: 180, marginBottom: 2 },
  fieldFullWidth: { flexBasis: '100%', minWidth: 0 },
  activityTypeField: { flexBasis: '100%', minWidth: 0 },
  fieldLabel: { color: colors.ink, fontSize: 14, fontWeight: '600', marginBottom: 7 },
  required: { color: colors.danger },
  input: { minHeight: 50, borderWidth: 1.5, borderColor: colors.line, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 10, color: colors.ink, fontSize: 15, backgroundColor: colors.surface },
  inputDisabled: { backgroundColor: colors.surfaceMuted, borderColor: colors.blueLine, color: colors.ink },
  textArea: { minHeight: 96, paddingTop: 12 },
  hint: { color: colors.muted, fontSize: 11, marginTop: 5, lineHeight: 16 },
  pairColumn: { flexDirection: 'column' },
  activityGroupDateRow: { flexDirection: 'row', marginBottom: 10 },
  activityCard: { borderWidth: 1.5, borderColor: colors.line, borderLeftWidth: 4, borderLeftColor: colors.blueLine, borderRadius: 15, padding: 16, marginBottom: 14, backgroundColor: colors.surface, ...shadows.card, ...(Platform.OS !== 'web' ? glassSurface : {}) },
  activityCardSmallPhone: { padding: 11, borderRadius: 12 },
  activityHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 11 },
  activityNumber: { width: 27, height: 27, borderRadius: 4, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' },
  activityNumberText: { color: colors.blueDeep, fontSize: 11, fontWeight: '600' },
  activityHeading: { flex: 1, minWidth: 0 },
  activityTitle: { color: colors.inkSoft, fontSize: 12, fontWeight: '500' },
  activitySubtitle: { color: colors.mutedSoft, fontSize: 10, marginTop: 3 },
  timePair: { flexDirection: 'row', gap: 8, flexGrow: 1, flexBasis: '100%' },
  timePairWide: { flexBasis: '100%' },
  addActivity: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderColor: colors.accent },
  addText: { color: colors.accent, fontSize: 14, fontWeight: '500' },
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
});

export { styles as reportFormStyles };

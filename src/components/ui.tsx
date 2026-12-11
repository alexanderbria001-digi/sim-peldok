import { InteractivePressable as Pressable } from './interactive-pressable';
import { Platform, StyleSheet, View, useWindowDimensions, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import type { ReactNode } from 'react';
import { AppText } from './app-text';
import { BrandLockup } from './brand';
import { colors, glassSurface, shadows } from '../lib/theme';

export function PageHeader({
  eyebrow,
  title,
  description,
  rightContent,
  brand = false,
  style,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  rightContent?: ReactNode;
  brand?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { width } = useWindowDimensions();
  const compact = width < 720;
  const smallPhone = width < 380;
  const web = Platform.OS === 'web';
  return <View style={[styles.pageHeader, web && styles.pageHeaderWeb, compact && styles.pageHeaderCompact, web && compact && styles.pageHeaderWebCompact, smallPhone && styles.pageHeaderSmallPhone, style]}>
    <View style={styles.headerCopy}>
      {brand ? <BrandLockup size={smallPhone ? 20 : web ? 21 : 25} style={[styles.brand, web && styles.brandWeb]} /> : null}
      <AppText style={[styles.eyebrow, web && styles.eyebrowWeb]}>{eyebrow}</AppText>
      <AppText accessibilityRole="header" style={[styles.title, web && styles.titleWeb, compact && styles.titleCompact, web && compact && styles.titleWebCompact, smallPhone && styles.titleSmallPhone]}>{title}</AppText>
      {description ? <AppText style={[styles.description, web && styles.descriptionWeb, smallPhone && styles.descriptionSmallPhone]}>{description}</AppText> : null}
    </View>
    {rightContent ? <View style={[styles.headerActions, compact && styles.headerActionsCompact, web && styles.headerActionsWeb, web && compact && styles.headerActionsWebCompact]}>{rightContent}</View> : null}
  </View>;
}

export function SurfaceCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.surfaceCard, shadows.card, glassSurface, Platform.OS === 'web' && styles.surfaceCardWeb, style]}>{children}</View>;
}

type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'danger';

export function ActionButton({
  label,
  onPress,
  disabled,
  variant = 'primary',
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: NonNullable<PressableProps['onPress']>;
  disabled?: boolean;
  variant?: ButtonVariant;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel ?? label}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [styles.button, styles[`button_${variant}`], Platform.OS === 'web' && styles.buttonWeb, pressed && !disabled && styles.buttonPressed, disabled && styles.buttonDisabled, style]}
  >
    <AppText style={[styles.buttonText, styles[`buttonText_${variant}`]]}>{label}</AppText>
  </Pressable>;
}

const styles = StyleSheet.create({
  pageHeader: {
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 18,
    paddingHorizontal: 22,
    paddingVertical: 20,
    marginBottom: 20,
    borderWidth: 1.5,
    borderLeftWidth: 5,
    borderLeftColor: colors.blue,
    borderRadius: 18,
    ...shadows.card,
    ...glassSurface,
  },
  pageHeaderWeb: {
    minHeight: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    paddingHorizontal: 18,
    paddingVertical: 14,
    marginBottom: 24,
    backgroundColor: 'rgba(255,255,255,0.58)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.82)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.88)',
    borderLeftWidth: 0,
    borderRadius: 15,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    backdropFilter: 'blur(10px)',
    boxShadow: '0 8px 22px rgba(30,58,100,0.055), inset 0 1px 0 rgba(255,255,255,0.9)',
  },
  pageHeaderWebCompact: { alignItems: 'stretch', gap: 12, paddingVertical: 4, marginBottom: 20 },
  pageHeaderCompact: {
    flexDirection: 'column',
    gap: 12,
    paddingHorizontal: 17,
    paddingVertical: 17,
    borderRadius: 16,
  },
  pageHeaderSmallPhone: { gap: 10, paddingHorizontal: 13, paddingVertical: 14, marginBottom: 16, borderRadius: 14 },
  headerCopy: { flex: 1, minWidth: 0 },
  brand: { marginBottom: 14 },
  brandWeb: { marginBottom: 7 },
  eyebrow: { color: colors.blueDeep, fontSize: 11, fontWeight: '700', letterSpacing: 1.15, lineHeight: 16 },
  eyebrowWeb: { color: colors.blue, fontSize: 10, letterSpacing: 1.1, lineHeight: 15 },
  title: { color: colors.ink, fontSize: 29, lineHeight: 36, fontWeight: '700', marginTop: 4 },
  titleCompact: { fontSize: 25, lineHeight: 31 },
  titleSmallPhone: { fontSize: 23, lineHeight: 29 },
  titleWeb: { fontSize: 31, lineHeight: 38, fontWeight: '700', letterSpacing: -0.55, marginTop: 3 },
  titleWebCompact: { fontSize: 27, lineHeight: 34 },
  description: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 6, maxWidth: 760 },
  descriptionWeb: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 5, maxWidth: 780 },
  descriptionSmallPhone: { fontSize: 13, lineHeight: 19 },
  headerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
  headerActionsCompact: { alignSelf: 'stretch', justifyContent: 'flex-end' },
  headerActionsWeb: { alignSelf: 'center', gap: 10 },
  headerActionsWebCompact: { alignSelf: 'stretch', justifyContent: 'space-between' },
  surfaceCard: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 16,
  },
  surfaceCardWeb: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.92)', borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', boxShadow: '0 10px 28px rgba(30,58,100,0.075), inset 0 1px 0 rgba(255,255,255,0.9)' },
  button: {
    minHeight: 48,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderRadius: 11,
    paddingHorizontal: 17,
    paddingVertical: 10,
  },
  buttonWeb: { borderRadius: 9, minHeight: 44, boxShadow: '0 1px 2px rgba(16, 36, 59, 0.08)', transitionDuration: '160ms', cursor: 'pointer' },
  button_primary: { backgroundColor: colors.blueDeep, borderColor: colors.blueDeep, ...shadows.button },
  button_secondary: { backgroundColor: colors.accent, borderColor: colors.accent, ...shadows.button },
  button_subtle: { backgroundColor: colors.surface, borderColor: colors.line },
  button_danger: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerSoft },
  buttonPressed: { opacity: 0.84, transform: [{ scale: 0.985 }] },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  buttonText_primary: { color: '#FFFFFF' },
  buttonText_secondary: { color: '#FFFFFF' },
  buttonText_subtle: { color: colors.inkSoft },
  buttonText_danger: { color: colors.danger },
});

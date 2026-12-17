import { Link } from 'expo-router';
import { InteractivePressable as Pressable } from './interactive-pressable';
import { useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions, type TextInputProps } from 'react-native';
import { colors, glassSurface, pageBackground, shadows } from '../lib/theme';
import { AppText as Text, AppTextInput as TextInput } from './app-text';
import { BrandLockup } from './brand';

export function AuthFrame({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const smallPhone = width < 380;
  const web = Platform.OS === 'web';
  return <ScrollView style={web ? styles.scrollWeb : undefined} contentContainerStyle={[styles.page, web && styles.pageWeb, smallPhone && styles.pageSmallPhone]} keyboardShouldPersistTaps="handled">
    <View style={[styles.card, web && styles.cardWeb, wide && styles.cardWide]}>
      <View style={[styles.hero, web && styles.heroWeb, wide && styles.heroWide, smallPhone && styles.heroSmallPhone]}>
        <BrandLockup size={smallPhone ? 29 : 34} tone="light" style={styles.brand} />
        <View style={styles.heroCopy}>
          <Text style={[styles.eyebrow, web && styles.eyebrowWeb]}>{eyebrow}</Text>
          <Text accessibilityRole="header" style={[styles.title, web && styles.titleWeb, smallPhone && styles.titleSmallPhone]}>{title}</Text>
          <Text style={[styles.description, web && styles.descriptionWeb, smallPhone && styles.descriptionSmallPhone]}>{description}</Text>
        </View>
        <View style={styles.heroFooter}>
          <View style={[styles.heroMarker, web && styles.heroMarkerWeb]} />
          <Text style={styles.heroFooterText}>Penyusunan laporan dalam satu ruang kerja.</Text>
        </View>
      </View>
      <View style={[styles.content, wide && styles.contentWide, web && styles.contentWeb, smallPhone && styles.contentSmallPhone]}>{children}</View>
    </View>
    <Text style={[styles.footer, web && styles.footerWeb]}>Sistem Penyusunan E-Laporan</Text>
  </ScrollView>;
}

export function AuthField({ label, secureTextEntry, requiredIndicator, ...props }: TextInputProps & { label: string; requiredIndicator?: boolean }) {
  const isPassword = Boolean(secureTextEntry);
  const [showPassword, setShowPassword] = useState(false);
  return <View style={styles.field}>
    <Text style={styles.label}>{label}{requiredIndicator ? <Text style={styles.required}> *</Text> : null}</Text>
    <View style={isPassword ? styles.passwordField : undefined}>
      <TextInput
        placeholderTextColor={colors.mutedSoft}
        style={[styles.input, isPassword && styles.passwordInput]}
        secureTextEntry={isPassword && !showPassword}
        autoCapitalize="none"
        {...props}
      />
      {isPassword ? <Pressable
        accessibilityRole="button"
        accessibilityLabel={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
        accessibilityState={{ selected: showPassword }}
        onPress={() => setShowPassword((current) => !current)}
        style={styles.visibilityToggle}
      ><View style={styles.eyeOutline}><View style={styles.eyePupil} />{!showPassword ? <View style={styles.eyeSlash} /> : null}</View></Pressable> : null}
    </View>
  </View>;
}

export function AuthButton({ label, onPress, disabled = false, secondary = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable
    accessibilityRole="button"
    onPress={onPress}
    disabled={disabled}
    style={({ pressed }) => [styles.button, Platform.OS === 'web' && styles.buttonWeb, secondary && styles.secondaryButton, disabled && styles.disabled, pressed && !disabled && styles.buttonPressed]}
  ><Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text></Pressable>;
}

export function AuthMessage({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'error' | 'success' }) {
  return <View style={[styles.message, kind === 'error' && styles.errorMessage, kind === 'success' && styles.successMessage]}>
    <Text style={[styles.messageText, kind === 'error' && styles.errorText, kind === 'success' && styles.successText]}>{children}</Text>
  </View>;
}

export function AuthBackToLogin() {
  return <Link href="/login" asChild>
    <Pressable style={styles.backToLogin}>
      <Text style={styles.backToLoginText}>← Kembali ke masuk</Text>
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  backToLogin: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingTop: 8 },
  backToLoginText: { color: colors.accent, fontSize: 12, fontWeight: '500' },
  page: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 28, backgroundColor: colors.page },
  pageSmallPhone: { paddingHorizontal: 14, paddingVertical: 20 },
  scrollWeb: { backgroundColor: colors.page, ...pageBackground },
  pageWeb: { paddingHorizontal: 40, paddingVertical: 48, backgroundColor: 'transparent', ...pageBackground },
  card: { width: '100%', maxWidth: 520, overflow: 'hidden', borderRadius: 20, borderWidth: 1.5, borderTopWidth: 4, borderTopColor: colors.accent, ...shadows.card, ...glassSurface },
  cardWeb: { maxWidth: 1080, borderWidth: 1, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.92)', borderColor: 'rgba(255,255,255,0.92)', backgroundColor: 'rgba(247,252,252,0.7)', borderRadius: 16, backdropFilter: 'blur(20px) saturate(155%)', boxShadow: '0 16px 44px rgba(14, 76, 67, 0.10), inset 0 1px 0 rgba(255,255,255,0.92)' },
  cardWide: { flexDirection: 'row', maxWidth: 1000, minHeight: 570 },
  heroWeb: { backgroundColor: colors.blueDeep },
  hero: { paddingHorizontal: 25, paddingTop: 25, paddingBottom: 24, backgroundColor: colors.blueDeep },
  heroSmallPhone: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 19 },
  heroWide: { width: '41%', justifyContent: 'space-between', paddingHorizontal: 32, paddingVertical: 34 },
  brand: { marginBottom: 24 },
  heroCopy: { maxWidth: 430 },
  eyebrow: { color: colors.accentBright, fontSize: 12, lineHeight: 17, letterSpacing: 1.1, fontWeight: '700' },
  eyebrowWeb: { color: colors.accentBright, fontSize: 11, letterSpacing: 1.25 },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '700', lineHeight: 38, marginTop: 7 },
  titleWeb: { fontSize: 34, lineHeight: 42, letterSpacing: -0.5 },
  titleSmallPhone: { fontSize: 27, lineHeight: 34 },
  description: { color: '#EDF3FF', fontSize: 14, lineHeight: 22, marginTop: 8 },
  descriptionWeb: { fontSize: 15, lineHeight: 23, marginTop: 10 },
  descriptionSmallPhone: { fontSize: 13, lineHeight: 19, marginTop: 7 },
  heroFooter: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 22 },
  heroMarker: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.accentBright },
  heroMarkerWeb: { width: 9, height: 9, borderRadius: 5 },
  heroFooterText: { color: '#E5EDFA', fontSize: 12, lineHeight: 18 },
  content: { paddingHorizontal: 25, paddingVertical: 24 },
  contentSmallPhone: { paddingHorizontal: 18, paddingVertical: 19 },
  contentWide: { flex: 1, justifyContent: 'center', paddingHorizontal: 44, paddingVertical: 38 },
  contentWeb: { paddingHorizontal: 46, paddingVertical: 42, backgroundColor: 'rgba(247,252,252,0.68)', backdropFilter: 'blur(20px) saturate(155%)' },
  field: { marginBottom: 15 },
  label: { color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: '600', marginBottom: 7 },
  required: { color: colors.danger },
  input: { minHeight: 50, borderColor: colors.line, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 10, color: colors.ink, fontSize: 15, backgroundColor: colors.surface },
  passwordField: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 50 },
  visibilityToggle: { position: 'absolute', right: 2, top: 2, bottom: 2, width: 46, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  eyeOutline: { width: 20, height: 13, borderWidth: 1.5, borderColor: colors.muted, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  eyePupil: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.blue },
  eyeSlash: { position: 'absolute', width: 23, height: 1.5, backgroundColor: colors.muted, transform: [{ rotate: '-35deg' }] },
  button: { minHeight: 50, backgroundColor: colors.blueDeep, borderWidth: 1, borderColor: colors.blueDeep, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 8, ...shadows.button },
  buttonWeb: { minHeight: 48, borderRadius: 9, boxShadow: '0 2px 5px rgba(23, 59, 112, 0.14)' },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryButton: { backgroundColor: colors.surface, borderColor: colors.line },
  secondaryButtonText: { color: colors.inkSoft },
  buttonPressed: { opacity: 0.86, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.5 },
  message: { backgroundColor: colors.blueSoft, padding: 13, borderRadius: 11, marginBottom: 13, borderWidth: 1, borderColor: colors.blueLine, borderLeftWidth: 4, borderLeftColor: colors.blue },
  messageText: { color: colors.blueDeep, fontSize: 13, lineHeight: 19 },
  errorMessage: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerSoft, borderLeftColor: colors.danger },
  errorText: { color: colors.danger },
  successMessage: { backgroundColor: colors.successSoft, borderColor: colors.successSoft, borderLeftColor: colors.success },
  successText: { color: colors.success },
  footer: { color: colors.muted, fontSize: 12, marginTop: 15 },
  footerWeb: { color: colors.mutedSoft, fontSize: 12, letterSpacing: 0.2, marginTop: 18 },
});

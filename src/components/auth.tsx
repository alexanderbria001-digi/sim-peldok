import { colors, shadows } from '../lib/theme';
import { Pressable, ScrollView, StyleSheet, View, type TextInputProps } from 'react-native';
import { AppText as Text, AppTextInput as TextInput } from './app-text';
import { BrandLockup } from './brand';
import { useState } from 'react';
import type { ReactNode } from 'react';

export function AuthFrame({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <View style={styles.card}>
      <View style={styles.hero}>
        <BrandLockup size={34} tone="light" style={styles.brand} />
        <Text style={styles.eyebrow}>{eyebrow}</Text><Text style={styles.title}>{title}</Text><Text style={styles.description}>{description}</Text>
      </View>
      <View style={styles.content}>{children}</View>
    </View>
    <Text style={styles.footer}>Sistem Penyusunan E-Laporan</Text>
  </ScrollView>;
}

export function AuthField({ label, secureTextEntry, requiredIndicator, ...props }: TextInputProps & { label: string; requiredIndicator?: boolean }) {
  const isPassword = Boolean(secureTextEntry);
  const [showPassword, setShowPassword] = useState(false);
  return <View style={styles.field}><Text style={styles.label}>{label}{requiredIndicator ? <Text style={{ color: colors.danger }}> *</Text> : null}</Text><View style={isPassword ? styles.passwordField : undefined}><TextInput placeholderTextColor={colors.mutedSoft} style={[styles.input, isPassword && styles.passwordInput]} secureTextEntry={isPassword && !showPassword} autoCapitalize="none" {...props} />{isPassword ? <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} accessibilityState={{ selected: showPassword }} onPress={() => setShowPassword((current) => !current)} style={styles.visibilityToggle}><View style={styles.eyeOutline}><View style={styles.eyePupil} />{!showPassword ? <View style={styles.eyeSlash} /> : null}</View></Pressable> : null}</View></View>;
}

export function AuthButton({ label, onPress, disabled = false, secondary = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable onPress={onPress} disabled={disabled} style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text></Pressable>;
}

export function AuthMessage({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'error' | 'success' }) {
  return <View style={[styles.message, kind === 'error' && styles.errorMessage, kind === 'success' && styles.successMessage]}><Text style={[styles.messageText, kind === 'error' && styles.errorText, kind === 'success' && styles.successText]}>{children}</Text></View>;
}

const styles = StyleSheet.create({
  page: { minHeight: '100%', justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: colors.page },
  card: { width: '100%', maxWidth: 480, backgroundColor: colors.surface, borderRadius: 18, padding: 0, borderWidth: 2, borderColor: colors.line, borderTopWidth: 5, borderTopColor: colors.accentBright, ...shadows.raised },
  hero: { paddingHorizontal: 26, paddingTop: 26, paddingBottom: 22, backgroundColor: colors.blueDeep, borderTopLeftRadius: 13, borderTopRightRadius: 13 }, brand: { marginBottom: 23 },
  eyebrow: { color: colors.accentBright, fontSize: 12, letterSpacing: 0.6, fontWeight: '700' }, title: { color: colors.surface, fontSize: 30, fontWeight: '700', lineHeight: 37, marginTop: 7 }, description: { color: '#E7EEFF', fontSize: 14, lineHeight: 21, marginTop: 7 }, content: { marginTop: 0, paddingHorizontal: 26, paddingTop: 22, paddingBottom: 26 }, field: { marginBottom: 15 }, label: { color: colors.inkSoft, fontSize: 13, fontWeight: '600', marginBottom: 7 }, input: { minHeight: 50, borderWidth: 1.5, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 10, color: colors.inkSoft, fontSize: 15, backgroundColor: colors.surface }, passwordField: { position: 'relative', justifyContent: 'center' }, passwordInput: { paddingRight: 48 }, visibilityToggle: { position: 'absolute', right: 4, top: 0, bottom: 0, width: 40, alignItems: 'center', justifyContent: 'center' }, eyeOutline: { width: 19, height: 12, borderWidth: 1.5, borderColor: colors.muted, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, eyePupil: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.blue }, eyeSlash: { position: 'absolute', width: 22, height: 1.5, backgroundColor: colors.muted, transform: [{ rotate: '-35deg' }] },
  button: { minHeight: 50, backgroundColor: colors.accent, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 8, ...shadows.card }, buttonText: { color: colors.surface, fontSize: 14, fontWeight: '600' }, secondaryButton: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line }, secondaryButtonText: { color: colors.inkSoft }, disabled: { opacity: 0.5 },
  message: { backgroundColor: colors.blueSoft, padding: 12, borderRadius: 8, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: colors.blue }, messageText: { color: colors.blueDeep, fontSize: 13, lineHeight: 18 }, errorMessage: { backgroundColor: colors.dangerSoft, borderLeftColor: colors.danger }, errorText: { color: colors.danger }, successMessage: { backgroundColor: colors.successSoft, borderLeftColor: colors.success }, successText: { color: colors.success }, footer: { color: colors.mutedSoft, fontSize: 12, marginTop: 14 },
});

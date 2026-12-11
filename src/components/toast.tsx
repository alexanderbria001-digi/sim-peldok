import { InteractivePressable as Pressable } from './interactive-pressable';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { colors, glassSurface, shadows } from '../lib/theme';

type ToastTone = 'success' | 'info' | 'error';
type ToastMessage = { id: number; text: string; tone: ToastTone };
type ShowToast = (text: string, tone?: ToastTone) => void;

const ToastContext = createContext<ShowToast>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const nextId = useRef(0);

  const showToast = useCallback<ShowToast>((text, tone = 'success') => {
    const cleanText = text.trim();
    if (!cleanText) return;
    nextId.current += 1;
    setToast({ id: nextId.current, text: cleanText, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), toast.tone === 'error' ? 5200 : 3800);
    return () => clearTimeout(timeout);
  }, [toast]);

  return <ToastContext.Provider value={showToast}>
    <View style={styles.provider}>
      {children}
      {toast ? <View pointerEvents="box-none" style={styles.layer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${toastTitle(toast.tone)}: ${toast.text}. Tutup pemberitahuan.`}
          accessibilityHint="Ketuk untuk menutup pemberitahuan."
          accessibilityLiveRegion="polite"
          onPress={() => setToast(null)}
          style={({ pressed }) => [styles.toast, toneStyle(toast.tone), pressed && styles.toastPressed]}
        >
          <View style={[styles.icon, iconStyle(toast.tone)]}>
            <AppText style={styles.iconText}>{toast.tone === 'success' ? '✓' : toast.tone === 'error' ? '!' : 'i'}</AppText>
          </View>
          <View style={styles.copy}>
            <AppText style={[styles.title, titleStyle(toast.tone)]}>{toastTitle(toast.tone)}</AppText>
            <AppText style={styles.message} numberOfLines={4}>{toast.text}</AppText>
          </View>
          <AppText style={styles.close} aria-hidden>×</AppText>
        </Pressable>
      </View> : null}
    </View>
  </ToastContext.Provider>;
}

export function useToast() {
  return useContext(ToastContext);
}

function toastTitle(tone: ToastTone) {
  if (tone === 'error') return 'Belum berhasil';
  if (tone === 'info') return 'Informasi';
  return 'Berhasil';
}

function toneStyle(tone: ToastTone) {
  if (tone === 'error') return styles.toastError;
  if (tone === 'info') return styles.toastInfo;
  return styles.toastSuccess;
}

function iconStyle(tone: ToastTone) {
  if (tone === 'error') return styles.iconError;
  if (tone === 'info') return styles.iconInfo;
  return styles.iconSuccess;
}

function titleStyle(tone: ToastTone) {
  if (tone === 'error') return styles.titleError;
  if (tone === 'info') return styles.titleInfo;
  return styles.titleSuccess;
}

const styles = StyleSheet.create({
  provider: { flex: 1 },
  layer: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000, justifyContent: 'flex-start', alignItems: 'center', paddingHorizontal: 15, paddingTop: 14 },
  toast: { width: '100%', maxWidth: 560, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12, paddingHorizontal: 13, borderWidth: 2, borderRadius: 13, ...shadows.raised, ...glassSurface },
  toastSuccess: { backgroundColor: colors.successSoft, borderColor: colors.success },
  toastInfo: { backgroundColor: colors.blueSoft, borderColor: colors.blue },
  toastError: { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
  toastPressed: { opacity: 0.9 },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  iconSuccess: { backgroundColor: colors.success },
  iconInfo: { backgroundColor: colors.blueDeep },
  iconError: { backgroundColor: colors.danger },
  iconText: { color: colors.surface, fontSize: 16, fontWeight: '700', lineHeight: 20 },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: 12, fontWeight: '700', marginBottom: 2 },
  titleSuccess: { color: colors.success },
  titleInfo: { color: colors.blueDeep },
  titleError: { color: colors.danger },
  message: { color: colors.inkSoft, fontSize: 13, lineHeight: 18 },
  close: { color: colors.muted, fontSize: 20, lineHeight: 24, paddingHorizontal: 3 },
});

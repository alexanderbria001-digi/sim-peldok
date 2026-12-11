import {
  StyleSheet,
  Platform,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  useWindowDimensions,
} from 'react-native';
import { colors } from '../lib/theme';

function opticalSize(style: TextStyle | null | undefined) {
  const fontSize = style?.fontSize;
  return typeof fontSize === 'number' && fontSize >= 28 ? 32 : 14;
}

function fontStyle(style: TextStyle | null | undefined, compactScreen: boolean): TextStyle {
  const fontSize = style?.fontSize;
  const display = typeof fontSize === 'number' && fontSize >= 24;
  const readableFontSize = typeof fontSize === 'number' && fontSize < (compactScreen ? 10 : 12)
    ? (compactScreen ? 10 : 12)
    : fontSize;
  const scaledFontSize = compactScreen && typeof readableFontSize === 'number' && readableFontSize >= 12
    ? Math.max(11, readableFontSize * 0.9)
    : readableFontSize;
  const minimumLineHeight = typeof scaledFontSize === 'number' ? Math.ceil(scaledFontSize * 1.2) : undefined;
  const clearerSmallText = Platform.OS === 'web' && typeof fontSize === 'number' && fontSize <= 14 && style?.fontWeight === '500';
  return {
    fontFamily: display ? 'ManropeVariable' : 'InterVariable',
    fontVariationSettings: display ? undefined : "'opsz' " + opticalSize(style),
    ...(clearerSmallText ? { fontWeight: '600' as const } : {}),
    ...(scaledFontSize !== undefined ? { fontSize: scaledFontSize } : {}),
    ...(style?.lineHeight !== undefined && compactScreen
      ? { lineHeight: Math.max(minimumLineHeight ?? 0, style.lineHeight * 0.9) }
      : minimumLineHeight !== undefined && style?.lineHeight !== undefined && style.lineHeight < minimumLineHeight
        ? { lineHeight: minimumLineHeight }
      : {}),
  };
}

export function AppText({ style, ...props }: TextProps) {
  const { width } = useWindowDimensions();
  const flattenedStyle = StyleSheet.flatten(style);
  return (
    <NativeText
      {...props}
      style={[style, fontStyle(flattenedStyle, width < 400)]}
    />
  );
}

export function AppTextInput({ style, ...props }: TextInputProps) {
  const { width } = useWindowDimensions();
  const flattenedStyle = StyleSheet.flatten([styles.inputBase, style]);
  return (
    <NativeTextInput
      {...props}
      style={[styles.inputBase, style, fontStyle(flattenedStyle, width < 400), Platform.OS === 'web' ? styles.webInput : undefined]}
    />
  );
}

const styles = StyleSheet.create({
  inputBase: {
    minHeight: 48,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 11,
    backgroundColor: colors.surface,
    color: colors.inkSoft,
    fontSize: 14,
  },
  webInput: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    boxShadow: '0 1px 2px rgba(16, 36, 59, 0.035)',
  },
});

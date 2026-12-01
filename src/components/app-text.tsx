import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';

function opticalSize(style: TextStyle | null | undefined) {
  const fontSize = style?.fontSize;
  return typeof fontSize === 'number' && fontSize >= 28 ? 32 : 14;
}

function fontStyle(style: TextStyle | null | undefined): TextStyle {
  const fontSize = style?.fontSize;
  const display = typeof fontSize === 'number' && fontSize >= 24;
  const readableFontSize = typeof fontSize === 'number' && fontSize < 11 ? 11 : fontSize;
  const minimumLineHeight = typeof readableFontSize === 'number' ? Math.ceil(readableFontSize * 1.2) : undefined;
  return {
    fontFamily: display ? 'ManropeVariable' : 'InterVariable',
    fontVariationSettings: display ? undefined : "'opsz' " + opticalSize(style),
    ...(readableFontSize !== undefined ? { fontSize: readableFontSize } : {}),
    ...(minimumLineHeight !== undefined && style?.lineHeight !== undefined && style.lineHeight < minimumLineHeight
      ? { lineHeight: minimumLineHeight }
      : {}),
  };
}

export function AppText({ style, ...props }: TextProps) {
  const flattenedStyle = StyleSheet.flatten(style);
  return (
    <NativeText
      {...props}
      style={[style, fontStyle(flattenedStyle)]}
    />
  );
}

export function AppTextInput({ style, ...props }: TextInputProps) {
  const flattenedStyle = StyleSheet.flatten(style);
  return (
    <NativeTextInput
      {...props}
      style={[style, fontStyle(flattenedStyle)]}
    />
  );
}

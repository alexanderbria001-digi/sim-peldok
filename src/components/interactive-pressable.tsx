import { forwardRef, useState } from 'react';
import { Platform, Pressable as NativePressable, StyleSheet, type PressableInstance, type PressableProps } from 'react-native';
import { colors } from '../lib/theme';

type InteractivePressableProps = PressableProps & { feedback?: boolean; hoverScale?: number; pressScale?: number };

export const InteractivePressable = forwardRef<PressableInstance, InteractivePressableProps>(function InteractivePressable({
  style,
  disabled,
  feedback = true,
  hoverScale = 1.02,
  pressScale = 0.975,
  android_ripple,
  onFocus,
  onBlur,
  onHoverIn,
  onHoverOut,
  ...props
}, ref) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  return <NativePressable
    {...props}
    ref={ref}
    disabled={disabled}
    android_ripple={android_ripple ?? (Platform.OS === 'android' ? { color: 'rgba(37,99,235,0.13)' } : undefined)}
    onFocus={(event) => { setFocused(true); onFocus?.(event); }}
    onBlur={(event) => { setFocused(false); onBlur?.(event); }}
    onHoverIn={(event) => { setHovered(true); onHoverIn?.(event); }}
    onHoverOut={(event) => { setHovered(false); onHoverOut?.(event); }}
    style={(state) => {
      const baseStyle = typeof style === 'function' ? style(state) : style;
      const flattenedStyle = StyleSheet.flatten(baseStyle);
      const existingTransform = Array.isArray(flattenedStyle?.transform) ? flattenedStyle.transform : [];
      const showHover = feedback && !disabled && Platform.OS === 'web' && hovered && !state.pressed;
      const showPress = feedback && !disabled && state.pressed;
      return [
        baseStyle,
        (showHover || showPress) && {
          opacity: showPress ? 0.84 : undefined,
          transform: [...existingTransform, { scale: showPress ? pressScale : hoverScale }],
          filter: Platform.OS === 'web' ? [{ brightness: showPress ? 0.98 : 1.04 }] : undefined,
        },
        Platform.OS === 'web' && styles.web,
        feedback && !disabled && Platform.OS === 'web' && focused && styles.focused,
      ];
    }}
  />;
});

InteractivePressable.displayName = 'InteractivePressable';

const styles = StyleSheet.create({
  web: { cursor: 'pointer', transitionDuration: '150ms', transitionProperty: 'opacity, transform, filter, box-shadow' },
  focused: { outlineColor: colors.blue, outlineOffset: 2, outlineStyle: 'solid', outlineWidth: 2 },
});

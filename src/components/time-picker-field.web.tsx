import { createElement, useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type UIEvent } from 'react';
import { createPortal } from 'react-dom';
import { colors } from '../lib/theme';

const WEB_MENU_HEIGHT = 180;
const WEB_OPTION_HEIGHT = 36;
const WEB_LOOP_CYCLES = 5;

type WebTimePart = 'hours' | 'minutes';
type WebMenuAnchor = { top: number; left: number; width: number };
type InteractiveHtmlButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { style?: CSSProperties };

function InteractiveHtmlButton({ style, onPointerEnter, onPointerLeave, onPointerDown, onPointerUp, onPointerCancel, onFocus, onBlur, onKeyDown, onKeyUp, ...props }: InteractiveHtmlButtonProps) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);

  return createElement('button', {
    ...props,
    style: {
      ...style,
      cursor: 'pointer',
      transition: 'opacity 150ms ease, transform 150ms ease, filter 150ms ease, box-shadow 150ms ease',
      opacity: pressed ? 0.84 : style?.opacity,
      transform: pressed ? 'scale(0.975)' : hovered ? 'translateY(-1px) scale(1.02)' : style?.transform,
      filter: pressed ? 'brightness(0.98)' : hovered ? 'brightness(1.04)' : style?.filter,
      boxShadow: hovered ? '0 4px 11px rgba(23,59,112,0.14)' : style?.boxShadow,
      outline: focused ? `2px solid ${colors.blue}` : style?.outline,
      outlineOffset: focused ? 2 : style?.outlineOffset,
    },
    onPointerEnter: (event) => { if (event.pointerType === 'mouse') setHovered(true); onPointerEnter?.(event as unknown as ReactPointerEvent<HTMLButtonElement>); },
    onPointerLeave: (event) => { setHovered(false); setPressed(false); onPointerLeave?.(event as unknown as ReactPointerEvent<HTMLButtonElement>); },
    onPointerDown: (event) => { setPressed(true); onPointerDown?.(event as unknown as ReactPointerEvent<HTMLButtonElement>); },
    onPointerUp: (event) => { setPressed(false); onPointerUp?.(event as unknown as ReactPointerEvent<HTMLButtonElement>); },
    onPointerCancel: (event) => { setPressed(false); onPointerCancel?.(event as unknown as ReactPointerEvent<HTMLButtonElement>); },
    onFocus: (event) => { setFocused(true); onFocus?.(event as unknown as ReactFocusEvent<HTMLButtonElement>); },
    onBlur: (event) => { setFocused(false); setPressed(false); onBlur?.(event as unknown as ReactFocusEvent<HTMLButtonElement>); },
    onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') setPressed(true); onKeyDown?.(event as unknown as ReactKeyboardEvent<HTMLButtonElement>); },
    onKeyUp: (event) => { setPressed(false); onKeyUp?.(event as unknown as ReactKeyboardEvent<HTMLButtonElement>); },
  });
}

type TimePickerFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
};

function parseTime(value: string) {
  const match = value.trim().match(/^(\d{1,2})[.:](\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59 ? { hours, minutes } : null;
}

function formatTime(hours: number, minutes: number) {
  return `${String(hours).padStart(2, '0')}.${String(minutes).padStart(2, '0')}`;
}

function parseManualPart(value: string, maximum: number) {
  if (!/^\d{1,2}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed <= maximum ? parsed : null;
}

export function TimePickerField({ value, onChangeText, accessibilityLabel }: TimePickerFieldProps) {
  const [webOpenPart, setWebOpenPart] = useState<WebTimePart | null>(null);
  const [webMenuAnchor, setWebMenuAnchor] = useState<WebMenuAnchor>({ top: 0, left: 0, width: 132 });
  const [webMenuElement, setWebMenuElement] = useState<HTMLDivElement | null>(null);
  const [webMenuContainerElement, setWebMenuContainerElement] = useState<HTMLDivElement | null>(null);
  const [rootElement, setRootElement] = useState<HTMLDivElement | null>(null);
  const selectedTime = parseTime(value);
  const [manualHoursOverride, setManualHoursOverride] = useState<string | null>(null);
  const [manualMinutesOverride, setManualMinutesOverride] = useState<string | null>(null);
  const manualHours = manualHoursOverride ?? (selectedTime ? String(selectedTime.hours).padStart(2, '0') : '');
  const manualMinutes = manualMinutesOverride ?? (selectedTime ? String(selectedTime.minutes).padStart(2, '0') : '');
  const selectedMenuValue = webOpenPart === 'hours' ? selectedTime?.hours ?? 0 : selectedTime?.minutes ?? 0;

  const applyValue = (hours: number, minutes: number) => {
    const nextValue = formatTime(hours, minutes);
    setManualHoursOverride(null);
    setManualMinutesOverride(null);
    onChangeText(nextValue);
  };

  const updateManualPart = (part: WebTimePart, text: string) => {
    if (!/^\d{0,2}$/.test(text)) return;
    if (part === 'hours') setManualHoursOverride(text);
    else setManualMinutesOverride(text);
    const parsed = parseManualPart(text, part === 'hours' ? 23 : 59);
    if (parsed === null) return;
    const hours = part === 'hours' ? parsed : selectedTime?.hours ?? 0;
    const minutes = part === 'minutes' ? parsed : selectedTime?.minutes ?? 0;
    onChangeText(formatTime(hours, minutes));
  };

  const normalizeManualPart = (part: WebTimePart) => {
    if (part === 'hours') setManualHoursOverride(null);
    else setManualMinutesOverride(null);
  };

  useEffect(() => {
    if (!webOpenPart || !webMenuElement) return;
    const frame = window.requestAnimationFrame(() => {
      const optionCount = webOpenPart === 'hours' ? 24 : 60;
      const centerCycle = Math.floor(WEB_LOOP_CYCLES / 2);
      const targetIndex = centerCycle * optionCount + selectedMenuValue;
      webMenuElement.scrollTop = targetIndex * WEB_OPTION_HEIGHT - (webMenuElement.clientHeight - WEB_OPTION_HEIGHT) / 2;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedMenuValue, webMenuElement, webOpenPart]);

  useEffect(() => {
    if (!webOpenPart) return;
    const closeWhenClickedAway = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootElement?.contains(target) || webMenuContainerElement?.contains(target)) return;
      setWebOpenPart(null);
    };
    document.addEventListener('pointerdown', closeWhenClickedAway);
    return () => document.removeEventListener('pointerdown', closeWhenClickedAway);
  }, [rootElement, webMenuContainerElement, webOpenPart]);

  const openDropdown = (part: WebTimePart, target: HTMLElement) => {
    if (webOpenPart === part) return;
    const rect = target.getBoundingClientRect();
    const width = Math.max(124, rect.width);
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
    const fitsBelow = window.innerHeight - rect.bottom >= WEB_MENU_HEIGHT + 16;
    const top = fitsBelow
      ? rect.bottom + 8
      : Math.min(Math.max(8, rect.top - WEB_MENU_HEIGHT - 8), Math.max(8, window.innerHeight - WEB_MENU_HEIGHT - 8));
    setWebMenuAnchor({ top, left, width });
    setWebOpenPart(part);
  };

  const pickerStyle: CSSProperties = {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    minWidth: 0,
    minHeight: 52,
    border: `1px solid ${colors.blueLine}`,
    borderRadius: 10,
    padding: '5px 7px',
    backgroundColor: colors.surface,
  };
  const segmentStyle: CSSProperties = {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    gap: 2,
    borderRadius: 7,
    padding: '2px 6px',
    backgroundColor: 'transparent',
  };
  const manualInputStyle: CSSProperties = {
    boxSizing: 'border-box',
    width: '100%',
    minWidth: 0,
    height: 32,
    border: `1px solid ${colors.blueLine}`,
    borderRadius: 7,
    padding: '2px 5px',
    color: colors.ink,
    backgroundColor: colors.surface,
    fontFamily: 'InterVariable, sans-serif',
    fontSize: 15,
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
    textAlign: 'center',
    outlineColor: colors.blue,
  };
  const segmentLabelStyle: CSSProperties = {
    color: colors.mutedSoft,
    fontFamily: 'InterVariable, sans-serif',
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: '0.08em',
    lineHeight: '12px',
  };
  const partField = (part: WebTimePart, label: string, manualValue: string) => createElement('div', { style: segmentStyle },
    createElement('span', { style: segmentLabelStyle }, label),
    createElement('input', {
        type: 'text',
        inputMode: 'numeric',
        pattern: '[0-9]*',
        maxLength: 2,
        value: manualValue,
        placeholder: '00',
        'aria-label': `${accessibilityLabel}, input ${label.toLowerCase()}`,
        'aria-invalid': manualValue !== '' && parseManualPart(manualValue, part === 'hours' ? 23 : 59) === null,
        'aria-haspopup': 'listbox',
        'aria-expanded': webOpenPart === part,
        onChange: (event: { currentTarget: HTMLInputElement }) => updateManualPart(part, event.currentTarget.value),
        onFocus: (event: { currentTarget: HTMLInputElement }) => {
          event.currentTarget.select();
          openDropdown(part, event.currentTarget);
        },
        onClick: (event: MouseEvent<HTMLInputElement>) => openDropdown(part, event.currentTarget),
        onBlur: () => normalizeManualPart(part),
        style: {
          ...manualInputStyle,
          backgroundColor: webOpenPart === part ? colors.blueSoft : colors.surface,
          cursor: 'text',
          borderColor: manualValue !== '' && parseManualPart(manualValue, part === 'hours' ? 23 : 59) === null ? colors.danger : colors.blueLine,
        },
      }));

  const dropdownItems: ReturnType<typeof createElement>[] = [];
  if (webOpenPart) {
    const values = Array.from({ length: webOpenPart === 'hours' ? 24 : 60 }, (_, item) => item);
    const currentValue = webOpenPart === 'hours' ? selectedTime?.hours ?? 0 : selectedTime?.minutes ?? 0;
    const selectedHours = selectedTime?.hours ?? 0;
    const selectedMinutes = selectedTime?.minutes ?? 0;
    for (let cycle = 0; cycle < WEB_LOOP_CYCLES; cycle += 1) {
      values.forEach((item) => {
        const selected = item === currentValue;
        const formatted = String(item).padStart(2, '0');
        dropdownItems.push(createElement(InteractiveHtmlButton, {
          key: `${cycle}-${formatted}`,
          type: 'button',
          role: 'option',
          'aria-selected': selected,
          onClick: () => {
            const nextHours = webOpenPart === 'hours' ? item : selectedHours;
            const nextMinutes = webOpenPart === 'minutes' ? item : selectedMinutes;
            applyValue(nextHours, nextMinutes);
            setWebOpenPart(null);
          },
          style: {
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: WEB_OPTION_HEIGHT,
            border: 0,
            borderRadius: 8,
            color: selected ? colors.blueDeep : colors.inkSoft,
            backgroundColor: selected ? colors.blueSoft : 'transparent',
            fontFamily: 'InterVariable, sans-serif',
            fontSize: 14,
            fontWeight: selected ? 700 : 500,
            fontVariantNumeric: 'tabular-nums',
            cursor: 'pointer',
          } satisfies CSSProperties,
        }, formatted));
      });
    }
  }

  const onMenuScroll = (event: UIEvent<HTMLDivElement>) => {
    if (!webOpenPart) return;
    const list = event.currentTarget;
    const optionCount = webOpenPart === 'hours' ? 24 : 60;
    const cycleHeight = optionCount * WEB_OPTION_HEIGHT;
    if (list.scrollTop < cycleHeight) list.scrollTop += cycleHeight * 2;
    else if (list.scrollTop + list.clientHeight > list.scrollHeight - cycleHeight) list.scrollTop -= cycleHeight * 2;
  };

  const menuPortal = webOpenPart && typeof document !== 'undefined' ? createPortal(createElement('div', {
      ref: setWebMenuContainerElement,
      style: {
        position: 'fixed',
        zIndex: 10001,
        top: webMenuAnchor.top,
        left: webMenuAnchor.left,
        width: webMenuAnchor.width,
        height: WEB_MENU_HEIGHT,
        overflow: 'hidden',
        border: `1px solid ${colors.blueLine}`,
        borderRadius: 12,
        backgroundColor: colors.surface,
        boxShadow: '0 14px 32px rgba(16, 35, 58, 0.18)',
      },
    },
    createElement('div', {
      ref: setWebMenuElement,
      role: 'listbox',
      'aria-label': `Pilih ${webOpenPart === 'hours' ? 'jam' : 'menit'}`,
      onScroll: onMenuScroll,
      style: {
        boxSizing: 'border-box',
        width: '100%',
        height: WEB_MENU_HEIGHT,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        padding: '0 7px',
        scrollbarWidth: 'thin',
        scrollbarColor: `${colors.blueLine} transparent`,
      } satisfies CSSProperties,
    }, dropdownItems),
    createElement('div', {
      'aria-hidden': true,
      style: {
        position: 'absolute',
        zIndex: 2,
        top: 0,
        left: 0,
        right: 0,
        height: 36,
        pointerEvents: 'none',
        background: 'linear-gradient(to bottom, rgba(255,255,255,1), rgba(255,255,255,0))',
      },
    }),
    createElement('div', {
      'aria-hidden': true,
      style: {
        position: 'absolute',
        zIndex: 2,
        right: 0,
        bottom: 0,
        left: 0,
        height: 36,
        pointerEvents: 'none',
        background: 'linear-gradient(to top, rgba(255,255,255,1), rgba(255,255,255,0))',
      },
    })), document.body) : null;

  return createElement('div', {
    ref: setRootElement,
    role: 'group',
    'aria-label': accessibilityLabel,
    style: { position: 'relative' },
  }, createElement('div', { style: pickerStyle },
    partField('hours', 'JAM', manualHours),
    createElement('div', {
      'aria-hidden': true,
      style: { width: 1, height: 30, backgroundColor: colors.blueLine, flexShrink: 0 },
    }),
    partField('minutes', 'MENIT', manualMinutes)),
  menuPortal);
}

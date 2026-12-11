export const colors = {
  page: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceMuted: '#F7F9FC',
  surfaceTint: '#EEF4FF',
  accent: '#087A55',
  accentBright: '#BDF4DC',
  accentSoft: '#E8F7F0',
  blue: '#2864E8',
  blueDeep: '#173B70',
  blueBright: '#4A83F3',
  blueSoft: '#EAF1FF',
  blueLine: '#C9D8F3',
  ink: '#111827',
  inkSoft: '#1F2937',
  muted: '#475569',
  mutedSoft: '#5E6B7D',
  line: '#D7E0ED',
  success: '#166534',
  successBright: '#22C55E',
  successSoft: '#EAF8EF',
  warning: '#854D0E',
  warningSoft: '#FFF5DF',
  danger: '#B42318',
  dangerSoft: '#FFF0EF',
} as const;

export const pageBackground = {
  backgroundImage: 'linear-gradient(128deg, #C1D3FF 0%, #D5E1F8 28%, #D4E3F2 52%, #C9E3D3 76%, #B5DCC4 100%)',
} as const;

export const shadows = {
  card: {
    shadowColor: '#10243B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.055,
    shadowRadius: 8,
    elevation: 1,
    boxShadow: '0 1px 3px rgba(16, 36, 59, 0.05), 0 5px 16px rgba(16, 36, 59, 0.035)',
  },
  raised: {
    shadowColor: '#10243B',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.09,
    shadowRadius: 18,
    elevation: 3,
    boxShadow: '0 10px 28px rgba(16, 36, 59, 0.11), 0 2px 6px rgba(16, 36, 59, 0.04)',
  },
  button: {
    shadowColor: '#10243B',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
    boxShadow: '0 1px 2px rgba(16, 36, 59, 0.08)',
  },
} as const;

export const glassSurface = {
  backgroundColor: 'rgba(255, 255, 255, 0.78)',
  borderColor: 'rgba(255, 255, 255, 0.92)',
  backdropFilter: 'blur(10px)',
  boxShadow: '0 10px 28px rgba(30, 58, 100, 0.075), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
} as const;

export const liquidGlassSurface = {
  backgroundColor: 'rgba(255, 255, 255, 0.60)',
  borderColor: 'rgba(255, 255, 255, 0.94)',
  backdropFilter: 'blur(18px) saturate(165%)',
  WebkitBackdropFilter: 'blur(18px) saturate(165%)',
  backgroundImage: 'linear-gradient(118deg, rgba(255,255,255,0.84) 0%, rgba(255,255,255,0.48) 34%, rgba(225,239,255,0.50) 68%, rgba(225,245,235,0.48) 100%), radial-gradient(ellipse 76% 46% at 12% 0%, rgba(255,255,255,0.88), transparent 72%)',
  boxShadow: '0 18px 38px rgba(23,59,112,0.105), 0 3px 8px rgba(23,59,112,0.045), inset 0 1px 1px rgba(255,255,255,0.98), inset 0 -1px 0 rgba(68,105,147,0.09)',
} as const;

export const layout = {
  pageGutter: 24,
  touchTarget: 44,
  radius: 14,
  radiusSmall: 9,
} as const;

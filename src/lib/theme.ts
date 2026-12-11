export const colors = {
  page: 'transparent',
  surface: '#FFFFFF',
  surfaceMuted: '#F7F9FC',
  surfaceTint: '#F1F6FD',
  accent: '#087A55',
  accentBright: '#BDF4DC',
  accentSoft: '#E8F7F0',
  blue: '#2563EB',
  blueDeep: '#173B70',
  blueBright: '#4A83F3',
  blueSoft: '#EDF4FF',
  blueLine: '#C7D8F0',
  ink: '#111827',
  inkSoft: '#1F2937',
  muted: '#475569',
  mutedSoft: '#5E6B7D',
  line: '#D5DFEB',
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
    shadowColor: '#173B70',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.075,
    shadowRadius: 13,
    elevation: 2,
  },
  raised: {
    shadowColor: '#173B70',
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 4,
  },
  button: {
    shadowColor: '#173B70',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 7,
    elevation: 2,
  },
} as const;

export const glassSurface = {
  backgroundColor: 'rgba(255, 255, 255, 0.78)',
  borderColor: 'rgba(255, 255, 255, 0.92)',
  shadowColor: '#173B70',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.075,
  shadowRadius: 12,
  elevation: 2,
} as const;

export const liquidGlassSurface = {
  backgroundColor: 'rgba(255, 255, 255, 0.62)',
  borderColor: 'rgba(255, 255, 255, 0.94)',
  backgroundImage: 'linear-gradient(118deg, rgba(255,255,255,0.88) 0%, rgba(255,255,255,0.58) 38%, rgba(225,239,255,0.58) 70%, rgba(225,245,235,0.52) 100%)',
  shadowColor: '#173B70',
  shadowOffset: { width: 0, height: 9 },
  shadowOpacity: 0.11,
  shadowRadius: 20,
  elevation: 4,
} as const;

export const layout = {
  pageGutter: 20,
  touchTarget: 44,
  radius: 16,
  radiusSmall: 10,
} as const;

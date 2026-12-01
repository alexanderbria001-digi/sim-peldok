export const colors = {
  page: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceMuted: '#F5F8FC',
  surfaceTint: '#EEF4FC',
  accent: '#087A55',
  accentBright: '#8CE4C2',
  accentSoft: '#E8F7F0',
  blue: '#2F6FED',
  blueDeep: '#1E4FC0',
  blueBright: '#5B91FF',
  blueSoft: '#EEF4FF',
  blueLine: '#C9D9F4',
  ink: '#10233A',
  inkSoft: '#34465D',
  muted: '#5D6D80',
  mutedSoft: '#7C8A9A',
  line: '#CFD9E6',
  success: '#14744B',
  successBright: '#39C873',
  successSoft: '#EAF7EF',
  warning: '#8A5A0B',
  warningSoft: '#FFF5DE',
  danger: '#B42318',
  dangerSoft: '#FEF0EE',
} as const;

export const shadows = {
  card: {
    shadowColor: '#10233A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  raised: {
    shadowColor: '#10233A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 5,
  },
} as const;

export const layout = {
  pageGutter: 20,
  touchTarget: 44,
  radius: 12,
  radiusSmall: 8,
} as const;

export const colors = {
  page: 'transparent',
  surface: '#FFFFFF',
  onHeroMuted: '#E7EEFF',
  surfaceMuted: '#F0F8F6',
  surfaceTint: '#E6F5F3',
  accent: '#06AA93',
  accentBright: '#60E4D6',
  accentSoft: '#E3F8F4',
  blue: '#167C9A',
  blueDeep: '#0E4C43',
  blueBright: '#2C9BC0',
  blueSoft: '#E6F4F5',
  blueLine: '#B9DEDB',
  ink: '#102D2A',
  inkSoft: '#24433E',
  muted: '#465E5A',
  mutedSoft: '#657A76',
  line: '#D1E6E2',
  success: '#0E6B50',
  successBright: '#06AA93',
  successSoft: '#E4F7F1',
  warning: '#80664F',
  warningSoft: '#F2EFE6',
  danger: '#B42318',
  dangerSoft: '#FFF0EF',
} as const;

export const pageBackground = {
  backgroundImage: 'linear-gradient(132deg, #A8D9EF 0%, #BDEBE2 47%, #91D8C8 100%)',
} as const;

export const shadows = {
  card: {
    shadowColor: '#0E4C43',
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 2,
  },
  raised: {
    shadowColor: '#0E4C43',
    shadowOffset: { width: 0, height: 11 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 4,
  },
  button: {
    shadowColor: '#0E4C43',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 9,
    elevation: 2,
  },
} as const;

export const glassSurface = {
  backgroundColor: 'rgba(247, 252, 252, 0.72)',
  backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.88) 0%, rgba(247,252,252,0.68) 54%, rgba(165,236,229,0.24) 100%)',
  borderColor: 'rgba(255, 255, 255, 0.94)',
  shadowColor: '#0E4C43',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.11,
  shadowRadius: 17,
  elevation: 2,
} as const;

export const liquidGlassSurface = {
  backgroundColor: 'rgba(247, 252, 252, 0.62)',
  borderColor: 'rgba(255, 255, 255, 0.94)',
  backgroundImage: 'linear-gradient(118deg, rgba(255,255,255,0.9) 0%, rgba(247,252,252,0.58) 42%, rgba(96,228,214,0.28) 100%)',
  shadowColor: '#0E4C43',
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

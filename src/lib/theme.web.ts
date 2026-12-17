export const colors = {
  page: '#BCE7DF',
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
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.08,
    shadowRadius: 13,
    elevation: 2,
    boxShadow: '0 7px 21px rgba(14,76,67,0.095), inset 0 1px 0 rgba(255,255,255,0.88)',
  },
  raised: {
    shadowColor: '#0E4C43',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 3,
    boxShadow: '0 15px 38px rgba(14,76,67,0.14), 0 2px 7px rgba(14,76,67,0.055)',
  },
  button: {
    shadowColor: '#0E4C43',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 7,
    elevation: 1,
    boxShadow: '0 4px 11px rgba(14,76,67,0.12)',
  },
} as const;

export const glassSurface = {
  backgroundColor: 'rgba(247, 252, 252, 0.62)',
  backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.86) 0%, rgba(247,252,252,0.62) 52%, rgba(165,236,229,0.28) 100%)',
  borderColor: 'rgba(255, 255, 255, 0.9)',
  backdropFilter: 'blur(20px) saturate(155%)',
  WebkitBackdropFilter: 'blur(20px) saturate(155%)',
  boxShadow: '0 15px 36px rgba(14,76,67,0.13), inset 0 1px 0 rgba(255,255,255,0.96), inset 0 -1px 0 rgba(96,228,214,0.15)',
} as const;

export const liquidGlassSurface = {
  backgroundColor: 'rgba(247, 252, 252, 0.48)',
  borderColor: 'rgba(255, 255, 255, 0.94)',
  backdropFilter: 'blur(24px) saturate(165%)',
  WebkitBackdropFilter: 'blur(24px) saturate(165%)',
  backgroundImage: 'linear-gradient(118deg, rgba(255,255,255,0.9) 0%, rgba(247,252,252,0.48) 42%, rgba(96,228,214,0.32) 100%), radial-gradient(ellipse 76% 46% at 12% 0%, rgba(255,255,255,0.92), transparent 72%)',
  boxShadow: '0 21px 44px rgba(14,76,67,0.16), 0 3px 8px rgba(14,76,67,0.06), inset 0 1px 1px rgba(255,255,255,0.98), inset 0 -1px 0 rgba(96,228,214,0.18)',
} as const;

export const layout = {
  pageGutter: 24,
  touchTarget: 44,
  radius: 14,
  radiusSmall: 9,
} as const;

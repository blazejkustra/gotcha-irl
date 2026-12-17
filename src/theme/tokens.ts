import type { Rarity } from '@shared/rating';

export const palette = {
  ink: '#16131F',
  night: '#2A2440',
  slate: '#575079',
  bone: '#F1E9D2',
  mint: '#5FD6A4',
  sky: '#58A6E8',
  orchid: '#B67CF0',
  amber: '#F5C04A',
} as const;

export const colors = {
  background: palette.ink,
  panel: palette.night,
  border: palette.slate,
  text: palette.bone,
  textMuted: '#B9B1CF',
  accent: palette.mint,
  highlight: palette.amber,
  danger: palette.amber,
  bevelLight: 'rgba(241, 233, 210, 0.35)',
  bevelDark: 'rgba(22, 19, 31, 0.75)',
  scrim: 'rgba(22, 19, 31, 0.82)',
} as const;

export const rarityColors: Record<Rarity, string> = {
  Common: palette.bone,
  Uncommon: palette.mint,
  Rare: palette.sky,
  Epic: palette.orchid,
  Legendary: palette.amber,
  Mythic: palette.orchid,
};

export const mythicSpectrum = [palette.mint, palette.sky, palette.orchid, palette.amber] as const;

export const rarityGlyph: Record<Rarity, string> = {
  Common: '◆',
  Uncommon: '◆◆',
  Rare: '★',
  Epic: '★★',
  Legendary: '★★★',
  Mythic: '✦',
};

export const fonts = {
  pixel: 'PixelifySans-Regular',
  pixelBold: 'PixelifySans-Bold',
  mono: 'IBMPlexMono-Regular',
  monoSemi: 'IBMPlexMono-SemiBold',
  monoBold: 'IBMPlexMono-Bold',
} as const;

export const type = {
  display: { fontFamily: fonts.pixelBold, fontSize: 34, lineHeight: 38 },
  title: { fontFamily: fonts.pixelBold, fontSize: 24, lineHeight: 28 },
  heading: { fontFamily: fonts.pixel, fontSize: 19, lineHeight: 24 },
  body: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.monoSemi, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.monoBold, fontSize: 12, lineHeight: 16 },
  button: { fontFamily: fonts.pixelBold, fontSize: 18, lineHeight: 22 },
} as const;

export type TypeVariant = keyof typeof type;

export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const border = {
  width: 2,
  chunky: 4,
  radius: 0,
} as const;

export const motion = {
  quick: 120,
  base: 220,
  slow: 480,
  shimmer: 2600,
} as const;

export const maxFontScale = 1.8;

export const maxFontScaleFor: Record<TypeVariant, number> = {
  display: 1.3,
  title: 1.4,
  heading: 1.6,
  body: maxFontScale,
  bodyStrong: maxFontScale,
  small: maxFontScale,
  label: maxFontScale,
  button: 1.5,
};

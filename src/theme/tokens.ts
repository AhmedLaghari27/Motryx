/** Design tokens. Components read semantic tokens through useTheme(); never hard-code colors. */

export type ThemeMode = 'night' | 'daylight';

export type ThemeColors = {
  bg: string;
  surface: string;
  surfaceRaised: string;
  surfacePressed: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textDisabled: string;
  accent: string;
  onAccent: string;
  live: string;
  warn: string;
  error: string;
  stale: string;
  unsupported: string;
  unknown: string;
};

// "Night cockpit": tinted near-black, warm instrument backlight accent.
export const nightColors: ThemeColors = {
  bg: '#090D12',
  surface: '#121922',
  surfaceRaised: '#1B2531',
  surfacePressed: '#24303D',
  border: '#354454',
  textPrimary: '#F3F6FA',
  textSecondary: '#B5C1CF',
  textDisabled: '#A4B1C0',
  accent: '#FFD34D',
  onAccent: '#171200',
  live: '#4FD1A5',
  warn: '#FFC857',
  error: '#FF8C85',
  stale: '#AEBBC9',
  unsupported: '#A4B1C0',
  unknown: '#B5C1CF',
};

// Daylight: high contrast for sunlit windshield mounts.
export const daylightColors: ThemeColors = {
  bg: '#F1F4F8',
  surface: '#FFFFFF',
  surfaceRaised: '#E8EDF3',
  surfacePressed: '#DCE4ED',
  border: '#B7C3D1',
  textPrimary: '#101B29',
  textSecondary: '#405168',
  textDisabled: '#49596C',
  accent: '#805200',
  onAccent: '#FFFFFF',
  live: '#076047',
  warn: '#704500',
  error: '#A32018',
  stale: '#47576A',
  unsupported: '#47576A',
  unknown: '#405168',
};

export const colorsByMode: Record<ThemeMode, ThemeColors> = {
  night: nightColors,
  daylight: daylightColors,
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, huge: 48 } as const;

export const radius = { chip: 999, control: 16, tile: 20, sheet: 24, hero: 28 } as const;

export const minTouchTarget = 48;

export type TextStyleToken = {
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '500' | '600' | '700';
  letterSpacing?: number;
};

// System fonts for now. Swapping in a custom numeric face later is a one-place change.
export const typography = {
  hero: { fontSize: 88, lineHeight: 92, fontWeight: '700', letterSpacing: -1 },
  value: { fontSize: 36, lineHeight: 40, fontWeight: '700' },
  headline: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  button: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  unit: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
} as const satisfies Record<string, TextStyleToken>;

export type TypographyVariant = keyof typeof typography;

/** Durations in ms. Motion confirms actions, explains change, or conveys live state. */
export const motion = {
  duration: { micro: 100, standard: 220, emphasis: 600, pulse: 700 },
  pressScale: 0.985,
} as const;

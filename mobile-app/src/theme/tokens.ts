// Shared design tokens — single source of truth for spacing, color, and
// typography so screens stay visually consistent instead of each hand-rolling
// its own hex values and padding numbers.

export const colors = {
  background: '#0a0a14',
  surface: '#1c1c34',
  surfaceRaised: '#23234a',
  border: 'rgba(255,255,255,0.08)',
  textPrimary: '#ffffff',
  textSecondary: '#a8a8c0',
  textMuted: '#6b6b85',
  accent: '#4cd6c0',
  accentDark: '#1f8f7e',
  up: '#2a9d8f',
  upDark: '#1c6f64',
  down: '#e63946',
  downDark: '#a8222c',
  warning: '#f3a712',
  danger: '#ff6b6b',
  success: '#2ecc71',
} as const;

export const gradients = {
  background: [colors.background, '#13132a'] as const,
  surface: [colors.surfaceRaised, colors.surface] as const,
  up: [colors.up, colors.upDark] as const,
  down: [colors.down, colors.downDark] as const,
  accent: [colors.accent, colors.accentDark] as const,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 36,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 20,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 30, fontWeight: '800' as const, color: colors.textPrimary },
  title: { fontSize: 20, fontWeight: '700' as const, color: colors.textPrimary },
  body: { fontSize: 15, fontWeight: '400' as const, color: colors.textSecondary },
  caption: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: colors.textMuted,
    letterSpacing: 1.2,
    textTransform: 'uppercase' as const,
  },
};

export const shadow = {
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
};

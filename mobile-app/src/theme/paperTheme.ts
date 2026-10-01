import { MD3DarkTheme } from 'react-native-paper';
import { colors } from './tokens';

export const paperTheme = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: colors.accent,
    background: colors.background,
    surface: colors.surface,
    surfaceVariant: colors.surfaceRaised,
    onSurface: colors.textPrimary,
    outline: colors.border,
    error: colors.danger,
  },
  roundness: 14,
};

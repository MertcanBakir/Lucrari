/**
 * Lucrari Design System — Theme Tokens
 * Palette: "Muted Plum & Warm Charcoal" (Sakin Mürdüm & Sıcak Kömür)
 *
 * Complete Light & Dark Mode specification with subtle borders,
 * muted sage positives, dusty rose negatives, and soft plum accents.
 */

import { Platform } from 'react-native';

export const Colors = {
  light: {
    // Backgrounds & Surfaces
    background: '#F8F6F7',        // Warm Ivory
    backgroundSecondary: '#F2EEF0', // Soft Rose Gray
    surface: '#FFFFFF',           // Soft White
    surfaceElevated: '#FCFAFB',   // Warm White Elevated
    surfaceHighlight: '#EEE6EA',  // Primary soft bg / Pale Plum
    border: '#E8E1E4',            // Soft Mauve Gray Border
    borderSubtle: '#EFEAEC',      // Divider Light Gray
    disabledBg: '#EEECEE',
    disabledText: '#AAA4A7',

    // Typography
    text: '#2B2729',              // Deep Charcoal
    textSecondary: '#70676C',     // Warm Gray
    textMuted: '#756B71',         // Tertiary Soft Gray

    // Brand & CTA (Muted Plum)
    onAccent: '#FFFFFF',
    tint: '#725766',              // Primary / CTA Muted Plum
    tintHover: '#654B59',         // Deep Plum
    tintPressed: '#59434F',       // Dark Plum
    tintMuted: '#EEE6EA',         // Pale Plum Soft Bg
    tintBorder: '#D8CAD1',

    // Financial Semantic Statuses
    positive: '#466B58',          // Muted Sage
    positiveBg: '#E7EFEA',        // Positive Soft Bg
    positiveBorder: 'rgba(95, 128, 111, 0.30)',
    negative: '#9D414B',          // Dusty Red
    negativeBg: '#F5E7E8',        // Negative Soft Bg
    negativeBorder: 'rgba(185, 98, 103, 0.30)',
    warning: '#805923',           // Muted Gold
    warningBg: '#F5EEE2',         // Warning Soft Bg
    warningBorder: 'rgba(185, 139, 77, 0.30)',
    info: '#4E627D',              // Dusty Blue
    infoBg: '#E8EEF5',
    infoBorder: 'rgba(102, 123, 150, 0.30)',

    // Navigation
    tabBarBackground: '#FFFFFF',
    tabBarBorder: '#E8E1E4',
    tabIconDefault: '#70676C',
    tabIconSelected: '#725766',
    icon: '#70676C',
  },
  dark: {
    // Backgrounds & Surfaces
    background: '#171416',        // Deep Warm Charcoal
    backgroundSecondary: '#1D191C', // Dark Plum Gray
    surface: '#221E21',           // Charcoal Plum
    surfaceElevated: '#292328',   // Soft Elevated
    surfaceHighlight: '#342831',  // Primary soft bg / Dark Plum Tint
    border: '#3A3237',            // Dark Mauve Border
    borderSubtle: '#302A2E',      // Subtle Divider
    disabledBg: '#292529',
    disabledText: '#686166',

    // Typography
    text: '#F3EFF1',              // Warm White
    textSecondary: '#B5AEB2',     // Soft Gray
    textMuted: '#A0979D',         // Tertiary Muted Gray

    // Brand & CTA (Soft Plum)
    onAccent: '#171416',
    tint: '#A98699',              // Primary / CTA Soft Plum
    tintHover: '#B894A7',         // Light Plum
    tintPressed: '#967487',       // Muted Plum
    tintMuted: '#342831',         // Dark Plum Tint Soft Bg
    tintBorder: 'rgba(169, 134, 153, 0.35)',

    // Financial Semantic Statuses
    positive: '#8DB9A1',          // Soft Sage
    positiveBg: '#203129',        // Positive Soft Bg
    positiveBorder: 'rgba(121, 160, 140, 0.35)',
    negative: '#E68F96',          // Soft Rose Red
    negativeBg: '#3B2528',        // Negative Soft Bg
    negativeBorder: 'rgba(209, 125, 130, 0.35)',
    warning: '#D0A567',           // Soft Gold
    warningBg: '#392F22',         // Warning Soft Bg
    warningBorder: 'rgba(208, 165, 103, 0.35)',
    info: '#8499B5',              // Soft Blue
    infoBg: '#222B38',
    infoBorder: 'rgba(132, 153, 181, 0.35)',

    // Navigation
    tabBarBackground: '#1D191C',
    tabBarBorder: '#302A2E',
    tabIconDefault: '#A0979D',
    tabIconSelected: '#A98699',
    icon: '#B5AEB2',
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});

export const Spacing = { icon: 6, small: 8, group: 12, card: 16, page: 20, section: 24 } as const;
export const Radius = { badge: 8, button: 12, compact: 14, card: 16, summary: 20, sheet: 24 } as const;
export const Type = {
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.6 },
  section: { fontSize: 18, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '500' },
  badge: { fontSize: 12, fontWeight: '600' },
  symbol: { fontSize: 16, fontWeight: '600' },
  digits: { fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
} as const;
export const touchSize = Platform.OS === 'android' ? 48 : 44;

export const CardDepth = {
  light: {
    standard: { shadowColor: '#362030', shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
    raised: { shadowColor: '#362030', shadowOpacity: 0.055, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  },
  dark: {
    standard: { shadowOpacity: 0, elevation: 0, borderTopColor: Colors.dark.border },
    raised: { backgroundColor: Colors.dark.surfaceElevated, borderTopColor: Colors.dark.tintBorder },
  },
};

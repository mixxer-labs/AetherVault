/**
 * Pure WCAG 2.2 AA contrast ratio & relative luminance audit utilities.
 * Supports opaque hex colors and alpha-composited glass surfaces.
 */

export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface RgbaColor extends RgbColor {
  a: number; // 0..1
}

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  throw new Error(`Invalid hex color: ${hex}`);
}

export function compositeOver(foreground: RgbaColor, background: RgbColor): RgbColor {
  const a = Math.max(0, Math.min(1, foreground.a));
  return {
    r: Math.round(foreground.r * a + background.r * (1 - a)),
    g: Math.round(foreground.g * a + background.g * (1 - a)),
    b: Math.round(foreground.b * a + background.b * (1 - a)),
  };
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: RgbColor): number {
  const r = linearizeChannel(rgb.r);
  const g = linearizeChannel(rgb.g);
  const b = linearizeChannel(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: RgbColor, bg: RgbColor): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsWcagAA(
  fg: RgbColor,
  bg: RgbColor,
  level: 'normal-text' | 'large-text' | 'ui-component' = 'normal-text'
): boolean {
  const ratio = contrastRatio(fg, bg);
  return level === 'normal-text' ? ratio >= 4.5 : ratio >= 3.0;
}

/**
 * Canonical Aether Vault theme tokens mirrored from src/index.css for automated WCAG 2.2 AA verification.
 */
export const AETHER_THEME_TOKENS = {
  light: {
    bg: '#F6F6F3',
    sidebar: '#EFEFEB',
    listBg: '#FAF9F7',
    surface: '#FFFFFF',
    glassStrong: { r: 255, g: 255, b: 255, a: 0.96 },
    glassPill: { r: 255, g: 255, b: 255, a: 0.9 },
    text: '#141519',
    textMuted: '#525560', // >= 7:1 on white, >= 6.4:1 on #EFEFEB
    accentBlue: '#2563EB',
    accentBlueContrast: '#FFFFFF',
    accentGraphite: '#27272A',
    accentGraphiteContrast: '#FFFFFF',
    accentEmerald: '#047857', // >= 5.4:1 on white & contrast with white text
    accentEmeraldContrast: '#FFFFFF',
    accentAmber: '#B45309', // >= 5.0:1 on white & contrast with white text
    accentAmberContrast: '#FFFFFF',
  },
  dark: {
    bg: '#0D0F13',
    sidebar: '#111319',
    listBg: '#13161D',
    surface: '#181B22',
    glassStrong: { r: 24, g: 27, b: 34, a: 0.96 },
    glassPill: { r: 22, g: 25, b: 33, a: 0.9 },
    text: '#F4F5F7',
    textMuted: '#A1A6B4', // >= 6.8:1 on #181B22
    accentBlue: '#38BDF8',
    accentBlueContrast: '#09111A',
    accentGraphite: '#E4E4E7',
    accentGraphiteContrast: '#09090B',
    accentEmerald: '#34D399',
    accentEmeraldContrast: '#052016',
    accentAmber: '#FBBF24',
    accentAmberContrast: '#1C1202',
  },
} as const;

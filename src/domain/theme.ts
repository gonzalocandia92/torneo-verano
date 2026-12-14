import { DEFAULT_TEMA_VISUAL, type TemaVisual } from './types';
import { isValidHexColor } from './validation';

export function resolveTemaVisual(tema?: Partial<TemaVisual> | null): TemaVisual {
  return {
    color_primario:
      tema?.color_primario && isValidHexColor(tema.color_primario)
        ? tema.color_primario
        : DEFAULT_TEMA_VISUAL.color_primario,
    color_secundario:
      tema?.color_secundario && isValidHexColor(tema.color_secundario)
        ? tema.color_secundario
        : DEFAULT_TEMA_VISUAL.color_secundario,
    color_acento:
      tema?.color_acento && isValidHexColor(tema.color_acento)
        ? tema.color_acento
        : DEFAULT_TEMA_VISUAL.color_acento,
    banner_url: tema?.banner_url && tema.banner_url.trim() ? tema.banner_url.trim() : null,
  };
}

function srgbChannelToLinear(value255: number): number {
  const s = value255 / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Computes WCAG 2.1 relative luminance in [0, 1] for a `#RRGGBB` hex color.
 */
export function getRelativeLuminance(hex: string): number {
  const safe = isValidHexColor(hex) ? hex : '#0F172A';
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  return contrastRatio(getRelativeLuminance(hexA), getRelativeLuminance(hexB));
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.floor(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Returns a darkened variant of `hex` guaranteed to achieve at least `minRatio` (default 4.5:1 WCAG AA)
 * contrast when rendered as text/icons over a white (`#FFFFFF`) background.
 */
export function getAccessibleTextColorOnWhite(hex: string, minRatio = 4.5): string {
  const safe = isValidHexColor(hex) ? hex.toUpperCase() : '#0F172A';
  if (getContrastRatio(safe, '#FFFFFF') >= minRatio) {
    return safe;
  }
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);

  let lo = 0;
  let hi = 1;
  let best = '#0F172A';
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    const candidate = rgbToHex(r * mid, g * mid, b * mid);
    if (getContrastRatio(candidate, '#FFFFFF') >= minRatio) {
      best = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/**
 * Returns `#FFFFFF` or `#0F172A` depending on which provides higher WCAG contrast
 * against `bgHex`, guaranteeing legibility for any admin-configured tournament palette.
 */
export function getContrastTextColor(bgHex: string): '#FFFFFF' | '#0F172A' {
  const bgLum = getRelativeLuminance(bgHex);
  const whiteLum = 1;
  const darkLum = getRelativeLuminance('#0F172A');
  return contrastRatio(bgLum, whiteLum) >= contrastRatio(bgLum, darkLum) ? '#FFFFFF' : '#0F172A';
}

export function buildThemeCssVariables(tema?: Partial<TemaVisual> | null): Record<string, string> {
  const resolved = resolveTemaVisual(tema);
  return {
    '--color-primario': resolved.color_primario,
    '--color-secundario': resolved.color_secundario,
    '--color-acento': resolved.color_acento,
    '--color-primario-fg': getContrastTextColor(resolved.color_primario),
    '--color-secundario-fg': getContrastTextColor(resolved.color_secundario),
    '--color-acento-fg': getContrastTextColor(resolved.color_acento),
    '--color-acento-text': getAccessibleTextColorOnWhite(resolved.color_acento),
  };
}

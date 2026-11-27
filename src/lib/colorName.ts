/**
 * colorName.ts — approximate human-readable color names for swatches.
 *
 * Uses a static hue-band table with lightness/saturation modifiers.
 * No network calls; no dependency on darktable mapping.
 *
 * All lookup thresholds are defined inline here — this file contains no
 * pipeline math, so local tables are preferable to inflating constants.ts.
 */

import type { HSL } from '../types.js';

// ---------------------------------------------------------------------------
// Achromatic thresholds
// ---------------------------------------------------------------------------

/** HSL saturation below which a color is treated as achromatic. */
const ACHROMATIC_SATURATION = 15;

// ---------------------------------------------------------------------------
// Hue bands
// ---------------------------------------------------------------------------

/**
 * Each entry defines a named hue range.  Ranges are tested in order; the
 * first match wins.  Red wraps around 0°/360° and is handled specially below.
 */
const HUE_BANDS: Array<{ name: string; min: number; max: number }> = [
  { name: 'Orange',      min:  15, max:  45 },
  { name: 'Yellow',      min:  45, max:  70 },
  { name: 'Yellow-Green',min:  70, max:  90 },
  { name: 'Green',       min:  90, max: 150 },
  { name: 'Teal',        min: 150, max: 195 },
  { name: 'Blue',        min: 195, max: 255 },
  { name: 'Blue-Violet', min: 255, max: 275 },
  { name: 'Violet',      min: 275, max: 310 },
  { name: 'Magenta',     min: 310, max: 345 },
  // Red covers both sides of the 0°/360° boundary: handled after the loop.
];

// ---------------------------------------------------------------------------
// Modifier selection
// ---------------------------------------------------------------------------

/**
 * Pick a prefix word that describes the lightness/saturation character of a
 * chromatic color.  Returns an empty string when no modifier adds clarity.
 *
 * @param s   HSL saturation 0–100
 * @param l   HSL lightness 0–100
 * @param h   HSL hue 0–359 (used to pick "Warm" for orange-adjacent hues)
 */
function chromaModifier(s: number, l: number, h: number): string {
  if (l >= 85)                              return 'Pale';
  if (l >= 70)                              return 'Light';
  if (l <= 20)                              return 'Dark';
  if (l <= 35 && s >= 50)                  return 'Deep';
  if (s < 35)                              return 'Muted';
  // "Warm" applies to warm hues (reds, oranges, yellows: 0–70°) at mid-high lightness
  if (l >= 55 && l < 70 && (h < 70 || h >= 345)) return 'Warm';
  // "Bright" applies to other saturated hues at mid lightness
  if (s >= 70 && l >= 50 && l < 70)        return 'Bright';
  return '';
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Return an approximate English color name for the given HSL color.
 *
 * @example
 * approximateColorName({ h: 25, s: 90, l: 55 })  // "Warm Orange"
 * approximateColorName({ h: 180, s: 70, l: 30 }) // "Deep Teal"
 * approximateColorName({ h: 0,   s: 5,  l: 95 }) // "Near-White"
 */
export function approximateColorName(hsl: HSL): string {
  const { h, s, l } = hsl;

  // ---- Achromatic / near-achromatic ----------------------------------------
  if (s < ACHROMATIC_SATURATION) {
    if (l >= 90) return 'Near-White';
    if (l >= 70) return 'Light Gray';
    if (l >= 40) return 'Medium Gray';
    if (l >= 15) return 'Dark Gray';
    return 'Near-Black';
  }

  // ---- Chromatic: determine base hue name ----------------------------------
  let baseName: string;

  // Red wraps around 0°: 0–15° and 345–360°
  if (h < 15 || h >= 345) {
    baseName = 'Red';
  } else {
    const band = HUE_BANDS.find(b => h >= b.min && h < b.max);
    // Fallback: shouldn't happen with the ranges above, but be safe.
    baseName = band ? band.name : 'Red';
  }

  // ---- Apply lightness/saturation modifier ---------------------------------
  const modifier = chromaModifier(s, l, h);
  return modifier ? `${modifier} ${baseName}` : baseName;
}

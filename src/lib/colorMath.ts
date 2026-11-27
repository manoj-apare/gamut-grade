/**
 * colorMath.ts — RGB ↔ HSL conversions and circular hue helpers.
 *
 * Uses culori for round-trip accuracy; circular helpers are hand-rolled
 * because culori has no circular-hue utilities.
 *
 * All functions are pure with no DOM dependencies.
 */

import { converter } from 'culori';
import type { RGB, HSL } from '../types.js';

// culori converters — created once for efficiency
const toHsl = converter('hsl');
const toRgb = converter('rgb');

// ---------------------------------------------------------------------------
// RGB ↔ HSL conversions (via culori)
// ---------------------------------------------------------------------------

/**
 * Convert 0–255 RGB to HSL (h: 0–359, s/l: 0–100).
 * Uses culori to avoid 0°/360° wraparound bugs.
 * Achromatic colors (s=0) get h=0.
 */
export function rgbToHsl(rgb: RGB): HSL {
  const result = toHsl({ mode: 'rgb', r: rgb.r / 255, g: rgb.g / 255, b: rgb.b / 255 });
  if (!result) return { h: 0, s: 0, l: 0 };

  const h = result.h ?? 0;         // culori returns undefined h for achromatic
  const s = (result.s ?? 0) * 100;
  const l = (result.l ?? 0) * 100;

  return {
    h: ((h % 360) + 360) % 360,    // normalize to [0, 360), then cap below 360
    s: Math.min(100, Math.max(0, s)),
    l: Math.min(100, Math.max(0, l)),
  };
}

/**
 * Convert HSL (h: 0–359, s/l: 0–100) to 0–255 RGB (integers).
 * Uses culori for the conversion.
 */
export function hslToRgb(hsl: HSL): RGB {
  const result = toRgb({ mode: 'hsl', h: hsl.h, s: hsl.s / 100, l: hsl.l / 100 });
  if (!result) return { r: 0, g: 0, b: 0 };

  return {
    r: Math.round(Math.min(255, Math.max(0, (result.r ?? 0) * 255))),
    g: Math.round(Math.min(255, Math.max(0, (result.g ?? 0) * 255))),
    b: Math.round(Math.min(255, Math.max(0, (result.b ?? 0) * 255))),
  };
}

/**
 * Format an RGB value as a lowercase '#rrggbb' hex string.
 */
export function rgbToHex(rgb: RGB): string {
  const hex = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
  return `#${hex(rgb.r)}${hex(rgb.g)}${hex(rgb.b)}`;
}

// ---------------------------------------------------------------------------
// sRGB EOTF
// ---------------------------------------------------------------------------

/**
 * Convert a display-referred sRGB value (0–1) to scene-linear (0–1).
 * Implements the standard sRGB electro-optical transfer function.
 */
export function srgbToLinear(value: number): number {
  if (value <= 0.04045) {
    return value / 12.92;
  }
  return Math.pow((value + 0.055) / 1.055, 2.4);
}

// ---------------------------------------------------------------------------
// Circular hue helpers (hand-rolled — culori has no equivalents)
// ---------------------------------------------------------------------------

/**
 * Normalize a hue delta to the range (−180, 180].
 * Formula: ((delta % 360) + 540) % 360 − 180
 */
export function shortestAngle(delta: number): number {
  return ((delta % 360) + 540) % 360 - 180;
}

/**
 * Absolute shortest angular distance between two hues (degrees).
 * Result is in [0, 180].
 */
export function circularHueDistance(a: number, b: number): number {
  return Math.abs(shortestAngle(b - a));
}

/**
 * Weighted circular mean of an array of hue values (degrees).
 * Returns a value in [0, 360). Returns 0 for an empty array.
 * Omitting weights uses equal weighting.
 */
export function circularHueMean(hues: number[], weights?: number[]): number {
  if (hues.length === 0) return 0;

  let sinSum = 0;
  let cosSum = 0;

  for (let i = 0; i < hues.length; i++) {
    const w = weights ? (weights[i] ?? 1) : 1;
    const rad = hues[i] * (Math.PI / 180);
    sinSum += w * Math.sin(rad);
    cosSum += w * Math.cos(rad);
  }

  const mean = Math.atan2(sinSum, cosSum) * (180 / Math.PI);
  return ((mean % 360) + 360) % 360;
}

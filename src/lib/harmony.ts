/**
 * harmony.ts — harmony templates, anchor selection, best-match scoring,
 * and hue snapping.
 *
 * All functions are pure with no DOM dependencies.
 */

import type { PickedColor, HarmonyScheme, Zone, ZoneColor } from '../types.js';
import {
  HARMONY_TEMPLATES,
  HARMONY_SNAP,
  ANCHOR_MIN_SATURATION,
  NO_MATCH_THRESHOLD_DEG,
} from './constants.js';
import { shortestAngle, circularHueDistance } from './colorMath.js';

// ---------------------------------------------------------------------------
// 14.1 — Anchor selection
// ---------------------------------------------------------------------------

/**
 * Select the anchor color from a set of picked colors.
 *
 * The anchor is the color with the highest HSL saturation. Ties resolve to
 * the first picked color (earlier index wins). Colors below
 * `ANCHOR_MIN_SATURATION` are considered grey and are excluded from anchor
 * candidacy unless every color is grey, in which case the highest-saturation
 * grey is used.
 */
export function selectAnchor(colors: PickedColor[]): PickedColor {
  if (colors.length === 0) {
    throw new RangeError('selectAnchor requires at least one color');
  }

  // Prefer non-grey candidates
  const candidates = colors.filter((c) => c.hsl.s >= ANCHOR_MIN_SATURATION);
  const pool = candidates.length > 0 ? candidates : colors;

  // Return the first color with the maximum saturation (ties → first by index)
  return pool.reduce((best, c) => (c.hsl.s > best.hsl.s ? c : best), pool[0]);
}

// ---------------------------------------------------------------------------
// 14.2 — Ideal hue generation
// ---------------------------------------------------------------------------

/**
 * Compute the ideal hues for a harmony scheme relative to an anchor hue.
 *
 * Uses `HARMONY_TEMPLATES` from constants.ts; each offset is applied as
 * `(anchorHue + offset) mod 360`, always yielding a value in [0, 360).
 */
export function idealHues(scheme: HarmonyScheme, anchorHue: number): number[] {
  return HARMONY_TEMPLATES[scheme].map(
    (offset) => ((anchorHue + offset) % 360 + 360) % 360,
  );
}

// ---------------------------------------------------------------------------
// 14.3 — Best-match scheme
// ---------------------------------------------------------------------------

/**
 * Find the harmony scheme that best matches the given picked colors.
 *
 * For each of the five schemes the function tries every candidate anchor hue:
 *   1. Each picked color's HSL hue.
 *   2. A full 1° sweep (0–359°).
 *
 * For each (scheme, anchor) pair it computes the weighted mean
 * `circularHueDistance` from each picked hue to its nearest ideal hue.
 * Low-saturation colors get a reduced weight (weight = saturation / 100,
 * minimum 0.1).
 *
 * Returns `{ scheme, error }` for the rotation with the lowest mean error,
 * or `null` if that error exceeds `NO_MATCH_THRESHOLD_DEG`.
 */
export function bestMatchScheme(
  colors: PickedColor[],
): { scheme: HarmonyScheme; error: number } | null {
  if (colors.length === 0) return null;

  const schemes: HarmonyScheme[] = [
    'monochromatic',
    'analogous',
    'complementary',
    'splitComplementary',
    'triad',
  ];

  // Build the list of candidate anchor hues to try
  const pickedHues = colors.map((c) => c.hsl.h);
  const sweepHues = Array.from({ length: 360 }, (_, i) => i);
  const candidates = [...new Set([...pickedHues, ...sweepHues])];

  // Per-color weights: saturation / 100, minimum 0.1
  const weights = colors.map((c) => Math.max(0.1, c.hsl.s / 100));

  let bestScheme: HarmonyScheme = 'monochromatic';
  let bestError = Infinity;

  for (const scheme of schemes) {
    for (const anchor of candidates) {
      const ideals = idealHues(scheme, anchor);

      // Weighted mean distance from each picked hue to its nearest ideal hue
      let weightedSum = 0;
      let weightTotal = 0;

      for (let i = 0; i < colors.length; i++) {
        const hue = colors[i].hsl.h;
        const nearestDist = Math.min(
          ...ideals.map((ideal) => circularHueDistance(hue, ideal)),
        );
        weightedSum += nearestDist * weights[i];
        weightTotal += weights[i];
      }

      const error = weightedSum / weightTotal;

      if (error < bestError) {
        bestError = error;
        bestScheme = scheme;
      }
    }
  }

  if (bestError > NO_MATCH_THRESHOLD_DEG) return null;

  return { scheme: bestScheme, error: bestError };
}

// ---------------------------------------------------------------------------
// 14.4 — Apply harmony to zone colors
// ---------------------------------------------------------------------------

/**
 * Snap zone hues toward the nearest ideal hues for the chosen scheme.
 *
 * For each zone:
 *   1. Find the nearest ideal hue (smallest `circularHueDistance`).
 *   2. Compute `delta = shortestAngle(idealHue − zoneHue)`.
 *   3. Update `zoneHue = (zoneHue + delta × HARMONY_SNAP) mod 360`.
 *
 * Saturation and lightness from each zone are preserved unchanged.
 *
 * Returns `Record<Zone, ZoneColor>` with the updated hues.
 */
export function applyHarmony(
  zoneColors: Record<Zone, ZoneColor>,
  scheme: HarmonyScheme,
  anchorHue: number,
): Record<Zone, ZoneColor> {
  const ideals = idealHues(scheme, anchorHue);
  const zones: Zone[] = ['shadows', 'mids', 'highlights'];

  const result = {} as Record<Zone, ZoneColor>;

  for (const zone of zones) {
    const { h, s, l } = zoneColors[zone];

    // Find the ideal hue with the shortest angular distance
    let nearestIdeal = ideals[0];
    let nearestDist = circularHueDistance(h, ideals[0]);

    for (let i = 1; i < ideals.length; i++) {
      const dist = circularHueDistance(h, ideals[i]);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestIdeal = ideals[i];
      }
    }

    // Compute the signed delta from zone hue to nearest ideal hue
    const delta = shortestAngle(nearestIdeal - h);

    // Apply snap factor and normalize to [0, 360)
    const newH = ((h + delta * HARMONY_SNAP) % 360 + 360) % 360;

    result[zone] = { h: newH, s, l };
  }

  return result;
}

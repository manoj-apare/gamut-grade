/**
 * harmony.ts — harmony templates, anchor selection, best-match scoring,
 * and hue snapping.
 *
 * Stub: signatures in place, implementations to follow in Milestone 3.
 */

import type { PickedColor, HarmonyScheme } from '../types.js';

/**
 * Select the anchor color from a set of picked colors.
 * The anchor is the color with the highest HSL saturation.
 * Greys (saturation < ANCHOR_MIN_SATURATION) are excluded unless all are grey.
 */
export function selectAnchor(_colors: PickedColor[]): PickedColor {
  throw new Error('Not implemented');
}

/**
 * Find the best-matching harmony scheme for the given picked colors.
 * Returns null if the best error exceeds NO_MATCH_THRESHOLD_DEG.
 */
export function bestMatchScheme(_colors: PickedColor[]): HarmonyScheme | null {
  throw new Error('Not implemented');
}

/**
 * Snap the zone hues toward the nearest ideal hues for the chosen scheme.
 * Returns updated hue values in the same order as the input zones.
 */
export function applyHarmonySnap(
  _zoneHues: number[],
  _scheme: HarmonyScheme,
  _anchorHue: number,
): number[] {
  throw new Error('Not implemented');
}

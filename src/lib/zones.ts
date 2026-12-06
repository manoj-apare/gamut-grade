/**
 * zones.ts — lightness-sort, tercile grouping, and zone color derivation.
 *
 * All functions are pure with no DOM dependencies.
 */

import type { PickedColor, ZoneColor, Zone } from '../types.js';
import { circularHueMean } from './colorMath.js';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Compute the arithmetic mean of a non-empty numeric array.
 */
function mean(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

/**
 * Collapse a group of colors into a single ZoneColor using:
 * - circularHueMean for hue (handles 0°/360° wraparound correctly)
 * - arithmetic mean for saturation and lightness
 */
function collapseGroup(group: PickedColor[]): ZoneColor {
  const hues = group.map((c) => c.hsl.h);
  const sats = group.map((c) => c.hsl.s);
  const lums = group.map((c) => c.hsl.l);

  return {
    h: circularHueMean(hues),
    s: mean(sats),
    l: mean(lums),
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Assign picked colors to zones (shadows / mids / highlights) by lightness.
 *
 * Exactly 3 colors:
 *   Sort by HSL lightness ascending; darkest → shadows, middle → mids,
 *   lightest → highlights.
 *
 * 4–5 colors:
 *   Split into lightness-rank terciles (by sorted position: first third →
 *   shadows, middle third → mids, last third → highlights). Within each
 *   tercile compute circularHueMean for hue and arithmetic mean for s/l.
 *
 * Returns Record<Zone, ZoneColor> where every hue is in [0, 360).
 */
export function assignZones(colors: PickedColor[]): Record<Zone, ZoneColor> {
  if (colors.length < 1) {
    throw new RangeError('assignZones requires at least 1 color');
  }

  // Sort by lightness ascending (stable sort — same-lightness order preserved)
  const sorted = [...colors].sort((a, b) => a.hsl.l - b.hsl.l);

  if (sorted.length === 3) {
    // Simple case: one color per zone
    return {
      shadows:    { h: sorted[0].hsl.h, s: sorted[0].hsl.s, l: sorted[0].hsl.l },
      mids:       { h: sorted[1].hsl.h, s: sorted[1].hsl.s, l: sorted[1].hsl.l },
      highlights: { h: sorted[2].hsl.h, s: sorted[2].hsl.s, l: sorted[2].hsl.l },
    };
  }

  // General case (4–5 colors): split into terciles by sorted rank.
  // With n colors: shadows = first ⌊n/3⌋ colors (minimum 1),
  // highlights = last ⌊n/3⌋ colors (minimum 1), mids = remainder.
  const n = sorted.length;
  const tercileSize = Math.floor(n / 3);

  // Ensure each tercile gets at least one color
  const shadowEnd    = Math.max(1, tercileSize);
  const highlightStart = Math.min(n - 1, n - tercileSize);

  const shadowGroup    = sorted.slice(0, shadowEnd);
  const midGroup       = sorted.slice(shadowEnd, highlightStart);
  const highlightGroup = sorted.slice(highlightStart);

  // Mid group might be empty only in degenerate single-color input (guarded
  // above); for 4–5 colors it always has at least one entry.
  const midColors = midGroup.length > 0 ? midGroup : shadowGroup;

  return {
    shadows:    collapseGroup(shadowGroup),
    mids:       collapseGroup(midColors),
    highlights: collapseGroup(highlightGroup),
  };
}

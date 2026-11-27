/**
 * zones.ts — lightness-sort, tercile grouping, and zone color derivation.
 *
 * Stub: signatures in place, implementations to follow in Milestone 3.
 */

import type { PickedColor, ZoneColor, Zone } from '../types.js';

/**
 * Assign picked colors to zones (shadows / mids / highlights) by lightness.
 * Exactly 3 colors: darkest → shadows, middle → mids, lightest → highlights.
 * 4–5 colors: split into terciles; within each, use circular mean hue and
 * mean saturation/lightness.
 */
export function assignZones(
  _colors: PickedColor[],
): Record<Zone, ZoneColor> {
  throw new Error('Not implemented');
}

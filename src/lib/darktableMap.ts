/**
 * darktableMap.ts — convert HSL-space zone colors to darktable units.
 *
 * All functions are pure and unit-testable.
 * Stub: signatures in place, implementations to follow in Milestone 4.
 */

import type { ZoneColor, DtZoneValues, DtGrade, Zone } from '../types.js';

/**
 * Map an HSL hue (0–359) to darktable's hue wheel value using DT_HUE_LUT.
 * Uses linear interpolation with circular wraparound.
 *
 * TODO(calibration): LUT is identity until Phase 0 calibration spike.
 */
export function hslHueToDtHue(_hue: number): number {
  throw new Error('Not implemented');
}

/**
 * Map an HSL saturation (0–100) to darktable chroma (0–DT_CHROMA_MAX)
 * using DT_CHROMA_CURVE with linear interpolation.
 *
 * TODO(calibration): curve is linear until Phase 0 calibration spike.
 */
export function hslSaturationToDtChroma(_saturation: number): number {
  throw new Error('Not implemented');
}

/**
 * Convert a zone's HSL color to darktable 4-ways values.
 * Luminance defaults to 0 unless tonal correction is applied separately.
 */
export function zoneColorToDtValues(_zone: ZoneColor): DtZoneValues {
  throw new Error('Not implemented');
}

/**
 * Compute the grey fulcrum percentage from shadow/highlight luminance thresholds.
 * Uses the sRGB → linear conversion.
 */
export function computeGreyFulcrum(_shadowT: number, _highlightT: number): number {
  throw new Error('Not implemented');
}

/**
 * Build a complete DtGrade from zone colors, thresholds, and UI slider values.
 */
export function buildDtGrade(
  _zones: Record<Zone, ZoneColor>,
  _shadowT: number,
  _highlightT: number,
  _strength: number,
  _softness: number,
  _tonalCorrection: boolean,
): DtGrade {
  throw new Error('Not implemented');
}

/**
 * darktableMap.ts — convert HSL-space zone colors to darktable units.
 *
 * All functions are pure and unit-testable with no DOM access.
 * Import types from types.ts; convert at this boundary only — never emit
 * raw HSL values as darktable values.
 */

import type { ZoneColor, DtZoneValues, DtGrade, Zone, AnalysisResult } from '../types.js';
import { srgbToLinear } from './colorMath.js';
import {
  DT_HUE_LUT,
  DT_CHROMA_CURVE,
  DT_CHROMA_MAX,
  DT_RANGES,
  LUMINANCE_NUDGE_MIN,
  LUMINANCE_NUDGE_MAX,
  FALLOFF_MIN,
  FALLOFF_MAX,
} from './constants.js';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Clamp a value to [min, max]. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Linear interpolation over a sorted array of [input, output] control points.
 * Returns the extrapolated boundary value for inputs outside the range.
 */
function lerpLut(lut: Array<[number, number]>, input: number): number {
  if (lut.length === 0) return 0;
  if (lut.length === 1) return lut[0][1];

  // Below the first point — return first output
  if (input <= lut[0][0]) return lut[0][1];
  // Above the last point — return last output
  if (input >= lut[lut.length - 1][0]) return lut[lut.length - 1][1];

  // Find the surrounding segment
  for (let i = 0; i < lut.length - 1; i++) {
    const [x0, y0] = lut[i];
    const [x1, y1] = lut[i + 1];
    if (input >= x0 && input <= x1) {
      const t = (input - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }

  // Fallback (should not be reached)
  return lut[lut.length - 1][1];
}

/**
 * Detect whether DT_HUE_LUT is the identity placeholder
 * (exactly two points: [0,0] and [360,360]).
 */
function isIdentityLut(lut: Array<[number, number]>): boolean {
  return (
    lut.length === 2 &&
    lut[0][0] === 0 && lut[0][1] === 0 &&
    lut[1][0] === 360 && lut[1][1] === 360
  );
}

// ---------------------------------------------------------------------------
// Calibration state
// ---------------------------------------------------------------------------

/**
 * True when DT_HUE_LUT and DT_CHROMA_CURVE have been calibrated against
 * real darktable 5.6 measurements. False means the guide must display an
 * "uncalibrated" notice (AGENTS.md §8.3).
 *
 * TODO(calibration): Set to true only after Phase 0 calibration spike fills
 * in real LUT values in constants.ts.
 */
export const IS_CALIBRATED: boolean = !isIdentityLut(DT_HUE_LUT);

// ---------------------------------------------------------------------------
// Subtask 17.1 — hslHueToDtHue
// ---------------------------------------------------------------------------

/**
 * Map an HSL hue (0–359) to darktable's hue wheel value using DT_HUE_LUT.
 *
 * Uses linear interpolation with circular wraparound: a virtual extra segment
 * is synthesised between the last LUT point and the first LUT point + 360°
 * so that queries near the 0°/360° boundary interpolate smoothly.
 *
 * The current LUT is the identity placeholder [[0,0],[360,360]]; interpolation
 * over it returns the input hue directly (mod 360°). The resulting value is
 * clamped to DT_RANGES.hue by mapToDtGrade.
 *
 * TODO(calibration): LUT is identity until Phase 0 calibration spike.
 */
export function hslHueToDtHue(hslHue: number): number {
  // Normalise input to [0, 360)
  const h = ((hslHue % 360) + 360) % 360;

  // Augment the LUT with a wrap-around segment:
  // append a copy of the first entry shifted by 360° so we can interpolate
  // across the 0°/360° seam.
  const augmented: Array<[number, number]> = [
    ...DT_HUE_LUT,
    [DT_HUE_LUT[0][0] + 360, DT_HUE_LUT[0][1] + 360],
  ];

  return lerpLut(augmented, h);
}

// ---------------------------------------------------------------------------
// Subtask 17.2 — dtChroma
// ---------------------------------------------------------------------------

/**
 * Map HSL saturation (0–100) through the shared chroma curve, then clamp
 * to the selected 4 ways control's real range.
 *
 * The uncalibrated shared curve remains conservative (maximum 25%), so the
 * shadows-lift control's 50% slider limit does not imply we should emit 50%.
 * Zone defaults to shadows for backwards compatibility with direct callers.
 *
 * TODO(calibration): curve is linear until Phase 0 calibration spike.
 */
export function dtChroma(hslSaturation: number, zone: Zone = 'shadows'): number {
  const raw = lerpLut(DT_CHROMA_CURVE, hslSaturation);
  const range = DT_RANGES.chroma[zone];
  return clamp(raw, range.min, Math.min(DT_CHROMA_MAX, range.max));
}

// ---------------------------------------------------------------------------
// Subtask 17.3 — dtLuminance
// ---------------------------------------------------------------------------

/**
 * Compute a darktable luminance nudge for a zone.
 *
 * Returns 0 when tonalCorrection is false.
 *
 * When enabled, applies a small nudge based on how far the zone's lightness
 * deviates from its expected range:
 *   - shadows    (expected l ≤ 33): nudge negatively when l > 33
 *   - highlights (expected l ≥ 66): nudge positively when l < 66
 *   - mids       (33 < l < 66): no nudge — midtones need no correction
 *
 * The nudge is proportional to the deviation, scaled so it stays well within
 * LUMINANCE_NUDGE_MIN..LUMINANCE_NUDGE_MAX (±20).
 */
export function dtLuminance(zone: Zone, hsl: ZoneColor, tonalCorrection: boolean): number {
  if (!tonalCorrection) return 0;

  let nudge = 0;

  if (zone === 'shadows') {
    // Expected: l ≤ 33. If too bright, pull down.
    const excess = hsl.l - 33;
    if (excess > 0) nudge = -(excess / 100) * 60; // scale factor keeps within ±20 for realistic inputs
  } else if (zone === 'highlights') {
    // Expected: l ≥ 66. If too dark, push up.
    const deficit = 66 - hsl.l;
    if (deficit > 0) nudge = (deficit / 100) * 60;
  }
  // mids: no nudge

  return clamp(nudge, LUMINANCE_NUDGE_MIN, LUMINANCE_NUDGE_MAX);
}

// ---------------------------------------------------------------------------
// Subtask 17.4 — greyFulcrum
// ---------------------------------------------------------------------------

/**
 * Compute the grey fulcrum percentage from shadow/highlight luminance thresholds.
 *
 * midpoint    = (shadowT + highlightT) / 2        [0–255, display-referred]
 * linear      = srgbToLinear(midpoint / 255)      [0–1]
 * greyFulcrum = clamp(linear * 100, DT_RANGES.greyFulcrum)   [%]
 *
 * Darktable's default is 18.45 %; typical results should land near it.
 */
export function greyFulcrum(shadowT: number, highlightT: number): number {
  const midpoint = (shadowT + highlightT) / 2;
  const linear = srgbToLinear(midpoint / 255);
  return clamp(linear * 100, DT_RANGES.greyFulcrum.min, DT_RANGES.greyFulcrum.max);
}

// ---------------------------------------------------------------------------
// Subtask 17.5 — falloffs and opacityFromStrength
// ---------------------------------------------------------------------------

/**
 * Map the Softness slider (0–100) to shadows/highlights fall-off values.
 *
 * Both shadows and highlights receive the same value:
 *   value = FALLOFF_MIN + (softness / 100) * (FALLOFF_MAX − FALLOFF_MIN)
 *
 * Results are clamped to their respective DT_RANGES entries.
 */
export function falloffs(softness: number): { shadows: number; highlights: number } {
  const value = FALLOFF_MIN + (softness / 100) * (FALLOFF_MAX - FALLOFF_MIN);
  return {
    shadows:    clamp(value, DT_RANGES.shadowsFalloff.min,    DT_RANGES.shadowsFalloff.max),
    highlights: clamp(value, DT_RANGES.highlightsFalloff.min, DT_RANGES.highlightsFalloff.max),
  };
}

/**
 * Map the Strength slider (0–100) directly to module opacity (%).
 * Clamped to DT_RANGES.opacity.
 */
export function opacityFromStrength(strength: number): number {
  return clamp(strength, DT_RANGES.opacity.min, DT_RANGES.opacity.max);
}

// ---------------------------------------------------------------------------
// Subtask 17.6 — mapToDtGrade
// ---------------------------------------------------------------------------

/**
 * Assemble a full DtGrade from zone colors, analysis result, and UI slider
 * values. All output fields are clamped to their DT_RANGES entries.
 *
 * @param zones         Record of shadow/mid/highlight ZoneColors (HSL-space)
 * @param analysis      AnalysisResult supplying shadowT and highlightT
 * @param strength      Strength slider value (0–100) → module opacity
 * @param softness      Softness slider value (0–100) → mask fall-off
 * @param tonalCorrection  Whether to apply luminance nudges
 */
export function mapToDtGrade(
  zones: Record<Zone, ZoneColor>,
  analysis: AnalysisResult,
  strength: number,
  softness: number,
  tonalCorrection: boolean,
): DtGrade {
  const zoneNames: Zone[] = ['shadows', 'mids', 'highlights'];

  const dtZones = {} as Record<Zone, DtZoneValues>;

  for (const zone of zoneNames) {
    const hsl = zones[zone];

    const hue       = clamp(hslHueToDtHue(hsl.h), DT_RANGES.hue.min, DT_RANGES.hue.max);
    const chroma    = clamp(
      dtChroma(hsl.s, zone),
      DT_RANGES.chroma[zone].min,
      DT_RANGES.chroma[zone].max,
    );
    const luminance = clamp(dtLuminance(zone, hsl, tonalCorrection), DT_RANGES.luminance.min, DT_RANGES.luminance.max);

    dtZones[zone] = { hue, chroma, luminance };
  }

  const fo = falloffs(softness);

  return {
    zones: dtZones,
    greyFulcrumPct:      clamp(greyFulcrum(analysis.shadowT, analysis.highlightT), DT_RANGES.greyFulcrum.min,       DT_RANGES.greyFulcrum.max),
    shadowsFalloff:      clamp(fo.shadows,                                         DT_RANGES.shadowsFalloff.min,    DT_RANGES.shadowsFalloff.max),
    highlightsFalloff:   clamp(fo.highlights,                                      DT_RANGES.highlightsFalloff.min, DT_RANGES.highlightsFalloff.max),
    opacityPct:          clamp(opacityFromStrength(strength),                      DT_RANGES.opacity.min,           DT_RANGES.opacity.max),
  };
}

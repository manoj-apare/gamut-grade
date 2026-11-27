/**
 * histogram.ts — luminance percentile thresholds and per-zone dominant color.
 *
 * Uses `quantize` for median-cut palette extraction.
 * Stub: signatures in place, implementations to follow in Milestone 2.
 */

import type { RGB, AnalysisResult } from '../types.js';

/**
 * Compute luminance percentile thresholds from a flat array of RGB pixels.
 * Returns the shadow (33rd) and highlight (66th) percentile luminance values
 * in the 0–255 range.
 */
export function computeThresholds(
  _pixels: RGB[],
): { shadowT: number; highlightT: number } {
  throw new Error('Not implemented');
}

/**
 * Extract three representative colors (shadow / mid / highlight) from an
 * array of RGB pixels using histogram bucketing + median-cut quantization.
 */
export function extractHistogramColors(
  _pixels: RGB[],
  _shadowT: number,
  _highlightT: number,
): AnalysisResult {
  throw new Error('Not implemented');
}

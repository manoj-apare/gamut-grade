/**
 * histogram.ts — Luminance percentile thresholds and per-zone dominant color
 * extraction via median-cut quantization.
 *
 * All functions are pure with no DOM dependencies.
 * Requirements: 2.1, 2.2, 2.3
 */

import quantize from 'quantize';
import { SHADOW_PERCENTILE, HIGHLIGHT_PERCENTILE } from './constants.js';
import type { RGB } from '../types.js';

// ---------------------------------------------------------------------------
// 8.1 — Percentile thresholds
// ---------------------------------------------------------------------------

/**
 * Compute luminance-percentile thresholds from a flat RGBA pixel array.
 *
 * @param pixels - Flat `Uint8ClampedArray` in RGBA order (from `ImageData.data`).
 * @param p1     - Lower percentile (default: `SHADOW_PERCENTILE` = 0.33).
 * @param p2     - Upper percentile (default: `HIGHLIGHT_PERCENTILE` = 0.66).
 * @returns `shadowT` (p1 percentile luminance) and `highlightT` (p2 percentile
 *          luminance), both in the 0–255 range.
 *
 * Requirements: 2.1
 */
export function computePercentiles(
  pixels: Uint8ClampedArray,
  p1: number = SHADOW_PERCENTILE,
  p2: number = HIGHLIGHT_PERCENTILE,
): { shadowT: number; highlightT: number } {
  const pixelCount = Math.floor(pixels.length / 4);

  // Collect per-pixel luminance values using the BT.709 coefficients.
  const luminances: number[] = new Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const r = pixels[i * 4];
    const g = pixels[i * 4 + 1];
    const b = pixels[i * 4 + 2];
    luminances[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  luminances.sort((a, b) => a - b);

  // Compute the value at percentile p by flooring the fractional index.
  const shadowIdx    = Math.floor(p1 * (luminances.length - 1));
  const highlightIdx = Math.floor(p2 * (luminances.length - 1));

  return {
    shadowT:    luminances[shadowIdx]    ?? 0,
    highlightT: luminances[highlightIdx] ?? 0,
  };
}

// ---------------------------------------------------------------------------
// 8.2 — Per-zone dominant color (median-cut quantization)
// ---------------------------------------------------------------------------

/**
 * Type alias for quantize input format: an array of [r, g, b] tuples.
 */
type PixelTuple = [number, number, number];

/**
 * Compute the arithmetic mean color of a bucket of pixels.
 * Used as a fallback when `quantize` returns false (uniform/tiny bucket).
 */
function averageColor(bucket: PixelTuple[]): RGB {
  let rSum = 0, gSum = 0, bSum = 0;
  for (const [r, g, b] of bucket) {
    rSum += r;
    gSum += g;
    bSum += b;
  }
  const n = bucket.length;
  return {
    r: Math.round(rSum / n),
    g: Math.round(gSum / n),
    b: Math.round(bSum / n),
  };
}

/**
 * Extract the dominant RGB color from an array of [r, g, b] pixel tuples
 * using the `quantize` median-cut library.
 *
 * Falls back to the arithmetic mean when `quantize` returns false (which
 * happens for uniform inputs — all pixels the same color — or very small
 * buckets where median-cut cannot split further).
 *
 * Returns `null` only when the bucket is completely empty.
 */
function dominantFromBucket(bucket: PixelTuple[]): RGB | null {
  if (bucket.length === 0) return null;

  // quantize(pixels, colorCount) — colorCount=1 gives us one dominant color.
  // quantize returns false when all pixels are identical or the bucket is too
  // small to split; in that case fall back to the arithmetic mean.
  const palette = quantize(bucket, 1);
  if (!palette) return averageColor(bucket);

  const colors = palette.palette() as PixelTuple[] | null;
  if (!colors || colors.length === 0) return averageColor(bucket);

  const [r, g, b] = colors[0];
  return { r, g, b };
}

/**
 * Compute the global median-cut dominant color across all pixels.
 * Used as a fallback for any empty zone bucket.
 */
function globalDominant(allPixels: PixelTuple[]): RGB {
  const result = dominantFromBucket(allPixels);
  if (result) return result;
  // Absolute fallback (pathological: empty input array).
  return { r: 128, g: 128, b: 128 };
}

/**
 * Bucket pixels into shadow / mid / highlight zones by luminance, then find
 * the dominant color in each zone via median-cut quantization.
 *
 * @param pixels     - Flat `Uint8ClampedArray` in RGBA order.
 * @param shadowT    - Shadow/mid luminance boundary (from `computePercentiles`).
 * @param highlightT - Mid/highlight luminance boundary (from `computePercentiles`).
 * @returns An object with `shadow`, `mid`, and `highlight` RGB colors.
 *
 * Requirements: 2.2, 2.3
 */
export function dominantColorPerZone(
  pixels: Uint8ClampedArray,
  shadowT: number,
  highlightT: number,
): { shadow: RGB; mid: RGB; highlight: RGB } {
  const pixelCount = Math.floor(pixels.length / 4);

  const shadowBucket:    PixelTuple[] = [];
  const midBucket:       PixelTuple[] = [];
  const highlightBucket: PixelTuple[] = [];
  const allPixels:       PixelTuple[] = [];

  for (let i = 0; i < pixelCount; i++) {
    const r = pixels[i * 4];
    const g = pixels[i * 4 + 1];
    const b = pixels[i * 4 + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    const tuple: PixelTuple = [r, g, b];
    allPixels.push(tuple);

    if (lum < shadowT) {
      shadowBucket.push(tuple);
    } else if (lum < highlightT) {
      midBucket.push(tuple);
    } else {
      highlightBucket.push(tuple);
    }
  }

  // Compute the global fallback once (lazy — only used if a bucket is empty).
  const fallback = (): RGB => globalDominant(allPixels);

  const shadow    = dominantFromBucket(shadowBucket)    ?? fallback();
  const mid       = dominantFromBucket(midBucket)       ?? fallback();
  const highlight = dominantFromBucket(highlightBucket) ?? fallback();

  return { shadow, mid, highlight };
}

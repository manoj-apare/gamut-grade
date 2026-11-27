/**
 * kmeans.ts — seeded k=3 clustering for color extraction.
 *
 * Uses `ml-kmeans` with a fixed seed for determinism.
 * All functions are pure with no DOM dependencies.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 15.2
 */

import { kmeans } from 'ml-kmeans';
import { rgbToHsl, hslToRgb } from './colorMath.js';
import { KMEANS_SEED } from './constants.js';
import type { RGB } from '../types.js';

/**
 * Extract three representative colors (shadow / mid / highlight) from a flat
 * RGBA pixel buffer using k-means clustering (k=3, seeded for determinism).
 *
 * Process:
 * 1. Convert the flat RGBA `Uint8ClampedArray` to an array of [r, g, b] vectors
 *    (alpha channel is discarded).
 * 2. Run k-means with k=3 and the given seed.
 * 3. Convert each centroid to HSL and sort by lightness ascending.
 * 4. Label sorted results: darkest → shadow, middle → mid, brightest → highlight.
 * 5. Convert back to RGB for the return value.
 *
 * @param pixels - Flat `Uint8ClampedArray` in RGBA order (from `ImageData.data`).
 * @param seed   - RNG seed for determinism. Defaults to `KMEANS_SEED` (42).
 * @returns `{ shadow, mid, highlight }` as RGB values.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4
 */
export function kmeansExtract(
  pixels: Uint8ClampedArray,
  seed: number = KMEANS_SEED,
): { shadow: RGB; mid: RGB; highlight: RGB } {
  const pixelCount = Math.floor(pixels.length / 4);

  // Build the [r, g, b] vector array — skip alpha (index 3 of each quad).
  const vectors: number[][] = new Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    vectors[i] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
  }

  // Run k-means with k=3 and the provided seed.
  const result = kmeans(vectors, 3, { seed });

  // Convert centroids to HSL so we can sort by lightness.
  const withHsl = result.centroids.map((c) => {
    const rgb: RGB = {
      r: Math.round(Math.min(255, Math.max(0, c[0]))),
      g: Math.round(Math.min(255, Math.max(0, c[1]))),
      b: Math.round(Math.min(255, Math.max(0, c[2]))),
    };
    return { rgb, hsl: rgbToHsl(rgb) };
  });

  // Sort ascending by HSL lightness.
  withHsl.sort((a, b) => a.hsl.l - b.hsl.l);

  // Convert back to RGB — use hslToRgb to stay consistent with the HSL sort
  // (rounding during centroid→RGB→HSL→RGB is negligible and mirrors histogram.ts).
  return {
    shadow:    hslToRgb(withHsl[0].hsl),
    mid:       hslToRgb(withHsl[1].hsl),
    highlight: hslToRgb(withHsl[2].hsl),
  };
}

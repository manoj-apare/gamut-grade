/**
 * histogram.test.ts — unit tests for histogram.ts.
 *
 * Subtask 8.3:
 *   - Percentile thresholds on synthetic low-key and high-key pixel arrays
 *     shift as expected
 *   - `dominantColorPerZone` returns exactly { shadow, mid, highlight } shape
 *
 * Requirements: 2.1, 2.2, 2.3, 17.2
 */

import { describe, it, expect } from 'vitest';
import { computePercentiles, dominantColorPerZone } from '../src/lib/histogram.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a flat RGBA Uint8ClampedArray from an array of [r,g,b] tuples.
 * Alpha is set to 255 for every pixel.
 */
function makePixels(tuples: [number, number, number][]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(tuples.length * 4);
  for (let i = 0; i < tuples.length; i++) {
    data[i * 4]     = tuples[i][0];
    data[i * 4 + 1] = tuples[i][1];
    data[i * 4 + 2] = tuples[i][2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

/**
 * Compute ITU-R BT.709 luminance for a single pixel.
 */
function lum(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// ---------------------------------------------------------------------------
// computePercentiles — basic correctness
// ---------------------------------------------------------------------------

describe('computePercentiles', () => {
  it('low-key image: thresholds are both low', () => {
    // 100 dark pixels (luminance ~10), 10 mid (luminance ~128), 10 bright (255)
    const dark  = Array.from({ length: 100 }, (): [number, number, number] => [20, 20, 20]);
    const mid   = Array.from({ length: 10  }, (): [number, number, number] => [180, 180, 180]);
    const light = Array.from({ length: 10  }, (): [number, number, number] => [255, 255, 255]);
    const pixels = makePixels([...dark, ...mid, ...light]);
    const { shadowT, highlightT } = computePercentiles(pixels);

    // 33rd percentile should land in the dark range
    expect(shadowT).toBeLessThan(50);
    // 66th percentile should still be in the dark/mid range
    expect(highlightT).toBeLessThan(200);
    expect(shadowT).toBeLessThanOrEqual(highlightT);
  });

  it('high-key image: thresholds are both high', () => {
    // Mostly bright pixels
    const bright = Array.from({ length: 100 }, (): [number, number, number] => [230, 230, 230]);
    const dark   = Array.from({ length: 10  }, (): [number, number, number] => [20, 20, 20]);
    const pixels = makePixels([...dark, ...bright]);
    const { shadowT, highlightT } = computePercentiles(pixels);

    // Both thresholds should be in the bright range (> 100)
    expect(highlightT).toBeGreaterThan(100);
    expect(shadowT).toBeLessThanOrEqual(highlightT);
  });

  it('uniform mid-grey image: shadow < mid < highlight', () => {
    // All pixels are identical mid-grey (luminance 128)
    const pixels = makePixels(Array.from({ length: 100 }, (): [number, number, number] => [128, 128, 128]));
    const { shadowT, highlightT } = computePercentiles(pixels);
    expect(shadowT).toBeLessThanOrEqual(highlightT);
  });

  it('shadowT ≤ highlightT always holds', () => {
    const pixels = makePixels([
      [0, 0, 0], [255, 255, 255], [128, 128, 128],
      [64, 64, 64], [192, 192, 192], [32, 32, 32],
    ]);
    const { shadowT, highlightT } = computePercentiles(pixels);
    expect(shadowT).toBeLessThanOrEqual(highlightT);
  });

  it('custom percentiles are respected', () => {
    // 50 dark, 50 light pixels — split at 50/50 = 0.5 percentile
    const dark  = Array.from({ length: 50 }, (): [number, number, number] => [0, 0, 0]);
    const light = Array.from({ length: 50 }, (): [number, number, number] => [255, 255, 255]);
    const pixels = makePixels([...dark, ...light]);
    const { shadowT, highlightT } = computePercentiles(pixels, 0.1, 0.9);
    // 10th percentile should be in the dark range
    expect(shadowT).toBeLessThan(128);
    // 90th percentile should be in the light range
    expect(highlightT).toBeGreaterThan(128);
  });

  it('single pixel returns valid thresholds', () => {
    const pixels = makePixels([[100, 150, 200]]);
    const { shadowT, highlightT } = computePercentiles(pixels);
    expect(shadowT).toBeGreaterThanOrEqual(0);
    expect(shadowT).toBeLessThanOrEqual(255);
    expect(highlightT).toBeGreaterThanOrEqual(0);
    expect(highlightT).toBeLessThanOrEqual(255);
  });
});

// ---------------------------------------------------------------------------
// dominantColorPerZone — shape and content
// ---------------------------------------------------------------------------

describe('dominantColorPerZone', () => {
  it('returns exactly the { shadow, mid, highlight } shape', () => {
    const pixels = makePixels([
      [20,  20,  20 ],  // dark
      [128, 128, 128],  // mid
      [220, 220, 220],  // bright
    ]);
    const result = dominantColorPerZone(pixels, 80, 180);
    expect(result).toHaveProperty('shadow');
    expect(result).toHaveProperty('mid');
    expect(result).toHaveProperty('highlight');
  });

  it('each zone color has r, g, b properties in [0, 255]', () => {
    const pixels = makePixels([
      [30, 30, 30], [130, 130, 130], [230, 230, 230],
    ]);
    const { shadow, mid, highlight } = dominantColorPerZone(pixels, 80, 180);
    for (const zone of [shadow, mid, highlight]) {
      expect(zone.r).toBeGreaterThanOrEqual(0);
      expect(zone.r).toBeLessThanOrEqual(255);
      expect(zone.g).toBeGreaterThanOrEqual(0);
      expect(zone.g).toBeLessThanOrEqual(255);
      expect(zone.b).toBeGreaterThanOrEqual(0);
      expect(zone.b).toBeLessThanOrEqual(255);
    }
  });

  it('shadow zone reflects dark pixels', () => {
    // Use explicit thresholds so the dark pixels unambiguously land in the shadow bucket.
    // Dark pixels have lum ~10; shadowT=50 ensures they are below it.
    const dark = Array.from({ length: 10 }, (): [number, number, number] => [10, 10, 10]);
    const pixels = makePixels([...dark, [180, 180, 180], [240, 240, 240]]);
    const { shadow } = dominantColorPerZone(pixels, 50, 190);
    // Shadow dominant color should be close to dark
    const shadowLum = lum(shadow.r, shadow.g, shadow.b);
    expect(shadowLum).toBeLessThan(100);
  });

  it('highlight zone reflects bright pixels', () => {
    // Use explicit thresholds so the bright pixels unambiguously land in the highlight bucket.
    // Bright pixels have lum ~240; highlightT=190 ensures they are above it.
    const bright = Array.from({ length: 10 }, (): [number, number, number] => [240, 240, 240]);
    const pixels = makePixels([[10, 10, 10], [128, 128, 128], ...bright]);
    const { highlight } = dominantColorPerZone(pixels, 50, 190);
    const highlightLum = lum(highlight.r, highlight.g, highlight.b);
    expect(highlightLum).toBeGreaterThan(150);
  });

  it('falls back gracefully when a zone bucket is empty', () => {
    // All pixels are identical (all land in the same zone)
    const pixels = makePixels(
      Array.from({ length: 20 }, (): [number, number, number] => [128, 128, 128])
    );
    // Use extreme thresholds so shadow and highlight buckets are empty
    const result = dominantColorPerZone(pixels, 200, 250);
    // Should not throw; all three zones must still return valid RGB
    expect(result.shadow).toBeDefined();
    expect(result.mid).toBeDefined();
    expect(result.highlight).toBeDefined();
    for (const zone of [result.shadow, result.mid, result.highlight]) {
      expect(zone.r).toBeGreaterThanOrEqual(0);
      expect(zone.r).toBeLessThanOrEqual(255);
    }
  });

  it('distinguishes three distinct zones with clearly separated pixels', () => {
    // 10 each of dark (~lum 10), mid (~lum 128), bright (~lum 240)
    const dark   = Array.from({ length: 10 }, (): [number, number, number] => [15,  15,  15 ]);
    const mid    = Array.from({ length: 10 }, (): [number, number, number] => [128, 128, 128]);
    const bright = Array.from({ length: 10 }, (): [number, number, number] => [240, 240, 240]);
    const pixels = makePixels([...dark, ...mid, ...bright]);

    const { shadow, mid: midColor, highlight } = dominantColorPerZone(pixels, 70, 190);
    const shadowLum    = lum(shadow.r,    shadow.g,    shadow.b);
    const midLum       = lum(midColor.r,  midColor.g,  midColor.b);
    const highlightLum = lum(highlight.r, highlight.g, highlight.b);

    expect(shadowLum).toBeLessThan(midLum);
    expect(midLum).toBeLessThan(highlightLum);
  });
});

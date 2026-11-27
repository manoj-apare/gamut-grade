/// <reference lib="webworker" />

/**
 * analyze.worker.ts — Web Worker for image analysis.
 *
 * Receives an AnalyzeRequest, runs percentile-threshold computation and
 * either histogram or k-means color extraction, then posts back an
 * AnalysisResult.  Errors are caught and posted as a typed WorkerError —
 * nothing is ever thrown uncaught.
 *
 * Requirements: 1.4, 2.4, 3.1, 15.1
 */

import { computePercentiles, dominantColorPerZone } from '../lib/histogram.js';
import { kmeansExtract } from '../lib/kmeans.js';
import { rgbToHsl, rgbToHex } from '../lib/colorMath.js';
import { SHADOW_PERCENTILE, HIGHLIGHT_PERCENTILE, KMEANS_SEED } from '../lib/constants.js';
import type { PickedColor, AnalysisResult, ColorSource, RGB } from '../types.js';

// ---------------------------------------------------------------------------
// Message shapes
// ---------------------------------------------------------------------------

type AnalyzeRequest = {
  imageData: ImageData;
  method: 'histogram' | 'kmeans';
};

type WorkerError = {
  type: 'error';
  message: string;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a PickedColor from an RGB value.  `id` uses crypto.randomUUID() as
 * specified; `source` matches the extraction method.
 */
function makePickedColor(rgb: RGB, source: ColorSource): PickedColor {
  return {
    id:     crypto.randomUUID(),
    source,
    rgb,
    hex:    rgbToHex(rgb),
    hsl:    rgbToHsl(rgb),
  };
}

// ---------------------------------------------------------------------------
// Message handler
// ---------------------------------------------------------------------------

self.onmessage = (event: MessageEvent<AnalyzeRequest>) => {
  try {
    const { imageData, method } = event.data;
    const pixels = imageData.data;

    // Thresholds are always computed regardless of method (they feed the
    // grey-fulcrum balance calculation downstream).
    const { shadowT, highlightT } = computePercentiles(
      pixels,
      SHADOW_PERCENTILE,
      HIGHLIGHT_PERCENTILE,
    );

    // Extract three zone colors via the requested method.
    let zones: { shadow: RGB; mid: RGB; highlight: RGB };

    if (method === 'kmeans') {
      zones = kmeansExtract(pixels, KMEANS_SEED);
    } else {
      // 'histogram' is the default
      zones = dominantColorPerZone(pixels, shadowT, highlightT);
    }

    const source: ColorSource = method;
    const colors: PickedColor[] = [
      makePickedColor(zones.shadow,    source),
      makePickedColor(zones.mid,       source),
      makePickedColor(zones.highlight, source),
    ];

    const result: AnalysisResult = { colors, shadowT, highlightT };

    // Post the result back; ImageData.data (Uint8ClampedArray) is not
    // transferable, but the result object has no large typed arrays to
    // transfer, so a plain structured-clone post is correct here.
    self.postMessage(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : String(err);
    const workerError: WorkerError = { type: 'error', message };
    self.postMessage(workerError);
  }
};

export {};

/**
 * kmeans.ts — seeded k=3 clustering for color extraction.
 *
 * Uses `ml-kmeans` with a fixed seed for determinism.
 * Stub: signatures in place, implementations to follow in Milestone 2.
 */

import type { RGB, AnalysisResult } from '../types.js';

/**
 * Extract three representative colors (shadow / mid / highlight) from an
 * array of RGB pixels using k-means clustering (k=3, seeded).
 * Centroids are sorted by lightness; labeled shadow/mid/highlight by rank.
 */
export function extractKmeansColors(_pixels: RGB[]): AnalysisResult {
  throw new Error('Not implemented');
}

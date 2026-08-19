import { circularHueDistance, circularHueMean } from './color-convert.js';

const DEFAULT_K = 3;
const DEFAULT_ITERATIONS = 10;

function chromaWeight(s) {
  return s / 100;
}

// Distance combines circular hue distance with s/l Euclidean distance;
// near-gray pixels (low saturation) contribute a down-weighted hue term so
// they don't drag cluster centroids toward a meaningless hue — same
// chroma-weighting principle as histogram.js's dominantColor().
function distance(pixel, centroid) {
  const hueDist = circularHueDistance(pixel.h, centroid.h) / 180;
  const satDist = Math.abs(pixel.s - centroid.s) / 100;
  const lumDist = Math.abs(pixel.l - centroid.l) / 100;
  const hueWeight = chromaWeight(pixel.s);
  return hueWeight * hueDist * hueDist + satDist * satDist + lumDist * lumDist;
}

function centroidFromPixels(pixels) {
  if (pixels.length === 0) return { h: 0, s: 0, l: 50 };

  const weights = pixels.map((p) => chromaWeight(p.s));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const h = totalWeight > 1e-6 ? circularHueMean(pixels.map((p) => p.h), weights) : 0;
  const s = pixels.reduce((sum, p) => sum + p.s, 0) / pixels.length;
  const l = pixels.reduce((sum, p) => sum + p.l, 0) / pixels.length;

  return { h, s, l };
}

// Deterministic seeding: sort by luminance, split into k equal-size groups,
// seed each centroid from its group. Avoids randomness so results are
// reproducible across runs on the same image.
function initCentroids(pixels, k) {
  const sorted = [...pixels].sort((a, b) => a.l - b.l);
  const groupSize = Math.ceil(sorted.length / k);
  const centroids = [];
  for (let i = 0; i < k; i++) {
    const group = sorted.slice(i * groupSize, (i + 1) * groupSize);
    centroids.push(centroidFromPixels(group.length ? group : sorted));
  }
  return centroids;
}

export function kMeansCluster(pixels, k = DEFAULT_K, iterations = DEFAULT_ITERATIONS) {
  if (pixels.length === 0) {
    return Array.from({ length: k }, () => ({ h: 0, s: 0, l: 50 }));
  }

  let centroids = initCentroids(pixels, k);

  for (let iter = 0; iter < iterations; iter++) {
    const clusters = Array.from({ length: k }, () => []);
    for (const pixel of pixels) {
      let bestIndex = 0;
      let bestDist = Infinity;
      for (let i = 0; i < k; i++) {
        const d = distance(pixel, centroids[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIndex = i;
        }
      }
      clusters[bestIndex].push(pixel);
    }
    centroids = clusters.map((cluster, i) => (cluster.length ? centroidFromPixels(cluster) : centroids[i]));
  }

  return centroids;
}

// Global k=3 clustering over all pixels (no luminance bucketing), centroids
// sorted by mean luminance ascending and labeled shadow/mid/highlight by
// rank — same output shape the histogram-mode path produces, so downstream
// code (harmony matching, preview render, exports) needs no branching.
export function kMeansZoneColors(hslPixels, k = DEFAULT_K, iterations = DEFAULT_ITERATIONS) {
  const centroids = kMeansCluster(hslPixels, k, iterations);
  const sorted = [...centroids].sort((a, b) => a.l - b.l);
  return { shadow: sorted[0], mid: sorted[1], highlight: sorted[2] };
}

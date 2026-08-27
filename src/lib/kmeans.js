import { kmeans } from 'ml-kmeans';
import { rgbToHsl } from './color-convert.js';

const DEFAULT_K = 3;

function averageRgb(rgbPixels) {
  const sum = rgbPixels.reduce((acc, [r, g, b]) => [acc[0] + r, acc[1] + g, acc[2] + b], [0, 0, 0]);
  return [sum[0] / rgbPixels.length, sum[1] / rgbPixels.length, sum[2] / rgbPixels.length];
}

// Global k=3 clustering over all pixels' RGB values (no luminance
// bucketing), centroids sorted by mean luminance ascending and labeled
// shadow/mid/highlight by rank — same output shape the histogram-mode path
// produces, so downstream code (harmony matching, preview render, exports)
// needs no branching.
export function kMeansZoneColors(rgbPixels, k = DEFAULT_K) {
  if (rgbPixels.length === 0) {
    return { shadow: { h: 0, s: 0, l: 50 }, mid: { h: 0, s: 0, l: 50 }, highlight: { h: 0, s: 0, l: 50 } };
  }

  let centroidsRgb;
  if (rgbPixels.length < k) {
    const [r, g, b] = averageRgb(rgbPixels);
    centroidsRgb = [[r, g, b], [r, g, b], [r, g, b]];
  } else {
    ({ centroids: centroidsRgb } = kmeans(rgbPixels, k));
  }

  const centroids = centroidsRgb
    .map(([r, g, b]) => rgbToHsl(Math.round(r), Math.round(g), Math.round(b)))
    .sort((a, b) => a.l - b.l);

  return { shadow: centroids[0], mid: centroids[1], highlight: centroids[2] };
}

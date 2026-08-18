import { rgbToHsl, circularHueMean } from './color-convert.js';

export const CONFIG = {
  shadowPercentile: 33,
  highlightPercentile: 66,
  hueBinCount: 36, // 10° bins
};

export function luminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function buildLuminanceHistogram(pixels) {
  const counts = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const l = Math.round(luminance(pixels[i], pixels[i + 1], pixels[i + 2]));
    counts[Math.min(255, Math.max(0, l))]++;
    total++;
  }
  return { counts, total };
}

export function percentileLuminance({ counts, total }, percentile) {
  const target = (percentile / 100) * total;
  let cumulative = 0;
  for (let l = 0; l < 256; l++) {
    cumulative += counts[l];
    if (cumulative >= target) return l;
  }
  return 255;
}

export function computeBucketThresholds(pixels, config = CONFIG) {
  const histogram = buildLuminanceHistogram(pixels);
  return {
    shadowT: percentileLuminance(histogram, config.shadowPercentile),
    highlightT: percentileLuminance(histogram, config.highlightPercentile),
  };
}

export function bucketPixels(pixels, thresholds) {
  const { shadowT, highlightT } = thresholds;
  const zones = { shadow: [], mid: [], highlight: [] };
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const l = luminance(r, g, b);
    const zone = l <= shadowT ? 'shadow' : l >= highlightT ? 'highlight' : 'mid';
    zones[zone].push(rgbToHsl(r, g, b));
  }
  return zones;
}

// Histogram-mode dominant color: bins hues, weights each pixel's contribution
// by chroma (saturation) so near-gray pixels barely influence the result,
// then returns the weighted-average color of the winning (most common) bin
// rather than a plain mean — avoids muddying distinct colors together.
export function dominantColor(hslPixels, config = CONFIG) {
  if (hslPixels.length === 0) return { h: 0, s: 0, l: 50 };

  const binCount = config.hueBinCount;
  const binSize = 360 / binCount;
  const binWeights = new Array(binCount).fill(0);

  for (const { h, s } of hslPixels) {
    const chromaWeight = s / 100;
    const bin = Math.min(binCount - 1, Math.floor(h / binSize));
    binWeights[bin] += chromaWeight;
  }

  const totalChromaWeight = binWeights.reduce((sum, w) => sum + w, 0);

  if (totalChromaWeight < 1e-6) {
    // Zone is effectively achromatic — hue is meaningless, average s/l only.
    const s = hslPixels.reduce((sum, p) => sum + p.s, 0) / hslPixels.length;
    const l = hslPixels.reduce((sum, p) => sum + p.l, 0) / hslPixels.length;
    return { h: 0, s, l };
  }

  let winningBin = 0;
  for (let i = 1; i < binCount; i++) {
    if (binWeights[i] > binWeights[winningBin]) winningBin = i;
  }

  const binPixels = hslPixels.filter(({ h }) => Math.min(binCount - 1, Math.floor(h / binSize)) === winningBin);
  const weights = binPixels.map((p) => p.s / 100);
  const weightSum = weights.reduce((sum, w) => sum + w, 0);

  const h = circularHueMean(binPixels.map((p) => p.h), weights);
  const s = binPixels.reduce((sum, p, idx) => sum + p.s * weights[idx], 0) / weightSum;
  const l = binPixels.reduce((sum, p) => sum + p.l, 0) / binPixels.length;

  return { h, s, l };
}

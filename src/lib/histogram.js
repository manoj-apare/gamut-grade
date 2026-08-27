import quantize from 'quantize';
import { rgbToHsl } from './color-convert.js';

export const CONFIG = {
  shadowPercentile: 33,
  highlightPercentile: 66,
  paletteColorCount: 8, // colors quantize buckets each zone into before picking the dominant one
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
    zones[zone].push([r, g, b]);
  }
  return zones;
}

function averageRgb(rgbPixels) {
  const sum = rgbPixels.reduce((acc, [r, g, b]) => [acc[0] + r, acc[1] + g, acc[2] + b], [0, 0, 0]);
  return [sum[0] / rgbPixels.length, sum[1] / rgbPixels.length, sum[2] / rgbPixels.length];
}

// Histogram-mode dominant color: median-cut quantizes the zone's RGB pixels
// into a small palette (quantize) and takes the most-represented color.
export function dominantColor(rgbPixels, config = CONFIG) {
  if (rgbPixels.length === 0) return { h: 0, s: 0, l: 50 };

  const cmap = quantize(rgbPixels, config.paletteColorCount);
  const palette = cmap ? cmap.palette() : [];
  const [r, g, b] = palette.length > 0 ? palette[0] : averageRgb(rgbPixels);

  return rgbToHsl(r, g, b);
}

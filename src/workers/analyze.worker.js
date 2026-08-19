import { computeBucketThresholds, bucketPixels, dominantColor } from '../lib/histogram.js';
import { rgbToHsl } from '../lib/color-convert.js';
import { kMeansZoneColors } from '../lib/kmeans.js';
import { suggestHarmonyPreset } from '../lib/harmony.js';
import { computeBalance } from '../lib/nxstudio-export.js';

self.onmessage = (event) => {
  const { pixels, colorMethod = 'histogram' } = event.data;

  // Percentile thresholds are always computed, independent of colorMethod —
  // they drive Balance and preview/compare luminance blending only, not
  // which pixels contribute to which zone color.
  const thresholds = computeBucketThresholds(pixels);

  let zoneColors;
  if (colorMethod === 'kmeans') {
    const hslPixels = [];
    for (let i = 0; i < pixels.length; i += 4) {
      hslPixels.push(rgbToHsl(pixels[i], pixels[i + 1], pixels[i + 2]));
    }
    zoneColors = kMeansZoneColors(hslPixels);
  } else {
    const zones = bucketPixels(pixels, thresholds);
    zoneColors = {
      shadow: dominantColor(zones.shadow),
      mid: dominantColor(zones.mid),
      highlight: dominantColor(zones.highlight),
    };
  }

  const { preset, scores } = suggestHarmonyPreset({
    shadow: zoneColors.shadow.h,
    mid: zoneColors.mid.h,
    highlight: zoneColors.highlight.h,
  });

  const balance = computeBalance(thresholds.shadowT, thresholds.highlightT);

  self.postMessage({
    thresholds,
    zoneColors,
    suggestedPreset: preset,
    presetScores: scores,
    balance,
  });
};

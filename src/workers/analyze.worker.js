import { computeBucketThresholds, bucketPixels, dominantColor } from '../lib/histogram.js';
import { suggestHarmonyPreset } from '../lib/harmony.js';
import { computeBalance } from '../lib/nxstudio-export.js';

self.onmessage = (event) => {
  const { pixels } = event.data;

  const thresholds = computeBucketThresholds(pixels);
  const zones = bucketPixels(pixels, thresholds);

  const zoneColors = {
    shadow: dominantColor(zones.shadow),
    mid: dominantColor(zones.mid),
    highlight: dominantColor(zones.highlight),
  };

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

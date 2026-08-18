import { rgbToHsl, hslToRgb, circularHueMean } from '../lib/color-convert.js';
import { luminance } from '../lib/histogram.js';

// Skin-tone hue band, moderate-to-high saturation, mid luminance — see
// AGENTS.md "Skin tone protection". Preview-only: never affects export values.
const SKIN_HUE_MIN = 10;
const SKIN_HUE_MAX = 40;
const SKIN_SAT_MIN = 25;
const SKIN_LUM_MIN = 60;
const SKIN_LUM_MAX = 200;
const SKIN_DAMPEN_FACTOR = 0.4;

function zoneWeightsForLuminance(l, thresholds) {
  const { shadowT, highlightT } = thresholds;
  const midpoint = (shadowT + highlightT) / 2;
  let shadow = 0;
  let mid = 0;
  let highlight = 0;

  if (l <= shadowT) {
    shadow = 1;
  } else if (l <= midpoint) {
    const t = (l - shadowT) / Math.max(1, midpoint - shadowT);
    shadow = 1 - t;
    mid = t;
  } else if (l <= highlightT) {
    const t = (l - midpoint) / Math.max(1, highlightT - midpoint);
    mid = 1 - t;
    highlight = t;
  } else {
    highlight = 1;
  }
  return { shadow, mid, highlight };
}

function isSkinHue(h, s, l) {
  return h >= SKIN_HUE_MIN && h <= SKIN_HUE_MAX && s >= SKIN_SAT_MIN && l >= SKIN_LUM_MIN && l <= SKIN_LUM_MAX;
}

export function renderPreview({ sourceImageData, thresholds, zoneColors, blending, skinProtection }) {
  const { data, width, height } = sourceImageData;
  const output = new Uint8ClampedArray(data.length);
  const strength = blending / 100;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    const l = luminance(r, g, b);
    const weights = zoneWeightsForLuminance(l, thresholds);
    const hsl = rgbToHsl(r, g, b);

    let pixelStrength = strength;
    if (skinProtection && isSkinHue(hsl.h, hsl.s, hsl.l)) {
      pixelStrength *= SKIN_DAMPEN_FACTOR;
    }

    const targetH = circularHueMean(
      [zoneColors.shadow.h, zoneColors.mid.h, zoneColors.highlight.h],
      [weights.shadow, weights.mid, weights.highlight],
    );
    const targetS = zoneColors.shadow.s * weights.shadow
      + zoneColors.mid.s * weights.mid
      + zoneColors.highlight.s * weights.highlight;

    const tinted = hslToRgb(targetH, targetS, hsl.l);

    output[i] = r + (tinted.r - r) * pixelStrength;
    output[i + 1] = g + (tinted.g - g) * pixelStrength;
    output[i + 2] = b + (tinted.b - b) * pixelStrength;
    output[i + 3] = a;
  }

  return new ImageData(output, width, height);
}

export function paintPreview(canvas, imageData) {
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  canvas.getContext('2d').putImageData(imageData, 0, 0);
}

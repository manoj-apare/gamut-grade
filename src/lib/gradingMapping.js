import { clamp, circularMean, normalizeHue } from './colorMath.js';
import {
  CHROMA_MULTIPLIERS,
  BLENDING_MULTIPLIER,
  BLENDING_RANGE,
  GRADING_BRIGHTNESS_NUDGE,
} from './constants.js';
import { computeHarmonyMatches, matchColorToIdealHue } from './harmony.js';

/**
 * @typedef {Object} ColorGradingBand
 * @property {string} band - Band name (Highlights, Midtone, Shadows)
 * @property {number} hue - Hue (0 to 359)
 * @property {number} chroma - Chroma (0 to 100)
 * @property {number} brightness - Brightness (-100 to 100)
 * @property {number} blending - Blending (0 to 100)
 * @property {number} balance - Balance (-100 to 100)
 */

/**
 * §6 Step 1: Bucket colors by lightness into Shadows, Midtone, Highlights.
 * For exactly 3 colors: darkest → Shadows, middle → Midtone, lightest → Highlights.
 * For 4–5 colors: split into terciles by rank and average within each.
 * @param {PickedColor[]} colors - Array of picked colors
 * @returns {Object} { shadows: [...], midtone: [...], highlights: [...] }
 */
export function bucketByLightness(colors) {
  // Sort by lightness
  const sorted = [...colors].sort((a, b) => a.hsl.l - b.hsl.l);

  if (sorted.length === 3) {
    return {
      shadows: [sorted[0]],
      midtone: [sorted[1]],
      highlights: [sorted[2]],
    };
  }

  // For 4-5 colors, split into terciles
  const bucketsPerThird = Math.ceil(sorted.length / 3);
  const shadows = sorted.slice(0, bucketsPerThird);
  const midtone = sorted.slice(bucketsPerThird, bucketsPerThird * 2);
  const highlights = sorted.slice(bucketsPerThird * 2);

  return { shadows, midtone, highlights };
}

/**
 * Average HSL values within a bucket of colors (using circular mean for hue).
 * @param {PickedColor[]} bucket - Array of colors in the same tonal bucket
 * @returns {Object} { hsl, saturation_count } - averaged HSL and count of input colors
 */
function averageBucket(bucket) {
  if (bucket.length === 0) {
    return { hsl: { h: 0, s: 0, l: 50 }, colorCount: 0 };
  }

  const hues = bucket.map((c) => c.hsl.h);
  const saturations = bucket.map((c) => c.hsl.s);
  const lightnesses = bucket.map((c) => c.hsl.l);

  const avgH = circularMean(hues, saturations); // Weight hue by saturation
  const avgS = Math.round(
    saturations.reduce((a, b) => a + b, 0) / bucket.length
  );
  const avgL = Math.round(
    lightnesses.reduce((a, b) => a + b, 0) / bucket.length
  );

  return {
    hsl: { h: avgH, s: avgS, l: avgL },
    colorCount: bucket.length,
  };
}

/**
 * Compute blending value based on average saturation of the bucket.
 * blending = clamp(round(avgSaturation * BLENDING_MULTIPLIER), BLENDING_RANGE[0], BLENDING_RANGE[1])
 * @param {number} avgSaturation - Average saturation (0-100)
 * @returns {number} Blending value (0-100)
 */
function computeBlending(avgSaturation) {
  const blending = Math.round(avgSaturation * BLENDING_MULTIPLIER);
  return clamp(blending, BLENDING_RANGE[0], BLENDING_RANGE[1]);
}

/**
 * Compute chroma for a grading band based on scheme and bucket role.
 * Uses same logic as Color Blender but scaled to 0-100 range.
 * @param {number} avgSaturation - Average saturation of bucket (0-100)
 * @param {string} scheme - Harmony scheme
 * @param {string} bandRole - 'shadows', 'midtone', 'highlights' (for scheme-specific logic)
 * @returns {number} Chroma value (0-100)
 */
function computeGradingChroma(avgSaturation, scheme, bandRole) {
  const multiplier = CHROMA_MULTIPLIERS[scheme];
  let chroma = avgSaturation * multiplier;

  // For Triadic, emphasize midtone, de-emphasize shadows & highlights
  if (scheme === 'triadic') {
    if (bandRole === 'midtone') {
      chroma *= 1.1;
    } else {
      chroma *= 0.8;
    }
  }

  return clamp(Math.round(chroma), 0, 100);
}

/**
 * Compute brightness adjustment for a grading band.
 * Conservative nudge; default 0 unless source lightness is far from band's expected range.
 * @param {number} avgLightness - Average lightness of bucket (0-100)
 * @param {string} bandRole - 'shadows', 'midtone', 'highlights'
 * @returns {number} Brightness value (-100 to 100)
 */
function computeGradingBrightness(avgLightness, bandRole) {
  // Expected ranges for each band
  const expectedRanges = {
    shadows: { min: 0, max: 35 },
    midtone: { min: 40, max: 60 },
    highlights: { min: 65, max: 100 },
  };

  const { min, max } = expectedRanges[bandRole];
  const midpoint = (min + max) / 2;

  // If color is far from expected range, nudge it back
  if (avgLightness < min - 10) {
    return GRADING_BRIGHTNESS_NUDGE;
  }
  if (avgLightness > max + 10) {
    return -GRADING_BRIGHTNESS_NUDGE;
  }

  // Otherwise, conservative nudge or zero
  if (avgLightness < midpoint - 5) {
    return Math.round(GRADING_BRIGHTNESS_NUDGE / 2);
  }
  if (avgLightness > midpoint + 5) {
    return Math.round(-GRADING_BRIGHTNESS_NUDGE / 2);
  }

  return 0;
}

/**
 * §6: Generate Color Grading output for Shadows, Midtone, Highlights.
 * Applies harmony-target hue shift from the scheme.
 * @param {PickedColor[]} colors - Array of picked colors
 * @param {string} scheme - Harmony scheme ('triadic', 'complementary', 'analogous')
 * @returns {ColorGradingBand[]} Array of 3 band objects (Shadows, Midtone, Highlights)
 */
export function generateColorGrading(colors, scheme) {
  // Step 1: Bucket by lightness
  const buckets = bucketByLightness(colors);

  // Get harmony data to compute hue shifts
  const harmonyData = computeHarmonyMatches(colors, scheme);
  const idealHues = harmonyData.idealHues;

  const bandNames = ['shadows', 'midtone', 'highlights'];
  const bandLabels = ['Shadows', 'Midtone', 'Highlights'];
  const result = [];

  for (let i = 0; i < bandNames.length; i++) {
    const bandName = bandNames[i];
    const bandLabel = bandLabels[i];
    const bucket = buckets[bandName];

    // Step 2: Average the bucket and compute hue shift
    const avg = averageBucket(bucket);
    const { hsl: avgHsl, colorCount } = avg;

    // Find best matching ideal hue for this band's average color
    const match = matchColorToIdealHue(avgHsl.h, idealHues);
    const { deltaHue } = match;

    // Compute absolute target hue (not a delta)
    const targetHue = normalizeHue(avgHsl.h + deltaHue);

    // Step 3: Compute remaining fields
    const chroma = computeGradingChroma(avgHsl.s, scheme, bandName);
    const brightness = computeGradingBrightness(avgHsl.l, bandName);
    const blending = computeBlending(avgHsl.s);
    const balance = 0; // Default centered; no specific skew logic needed

    result.push({
      band: bandLabel,
      hue: Math.round(targetHue),
      chroma,
      brightness: Math.round(brightness),
      blending,
      balance,
    });
  }

  return result;
}

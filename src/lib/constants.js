/**
 * constants.ts - All tunable heuristic magic numbers in one place
 * Makes it easy to recalibrate against real NX Studio output later.
 */

/**
 * Nikon Color Blender channel hue centers (in degrees, 0-359).
 * These are approximate centers based on standard 8-way HSL color wheels.
 * Treat as tunable heuristics, not ground truth.
 */
export const CHANNEL_CENTERS = {
  Red: 0,
  Orange: 30,
  Yellow: 60,
  Green: 120,
  Cyan: 180,
  Blue: 240,
  Purple: 275,
  Magenta: 320,
};

/**
 * Channel order for consistent output (Color Blender always emits in this order).
 */
export const CHANNEL_ORDER = [
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Cyan',
  'Blue',
  'Purple',
  'Magenta',
];

/**
 * Per-scheme multipliers for chroma scaling.
 * Triadic: one dominant (high) + two supporting (lower)
 * Complementary: higher contrast, boost saturation on both hues
 * Analogous: cohesion, keep moderate saturation
 */
export const CHROMA_MULTIPLIERS = {
  triadic: 1.0,
  complementary: 1.2,
  analogous: 0.9,
};

/**
 * Per-scheme brightness nudge ranges (in -100 to 100 range).
 * Applied as small deltas to push each color toward the scheme's target balance.
 */
export const BRIGHTNESS_NUDGE_RANGE = {
  triadic: [-15, 15],
  complementary: [-15, 15],
  analogous: [-10, 10],
};

/**
 * Blending multiplier for Color Grading.
 * blending = clamp(round(saturation * BLENDING_MULTIPLIER), 20, 80)
 * Higher saturation in source → stronger presence in grading band.
 */
export const BLENDING_MULTIPLIER = 0.6;

/**
 * Minimum and maximum blending values (after scaling from saturation).
 */
export const BLENDING_RANGE = [20, 80];

/**
 * Default brightness nudge for Color Grading bands (conservative).
 */
export const GRADING_BRIGHTNESS_NUDGE = 10;

/**
 * Saturation threshold to consider a color "highly saturated" (for dominant channel weighting).
 */
export const HIGH_SATURATION_THRESHOLD = 60;

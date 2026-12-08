/**
 * constants.ts — single source of truth for every tunable number.
 *
 * No heuristic constant should appear inline anywhere else in the codebase.
 * See docs/calibration.md for the Phase 0 measurement procedure.
 */

// ---------------------------------------------------------------------------
// Tonal analysis — percentile thresholds
// ---------------------------------------------------------------------------

/** Luminance percentile below which pixels are classified as shadows. */
export const SHADOW_PERCENTILE = 0.33;

/** Luminance percentile above which pixels are classified as highlights. */
export const HIGHLIGHT_PERCENTILE = 0.66;

// ---------------------------------------------------------------------------
// Image analysis
// ---------------------------------------------------------------------------

/** Long edge (px) of the downscaled analysis copy. */
export const ANALYSIS_MAX_PX = 200;

/** Seed for k-means clustering — ensures deterministic results. */
export const KMEANS_SEED = 42;

// ---------------------------------------------------------------------------
// Harmony templates
//
// Offsets relative to the anchor hue A (mod 360).
// HarmonyScheme is re-declared here as a local const-enum alias to avoid
// importing from types.ts before that file exists.
// ---------------------------------------------------------------------------

export type HarmonyScheme =
  | "monochromatic"
  | "analogous"
  | "complementary"
  | "splitComplementary"
  | "triad";

export const HARMONY_TEMPLATES: Record<HarmonyScheme, number[]> = {
  monochromatic:      [0],
  analogous:          [-30, 0, 30],
  complementary:      [0, 180],
  splitComplementary: [0, 150, 210],
  triad:              [0, 120, 240],
};

/**
 * Snap factor applied when moving a zone hue toward the nearest ideal hue.
 * 1.0 = snap fully; 0.5 = move halfway.
 */
export const HARMONY_SNAP = 1.0;

/**
 * Minimum HSL saturation (0–100) for a color to be eligible as the harmony
 * anchor. Greys below this threshold are excluded unless every color is grey.
 */
export const ANCHOR_MIN_SATURATION = 10;

/**
 * If the best-match harmony error (mean circular distance, degrees) exceeds
 * this threshold, show "no strong match" instead of pre-selecting a scheme.
 */
export const NO_MATCH_THRESHOLD_DEG = 25;

// ---------------------------------------------------------------------------
// Skin-tone caution (guide §8.4)
// ---------------------------------------------------------------------------

/** HSL hue range considered skin-tone (degrees). */
export const SKIN_HUE_MIN = 10;
export const SKIN_HUE_MAX = 40;

/**
 * Minimum darktable chroma value at which a skin-band hue triggers the
 * caution notice in the guide.
 */
export const SKIN_CHROMA_MODERATE = 15;

// ---------------------------------------------------------------------------
// Per-hue refinement advice (guide §8.5)
// ---------------------------------------------------------------------------

/**
 * Minimum |delta| (degrees) between a zone hue and its ideal harmony hue
 * before a `color zones` refinement sentence is emitted.
 */
export const REFINE_MIN_DELTA_DEG = 15;

/** Maximum number of `color zones` refinement sentences in the guide. */
export const REFINE_MAX_ITEMS = 3;

// ---------------------------------------------------------------------------
// Guide UI timing
// ---------------------------------------------------------------------------

/** How long the Copy button shows successful-copy feedback. */
export const COPY_FEEDBACK_MS = 2000;

// ---------------------------------------------------------------------------
// Tonal correction luminance nudges (guide §7.1)
// ---------------------------------------------------------------------------

/** Luminance nudge range (%) applied when Tonal correction is enabled. */
export const LUMINANCE_NUDGE_MIN = -20;
export const LUMINANCE_NUDGE_MAX = 20;

// ---------------------------------------------------------------------------
// Mask fall-off (Softness slider → darktable masks tab)
// ---------------------------------------------------------------------------

export const FALLOFF_MIN = 0;
export const FALLOFF_MAX = 50;

// ---------------------------------------------------------------------------
// darktable slider ranges (verified against darktable 5.6 UI)
// See docs/calibration.md for measurement notes.
// ---------------------------------------------------------------------------

export const DT_RANGES = {
  /** Hue wheel on the 4 ways tab (degrees). Not identical to HSL hue. */
  hue:               { min: -180, max: 180 },
  /** Chroma limits differ for each 4 ways control. */
  chroma: {
    shadows:    { min: 0, max: 50 },  // shadows lift
    mids:       { min: 0, max: 10 },  // power
    highlights: { min: 0, max: 20 },  // highlights gain
  },
  /** Luminance on the 4 ways tab (%). */
  luminance:         { min: -50,  max: 50  },
  /** Grey fulcrum on the masks tab (%). darktable default: 18.45 %. */
  greyFulcrum:       { min: 0,    max: 100 },
  /** Shadows fall-off on the masks tab (%). */
  shadowsFalloff:    { min: 0,    max: 50  },
  /** Highlights fall-off on the masks tab (%). */
  highlightsFalloff: { min: 0,    max: 50  },
  /** Module opacity (%). Maps to the app's Strength slider. */
  opacity:           { min: 0,    max: 100 },
} as const;

// ---------------------------------------------------------------------------
// Hue and chroma calibration LUTs
//
// TODO(calibration): These are identity/linear placeholders.
// Replace with measured [input, output] pairs after the Phase 0 calibration
// spike described in docs/calibration.md.
// While these remain placeholders the guide must display an "uncalibrated"
// notice (AGENTS.md §8.3).
// ---------------------------------------------------------------------------

/**
 * Lookup table mapping HSL hue (°) → darktable 4-ways hue (°).
 * Format: Array of [hsl_hue, dt_hue] control points, sorted by hsl_hue.
 * Interpolated linearly; wraps at 0/360.
 *
 * TODO(calibration): identity — replace after hands-on darktable measurement.
 */
export const DT_HUE_LUT: Array<[number, number]> = [
  [0, 0],
  [360, 360],
];

/**
 * Curve mapping HSL saturation (0–100) → darktable chroma (0–DT_CHROMA_MAX).
 * Format: Array of [hsl_saturation, dt_chroma] control points, sorted by
 * hsl_saturation. Interpolated linearly.
 *
 * TODO(calibration): linear — replace after hands-on darktable measurement.
 */
export const DT_CHROMA_CURVE: Array<[number, number]> = [
  [0, 0],
  [100, 25],
];

/**
 * Maximum chroma emitted by the conservative, uncalibrated shared curve.
 * Actual darktable slider limits are zone-specific in DT_RANGES.chroma.
 */
export const DT_CHROMA_MAX = 25;

/**
 * types.ts — shared TypeScript types for Gamut Grade.
 *
 * Keep color data as RGB / HSL throughout the app.
 * Convert to darktable units only at the darktableMap boundary.
 */

export type RGB = { r: number; g: number; b: number };   // channel values 0–255
export type HSL = { h: number; s: number; l: number };   // h: 0–359, s/l: 0–100

export type ColorSource = 'histogram' | 'kmeans' | 'manual';

export type PickedColor = {
  id: string;
  source: ColorSource;
  rgb: RGB;
  hex: string;   // '#rrggbb' lowercase
  hsl: HSL;
};

export type HarmonyScheme =
  | 'monochromatic'
  | 'analogous'
  | 'complementary'
  | 'splitComplementary'
  | 'triad';

export type Zone = 'shadows' | 'mids' | 'highlights';

/** Zone color in HSL space — kept internal until darktable export boundary. */
export type ZoneColor = { h: number; s: number; l: number };

/** Values emitted for a single zone in darktable's color space. */
export type DtZoneValues = {
  hue: number;        // degrees on the module's hue wheel (not HSL hue)
  chroma: number;     // % on the module's chroma scale
  luminance: number;  // % on the module's luminance scale
};

export type DtGrade = {
  zones: Record<Zone, DtZoneValues>;
  greyFulcrumPct: number;
  shadowsFalloff: number;
  highlightsFalloff: number;
  opacityPct: number;
};

export type AnalysisResult = {
  colors: PickedColor[];  // exactly 3: shadow, mid, highlight
  shadowT: number;        // 33rd-percentile luminance, 0–255
  highlightT: number;     // 66th-percentile luminance, 0–255
};

export type AppState = {
  colors: PickedColor[];
  colorMethod: 'histogram' | 'kmeans';
  scheme: HarmonyScheme | null;
  strength: number;        // 0–100
  softness: number;        // 0–100
  tonalCorrection: boolean;
  analysis: AnalysisResult | null;
};

import { colord, extend } from 'colord';
import namesPlugin from 'colord/plugins/names';

extend([namesPlugin]);

/**
 * @typedef {Object} RGB
 * @property {number} r - Red channel (0-255)
 * @property {number} g - Green channel (0-255)
 * @property {number} b - Blue channel (0-255)
 */

/**
 * @typedef {Object} HSL
 * @property {number} h - Hue (0-359)
 * @property {number} s - Saturation (0-100)
 * @property {number} l - Lightness (0-100)
 */

/**
 * Convert RGB to HSL using colord.
 * @param {RGB} rgb - RGB color object
 * @returns {HSL} HSL color object
 */
export function rgbToHsl(rgb) {
  const c = colord(rgb);
  const hsl = c.toHsl();
  return {
    h: Math.round(hsl.h),
    s: Math.round(hsl.s),
    l: Math.round(hsl.l),
  };
}

/**
 * Convert HSL to RGB using colord.
 * @param {HSL} hsl - HSL color object
 * @returns {RGB} RGB color object
 */
export function hslToRgb(hsl) {
  const c = colord({ h: hsl.h, s: hsl.s, l: hsl.l, a: 1 });
  const rgb = c.toRgb();
  return {
    r: Math.round(rgb.r),
    g: Math.round(rgb.g),
    b: Math.round(rgb.b),
  };
}

/**
 * Convert RGB to hex string (lowercase, without #).
 * @param {RGB} rgb - RGB color object
 * @returns {string} Hex string (e.g., "ff5733")
 */
export function rgbToHex(rgb) {
  const c = colord(rgb);
  return c.toHex().slice(1).toLowerCase();
}

/**
 * Convert hex string to RGB.
 * @param {string} hex - Hex string (with or without #)
 * @returns {RGB} RGB color object
 */
export function hexToRgb(hex) {
  const c = colord(hex);
  const rgb = c.toRgb();
  return {
    r: Math.round(rgb.r),
    g: Math.round(rgb.g),
    b: Math.round(rgb.b),
  };
}

/**
 * Compute shortest angular distance between two hues (in degrees).
 * Returns a signed angle in the range [-180, 180].
 * E.g., shortest_angle(10, 350) = -20 (350 is 20° clockwise from 10).
 * @param {number} targetHue - Target hue in degrees (0-359)
 * @param {number} sourceHue - Source hue in degrees (0-359)
 * @returns {number} Shortest angle in range [-180, 180]
 */
export function shortestAngle(targetHue, sourceHue) {
  let delta = targetHue - sourceHue;
  // Normalize to [-180, 180]
  if (delta > 180) {
    delta -= 360;
  } else if (delta < -180) {
    delta += 360;
  }
  return delta;
}

/**
 * Normalize hue to 0-359 range (handles wraparound).
 * @param {number} hue - Hue value (can be negative or > 359)
 * @returns {number} Hue in range [0, 359]
 */
export function normalizeHue(hue) {
  let normalized = hue % 360;
  if (normalized < 0) {
    normalized += 360;
  }
  return Math.round(normalized);
}

/**
 * Circular mean of multiple hues (weighted by optional saturations).
 * Uses sin/cos to handle wraparound correctly.
 * @param {number[]} hues - Array of hue values (0-359)
 * @param {number[]} [weights] - Optional weights (e.g., saturations); defaults to equal weight
 * @returns {number} Mean hue in range [0, 359]
 */
export function circularMean(hues, weights = null) {
  if (hues.length === 0) return 0;

  const w = weights || Array(hues.length).fill(1);

  let sumSin = 0;
  let sumCos = 0;

  for (let i = 0; i < hues.length; i++) {
    const rad = (hues[i] * Math.PI) / 180;
    sumSin += Math.sin(rad) * w[i];
    sumCos += Math.cos(rad) * w[i];
  }

  const meanRad = Math.atan2(sumSin, sumCos);
  let meanDeg = (meanRad * 180) / Math.PI;

  return normalizeHue(meanDeg);
}

/**
 * Clamp a value to a range [min, max].
 * @param {number} value - Value to clamp
 * @param {number} min - Minimum (inclusive)
 * @param {number} max - Maximum (inclusive)
 * @returns {number} Clamped value
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Sample pixel color from a canvas at (x, y), averaging a 5×5 neighborhood
 * to reduce JPEG compression artifacts.
 * @param {CanvasRenderingContext2D} ctx - Canvas 2D context
 * @param {number} x - X coordinate
 * @param {number} y - Y coordinate
 * @param {number} [neighborhood=5] - Size of neighborhood (odd number, default 5)
 * @returns {RGB} Average RGB color from neighborhood
 */
export function samplePixelFromCanvas(ctx, x, y, neighborhood = 5) {
  const half = Math.floor(neighborhood / 2);
  const imageData = ctx.getImageData(x - half, y - half, neighborhood, neighborhood);
  const data = imageData.data;

  let r = 0,
    g = 0,
    b = 0,
    count = 0;

  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    // Skip alpha (data[i + 3])
    count++;
  }

  return {
    r: Math.round(r / count),
    g: Math.round(g / count),
    b: Math.round(b / count),
  };
}

/**
 * Get approximate color name based on hue and saturation.
 * Simple hue-based bucketing (not exhaustive, but good enough for UI feedback).
 * @param {HSL} hsl - HSL color object
 * @returns {string} Approximate color name (e.g., "Warm Orange")
 */
export function getColorName(hsl) {
  const { h, s, l } = hsl;

  // If very desaturated, call it gray/white/black
  if (s < 15) {
    if (l < 30) return 'Black';
    if (l > 80) return 'White';
    return 'Gray';
  }

  // Hue-based bucketing (0°=Red, 30°=Orange, 60°=Yellow, 120°=Green, etc.)
  if (h < 15 || h >= 345) return 'Red';
  if (h < 45) return 'Orange';
  if (h < 75) return 'Yellow';
  if (h < 105) return 'Yellow-Green';
  if (h < 150) return 'Green';
  if (h < 180) return 'Cyan-Green';
  if (h < 210) return 'Cyan';
  if (h < 240) return 'Blue';
  if (h < 270) return 'Blue-Purple';
  if (h < 300) return 'Purple';
  if (h < 330) return 'Magenta';
  return 'Red-Magenta';
}

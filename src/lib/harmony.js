import { shortestAngle, normalizeHue } from './colorMath.js';

/**
 * @typedef {Object} PickedColor
 * @property {string} id - Unique identifier
 * @property {Object} rgb - RGB color {r, g, b}
 * @property {string} hex - Hex string (without #)
 * @property {Object} hsl - HSL color {h, s, l}
 */

/**
 * §5 Step 1: Select anchor color (highest saturation).
 * If tie, use first picked color.
 * @param {PickedColor[]} colors - Array of picked colors
 * @returns {PickedColor} The anchor color
 */
export function selectAnchor(colors) {
  if (colors.length === 0) throw new Error('No colors provided');

  return colors.reduce((anchor, color) => {
    return color.hsl.s > anchor.hsl.s ? color : anchor;
  });
}

/**
 * §5 Step 2: Compute ideal target hues for the given harmony scheme.
 * All angles normalized to 0-359 range.
 * @param {number} anchorHue - Anchor color's hue (0-359)
 * @param {string} scheme - Harmony scheme ('triadic', 'complementary', 'analogous')
 * @returns {number[]} Array of ideal hues for the scheme
 */
export function getIdealHues(anchorHue, scheme) {
  const A = anchorHue;

  switch (scheme) {
    case 'triadic':
      // A, A + 120, A + 240
      return [A, normalizeHue(A + 120), normalizeHue(A + 240)];

    case 'complementary':
      // A, A + 180
      return [A, normalizeHue(A + 180)];

    case 'analogous':
      // A - 30, A, A + 30
      return [normalizeHue(A - 30), A, normalizeHue(A + 30)];

    default:
      throw new Error(`Unknown harmony scheme: ${scheme}`);
  }
}

/**
 * Find the closest ideal hue to a given picked hue (minimum angular distance).
 * @param {number} pickedHue - The picked color's hue (0-359)
 * @param {number[]} idealHues - Array of ideal hues from the scheme
 * @returns {Object} { idealHue, deltaHue }
 *   - idealHue: the closest ideal hue from the scheme
 *   - deltaHue: shortest angular distance from picked to ideal (range [-180, 180])
 */
export function matchColorToIdealHue(pickedHue, idealHues) {
  let bestIdeal = idealHues[0];
  let bestDelta = shortestAngle(bestIdeal, pickedHue);
  let minDistance = Math.abs(bestDelta);

  for (let i = 1; i < idealHues.length; i++) {
    const delta = shortestAngle(idealHues[i], pickedHue);
    const distance = Math.abs(delta);
    if (distance < minDistance) {
      minDistance = distance;
      bestIdeal = idealHues[i];
      bestDelta = delta;
    }
  }

  return {
    idealHue: bestIdeal,
    deltaHue: bestDelta,
  };
}

/**
 * Compute harmony matches for all picked colors relative to the anchor.
 * (§5 Steps 1–3: anchor + ideal hues + per-color matching)
 * @param {PickedColor[]} colors - Array of picked colors
 * @param {string} scheme - Harmony scheme ('triadic', 'complementary', 'analogous')
 * @returns {Object} Harmony data
 *   - anchor: the anchor color object
 *   - matches: array of { color, idealHue, deltaHue }
 */
export function computeHarmonyMatches(colors, scheme) {
  const anchor = selectAnchor(colors);
  const idealHues = getIdealHues(anchor.hsl.h, scheme);

  const matches = colors.map((color) => {
    const match = matchColorToIdealHue(color.hsl.h, idealHues);
    return {
      color,
      idealHue: match.idealHue,
      deltaHue: match.deltaHue,
    };
  });

  return {
    anchor,
    idealHues,
    matches,
  };
}

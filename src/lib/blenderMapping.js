import { clamp, shortestAngle } from './colorMath.js';
import {
  CHANNEL_CENTERS,
  CHANNEL_ORDER,
  CHROMA_MULTIPLIERS,
  BRIGHTNESS_NUDGE_RANGE,
} from './constants.js';
import { computeHarmonyMatches } from './harmony.js';

/**
 * @typedef {Object} ColorBlenderChannel
 * @property {string} channel - Channel name (Red, Orange, etc.)
 * @property {number} hue - Hue slider (-100 to 100)
 * @property {number} chroma - Chroma slider (-100 to 100)
 * @property {number} brightness - Brightness slider (-100 to 100)
 */

/**
 * Find the nearest Color Blender channel center to a given hue.
 * Uses circular distance (shortest angle).
 * @param {number} hue - Hue value (0-359)
 * @returns {string} Channel name (Red, Orange, Yellow, Green, Cyan, Blue, Purple, Magenta)
 */
export function findNearestChannel(hue) {
  let bestChannel = 'Red';
  let minDistance = Math.abs(shortestAngle(CHANNEL_CENTERS['Red'], hue));

  for (const channelName of CHANNEL_ORDER) {
    const center = CHANNEL_CENTERS[channelName];
    const distance = Math.abs(shortestAngle(center, hue));
    if (distance < minDistance) {
      minDistance = distance;
      bestChannel = channelName;
    }
  }

  return bestChannel;
}

/**
 * Convert angular delta (in degrees) to slider value (-100 to 100).
 * Scales the delta by dividing by 180° (full hue sweep) and clamping to [-100, 100].
 * @param {number} deltaHue - Angular difference in degrees (typically -180 to 180)
 * @returns {number} Slider value in range [-100, 100]
 */
function deltaHueToSlider(deltaHue) {
  return clamp((deltaHue / 180) * 100, -100, 100);
}

/**
 * Compute chroma slider based on source saturation and harmony scheme.
 * Returns a delta from source saturation as [-100, 100].
 * @param {number} sourceSaturation - Source color saturation (0-100)
 * @param {string} scheme - Harmony scheme ('triadic', 'complementary', 'analogous')
 * @returns {number} Chroma slider value (-100 to 100)
 */
function computeChromaSlider(sourceSaturation, scheme) {
  const multiplier = CHROMA_MULTIPLIERS[scheme];
  // Scale saturation to the multiplier range; if scheme favors higher chroma,
  // nudge saturation upward; if lower, nudge downward.
  const targetSaturation = sourceSaturation * multiplier;
  const delta = targetSaturation - sourceSaturation;
  return clamp(delta, -100, 100);
}

/**
 * Compute brightness slider (conservative nudge toward scheme target).
 * @param {number} sourceLightness - Source lightness (0-100)
 * @param {string} scheme - Harmony scheme
 * @returns {number} Brightness slider value (-100 to 100)
 */
function computeBrightnessSlider(sourceLightness, scheme) {
  // If source is already close to midtone (45-55), don't nudge.
  if (sourceLightness >= 45 && sourceLightness <= 55) {
    return 0;
  }

  const [min, max] = BRIGHTNESS_NUDGE_RANGE[scheme];
  // For dark colors (< 45), nudge slightly upward; for light (> 55), downward.
  const nudge = sourceLightness < 50 ? Math.abs(min) : Math.abs(max);
  return sourceLightness < 50 ? nudge : -nudge;
}

/**
 * §5 Steps 4–5: Generate Color Blender output for all 8 channels.
 * Unmapped channels emit all-zero values.
 * @param {PickedColor[]} colors - Array of picked colors
 * @param {string} scheme - Harmony scheme ('triadic', 'complementary', 'analogous')
 * @returns {ColorBlenderChannel[]} Array of 8 channel objects (all fields clamped to range)
 */
export function generateColorBlender(colors, scheme) {
  const harmonyData = computeHarmonyMatches(colors, scheme);

  // Initialize all channels with zero values
  const channelMap = {};
  for (const channelName of CHANNEL_ORDER) {
    channelMap[channelName] = {
      channel: channelName,
      hue: 0,
      chroma: 0,
      brightness: 0,
    };
  }

  // Process each matched color and assign to its nearest channel
  for (const match of harmonyData.matches) {
    const { color, deltaHue } = match;
    const channelName = findNearestChannel(color.hsl.h);

    const hueSlider = deltaHueToSlider(deltaHue);
    const chromaSlider = computeChromaSlider(color.hsl.s, scheme);
    const brightnessSlider = computeBrightnessSlider(color.hsl.l, scheme);

    // Update the channel (overwrite if color is closer to this channel)
    channelMap[channelName] = {
      channel: channelName,
      hue: Math.round(hueSlider),
      chroma: Math.round(chromaSlider),
      brightness: Math.round(brightnessSlider),
    };
  }

  // Return as ordered array
  return CHANNEL_ORDER.map((channelName) => channelMap[channelName]);
}

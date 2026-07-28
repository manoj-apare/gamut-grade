import { clamp } from './colorMath.js';

/**
 * Validate and clamp a Color Blender channel object to ensure all values are in range.
 * @param {Object} channel - Channel object with hue, chroma, brightness
 * @returns {Object} Clamped channel
 */
export function validateColorBlenderChannel(channel) {
  return {
    channel: channel.channel,
    hue: Math.round(clamp(channel.hue, -100, 100)),
    chroma: Math.round(clamp(channel.chroma, -100, 100)),
    brightness: Math.round(clamp(channel.brightness, -100, 100)),
  };
}

/**
 * Validate and clamp a Color Grading band object to ensure all values are in range.
 * @param {Object} band - Band object with hue, chroma, brightness, blending, balance
 * @returns {Object} Clamped band
 */
export function validateColorGradingBand(band) {
  return {
    band: band.band,
    hue: Math.round(clamp(band.hue, 0, 359)),
    chroma: Math.round(clamp(band.chroma, 0, 100)),
    brightness: Math.round(clamp(band.brightness, -100, 100)),
    blending: Math.round(clamp(band.blending, 0, 100)),
    balance: Math.round(clamp(band.balance, -100, 100)),
  };
}

/**
 * Validate the Color Blender output (8 channels).
 * @param {Object[]} channels - Array of 8 channel objects
 * @returns {Object[]} Array of validated/clamped channels
 * @throws {Error} If channels is not an array of length 8
 */
export function validateColorBlender(channels) {
  if (!Array.isArray(channels) || channels.length !== 8) {
    throw new Error('Color Blender must have exactly 8 channels');
  }

  const expectedChannels = [
    'Red',
    'Orange',
    'Yellow',
    'Green',
    'Cyan',
    'Blue',
    'Purple',
    'Magenta',
  ];

  return channels.map((channel, idx) => {
    if (channel.channel !== expectedChannels[idx]) {
      throw new Error(
        `Channel ${idx} expected to be '${expectedChannels[idx]}' but got '${channel.channel}'`
      );
    }
    return validateColorBlenderChannel(channel);
  });
}

/**
 * Validate the Color Grading output (3 bands).
 * @param {Object[]} bands - Array of 3 band objects (Shadows, Midtone, Highlights)
 * @returns {Object[]} Array of validated/clamped bands
 * @throws {Error} If bands is not an array of length 3 or names don't match
 */
export function validateColorGrading(bands) {
  if (!Array.isArray(bands) || bands.length !== 3) {
    throw new Error('Color Grading must have exactly 3 bands');
  }

  const expectedBands = ['Shadows', 'Midtone', 'Highlights'];

  return bands.map((band, idx) => {
    if (band.band !== expectedBands[idx]) {
      throw new Error(
        `Band ${idx} expected to be '${expectedBands[idx]}' but got '${band.band}'`
      );
    }
    return validateColorGradingBand(band);
  });
}

/**
 * Format the complete output object (schema as defined in AGENTS.md §7).
 * Returns an object with colorBlender and colorGrading arrays, all values clamped.
 * @param {Object[]} blenderChannels - Color Blender channels
 * @param {Object[]} gradingBands - Color Grading bands
 * @returns {Object} Formatted output { colorBlender: [...], colorGrading: [...] }
 */
export function formatOutput(blenderChannels, gradingBands) {
  const validatedBlender = validateColorBlender(blenderChannels);
  const validatedGrading = validateColorGrading(gradingBands);

  return {
    colorBlender: validatedBlender,
    colorGrading: validatedGrading,
  };
}

/**
 * Generate a human-readable text representation of the output (for copy-to-clipboard).
 * Format: tab-separated values that can be pasted into a spreadsheet or text editor.
 * @param {Object} output - Formatted output object from formatOutput()
 * @returns {string} Human-readable text representation
 */
export function outputToText(output) {
  const lines = [];

  lines.push('=== COLOR BLENDER ===');
  lines.push(
    'Channel\tHue\tChroma\tBrightness'
  );

  for (const channel of output.colorBlender) {
    lines.push(
      `${channel.channel}\t${channel.hue}\t${channel.chroma}\t${channel.brightness}`
    );
  }

  lines.push('');
  lines.push('=== COLOR GRADING ===');
  lines.push('Band\tHue\tChroma\tBrightness\tBlending\tBalance');

  for (const band of output.colorGrading) {
    lines.push(
      `${band.band}\t${band.hue}\t${band.chroma}\t${band.brightness}\t${band.blending}\t${band.balance}`
    );
  }

  return lines.join('\n');
}

/**
 * Generate JSON representation of the output (for copying to clipboard or APIs).
 * @param {Object} output - Formatted output object from formatOutput()
 * @returns {string} JSON string representation
 */
export function outputToJson(output) {
  return JSON.stringify(output, null, 2);
}

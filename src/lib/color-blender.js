import { circularHueDistance, circularHueMean } from './color-convert.js';

export const COLOR_BLENDER_CHANNELS = [
  { key: 'red', label: 'Red', hue: 0 },
  { key: 'orange', label: 'Orange', hue: 30 },
  { key: 'yellow', label: 'Yellow', hue: 60 },
  { key: 'green', label: 'Green', hue: 120 },
  { key: 'cyan', label: 'Cyan', hue: 180 },
  { key: 'blue', label: 'Blue', hue: 240 },
  { key: 'purple', label: 'Purple', hue: 270 },
  { key: 'magenta', label: 'Magenta', hue: 300 },
];

// Beyond this circular hue distance from a channel, that channel is
// considered untouched by the grading applied to the nearest zone.
const HUE_WINDOW_DEGREES = 60;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Hue-proximity formula: for each of the 8 fixed channel hues, find the
// nearest (post-preset) zone color, weight by how close that zone's hue is
// to the channel (falling off to zero past HUE_WINDOW_DEGREES) and by
// Blending, then nudge the channel's hue/chroma/brightness toward that
// zone's values by that weight. Pure function, no pixel data involved.
export function computeColorBlender(zoneColors, blending) {
  const zones = ['shadow', 'mid', 'highlight'];
  const result = {};

  for (const channel of COLOR_BLENDER_CHANNELS) {
    let nearestZone = null;
    let nearestDistance = Infinity;
    for (const zoneKey of zones) {
      const d = circularHueDistance(channel.hue, zoneColors[zoneKey].h);
      if (d < nearestDistance) {
        nearestDistance = d;
        nearestZone = zoneColors[zoneKey];
      }
    }

    const proximity = Math.max(0, 1 - nearestDistance / HUE_WINDOW_DEGREES);
    const weight = proximity * (blending / 100);

    const hue = circularHueMean([channel.hue, nearestZone.h], [1 - weight, weight]);
    const chroma = nearestZone.s * weight;
    const brightness = (nearestZone.brightness ?? 0) * weight;

    result[channel.key] = {
      hue: Math.round(((hue % 360) + 360) % 360),
      chroma: Math.round(clamp(chroma, 0, 100)),
      brightness: Math.round(clamp(brightness, -100, 100)),
    };
  }

  return result;
}

import { circularHueDistance } from './color-convert.js';

// Hue offsets from a shared base, applied to [shadow, mid, highlight].
export const HARMONY_TEMPLATES = {
  monochromatic: { label: 'Monochromatic', offsets: [0, 0, 0] },
  analogous: { label: 'Analogous', offsets: [0, 30, 60] },
  complementary: { label: 'Complementary', offsets: [0, 90, 180] },
  'split-complementary': { label: 'Split Complementary', offsets: [0, 150, 210] },
  triad: { label: 'Triad', offsets: [0, 120, 240] },
};

// Average per-zone circular hue error above this (degrees) => "no strong match".
const NO_MATCH_THRESHOLD_DEGREES = 25;

function scoreTemplateAtBase(hues, offsets, base) {
  let total = 0;
  for (let i = 0; i < 3; i++) {
    total += circularHueDistance(hues[i], (base + offsets[i]) % 360);
  }
  return total;
}

function bestFit(hues, offsets) {
  let bestBase = 0;
  let bestError = Infinity;
  for (let base = 0; base < 360; base++) {
    const error = scoreTemplateAtBase(hues, offsets, base);
    if (error < bestError) {
      bestError = error;
      bestBase = base;
    }
  }
  return { base: bestBase, error: bestError };
}

export function scoreHarmonyPresets(zoneHues) {
  const hues = [zoneHues.shadow, zoneHues.mid, zoneHues.highlight];
  const scores = {};
  for (const [key, { offsets }] of Object.entries(HARMONY_TEMPLATES)) {
    scores[key] = bestFit(hues, offsets).error / 3;
  }
  return scores;
}

export function suggestHarmonyPreset(zoneHues) {
  const scores = scoreHarmonyPresets(zoneHues);
  let bestKey = null;
  let bestScore = Infinity;
  for (const [key, score] of Object.entries(scores)) {
    if (score < bestScore) {
      bestScore = score;
      bestKey = key;
    }
  }
  return {
    preset: bestScore > NO_MATCH_THRESHOLD_DEGREES ? null : bestKey,
    scores,
  };
}

export function applyHarmonyPreset(zoneHues, presetKey) {
  const template = HARMONY_TEMPLATES[presetKey];
  if (!template) throw new Error(`Unknown harmony preset: ${presetKey}`);

  const hues = [zoneHues.shadow, zoneHues.mid, zoneHues.highlight];
  const { base } = bestFit(hues, template.offsets);
  const [shadowOffset, midOffset, highlightOffset] = template.offsets;

  return {
    shadow: (base + shadowOffset) % 360,
    mid: (base + midOffset) % 360,
    highlight: (base + highlightOffset) % 360,
  };
}

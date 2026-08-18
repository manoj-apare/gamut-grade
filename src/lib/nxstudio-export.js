function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Balance: derived from where the shadow/mid/highlight bucket thresholds sit
// relative to the luminance midpoint (127.5). Thresholds skewed toward
// shadows (low midpoint) yield negative Balance; toward highlights, positive.
export function computeBalance(shadowT, highlightT) {
  const midpoint = (shadowT + highlightT) / 2;
  return clamp(((midpoint - 127.5) / 127.5) * 100, -100, 100);
}

export function toNxStudioExport(state) {
  const { zoneColors, blending, balance } = state;
  const zones = {};
  for (const zone of ['shadow', 'mid', 'highlight']) {
    const { h, s, brightness } = zoneColors[zone];
    zones[zone] = {
      hue: Math.round(((h % 360) + 360) % 360),
      chroma: Math.round(clamp(s, 0, 100)),
      brightness: Math.round(clamp(brightness ?? 0, -100, 100)),
    };
  }
  return {
    zones,
    blending: Math.round(clamp(blending, 0, 100)),
    balance: Math.round(clamp(balance, -100, 100)),
  };
}

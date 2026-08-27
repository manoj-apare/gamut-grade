import { converter } from 'culori';

const toHsl = converter('hsl');
const toRgb = converter('rgb');

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

export function rgbToHsl(r, g, b) {
  const hsl = toHsl({ mode: 'rgb', r: r / 255, g: g / 255, b: b / 255 });
  // culori omits `h` (undefined) for achromatic colors; the rest of this app
  // expects a numeric hue even when it's meaningless, so default it to 0.
  return { h: hsl.h ?? 0, s: (hsl.s ?? 0) * 100, l: (hsl.l ?? 0) * 100 };
}

export function hslToRgb(h, s, l) {
  const rgb = toRgb({ mode: 'hsl', h, s: s / 100, l: l / 100 });
  return {
    r: Math.round(clamp01(rgb.r) * 255),
    g: Math.round(clamp01(rgb.g) * 255),
    b: Math.round(clamp01(rgb.b) * 255),
  };
}

export function circularHueDistance(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

// Weighted circular mean of hues (angles), via unit-vector sum — avoids
// wrap-around artifacts a plain linear average would produce near 0°/360°.
export function circularHueMean(hues, weights) {
  let x = 0;
  let y = 0;
  for (let i = 0; i < hues.length; i++) {
    const w = weights ? weights[i] : 1;
    const rad = (hues[i] * Math.PI) / 180;
    x += Math.cos(rad) * w;
    y += Math.sin(rad) * w;
  }
  if (x === 0 && y === 0) return 0;
  let deg = (Math.atan2(y, x) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

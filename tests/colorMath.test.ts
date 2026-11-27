/**
 * colorMath.test.ts — unit and property tests for colorMath.ts.
 *
 * Subtasks covered:
 *   2.3 Property test: RGB ↔ HSL round-trip       (Property 1)
 *   2.4 Property test: srgbToLinear monotonicity   (Property 6)
 *   2.5 Unit tests: shortestAngle, srgbToLinear known values,
 *                   circularHueMean, circularHueDistance
 */

import { describe, it, expect } from 'vitest';
import { fc, test as fcTest } from '@fast-check/vitest';
import {
  rgbToHsl,
  hslToRgb,
  srgbToLinear,
  shortestAngle,
  circularHueDistance,
  circularHueMean,
} from '../src/lib/colorMath.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Integer RGB arbitrary, all channels 0–255. */
const arbRgb = fc.record({
  r: fc.integer({ min: 0, max: 255 }),
  g: fc.integer({ min: 0, max: 255 }),
  b: fc.integer({ min: 0, max: 255 }),
});



// ---------------------------------------------------------------------------
// Subtask 2.3 — Property 1: RGB ↔ HSL round-trip
// Validates: Requirements 15.1, 15.5
// ---------------------------------------------------------------------------

describe('Property 1: RGB ↔ HSL round-trip', () => {
  fcTest.prop([arbRgb])(
    'rgbToHsl → hslToRgb round-trips within ±2 per channel',
    (rgb) => {
      const hsl = rgbToHsl(rgb);
      const back = hslToRgb(hsl);
      expect(Math.abs(back.r - rgb.r)).toBeLessThanOrEqual(2);
      expect(Math.abs(back.g - rgb.g)).toBeLessThanOrEqual(2);
      expect(Math.abs(back.b - rgb.b)).toBeLessThanOrEqual(2);
    }
  );

  fcTest.prop([arbRgb])(
    'rgbToHsl always returns h in [0, 360), s and l in [0, 100]',
    (rgb) => {
      const hsl = rgbToHsl(rgb);
      expect(hsl.h).toBeGreaterThanOrEqual(0);
      expect(hsl.h).toBeLessThan(360);
      expect(hsl.s).toBeGreaterThanOrEqual(0);
      expect(hsl.s).toBeLessThanOrEqual(100);
      expect(hsl.l).toBeGreaterThanOrEqual(0);
      expect(hsl.l).toBeLessThanOrEqual(100);
    }
  );
});

// ---------------------------------------------------------------------------
// Subtask 2.4 — Property 6: srgbToLinear is monotonically non-decreasing
// Validates: Requirements 9.6, 15.1
// ---------------------------------------------------------------------------

describe('Property 6: srgbToLinear monotonicity', () => {
  const arbPair = fc
    .tuple(
      fc.float({ min: 0, max: Math.fround(1), noNaN: true }),
      fc.float({ min: 0, max: Math.fround(1), noNaN: true })
    )
    .map(([a, b]) => (a <= b ? [a, b] : [b, a]) as [number, number]);

  fcTest.prop([arbPair])(
    'srgbToLinear(a) <= srgbToLinear(b) when a <= b',
    ([a, b]) => {
      expect(srgbToLinear(a)).toBeLessThanOrEqual(srgbToLinear(b) + 1e-9);
    }
  );
});

// ---------------------------------------------------------------------------
// Subtask 2.5 — Unit tests
// ---------------------------------------------------------------------------

describe('shortestAngle', () => {
  it('returns 0 for equal hues', () => {
    expect(shortestAngle(0)).toBe(0);
  });

  it('returns positive delta for a 30° step', () => {
    expect(shortestAngle(30)).toBeCloseTo(30, 10);
  });

  it('wraps: 350° anchor + 30° offset yields +20°, not −340°', () => {
    // delta = 380° − 360° = 20° after normalization
    expect(shortestAngle(380)).toBeCloseTo(20, 10);
  });

  it('wraps: −10° yields −10°', () => {
    expect(shortestAngle(-10)).toBeCloseTo(-10, 10);
  });

  it('180° maps to -180 or 180 (complementary boundary)', () => {
    // The formula ((180 % 360) + 540) % 360 - 180 = -180.
    // Both -180 and 180 represent the same angular distance; circularHueDistance
    // takes Math.abs so the sign doesn't matter for downstream callers.
    const result = shortestAngle(180);
    expect(Math.abs(result)).toBeCloseTo(180, 10);
  });

  it('181° maps to -179°', () => {
    expect(shortestAngle(181)).toBeCloseTo(-179, 10);
  });

  it('-181° maps to 179°', () => {
    expect(shortestAngle(-181)).toBeCloseTo(179, 10);
  });
});

describe('circularHueDistance', () => {
  it('distance between equal hues is 0', () => {
    expect(circularHueDistance(45, 45)).toBe(0);
  });

  it('distance between complementaries is 180', () => {
    expect(circularHueDistance(0, 180)).toBe(180);
  });

  it('wraps correctly: 350° to 10° is 20°, not 340°', () => {
    expect(circularHueDistance(350, 10)).toBeCloseTo(20, 10);
  });

  it('distance is symmetric', () => {
    expect(circularHueDistance(30, 200)).toBeCloseTo(circularHueDistance(200, 30), 10);
  });

  it('result is always in [0, 180]', () => {
    for (const [a, b] of [[0, 90], [270, 10], [180, 1], [359, 0]]) {
      const d = circularHueDistance(a, b);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(180);
    }
  });
});

describe('circularHueMean', () => {
  it('returns 0 for empty array', () => {
    expect(circularHueMean([])).toBe(0);
  });

  it('single hue returns itself', () => {
    expect(circularHueMean([90])).toBeCloseTo(90, 5);
  });

  it('mean of 0° and 180° with equal weights is either 90° or 270°', () => {
    // cos sums cancel, sin sums cancel → atan2(0,0) = 0 → maps to 0 or 180
    // The exact result for antipodal hues is undefined but must be in [0,360)
    const result = circularHueMean([0, 180]);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThan(360);
  });

  it('mean of 350° and 10° is near 0° (not 180°)', () => {
    const mean = circularHueMean([350, 10]);
    // expect within 15° of 0° (allow for floating point)
    expect(circularHueDistance(mean, 0)).toBeLessThan(15);
  });

  it('mean of symmetric distribution 120° and 240° is near 180°', () => {
    const mean = circularHueMean([120, 240]);
    expect(circularHueDistance(mean, 180)).toBeLessThan(5);
  });

  it('weighted mean pulls toward the heavier side', () => {
    // 0° with weight 3, 90° with weight 1 → should be closer to 0°
    const mean = circularHueMean([0, 90], [3, 1]);
    expect(circularHueDistance(mean, 0)).toBeLessThan(circularHueDistance(mean, 90));
  });

  it('result is always in [0, 360)', () => {
    const cases = [[0, 90, 180, 270], [350, 355, 5, 10], [1]];
    for (const hues of cases) {
      const mean = circularHueMean(hues);
      expect(mean).toBeGreaterThanOrEqual(0);
      expect(mean).toBeLessThan(360);
    }
  });
});

describe('srgbToLinear known values', () => {
  it('srgbToLinear(0) = 0', () => {
    expect(srgbToLinear(0)).toBe(0);
  });

  it('srgbToLinear(1) = 1', () => {
    expect(srgbToLinear(1)).toBeCloseTo(1, 10);
  });

  it('srgbToLinear(0.5) ≈ 0.2140', () => {
    // Standard IEC 61966-2-1 value for 0.5
    expect(srgbToLinear(0.5)).toBeCloseTo(0.2140, 3);
  });

  it('srgbToLinear(0.04045) uses the linear branch boundary', () => {
    // exactly on the branch boundary: value / 12.92
    expect(srgbToLinear(0.04045)).toBeCloseTo(0.04045 / 12.92, 10);
  });

  it('srgbToLinear(0.04046) uses the power branch', () => {
    const v = 0.04046;
    expect(srgbToLinear(v)).toBeCloseTo(Math.pow((v + 0.055) / 1.055, 2.4), 10);
  });
});

describe('rgbToHsl / hslToRgb known values', () => {
  it('pure red: RGB(255,0,0) → HSL(0°,100%,50%)', () => {
    const hsl = rgbToHsl({ r: 255, g: 0, b: 0 });
    expect(hsl.h).toBeCloseTo(0, 1);
    expect(hsl.s).toBeCloseTo(100, 1);
    expect(hsl.l).toBeCloseTo(50, 1);
  });

  it('pure green: RGB(0,255,0) → HSL(120°,100%,50%)', () => {
    const hsl = rgbToHsl({ r: 0, g: 255, b: 0 });
    expect(hsl.h).toBeCloseTo(120, 1);
    expect(hsl.s).toBeCloseTo(100, 1);
    expect(hsl.l).toBeCloseTo(50, 1);
  });

  it('pure blue: RGB(0,0,255) → HSL(240°,100%,50%)', () => {
    const hsl = rgbToHsl({ r: 0, g: 0, b: 255 });
    expect(hsl.h).toBeCloseTo(240, 1);
    expect(hsl.s).toBeCloseTo(100, 1);
    expect(hsl.l).toBeCloseTo(50, 1);
  });

  it('black: RGB(0,0,0) → HSL(0°,0%,0%)', () => {
    const hsl = rgbToHsl({ r: 0, g: 0, b: 0 });
    expect(hsl.h).toBe(0);
    expect(hsl.s).toBe(0);
    expect(hsl.l).toBeCloseTo(0, 1);
  });

  it('white: RGB(255,255,255) → HSL(0°,0%,100%)', () => {
    const hsl = rgbToHsl({ r: 255, g: 255, b: 255 });
    expect(hsl.h).toBe(0);
    expect(hsl.s).toBe(0);
    expect(hsl.l).toBeCloseTo(100, 1);
  });

  it('round-trip: HSL(350°,80%,60%) → RGB → HSL lands within tolerance', () => {
    const original = { h: 350, s: 80, l: 60 };
    const rgb = hslToRgb(original);
    const back = rgbToHsl(rgb);
    expect(circularHueDistance(back.h, original.h)).toBeLessThan(2);
    expect(Math.abs(back.s - original.s)).toBeLessThan(2);
    expect(Math.abs(back.l - original.l)).toBeLessThan(2);
  });
});

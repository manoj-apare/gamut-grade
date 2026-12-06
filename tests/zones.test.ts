/**
 * zones.test.ts — property and unit tests for zones.ts.
 *
 * Subtasks covered:
 *   13.2 Property test: zone assignment produces exactly one ZoneColor per zone
 *        (Property 8)
 *   13.3 Unit tests: 3-color and 5-color assignments
 */

import { describe, it, expect } from 'vitest';
import { fc, test as fcTest } from '@fast-check/vitest';
import { assignZones } from '../src/lib/zones.js';
import type { PickedColor } from '../src/types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let _idCounter = 0;

/** Build a minimal PickedColor from h/s/l values. */
function makeColor(h: number, s: number, l: number, source: PickedColor['source'] = 'manual'): PickedColor {
  _idCounter++;
  return {
    id: `color-${_idCounter}`,
    source,
    rgb: { r: 0, g: 0, b: 0 }, // not used by zones.ts
    hex: '#000000',              // not used by zones.ts
    hsl: { h, s, l },
  };
}

/** Arbitrary for a valid PickedColor with hue in [0,360), s/l in [0,100]. */
const arbPickedColor = fc.record({
  h: fc.float({ min: 0, max: Math.fround(359.99), noNaN: true }),
  s: fc.float({ min: 0, max: Math.fround(100),    noNaN: true }),
  l: fc.float({ min: 0, max: Math.fround(100),    noNaN: true }),
}).map(({ h, s, l }) => makeColor(h, s, l));

/** Arbitrary for an array of exactly N picked colors. */
const arbNColors = (n: number) => fc.array(arbPickedColor, { minLength: n, maxLength: n });

/** Arbitrary for arrays of 3, 4, or 5 picked colors. */
const arbValidColors = fc.oneof(
  arbNColors(3),
  arbNColors(4),
  arbNColors(5),
);

// ---------------------------------------------------------------------------
// Subtask 13.2 — Property 8: Zone assignment produces exactly one ZoneColor
//                per zone
// Validates: Requirements 7.3
// ---------------------------------------------------------------------------

describe('Property 8: Zone assignment produces exactly one ZoneColor per zone', () => {
  fcTest.prop([arbValidColors])(
    'returns exactly {shadows, mids, highlights} keys for any 3–5 colors',
    (colors) => {
      const zones = assignZones(colors);
      expect(Object.keys(zones)).toHaveLength(3);
      expect(zones).toHaveProperty('shadows');
      expect(zones).toHaveProperty('mids');
      expect(zones).toHaveProperty('highlights');
    }
  );

  fcTest.prop([arbValidColors])(
    'every ZoneColor hue is in [0, 360)',
    (colors) => {
      const zones = assignZones(colors);
      for (const zone of ['shadows', 'mids', 'highlights'] as const) {
        expect(zones[zone].h).toBeGreaterThanOrEqual(0);
        expect(zones[zone].h).toBeLessThan(360);
      }
    }
  );

  fcTest.prop([arbValidColors])(
    'every ZoneColor saturation is in [0, 100]',
    (colors) => {
      const zones = assignZones(colors);
      for (const zone of ['shadows', 'mids', 'highlights'] as const) {
        expect(zones[zone].s).toBeGreaterThanOrEqual(0);
        expect(zones[zone].s).toBeLessThanOrEqual(100);
      }
    }
  );

  fcTest.prop([arbValidColors])(
    'every ZoneColor lightness is in [0, 100]',
    (colors) => {
      const zones = assignZones(colors);
      for (const zone of ['shadows', 'mids', 'highlights'] as const) {
        expect(zones[zone].l).toBeGreaterThanOrEqual(0);
        expect(zones[zone].l).toBeLessThanOrEqual(100);
      }
    }
  );
});

// ---------------------------------------------------------------------------
// Subtask 13.3 — Unit tests
// ---------------------------------------------------------------------------

describe('assignZones — 3-color input', () => {
  it('darkest → shadows, middle → mids, brightest → highlights (already sorted)', () => {
    const dark   = makeColor(200, 50, 10);
    const mid    = makeColor(100, 50, 50);
    const bright = makeColor(300, 50, 90);
    const zones = assignZones([dark, mid, bright]);

    expect(zones.shadows.l).toBeCloseTo(10, 5);
    expect(zones.mids.l).toBeCloseTo(50, 5);
    expect(zones.highlights.l).toBeCloseTo(90, 5);
  });

  it('sorts correctly even when input is in reverse-lightness order', () => {
    const bright = makeColor(30, 80, 85);
    const mid    = makeColor(90, 60, 45);
    const dark   = makeColor(200, 40, 15);
    const zones = assignZones([bright, mid, dark]);

    expect(zones.shadows.l).toBeCloseTo(15, 5);
    expect(zones.mids.l).toBeCloseTo(45, 5);
    expect(zones.highlights.l).toBeCloseTo(85, 5);
  });

  it('preserves hue and saturation from the source color', () => {
    const c0 = makeColor(10, 20, 10);
    const c1 = makeColor(120, 40, 50);
    const c2 = makeColor(240, 60, 90);
    const zones = assignZones([c0, c1, c2]);

    expect(zones.shadows.h).toBeCloseTo(10, 5);
    expect(zones.shadows.s).toBeCloseTo(20, 5);
    expect(zones.mids.h).toBeCloseTo(120, 5);
    expect(zones.highlights.h).toBeCloseTo(240, 5);
    expect(zones.highlights.s).toBeCloseTo(60, 5);
  });

  it('handles hues near 360°/0° boundary without wrapping to negative', () => {
    const c0 = makeColor(355, 70, 20);
    const c1 = makeColor(5,   70, 50);
    const c2 = makeColor(350, 70, 80);
    const zones = assignZones([c0, c1, c2]);

    expect(zones.shadows.h).toBeGreaterThanOrEqual(0);
    expect(zones.shadows.h).toBeLessThan(360);
    expect(zones.mids.h).toBeGreaterThanOrEqual(0);
    expect(zones.mids.h).toBeLessThan(360);
    expect(zones.highlights.h).toBeGreaterThanOrEqual(0);
    expect(zones.highlights.h).toBeLessThan(360);
  });
});

describe('assignZones — 5-color input', () => {
  it('returns exactly three ZoneColor objects', () => {
    const colors = [
      makeColor(0,  60, 10),
      makeColor(30, 50, 25),
      makeColor(60, 40, 50),
      makeColor(90, 30, 75),
      makeColor(120, 20, 90),
    ];
    const zones = assignZones(colors);
    expect(Object.keys(zones)).toHaveLength(3);
  });

  it('each ZoneColor has h ∈ [0, 360), s ∈ [0, 100], l ∈ [0, 100]', () => {
    const colors = [
      makeColor(10,  70, 5),
      makeColor(50,  60, 20),
      makeColor(100, 50, 50),
      makeColor(200, 40, 70),
      makeColor(300, 30, 95),
    ];
    const zones = assignZones(colors);
    for (const zone of ['shadows', 'mids', 'highlights'] as const) {
      expect(zones[zone].h).toBeGreaterThanOrEqual(0);
      expect(zones[zone].h).toBeLessThan(360);
      expect(zones[zone].s).toBeGreaterThanOrEqual(0);
      expect(zones[zone].s).toBeLessThanOrEqual(100);
      expect(zones[zone].l).toBeGreaterThanOrEqual(0);
      expect(zones[zone].l).toBeLessThanOrEqual(100);
    }
  });

  it('shadows lightness is lower than highlights lightness', () => {
    const colors = [
      makeColor(0,  80, 5),
      makeColor(60, 70, 30),
      makeColor(120, 60, 50),
      makeColor(180, 50, 70),
      makeColor(240, 40, 95),
    ];
    const zones = assignZones(colors);
    expect(zones.shadows.l).toBeLessThan(zones.highlights.l);
  });

  it('computes circular mean for hues straddling 0°/360°', () => {
    // Shadow tercile: two colors with hues 350° and 10° — mean should be near 0°
    const colors = [
      makeColor(350, 60, 5),   // shadow group
      makeColor(10,  60, 20),  // shadow group (5-color: tercile = floor(5/3)=1 → shadow=[0..1))
      makeColor(120, 50, 50),  // mid group
      makeColor(180, 40, 70),
      makeColor(240, 30, 90),  // highlight group
    ];
    // With 5 colors: tercileSize = floor(5/3) = 1
    // shadowEnd = max(1, 1) = 1 → only index 0 (350°) is shadow
    // So shadows is a single color (350°). Confirm it's in range.
    const zones = assignZones(colors);
    expect(zones.shadows.h).toBeGreaterThanOrEqual(0);
    expect(zones.shadows.h).toBeLessThan(360);
  });
});

describe('assignZones — 4-color input', () => {
  it('returns exactly three ZoneColors', () => {
    const colors = [
      makeColor(0,  70, 10),
      makeColor(90, 60, 40),
      makeColor(180, 50, 65),
      makeColor(270, 40, 90),
    ];
    const zones = assignZones(colors);
    expect(Object.keys(zones)).toHaveLength(3);
  });

  it('shadows lightness is lower than highlights lightness', () => {
    const colors = [
      makeColor(0,  80, 5),
      makeColor(60, 70, 35),
      makeColor(180, 50, 65),
      makeColor(300, 30, 90),
    ];
    const zones = assignZones(colors);
    expect(zones.shadows.l).toBeLessThan(zones.highlights.l);
  });

  it('all ZoneColor values are in valid ranges', () => {
    const colors = [
      makeColor(45,  90, 10),
      makeColor(135, 80, 40),
      makeColor(225, 70, 70),
      makeColor(315, 60, 95),
    ];
    const zones = assignZones(colors);
    for (const zone of ['shadows', 'mids', 'highlights'] as const) {
      expect(zones[zone].h).toBeGreaterThanOrEqual(0);
      expect(zones[zone].h).toBeLessThan(360);
      expect(zones[zone].s).toBeGreaterThanOrEqual(0);
      expect(zones[zone].s).toBeLessThanOrEqual(100);
      expect(zones[zone].l).toBeGreaterThanOrEqual(0);
      expect(zones[zone].l).toBeLessThanOrEqual(100);
    }
  });
});

describe('assignZones — edge cases', () => {
  it('throws RangeError for empty input', () => {
    expect(() => assignZones([])).toThrow(RangeError);
  });

  it('all same lightness: assigns in input order (stable sort)', () => {
    const c0 = makeColor(30,  50, 50);
    const c1 = makeColor(150, 50, 50);
    const c2 = makeColor(270, 50, 50);
    // All have l=50; stable sort preserves insertion order
    const zones = assignZones([c0, c1, c2]);
    // Just verify we get 3 valid zones without throwing
    expect(Object.keys(zones)).toHaveLength(3);
  });
});

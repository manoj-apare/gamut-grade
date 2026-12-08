/**
 * darktableMap.test.ts — unit and property tests for darktableMap.ts.
 *
 * Subtasks covered:
 *   17.7 Property test: every mapToDtGrade output stays within DT_RANGES
 *   17.8 Unit tests: greyFulcrum clamping, hslHueToDtHue LUT interpolation
 *                    and circular wraparound, extreme-input range checks
 */

import { describe, it, expect } from 'vitest';
import { fc, test as fcTest } from '@fast-check/vitest';

import {
  hslHueToDtHue,
  dtChroma,
  dtLuminance,
  greyFulcrum,
  falloffs,
  opacityFromStrength,
  mapToDtGrade,
  IS_CALIBRATED,
} from '../src/lib/darktableMap.js';
import { DT_RANGES } from '../src/lib/constants.js';
import type { Zone, ZoneColor, AnalysisResult } from '../src/types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const zones: Zone[] = ['shadows', 'mids', 'highlights'];

/** Arbitrary HSL zone color. */
const arbZoneColor = fc.record({
  h: fc.float({ min: Math.fround(0), max: Math.fround(359.99), noNaN: true }),
  s: fc.float({ min: Math.fround(0), max: Math.fround(100),    noNaN: true }),
  l: fc.float({ min: Math.fround(0), max: Math.fround(100),    noNaN: true }),
});

/** Arbitrary zones record (shadows / mids / highlights). */
const arbZonesRecord = fc.record({
  shadows:    arbZoneColor,
  mids:       arbZoneColor,
  highlights: arbZoneColor,
});

/** Arbitrary AnalysisResult (only shadowT/highlightT are used by mapToDtGrade). */
const arbAnalysis = fc.record({
  shadowT:    fc.integer({ min: 0, max: 255 }),
  highlightT: fc.integer({ min: 0, max: 255 }),
  colors: fc.constant([]),       // not used in darktable mapping
}).map((a) => a as unknown as AnalysisResult);

/** Arbitrary slider value (0–100). */
const arbSlider = fc.integer({ min: 0, max: 100 });

// ---------------------------------------------------------------------------
// IS_CALIBRATED
// ---------------------------------------------------------------------------

describe('IS_CALIBRATED', () => {
  it('is false while DT_HUE_LUT is the identity placeholder', () => {
    // The identity LUT is [[0,0],[360,360]]; calibration is not yet done.
    expect(IS_CALIBRATED).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// hslHueToDtHue — unit tests (Subtask 17.1)
// ---------------------------------------------------------------------------

describe('hslHueToDtHue', () => {
  it('identity LUT: hue 0 → 0', () => {
    expect(hslHueToDtHue(0)).toBeCloseTo(0, 5);
  });

  it('identity LUT: hue 90 → 90', () => {
    expect(hslHueToDtHue(90)).toBeCloseTo(90, 5);
  });

  it('identity LUT: hue 180 → 180', () => {
    expect(hslHueToDtHue(180)).toBeCloseTo(180, 5);
  });

  it('identity LUT: hue 359 → 359', () => {
    expect(hslHueToDtHue(359)).toBeCloseTo(359, 5);
  });

  it('normalises hue >= 360 (e.g. 360 → 0 → 0)', () => {
    // 360 normalises to 0; identity maps 0→0
    expect(hslHueToDtHue(360)).toBeCloseTo(0, 5);
  });

  it('normalises negative hue (e.g. -10 → 350 → 350)', () => {
    expect(hslHueToDtHue(-10)).toBeCloseTo(350, 5);
  });

  it('circular wraparound: 350° and 10° are both near the 0°/360° seam', () => {
    // With identity LUT these just return 350 and 10 respectively
    expect(hslHueToDtHue(350)).toBeCloseTo(350, 5);
    expect(hslHueToDtHue(10)).toBeCloseTo(10, 5);
  });
});

// ---------------------------------------------------------------------------
// dtChroma — unit tests (Subtask 17.2)
// ---------------------------------------------------------------------------

describe('dtChroma', () => {
  it('saturation 0 → chroma 0 in every zone', () => {
    for (const zone of zones) {
      expect(dtChroma(0, zone)).toBeCloseTo(0, 5);
    }
  });

  it('shadows retain the conservative shared-curve maximum of 25', () => {
    expect(dtChroma(100, 'shadows')).toBeCloseTo(25, 5);
  });

  it('power is capped at 10', () => {
    expect(dtChroma(100, 'mids')).toBeCloseTo(10, 5);
  });

  it('highlights gain is capped at 20', () => {
    expect(dtChroma(100, 'highlights')).toBeCloseTo(20, 5);
  });

  it('saturation 50 → shadows chroma 12.5 (linear midpoint)', () => {
    expect(dtChroma(50, 'shadows')).toBeCloseTo(12.5, 4);
  });

  it('never exceeds the selected zone limit', () => {
    for (const zone of zones) {
      expect(dtChroma(200, zone)).toBeLessThanOrEqual(DT_RANGES.chroma[zone].max);
    }
  });

  it('never goes below 0', () => {
    for (const zone of zones) {
      expect(dtChroma(-10, zone)).toBeGreaterThanOrEqual(0);
    }
  });
});

// ---------------------------------------------------------------------------
// dtLuminance — unit tests (Subtask 17.3)
// ---------------------------------------------------------------------------

describe('dtLuminance', () => {
  const baseShadow: ZoneColor = { h: 0, s: 50, l: 15 };
  const baseMid: ZoneColor    = { h: 0, s: 50, l: 50 };
  const baseHigh: ZoneColor   = { h: 0, s: 50, l: 85 };

  it('returns 0 when tonalCorrection is false', () => {
    expect(dtLuminance('shadows',    baseShadow, false)).toBe(0);
    expect(dtLuminance('mids',       baseMid,    false)).toBe(0);
    expect(dtLuminance('highlights', baseHigh,   false)).toBe(0);
  });

  it('shadows with l <= 33 produce no nudge (already dark enough)', () => {
    expect(dtLuminance('shadows', { h: 0, s: 50, l: 20 }, true)).toBeCloseTo(0, 5);
    expect(dtLuminance('shadows', { h: 0, s: 50, l: 33 }, true)).toBeCloseTo(0, 5);
  });

  it('shadows with l > 33 produce a negative nudge', () => {
    expect(dtLuminance('shadows', { h: 0, s: 50, l: 60 }, true)).toBeLessThan(0);
  });

  it('highlights with l >= 66 produce no nudge', () => {
    expect(dtLuminance('highlights', { h: 0, s: 50, l: 80 }, true)).toBeCloseTo(0, 5);
  });

  it('highlights with l < 66 produce a positive nudge', () => {
    expect(dtLuminance('highlights', { h: 0, s: 50, l: 40 }, true)).toBeGreaterThan(0);
  });

  it('mids always return 0 regardless of tonalCorrection', () => {
    expect(dtLuminance('mids', { h: 0, s: 50, l: 10 }, true)).toBeCloseTo(0, 5);
    expect(dtLuminance('mids', { h: 0, s: 50, l: 90 }, true)).toBeCloseTo(0, 5);
  });

  it('result is always within [LUMINANCE_NUDGE_MIN, LUMINANCE_NUDGE_MAX]', () => {
    for (const zone of zones) {
      for (const l of [0, 33, 50, 66, 100]) {
        const v = dtLuminance(zone as Zone, { h: 0, s: 50, l }, true);
        expect(v).toBeGreaterThanOrEqual(-20);
        expect(v).toBeLessThanOrEqual(20);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// greyFulcrum — unit tests (Subtask 17.4)
// ---------------------------------------------------------------------------

describe('greyFulcrum', () => {
  it('shadowT=0, highlightT=0 → fulcrum ≈ 0%', () => {
    expect(greyFulcrum(0, 0)).toBeCloseTo(0, 5);
  });

  it('shadowT=255, highlightT=255 → fulcrum ≈ 100%', () => {
    expect(greyFulcrum(255, 255)).toBeCloseTo(100, 1);
  });

  it('midpoint 128/255 → near ~21.4% (sRGB linearised mid-grey)', () => {
    // srgbToLinear(128/255) ≈ srgbToLinear(0.502) ≈ 0.2140
    const result = greyFulcrum(85, 171); // midpoint = 128
    expect(result).toBeGreaterThan(18);
    expect(result).toBeLessThan(26);
  });

  it('result is always in DT_RANGES.greyFulcrum [0, 100]', () => {
    expect(greyFulcrum(0,   0)).toBeGreaterThanOrEqual(DT_RANGES.greyFulcrum.min);
    expect(greyFulcrum(255, 255)).toBeLessThanOrEqual(DT_RANGES.greyFulcrum.max);
    expect(greyFulcrum(0,   255)).toBeGreaterThanOrEqual(DT_RANGES.greyFulcrum.min);
    expect(greyFulcrum(0,   255)).toBeLessThanOrEqual(DT_RANGES.greyFulcrum.max);
  });

  it('typical 18% grey image produces fulcrum near darktable default 18.45%', () => {
    // 18% grey = luminance ≈ 118/255 display-referred; shadow/highlight around it
    const result = greyFulcrum(80, 160); // midpoint = 120 ≈ 47% sRGB
    // srgbToLinear(0.47) ≈ 0.191 → ~19.1%; should be close to darktable default
    expect(result).toBeGreaterThan(15);
    expect(result).toBeLessThan(25);
  });

  it('clamping: extreme threshold values stay within [0, 100]', () => {
    for (const [s, h] of [[0, 0], [0, 255], [255, 0], [255, 255], [128, 200]]) {
      const v = greyFulcrum(s, h);
      expect(v).toBeGreaterThanOrEqual(DT_RANGES.greyFulcrum.min);
      expect(v).toBeLessThanOrEqual(DT_RANGES.greyFulcrum.max);
    }
  });
});

// ---------------------------------------------------------------------------
// falloffs — unit tests (Subtask 17.5)
// ---------------------------------------------------------------------------

describe('falloffs', () => {
  it('softness 0 → both falloffs = FALLOFF_MIN (0)', () => {
    const r = falloffs(0);
    expect(r.shadows).toBeCloseTo(0, 5);
    expect(r.highlights).toBeCloseTo(0, 5);
  });

  it('softness 100 → both falloffs = FALLOFF_MAX (50)', () => {
    const r = falloffs(100);
    expect(r.shadows).toBeCloseTo(50, 5);
    expect(r.highlights).toBeCloseTo(50, 5);
  });

  it('softness 50 → both falloffs = 25', () => {
    const r = falloffs(50);
    expect(r.shadows).toBeCloseTo(25, 5);
    expect(r.highlights).toBeCloseTo(25, 5);
  });

  it('shadows and highlights always match', () => {
    for (const s of [0, 25, 50, 75, 100]) {
      const { shadows, highlights } = falloffs(s);
      expect(shadows).toBeCloseTo(highlights, 10);
    }
  });

  it('stays within DT_RANGES even for out-of-range slider values', () => {
    for (const s of [-10, 0, 50, 100, 150]) {
      const { shadows, highlights } = falloffs(s);
      expect(shadows).toBeGreaterThanOrEqual(DT_RANGES.shadowsFalloff.min);
      expect(shadows).toBeLessThanOrEqual(DT_RANGES.shadowsFalloff.max);
      expect(highlights).toBeGreaterThanOrEqual(DT_RANGES.highlightsFalloff.min);
      expect(highlights).toBeLessThanOrEqual(DT_RANGES.highlightsFalloff.max);
    }
  });
});

// ---------------------------------------------------------------------------
// opacityFromStrength — unit tests (Subtask 17.5)
// ---------------------------------------------------------------------------

describe('opacityFromStrength', () => {
  it('passes through values in [0, 100] unchanged', () => {
    expect(opacityFromStrength(0)).toBe(0);
    expect(opacityFromStrength(50)).toBe(50);
    expect(opacityFromStrength(100)).toBe(100);
  });

  it('clamps values below 0 to 0', () => {
    expect(opacityFromStrength(-10)).toBe(0);
  });

  it('clamps values above 100 to 100', () => {
    expect(opacityFromStrength(150)).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// mapToDtGrade — unit tests with extreme inputs (Subtask 17.6)
// ---------------------------------------------------------------------------

describe('mapToDtGrade — extreme inputs', () => {
  const extremeZones: Record<Zone, ZoneColor> = {
    shadows:    { h: 0,   s: 100, l: 0   },
    mids:       { h: 180, s: 100, l: 50  },
    highlights: { h: 359, s: 100, l: 100 },
  };
  const extremeAnalysis: AnalysisResult = {
    colors:     [] as any,
    shadowT:    255,
    highlightT: 255,
  };

  it('all zone hues within DT_RANGES.hue', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 100, 100, true);
    for (const zone of zones) {
      expect(grade.zones[zone as Zone].hue).toBeGreaterThanOrEqual(DT_RANGES.hue.min);
      expect(grade.zones[zone as Zone].hue).toBeLessThanOrEqual(DT_RANGES.hue.max);
    }
  });

  it('all zone chromas within their zone-specific DT_RANGES.chroma', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 100, 100, true);
    for (const zone of zones) {
      const range = DT_RANGES.chroma[zone];
      expect(grade.zones[zone].chroma).toBeGreaterThanOrEqual(range.min);
      expect(grade.zones[zone].chroma).toBeLessThanOrEqual(range.max);
    }
    expect(grade.zones.shadows.chroma).toBe(25);
    expect(grade.zones.mids.chroma).toBe(10);
    expect(grade.zones.highlights.chroma).toBe(20);
  });

  it('all zone luminances within DT_RANGES.luminance', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 100, 100, true);
    for (const zone of zones) {
      expect(grade.zones[zone as Zone].luminance).toBeGreaterThanOrEqual(DT_RANGES.luminance.min);
      expect(grade.zones[zone as Zone].luminance).toBeLessThanOrEqual(DT_RANGES.luminance.max);
    }
  });

  it('greyFulcrumPct within DT_RANGES.greyFulcrum', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 100, 100, true);
    expect(grade.greyFulcrumPct).toBeGreaterThanOrEqual(DT_RANGES.greyFulcrum.min);
    expect(grade.greyFulcrumPct).toBeLessThanOrEqual(DT_RANGES.greyFulcrum.max);
  });

  it('shadowsFalloff within DT_RANGES.shadowsFalloff (strength=100, softness=100)', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 100, 100, true);
    expect(grade.shadowsFalloff).toBeGreaterThanOrEqual(DT_RANGES.shadowsFalloff.min);
    expect(grade.shadowsFalloff).toBeLessThanOrEqual(DT_RANGES.shadowsFalloff.max);
  });

  it('highlightsFalloff within DT_RANGES.highlightsFalloff', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 100, 100, true);
    expect(grade.highlightsFalloff).toBeGreaterThanOrEqual(DT_RANGES.highlightsFalloff.min);
    expect(grade.highlightsFalloff).toBeLessThanOrEqual(DT_RANGES.highlightsFalloff.max);
  });

  it('opacityPct within DT_RANGES.opacity', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 100, 100, true);
    expect(grade.opacityPct).toBeGreaterThanOrEqual(DT_RANGES.opacity.min);
    expect(grade.opacityPct).toBeLessThanOrEqual(DT_RANGES.opacity.max);
  });

  it('opacityPct equals strength directly (not scaled by chroma)', () => {
    const grade = mapToDtGrade(extremeZones, extremeAnalysis, 75, 50, false);
    expect(grade.opacityPct).toBe(75);
  });
});

// ---------------------------------------------------------------------------
// Subtask 17.7 — Property test: mapToDtGrade always within DT_RANGES
// Validates: Requirements 9.5, 15.3
// ---------------------------------------------------------------------------

describe('Property: mapToDtGrade outputs always within DT_RANGES', () => {
  fcTest.prop([arbZonesRecord, arbAnalysis, arbSlider, arbSlider, fc.boolean()])(
    'all DtGrade fields are within their DT_RANGES under arbitrary inputs',
    (zonesRec, analysis, strength, softness, tonalCorrection) => {
      const grade = mapToDtGrade(
        zonesRec,
        analysis,
        strength,
        softness,
        tonalCorrection,
      );

      // Zone fields
      for (const zone of zones) {
        const z = grade.zones[zone];
        const chromaRange = DT_RANGES.chroma[zone];
        expect(z.hue).toBeGreaterThanOrEqual(DT_RANGES.hue.min);
        expect(z.hue).toBeLessThanOrEqual(DT_RANGES.hue.max);
        expect(z.chroma).toBeGreaterThanOrEqual(chromaRange.min);
        expect(z.chroma).toBeLessThanOrEqual(chromaRange.max);
        expect(z.luminance).toBeGreaterThanOrEqual(DT_RANGES.luminance.min);
        expect(z.luminance).toBeLessThanOrEqual(DT_RANGES.luminance.max);
      }

      // Top-level fields
      expect(grade.greyFulcrumPct).toBeGreaterThanOrEqual(DT_RANGES.greyFulcrum.min);
      expect(grade.greyFulcrumPct).toBeLessThanOrEqual(DT_RANGES.greyFulcrum.max);
      expect(grade.shadowsFalloff).toBeGreaterThanOrEqual(DT_RANGES.shadowsFalloff.min);
      expect(grade.shadowsFalloff).toBeLessThanOrEqual(DT_RANGES.shadowsFalloff.max);
      expect(grade.highlightsFalloff).toBeGreaterThanOrEqual(DT_RANGES.highlightsFalloff.min);
      expect(grade.highlightsFalloff).toBeLessThanOrEqual(DT_RANGES.highlightsFalloff.max);
      expect(grade.opacityPct).toBeGreaterThanOrEqual(DT_RANGES.opacity.min);
      expect(grade.opacityPct).toBeLessThanOrEqual(DT_RANGES.opacity.max);
    }
  );
});

// ---------------------------------------------------------------------------
// Subtask 17.8 — LUT interpolation property test
// Validates: Requirements 9.1
// ---------------------------------------------------------------------------

describe('Property: hslHueToDtHue LUT interpolation and wraparound', () => {
  const arbHue = fc.float({ min: Math.fround(0), max: Math.fround(359.99), noNaN: true });

  fcTest.prop([arbHue])(
    'with identity LUT, hslHueToDtHue returns the same hue value',
    (hue) => {
      // Identity LUT [[0,0],[360,360]] must return input unchanged
      const result = hslHueToDtHue(hue);
      expect(result).toBeCloseTo(hue, 4);
    }
  );

  fcTest.prop([fc.float({ min: Math.fround(-360), max: Math.fround(720), noNaN: true })])(
    'normalises any input hue: result matches output for the equivalent hue in [0,360)',
    (hue) => {
      // The implementation normalises to [0,360) before LUT lookup.
      // Compare using circular distance to handle the 0°/360° seam correctly:
      // any two results that represent the same position on the hue circle
      // must agree within floating-point tolerance.
      const result = hslHueToDtHue(hue);
      // Normalise using the same formula the implementation uses
      const normalised = ((hue % 360) + 360) % 360;
      const expected = hslHueToDtHue(normalised);
      // Circular distance — handles the case where one is near 0 and the
      // other is near 360 (they are the same angle)
      const diff = Math.abs(result - expected);
      const circularDiff = Math.min(diff, 360 - diff);
      expect(circularDiff).toBeLessThan(0.01);
    }
  );
});

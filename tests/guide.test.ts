/**
 * guide.test.ts — unit tests for guide.ts.
 *
 * Covers AGENTS.md §8.1–§8.5 and task 18 requirements:
 *   - Exactly 6 or 7 sections in the correct order
 *   - Uncalibrated notice present/absent
 *   - Skin-caution line present/absent
 *   - Per-hue refinement section present/absent and capped
 *   - Midtone-bleed caveat in section 3
 *   - Footer exact text
 *   - All numeric values are integers within DT_RANGES
 *   - serializeGuide format
 *   - Null scheme returns empty array
 */

import { describe, it, expect } from 'vitest';
import { buildGuide, serializeGuide } from '../src/lib/guide.js';
import type { GuideContext, GuideSection } from '../src/lib/guide.js';
import type { DtGrade, Zone, ZoneColor, HarmonyScheme } from '../src/types.js';
import { DT_RANGES, REFINE_MAX_ITEMS } from '../src/lib/constants.js';

// ---------------------------------------------------------------------------
// Helpers / fixtures
// ---------------------------------------------------------------------------

function makeGrade(overrides: Partial<DtGrade> = {}): DtGrade {
  return {
    zones: {
      shadows:    { hue: -30, chroma: 5,  luminance: 0 },
      mids:       { hue:   0, chroma: 3,  luminance: 0 },
      highlights: { hue:  30, chroma: 7,  luminance: 0 },
    },
    greyFulcrumPct:    18,
    shadowsFalloff:    15,
    highlightsFalloff: 15,
    opacityPct:        80,
    ...overrides,
  };
}

function makeZoneColors(overrides: Partial<Record<Zone, ZoneColor>> = {}): Record<Zone, ZoneColor> {
  return {
    shadows:    { h: 200, s: 60, l: 20 },
    mids:       { h: 220, s: 50, l: 50 },
    highlights: { h: 240, s: 40, l: 80 },
    ...overrides,
  };
}

function makeContext(overrides: Partial<GuideContext> = {}): GuideContext {
  return {
    isCalibrated:    true,
    skinBandWarning: false,
    refinementLines: [],
    ...overrides,
  };
}

const DEFAULT_SCHEME: HarmonyScheme = 'analogous';

// ---------------------------------------------------------------------------
// Null/undefined scheme
// ---------------------------------------------------------------------------

describe('buildGuide — null/undefined scheme', () => {
  it('returns empty array for null scheme', () => {
    expect(buildGuide(makeGrade(), makeContext(), makeZoneColors(), null)).toEqual([]);
  });

  it('returns empty array for undefined scheme', () => {
    expect(buildGuide(makeGrade(), makeContext(), makeZoneColors(), undefined)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Section count and order
// ---------------------------------------------------------------------------

describe('buildGuide — section count and titles', () => {
  it('returns 6 sections when no refinement lines are provided', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    expect(sections).toHaveLength(6);
  });

  it('returns 7 sections when refinement lines are provided', () => {
    const ctx = makeContext({ refinementLines: ['In `color zones`, select the hue range around ~200° (Blue) and shift its hue toward ~230°.'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    expect(sections).toHaveLength(7);
  });

  it('sections are in the correct order (no refinement)', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const titles = sections.map((s) => s.title);
    expect(titles).toEqual([
      'Before you start',
      'Masks tab',
      '4 ways tab',
      'Opacity',
      'Advanced: isolating midtones',
      'Footer',
    ]);
  });

  it('sections are in the correct order (with refinement)', () => {
    const ctx = makeContext({ refinementLines: ['some line'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const titles = sections.map((s) => s.title);
    expect(titles).toEqual([
      'Before you start',
      'Masks tab',
      '4 ways tab',
      'Opacity',
      'Optional: per-hue refinement',
      'Advanced: isolating midtones',
      'Footer',
    ]);
  });
});

// ---------------------------------------------------------------------------
// Section 1 — Before you start
// ---------------------------------------------------------------------------

describe('Section 1 — Before you start', () => {
  it('mentions color balance rgb', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    expect(s.plain.toLowerCase()).toContain('color balance rgb');
  });

  it('mentions white fulcrum', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    expect(s.plain.toLowerCase()).toContain('white fulcrum');
  });

  it('mentions JPEG display-referred note', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    expect(s.plain.toLowerCase()).toContain('display-referred');
  });

  it('contains zone swatch preamble with hex values', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    // preamble includes hex strings like #rrggbb
    expect(s.plain).toMatch(/#[0-9a-f]{6}/i);
  });

  it('contains harmony name in preamble', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    expect(s.plain).toContain('Analogous');
  });

  it('contains ideal hues in preamble', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    // Ideal hues are shown as "X°" strings
    expect(s.plain).toMatch(/\d+°/);
  });

  it('renders three zone swatches and the scheme details', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    expect(s.body).toContain('<div class="zone-swatches">');
    expect(s.body.match(/<span class="zone-swatch-item">/g)).toHaveLength(3);
    expect(s.body).toContain('<p class="zone-scheme">Analogous — ideal hues:');
  });

  it('no uncalibrated notice when isCalibrated=true', () => {
    const sections = buildGuide(makeGrade(), makeContext({ isCalibrated: true }), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    expect(s.plain).not.toContain('⚠');
    expect(s.body).not.toContain('notice--warn');
  });

  it('shows uncalibrated notice when isCalibrated=false', () => {
    const sections = buildGuide(makeGrade(), makeContext({ isCalibrated: false }), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[0];
    expect(s.body).toContain('<aside class="notice notice--warn" role="note">');
    expect(s.body).toContain('⚠ Hue and chroma values are approximate — calibration not yet complete.');
  });
});

// ---------------------------------------------------------------------------
// Section 2 — Masks tab
// ---------------------------------------------------------------------------

describe('Section 2 — Masks tab', () => {
  it('contains grey fulcrum value', () => {
    const grade = makeGrade({ greyFulcrumPct: 18 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[1];
    expect(s.plain).toContain('18');
  });

  it('contains shadows fall-off value', () => {
    const grade = makeGrade({ shadowsFalloff: 15 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[1];
    expect(s.plain).toContain('15');
  });

  it('contains highlights fall-off value', () => {
    const grade = makeGrade({ highlightsFalloff: 20 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[1];
    expect(s.plain).toContain('20');
  });

  it('values are clamped integers within DT_RANGES', () => {
    // Provide out-of-range values to test clamping
    const grade = makeGrade({ greyFulcrumPct: 150, shadowsFalloff: -10, highlightsFalloff: 999 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[1];
    // After clamping: greyFulcrum → 100, shadowsFalloff → 0, highlightsFalloff → 50
    expect(s.plain).toContain('100 %');
    expect(s.plain).toContain('Shadows fall-off: 0 %');
    expect(s.plain).toContain('50 %');
  });
});

// ---------------------------------------------------------------------------
// Section 3 — 4 ways tab
// ---------------------------------------------------------------------------

describe('Section 3 — 4 ways tab', () => {
  it('contains "Shadows lift", "Power (midtones)", "Highlights gain"', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    expect(s.plain).toContain('Shadows lift');
    expect(s.plain).toContain('Power (midtones)');
    expect(s.plain).toContain('Highlights gain');
  });

  it('each zone row contains hue, chroma, luminance labels', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    // Should contain these keywords in the plain text
    expect(s.plain).toContain('hue');
    expect(s.plain).toContain('chroma');
    expect(s.plain).toContain('luminance');
  });

  it('renders each zone as an h4 with a field-value list', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    expect(s.body).toContain('<h4>Shadows lift</h4>');
    expect(s.body).toContain('<h4>Power</h4>');
    expect(s.body).toContain('<h4>Highlights gain</h4>');
    expect(s.body.match(/<dl class="value-list">/g)).toHaveLength(3);
    expect(s.body).toContain('<dt>Hue</dt><dd>−30°</dd>');
    expect(s.body).toContain('<dt>Chroma</dt><dd>5 %</dd>');
    expect(s.body).toContain('<dt>Luminance</dt><dd>0 %</dd>');
  });

  it('orders zones as shadows, highlights, then power in HTML and plain text', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];

    expect(s.body.indexOf('<h4>Shadows lift</h4>')).toBeLessThan(s.body.indexOf('<h4>Highlights gain</h4>'));
    expect(s.body.indexOf('<h4>Highlights gain</h4>')).toBeLessThan(s.body.indexOf('<h4>Power</h4>'));
    expect(s.plain.indexOf('Shadows lift:')).toBeLessThan(s.plain.indexOf('Highlights gain:'));
    expect(s.plain.indexOf('Highlights gain:')).toBeLessThan(s.plain.indexOf('Power (midtones):'));
  });

  it('contains midtone-bleed caveat', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    // The caveat must mention that power is not masked
    expect(s.plain.toLowerCase()).toContain('not masked');
    expect(s.plain.toLowerCase()).toContain('bleed');
  });

  it('no skin-caution when skinBandWarning=false', () => {
    const sections = buildGuide(makeGrade(), makeContext({ skinBandWarning: false }), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    expect(s.plain).not.toContain('skin');
  });

  it('shows skin-caution when skinBandWarning=true', () => {
    const sections = buildGuide(makeGrade(), makeContext({ skinBandWarning: true }), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    expect(s.plain.toLowerCase()).toContain('skin');
    expect(s.body).toContain('<p class="notice">⚠');
  });

  it('zone hue values are integers within DT_RANGES.hue', () => {
    const grade = makeGrade({
      zones: {
        shadows:    { hue: -180, chroma: 0, luminance: 0 },
        mids:       { hue:    0, chroma: 0, luminance: 0 },
        highlights: { hue:  180, chroma: 0, luminance: 0 },
      },
    });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    // Boundary values should appear as integers with units and Unicode minus.
    expect(s.plain).toContain('−180°');
    expect(s.plain).toContain('180°');
  });

  it('never emits out-of-range hue values', () => {
    const grade = makeGrade({
      zones: {
        shadows:    { hue: -999, chroma: 0, luminance: 0 },
        mids:       { hue:  999, chroma: 0, luminance: 0 },
        highlights: { hue:    0, chroma: 0, luminance: 0 },
      },
    });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    // Should not contain -999 or 999 (clamped to -180 and 180)
    expect(s.plain).not.toContain('-999');
    expect(s.plain).not.toContain('999');
  });

  it('clamps chroma to each zone-specific maximum', () => {
    const grade = makeGrade({
      zones: {
        shadows:    { hue: 0, chroma: 999, luminance: 0 },
        mids:       { hue: 0, chroma: 999, luminance: 0 },
        highlights: { hue: 0, chroma: 999, luminance: 0 },
      },
    });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[2];
    expect(s.plain).not.toContain('999');
    expect(s.plain).toContain('Shadows lift: hue 0°, chroma 50 %');
    expect(s.plain).toContain('Power (midtones): hue 0°, chroma 10 %');
    expect(s.plain).toContain('Highlights gain: hue 0°, chroma 20 %');
  });
});

// ---------------------------------------------------------------------------
// Section 4 — Opacity
// ---------------------------------------------------------------------------

describe('Section 4 — Opacity', () => {
  it('contains opacity value', () => {
    const grade = makeGrade({ opacityPct: 80 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[3];
    expect(s.plain).toContain('80');
  });

  it('opacity 0 includes its percent unit', () => {
    const grade = makeGrade({ opacityPct: 0 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[3];
    expect(s.plain).toContain('Module opacity: 0 %');
  });

  it('opacity is clamped to DT_RANGES.opacity', () => {
    const grade = makeGrade({ opacityPct: 999 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections[3];
    expect(s.plain).toContain('100');
    expect(s.plain).not.toContain('999');
  });
});

// ---------------------------------------------------------------------------
// Section 5 — Optional: per-hue refinement
// ---------------------------------------------------------------------------

describe('Section 5 — Per-hue refinement', () => {
  it('section is omitted when refinementLines is empty', () => {
    const sections = buildGuide(makeGrade(), makeContext({ refinementLines: [] }), makeZoneColors(), DEFAULT_SCHEME);
    const titles = sections.map((s) => s.title);
    expect(titles).not.toContain('Optional: per-hue refinement');
  });

  it('section appears when refinementLines is non-empty', () => {
    const ctx = makeContext({ refinementLines: ['some hint'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const titles = sections.map((s) => s.title);
    expect(titles).toContain('Optional: per-hue refinement');
  });

  it('refinement lines appear in the section plain text', () => {
    const line = 'In `color zones`, select the hue range around ~200° (Blue) and shift its hue toward ~230°.';
    const ctx = makeContext({ refinementLines: [line] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const refinement = sections.find((s) => s.title === 'Optional: per-hue refinement');
    expect(refinement).toBeDefined();
    expect(refinement!.plain).toContain(line);
  });

  it(`caps at ${REFINE_MAX_ITEMS} lines even if more are provided`, () => {
    const lines = Array.from({ length: REFINE_MAX_ITEMS + 5 }, (_, i) => `Line ${i + 1}`);
    const ctx = makeContext({ refinementLines: lines });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const refinement = sections.find((s) => s.title === 'Optional: per-hue refinement')!;
    // Count occurrences of "Line " in the plain text to verify cap
    const count = (refinement.plain.match(/Line \d+/g) ?? []).length;
    expect(count).toBeLessThanOrEqual(REFINE_MAX_ITEMS);
  });

  it('mentions color zones module', () => {
    const ctx = makeContext({ refinementLines: ['some suggestion'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const refinement = sections.find((s) => s.title === 'Optional: per-hue refinement')!;
    expect(refinement.plain.toLowerCase()).toContain('color zones');
  });

  it('does not contain chroma or brightness numbers (advice only)', () => {
    // Refinement section should give direction advice only, no chroma/brightness values
    const ctx = makeContext({ refinementLines: ['shift hue toward 200°'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const refinement = sections.find((s) => s.title === 'Optional: per-hue refinement')!;
    // The section should not emit darktable chroma % numbers
    // (the lines come from the caller; we just check the section wrapper text)
    expect(refinement.plain.toLowerCase()).not.toContain('chroma %');
    expect(refinement.plain.toLowerCase()).not.toContain('luminance %');
  });
});

// ---------------------------------------------------------------------------
// Section 6 — Advanced: isolating midtones
// ---------------------------------------------------------------------------

describe('Section 6 — Advanced: isolating midtones', () => {
  it('mentions second instance', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections.find((s) => s.title === 'Advanced: isolating midtones')!;
    expect(s.plain.toLowerCase()).toContain('second instance');
  });

  it('mentions parametric luminance mask', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections.find((s) => s.title === 'Advanced: isolating midtones')!;
    expect(s.plain.toLowerCase()).toContain('parametric');
    expect(s.plain.toLowerCase()).toContain('mask');
  });

  it('contains no specific numeric values', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const s = sections.find((s) => s.title === 'Advanced: isolating midtones')!;
    // Plain text should not contain bare numbers (no percentages, no slider values)
    expect(s.plain).not.toMatch(/\b\d+\s*%/);
  });
});

// ---------------------------------------------------------------------------
// Section 7 — Footer
// ---------------------------------------------------------------------------

describe('Section 7 — Footer', () => {
  it('contains the exact footer text', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const footer = sections[sections.length - 1];
    expect(footer.plain).toBe('Suggested starting point — fine-tune by eye.');
  });

  it('footer is always the last section regardless of refinement', () => {
    for (const lines of [[], ['a refinement line']]) {
      const ctx = makeContext({ refinementLines: lines });
      const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
      expect(sections[sections.length - 1].title).toBe('Footer');
    }
  });
});

// ---------------------------------------------------------------------------
// All sections have non-empty title, body, and plain
// ---------------------------------------------------------------------------

describe('GuideSection shape', () => {
  it('every section has a non-empty title, body, and plain', () => {
    const ctx = makeContext({ refinementLines: ['a hint'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    for (const s of sections) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.body.length).toBeGreaterThan(0);
      expect(s.plain.length).toBeGreaterThan(0);
    }
  });

  it('body is distinct from plain (body contains HTML)', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    for (const s of sections) {
      // Every body must have at least one HTML tag
      expect(s.body).toMatch(/<[a-z]/i);
    }
  });
});

// ---------------------------------------------------------------------------
// serializeGuide
// ---------------------------------------------------------------------------

describe('serializeGuide', () => {
  it('returns an empty string for empty sections array', () => {
    expect(serializeGuide([])).toBe('');
  });

  it('single section produces "## <title>\\n<plain>"', () => {
    const sections: GuideSection[] = [
      { title: 'My Section', body: '<p>body</p>', plain: 'plain text' },
    ];
    expect(serializeGuide(sections)).toBe('## My Section\nplain text');
  });

  it('multiple sections are separated by double newlines', () => {
    const sections: GuideSection[] = [
      { title: 'A', body: '<p>a</p>', plain: 'alpha' },
      { title: 'B', body: '<p>b</p>', plain: 'beta' },
    ];
    const result = serializeGuide(sections);
    expect(result).toBe('## A\nalpha\n\n## B\nbeta');
  });

  it('all section titles appear in the output', () => {
    const ctx = makeContext({ refinementLines: ['hint'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const serialized = serializeGuide(sections);
    for (const s of sections) {
      expect(serialized).toContain(`## ${s.title}`);
    }
  });

  it('all section plain texts appear in the output', () => {
    const ctx = makeContext({ refinementLines: ['hint'] });
    const sections = buildGuide(makeGrade(), ctx, makeZoneColors(), DEFAULT_SCHEME);
    const serialized = serializeGuide(sections);
    for (const s of sections) {
      expect(serialized).toContain(s.plain);
    }
  });

  it('footer exact text appears in serialized output', () => {
    const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const serialized = serializeGuide(sections);
    expect(serialized).toContain('Suggested starting point — fine-tune by eye.');
  });
});

// ---------------------------------------------------------------------------
// All five harmony schemes work
// ---------------------------------------------------------------------------

describe('buildGuide — all harmony schemes', () => {
  const schemes: HarmonyScheme[] = [
    'monochromatic',
    'analogous',
    'complementary',
    'splitComplementary',
    'triad',
  ];

  for (const scheme of schemes) {
    it(`produces sections for scheme: ${scheme}`, () => {
      const sections = buildGuide(makeGrade(), makeContext(), makeZoneColors(), scheme);
      expect(sections.length).toBeGreaterThanOrEqual(6);
      expect(sections[0].plain).toContain(
        scheme === 'monochromatic'    ? 'Monochromatic'    :
        scheme === 'analogous'        ? 'Analogous'        :
        scheme === 'complementary'    ? 'Complementary'    :
        scheme === 'splitComplementary' ? 'Split Complementary' :
        'Triad'
      );
    });
  }
});

// ---------------------------------------------------------------------------
// Numeric values: all displayed values are integers
// ---------------------------------------------------------------------------

describe('buildGuide — integer formatting', () => {
  it('no decimal points appear in numeric fields of the masks tab', () => {
    const grade = makeGrade({ greyFulcrumPct: 18.7, shadowsFalloff: 12.4, highlightsFalloff: 24.9 });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const masksPlain = sections[1].plain;
    // Should not contain ".7", ".4", ".9" etc. — values must be rounded
    expect(masksPlain).not.toMatch(/\d+\.\d+\s*%/);
  });

  it('no decimal points appear in zone hue/chroma/luminance fields', () => {
    const grade = makeGrade({
      zones: {
        shadows:    { hue: -30.5, chroma: 5.3,  luminance: -2.7 },
        mids:       { hue:   0.1, chroma: 3.9,  luminance:  0.4 },
        highlights: { hue:  29.8, chroma: 7.2,  luminance:  1.6 },
      },
    });
    const sections = buildGuide(grade, makeContext(), makeZoneColors(), DEFAULT_SCHEME);
    const fourWaysPlain = sections[2].plain;
    // Pattern: a number with decimal followed by ° or %
    expect(fourWaysPlain).not.toMatch(/\d+\.\d+°/);
  });
});

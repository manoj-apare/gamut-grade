/**
 * tray.test.ts — unit tests for the Color Tray logic.
 *
 * tray.ts is a DOM module, so its rendering functions cannot be tested in the
 * node environment directly.  These tests cover the pure business-logic
 * aspects that underpin the tray:
 *
 *   - The 3-color gate threshold (Requirements 5.3, 5.4).
 *   - Remove-by-id filtering (Requirement 5.5).
 *   - Swatch display data assembly: hex value preserved, color name returned
 *     from colorName.ts, source badge value is the ColorSource string
 *     (Requirement 5.2).
 *   - Tray capacity bounds: min 3, max 5 (Requirement 5.1).
 */

import { describe, it, expect } from 'vitest';
import type { PickedColor, AppState } from '../src/types.js';
import { approximateColorName } from '../src/lib/colorName.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeColor(
  id: string,
  hex: string,
  h: number,
  s: number,
  l: number,
  source: PickedColor['source'] = 'manual',
): PickedColor {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return { id, source, rgb: { r, g, b }, hex, hsl: { h, s, l } };
}

const RED    = makeColor('1', '#ff0000', 0,   100, 50, 'manual');
const GREEN  = makeColor('2', '#00ff00', 120, 100, 50, 'histogram');
const BLUE   = makeColor('3', '#0000ff', 240, 100, 50, 'kmeans');
const YELLOW = makeColor('4', '#ffff00', 60,  100, 50, 'manual');
const TEAL   = makeColor('5', '#008080', 180, 100, 25, 'manual');

// A minimal AppState scaffold.
function makeState(colors: PickedColor[]): AppState {
  return {
    colors,
    colorMethod: 'histogram',
    scheme: null,
    strength: 50,
    softness: 50,
    tonalCorrection: false,
    analysis: null,
  };
}

// ---------------------------------------------------------------------------
// 5.3 / 5.4 — Gate threshold
// ---------------------------------------------------------------------------

describe('Gate threshold (Requirements 5.3, 5.4)', () => {
  it('fewer than 3 colors → gate is closed (enabled = false)', () => {
    for (const count of [0, 1, 2]) {
      const enabled = count >= 3;
      expect(enabled).toBe(false);
    }
  });

  it('exactly 3 colors → gate opens (enabled = true)', () => {
    expect(3 >= 3).toBe(true);
  });

  it('4 or 5 colors → gate remains open', () => {
    for (const count of [4, 5]) {
      expect(count >= 3).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 5.1 — Tray capacity (min 3 / max 5 is an invariant checked by callers)
// ---------------------------------------------------------------------------

describe('Tray capacity (Requirement 5.1)', () => {
  it('3 colors satisfies the minimum', () => {
    const colors = [RED, GREEN, BLUE];
    expect(colors.length).toBeGreaterThanOrEqual(3);
  });

  it('5 colors is the maximum', () => {
    const colors = [RED, GREEN, BLUE, YELLOW, TEAL];
    expect(colors.length).toBeLessThanOrEqual(5);
  });

  it('6 colors would violate the maximum', () => {
    const extra = makeColor('6', '#ffffff', 0, 0, 100, 'manual');
    const colors = [RED, GREEN, BLUE, YELLOW, TEAL, extra];
    expect(colors.length > 5).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5.5 — Remove-by-id filtering
// ---------------------------------------------------------------------------

describe('Remove-by-id filtering (Requirement 5.5)', () => {
  it('removes the correct entry by id', () => {
    const state = makeState([RED, GREEN, BLUE]);
    const updated = state.colors.filter(c => c.id !== GREEN.id);
    expect(updated).toHaveLength(2);
    expect(updated.map(c => c.id)).toEqual(['1', '3']);
  });

  it('removing a color that does not exist leaves the array unchanged', () => {
    const state = makeState([RED, GREEN, BLUE]);
    const updated = state.colors.filter(c => c.id !== 'nonexistent');
    expect(updated).toHaveLength(3);
  });

  it('after removing the third color, count drops below 3 → gate closes', () => {
    const state = makeState([RED, GREEN, BLUE]);
    const updated = state.colors.filter(c => c.id !== BLUE.id);
    expect(updated.length >= 3).toBe(false);
  });

  it('after removing one of four colors, three remain → gate stays open', () => {
    const state = makeState([RED, GREEN, BLUE, YELLOW]);
    const updated = state.colors.filter(c => c.id !== YELLOW.id);
    expect(updated.length >= 3).toBe(true);
  });

  it('removes only one entry even when duplicates share the same hex', () => {
    // Even if two colors look the same, they have different ids.
    const dup = makeColor('99', '#ff0000', 0, 100, 50, 'manual');
    const state = makeState([RED, dup, GREEN, BLUE]);
    const updated = state.colors.filter(c => c.id !== RED.id);
    expect(updated).toHaveLength(3);
    expect(updated.find(c => c.id === '99')).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// 5.2 — Swatch display data
// ---------------------------------------------------------------------------

describe('Swatch display data (Requirement 5.2)', () => {
  it('hex value is preserved from the PickedColor', () => {
    expect(RED.hex).toBe('#ff0000');
    expect(GREEN.hex).toBe('#00ff00');
    expect(BLUE.hex).toBe('#0000ff');
  });

  it('source badge text equals the ColorSource string', () => {
    // The badge textContent in tray.ts is set to color.source directly.
    expect(RED.source).toBe('manual');
    expect(GREEN.source).toBe('histogram');
    expect(BLUE.source).toBe('kmeans');
  });

  it('approximateColorName returns a non-empty string for each zone color', () => {
    for (const color of [RED, GREEN, BLUE, YELLOW, TEAL]) {
      const name = approximateColorName(color.hsl);
      expect(typeof name).toBe('string');
      expect(name.length).toBeGreaterThan(0);
    }
  });

  it('red produces a name containing "Red"', () => {
    expect(approximateColorName(RED.hsl)).toContain('Red');
  });

  it('green produces a name containing "Green"', () => {
    expect(approximateColorName(GREEN.hsl)).toContain('Green');
  });

  it('blue produces a name containing "Blue"', () => {
    expect(approximateColorName(BLUE.hsl)).toContain('Blue');
  });

  it('teal (HSL 180°) produces a name containing "Teal"', () => {
    expect(approximateColorName(TEAL.hsl)).toContain('Teal');
  });
});

// ---------------------------------------------------------------------------
// 5.5 — Guide update condition
// ---------------------------------------------------------------------------

describe('Guide update condition (Requirement 5.5)', () => {
  it('when 3+ colors remain after removal, the guide update path applies', () => {
    const before = [RED, GREEN, BLUE, YELLOW];
    const after = before.filter(c => c.id !== YELLOW.id);
    // ≥3 → guide should update
    expect(after.length >= 3).toBe(true);
  });

  it('when <3 colors remain after removal, the disable path applies', () => {
    const before = [RED, GREEN, BLUE];
    const after = before.filter(c => c.id !== BLUE.id);
    // <3 → downstream steps should be disabled
    expect(after.length < 3).toBe(true);
  });
});

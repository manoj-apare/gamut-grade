/**
 * colorName.test.ts — unit tests for approximateColorName.
 *
 * Covers:
 *  - Achromatic/near-achromatic bucket for all five lightness bands
 *  - Every chromatic hue band gets a reasonable base name
 *  - Modifier words appear only when their conditions are met
 *  - Red wraps correctly at both 0° and 360° boundaries
 */

import { describe, it, expect } from 'vitest';
import { approximateColorName } from '../src/lib/colorName.js';

// ---------------------------------------------------------------------------
// Helper: build an HSL object concisely
// ---------------------------------------------------------------------------
const hsl = (h: number, s: number, l: number) => ({ h, s, l });

// ---------------------------------------------------------------------------
// Achromatic colors
// ---------------------------------------------------------------------------

describe('achromatic / near-achromatic (s < 15)', () => {
  it('l >= 90 → Near-White', () => {
    expect(approximateColorName(hsl(0, 5, 92))).toBe('Near-White');
  });

  it('l = 95, s = 0 → Near-White', () => {
    expect(approximateColorName(hsl(200, 0, 95))).toBe('Near-White');
  });

  it('l = 75 → Light Gray', () => {
    expect(approximateColorName(hsl(0, 8, 75))).toBe('Light Gray');
  });

  it('l = 50 → Medium Gray', () => {
    expect(approximateColorName(hsl(0, 10, 50))).toBe('Medium Gray');
  });

  it('l = 25 → Dark Gray', () => {
    expect(approximateColorName(hsl(0, 12, 25))).toBe('Dark Gray');
  });

  it('l = 5 → Near-Black', () => {
    expect(approximateColorName(hsl(0, 0, 5))).toBe('Near-Black');
  });
});

// ---------------------------------------------------------------------------
// Chromatic hue bands — base name without modifier where possible
// ---------------------------------------------------------------------------

describe('chromatic hue bands', () => {
  // Test mid-saturation / mid-lightness so modifier is likely empty
  const cases: Array<[string, number]> = [
    ['Red',          0   ],
    ['Red',          10  ],
    ['Orange',       30  ],
    ['Yellow',       55  ],
    ['Yellow-Green', 80  ],
    ['Green',       120  ],
    ['Teal',        170  ],
    ['Blue',        220  ],
    ['Blue-Violet', 265  ],
    ['Violet',      290  ],
    ['Magenta',     325  ],
  ];

  for (const [expectedBase, h] of cases) {
    it(`h=${h}° contains "${expectedBase}"`, () => {
      // s=60, l=45 → no modifier for most bands (mid saturation/lightness)
      const name = approximateColorName(hsl(h, 60, 45));
      expect(name).toContain(expectedBase);
    });
  }
});

// ---------------------------------------------------------------------------
// Red wraps at the 0°/360° boundary
// ---------------------------------------------------------------------------

describe('red boundary wrap-around', () => {
  it('h = 0° is Red', () => {
    expect(approximateColorName(hsl(0, 70, 45))).toContain('Red');
  });

  it('h = 14° is still Red', () => {
    expect(approximateColorName(hsl(14, 70, 45))).toContain('Red');
  });

  it('h = 345° is Red', () => {
    expect(approximateColorName(hsl(345, 70, 45))).toContain('Red');
  });

  it('h = 359° is Red', () => {
    expect(approximateColorName(hsl(359, 70, 45))).toContain('Red');
  });

  it('h = 15° is Orange, not Red', () => {
    expect(approximateColorName(hsl(15, 70, 45))).toContain('Orange');
  });
});

// ---------------------------------------------------------------------------
// Modifier words
// ---------------------------------------------------------------------------

describe('lightness/saturation modifiers', () => {
  it('high lightness (l=88) → Pale prefix', () => {
    expect(approximateColorName(hsl(220, 60, 88))).toMatch(/^Pale /);
  });

  it('light range (l=72) → Light prefix', () => {
    expect(approximateColorName(hsl(220, 60, 72))).toMatch(/^Light /);
  });

  it('very dark (l=18, s=70) → Dark prefix', () => {
    expect(approximateColorName(hsl(220, 70, 18))).toMatch(/^Dark /);
  });

  it('low saturation chromatic (s=25) → Muted prefix', () => {
    expect(approximateColorName(hsl(220, 25, 50))).toMatch(/^Muted /);
  });

  it('deep (l=30, s=65) → Deep prefix', () => {
    expect(approximateColorName(hsl(180, 65, 30))).toMatch(/^Deep /);
  });

  it('bright (s=85, l=55) → Bright prefix', () => {
    expect(approximateColorName(hsl(220, 85, 55))).toMatch(/^Bright /);
  });
});

// ---------------------------------------------------------------------------
// Example outputs called out in AGENTS.md §4
// ---------------------------------------------------------------------------

describe('AGENTS.md example outputs', () => {
  it('"Warm Orange" is reachable', () => {
    // Orange hue, good saturation, mid-to-upper lightness
    expect(approximateColorName(hsl(25, 85, 60))).toBe('Warm Orange');
  });

  it('"Deep Teal" is reachable', () => {
    // Teal hue, high saturation, low lightness
    expect(approximateColorName(hsl(180, 65, 30))).toBe('Deep Teal');
  });

  it('"Near-White" is reachable', () => {
    expect(approximateColorName(hsl(0, 5, 95))).toBe('Near-White');
  });
});

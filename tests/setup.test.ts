/**
 * setup.test.ts — sanity check that the test infrastructure works.
 * This file will be removed or replaced when real tests are added.
 */

import { describe, it, expect } from 'vitest';

describe('project setup', () => {
  it('test infrastructure is functional', () => {
    expect(true).toBe(true);
  });

  it('constants module is importable', async () => {
    const { SHADOW_PERCENTILE, HIGHLIGHT_PERCENTILE } = await import('../src/lib/constants.js');
    expect(SHADOW_PERCENTILE).toBe(0.33);
    expect(HIGHLIGHT_PERCENTILE).toBe(0.66);
  });

  it('types module is importable', async () => {
    // types.ts is declarations only — importing it without a type error is the test
    const types = await import('../src/types.js');
    expect(types).toBeDefined();
  });
});

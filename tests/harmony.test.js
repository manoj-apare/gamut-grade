import { describe, it, expect } from 'vitest';
import {
  selectAnchor,
  getIdealHues,
  matchColorToIdealHue,
  computeHarmonyMatches,
} from '../src/lib/harmony.js';

describe('harmony', () => {
  describe('selectAnchor', () => {
    it('should select color with highest saturation', () => {
      const colors = [
        { id: '1', hsl: { h: 0, s: 50, l: 50 } },
        { id: '2', hsl: { h: 120, s: 100, l: 50 } },
        { id: '3', hsl: { h: 240, s: 30, l: 50 } },
      ];

      const anchor = selectAnchor(colors);
      expect(anchor.id).toBe('2');
    });

    it('should use first color on saturation tie', () => {
      const colors = [
        { id: '1', hsl: { h: 0, s: 100, l: 50 } },
        { id: '2', hsl: { h: 120, s: 100, l: 50 } },
      ];

      const anchor = selectAnchor(colors);
      expect(anchor.id).toBe('1');
    });
  });

  describe('getIdealHues', () => {
    it('should return triadic hues: A, A+120, A+240', () => {
      const hues = getIdealHues(0, 'triadic');
      expect(hues).toEqual([0, 120, 240]);
    });

    it('should return complementary hues: A and A+180', () => {
      const hues = getIdealHues(0, 'complementary');
      expect(hues).toEqual([0, 180]);
    });

    it('should return analogous hues: A-30, A, A+30', () => {
      const hues = getIdealHues(120, 'analogous');
      expect(hues).toEqual([90, 120, 150]);
    });

    it('should handle wraparound for complementary near 350°', () => {
      const hues = getIdealHues(350, 'complementary');
      expect(hues[0]).toBe(350);
      expect(hues[1]).toBe(170); // (350 + 180) % 360 = 170
    });

    it('should handle wraparound for analogous near 350°', () => {
      const hues = getIdealHues(350, 'analogous');
      expect(hues).toContain(320); // 350 - 30
      expect(hues).toContain(350);
      expect(hues).toContain(20); // (350 + 30) % 360 = 20
    });
  });

  describe('matchColorToIdealHue', () => {
    it('should match red (0°) to nearest ideal hue', () => {
      const pickedHue = 0;
      const idealHues = [0, 180]; // Complementary
      const match = matchColorToIdealHue(pickedHue, idealHues);

      expect(match.idealHue).toBe(0);
      expect(match.deltaHue).toBe(0); // Perfect match
    });

    it('should match color to nearest ideal even if not exact', () => {
      const pickedHue = 5; // Slightly off red
      const idealHues = [0, 180];
      const match = matchColorToIdealHue(pickedHue, idealHues);

      expect(match.idealHue).toBe(0);
      expect(match.deltaHue).toBe(-5); // 0 - 5 = -5
    });

    it('should choose closer ideal hue on the color wheel', () => {
      const pickedHue = 175; // Close to 180°, far from 0°
      const idealHues = [0, 180];
      const match = matchColorToIdealHue(pickedHue, idealHues);

      expect(match.idealHue).toBe(180);
      expect(match.deltaHue).toBe(5); // 180 - 175 = 5
    });

    it('should handle wraparound: 350° closer to 0° than 180°', () => {
      const pickedHue = 350;
      const idealHues = [0, 180];
      const match = matchColorToIdealHue(pickedHue, idealHues);

      expect(match.idealHue).toBe(0);
      expect(match.deltaHue).toBe(10); // Shortest path: 0 - 350 = -350, but wraparound to 10
    });
  });

  describe('computeHarmonyMatches', () => {
    it('should compute full harmony for red + complementary', () => {
      const colors = [
        { id: '1', rgb: { r: 255, g: 0, b: 0 }, hex: 'ff0000', hsl: { h: 0, s: 100, l: 50 } },
        { id: '2', rgb: { r: 0, g: 255, b: 255 }, hex: '00ffff', hsl: { h: 180, s: 100, l: 50 } },
      ];

      const result = computeHarmonyMatches(colors, 'complementary');

      expect(result.anchor.id).toBe('1'); // Both have 100% saturation, first wins
      expect(result.idealHues).toEqual([0, 180]);
      expect(result.matches.length).toBe(2);

      // Red should match 0° with delta 0
      const redMatch = result.matches.find((m) => m.color.id === '1');
      expect(redMatch.deltaHue).toBe(0);

      // Cyan should match 180° with delta 0
      const cyanMatch = result.matches.find((m) => m.color.id === '2');
      expect(cyanMatch.deltaHue).toBe(0);
    });

    it('should compute analogous matches around anchor', () => {
      const colors = [
        { id: '1', rgb: { r: 255, g: 0, b: 0 }, hex: 'ff0000', hsl: { h: 0, s: 100, l: 50 } },
      ];

      const result = computeHarmonyMatches(colors, 'analogous');

      expect(result.idealHues).toEqual([330, 0, 30]);
      expect(result.matches[0].idealHue).toBe(0);
      expect(result.matches[0].deltaHue).toBe(0);
    });
  });
});

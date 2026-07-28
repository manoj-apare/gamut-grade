import { describe, it, expect } from 'vitest';
import {
  rgbToHsl,
  hslToRgb,
  rgbToHex,
  hexToRgb,
  shortestAngle,
  normalizeHue,
  circularMean,
  clamp,
} from '../src/lib/colorMath.js';

describe('colorMath', () => {
  describe('RGB ↔ HSL conversion', () => {
    it('should convert red RGB to HSL', () => {
      const rgb = { r: 255, g: 0, b: 0 };
      const hsl = rgbToHsl(rgb);
      expect(hsl.h).toBe(0); // Red hue
      expect(hsl.s).toBe(100); // Full saturation
      expect(hsl.l).toBe(50); // Mid lightness
    });

    it('should convert cyan RGB to HSL', () => {
      const rgb = { r: 0, g: 255, b: 255 };
      const hsl = rgbToHsl(rgb);
      expect(hsl.h).toBe(180); // Cyan hue
      expect(hsl.s).toBe(100);
      expect(hsl.l).toBe(50);
    });

    it('should round-trip RGB → HSL → RGB', () => {
      const originalRgb = { r: 123, g: 45, b: 67 };
      const hsl = rgbToHsl(originalRgb);
      const roundtripRgb = hslToRgb(hsl);

      // Allow small rounding error (< 1 per channel)
      expect(Math.abs(roundtripRgb.r - originalRgb.r)).toBeLessThan(2);
      expect(Math.abs(roundtripRgb.g - originalRgb.g)).toBeLessThan(2);
      expect(Math.abs(roundtripRgb.b - originalRgb.b)).toBeLessThan(2);
    });

    it('should convert black RGB to grayscale HSL', () => {
      const rgb = { r: 0, g: 0, b: 0 };
      const hsl = rgbToHsl(rgb);
      expect(hsl.l).toBe(0);
    });

    it('should convert white RGB to grayscale HSL', () => {
      const rgb = { r: 255, g: 255, b: 255 };
      const hsl = rgbToHsl(rgb);
      expect(hsl.l).toBe(100);
    });
  });

  describe('RGB ↔ Hex conversion', () => {
    it('should convert red RGB to hex', () => {
      const rgb = { r: 255, g: 0, b: 0 };
      const hex = rgbToHex(rgb);
      expect(hex.toLowerCase()).toBe('ff0000');
    });

    it('should convert hex to RGB', () => {
      const hex = '#ff0000';
      const rgb = hexToRgb(hex);
      expect(rgb.r).toBe(255);
      expect(rgb.g).toBe(0);
      expect(rgb.b).toBe(0);
    });

    it('should handle hex without #', () => {
      const rgb = hexToRgb('00ff00');
      expect(rgb.r).toBe(0);
      expect(rgb.g).toBe(255);
      expect(rgb.b).toBe(0);
    });
  });

  describe('shortestAngle', () => {
    it('should compute angle 0° to 90° as 90°', () => {
      const delta = shortestAngle(90, 0);
      expect(delta).toBe(90);
    });

    it('should compute angle 0° to 270° as -90° (shorter path)', () => {
      const delta = shortestAngle(270, 0);
      expect(delta).toBe(-90);
    });

    it('should compute angle 0° to 180° as 180° or -180°', () => {
      const delta = shortestAngle(180, 0);
      expect(Math.abs(delta)).toBe(180);
    });

    it('should wrap around 350° + 30° = 20° delta of -340° to +20°', () => {
      // Target 20°, source 350°
      const delta = shortestAngle(20, 350);
      expect(delta).toBe(30); // 20 - 350 + 360 = 30
    });

    it('should compute 350° to 0° as 10° (shortest)', () => {
      const delta = shortestAngle(0, 350);
      expect(delta).toBe(10);
    });
  });

  describe('normalizeHue', () => {
    it('should normalize hue 360 to 0', () => {
      expect(normalizeHue(360)).toBe(0);
    });

    it('should normalize negative hues to positive', () => {
      expect(normalizeHue(-30)).toBe(330);
    });

    it('should keep valid hues unchanged', () => {
      expect(normalizeHue(120)).toBe(120);
    });

    it('should handle hues > 360', () => {
      expect(normalizeHue(450)).toBe(90);
    });
  });

  describe('circularMean', () => {
    it('should average hues 0°, 90°, 180° to 90°', () => {
      const hues = [0, 90, 180];
      const mean = circularMean(hues);
      // Mean of [0°, 90°, 180°] should be around 90°
      expect(mean).toBe(90);
    });

    it('should handle wraparound: average 350° and 10°', () => {
      const hues = [350, 10];
      const mean = circularMean(hues);
      // Should average to 0° (midpoint between 350° and 10° wrapping around)
      expect(mean).toBe(0);
    });

    it('should weight hues by saturation', () => {
      const hues = [0, 180]; // Red and Cyan
      const weights = [100, 1]; // Red is much more saturated
      const mean = circularMean(hues, weights);
      // Should be much closer to 0° (red)
      expect(mean).toBeLessThan(90);
    });
  });

  describe('clamp', () => {
    it('should clamp value below range', () => {
      expect(clamp(-50, 0, 100)).toBe(0);
    });

    it('should clamp value above range', () => {
      expect(clamp(150, 0, 100)).toBe(100);
    });

    it('should not clamp value in range', () => {
      expect(clamp(50, 0, 100)).toBe(50);
    });

    it('should clamp negative ranges', () => {
      expect(clamp(50, -100, 100)).toBe(50);
      expect(clamp(-150, -100, 100)).toBe(-100);
    });
  });
});

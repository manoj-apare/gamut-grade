import { describe, it, expect } from 'vitest';
import {
  validateColorBlenderChannel,
  validateColorGradingBand,
  validateColorBlender,
  validateColorGrading,
  formatOutput,
} from '../src/lib/outputSchema.js';

describe('outputSchema', () => {
  describe('validateColorBlenderChannel', () => {
    it('should clamp hue to [-100, 100]', () => {
      const channel = {
        channel: 'Red',
        hue: 150,
        chroma: 0,
        brightness: 0,
      };

      const validated = validateColorBlenderChannel(channel);
      expect(validated.hue).toBe(100);
    });

    it('should clamp chroma to [-100, 100]', () => {
      const channel = {
        channel: 'Red',
        hue: 0,
        chroma: -200,
        brightness: 0,
      };

      const validated = validateColorBlenderChannel(channel);
      expect(validated.chroma).toBe(-100);
    });

    it('should clamp brightness to [-100, 100]', () => {
      const channel = {
        channel: 'Red',
        hue: 0,
        chroma: 0,
        brightness: 50,
      };

      const validated = validateColorBlenderChannel(channel);
      expect(validated.brightness).toBe(50);
    });

    it('should round floating-point values', () => {
      const channel = {
        channel: 'Red',
        hue: 12.7,
        chroma: -34.2,
        brightness: 0.5,
      };

      const validated = validateColorBlenderChannel(channel);
      expect(validated.hue).toBe(13);
      expect(validated.chroma).toBe(-34);
      expect(validated.brightness).toBe(0);
    });
  });

  describe('validateColorGradingBand', () => {
    it('should clamp hue to [0, 359]', () => {
      const band = {
        band: 'Highlights',
        hue: 400,
        chroma: 50,
        brightness: 0,
        blending: 50,
        balance: 0,
      };

      const validated = validateColorGradingBand(band);
      expect(validated.hue).toBe(359);
    });

    it('should clamp chroma to [0, 100]', () => {
      const band = {
        band: 'Midtone',
        hue: 180,
        chroma: -50,
        brightness: 0,
        blending: 50,
        balance: 0,
      };

      const validated = validateColorGradingBand(band);
      expect(validated.chroma).toBe(0);
    });

    it('should clamp brightness to [-100, 100]', () => {
      const band = {
        band: 'Shadows',
        hue: 0,
        chroma: 50,
        brightness: 150,
        blending: 50,
        balance: 0,
      };

      const validated = validateColorGradingBand(band);
      expect(validated.brightness).toBe(100);
    });

    it('should clamp blending to [0, 100]', () => {
      const band = {
        band: 'Highlights',
        hue: 180,
        chroma: 50,
        brightness: 0,
        blending: 200,
        balance: 0,
      };

      const validated = validateColorGradingBand(band);
      expect(validated.blending).toBe(100);
    });

    it('should clamp balance to [-100, 100]', () => {
      const band = {
        band: 'Midtone',
        hue: 180,
        chroma: 50,
        brightness: 0,
        blending: 50,
        balance: -150,
      };

      const validated = validateColorGradingBand(band);
      expect(validated.balance).toBe(-100);
    });
  });

  describe('validateColorBlender', () => {
    it('should validate 8 channels', () => {
      const channels = [
        { channel: 'Red', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Orange', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Yellow', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Green', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Cyan', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Blue', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Purple', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Magenta', hue: 0, chroma: 0, brightness: 0 },
      ];

      const validated = validateColorBlender(channels);
      expect(validated.length).toBe(8);
    });

    it('should throw if not 8 channels', () => {
      const channels = [
        { channel: 'Red', hue: 0, chroma: 0, brightness: 0 },
        { channel: 'Orange', hue: 0, chroma: 0, brightness: 0 },
      ];

      expect(() => validateColorBlender(channels)).toThrow();
    });

    it('should throw if channel names mismatch', () => {
      const channels = Array(8)
        .fill(0)
        .map((_, i) => ({
          channel: 'Unknown',
          hue: 0,
          chroma: 0,
          brightness: 0,
        }));

      expect(() => validateColorBlender(channels)).toThrow();
    });
  });

  describe('validateColorGrading', () => {
    it('should validate 3 bands', () => {
      const bands = [
        { band: 'Shadows', hue: 0, chroma: 50, brightness: 0, blending: 50, balance: 0 },
        { band: 'Midtone', hue: 180, chroma: 50, brightness: 0, blending: 50, balance: 0 },
        { band: 'Highlights', hue: 60, chroma: 50, brightness: 0, blending: 50, balance: 0 },
      ];

      const validated = validateColorGrading(bands);
      expect(validated.length).toBe(3);
    });

    it('should throw if not 3 bands', () => {
      const bands = [
        { band: 'Shadows', hue: 0, chroma: 50, brightness: 0, blending: 50, balance: 0 },
      ];

      expect(() => validateColorGrading(bands)).toThrow();
    });

    it('should throw if band names mismatch', () => {
      const bands = [
        { band: 'Unknown', hue: 0, chroma: 50, brightness: 0, blending: 50, balance: 0 },
        { band: 'Midtone', hue: 180, chroma: 50, brightness: 0, blending: 50, balance: 0 },
        { band: 'Highlights', hue: 60, chroma: 50, brightness: 0, blending: 50, balance: 0 },
      ];

      expect(() => validateColorGrading(bands)).toThrow();
    });
  });

  describe('formatOutput', () => {
    it('should format complete output with all 8 channels and 3 bands', () => {
      const channels = Array(8)
        .fill(0)
        .map((_, i) => ({
          channel: ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Magenta'][i],
          hue: 0,
          chroma: 0,
          brightness: 0,
        }));

      const bands = [
        { band: 'Shadows', hue: 0, chroma: 50, brightness: 0, blending: 50, balance: 0 },
        { band: 'Midtone', hue: 180, chroma: 50, brightness: 0, blending: 50, balance: 0 },
        { band: 'Highlights', hue: 60, chroma: 50, brightness: 0, blending: 50, balance: 0 },
      ];

      const output = formatOutput(channels, bands);

      expect(output.colorBlender.length).toBe(8);
      expect(output.colorGrading.length).toBe(3);
    });

    it('should clamp all values to correct ranges', () => {
      const channels = Array(8)
        .fill(0)
        .map((_, i) => ({
          channel: ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Magenta'][i],
          hue: 150, // Out of range
          chroma: -150, // Out of range
          brightness: 150, // Out of range
        }));

      const bands = [
        { band: 'Shadows', hue: 400, chroma: 150, brightness: 150, blending: 150, balance: 150 },
        { band: 'Midtone', hue: 180, chroma: 50, brightness: 0, blending: 50, balance: 0 },
        { band: 'Highlights', hue: 60, chroma: 50, brightness: 0, blending: 50, balance: 0 },
      ];

      const output = formatOutput(channels, bands);

      // Check blender clamping
      expect(output.colorBlender[0].hue).toBe(100);
      expect(output.colorBlender[0].chroma).toBe(-100);
      expect(output.colorBlender[0].brightness).toBe(100);

      // Check grading clamping
      expect(output.colorGrading[0].hue).toBe(359);
      expect(output.colorGrading[0].chroma).toBe(100);
      expect(output.colorGrading[0].brightness).toBe(100);
      expect(output.colorGrading[0].blending).toBe(100);
      expect(output.colorGrading[0].balance).toBe(100);
    });
  });
});

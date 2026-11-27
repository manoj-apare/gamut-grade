/**
 * Minimal ambient type declarations for culori v4.
 * culori v4 ships no bundled .d.ts; this covers the subset used by colorMath.ts.
 */
declare module 'culori' {
  interface ColorHsl {
    mode: 'hsl';
    h?: number;
    s?: number;
    l?: number;
  }

  interface ColorRgb {
    mode: 'rgb';
    r?: number;
    g?: number;
    b?: number;
    alpha?: number;
  }

  type AnyColor = ColorHsl | ColorRgb | { mode: string; [key: string]: unknown };

  function converter(mode: 'hsl'): (color: AnyColor) => ColorHsl | undefined;
  function converter(mode: 'rgb'): (color: AnyColor) => ColorRgb | undefined;
  function converter(mode: string): (color: AnyColor) => AnyColor | undefined;
}

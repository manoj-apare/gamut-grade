/**
 * Minimal ambient type declarations for the `quantize` package (median-cut
 * palette extraction). The package ships no bundled .d.ts file.
 */
declare module 'quantize' {
  type RgbPixel = [number, number, number];

  interface ColorMap {
    palette(): RgbPixel[];
    map(pixel: RgbPixel): RgbPixel;
  }

  /**
   * Run median-cut quantization.
   *
   * @param pixels    Array of [r, g, b] tuples.
   * @param maxColors Maximum number of palette colors to generate (≥ 1).
   * @returns         A ColorMap with a `.palette()` method, or `undefined`
   *                  when the pixel array is empty.
   */
  function quantize(pixels: RgbPixel[], maxColors: number): ColorMap | undefined;

  export default quantize;
}

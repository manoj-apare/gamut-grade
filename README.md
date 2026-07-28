# Color Harmony

A client-side web app that helps photographers turn a photo's own colors into a Nikon NX Studio "Flexible Color" recipe.

## Features

- **Upload a photo**: Accept JPEG images and render on canvas
- **Pick colors**: Click/tap on the image to sample 3–5 colors
- **Choose harmony scheme**: Select Triadic, Complementary, or Analogous 
- **Generate output**: Get concrete Color Blender + Color Grading slider values
- **Privacy first**: All processing happens in your browser; photo never leaves your computer

## Tech Stack

- **Framework**: Vanilla HTML/JavaScript (Vite for bundling)
- **Color math**: `colord` library for RGB↔HSL conversion and color manipulation
- **Testing**: Vitest for unit tests
- **Build**: Vite for fast dev server and optimized builds

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start dev server**:
   ```bash
   npm run dev
   ```
   Opens automatically at `http://localhost:5173`

3. **Run tests**:
   ```bash
   npm test
   ```

4. **Build for production**:
   ```bash
   npm run build
   ```
   Output in `dist/`

## How It Works

### 1. Upload & Pick Colors
- Upload a JPEG photo
- Click on areas to sample colors (minimum 3, maximum 5)
- Each click averages a 5×5 pixel neighborhood to reduce JPEG compression noise

### 2. Choose Harmony Scheme
- **Triadic**: Three evenly-spaced colors → vibrant, balanced
- **Complementary**: Two opposite colors on the color wheel → high contrast
- **Analogous**: Three colors close together → harmonious, cohesive

### 3. Get Output
The app computes:
- **Color Blender**: Per-channel sliders (Hue, Chroma, Brightness) for all 8 channels
- **Color Grading**: Per-tonal-band sliders (Shadows, Midtone, Highlights) with 5 parameters each

### 4. Copy to NX Studio
Copy the numeric values and manually enter them into Nikon NX Studio:
- Go to **Develop → Color Control → Flexible Color**
- Enter slider values for each channel and band
- Fine-tune by eye as needed

## Architecture

```
src/
  lib/
    constants.js           # All tunable heuristic magic numbers
    colorMath.js           # Color conversion & math utilities
    harmony.js             # Harmony scheme logic (anchor + ideal hues)
    blenderMapping.js      # Color Blender channel assignment & sliders
    gradingMapping.js      # Color Grading tonal bucketing & values
    outputSchema.js        # Output validation & formatting
  components/
    ImageUpload.js         # File input & canvas rendering
    ColorPicker.js         # Click-to-sample & swatch tray
    HarmonizerSelect.js    # Radio selection of 3 schemes
    OutputPanel.js         # Table display & copy buttons
  App.js                   # Main orchestration & state
  main.js                  # Entry point
  style.css                # Responsive layout & styling

tests/
  colorMath.test.js        # Round-trip conversion, angle wraparound
  harmony.test.js          # Anchor selection, ideal hue matching
  outputSchema.test.js     # Range validation & clamping

index.html                 # HTML template
package.json               # Dependencies & scripts
vite.config.js             # Bundler config
vitest.config.js           # Test runner config
```

## Testing

Minimal core tests included:

### colorMath.test.js
- RGB ↔ HSL round-trip conversion (< 1 per channel rounding error)
- Hue wraparound logic (e.g., 350° + 30° = 20°, not 380°)
- Circular mean (weighted by saturation)
- Clamping to valid ranges

### harmony.test.js
- Anchor selection (highest saturation)
- Ideal hue targets by scheme
- Hue matching with wraparound
- Full harmony computation

### outputSchema.test.js
- Field presence & correct names
- Range clamping (all sliders stay within documented bounds)
- Integer rounding of floating-point values

**To run:**
```bash
npm test
```

## Notes on Heuristics

The app uses tunable heuristics (kept in `src/lib/constants.js`) for:
- **Channel hue centers**: Approximate Nikon Color Blender centers (0°=Red, 30°=Orange, etc.)
- **Chroma multipliers**: Per-scheme tweaks to saturation (Complementary favors higher, Analogous lower)
- **Brightness nudges**: Conservative adjustments to push colors toward tonal balance
- **Blending**: Proportional to source saturation (more saturated → stronger presence)

These are **not** exact Nikon-verified values; they're a best-effort model. Treat output as a "suggested starting point" — always fine-tune by eye in NX Studio.

## Known Limitations

- JPEGs only (not PNG, WebP, etc.)
- No support for 16-bit or HDR
- Color picking averages a fixed 5×5 neighborhood (could be tuned)
- Harmony heuristics are approximate; calibration against real NX Studio output is an open task

## Future Enhancements

- [ ] Color name suggestions (currently simple hue-based bucketing)
- [ ] Support for more file formats (PNG, WebP)
- [ ] Undo/redo for color picks
- [ ] Dark mode UI toggle
- [ ] Export to NX Studio (if .ncp/.nxst API ever becomes available)
- [ ] Recalibration tool against known NX Studio outputs

## License

MIT

## References

- [AGENTS.md](AGENTS.md) — Detailed architecture & algorithm specs
- [Nikon NX Studio](https://www.nikon.com/en_US/products/software/capture/nxstudio.html)

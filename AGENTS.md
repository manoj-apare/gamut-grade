# AGENTS.md — Gamut Grade (darktable edition)

Guidance for AI coding agents (and humans) working on this repo.

## 1. What this app does

A single-purpose, browser-only web app. The user uploads a JPEG, gets 3–5
colors from it (automatic via **Histogram** or **K-Means**, and/or manual
picks), chooses one of **five color-harmony schemes**, and receives a
step-by-step **darktable 5.6 guide** with concrete values for the
**`color balance rgb`** module.

No backend. No accounts. The photo never leaves the browser — all processing
uses the Canvas API and a Web Worker.

The output is a **suggested starting point**, not a verified-exact recipe.
Never word it otherwise anywhere in the UI or the generated guide.

### Explicitly out of scope

- Writing `.dtstyle` / XMP / sidecar files (darktable module params are opaque
  binary blobs; don't attempt to generate them).
- Nikon NX Studio and Lightroom output. They are not targets for this app.
- Pixel-accurate emulation of darktable's pipeline. An approximate preview is
  an optional later milestone (see §14), never a promise of matching output.
- A Color Blender-style per-hue numeric table. `color balance rgb` has no
  per-hue controls; per-hue refinement is **advice text only** (see §8.5).

## 2. Why `color balance rgb`, and where it doesn't fit

`color balance rgb` (4 ways tab) gives luminance / hue / chroma triplets for
**shadows lift**, **power**, and **highlights gain**. That matches a 3-zone
split-tone model well. Known mismatches that the code and the guide text must
handle honestly:

1. **Midtones are approximate.** The 4 ways tab has no midtone mask; **power**
   is the closest control and it is **not masked**, so a midtone tint bleeds
   into shadows/highlights. The guide's main path uses power and says so. An
   "Advanced" note explains how to isolate midtones (second instance with a
   parametric luminance mask).
2. **Hue and chroma are not HSL.** The module's hue wheel and chroma live in
   its own color-grading space. App-side HSL hue/saturation must be converted
   (§7.1). Never emit raw HSL numbers as darktable values.
3. **Balance / blending are global in darktable**, not per zone. They map to
   the masks tab (grey fulcrum, shadows/highlights fall-off). There is no
   per-zone Blending or Balance.
4. **Setup steps with no NX/Lightroom analogue**: the user should set the
   **white fulcrum** (it normalizes brightness) before entering values, and the
   module expects scene-referred linear input. JPEG input is display-referred;
   the guide notes it still works but results differ from raw workflows.

## 3. Tech stack

- **Vite + TypeScript**, no UI framework. Single page, native HTML elements.
  Don't add React/Vue/etc. without discussing first.
- **`culori`** — RGB↔HSL/other conversions (don't hand-roll; 0°/360° wraparound
  is a classic bug source). `circularHueDistance` / `circularHueMean` /
  `shortestAngle` are hand-rolled in `colorMath.ts` (culori has no circular-hue
  helpers).
- **`quantize`** — median-cut quantization for Histogram mode's dominant color.
- **`ml-kmeans`** — k-means for K-Means mode. **Seed it** so runs are
  deterministic.
- **Vitest** for unit tests.
- Canvas 2D for sampling; a **Web Worker** for analysis so the UI stays
  responsive on large images.
- No external network calls at runtime. System font stack only.

## 4. User flow (single scrolling page, top → bottom)

No routes, no modals, no tabs, no onboarding UI. The linear layout is the
instructions.

1. **Upload** — `<input type="file" accept=".jpg,.jpeg,image/jpeg">`. Reject
   other formats with a clear inline error. Draw the image to a canvas; keep
   the full-res bitmap separate from the downscaled analysis copy.
2. **Get colors** — three sources feeding one swatch tray:
   - **Auto: Histogram** (default)
   - **Auto: K-Means**
   - **Manual** — click/tap the canvas
   The tray holds **min 3, max 5** colors. The next step unlocks at 3. Each
   swatch shows hex + approximate name (e.g. "Warm Orange"), its source badge
   (`histogram` | `kmeans` | `manual`), and a remove button. The user can mix
   auto and manual (e.g. run auto, delete one, manually pick a replacement).
3. **Choose harmony** — native radio group, exactly these five:
   `Monochromatic`, `Analogous`, `Complementary`, `Split Complementary`,
   `Triad`. The best-matching scheme is pre-highlighted (§6.3); if no scheme
   fits well, show "no strong match" and don't force a suggestion.
4. **Adjustments** — native range inputs: **Strength** (0–100, → module
   opacity), **Softness** (0–100, → mask fall-off), and a checkbox for
   **Tonal correction** (enables small per-zone luminance nudges; off by
   default).
5. **darktable guide** — always visible once ≥3 colors exist; recomputed on
   change (debounced ~100 ms). No "Generate" button. Includes a Copy button.

Changing the **auto method** re-runs the worker analysis. Changing harmony /
sliders / toggles only re-derives from the existing tray.

## 5. Data model

```ts
type RGB = { r: number; g: number; b: number };
type HSL = { h: number; s: number; l: number }; // h 0–359, s/l 0–100

type ColorSource = "histogram" | "kmeans" | "manual";

type PickedColor = {
  id: string;
  source: ColorSource;
  rgb: RGB;
  hex: string;
  hsl: HSL;
};

type HarmonyScheme =
  | "monochromatic"
  | "analogous"
  | "complementary"
  | "splitComplementary"
  | "triad";

type Zone = "shadows" | "mids" | "highlights";

// Internal (HSL-space) zone color after harmony is applied
type ZoneColor = { h: number; s: number; l: number };

// darktable-space values — produced only at the export boundary
type DtZoneValues = {
  hue: number;        // degrees, module's hue wheel (not HSL)
  chroma: number;     // %, module's chroma scale
  luminance: number;  // %, module's luminance scale
};

type DtGrade = {
  zones: Record<Zone, DtZoneValues>;
  greyFulcrumPct: number;     // masks tab
  shadowsFalloff: number;     // masks tab
  highlightsFalloff: number;  // masks tab
  opacityPct: number;         // module opacity
};

type AnalysisResult = {
  colors: PickedColor[];      // auto-extracted, length 3
  shadowT: number;            // 33rd-percentile luminance, 0–255
  highlightT: number;         // 66th-percentile luminance, 0–255
};
```

Keep zone colors as `{h, s, l}` internally and convert to darktable naming
only in `darktableMap.ts`.

## 6. Core pipeline

### 6.1 Downscale + thresholds (always computed)

1. Downscale to ~150–200 px on the long edge for analysis only.
2. Compute per-pixel luminance; derive **percentile-based thresholds**:
   shadow/mid boundary at the **33rd** percentile, mid/highlight at the
   **66th**. Percentile values live in `constants.ts`, not inline. This adapts
   to low-key and high-key images. The thresholds feed Balance (§7.2) and the
   histogram bucketing; they do not affect K-Means.

### 6.2 Color extraction

- **Histogram**: bucket pixels into shadow/mid/highlight with the thresholds,
  then take the dominant color per bucket via median-cut (`quantize`) → most
  represented palette entry.
- **K-Means**: k=3 over *all* analysis pixels' RGB (no luminance bucketing),
  seeded for determinism. Convert centroids to HSL, sort by lightness
  ascending, label shadow/mid/highlight by rank.
- **Manual**: average a **5×5** neighborhood at the click point (avoids
  single-pixel JPEG noise).
- Both auto paths return the same 3-color shape; everything downstream is
  unaware of the source.

### 6.3 Harmony templates and best-match suggestion

Ideal hues relative to an anchor hue `A` (all mod 360):

| Scheme | Ideal hues |
|---|---|
| Monochromatic | `A` |
| Analogous | `A − 30`, `A`, `A + 30` |
| Complementary | `A`, `A + 180` |
| Split Complementary | `A`, `A + 150`, `A + 210` |
| Triad | `A`, `A + 120`, `A + 240` |

Offsets live in `constants.ts` (`HARMONY_TEMPLATES`), not inline.

**Anchor selection (for applying a chosen scheme):** the picked color with the
highest HSL saturation; ties → first picked. Greys (saturation below
`ANCHOR_MIN_SATURATION`) are never anchors unless every color is grey.

**Best-match scoring (for the suggestion):** for each scheme, try rotating its
template over candidate anchors (each picked hue, or a 1° sweep) and take the
rotation with the lowest mean circular distance from each picked hue to its
nearest template hue. The scheme with the lowest error wins. If the best error
exceeds `NO_MATCH_THRESHOLD_DEG`, show "no strong match" and leave the radio
group unselected. Low-saturation colors get reduced weight (their hue is
unreliable).

### 6.4 Zone assignment and harmony application

1. Sort picked colors by HSL lightness.
   - Exactly 3: darkest → shadows, middle → mids, lightest → highlights.
   - 4–5: split into terciles by rank; within each, use a **circular mean**
     hue and the mean saturation/lightness.
2. For each zone, find the nearest ideal hue of the chosen scheme (shortest
   angular distance) and compute
   `delta = shortestAngle(ideal − zoneHue)`.
3. Apply it: `zoneHue = (zoneHue + delta × HARMONY_SNAP) mod 360`, with
   `HARMONY_SNAP` a constant (default `1`: snap fully to the ideal hue).
   Saturation and lightness are kept from the source.

Harmony presets are **rules for the hue relationship between the three zone
colors**. They are not separate rendering modes — the delivery mechanism
(three-zone split-tone) is always the same. Monochromatic means all three
zones share one hue; with only one ideal hue, all zones snap to it.

## 7. Mapping to darktable units (`lib/darktableMap.ts`)

All functions here are pure and unit-tested.

### 7.1 Hue / chroma / luminance

- **Hue**: `hslHueToDtHue(h)` uses a calibration LUT (`DT_HUE_LUT` in
  `constants.ts`) with linear interpolation and circular wraparound.
  Ships as identity **until the Phase 0 calibration spike (§13) fills it in**;
  mark the placeholder with a `TODO(calibration)` comment and a visible
  "uncalibrated" note in the guide while it is identity.
- **Chroma**: `dtChroma = clamp(hslSaturation → DT_CHROMA_CURVE, 0, DT_CHROMA_MAX)`.
  Use a conservative curve — 4 ways chroma is strong at low values. Calibrate
  in Phase 0.
- **Luminance**: default `0`. If **Tonal correction** is on, apply small nudges
  (`±LUMINANCE_NUDGE_MIN..MAX`, conservatively ±10–20) toward the zone's
  expected range (e.g., a picked "shadow" that is actually bright gets pulled
  down). Keep this separate from color-harmony logic.
- Clamp every value to the **real 5.6 slider ranges**, stored in
  `DT_RANGES` in `constants.ts`. Verify the ranges in the 5.6 UI; do not copy
  NX Studio / Lightroom ranges.

### 7.2 Balance → grey fulcrum

```
midpoint     = (shadowT + highlightT) / 2          // 0–255, display-referred
linear       = srgbToLinear(midpoint / 255)        // 0–1
greyFulcrum  = clamp(linear * 100, DT_RANGES.greyFulcrum)   // %
```

This makes the 50%-opacity point of the three masks follow the image's own
tonal distribution. `srgbToLinear` is the standard sRGB EOTF. (Darktable's
default fulcrum is 18.45 %; typical results should land near it.)

### 7.3 Softness → fall-offs, Strength → opacity

- `shadowsFalloff` / `highlightsFalloff` = a linear interpolation of the
  **Softness** slider between `FALLOFF_MIN` and `FALLOFF_MAX` constants.
- `opacityPct` = the **Strength** slider (module opacity). Do not also scale
  chroma by Strength — one control, one effect.

### 7.4 Constants live in one file

`src/lib/constants.ts` holds: percentiles, harmony offsets, anchor/no-match
thresholds, `HARMONY_SNAP`, hue LUT, chroma curve, luminance nudge range,
fall-off range, darktable slider ranges, skin-hue band. **No heuristic number
appears inline anywhere else.**

## 8. The darktable guide (`lib/guide.ts`)

Pure function `buildGuide(grade, context) → GuideSection[]` rendered as an
ordered list, plus a plain-text serialization for the Copy button.

### 8.1 Sections, in order

1. **Before you start** — enable `color balance rgb`; set the **white
   fulcrum** with the picker (brightness normalization); note JPEG input is
   display-referred.
2. **Masks tab** — grey fulcrum, shadows fall-off, highlights fall-off
   (values from §7.2–7.3).
3. **4 ways tab** — shadows lift, power (midtones), highlights gain, each with
   hue °, chroma %, luminance %. Add the midtone-bleed caveat (§2.1) next to
   the power row.
4. **Opacity** — module opacity (Strength).
5. **Optional: per-hue refinement** — see §8.5.
6. **Advanced: isolating midtones** — second instance + parametric
   luminance mask, described in 2–3 sentences, no numbers.
7. **Footer** — "Suggested starting point — fine-tune by eye."

### 8.2 Presentation

- Also show the three zone swatches (with hex), the chosen harmony and its
  ideal hues, so the user sees *why* the numbers are what they are.
- Every numeric field is an **integer** unless the darktable slider requires a
  decimal; clamp to range before display; never emit out-of-range numbers.

### 8.3 Uncalibrated state

While `DT_HUE_LUT` / `DT_CHROMA_CURVE` are placeholders, prepend a clear
notice that hue/chroma conversion is approximate. Remove this branch only
after Phase 0 calibration lands.

### 8.4 Skin-tone caution

If any zone's final hue falls in the skin band (`SKIN_HUE_MIN..SKIN_HUE_MAX`,
~10°–40°) with moderate-to-high chroma, add one line to the guide advising a
drawn/parametric mask on the module to exclude skin. Advice text only — no
pixel-level protection, no preview dampening.

### 8.5 Per-hue refinement (`color zones`, advice only)

For each picked color whose `|delta|` exceeds `REFINE_MIN_DELTA_DEG`, emit a
sentence such as: *"In `color zones`, select the hue range around ~X° (name)
and shift its hue toward ~Y°."* No chroma/brightness numbers, no promise of
exact values — `color zones` is edited via curves, not typed numbers. Cap at
`REFINE_MAX_ITEMS` lines. The whole section is omitted when nothing exceeds
the threshold.

## 9. UI/UX conventions

- **Native elements over custom widgets**: file input, `<select>` for the
  auto method, radio `<fieldset>` for harmony, `<input type="range">` for
  Strength/Softness, `<input type="checkbox">` for Tonal correction, `<button>`
  for Copy/theme. No custom dropdowns/sliders/tabs.
- **Harmony radio group**: each `<label>` wraps a real radio, a small
  hue-wheel thumbnail (`src/images/{scheme}.png` or inline SVG) and the name.
  Selection state via `:checked` / `:has()`, not JS-driven classes.
- **Canvas picker**: touch-friendly; use pointer events; show a small
  crosshair/loupe at the sample point; map pointer coordinates through the
  canvas's CSS-to-intrinsic scale so picks land where the user clicked.
- **Single stylesheet, one plain state object**
  (`{ colors, colorMethod, scheme, strength, softness, tonalCorrection,
  analysis }`), small render functions per section. No CSS framework,
  component framework, or state library.
- **Responsive**: usable on mobile; the picker and guide stack in one column
  under 700 px; `main` capped at `80vw`.

### 9.1 Theme — monochrome, dark + light

Grayscale palette as CSS custom properties; **color appears only in the
swatches and the uploaded image**. Default follows `prefers-color-scheme`; a
native `<button>` toggles `data-theme` on `<html>` and persists to
`localStorage` under `gamut-grade-theme`. Apply a saved choice before first
paint to avoid a flash; if none is saved, leave the attribute unset so the
media query governs. Text contrast against `--bg` must meet WCAG AA (4.5:1) in
both palettes.

```css
:root { --bg:#111; --surface:#1c1c1c; --border:#333; --text:#f2f2f2;
        --text-dim:#999; --accent:#fff; }
@media (prefers-color-scheme: light) {
  :root { --bg:#fafafa; --surface:#f0f0f0; --border:#ccc; --text:#111;
          --text-dim:#555; --accent:#000; }
}
:root[data-theme="dark"]  { --bg:#111; --surface:#1c1c1c; --border:#333;
  --text:#f2f2f2; --text-dim:#999; --accent:#fff; }
:root[data-theme="light"] { --bg:#fafafa; --surface:#f0f0f0; --border:#ccc;
  --text:#111; --text-dim:#555; --accent:#000; }
```

Image framing: dark mat (`--surface`, 8 px padding) with a 3 px `--accent`
border around the canvas; swatches use the same border at 1–2 px.

## 10. File structure

```
src/
  lib/
    colorMath.ts        # RGB<->HSL (culori), shortestAngle, circularHueMean/Distance, srgbToLinear
    histogram.ts        # luminance percentiles, per-zone dominant color (quantize)
    kmeans.ts           # seeded k=3 clustering (ml-kmeans)
    harmony.ts          # templates, anchor selection, best-match scoring, hue snapping
    zones.ts            # lightness sort, tercile grouping, zone color derivation
    darktableMap.ts     # HSL -> darktable units, fulcrum, fall-off, opacity
    guide.ts            # buildGuide() + plain-text serializer
    colorName.ts        # approximate color names for swatches
    constants.ts        # ALL tunable numbers (see §7.4)
  workers/
    analyze.worker.ts   # downscale, thresholds, histogram/k-means off main thread
  ui/
    upload.ts
    canvas-picker.ts    # sampling (5x5 average), crosshair, pointer handling
    tray.ts             # swatch tray: add/remove/re-pick, badges
    harmony-select.ts   # five-way radio group + best-match highlight
    controls.ts         # method select, Strength/Softness, Tonal correction
    guide-panel.ts      # renders guide, Copy button
    theme.ts
  images/
    icon.png
    {monochromatic,analogous,complementary,split-complementary,triad}.png
  main.ts               # wiring, state object, debounced recompute, applies saved theme
  style.css
tests/
  colorMath.test.ts  histogram.test.ts  kmeans.test.ts  harmony.test.ts
  zones.test.ts  darktableMap.test.ts  guide.test.ts
index.html
vite.config.ts
```

## 11. Conventions

- All color/harmony/mapping math is **pure** and unit-testable without DOM or
  canvas — pass in pixel arrays / hue arrays, not `Image` objects.
- **Determinism**: same image + same method + same inputs ⇒ same output. Seed
  k-means; no `Math.random()` in the pipeline.
- Keep `{h, s, l}` internally; convert at the darktable boundary only.
- Hue math always goes through `shortestAngle` / circular helpers; never
  subtract hues directly.
- When `package.json` is created, `"name"` must be `gamut-grade`, matching the
  repo name.

## 12. Testing

- RGB → HSL → RGB round-trip within rounding tolerance.
- Hue wraparound: anchor 350° + Analogous (+30) → 20°, never 380°.
- **Each scheme**: anchor 0° produces exactly the §6.3 ideal hues
  (Monochromatic `[0]`, Analogous `[330,0,30]`, Complementary `[0,180]`,
  Split Complementary `[0,150,210]`, Triad `[0,120,240]`).
- Best-match: synthetic hue sets built from each template (with small noise)
  are scored back to that scheme; random scattered hues return "no strong
  match".
- Histogram and K-Means return the same `{shadow, mid, highlight}` shape;
  K-Means is deterministic across runs.
- Percentile thresholds on low-key and high-key synthetic images shift as
  expected.
- `srgbToLinear` against known values; fulcrum clamps to range.
- Hue LUT interpolation incl. wraparound; every darktable value stays within
  `DT_RANGES` under extreme inputs.
- Guide: all sections present in order, field names stable, uncalibrated
  notice shown iff LUT is identity, skin-caution line appears only in the skin
  band, `color zones` lines respect `REFINE_MIN_DELTA_DEG`.

## 13. Milestones

0. **Phase 0 — calibration spike (blocks §7).** In darktable 5.6, on a neutral
   gray ramp, apply known hue/chroma/luminance values in the 4 ways groups and
   measure the resulting colors; confirm real slider ranges, the white/grey
   fulcrum behavior, and the fall-off ranges. Fill `DT_HUE_LUT`,
   `DT_CHROMA_CURVE`, `DT_RANGES`. Record findings in `docs/calibration.md`.
1. **Core**: upload, canvas, manual picker, tray, color math, tests.
2. **Auto extraction**: worker, thresholds, Histogram + K-Means, method select.
3. **Harmony**: five schemes, anchor selection, best-match suggestion, zone
   assignment.
4. **darktable mapping + guide**: `darktableMap.ts`, `guide.ts`, guide panel,
   Copy, skin caution, `color zones` advice.
5. **Polish + deploy**: theme, mobile touch, a11y/contrast, GitHub Pages.
6. **Optional later**: approximate before/after preview on the canvas, clearly
   labeled approximate.

Milestones 1–3 can proceed with identity hue/chroma conversion, but the app
must not be presented as ready until Phase 0 is done.

## 14. Commands

```
npm install       # install deps
npm run dev       # local dev server
npm test          # vitest
npm run build     # production build -> dist/
```

## 15. Deployment (GitHub Pages)

- Project page at `https://<user>.github.io/gamut-grade/`.
- `vite.config.ts` must set `base: "/gamut-grade/"` for production (may read
  from an env var with a `/` default for local dev, but the production value is
  fixed and must match the repo name exactly, case-sensitive).
- Reference assets through Vite imports or relative paths — never hardcoded
  absolute paths like `/image.png`, which break under the `base` prefix.
- The app has no router, so no SPA `404.html` fallback is needed; flag it if
  routing is ever added.

```yaml
# .github/workflows/deploy.yml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: "pages"
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "npm"
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

One-time setup: Settings → Pages → Source → **GitHub Actions**. A blank page
after deploy almost always means `base` doesn't match the repo name.

## 16. Do not

- Do not send the photo, pixels, or derived colors to any server or
  third-party service.
- Do not hardcode heuristic constants outside `constants.ts`.
- Do not present outputs as exact or verified — always "suggested starting
  point".
- Do not emit HSL values as darktable values; always convert via
  `darktableMap.ts`.
- Do not implement harmony schemes as mutually exclusive rendering modes; they
  only generate hues for the shared three-zone pipeline.
- Do not invent per-zone Blending/Balance or a numeric per-hue table for
  darktable; those controls don't exist in `color balance rgb`.
- Do not attempt `.dtstyle`/XMP export.
- Do not add a framework, state library, or extra dependencies "to improve"
  the stack without discussing first.
- Do not let `vite.config.ts`'s `base` drift from the repo name.

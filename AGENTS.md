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
- Nikon NX Studio output. Lightroom Classic guide output is an approved,
  not-yet-implemented extension (see §17); Lightroom cloud/mobile instructions
  and Lightroom preset/XMP export remain out of scope.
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
5. **Lightroom Classic guide output (planned)**: add the output selector,
   separate Lightroom mapping and guide, tests, and calibration notes described
   in §17. This is not implemented yet; darktable remains the only output until
   this milestone lands.
6. **Polish + deploy**: theme, mobile touch, a11y/contrast, GitHub Pages.
7. **Optional later**: approximate before/after preview on the canvas, clearly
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

## 17. Planned — Lightroom Classic guide output

**Status: approved plan, not implemented.** Until this milestone is completed,
the app remains darktable-only and the existing darktable behavior is the
baseline that must not regress. This section authorizes Lightroom Classic
**guide text only**; it does not authorize Lightroom cloud/mobile instructions,
presets, XMP/sidecar export, or pixel-accurate Lightroom emulation.

### 17.1 Output selection and state

Add a target-specific output option while keeping **darktable 5.6 as the
default**:

```ts
type GuideTarget = "darktable" | "lightroom";

// Add to AppState:
guideTarget: GuideTarget; // initial value: "darktable"
```

- Add a native `<select>` labeled **Guide output** at the top of the existing
  Guide section, with options **darktable 5.6** and **Lightroom Classic**.
- Use the existing single state object and debounced guide re-render. Do not add
  a route, tab, modal, state library, or custom dropdown.
- Changing the output target only re-derives and re-renders the guide and Copy
  text. It must **not** re-run the worker, re-read the image, change the tray,
  or change the selected harmony.
- Preserve colors, harmony, Strength, Softness, and Tonal correction when
  switching targets.

### 17.2 Separate Lightroom model and modules

Do not reuse `DtGrade` or pass darktable values into a Lightroom guide. Add:

```ts
type LrZoneValues = {
  hue: number;         // degrees, Lightroom Classic Color Grading
  saturation: number;  // %, Lightroom Classic Color Grading
  luminance: number;   // %, Lightroom Classic Color Grading
};

type LrGrade = {
  zones: Record<Zone, LrZoneValues>;
  blending: number;    // global, %
  balance: number;     // global, %
};
```

Planned new files:

- `src/lib/lightroomMap.ts` — pure HSL/analysis/slider → `LrGrade` mapping.
- `src/lib/lightroomGuide.ts` — pure `LrGrade` → `GuideSection[]` builder.
- `tests/lightroomMap.test.ts` and `tests/lightroomGuide.test.ts`.
- `docs/lightroom-calibration.md` — verified UI ranges, mapping rationale, and
  calibration status/findings.

Reuse the existing `GuideSection` shape, plain-text serializer, Copy button and
clipboard fallback, zone-swatch preamble, and harmony explanation. Shared guide
helpers may be extracted into a neutral module, but preserve the existing
`guide.ts` public API and darktable output unless a deliberate compatibility
change is documented.

The worker request/result types, `AnalysisResult`, the analysis fallback's
`shadowT`/`highlightT` shape, histogram, and K-Means code stay unchanged.
Lightroom mapping consumes the same zone colors and analysis thresholds as the
darktable path. No new dependency is needed.

### 17.3 Lightroom Classic mapping

Add Lightroom-specific ranges, curves, and heuristic constants to
`constants.ts`; do not inline their multipliers, offsets, thresholds, or limits
in mapping/UI code. Planned real-control ranges are:

- Hue: `0..360` degrees (0 and 360 are the same wheel position).
- Saturation: `0..100` %.
- Luminance: `−100..100` %.
- Blending: `0..100` %, global.
- Balance: `−100..100` %, global.

Confirm these ranges against the target Lightroom Classic UI and record them in
`docs/lightroom-calibration.md` before treating them as verified.

Map values as follows:

1. **Zones** — internal shadow/midtone/highlight zone colors map to Lightroom
   Classic Color Grading's **Shadows**, **Midtones**, and **Highlights**
   controls. Lightroom has a dedicated Midtones control, so do not copy the
   darktable Power caveat.
2. **Hue** — use a separate `LR_HUE_LUT` and normalize circularly to `[0, 360)`.
   It may ship as an identity placeholder initially, but must have a
   `TODO(calibration)` marker and a visible approximate/uncalibrated notice.
   Never run Lightroom output through `DT_HUE_LUT` or clamp it to darktable's
   `−180..180` range.
3. **Saturation** — convert HSL saturation through a separate
   `LR_SATURATION_CURVE`, then apply Strength once:

   ```
   saturation = clamp(
     lrSaturation(zoneColor.s) × (strength / 100),
     LR_RANGES.saturation
   )
   ```

   The initial curve may be identity only while explicitly labeled approximate.
4. **Luminance** — default to `0`. When Tonal correction is enabled, calculate a
   conservative target-specific nudge toward the zone's expected tonal range,
   then apply the same Strength factor once:

   ```
   luminance = clamp(
     lrLuminanceNudge(zone, zoneColor, tonalCorrection) × (strength / 100),
     LR_RANGES.luminance
   )
   ```

   Keep the initial nudge within dedicated `LR_LUMINANCE_NUDGE_MIN..MAX`
   constants (conservatively around ±20), independently of darktable's ranges.
5. **Softness → Blending** — map Softness directly to global Blending and clamp
   to `LR_RANGES.blending`. Do not invent per-zone Blending values or emit
   darktable fall-offs.
6. **Thresholds → Balance** — use the same analysis midpoint as the darktable
   path, but do not reuse the sRGB-to-linear grey-fulcrum conversion:

   ```
   midpoint = (shadowT + highlightT) / 2              // 0–255
   balance  = clamp(
     (midpoint / 255 − LR_BALANCE_NEUTRAL) × LR_BALANCE_SCALE,
     LR_RANGES.balance
   )
   ```

   The initial documented heuristic uses `LR_BALANCE_NEUTRAL = 0.5` and
   `LR_BALANCE_SCALE = 200`: darker image midpoints produce negative Balance,
   brighter midpoints positive Balance, and a display-midpoint produces about
   zero. Keep these as named constants so calibration can replace them.
7. **Strength** — Lightroom Classic Color Grading has no module-opacity
   equivalent. Strength is therefore baked into Saturation and any nonzero
   tonal-correction Luminance as specified above. Do not add a separate opacity
   field or scale the values a second time in the guide/UI.

All mapping functions remain pure and deterministic. Clamp at the mapping
boundary and again before display where the existing guide pattern does so;
round only for display. `LR_IS_CALIBRATED` must be independent of darktable's
`IS_CALIBRATED`.

### 17.4 Lightroom guide content and omissions

Build a Lightroom-specific ordered guide with this main flow:

1. **Before you start** — open Lightroom Classic, enter **Develop**, and open
   **Color Grading**. Include the shared swatches/harmony preamble and the
   approximate/uncalibrated notice while required.
2. **Color Grading** — Shadows, Midtones, and Highlights, each with Hue °,
   Saturation %, and Luminance %. Values already include Strength.
3. **Blending and Balance** — the two global values from §17.3.
4. **Lightroom differences** — briefly explain that Strength is already applied
   and that Lightroom has no direct equivalents for the darktable fulcrums,
   fall-offs, or module opacity.
5. **Footer** — exactly "Suggested starting point — fine-tune by eye."

Do not emit empty placeholder sections. In particular, do **not** copy these
darktable-only instructions into the Lightroom guide:

- `color balance rgb`, white fulcrum, or grey fulcrum setup;
- shadows/highlights fall-offs or module opacity;
- Power/midtone-bleed warnings;
- second module instances or parametric luminance masks;
- numeric `color zones` refinement sentences.

Do not silently pretend unsupported conversions are exact. The Lightroom guide
and UI note must make the Strength treatment and omitted darktable-only steps
clear without presenting Balance/Blending as pixel-equivalent replacements.

For skin tones, use the final Lightroom hue and a Lightroom-specific saturation
threshold constant, not `SKIN_CHROMA_MODERATE`. Advice must acknowledge that
Color Grading is global and cannot be masked directly. Suggest reducing the
relevant Saturation or using a masked local adjustment to correct skin by eye;
do not claim that a drawn/parametric mask can exclude skin from the global
Color Grading panel.

Every numeric field remains an integer unless the verified Lightroom control
requires a decimal. Keep all values within their target ranges and retain the
"suggested starting point" wording in HTML and copied plain text.

### 17.5 Integration boundaries

- Branch in `guide-panel.ts` after the shared zone assignment/harmony step:
  darktable uses `mapToDtGrade` + `buildGuide`; Lightroom uses
  `mapToLrGrade` + the Lightroom guide builder.
- Keep target-specific context assembly separate. The current darktable skin
  check, chroma fields, and `color zones` refinement builder must not receive an
  `LrGrade` or be reused merely because both outputs contain hues.
- Reuse the common section renderer and serializer so Copy and its textarea
  fallback always contain the currently selected target's guide.
- Update the Strength help text or guide note so users understand its
  target-specific behavior; leave the darktable Strength → opacity behavior
  unchanged.
- Keep the Guide section's existing gating and responsive/native-control
  conventions. The selector must remain keyboard accessible and usable on
  mobile.

### 17.6 Tests and acceptance checks

Add pure unit/property coverage for Lightroom and retain every existing
darktable test as regression coverage:

- Hue normalization/wraparound, including values near `0/360`, and no
  darktable-range leakage.
- Saturation and Luminance at Strength `0`, `50`, and `100`; Strength is applied
  exactly once; Luminance is zero when Tonal correction is off.
- Blending tracks Softness; Balance responds correctly to low-key, midpoint,
  and high-key thresholds; extreme inputs clamp to every Lightroom range.
- Lightroom guide section order, stable labels, integer/unit formatting,
  swatches/harmony preamble, approximate notice, and exact footer.
- Lightroom HTML and copied text contain Color Grading, Shadows, Midtones,
  Highlights, Blending, and Balance, and provide no darktable-only setup or
  value steps for its module, fulcrums, fall-offs, opacity, Power, second
  instances, or `color zones`. The explicit Lightroom differences note may name
  unsupported controls when explaining their omission.
- Skin-tone wording appears only under the intended Lightroom conditions and
  never claims the global Color Grading panel can be masked.
- Existing darktable mapping and guide snapshots/assertions remain unchanged.

Manual acceptance checks:

1. A fresh session still defaults to darktable and produces the same guide as
   before for identical inputs.
2. Switching to Lightroom Classic preserves all current inputs, updates the
   visible guide and Copy text, and causes no worker analysis request.
3. Switching back restores the darktable guide without changing settings.
4. Clipboard success and manual-copy fallback both copy only the selected
   target's guide.
5. `npm test` and `npm run build` pass.

When the feature is implemented, revise the darktable-only wording and planned
file/data-model lists elsewhere in this document, remove the "not implemented"
status, and keep `docs/lightroom-calibration.md` accurate. Do not claim either
target is calibrated or exact until its corresponding calibration work is
actually complete.

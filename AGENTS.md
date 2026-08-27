# AGENTS.md — Gamut Grade

Guidance for AI coding agents (and humans) working on this repo.

## What this app does

Browser-based, client-side-only photo color grading tool. User uploads a JPEG,
the app extracts 3 zone colors (shadow/mid/highlight) via a user-selectable
method (Histogram or K-Means), suggests or lets the user pick a color-harmony
preset, and outputs two numeric tables formatted for manual entry into
**Nikon NX Studio**: an 8-channel **Color Blender** table (Red/Orange/Yellow/
Green/Cyan/Blue/Purple/Magenta) and the 3-zone **Color Grading** table
(Flexible Color tool). A draggable before/after **Compare** view shows the
graded result against the original.

No backend. No user accounts. No image upload to a server — all processing
happens in the browser via Canvas API.

## Tech stack

- **Vanilla JS + Vite** — no framework. Keep it that way; don't introduce
  React/Vue without discussing first.
- Canvas 2D API for pixel extraction and live preview rendering.
- Web Worker for histogram/dominant-color computation so the main thread and
  preview stay responsive on large images.
- No backend, no database, no external API calls at runtime.
- **`quantize`** — median-cut color quantization, used for histogram-mode
  per-zone dominant color (`histogram.js`'s `dominantColor`).
- **`ml-kmeans`** — k-means clustering, used for the k-means whole-image
  zone-color extraction (`kmeans.js`'s `kMeansZoneColors`).
- **`culori`** — production RGB↔HSL conversion (`color-convert.js`'s
  `rgbToHsl`/`hslToRgb`). `circularHueDistance`/`circularHueMean` stay
  hand-rolled — culori has no circular-hue-aware equivalent.

## Core pipeline

1. **Load**: user selects a JPEG → drawn to an offscreen canvas.
2. **Downscale**: resize to ~150–200px on the long edge before analysis
   (analysis only — full-res image is kept separately for the live preview
   render).
3. **Thresholds (always computed, independent of color method)**: compute
   per-pixel luminance, derive **percentile-based thresholds**: the
   shadow/mid boundary sits at the 33rd percentile and the mid/highlight
   boundary at the 66th percentile of the image's own luminance histogram.
   This adapts correctly to low-key and high-key exposures, unlike fixed
   cutoffs. Percentile values are config, not hardcoded magic numbers.
   These thresholds (`shadowT`/`highlightT`) feed **Balance** (step 6) and
   the live preview/compare's luminance-based zone blending — they do
   **not** gate which pixels contribute to which zone color (see step 4).
4. **Zone color extraction — user-selectable method** (`colorMethod`:
   `'histogram'` | `'kmeans'`, a `<select>` in the "Color selection method"
   section):
   - **Histogram** (default): bucket pixels into shadow/mid/highlight using
     the step-3 thresholds, then histogram-mode dominant color per bucket
     (`histogram.js`'s `dominantColor`) — median-cut quantizes each
     bucket's RGB pixels (`quantize`) into a small palette and takes the
     most-represented color.
   - **K-Means**: run k=3 clustering (`ml-kmeans`) over *all* analysis
     pixels' RGB values directly (`kmeans.js`'s `kMeansZoneColors`) — no
     luminance bucketing involved. Resulting 3 centroids are converted to
     HSL, sorted by luminance ascending, and labeled shadow/mid/highlight
     by rank.
   - Both paths return the same `{shadow, mid, highlight}` shape, so
     everything downstream (harmony matching, preview, exports, Color
     Blender) is unaware of which method produced it.
5. **Preset matching**: convert zone colors to HSL, score against 5 harmony
   templates (Monochromatic, Analogous, Complementary, Split Complementary,
   Triad) by circular hue distance. Surface best match; if error exceeds
   threshold, don't force a suggestion — show "no strong match" and let user
   pick manually.
6. **Grading output**: convert final zone colors (post preset adjustment) to
   NX Studio's Flexible Color field set:
   - `Hue` (0–359) per zone
   - `Chroma` (0–100) per zone — from HSL saturation
   - `Brightness` (-100 to 100) per zone — default 0 unless tonal correction
     is explicitly enabled (keep separate from pure color-harmony logic)
   - `Blending` (0–100) — global, maps to the app's intensity control
   - `Balance` (-100 to 100) — global, derived from where the shadow/mid/
     highlight bucket thresholds sit relative to midpoint. Formula: given
     the percentile-derived thresholds `shadowT` (33rd pct) and `highlightT`
     (66th pct), `midpoint = (shadowT + highlightT) / 2`, then
     `Balance = clamp(((midpoint - 127.5) / 127.5) * 100, -100, 100)`. A
     midpoint below 127.5 (thresholds skewed toward shadows) yields negative
     Balance; above yields positive.
7. **Color Blender output** (`lib/color-blender.js`): a second, independent
   output table — NX Studio's 8-channel tool (Red/Orange/Yellow/Green/Cyan/
   Blue/Purple/Magenta), each with the same `Hue`/`Chroma`/`Brightness`
   fields as Color Grading. Derived via a **hue-proximity formula**, a pure
   function over the post-preset zone colors (no pixel data): for each of
   the 8 fixed channel hues (0/30/60/120/180/240/270/300°), find the
   nearest zone by circular hue distance, compute
   `weight = max(0, 1 - distance / 60) * (blending / 100)` (falls to zero
   past 60° hue distance), then nudge that channel's hue toward the zone's
   hue by `weight` (via `circularHueMean`), and set chroma/brightness to
   the zone's values scaled by `weight`. Channels far from every zone hue
   stay unchanged (their own base hue, 0 chroma, 0 brightness).
8. **Live preview / Compare**: apply the graded zone colors to the full-res
   image on canvas (per-zone tint blended by luminance mask) and render it
   alongside the untouched original in a draggable before/after view, so
   the user sees the result before typing numbers into NX Studio.

## Harmony presets vs. split toning — don't conflate these

Split toning (independent color per shadow/mid/highlight zone) is the
**constant delivery mechanism** — it's how every preset gets applied, because
it's what NX Studio's Flexible Color tool does natively. The 5 harmony
presets are **rules for the hue relationship between the 3 zone colors**, not
alternative techniques. Don't implement them as mutually exclusive rendering
modes; implement them as different hue-generation math feeding the same
3-zone split-tone pipeline.

## UI/UX — lightweight, minimal, monochrome

Deliberate constraints, not defaults — don't add a framework or extra
libraries to "improve" this without discussing first.

- **Single scrolling page, top-to-bottom flow, with a two-column band for
  the preset/adjustments/compare steps.** No routes, no modals, no tabs.
  Order: upload → color selection method (+ zone swatches) → [left column:
  preset selector, then adjustments (blending/balance sliders + skin
  protection toggle, one condensed block) | right column: compare
  (before/after slider)] → output (Color Blender + Color Grading tables).
  The two-column band is a CSS grid (`.layout-row` / `.layout-col` in
  `style.css`) that collapses to a single column under 700px. `main` is
  capped at `80vw` (not a fixed px width) so the layout scales with the
  viewport.
- **Native HTML elements over custom widgets**: `<input type="file">` for
  upload, `<select>` for color-method choice, a `<fieldset>`/radio group
  for preset choice (each `<label>` wraps a real `<input type="radio">`
  plus a thumbnail `<img>` from `src/images/{preset}.png` and the preset
  name — selection state comes from the native `:checked` pseudo-class via
  `:has()`, not JS-driven classes), `<input type="range">` for
  Blending/Balance and the compare-slider divider, `<input
  type="checkbox">` for the skin protection toggle, `<table>` for the
  output values. Don't build custom dropdown/slider/tab/radio components —
  native elements are accessible and need near-zero CSS. The compare
  before/after divider is a real `<input type="range">` styled as a
  full-image overlay with a transparent track and a visible line thumb —
  not a hand-rolled pointer-drag component.
- **Compare canvases stay pixel-identical in size.** `#compare-original`
  and `#compare-output` are both `position: absolute`, sized to
  `calc(100% - 16px)` of `.compare-frame`, whose `aspect-ratio` is set from
  the uploaded image's real dimensions in `compare-slider.js`'s
  `paintCompare()` when the original is painted. This avoids each canvas
  computing its own display size from its own intrinsic width/height
  (which drifted in an earlier version and produced mismatched heights
  between the two panes).
- **No CSS framework, no component framework, no state-management library.**
  One stylesheet, one plain JS state object (`{zoneColors, thresholds,
  colorMethod, preset, blending, balance, skinProtection}`), small render
  functions per output (compare canvases, Color Blender table, Color
  Grading table). This is intentional — keep it this way.
- **Recompute on change, debounced (~100ms), no "Generate" button.** Output
  tables stay visible at all times once an image is loaded. Changing
  `colorMethod` re-runs the full worker analysis (color extraction itself
  changes); changing preset/blending/balance/skinProtection only re-derives
  from the already-extracted zone colors.
- **No onboarding/tutorial UI** — the linear layout is the instructions.
- **Adjustments block stays visually condensed**: both sliders and the
  skin-protection checkbox live in one `flex-wrap` container
  (`.adjustments-row`) so the block reads as a single inline row or wraps
  to at most 2 lines, rather than one full-width row per control. The
  preset radio group sits in its own `.preset-options` fieldset directly
  above it (same left column), not inside `.adjustments-row`.

### Skin tone protection

Portraits risk turning skin orange/green under aggressive split-toning.
Protection is **preview-only**: it never touches the exported NX Studio
`Hue`/`Chroma`/`Brightness` numbers — those stay exactly what the harmony
math + user's Blending/Balance produce. It only dampens how strongly the
tint renders in the live-preview canvas, so the user isn't misled by a
preview that looks worse than what they'll actually see after manually
tuning in NX Studio.

- **Detection**: pixels/regions whose hue falls in the skin-tone band
  (~10°–40°) with moderate-to-high saturation and mid luminance, computed
  via `rgbToHsl` directly on preview pixels — there's no shared
  chroma-weighting machinery to reuse (Core pipeline step 4's dominant-color
  extraction is plain-RGB quantize/k-means, not hue-weighted).
- **Effect when enabled**: reduce live-preview/compare tint strength
  specifically over skin-hue pixels/regions. Global Blending/Balance and
  the exported numbers (both Color Blender and Color Grading) are
  unaffected.
- **User control**: a native `<input type="checkbox">` toggle (see UI/UX
  conventions above), inside the same `.adjustments-row` block as the
  blending/balance sliders. State lives in the same plain state object as
  `skinProtection: boolean`.
- **Code**: dampening logic in `ui/canvas-preview.js` (it's a rendering
  concern), toggle control in `ui/controls.js`.

### Theme — monochrome, dark + light variants

Grayscale palette as CSS custom properties, no hue anywhere in the UI chrome.
Color must appear *only* in the extracted zone swatches and the live preview
image — that's the entire reason for going monochrome, so those elements are
the only things that pop.

Both a dark and a light monochrome palette are supported. Default follows the
OS/browser preference (`prefers-color-scheme`); the user can override that
with an explicit toggle, and the override persists across visits.

```css
:root {
  /* dark palette — also the fallback default */
  --bg:        #111111;
  --surface:   #1c1c1c;
  --border:    #333333;
  --text:      #f2f2f2;
  --text-dim:  #999999;
  --accent:    #ffffff;   /* used sparingly: focus states, active preset, image border */
}

@media (prefers-color-scheme: light) {
  :root {
    --bg:        #fafafa;
    --surface:   #f0f0f0;
    --border:    #cccccc;
    --text:      #111111;
    --text-dim:  #555555;
    --accent:    #000000;
  }
}

/* explicit user override via the theme toggle, set as an attribute on <html> */
:root[data-theme="dark"] {
  --bg: #111111; --surface: #1c1c1c; --border: #333333;
  --text: #f2f2f2; --text-dim: #999999; --accent: #ffffff;
}
:root[data-theme="light"] {
  --bg: #fafafa; --surface: #f0f0f0; --border: #cccccc;
  --text: #111111; --text-dim: #555555; --accent: #000000;
}
```

- **Mechanism**: a native `<button>` toggle (per the "native elements over
  custom widgets" rule below) flips `data-theme` on `<html>` between
  `"light"` and `"dark"` and saves the choice to `localStorage` under the
  key `gamut-grade-theme`. On load, if a saved choice exists, apply it as
  the `data-theme` attribute immediately (before first paint, to avoid a
  flash); if none exists, leave the attribute unset so the
  `prefers-color-scheme` media query governs — this is what makes "system"
  the default. No third "system" toggle state is needed: system is simply
  "no override chosen yet."
- System font stack only (`system-ui, sans-serif`), no webfont loading.
- Check text contrast against `--bg` meets at least 4.5:1 (WCAG AA) in
  **both** the dark and light palettes.

### Output format — NX Studio vs Lightroom

The Output section's numbers are the same regardless of format — only the
labels change. A `.preset-options`-style radio group (see "Harmony preset")
in its own "Output format" step, right before "Output", lets the user pick
`nxstudio` or `lightroom`; **default is `lightroom`**, persisted to
`localStorage` under `gamut-grade-output-format` the same way the theme
toggle persists under `gamut-grade-theme`.

- **Color Grading table** (Shadow/Mid/Highlight + Hue/Chroma/Brightness +
  Blending/Balance): relabels cleanly 1:1 — NX Studio's Flexible Color tool
  and Lightroom's Color Grading panel share the same fields and ranges, just
  different zone names (Shadow/Mid/Highlight vs Shadows/Midtones/
  Highlights) and column names (Chroma/Brightness vs Saturation/Luminance).
  "Blending" and "Balance" are spelled the same in both apps.
- **Color Blender table** (8 channels): shown only for `nxstudio`, hidden
  entirely for `lightroom`. Lightroom's closest tool, Color Mixer, uses
  relative ±100 hue/sat/lum shifts per channel, not the absolute values this
  app computes — there's no faithful relabel, so don't try to force one.

### Image preview framing

White border + dark mat around the preview canvas, same treatment scaled
down for the three zone swatches so the framing language is consistent
across the page:

```css
.preview-frame {
  background: var(--surface);
  padding: 8px;
  display: inline-block;
}
.preview-frame canvas {
  border: 3px solid var(--accent);
  display: block;
}
```

Zone swatches use the same white border at a lighter weight (1–2px) rather
than a different treatment.

## File structure (suggested)

```
/src
  /lib
    histogram.js        # luminance thresholds, histogram-mode dominant color (via quantize)
    kmeans.js             # global k=3 clustering, alternative zone-color extraction (via ml-kmeans)
    harmony.js           # hue template matching + generation for 5 presets
    color-blender.js      # hue-proximity formula -> 8-channel Color Blender values
    nxstudio-export.js   # convert internal color state -> NX Studio field values
    color-convert.js     # RGB <-> HSL helpers (culori-backed)
  /workers
    analyze.worker.js     # runs thresholds + zone-color extraction off main thread
  /ui
    canvas-preview.js     # live preview rendering, skin-protection dampening
    compare-slider.js     # before/after compare canvases + divider wiring
    controls.js           # color-method select, preset radio group, blending/
                           # balance sliders, skin protection toggle, output
                           # tables, theme toggle
  /images
    icon.png               # favicon + header mark
    {preset}.png            # one thumbnail per harmony preset, used in the
                             # preset radio group (monochromatic, analogous,
                             # complementary, split-complementary, triad)
  main.js                 # ...also applies saved theme (data-theme) on load
index.html
vite.config.js
```

## Conventions

- Keep zone colors as `{h, s, l}` internally; convert to NX Studio's
  `{hue, chroma, brightness}` naming only at the export boundary.
- All histogram/harmony math should be pure functions, unit-testable without
  DOM or canvas (pass in pixel arrays / hue arrays, not Image objects).
- Any user-facing numeric field (Hue/Chroma/Brightness/Blending/Balance,
  including all 8 Color Blender channels) must match NX Studio's actual
  ranges exactly — see field table above. Don't invent new ranges.
- When `package.json` is created, its `"name"` must be `gamut-grade`,
  matching the repo name — the prior, now-deleted implementation on this
  repo used `"name": "color-harmony"`, a mismatch worth avoiding this time.

## Open decisions / gaps — resolve before relying on these paths

- **Skin tone protection**: design is settled (preview-only tint dampening
  in the skin-hue band, gated by a user toggle — see UI/UX section above)
  but not yet implemented.
- **XMP/Lightroom export**: actual file export remains explicitly out of
  scope — no `.xmp`/preset-file generation. What *is* implemented is a
  display-only **Output format** selector (see below): the same computed
  numbers, relabeled for either app's terminology.

Bucket thresholds, the Balance formula, the theme `localStorage` key, and
the GitHub Pages deployment target are all resolved above (Core pipeline
steps 3 & 6, Theme section, Deployment section) — not implemented yet, but
no longer open questions.

## Deployment (GitHub Pages)

- This is a GitHub Pages **project page**: `git remote` is
  `github.com/manoj-apare/gamut-grade`, a personal-username repo (not
  `manoj-apare.github.io`), so it's served at
  `https://manoj-apare.github.io/gamut-grade/`.
- `vite.config.js` must set `base: '/gamut-grade/'` for production builds.
  Fine to read it from an environment variable for local/preview flexibility
  (e.g. defaulting to `/` in dev), but the production value is fixed, not
  open.
- Static build via `vite build`, output in `dist/`.
- Use a GitHub Actions workflow that builds on push to `main` and deploys
  `dist/` to the `gh-pages` branch or via the native Pages Actions deploy.

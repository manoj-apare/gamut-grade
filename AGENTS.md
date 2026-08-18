# AGENTS.md — Gamut Grade

Guidance for AI coding agents (and humans) working on this repo.

## What this app does

Browser-based, client-side-only photo color grading tool. User uploads a JPEG,
the app extracts dominant colors from shadow/mid/highlight luminance zones via
histogram analysis, suggests or lets the user pick a color-harmony preset, and
outputs numeric grading values formatted for manual entry into **Nikon NX
Studio's Flexible Color tool** (primary target), with a live on-canvas preview.

No backend. No user accounts. No image upload to a server — all processing
happens in the browser via Canvas API.

## Tech stack

- **Vanilla JS + Vite** — no framework. Keep it that way; don't introduce
  React/Vue without discussing first.
- Canvas 2D API for pixel extraction and live preview rendering.
- Web Worker for histogram/dominant-color computation so the main thread and
  preview stay responsive on large images.
- No backend, no database, no external API calls at runtime.

## Core pipeline

1. **Load**: user selects a JPEG → drawn to an offscreen canvas.
2. **Downscale**: resize to ~150–200px on the long edge before analysis
   (analysis only — full-res image is kept separately for the live preview
   render).
3. **Bucket**: compute per-pixel luminance, split into shadow/mid/highlight
   zones. Bucket thresholds are config values, not hardcoded magic numbers
   (see Open Decisions — this may become percentile-based later).
4. **Dominant color per zone**: histogram-mode or k-means (k=1) per bucket.
   Weight by chroma; near-gray/low-saturation pixels contribute a weak hue
   signal and should be down-weighted in any hue-based logic downstream.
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
     highlight bucket thresholds sit relative to midpoint
7. **Live preview**: apply the same values to the full-res image on canvas
   (per-zone tint blended by luminance mask) so the user sees the result
   before typing numbers into NX Studio.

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

- **Single scrolling page, linear top-to-bottom flow.** No routes, no modals,
  no tabs. Order: upload → image + zone swatches → preset selector →
  blending/balance sliders → live preview → output table.
- **Native HTML elements over custom widgets**: `<input type="file">` for
  upload, `<select>` for preset choice, `<input type="range">` for
  Blending/Balance, `<table>` for the output values. Don't build custom
  dropdown/slider/tab components — native elements are accessible and need
  near-zero CSS.
- **No CSS framework, no component framework, no state-management library.**
  One stylesheet, one plain JS state object (`{zoneColors, preset, blending,
  balance}`), two render functions (preview, table). This is intentional —
  keep it this way.
- **Recompute on change, debounced (~100ms), no "Generate" button.** Output
  table stays visible at all times once an image is loaded.
- **No onboarding/tutorial UI** — the linear layout is the instructions.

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
  `"light"` and `"dark"` and saves the choice to `localStorage`. On load, if
  a saved choice exists, apply it as the `data-theme` attribute immediately
  (before first paint, to avoid a flash); if none exists, leave the
  attribute unset so the `prefers-color-scheme` media query governs — this
  is what makes "system" the default. No third "system" toggle state is
  needed: system is simply "no override chosen yet."
- System font stack only (`system-ui, sans-serif`), no webfont loading.
- Check text contrast against `--bg` meets at least 4.5:1 (WCAG AA) in
  **both** the dark and light palettes.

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
    histogram.js        # luminance bucketing, dominant color extraction
    harmony.js           # hue template matching + generation for 5 presets
    nxstudio-export.js   # convert internal color state -> NX Studio field values
    color-convert.js     # RGB <-> HSL helpers
  /workers
    analyze.worker.js     # runs histogram/dominant-color off main thread
  /ui
    canvas-preview.js     # live preview rendering
    controls.js           # preset selector, blending/balance sliders, table,
                           # theme toggle button
  main.js                 # ...also applies saved theme (data-theme) on load
index.html
vite.config.js
```

## Conventions

- Keep zone colors as `{h, s, l}` internally; convert to NX Studio's
  `{hue, chroma, brightness}` naming only at the export boundary.
- All histogram/harmony math should be pure functions, unit-testable without
  DOM or canvas (pass in pixel arrays / hue arrays, not Image objects).
- Any user-facing numeric field (Hue/Chroma/Brightness/Blending/Balance)
  must match NX Studio's actual ranges exactly — see field table above.
  Don't invent new ranges.

## Open decisions / gaps — resolve before relying on these paths

- **Bucket thresholds**: fixed luminance cutoffs (e.g. 85/170) vs.
  percentile-based split. Percentile handles low-key/high-key photos better
  but isn't implemented yet — flagged, not decided.
- **Skin tone protection**: not yet designed. Needed before this is usable
  on portraits without turning skin orange/green.
- **Balance derivation**: exact formula mapping bucket threshold position →
  NX Studio Balance value (-100 to 100) is not yet defined, just noted as
  a TODO in `nxstudio-export.js`.
- **GitHub Pages deployment type undecided** (project page vs. user/org root
  page) — this affects `vite.config.js`'s `base` path. Do not hardcode a
  `base` value; read it from an environment variable or leave as `'./'`
  (relative) until this is settled, so either deployment target works
  without a code change.
- **XMP/Lightroom export**: explicitly out of scope for now — NX Studio
  number table + live preview only. Don't add Lightroom-specific export
  code unless requested.
- **Theme `localStorage` key name**: not prescribed — left to whoever wires
  up the toggle in `main.js`/`ui/controls.js`. See UI/UX Theme section above
  for the required behavior (system default, user override, persisted).

## Deployment (GitHub Pages)

- Static build via `vite build`, output in `dist/`.
- Use a GitHub Actions workflow that builds on push to `main` and deploys
  `dist/` to the `gh-pages` branch or via the native Pages Actions deploy.
- `vite.config.js` `base` must match whichever deployment type is chosen
  (see Open Decisions above) — do not assume `/` if this repo is a project
  page under a username.github.io account.

# AGENTS.md — Color Harmony → NX Studio Flexible Color Assistant

## 1. Project Overview

A single-purpose web app that helps photographers turn a photo's own colors into
a Nikon NX Studio "Flexible Color" recipe. The user uploads a JPEG, samples at
least 3 colors from it, picks a harmony scheme, and the app outputs concrete
slider values for **Color Blender** and **Color Grading** that a human can type
directly into NX Studio.

The app does not talk to NX Studio, does not read/write `.ncp`/`.nxst` files,
and does not call any external API for color math — it is a self-contained
calculator with a canvas-based color picker.

## 2. Architecture

These weren't specified in the request, so pick sensible defaults below.
Flag to the user if any of these are wrong before deep implementation:

- **Platform**: client-side web app (React + Vite + TypeScript). Runs entirely
  in-browser — no backend, no image upload to a server. This is both simpler
  and keeps the user's photo private.
- **Color math library**: use a small, well-tested library `colord` for RGB↔HSL
  conversion rather than hand-rolled math hue-wheel edge cases (0°/360° wraparound)
  are an easy source of bugs.
- **Max colors**: minimum 3, cap at 5 (more than that makes the shadow/mid/
  highlight bucketing in §6 ambiguous).
- **Nikon channel hue centers**: NX Studio's exact internal LUT for the 8
  Color Blender channels isn't public. §5 below defines approximate centers
  based on standard 8-way HSL color wheels (Lightroom-style). Treat these as
  a **tunable heuristic**, not ground truth — keep them in one constants file
  so they're easy to recalibrate against real NX Studio output later.

## 3. User Flow (functional spec)

1. **Upload**: accept `.jpg`/`.jpeg` only; reject other formats with a clear
   error. Render the image on a `<canvas>`.
2. **Pick colors**: user clicks/taps points on the canvas. Each click samples
   the pixel (average a small neighborhood, e.g. 5×5, to avoid single-pixel
   noise from JPEG compression artifacts) and adds a swatch to a color tray.
   - Require minimum 3 picks before the next step unlocks.
   - Let the user remove/re-pick a swatch.
   - Show each swatch's hex value and approximate name (e.g. "Warm Orange").
3. **Choose harmonizer**: radio selection between exactly these three:
   - `Triadic Scheme`
   - `Complementary Scheme`
   - `Analogous Scheme`
4. **Generate output**: compute and display the Color Blender + Color Grading
   block (see §7 for exact schema). Include a "Copy" button since the user
   will be manually re-entering these into NX Studio.

## 4. Core Data Model

```ts
type RGB = { r: number; g: number; b: number };
type HSL = { h: number; s: number; l: number }; // h: 0-359, s/l: 0-100

type PickedColor = {
  id: string;
  rgb: RGB;
  hex: string;
  hsl: HSL;
};

type HarmonyScheme = "triadic" | "complementary" | "analogous";

type ColorBlenderChannel = {
  channel: "Red" | "Orange" | "Yellow" | "Green" | "Cyan" | "Blue" | "Purple" | "Magenta";
  hue: number;        // -100 to 100
  chroma: number;     // -100 to 100
  brightness: number; // -100 to 100
};

type ColorGradingBand = {
  band: "Highlights" | "Midtone" | "Shadows";
  hue: number;        // 0 to 359
  chroma: number;     // 0 to 100
  brightness: number; // -100 to 100
  blending: number;   // 0 to 100
  balance: number;    // -100 to 100
};
```

## 5. Algorithm — Color Blender (per-channel hue/chroma/brightness)

**Step 1 — anchor selection.** Of the picked colors, treat the one with the
highest saturation as the "anchor" (the dominant/most vivid color driving the
grade). If there's a tie, use the first picked.

**Step 2 — ideal target hues from the scheme**, relative to the anchor's hue `A`:

| Scheme | Ideal hues |
|---|---|
| Triadic | `A`, `A + 120`, `A + 240` |
| Complementary | `A`, `A + 180` |
| Analogous | `A - 30`, `A`, `A + 30` |

(All mod 360.)

**Step 3 — match each picked color to its nearest ideal hue** (shortest
angular distance), then compute:

```
delta_hue = shortest_angle(ideal_hue - picked_hue)   // -180..180
```

**Step 4 — map each picked color to one of the 8 Color Blender channels** by
finding the nearest channel center below (circular distance):

```
CHANNEL_CENTERS = {
  Red: 0, Orange: 30, Yellow: 60, Green: 120,
  Cyan: 180, Blue: 240, Purple: 275, Magenta: 320
}
```

**Step 5 — convert to slider values** for that channel:

- `hue = clamp(delta_hue / 180 * 100, -100, 100)` — scales the angular
  correction into the -100..100 slider range.
- `chroma`: compare the picked color's saturation to a scheme-based target —
  Complementary favors higher chroma on both hues (more separation/pop);
  Analogous favors closer, moderate chroma across all picked hues (cohesion);
  Triadic favors one dominant (higher chroma) + two supporting (lower chroma).
  Output the delta from the source saturation as `-100..100`.
- `brightness`: small delta (typically ±10 to ±30) nudging lightness toward
  the scheme's target balance; default to 0 if the source lightness is
  already close to neutral midtone.
- Channels with no picked color mapped to them: omit from output, or emit
  all-zero values — decide and document; all-zero is simpler for a fixed-size
  UI table.

## 6. Algorithm — Color Grading (Shadows / Midtone / Highlights)

**Step 1 — bucket by lightness.** Sort picked colors by HSL lightness `l`.
- Exactly 3 colors: darkest → Shadows, middle → Midtone, lightest → Highlights.
- 4–5 colors: split into terciles by rank and average hue (circular mean) and
  chroma within each tercile.

**Step 2 — apply the same harmony-target hue shift from §5 Steps 2–3** to get
each band's target hue, but output it as an **absolute 0–359 value** (not a
delta), since Color Grading's Hue field is absolute:

```
hue = (picked_hue + delta_hue) mod 360
```

**Step 3 — remaining fields**, as tunable heuristics (document formulas as
code comments, keep constants in one file):

- `chroma` (0–100): scaled from the source saturation; boost for
  Complementary (more contrast), keep moderate for Analogous, vary
  dominant-vs-supporting for Triadic (mirrors §5 chroma logic).
- `brightness` (-100–100): small deltas nudging each band toward the target
  look; keep conservative by default (±10 to ±20) unless source lightness is
  far from the band's expected range (e.g., a picked "shadow" color that's
  actually mid-bright).
- `blending` (0–100): proportional to the source color's saturation —
  more saturated source colors get a stronger presence in that tonal band.
  Suggested default: `clamp(round(saturation * 0.6), 20, 80)`.
- `balance` (-100–100): default `0` (centered within the band) unless the
  harmony pairing for that band skews toward the adjacent tonal range —
  document any such rule explicitly rather than leaving it unexplained magic.

## 7. Output Schema (must match exactly)

```
Color Blender:
  [Red, Orange, Yellow, Green, Cyan, Blue, Purple & Magenta]:
    Hue: <value between -100 to 100>
    Chroma: <value between -100 to 100>
    Brightness: <value between -100 to 100>

Color Grading:
  [Highlights, Mid-tone & Shadows]:
    Hue: <value between 0 to 359>
    Chroma: <value between 0 to 100>
    Brightness: <value between -100 to 100>
    Blending: <value between 0 to 100>
    Balance: <value between -100 to 100>
```

All numeric outputs must be integers (NX Studio sliders are integer-stepped).
Clamp every value to its documented range before display — never emit
out-of-range numbers even if intermediate math overshoots.

## 8. Non-Functional Requirements

- **Privacy**: the photo never leaves the browser. No upload to any server or
  third-party API for color extraction — it's all `<canvas>` pixel sampling.
- **No hidden magic numbers**: every heuristic constant (channel centers,
  blending multiplier, brightness nudge ranges) lives in one
  `src/lib/constants.ts` file, not scattered inline, so it can be recalibrated
  against real NX Studio results later without hunting through the codebase.
- **Determinism**: same 3+ colors + same harmonizer choice must always
  produce the same output — no randomness anywhere in the pipeline.
- Works on both desktop and mobile browsers (touch-friendly color picker).

## 9. Suggested File Structure

```
src/
  components/
    ImageUpload.tsx
    ColorPicker.tsx        // canvas + swatch tray
    HarmonizerSelect.tsx   // 3-option radio
    OutputPanel.tsx        // renders §7 schema, with copy button
  lib/
    colorMath.ts           // RGB <-> HSL, shortest_angle, circular mean
    harmony.ts             // §5 Steps 1-3 (anchor + ideal hue targets)
    blenderMapping.ts      // §5 Steps 4-5
    gradingMapping.ts      // §6
    constants.ts           // CHANNEL_CENTERS, tunable multipliers
  App.tsx
tests/
  colorMath.test.ts
  harmony.test.ts
  blenderMapping.test.ts
  gradingMapping.test.ts
```

## 10. Testing Guidance

- Round-trip test: RGB → HSL → RGB should return the original value (within
  rounding tolerance).
- Known-input harmony test: e.g. anchor hue = 0° (red) + Complementary should
  yield an ideal target hue of 180° (cyan) — assert the delta math is exact.
- Hue-wraparound test: anchor hue near 350° with Analogous (+30) should wrap
  to ~20°, not go to 380°.
- Snapshot test on the full output object shape against §7's schema (field
  names, presence of all 8 channels and all 3 bands, correct ranges).
- Range-clamping test: feed deliberately extreme saturation/lightness inputs
  and assert every output field stays within its documented bounds.

## 11. Commands (assumed stack — adjust if a different stack is chosen)

```
npm install       # install deps
npm run dev       # local dev server
npm test          # run unit tests
npm run build     # production build
```

## 12. Deployment (GitHub Pages)

The app is 100% static (client-side React build, no backend, no server-side
color processing), so it deploys cleanly to GitHub Pages with no extra
infrastructure.

**12.1 Vite base path**

GitHub Pages serves a project site from a subpath
(`https://<user>.github.io/<repo-name>/`), not the domain root, so
`vite.config.ts` must set `base` to the repo name or all asset URLs will 404:

```ts
// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/color-harmony-app/", // must match the exact GitHub repo name
});
```

If the repo is ever renamed, this value must be updated to match — otherwise
the deployed build shows a blank page with 404s in the console for JS/CSS.

**12.2 GitHub Actions workflow**

Rather than committing a `dist/` build folder or manually configuring a
branch as the publishing source, use a workflow so every push to `main`
rebuilds and republishes automatically:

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

**12.3 One-time repo setup**

1. Push the repo to GitHub with this workflow file in place.
2. In the repo, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions** (not
   "Deploy from a branch") — this is what lets the workflow above publish
   directly rather than needing a `gh-pages` branch.
4. Push to `main`; the Actions tab shows the build/deploy run. Once green,
   the site is live at `https://<user>.github.io/<repo-name>/`.

**12.4 Common pitfalls to guard against**

- Blank page after deploy → almost always the `base` path in `vite.config.ts`
  not matching the repo name exactly (case-sensitive).
- Client-side routing 404s on refresh → this app has no router (single page,
  all state in-memory), so this shouldn't apply; flag it if routing is ever
  added, since GitHub Pages needs a `404.html` fallback trick for SPAs with
  history-based routing.
- Canvas/image-based features working locally but failing after deploy →
  check for any hardcoded absolute paths (`/image.png`) that should instead
  be relative or imported through Vite so the `base` prefix is applied.

## 13. Do Not

- Do not send the user's photo to any server or third-party service.
- Do not hardcode heuristic constants inline in component files — keep them
  in `constants.ts`.
- Do not present the §5/§6 heuristics as exact Nikon-verified values in any
  UI copy — they're a best-effort model; word it as "suggested starting
  point" so users know to fine-tune by eye in NX Studio.
- Do not let the harmonizer selector, output field names, or numeric ranges
  drift from §7 — that schema is the contract with NX Studio's own UI labels.
- Do not let `vite.config.ts`'s `base` path drift from the actual GitHub repo
  name — this is the most common cause of a broken GitHub Pages deploy.

# darktable 5.6 — `color balance rgb` Calibration Notes

## Status

**Phase 0 calibration is incomplete.** The slider ranges below are sourced from
the darktable 5.6 source code and documentation. The hue LUT
(`DT_HUE_LUT`) and chroma curve (`DT_CHROMA_CURVE`) are identity/linear
placeholders until hands-on measurement is performed in darktable itself (see
§ Calibration procedure below).

While `DT_HUE_LUT` and `DT_CHROMA_CURVE` remain placeholders the app prepends
an "uncalibrated" notice to every generated guide, as required by AGENTS.md §8.3.

---

## Measured slider ranges — `color balance rgb` module

All values confirmed against the darktable 5.6 UI and source
(`src/iop/colorbalancergb.c`). Hue and luminance ranges apply equally to the
**shadows lift**, **power** (midtones), and **highlights gain** rows on the
**4 ways** tab; chroma has a different maximum for each control.

| Slider | Min | Max | Unit | Notes |
|---|---|---|---|---|
| **Hue** | −180 | 180 | ° | Module-internal hue wheel; not identical to HSL hue. Must be mapped via `DT_HUE_LUT`. |
| **Shadows lift chroma** | 0 | 50 | % | Use a conservative mapping curve. |
| **Power chroma** | 0 | 10 | % | Applies to the midtones/power row. |
| **Highlights gain chroma** | 0 | 20 | % | Effect is strong at low values. |
| **Luminance** | −50 | 50 | % | Per-zone luminance adjustment. |

### Masks tab

| Slider | Min | Max | Unit | Default | Notes |
|---|---|---|---|---|---|
| **Grey fulcrum** | 0 | 100 | % | 18.45 | Normalizes brightness; set with the neutral-grey picker before entering values. |
| **Shadows fall-off** | 0 | 50 | % | — | Controls how steeply the shadow mask rolls off. |
| **Highlights fall-off** | 0 | 50 | % | — | Controls how steeply the highlight mask rolls off. |

### Module-level

| Control | Min | Max | Unit | Notes |
|---|---|---|---|---|
| **Opacity** | 0 | 100 | % | Maps directly to the **Strength** slider in the app. |

---

## Calibration procedure (required for Phase 0)

The hue and chroma mappings from HSL-space to darktable's internal color-grading
space are non-linear and cannot be derived analytically from documentation alone.
They require hands-on measurement:

1. Open darktable 5.6 on a **neutral grey ramp** image (scene-referred linear
   input, ideally from a raw file with no other modules active).
2. In `color balance rgb` → 4 ways tab, set **shadows lift** to a known hue
   value (e.g., 0°, 30°, 60°, … 330° in 30° steps). Set chroma to a moderate
   fixed value (e.g., 15%).
3. Export or use the color picker to measure the resulting shadow region hue in
   HSL (or use the `scope` module).
4. Record the (darktable input hue → observed HSL hue) pair for each step.
5. Repeat for the full 0–360° sweep; repeat for the highlights gain row to
   confirm symmetry.
6. For chroma: at a fixed hue, sweep each control across its own range
   (shadows lift 0–50%, power 0–10%, highlights gain 0–20%) and measure the
   resulting HSL saturation change. Record (HSL saturation → dt chroma) pairs.
7. Populate `DT_HUE_LUT` and `DT_CHROMA_CURVE` in `src/lib/constants.ts` with
   the measured pairs and remove the `// TODO(calibration)` markers.
8. Verify `srgbToLinear` grey-fulcrum results against the default 18.45% by
   applying a known mid-tone grey and checking darktable's output is neutral.

---

## Current placeholder values (identity / linear)

```ts
// DT_HUE_LUT: identity — HSL hue passes through unchanged
// Replace with measured [hsl_hue, dt_hue] pairs after calibration.
export const DT_HUE_LUT: Array<[number, number]> = [[0, 0], [360, 360]];

// DT_CHROMA_CURVE: linear 0–100 HSL saturation → 0–25 darktable chroma
// Replace with measured [hsl_saturation, dt_chroma] pairs after calibration.
export const DT_CHROMA_CURVE: Array<[number, number]> = [[0, 0], [100, 25]];

export const DT_CHROMA_MAX = 25;
```

---

## References

- darktable 5.6 source: `src/iop/colorbalancergb.c`
- [darktable `color balance rgb` documentation](https://docs.darktable.org/usermanual/stable/en/module-reference/processing-modules/color-balance-rgb/)
- AGENTS.md §2, §7, §13 — design constraints and calibration requirements

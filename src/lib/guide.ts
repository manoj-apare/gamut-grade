/**
 * guide.ts — build the darktable step-by-step guide from a DtGrade.
 *
 * Pure function: no DOM access.
 * Implements AGENTS.md §8.1–§8.5.
 */

import type { DtGrade, HarmonyScheme, ZoneColor, Zone } from '../types.js';
import { DT_RANGES, REFINE_MIN_DELTA_DEG, REFINE_MAX_ITEMS } from './constants.js';
import { idealHues } from './harmony.js';
import { approximateColorName } from './colorName.js';

// ---------------------------------------------------------------------------
// Exported types
// ---------------------------------------------------------------------------

export type GuideSection = {
  title: string;
  body: string;    // HTML for rendering
  plain: string;   // plain text for the Copy button
};

export type GuideContext = {
  isCalibrated: boolean;
  skinBandWarning: boolean;
  /**
   * Pre-computed per-hue refinement lines (from §8.5).
   * Each entry is a plain sentence like:
   *   "In `color zones`, select the hue range around ~25° (Warm Orange)
   *    and shift its hue toward ~55°."
   * The caller is responsible for filtering by REFINE_MIN_DELTA_DEG and
   * capping at REFINE_MAX_ITEMS before passing in.
   */
  refinementLines: string[];
};

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Clamp value to [min, max] and return an integer with a Unicode minus. */
function fmtInt(value: number, min: number, max: number): string {
  return String(Math.round(Math.max(min, Math.min(max, value)))).replace('-', '−');
}

/** Format an unclamped degree value, such as an ideal harmony hue. */
function fmtDegrees(value: number): string {
  return `${String(Math.round(value)).replace('-', '−')}°`;
}

/** Format a hue degree value within DT_RANGES.hue. */
function fmtHue(hue: number): string {
  return `${fmtInt(hue, DT_RANGES.hue.min, DT_RANGES.hue.max)}°`;
}

/** Format a chroma % within the selected 4 ways control's range. */
function fmtChroma(chroma: number, zone: Zone): string {
  const range = DT_RANGES.chroma[zone];
  return `${fmtInt(chroma, range.min, range.max)} %`;
}

/** Format a luminance % within DT_RANGES.luminance. */
function fmtLum(lum: number): string {
  return `${fmtInt(lum, DT_RANGES.luminance.min, DT_RANGES.luminance.max)} %`;
}

/** Format a percentage value within a given range. */
function fmtPct(value: number, min: number, max: number): string {
  return `${fmtInt(value, min, max)} %`;
}

/** Escape minimal HTML special chars for the body field. */
function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Convert a ZoneColor to a rough hex string for display. */
function zoneHex(zc: ZoneColor): string {
  // Simple HSL → RGB conversion for display purposes.
  // Uses the standard algorithm; culori is not imported here to keep the
  // guide module free of heavy dependencies — this is display-only.
  const h = zc.h;
  const s = zc.s / 100;
  const l = zc.l / 100;

  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(Math.max(0, Math.min(1, color)) * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** Capitalize first letter of a scheme name for display. */
function formatSchemeName(scheme: HarmonyScheme): string {
  const names: Record<HarmonyScheme, string> = {
    monochromatic:      'Monochromatic',
    analogous:          'Analogous',
    complementary:      'Complementary',
    splitComplementary: 'Split Complementary',
    triad:              'Triad',
  };
  return names[scheme];
}

// ---------------------------------------------------------------------------
// Section builders
// ---------------------------------------------------------------------------

function buildUncalibratedNotice(): string {
  return '⚠ Hue and chroma values are approximate — calibration not yet complete.';
}

function buildSection1BeforeYouStart(isCalibrated: boolean): GuideSection {
  const notice = isCalibrated
    ? ''
    : `<aside class="notice notice--warn" role="note">${esc(buildUncalibratedNotice())}</aside>`;
  const noticeText = isCalibrated ? '' : `${buildUncalibratedNotice()}\n\n`;

  const bodyLines = [
    notice,
    '<ol>',
    '<li>Open darktable 5.6 and load your image.</li>',
    '<li>In the darkroom, enable the <strong>color balance rgb</strong> module.</li>',
    '<li>Set the <strong>white fulcrum</strong>: click the picker icon next to it and sample the brightest neutral in your image. This normalises brightness so the zone values below are interpreted correctly.</li>',
    '<li><em>JPEG input note:</em> This image is display-referred (sRGB gamma). The module expects scene-referred linear input from a raw workflow, so results will differ — it still works as a creative tool, but expect less predictable shadow/highlight separation.</li>',
    '</ol>',
  ];

  const plainLines = [
    noticeText,
    '1. Open darktable 5.6 and load your image.',
    '2. In the darkroom, enable the color balance rgb module.',
    '3. Set the white fulcrum: click the picker icon next to it and sample the brightest neutral in your image.',
    '4. JPEG input note: This image is display-referred (sRGB gamma). Results differ from raw workflows but it still works as a creative tool.',
  ];

  return {
    title: 'Before you start',
    body:  bodyLines.join('\n'),
    plain: plainLines.join('\n'),
  };
}

function buildSection2MasksTab(grade: DtGrade): GuideSection {
  const fulcrum   = fmtPct(grade.greyFulcrumPct,    DT_RANGES.greyFulcrum.min,       DT_RANGES.greyFulcrum.max);
  const shadowsFO = fmtPct(grade.shadowsFalloff,     DT_RANGES.shadowsFalloff.min,    DT_RANGES.shadowsFalloff.max);
  const highFO    = fmtPct(grade.highlightsFalloff,  DT_RANGES.highlightsFalloff.min, DT_RANGES.highlightsFalloff.max);

  const body = [
    '<p>In the <strong>masks tab</strong>:</p>',
    '<ul>',
    `<li><strong>Grey fulcrum:</strong> ${esc(fulcrum)}</li>`,
    `<li><strong>Shadows fall-off:</strong> ${esc(shadowsFO)}</li>`,
    `<li><strong>Highlights fall-off:</strong> ${esc(highFO)}</li>`,
    '</ul>',
  ].join('\n');

  const plain = [
    'Masks tab:',
    `  Grey fulcrum: ${fulcrum}`,
    `  Shadows fall-off: ${shadowsFO}`,
    `  Highlights fall-off: ${highFO}`,
  ].join('\n');

  return { title: 'Masks tab', body, plain };
}

function buildSection3FourWaysTab(
  grade: DtGrade,
  skinBandWarning: boolean,
): GuideSection {
  const { shadows, mids, highlights } = grade.zones;

  const rows = [
    {
      label: 'Shadows lift',
      plainLabel: 'Shadows lift',
      zoneName: 'shadows',
      zone: shadows,
      caveat: '',
    },
    {
      label: 'Highlights gain',
      plainLabel: 'Highlights gain',
      zoneName: 'highlights',
      zone: highlights,
      caveat: '',
    },
    {
      label: 'Power',
      plainLabel: 'Power (midtones)',
      zoneName: 'mids',
      zone: mids,
      caveat:
        '<p><em>Note: Power is not masked — a midtone tint may bleed into shadows and highlights.</em></p>',
      caveatPlain:
        '  (Note: Power is not masked — midtone tint may bleed into shadows/highlights.)',
    },
  ] as const;

  const bodyRows = rows.map((row) => {
    const h = fmtHue(row.zone.hue);
    const c = fmtChroma(row.zone.chroma, row.zoneName);
    const l = fmtLum(row.zone.luminance);
    return [
      `<h4>${esc(row.label)}</h4>`,
      '<dl class="value-list">',
      `<dt>Hue</dt><dd>${esc(h)}</dd>`,
      `<dt>Chroma</dt><dd>${esc(c)}</dd>`,
      `<dt>Luminance</dt><dd>${esc(l)}</dd>`,
      '</dl>',
      row.caveat,
    ].join('\n');
  });

  const skinLine = skinBandWarning
    ? '<p class="notice">⚠ One or more zones falls in the skin-tone hue range (~10°–40°). Consider adding a drawn or parametric mask on this module to exclude skin tones from the grade.</p>'
    : '';

  const body = [
    '<p>In the <strong>4 ways tab</strong>:</p>',
    ...bodyRows,
    skinLine,
  ].join('\n');

  const plainRows = rows.map((row) => {
    const h = fmtHue(row.zone.hue);
    const c = fmtChroma(row.zone.chroma, row.zoneName);
    const l = fmtLum(row.zone.luminance);
    const caveatText = 'caveatPlain' in row ? `\n${row.caveatPlain}` : '';
    return `  ${row.plainLabel}: hue ${h}, chroma ${c}, luminance ${l}${caveatText}`;
  });

  const skinPlain = skinBandWarning
    ? '\n  ⚠ Skin-tone caution: add a drawn or parametric mask to exclude skin tones.'
    : '';

  const plain = ['4 ways tab:', ...plainRows, skinPlain].join('\n');

  return { title: '4 ways tab', body, plain };
}

function buildSection4Opacity(grade: DtGrade): GuideSection {
  const opacity = fmtPct(grade.opacityPct, DT_RANGES.opacity.min, DT_RANGES.opacity.max);

  const body = `<p>Set <strong>module opacity</strong> to ${esc(opacity)} (the Strength slider).</p>`;
  const plain = `Module opacity: ${opacity}`;

  return { title: 'Opacity', body, plain };
}

function buildSection5PerHueRefinement(
  refinementLines: string[],
): GuideSection | null {
  // Caller pre-filters by REFINE_MIN_DELTA_DEG and caps at REFINE_MAX_ITEMS,
  // but we enforce the cap here too for safety.
  const lines = refinementLines.slice(0, REFINE_MAX_ITEMS);
  if (lines.length === 0) return null;

  const bodyItems = lines.map((l) => `<li>${esc(l)}</li>`).join('\n');
  const body = [
    '<p>These hue relationships are approximate. For finer per-hue control, use the <strong>color zones</strong> module:</p>',
    '<ul>',
    bodyItems,
    '</ul>',
    '<p><em>Color zones uses curves, not numeric fields — treat these as a direction, not a destination.</em></p>',
  ].join('\n');

  const plain = [
    'Optional: Per-hue refinement (color zones module):',
    ...lines.map((l) => `  ${l}`),
    '(Color zones uses curves, not numeric fields.)',
  ].join('\n');

  return {
    title: 'Optional: per-hue refinement',
    body,
    plain,
  };
}

function buildSection6AdvancedMidtones(): GuideSection {
  const body = [
    '<p>The <em>power</em> control in the 4 ways tab affects the full tonal range, not just midtones.',
    'To isolate midtones precisely, add a <strong>second instance</strong> of <em>color balance rgb</em> and',
    'apply a <strong>parametric luminance mask</strong> in its masks tab, constraining it to the midtone',
    'luminance range. Use the first instance for shadows/highlights only.</p>',
  ].join(' ');

  const plain = [
    'Advanced: Isolating midtones',
    'To isolate midtones, add a second instance of color balance rgb with a parametric luminance mask',
    'constraining it to the midtone range. Use the first instance for shadows/highlights only.',
  ].join('\n');

  return {
    title: 'Advanced: isolating midtones',
    body,
    plain,
  };
}

function buildSection7Footer(): GuideSection {
  const text = 'Suggested starting point — fine-tune by eye.';
  return {
    title: 'Footer',
    body:  `<p><em>${esc(text)}</em></p>`,
    plain: text,
  };
}

// ---------------------------------------------------------------------------
// Preamble / zone-swatch header (injected into section 1 or as a prefix)
// ---------------------------------------------------------------------------

function buildPreamble(
  zoneColors: Record<Zone, ZoneColor>,
  scheme: HarmonyScheme,
): { body: string; plain: string } {
  const zones: Zone[] = ['shadows', 'mids', 'highlights'];
  const zoneLabels: Record<Zone, string> = {
    shadows: 'Shadows',
    mids: 'Midtones',
    highlights: 'Highlights',
  };

  // Use shadows hue as the anchor for displaying ideal hues.
  const anchorHue = zoneColors.shadows.h;
  const ideals    = idealHues(scheme, anchorHue);

  const swatchBodyItems = zones.map((zone) => {
    const hex = zoneHex(zoneColors[zone]);
    return [
      '<span class="zone-swatch-item">',
      `<span class="zone-swatch-color" style="background-color:${esc(hex)}" aria-hidden="true"></span>`,
      `<span class="visually-hidden">${esc(zoneLabels[zone])}: </span>`,
      `<span class="zone-swatch-hex">${esc(hex)}</span>`,
      '</span>',
    ].join('');
  });

  const idealList = ideals.map(fmtDegrees).join(', ');
  const schemeName = formatSchemeName(scheme);

  const body = [
    '<div class="guide-preamble">',
    `<div class="zone-swatches">${swatchBodyItems.join('')}</div>`,
    `<p class="zone-scheme">${esc(schemeName)} — ideal hues: ${esc(idealList)}</p>`,
    '</div>',
  ].join('\n');

  const plainSwatches = zones.map((zone) => {
    const zc  = zoneColors[zone];
    const hex = zoneHex(zc);
    const name = approximateColorName(zc);
    return `  ${zone}: ${hex} (${name})`;
  });

  const plain = [
    'Zone colors:',
    ...plainSwatches,
    `Harmony: ${schemeName} — ideal hues: ${idealList}`,
  ].join('\n');

  return { body, plain };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Build an ordered array of guide sections from a DtGrade and context.
 *
 * Returns exactly 6–7 sections in the order defined by AGENTS.md §8.1:
 *   1. Before you start
 *   2. Masks tab
 *   3. 4 ways tab
 *   4. Opacity
 *   5. Optional: per-hue refinement  (omitted when no lines exceed threshold)
 *   6. Advanced: isolating midtones
 *   7. Footer
 *
 * Returns an empty array if scheme is null/undefined.
 *
 * @param grade       DtGrade produced by darktableMap.mapToDtGrade
 * @param context     GuideContext with calibration state, skin warning, refinement lines
 * @param zoneColors  Record<Zone, ZoneColor> in HSL space (for preamble display)
 * @param scheme      Chosen HarmonyScheme (or null/undefined → empty array)
 */
export function buildGuide(
  grade: DtGrade,
  context: GuideContext,
  zoneColors: Record<Zone, ZoneColor>,
  scheme: HarmonyScheme | null | undefined,
): GuideSection[] {
  if (!scheme) {
    console.warn('buildGuide: no scheme provided — returning empty guide');
    return [];
  }

  const preamble = buildPreamble(zoneColors, scheme);

  // Section 1: Before you start — prepend preamble and optional uncal notice
  const sec1Raw   = buildSection1BeforeYouStart(context.isCalibrated);
  const section1: GuideSection = {
    title: sec1Raw.title,
    body:  preamble.body + '\n' + sec1Raw.body,
    plain: preamble.plain + '\n\n' + sec1Raw.plain,
  };

  const sections: GuideSection[] = [
    section1,
    buildSection2MasksTab(grade),
    buildSection3FourWaysTab(grade, context.skinBandWarning),
    buildSection4Opacity(grade),
  ];

  // Section 5: per-hue refinement — omitted when no lines
  const refinement = buildSection5PerHueRefinement(context.refinementLines);
  if (refinement) {
    sections.push(refinement);
  }

  sections.push(buildSection6AdvancedMidtones());
  sections.push(buildSection7Footer());

  return sections;
}

/**
 * Serialize guide sections to plain text for the Copy button.
 *
 * Each section is formatted as:
 *   ## <title>
 *   <plain text body>
 *
 * Sections are separated by double newlines.
 */
export function serializeGuide(sections: GuideSection[]): string {
  return sections
    .map((s) => `## ${s.title}\n${s.plain}`)
    .join('\n\n');
}

// ---------------------------------------------------------------------------
// Legacy re-exports for any existing stubs that reference the old API
// ---------------------------------------------------------------------------

/** @deprecated Use serializeGuide instead. */
export function guideToPlainText(sections: GuideSection[]): string {
  return serializeGuide(sections);
}

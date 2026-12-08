/**
 * guide-panel.ts — renders the darktable step-by-step guide and Copy button.
 *
 * Responsibilities:
 *   - Run the full pipeline (assignZones → applyHarmony → mapToDtGrade →
 *     buildGuide) whenever state changes, debounced to ~100 ms.
 *   - Render GuideSection[] as article elements with zone swatches, harmony
 *     ideal hues, uncalibrated notice, and skin-caution notice.
 *   - Provide a Copy button: writes plain text to navigator.clipboard;
 *     falls back to a visible <textarea> selection on permission denial.
 *   - Keep the panel hidden until tray ≥ 3 colors AND a scheme is selected
 *     (Requirements 5.3, 5.4, 10.1).
 *
 * Requirements: 10.1, 10.7, 5.3, 5.4
 */

import type { AppState, Zone, ZoneColor } from '../types.js';
import { assignZones } from '../lib/zones.js';
import { selectAnchor, applyHarmony, idealHues } from '../lib/harmony.js';
import { mapToDtGrade, IS_CALIBRATED } from '../lib/darktableMap.js';
import { buildGuide, serializeGuide } from '../lib/guide.js';
import type { GuideContext } from '../lib/guide.js';
import {
  SKIN_HUE_MIN,
  SKIN_HUE_MAX,
  SKIN_CHROMA_MODERATE,
  REFINE_MIN_DELTA_DEG,
  REFINE_MAX_ITEMS,
  COPY_FEEDBACK_MS,
} from '../lib/constants.js';
import { shortestAngle } from '../lib/colorMath.js';
import { approximateColorName } from '../lib/colorName.js';

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

let _container: HTMLElement | null = null;
let _state: AppState | null = null;

/** The element that holds the rendered guide sections. */
let _guideBody: HTMLElement | null = null;

/** The Copy button and its assistive-technology announcement. */
let _copyBtn: HTMLButtonElement | null = null;
let _copyAnnouncement: HTMLElement | null = null;

/** Hidden <textarea> for clipboard fallback. */
let _fallbackTextarea: HTMLTextAreaElement | null = null;

/** Semantic guide footer, shown with the rendered guide. */
let _guideFooter: HTMLElement | null = null;

/** The last serialized plain text, for the copy button. */
let _lastPlainText = '';

/** Debounce and Copy-feedback timer handles. */
let _debounceTimer: ReturnType<typeof setTimeout> | null = null;
let _copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounce delay in milliseconds (Requirement 10.1). */
const DEBOUNCE_MS = 100;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Wire up the guide panel module.
 *
 * @param container  Host element (expected: #guide-section).
 * @param state      Current app state.
 */
export function init(container: HTMLElement, state: AppState): void {
  _container = container;
  _state = state;
  ensurePanel();
  render(state);
}

/**
 * Re-render the guide panel from updated state, debounced to ~100 ms.
 * Safe to call repeatedly from main.ts on every state change.
 */
export function render(state: AppState): void {
  _state = state;

  if (_debounceTimer !== null) {
    clearTimeout(_debounceTimer);
  }
  _debounceTimer = setTimeout(() => {
    _debounceTimer = null;
    _renderNow();
  }, DEBOUNCE_MS);
}

// ---------------------------------------------------------------------------
// Immediate render (called after debounce)
// ---------------------------------------------------------------------------

function _renderNow(): void {
  if (!_container || !_guideBody || !_copyBtn || !_state) return;

  const state = _state;

  // Gate: hide until ≥ 3 colors and a scheme is selected (Reqs 5.3, 5.4).
  if (state.colors.length < 3 || state.scheme === null) {
    _guideBody.innerHTML = '';
    _lastPlainText = '';
    if (_guideFooter) _guideFooter.hidden = true;
    resetCopyFeedback();
    return;
  }

  // ---- Run the pipeline ------------------------------------------------

  // 1. Assign zones by lightness.
  const rawZones = assignZones(state.colors);

  // 2. Apply harmony hue snapping.
  const anchor = selectAnchor(state.colors);
  const zoneColors = applyHarmony(rawZones, state.scheme, anchor.hsl.h);

  // 3. Map to darktable values (requires analysis for threshold-based fulcrum).
  //    If analysis is null (edge case before worker completes), use a neutral
  //    fallback so the guide still renders with approximate values.
  const analysisOrFallback = state.analysis ?? {
    colors: state.colors.slice(0, 3),
    shadowT: 64,
    highlightT: 191,
  };
  const grade = mapToDtGrade(
    zoneColors,
    analysisOrFallback,
    state.strength,
    state.softness,
    state.tonalCorrection,
  );

  // 4. Build the GuideContext.
  const context = buildContext(zoneColors, grade);

  // 5. Build guide sections.
  const sections = buildGuide(grade, context, zoneColors, state.scheme);

  // 6. Serialize for the copy button.
  _lastPlainText = serializeGuide(sections);
  resetCopyFeedback();
  if (_guideFooter) _guideFooter.hidden = false;

  // 7. Render HTML.
  _guideBody.innerHTML = renderSections(sections);
}

// ---------------------------------------------------------------------------
// GuideContext assembly
// ---------------------------------------------------------------------------

/**
 * Determine skin-band warning and per-hue refinement lines from the
 * post-harmony zone colors and the mapped darktable grade.
 */
function buildContext(
  zoneColors: Record<Zone, ZoneColor>,
  grade: ReturnType<typeof mapToDtGrade>,
): GuideContext {
  // ---- Skin-tone caution (§8.4) -----------------------------------------
  // Check if any zone's DT hue falls in the skin band with moderate+ chroma.
  const zones: Zone[] = ['shadows', 'mids', 'highlights'];
  let skinBandWarning = false;
  for (const zone of zones) {
    const dtHue = grade.zones[zone].hue;
    // DT hue is in [-180, 180]; convert to [0, 360) for comparison.
    const hue360 = ((dtHue % 360) + 360) % 360;
    if (hue360 >= SKIN_HUE_MIN && hue360 <= SKIN_HUE_MAX) {
      const chroma = grade.zones[zone].chroma;
      if (chroma >= SKIN_CHROMA_MODERATE) {
        skinBandWarning = true;
        break;
      }
    }
  }

  // ---- Per-hue refinement lines (§8.5) -----------------------------------
  // For each zone compute |delta| between original zone hue and final hue.
  // If it exceeds REFINE_MIN_DELTA_DEG, emit a refinement sentence.
  const refinementLines: string[] = [];

  for (const zone of zones) {
    if (refinementLines.length >= REFINE_MAX_ITEMS) break;
    const zc = zoneColors[zone];
    // The final zone hue (post-harmony) is zc.h; compute an approximate
    // "original" hue from the pre-harmony zone colors isn't available here,
    // but the guide expects delta from zone hue to ideal to decide phrasing.
    // We emit the sentence based on the zone hue and name.
    // Note: refinement lines are computed at the guide level by comparing
    // zone hue to ideal hue. We pass them in here by computing it ourselves.
    const idealHue = closestIdealHue(zc.h, _state?.scheme ?? null);
    if (idealHue === null) continue;
    const delta = Math.abs(shortestAngle(idealHue - zc.h));
    if (delta > REFINE_MIN_DELTA_DEG) {
      const fromHue = Math.round(zc.h);
      const toHue = Math.round(idealHue);
      const name = approximateColorName(zc);
      refinementLines.push(
        `In \`color zones\`, select the hue range around ~${fromHue}° (${name}) and shift its hue toward ~${toHue}°.`,
      );
    }
  }

  return {
    isCalibrated: IS_CALIBRATED,
    skinBandWarning,
    refinementLines: refinementLines.slice(0, REFINE_MAX_ITEMS),
  };
}

/**
 * Find the ideal hue nearest to `zoneHue` for the current scheme.
 * Returns null when scheme is null.
 */
function closestIdealHue(zoneHue: number, scheme: AppState['scheme']): number | null {
  if (!scheme || !_state) return null;
  const anchor = selectAnchor(_state.colors);
  const ideals = idealHues(scheme, anchor.hsl.h);
  let closest = ideals[0];
  let minDist = Math.abs(shortestAngle(ideals[0] - zoneHue));
  for (let i = 1; i < ideals.length; i++) {
    const dist = Math.abs(shortestAngle(ideals[i] - zoneHue));
    if (dist < minDist) {
      minDist = dist;
      closest = ideals[i];
    }
  }
  return closest;
}

// ---------------------------------------------------------------------------
// HTML rendering helpers
// ---------------------------------------------------------------------------

/**
 * Render content GuideSections as articles. The Footer section remains in the
 * serialized guide, but is rendered separately as a semantic <footer>.
 */
function renderSections(sections: ReturnType<typeof buildGuide>): string {
  return sections
    .filter((section) => section.title !== 'Footer')
    .map((section) => (
      `<article class="guide-section">` +
      `<h3 class="guide-section-title">${escapeHtml(section.title)}</h3>` +
      `<div class="guide-body">${section.body}</div>` +
      `</article>`
    ))
    .join('');
}

/** Minimal HTML escape for text injected into element content. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------------------------------------------------------------------------
// DOM construction (idempotent)
// ---------------------------------------------------------------------------

function ensurePanel(): void {
  if (!_container) return;
  if (_guideBody) return; // already built

  // ---- Guide sections -----------------------------------------------------
  const body = document.createElement('div');
  body.id = 'guide-body';
  body.className = 'guide-sections';
  _container.appendChild(body);

  // ---- Copy button, live announcement, and manual fallback ----------------
  const copyControls = document.createElement('div');
  copyControls.className = 'guide-copy-controls';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.id = 'guide-copy-btn';
  copyBtn.className = 'btn-copy';
  copyBtn.textContent = 'Copy guide';
  copyBtn.disabled = true;
  copyBtn.addEventListener('click', handleCopy);

  const announcement = document.createElement('span');
  announcement.className = 'visually-hidden';
  announcement.setAttribute('aria-live', 'polite');

  const fallback = document.createElement('textarea');
  fallback.className = 'guide-copy-fallback';
  fallback.setAttribute('aria-label', 'Guide text for manual copying');
  fallback.hidden = true;

  copyControls.appendChild(copyBtn);
  copyControls.appendChild(announcement);
  copyControls.appendChild(fallback);
  _container.appendChild(copyControls);

  // ---- Guide footer -------------------------------------------------------
  const footer = document.createElement('footer');
  footer.className = 'guide-footer';
  footer.innerHTML = '<hr><p>Suggested starting point — fine-tune by eye.</p>';
  footer.hidden = true;
  _container.appendChild(footer);

  _copyBtn = copyBtn;
  _copyAnnouncement = announcement;
  _fallbackTextarea = fallback;
  _guideFooter = footer;
  _guideBody = body;
}

// ---------------------------------------------------------------------------
// Copy handler (Requirement 10.7)
// ---------------------------------------------------------------------------

async function handleCopy(): Promise<void> {
  if (!_copyBtn || !_fallbackTextarea) return;
  const text = _lastPlainText;
  if (!text) return;

  resetCopyFeedback();

  try {
    await navigator.clipboard.writeText(text);
    showCopySuccess();
  } catch {
    showCopyFallback(text);
  }
}

/** Show successful-copy feedback, then restore the default button label. */
function showCopySuccess(): void {
  if (!_copyBtn) return;

  _copyBtn.textContent = 'Copied!';
  if (_copyAnnouncement) {
    _copyAnnouncement.textContent = 'Guide copied to clipboard.';
  }

  _copyFeedbackTimer = setTimeout(() => {
    if (_copyBtn) {
      _copyBtn.textContent = 'Copy guide';
      _copyBtn.disabled = _lastPlainText === '';
    }
    if (_copyAnnouncement) _copyAnnouncement.textContent = '';
    _copyFeedbackTimer = null;
  }, COPY_FEEDBACK_MS);
}

/** Reveal and select the serialized guide when clipboard writing fails. */
function showCopyFallback(text: string): void {
  if (!_copyBtn || !_fallbackTextarea) return;

  _copyBtn.textContent = 'Select text above';
  _fallbackTextarea.value = text;
  _fallbackTextarea.hidden = false;
  _fallbackTextarea.select();

  if (_copyAnnouncement) {
    _copyAnnouncement.textContent = 'Clipboard unavailable. Select the guide text and copy it manually.';
  }
}

/** Clear Copy feedback and restore the initial control state. */
function resetCopyFeedback(): void {
  if (_copyFeedbackTimer !== null) {
    clearTimeout(_copyFeedbackTimer);
    _copyFeedbackTimer = null;
  }

  if (_copyBtn) {
    _copyBtn.textContent = 'Copy guide';
    _copyBtn.disabled = _lastPlainText === '';
  }
  if (_copyAnnouncement) _copyAnnouncement.textContent = '';
  if (_fallbackTextarea) {
    _fallbackTextarea.hidden = true;
    _fallbackTextarea.value = '';
  }
}

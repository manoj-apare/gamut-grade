/**
 * harmony-select.ts — five-way harmony radio group + best-match highlight.
 *
 * Renders a native <fieldset> with one <input type="radio"> per scheme.
 * When the tray reaches ≥ 3 colors, bestMatchScheme() runs automatically
 * and pre-selects the best-fitting scheme (or shows "no strong match").
 * Manual radio selection updates state.scheme and triggers onStateChange.
 *
 * Requirements: 14.1 (anchor), 14.2 (ideal hues), 14.3 (best-match scoring),
 *               14.4 (harmony application pre-selection).
 */

import type { AppState, HarmonyScheme } from '../types.js';
import { bestMatchScheme } from '../lib/harmony.js';
import { HARMONY_TEMPLATES } from '../lib/constants.js';

// ---------------------------------------------------------------------------
// Scheme metadata
// ---------------------------------------------------------------------------

const SCHEME_OPTIONS: { value: HarmonyScheme; label: string }[] = [
  { value: 'monochromatic',      label: 'Monochromatic'     },
  { value: 'analogous',          label: 'Analogous'         },
  { value: 'complementary',      label: 'Complementary'     },
  { value: 'splitComplementary', label: 'Split Complementary' },
  { value: 'triad',              label: 'Triad'             },
];

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

let _container: HTMLElement | null = null;
let _state: AppState | null = null;
let _onStateChange: ((state: AppState) => void) | null = null;

/** A user's explicit choice, preserved instead of being overwritten by a suggestion. */
let _manualScheme: HarmonyScheme | null = null;

/** The <fieldset> element housing the radio group. */
let _fieldset: HTMLFieldSetElement | null = null;

/** The "no strong match" status paragraph. */
let _noMatchEl: HTMLParagraphElement | null = null;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Wire up the harmony-select module.
 *
 * @param container     The host element (expected: #harmony-section).
 * @param state         Current app state.
 * @param onStateChange Called when state.scheme changes.
 */
export function init(
  container: HTMLElement,
  state: AppState,
  onStateChange: (state: AppState) => void,
): void {
  _container = container;
  _state = state;
  _onStateChange = onStateChange;
  ensureFieldset();
  render(state);
}

/**
 * Re-render the harmony selector from updated state.
 * Safe to call repeatedly.
 */
export function render(state: AppState): void {
  _state = state;
  if (!_fieldset || !_noMatchEl) return;

  if (state.colors.length < 3) {
    // Not enough colors yet — clear selection, hide no-match hint.
    _manualScheme = null;
    state.scheme = null;
    _state = { ...state, scheme: null };
    uncheckAll();
    setNoMatch(false);
    return;
  }

  const match = bestMatchScheme(state.colors);
  setNoMatch(match === null);

  // A manual choice remains selected even when there is no strong match.
  if (_manualScheme) {
    setChecked(_manualScheme);
    state.scheme = _manualScheme;
    _state = { ...state, scheme: _manualScheme };
    return;
  }

  // Otherwise pre-select the best-fitting scheme, if one exists.
  if (match) {
    setChecked(match.scheme);
    // Update state.scheme without triggering onStateChange — this is a
    // derived update, not a user action.
    _state = { ...state, scheme: match.scheme };
    // Reflect the derived scheme in the shared state reference so callers
    // see the updated value.  We write directly into the passed-in state
    // object so main.ts's reference stays in sync.
    state.scheme = match.scheme;
  } else {
    uncheckAll();
    _state = { ...state, scheme: null };
    state.scheme = null;
  }
}

// ---------------------------------------------------------------------------
// DOM construction (idempotent)
// ---------------------------------------------------------------------------

function ensureFieldset(): void {
  if (!_container) return;
  if (_container.querySelector('fieldset.harmony-fieldset')) {
    _fieldset  = _container.querySelector('fieldset.harmony-fieldset');
    _noMatchEl = _container.querySelector('p.notice');
    return;
  }

  // Build fieldset
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'harmony-fieldset';

  const legend = document.createElement('legend');
  legend.textContent = 'Harmony scheme';
  fieldset.appendChild(legend);

  const options = document.createElement('div');
  options.className = 'harmony-options';

  for (const { value, label } of SCHEME_OPTIONS) {
    options.appendChild(buildRadioLabel(value, label));
  }
  fieldset.appendChild(options);

  // "No strong match" indicator
  const noMatch = document.createElement('p');
  noMatch.className = 'notice';
  noMatch.setAttribute('role', 'status');
  noMatch.hidden = true;
  noMatch.textContent = 'No strong match — select a scheme manually.';

  _container.appendChild(fieldset);
  _container.appendChild(noMatch);

  _fieldset  = fieldset;
  _noMatchEl = noMatch;
}

function buildRadioLabel(value: HarmonyScheme, label: string): HTMLLabelElement {
  const lbl = document.createElement('label');
  lbl.className = 'harmony-option';

  const radio = document.createElement('input');
  radio.type  = 'radio';
  radio.name  = 'harmony-scheme';
  radio.value = value;

  const thumb = document.createElement('img');
  thumb.className = 'harmony-thumb';
  thumb.width = 40;
  thumb.height = 40;
  thumb.alt = `${label} hue wheel`;
  thumb.src = buildThumbnail(value);

  const text = document.createElement('span');
  text.textContent = label;

  radio.addEventListener('change', handleChange);

  lbl.appendChild(radio);
  lbl.appendChild(thumb);
  lbl.appendChild(text);

  return lbl;
}

/**
 * Temporary 40×40 SVG hue wheel. Final artwork can replace these data URIs
 * with Vite imports from src/images/{scheme}.png.
 */
function buildThumbnail(scheme: HarmonyScheme): string {
  const segmentCount = 36;
  const radius = 15;
  const center = 20;

  const point = (angleDeg: number): { x: number; y: number } => {
    const angle = (angleDeg - 90) * Math.PI / 180;
    return {
      x: center + radius * Math.cos(angle),
      y: center + radius * Math.sin(angle),
    };
  };

  const ring = Array.from({ length: segmentCount }, (_, index) => {
    const hue = index * 360 / segmentCount;
    const start = point(hue);
    const end = point(hue + 360 / segmentCount + 0.5);
    return `<line x1="${start.x.toFixed(2)}" y1="${start.y.toFixed(2)}" x2="${end.x.toFixed(2)}" y2="${end.y.toFixed(2)}" stroke="hsl(${hue} 80% 55%)" stroke-width="4" />`;
  }).join('');

  const dots = HARMONY_TEMPLATES[scheme].map(offset => {
    const { x, y } = point(offset);
    return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.5" fill="#fff" stroke="#111" stroke-width="1" />`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">${ring}${dots}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ---------------------------------------------------------------------------
// Event handler
// ---------------------------------------------------------------------------

function handleChange(event: Event): void {
  if (!_state || !_onStateChange) return;

  const radio = event.target as HTMLInputElement;
  const scheme = radio.value as HarmonyScheme;
  _manualScheme = scheme;

  const updated: AppState = { ..._state, scheme };
  _state = updated;
  _onStateChange(updated);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setChecked(scheme: HarmonyScheme): void {
  if (!_fieldset) return;
  _fieldset.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach(r => {
    r.checked = r.value === scheme;
  });
}

function uncheckAll(): void {
  if (!_fieldset) return;
  _fieldset.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach(r => {
    r.checked = false;
  });
}

function setNoMatch(visible: boolean): void {
  if (!_noMatchEl) return;
  _noMatchEl.hidden = !visible;
}

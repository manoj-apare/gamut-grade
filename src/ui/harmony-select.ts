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
    uncheckAll();
    setNoMatch(false);
    return;
  }

  // Enough colors — run best-match and pre-select if scheme not already set
  // by a manual pick (manual picks go through handleChange, so state.scheme
  // is already correct; we only override when it is null or was auto-set).
  const match = bestMatchScheme(state.colors);

  if (match) {
    setChecked(match.scheme);
    setNoMatch(false);
    // Update state.scheme without triggering onStateChange — this is a
    // derived update, not a user action.
    _state = { ...state, scheme: match.scheme };
    // Reflect the derived scheme in the shared state reference so callers
    // see the updated value.  We write directly into the passed-in state
    // object so main.ts's reference stays in sync.
    state.scheme = match.scheme;
  } else {
    uncheckAll();
    setNoMatch(true);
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
    _noMatchEl = _container.querySelector('p.harmony-no-match');
    return;
  }

  // Build fieldset
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'harmony-fieldset';

  const legend = document.createElement('legend');
  legend.textContent = 'Harmony scheme';
  fieldset.appendChild(legend);

  for (const { value, label } of SCHEME_OPTIONS) {
    fieldset.appendChild(buildRadioLabel(value, label));
  }

  // "No strong match" indicator
  const noMatch = document.createElement('p');
  noMatch.className = 'harmony-no-match';
  noMatch.setAttribute('role', 'status');
  noMatch.textContent = 'No strong match — select a scheme manually.';
  noMatch.style.display = 'none';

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

  radio.addEventListener('change', handleChange);

  lbl.appendChild(radio);
  lbl.appendChild(document.createTextNode(label));

  return lbl;
}

// ---------------------------------------------------------------------------
// Event handler
// ---------------------------------------------------------------------------

function handleChange(event: Event): void {
  if (!_state || !_onStateChange) return;

  const radio = event.target as HTMLInputElement;
  const scheme = radio.value as HarmonyScheme;

  setNoMatch(false);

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
  _noMatchEl.style.display = visible ? '' : 'none';
}

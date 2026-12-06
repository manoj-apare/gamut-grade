/**
 * controls.ts — method selector (histogram / kmeans), plus Strength / Softness
 * sliders and Tonal correction checkbox.
 *
 * Implements:
 *   - Method <select> for histogram / kmeans (from task 11)
 *   - Strength <input type="range" min="0" max="100"> with live value display
 *   - Softness <input type="range" min="0" max="100"> with live value display
 *   - Tonal Correction <input type="checkbox"> defaulting to unchecked
 *   - Display updates (value labels) are immediate on "input"
 *   - Pipeline recompute is debounced ≤100 ms via onStateChange → guide-panel.ts
 *
 * Requirements: 5.6, 2.4, 3.1, 11.1, 11.2, 11.3, 11.4
 */

import type { AppState } from '../types.js';

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

let _container: HTMLElement | null = null;
let _state: AppState | null = null;
let _onStateChange: ((state: AppState) => void) | null = null;
/** Callback invoked specifically when colorMethod changes so main.ts can
 *  re-dispatch to the Worker. */
let _onMethodChange: ((method: 'histogram' | 'kmeans') => void) | null = null;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Wire up the controls section.
 *
 * @param container       Host element to render into.
 * @param state           Current app state.
 * @param onStateChange   Called with the updated state on any control change.
 *                        guide-panel.ts debounces the expensive pipeline
 *                        recompute to ≤100 ms (Requirement 11.4).
 * @param onMethodChange  Called when the auto-extraction method changes;
 *                        main.ts uses this to re-post to the Worker.
 */
export function init(
  container: HTMLElement,
  state: AppState,
  onStateChange: (state: AppState) => void,
  onMethodChange: (method: 'histogram' | 'kmeans') => void,
): void {
  _container = container;
  _state = state;
  _onStateChange = onStateChange;
  _onMethodChange = onMethodChange;
  render(state);
}

/**
 * Re-render the controls section.
 * Safe to call repeatedly; replaces element values without recreating DOM.
 */
export function render(state: AppState): void {
  _state = state;
  if (!_container) return;

  ensureSection(state);
  syncValues(state);
}

// ---------------------------------------------------------------------------
// Section setup (idempotent)
// ---------------------------------------------------------------------------

function ensureSection(state: AppState): void {
  if (!_container) return;

  // ---- Method select -------------------------------------------------------
  if (!_container.querySelector('#method-select')) {
    const methodRow = document.createElement('div');
    methodRow.className = 'control-row';

    const methodLabel = document.createElement('label');
    methodLabel.htmlFor = 'method-select';
    methodLabel.className = 'control-label';
    methodLabel.textContent = 'Auto method';

    const select = document.createElement('select');
    select.id = 'method-select';
    select.name = 'colorMethod';

    const optHistogram = document.createElement('option');
    optHistogram.value = 'histogram';
    optHistogram.textContent = 'Histogram';

    const optKmeans = document.createElement('option');
    optKmeans.value = 'kmeans';
    optKmeans.textContent = 'K-Means';

    select.appendChild(optHistogram);
    select.appendChild(optKmeans);
    select.addEventListener('change', handleMethodChange);

    methodRow.appendChild(methodLabel);
    methodRow.appendChild(select);
    _container.appendChild(methodRow);
  }

  // ---- Strength slider (Requirement 11.1) ----------------------------------
  if (!_container.querySelector('#strength-slider')) {
    _container.appendChild(buildRangeRow({
      id: 'strength-slider',
      outputId: 'strength-value',
      label: 'Strength',
      min: 0,
      max: 100,
      value: state.strength,
      onChange: handleStrengthChange,
    }));
  }

  // ---- Softness slider (Requirement 11.2) ----------------------------------
  if (!_container.querySelector('#softness-slider')) {
    _container.appendChild(buildRangeRow({
      id: 'softness-slider',
      outputId: 'softness-value',
      label: 'Softness',
      min: 0,
      max: 100,
      value: state.softness,
      onChange: handleSoftnessChange,
    }));
  }

  // ---- Tonal correction checkbox (Requirement 11.3) -----------------------
  if (!_container.querySelector('#tonal-correction')) {
    const checkRow = document.createElement('div');
    checkRow.className = 'control-row control-row--checkbox';

    const checkLabel = document.createElement('label');
    checkLabel.className = 'control-checkbox-label';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'tonal-correction';
    // Default to unchecked per Requirement 11.3.
    checkbox.checked = false;

    checkbox.addEventListener('change', handleTonalChange);

    checkLabel.appendChild(checkbox);
    checkLabel.appendChild(document.createTextNode(' Tonal correction'));
    checkRow.appendChild(checkLabel);
    _container.appendChild(checkRow);
  }
}

// ---------------------------------------------------------------------------
// Sync values on re-render (without recreating DOM)
// ---------------------------------------------------------------------------

function syncValues(state: AppState): void {
  if (!_container) return;

  const select = _container.querySelector<HTMLSelectElement>('#method-select');
  if (select) select.value = state.colorMethod;

  const strengthSlider = _container.querySelector<HTMLInputElement>('#strength-slider');
  const strengthOutput = _container.querySelector<HTMLOutputElement | HTMLSpanElement>('#strength-value');
  if (strengthSlider) strengthSlider.value = String(state.strength);
  if (strengthOutput) strengthOutput.textContent = String(state.strength);

  const softnessSlider = _container.querySelector<HTMLInputElement>('#softness-slider');
  const softnessOutput = _container.querySelector<HTMLOutputElement | HTMLSpanElement>('#softness-value');
  if (softnessSlider) softnessSlider.value = String(state.softness);
  if (softnessOutput) softnessOutput.textContent = String(state.softness);

  const tonal = _container.querySelector<HTMLInputElement>('#tonal-correction');
  if (tonal) tonal.checked = state.tonalCorrection;
}

// ---------------------------------------------------------------------------
// Range row helper
// ---------------------------------------------------------------------------

interface RangeRowOptions {
  id: string;
  outputId: string;
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}

/**
 * Build a labeled range-input row with an inline value display.
 *
 * Layout:
 *   [label]  [------range------]  [value]
 *
 * Display updates (the numeric value) happen immediately on the "input" event
 * so the user sees live feedback. State propagation (and the downstream
 * pipeline recompute) is also triggered on "input" — guide-panel.ts debounces
 * the expensive pipeline work to ≤100 ms (Requirement 11.4).
 */
function buildRangeRow(opts: RangeRowOptions): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'control-row';

  const label = document.createElement('label');
  label.htmlFor = opts.id;
  label.className = 'control-label';
  label.textContent = opts.label;

  const input = document.createElement('input');
  input.type = 'range';
  input.id = opts.id;
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.value = String(opts.value);

  // <output> semantically represents a computed result; appropriate here.
  const output = document.createElement('output');
  output.id = opts.outputId;
  output.className = 'control-value';
  output.htmlFor = opts.id;
  output.textContent = String(opts.value);

  input.addEventListener('input', () => {
    const numeric = Number(input.value);
    // Immediate display update — no debounce (Requirement 11.4 prose:
    // "Display updates should be immediate").
    output.textContent = String(numeric);
    // Propagate to state; guide-panel.ts debounces the pipeline recompute.
    opts.onChange(numeric);
  });

  row.appendChild(label);
  row.appendChild(input);
  row.appendChild(output);
  return row;
}

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

function handleMethodChange(event: Event): void {
  if (!_state || !_onStateChange || !_onMethodChange) return;

  const select = event.target as HTMLSelectElement;
  const method = select.value as 'histogram' | 'kmeans';

  const updated: AppState = { ..._state, colorMethod: method };
  _state = updated;
  _onStateChange(updated);
  _onMethodChange(method);
}

function handleStrengthChange(value: number): void {
  if (!_state || !_onStateChange) return;
  const updated: AppState = { ..._state, strength: value };
  _state = updated;
  _onStateChange(updated);
}

function handleSoftnessChange(value: number): void {
  if (!_state || !_onStateChange) return;
  const updated: AppState = { ..._state, softness: value };
  _state = updated;
  _onStateChange(updated);
}

function handleTonalChange(event: Event): void {
  if (!_state || !_onStateChange) return;
  const checkbox = event.target as HTMLInputElement;
  const updated: AppState = { ..._state, tonalCorrection: checkbox.checked };
  _state = updated;
  _onStateChange(updated);
}

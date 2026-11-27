/**
 * controls.ts — method selector (histogram / kmeans), plus Strength / Softness
 * sliders and Tonal correction checkbox.
 *
 * Task 11 implements the method <select> and the onChange callback that
 * triggers re-analysis. The adjustment controls (Strength, Softness, Tonal
 * correction) are stubbed here and will be fully styled in Milestone 4 task 20
 * / task 32.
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
 * @param onMethodChange  Called when the auto-extraction method select changes;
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

  // ---- Strength slider -----------------------------------------------------
  if (!_container.querySelector('#strength-slider')) {
    _container.appendChild(buildRangeRow({
      id: 'strength-slider',
      label: 'Strength',
      min: 0,
      max: 100,
      value: state.strength,
      onChange: handleStrengthChange,
    }));
  }

  // ---- Softness slider -----------------------------------------------------
  if (!_container.querySelector('#softness-slider')) {
    _container.appendChild(buildRangeRow({
      id: 'softness-slider',
      label: 'Softness',
      min: 0,
      max: 100,
      value: state.softness,
      onChange: handleSoftnessChange,
    }));
  }

  // ---- Tonal correction checkbox ------------------------------------------
  if (!_container.querySelector('#tonal-correction')) {
    const checkRow = document.createElement('label');
    checkRow.className = 'control-checkbox';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'tonal-correction';
    checkbox.checked = state.tonalCorrection;

    checkbox.addEventListener('change', handleTonalChange);

    checkRow.appendChild(checkbox);
    checkRow.appendChild(document.createTextNode(' Tonal correction'));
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

  const strength = _container.querySelector<HTMLInputElement>('#strength-slider');
  if (strength) strength.value = String(state.strength);

  const softness = _container.querySelector<HTMLInputElement>('#softness-slider');
  if (softness) softness.value = String(state.softness);

  const tonal = _container.querySelector<HTMLInputElement>('#tonal-correction');
  if (tonal) tonal.checked = state.tonalCorrection;
}

// ---------------------------------------------------------------------------
// Range row helper
// ---------------------------------------------------------------------------

interface RangeRowOptions {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}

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

  input.addEventListener('input', () => opts.onChange(Number(input.value)));

  row.appendChild(label);
  row.appendChild(input);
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

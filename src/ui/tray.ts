/**
 * tray.ts — Color Tray: swatch display, source badges, and downstream gating.
 *
 * Responsibilities:
 *   - Render each PickedColor as a list item: swatch, hex, name, source badge,
 *     remove button (Requirements 5.1, 5.2).
 *   - Gate: when tray count < 3, disable harmony selector, adjustments, and
 *     guide panel sections (Requirement 5.3).
 *   - Gate: when tray count ≥ 3, enable those sections (Requirement 5.4).
 *   - On remove: splice the entry from state.colors, call onStateChange, and
 *     re-evaluate the gate (Requirement 5.5).
 *
 * This module has no dependency on the Canvas API or Web Worker.
 */

import type { AppState, PickedColor } from '../types.js';
import { approximateColorName } from '../lib/colorName.js';

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

/** Container element the tray renders into. */
let _container: HTMLElement | null = null;

/** The <ul> list element that holds swatch <li> items. */
let _listEl: HTMLUListElement | null = null;

/** Callback supplied by main.ts for state mutations. */
let _onStateChange: ((state: AppState) => void) | null = null;

/** Live reference to the app state (updated by render()). */
let _state: AppState | null = null;

/** Whether worker analysis is currently running. */
let _loading = false;

/** Whether an image has been loaded and manual picking is available. */
let _imageLoaded = false;

/** Timer id for auto-hiding the tray-full notice. */
let _noticeTimer: ReturnType<typeof setTimeout> | null = null;

const TRAY_FULL_MESSAGE = '5 colors maximum — remove one to pick another.';
const NOTICE_DURATION_MS = 3000;

/** IDs of sections to gate. Used for DOM lookup on each render. */
const GATED_SECTION_IDS = [
  'harmony-section',
  'adjustments-section',
  'guide-section',
] as const;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Wire up the tray module.
 *
 * @param container    Host element the tray should be rendered into.
 * @param state        Current app state.
 * @param onStateChange  Called with the mutated state when colors are removed.
 */
export function init(
  container: HTMLElement,
  state: AppState,
  onStateChange: (state: AppState) => void,
): void {
  _container = container;
  _state = state;
  _onStateChange = onStateChange;
  render(state);
}

/**
 * Re-render the tray and update the downstream gate.
 * Safe to call repeatedly; replaces list contents in-place.
 */
export function render(state: AppState): void {
  _state = state;

  if (!_container) return;

  // Ensure the section wrapper exists.
  ensureSection();

  // Ensure the <ul> element exists inside the section.
  if (!_listEl) {
    _listEl = _container.querySelector<HTMLUListElement>('ul.color-tray');
  }
  if (!_listEl) return;

  // Clear existing items and rebuild. Worker analysis temporarily replaces
  // the swatches with three same-size placeholders.
  _listEl.textContent = '';
  _listEl.setAttribute('aria-busy', String(_loading));

  if (_loading) {
    for (let i = 0; i < 3; i += 1) {
      _listEl.appendChild(buildSkeletonItem());
    }
  } else {
    for (const color of state.colors) {
      _listEl.appendChild(buildSwatchItem(color));
    }
  }

  // Show/hide empty-state hint.
  updateEmptyHint(state.colors.length, _loading);

  // Apply or lift the downstream gate.
  applyGate(state.colors.length);
}

/** Show or hide the loading skeleton while the analysis Worker runs. */
export function setLoading(loading: boolean): void {
  _loading = loading;
  if (_state) render(_state);
}

/** Show the manual-picking hint once an image is available. */
export function setImageLoaded(loaded: boolean): void {
  _imageLoaded = loaded;
  if (!_container) return;
  const hint = _container.querySelector<HTMLParagraphElement>('p.dim');
  if (hint) hint.hidden = !loaded;
}

/** Show the tray-full notice below the list for three seconds. */
export function showTrayFullNotice(): void {
  if (!_container) return;

  const notice = _container.querySelector<HTMLParagraphElement>('p.notice');
  if (!notice) return;

  notice.textContent = TRAY_FULL_MESSAGE;
  notice.hidden = false;

  if (_noticeTimer !== null) clearTimeout(_noticeTimer);
  _noticeTimer = setTimeout(() => {
    notice.hidden = true;
    _noticeTimer = null;
  }, NOTICE_DURATION_MS);
}

// ---------------------------------------------------------------------------
// Section setup
// ---------------------------------------------------------------------------

/**
 * Ensure the tray section wrapper and <ul> exist inside the container.
 * Idempotent — only creates elements when they are absent.
 */
function ensureSection(): void {
  if (!_container) return;

  if (!_container.querySelector('h2')) {
    const heading = document.createElement('h2');
    heading.textContent = '2 — Colors';
    _container.appendChild(heading);
  }

  if (!_container.querySelector('.tray-empty-hint')) {
    const hint = document.createElement('p');
    hint.className = 'tray-empty-hint';
    hint.textContent = 'Upload an image, then click the canvas or run auto-extraction to add colors (3–5 needed).';
    _container.appendChild(hint);
  }

  let list = _container.querySelector<HTMLUListElement>('ul.color-tray');
  if (!list) {
    list = document.createElement('ul');
    list.className = 'color-tray';
    list.setAttribute('aria-label', 'Color tray');
    _container.appendChild(list);
  }
  _listEl = list;

  if (!_container.querySelector('p.notice')) {
    const notice = document.createElement('p');
    notice.className = 'notice';
    notice.setAttribute('aria-live', 'polite');
    notice.hidden = true;
    _container.appendChild(notice);
  }

  if (!_container.querySelector('p.dim')) {
    const hint = document.createElement('p');
    hint.className = 'dim';
    hint.textContent = 'Click the image above to pick colors manually.';
    hint.hidden = !_imageLoaded;
    _container.appendChild(hint);
  }
}

// ---------------------------------------------------------------------------
// Swatch item construction
// ---------------------------------------------------------------------------

/**
 * Build a single <li> element for a PickedColor.
 *
 * Layout:
 *   [swatch div] [hex] [color name] [source badge] [remove button]
 */
function buildSwatchItem(color: PickedColor): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'tray-item';
  li.dataset.colorId = color.id;

  const colorName = approximateColorName(color.hsl);

  // ---- Color swatch --------------------------------------------------------
  const swatch = document.createElement('div');
  swatch.className = 'swatch-color';
  swatch.style.background = color.hex;
  swatch.setAttribute('aria-hidden', 'true');

  // ---- Hex value -----------------------------------------------------------
  const hexSpan = document.createElement('span');
  hexSpan.className = 'swatch-hex';
  hexSpan.textContent = color.hex;

  // ---- Approximate color name ---------------------------------------------
  const nameSpan = document.createElement('span');
  nameSpan.className = 'swatch-name';
  nameSpan.textContent = colorName;

  // ---- Source badge --------------------------------------------------------
  const badge = document.createElement('span');
  badge.className = `badge badge--${color.source}`;
  badge.textContent = color.source;
  badge.setAttribute('aria-label', `Source: ${color.source}`);

  // ---- Remove button -------------------------------------------------------
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'swatch-remove';
  removeBtn.setAttribute('aria-label', `Remove ${colorName}`);
  removeBtn.textContent = '×';
  removeBtn.addEventListener('click', () => handleRemove(color.id));

  // ---- Assemble ------------------------------------------------------------
  li.appendChild(swatch);
  li.appendChild(hexSpan);
  li.appendChild(nameSpan);
  li.appendChild(badge);
  li.appendChild(removeBtn);

  return li;
}

/** Build one placeholder shown in place of swatches during analysis. */
function buildSkeletonItem(): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'swatch-skeleton';
  li.setAttribute('aria-hidden', 'true');
  return li;
}

// ---------------------------------------------------------------------------
// Remove handler
// ---------------------------------------------------------------------------

/**
 * Remove the color with the given id from state.colors, then propagate
 * the state change and re-render the tray.
 */
function handleRemove(id: string): void {
  if (!_state || !_onStateChange) return;

  const updated: AppState = {
    ..._state,
    colors: _state.colors.filter(c => c.id !== id),
  };

  _onStateChange(updated);
  render(updated);
}

// ---------------------------------------------------------------------------
// Gate logic
// ---------------------------------------------------------------------------

/**
 * Enable or disable the downstream sections (harmony, adjustments, guide)
 * based on whether the tray has at least 3 colors.
 *
 * Uses two mechanisms in order of preference:
 *   1. The `data-tray-gate` attribute — any element in the document with
 *      this attribute participates in the gate, regardless of ID/class.
 *      This lets future UI modules opt-in without coupling to specific IDs.
 *   2. Well-known section IDs (`GATED_SECTION_IDS`) — looked up each call
 *      so they don't need to exist at init time.
 *
 * "Disabled" means:
 *   - `aria-disabled="true"` on the element.
 *   - All interactive children (inputs, buttons, selects) gain `disabled`.
 *   - A `data-tray-disabled` class is added for CSS targeting.
 */
function applyGate(colorCount: number): void {
  const enabled = colorCount >= 3;

  // Collect gated elements.
  const gatedElements = new Set<HTMLElement>();

  // 1. data-tray-gate attribute (opt-in by any future module).
  document.querySelectorAll<HTMLElement>('[data-tray-gate]').forEach(el => {
    gatedElements.add(el);
  });

  // 2. Well-known IDs.
  for (const id of GATED_SECTION_IDS) {
    const el = document.getElementById(id);
    if (el) gatedElements.add(el);
  }

  for (const el of gatedElements) {
    setGated(el, !enabled);
  }
}

/**
 * Apply or remove the disabled state on a section element and its
 * interactive descendants.
 */
function setGated(section: HTMLElement, disabled: boolean): void {
  if (disabled) {
    section.setAttribute('aria-disabled', 'true');
    section.classList.add('tray-gated');
    // Disable all interactive children.
    section.querySelectorAll<HTMLElement>('input, button, select, textarea').forEach(el => {
      (el as HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement).disabled = true;
    });
  } else {
    section.removeAttribute('aria-disabled');
    section.classList.remove('tray-gated');
    // Re-enable interactive children.
    section.querySelectorAll<HTMLElement>('input, button, select, textarea').forEach(el => {
      (el as HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement).disabled = false;
    });
  }
}

// ---------------------------------------------------------------------------
// Empty-state hint
// ---------------------------------------------------------------------------

function updateEmptyHint(colorCount: number, loading: boolean): void {
  if (!_container) return;
  const hint = _container.querySelector<HTMLElement>('.tray-empty-hint');
  if (!hint) return;
  hint.style.display = colorCount === 0 && !loading ? '' : 'none';
}

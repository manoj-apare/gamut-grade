/**
 * main.ts — Gamut Grade entry point.
 *
 * Holds the single app state object and wires together all UI modules.
 * The full pipeline — assignZones → applyHarmony → mapToDtGrade →
 * buildGuide — runs inside guide-panel.ts, debounced to ~100 ms, and is
 * triggered every time onStateChange is called (Requirements 10.1, 11.4).
 *
 * State representation invariant (Requirement 15.5): all colors travel as
 * { r, g, b } or { h, s, l } throughout; DtZoneValues / DtGrade are
 * produced only inside darktableMap.ts and consumed only by guide.ts and
 * guide-panel.ts.
 *
 * Task 11 added Web Worker dispatch, method-change handling, and color
 * merging (auto-extracted colors replaced, manual ones preserved).
 * Task 21 completes the full pipeline wiring.
 */

import type { AppState, PickedColor, AnalysisResult } from './types.js';
import { init as initUpload, render as renderUpload } from './ui/upload.js';
import {
  init as initCanvasPicker,
  clearIndicator,
  syncPickIndicators,
} from './ui/canvas-picker.js';
import {
  init as initTray,
  render as renderTray,
  setLoading as setTrayLoading,
  setImageLoaded as setTrayImageLoaded,
  showTrayFullNotice,
} from './ui/tray.js';
import { init as initControls, render as renderControls } from './ui/controls.js';
import { init as initHarmonySelect, render as renderHarmonySelect } from './ui/harmony-select.js';
import { init as initGuidePanel, render as renderGuidePanel } from './ui/guide-panel.js';
import { init as initTheme } from './ui/theme.js';

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

const state: AppState = {
  colors: [],
  colorMethod: 'histogram',
  scheme: null,
  strength: 50,
  softness: 50,
  tonalCorrection: false,
  analysis: null,
};

// ---------------------------------------------------------------------------
// Web Worker
// ---------------------------------------------------------------------------

const analyzeWorker = new Worker(
  new URL('./workers/analyze.worker.ts', import.meta.url),
  { type: 'module' },
);

/**
 * The downscaled ImageData from the most recent successful JPEG load.
 * Stored so that a method-change can re-run analysis without re-upload.
 */
let lastAnalysisImageData: ImageData | null = null;

// ---------------------------------------------------------------------------
// Worker message handler
// ---------------------------------------------------------------------------

analyzeWorker.onmessage = (event: MessageEvent) => {
  setAnalyzing(false);

  const data = event.data as AnalysisResult | { type: 'error'; message: string };

  if ('type' in data && data.type === 'error') {
    showExtractionError(`Analysis failed: ${data.message}`);
    return;
  }

  // Successful AnalysisResult — merge colors into state.
  const result = data as AnalysisResult;

  // Replace auto-extracted colors (histogram / kmeans) while keeping manual picks.
  const manualColors = state.colors.filter(c => c.source === 'manual');
  const autoColors: PickedColor[] = result.colors;

  state.colors = [...autoColors, ...manualColors];
  state.analysis = result;

  onStateChange(state);};

analyzeWorker.onerror = (err: ErrorEvent) => {
  setAnalyzing(false);
  showExtractionError(`Worker error: ${err.message}`);
};

// ---------------------------------------------------------------------------
// Worker dispatch helpers
// ---------------------------------------------------------------------------

/** Post an AnalyzeRequest to the worker using the current method and imageData. */
function runAnalysis(imageData: ImageData): void {
  clearExtractionError();
  setAnalyzing(true);
  analyzeWorker.postMessage({ imageData, method: state.colorMethod });
}

// ---------------------------------------------------------------------------
// Card state management (Requirements 12.6, 12.7)
// ---------------------------------------------------------------------------

/**
 * Reflects the current app state onto the five step-card sections:
 *   Cards 1–2: always enabled
 *   Cards 3–4: locked when fewer than 3 colors are picked
 *   Card 5:    locked when fewer than 3 colors OR no scheme is selected
 *
 * "Locked" means aria-disabled="true" on the section plus disabled=true on
 * every interactive descendant (input, button, select, textarea).
 */
function updateCardStates(s: AppState): void {
  const trayReady = s.colors.length >= 3;
  const guideReady = trayReady && s.scheme !== null;

  const lock = (id: string, locked: boolean): void => {
    const el = document.getElementById(id);
    if (!el) return;

    if (locked) {
      el.setAttribute('aria-disabled', 'true');
    } else {
      el.removeAttribute('aria-disabled');
    }

    // Propagate disabled to interactive children so keyboard/AT can't reach them.
    const interactives = el.querySelectorAll<HTMLElement>('input, button, select, textarea');
    interactives.forEach(child => {
      if (locked) {
        (child as HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement).disabled = true;
      } else {
        (child as HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement).disabled = false;
      }
    });
  };

  // Cards 1 and 2 are always enabled.
  lock('upload-section', false);
  lock('tray-section', false);

  // Cards 3 and 4 require at least 3 colors.
  lock('harmony-section', !trayReady);
  lock('adjustments-section', !trayReady);

  // Card 5 requires colors + scheme.
  lock('guide-section', !guideReady);
}

// ---------------------------------------------------------------------------
// State change handler — called by UI modules when state mutates.
// ---------------------------------------------------------------------------

function onStateChange(next: AppState): void {
  // Rebuild rings from the manual colors remaining after every tray update.
  syncPickIndicators(next.colors);

  Object.assign(state, next);
  renderTray(state);
  renderHarmonySelect(state);
  renderControls(state);
  renderGuidePanel(state);
  updateCardStates(state);
}

// ---------------------------------------------------------------------------
// Analysis image callback — receives the downscaled ImageData from upload.ts.
// ---------------------------------------------------------------------------

function onAnalysisImage(data: ImageData | null): void {
  // Clear manual pick rings whenever a new image is loaded.
  clearIndicator();
  setTrayImageLoaded(data !== null);

  if (data === null) {
    lastAnalysisImageData = null;
    // Clear auto-extracted colors if the image was cleared.
    state.colors = state.colors.filter(c => c.source === 'manual');
    state.analysis = null;
    onStateChange(state);
    return;
  }

  lastAnalysisImageData = data;
  runAnalysis(data);
}

// ---------------------------------------------------------------------------
// Method change callback — called by controls.ts on <select> change.
// ---------------------------------------------------------------------------

function onMethodChange(_method: 'histogram' | 'kmeans'): void {
  if (lastAnalysisImageData === null) return;
  runAnalysis(lastAnalysisImageData);
}

// ---------------------------------------------------------------------------
// Manual pick handler — called by canvas-picker when a pick is confirmed.
// ---------------------------------------------------------------------------

function onManualPick(color: PickedColor): void {
  state.colors = [...state.colors, color];
  onStateChange(state);
}

// ---------------------------------------------------------------------------
// UI helpers — loading / error state
// ---------------------------------------------------------------------------

/** Add/remove an analyzing indicator on the upload section. */
function setAnalyzing(active: boolean): void {
  setTrayLoading(active);

  const uploadSection = document.getElementById('upload-section');
  if (!uploadSection) return;

  // Toggle .analyzing on the canvas frame so CSS dims it (opacity 0.6, cursor wait).
  const canvasFrame = uploadSection.querySelector<HTMLElement>('.canvas-frame');
  if (canvasFrame) {
    canvasFrame.classList.toggle('analyzing', active);
  }

  if (active) {
    uploadSection.classList.add('analyzing');
    // Disable the method select while analysis runs.
    const methodSelect = document.getElementById('method-select') as HTMLSelectElement | null;
    if (methodSelect) methodSelect.disabled = true;
  } else {
    uploadSection.classList.remove('analyzing');
    const methodSelect = document.getElementById('method-select') as HTMLSelectElement | null;
    if (methodSelect) methodSelect.disabled = false;
  }
}

/** Show an inline extraction error message in the upload section. */
function showExtractionError(message: string): void {
  // Reuse the upload error element if present; otherwise create one in the
  // upload section so it is adjacent to the analysis controls.
  let errorEl = document.getElementById('extraction-error') as HTMLElement | null;
  if (!errorEl) {
    errorEl = document.createElement('p');
    errorEl.id = 'extraction-error';
    errorEl.role = 'alert';
    const uploadSection = document.getElementById('upload-section');
    if (uploadSection) uploadSection.appendChild(errorEl);
    else document.body.appendChild(errorEl);
  }
  errorEl.textContent = message;
  errorEl.style.display = '';
}

/** Hide the inline extraction error message. */
function clearExtractionError(): void {
  const errorEl = document.getElementById('extraction-error');
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.style.display = 'none';
  }
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

function bootstrap(): void {
  // Apply saved theme before first paint (inline script in index.html handles
  // the very first render; here we just wire up the toggle button).
  const themeBtn = document.getElementById('theme-toggle') as HTMLButtonElement | null;
  if (themeBtn) {
    initTheme(themeBtn);
  }

  const uploadSection = document.getElementById('upload-section');
  if (uploadSection) {
    renderUpload(uploadSection);
  }

  initUpload(state, onStateChange, onAnalysisImage);

  // Bind canvas picker after upload.ts has rendered the canvas element.
  const canvas = document.getElementById('upload-canvas') as HTMLCanvasElement | null;
  if (canvas) {
    initCanvasPicker(
      canvas,
      () => state.colors,
      onManualPick,
      showTrayFullNotice,
    );
  }

  // Initialise the color tray below the upload section.
  const traySection = document.getElementById('tray-section');
  if (traySection) {
    initTray(traySection, state, onStateChange);
  }

  // Initialise the controls section (method select + sliders + checkbox).
  // Placed in the adjustments section so the method select is grouped with
  // the other analysis controls; it is intentionally positioned before the
  // harmony and guide sections which are gated by tray count.
  const adjustmentsSection = document.getElementById('adjustments-section');
  if (adjustmentsSection) {
    initControls(adjustmentsSection, state, onStateChange, onMethodChange);
  }

  // Initialise the harmony scheme selector.
  const harmonySection = document.getElementById('harmony-section');
  if (harmonySection) {
    initHarmonySelect(harmonySection, state, onStateChange);
  }

  // Initialise the guide panel.
  const guideSection = document.getElementById('guide-section');
  if (guideSection) {
    initGuidePanel(guideSection, state);
  }

  // Set initial card lock states (cards 3-5 start locked; no colors yet).
  updateCardStates(state);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}

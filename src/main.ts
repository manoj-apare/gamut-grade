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
import { init as initCanvasPicker, clearIndicator } from './ui/canvas-picker.js';
import { init as initTray, render as renderTray } from './ui/tray.js';
import { init as initControls, render as renderControls } from './ui/controls.js';
import { init as initHarmonySelect, render as renderHarmonySelect } from './ui/harmony-select.js';
import { init as initGuidePanel, render as renderGuidePanel } from './ui/guide-panel.js';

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

  onStateChange(state);
};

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
// State change handler — called by UI modules when state mutates.
// ---------------------------------------------------------------------------

function onStateChange(next: AppState): void {
  Object.assign(state, next);
  renderTray(state);
  renderHarmonySelect(state);
  renderControls(state);
  renderGuidePanel(state);
}

// ---------------------------------------------------------------------------
// Analysis image callback — receives the downscaled ImageData from upload.ts.
// ---------------------------------------------------------------------------

function onAnalysisImage(data: ImageData | null): void {
  // Clear manual pick rings whenever a new image is loaded.
  clearIndicator();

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
  const uploadSection = document.getElementById('upload-section');
  if (!uploadSection) return;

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
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}

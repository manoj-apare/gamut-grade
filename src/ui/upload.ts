/**
 * upload.ts — JPEG file upload handling and canvas display.
 *
 * Responsibilities:
 *   - Render file input, full-resolution canvas, and inline error element.
 *   - Validate that the selected file is image/jpeg; reject others with an
 *     inline error message, no canvas draw.
 *   - On valid JPEG: draw the full image to the display canvas; produce a
 *     downscaled analysis copy (long edge ≤ ANALYSIS_MAX_PX) and hand its
 *     ImageData back via the onAnalysisImage callback.
 *   - On img.onerror: show inline error, clear the display canvas.
 *
 * DOM access is confined to this module; core lib functions have no DOM deps.
 */

import { ANALYSIS_MAX_PX } from '../lib/constants.js';
import type { AppState } from '../types.js';

// ---------------------------------------------------------------------------
// Module-level DOM refs — populated by init()
// ---------------------------------------------------------------------------

let fileInput: HTMLInputElement | null = null;
let displayCanvas: HTMLCanvasElement | null = null;
let errorEl: HTMLElement | null = null;

/**
 * The last successfully decoded full-resolution image.
 * Stored so render() can redraw if the host resizes the canvas.
 */
let currentImage: HTMLImageElement | null = null;

/**
 * Callback invoked with the downscaled ImageData whenever a new image loads.
 * Also called with null when the canvas is cleared.
 */
type AnalysisImageCallback = (data: ImageData | null) => void;
let _onAnalysisImage: AnalysisImageCallback = () => {};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Wire up the upload section.
 *
 * @param _state       Current app state (read-only here; upload mutates via callback).
 * @param onStateChange  Called with an updated copy of state after a successful load.
 * @param onAnalysisImage  Called with the downscaled ImageData (or null on clear).
 * @returns Cleanup function that removes the event listener.
 */
export function init(
  _state: AppState,
  onStateChange: (state: AppState) => void,
  onAnalysisImage: AnalysisImageCallback = () => {},
): () => void {
  _onAnalysisImage = onAnalysisImage;

  // Locate DOM elements created by render() or already in the HTML.
  fileInput = document.getElementById('upload-input') as HTMLInputElement | null;
  displayCanvas = document.getElementById('upload-canvas') as HTMLCanvasElement | null;
  errorEl = document.getElementById('upload-error') as HTMLElement | null;

  if (!fileInput || !displayCanvas || !errorEl) {
    console.warn('upload.ts: expected DOM elements not found — call render() first.');
    return () => {};
  }

  const handleChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    handleFile(file, _state, onStateChange);
  };

  fileInput.addEventListener('change', handleChange);
  return () => fileInput?.removeEventListener('change', handleChange);
}

/**
 * Render (or re-render) the upload section into the given container.
 * Safe to call multiple times; recreates elements only when missing.
 */
export function render(container: HTMLElement): void {
  // --- file input ---
  if (!container.querySelector('#upload-input')) {
    const label = document.createElement('label');
    label.htmlFor = 'upload-input';
    label.textContent = 'Upload JPEG: ';

    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'upload-input';
    input.accept = '.jpg,.jpeg,image/jpeg';

    label.appendChild(input);
    container.appendChild(label);
  }

  // --- inline error message ---
  if (!container.querySelector('#upload-error')) {
    const err = document.createElement('p');
    err.id = 'upload-error';
    err.role = 'alert';
    err.style.display = 'none';
    container.appendChild(err);
  }

  // --- display canvas ---
  if (!container.querySelector('#upload-canvas')) {
    const canvas = document.createElement('canvas');
    canvas.id = 'upload-canvas';
    // Sizing is driven by the loaded image; start collapsed.
    canvas.width = 0;
    canvas.height = 0;
    container.appendChild(canvas);
  }

  // Update module-level refs in case this is the first render.
  fileInput = container.querySelector('#upload-input');
  displayCanvas = container.querySelector('#upload-canvas');
  errorEl = container.querySelector('#upload-error');
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Show an inline error and optionally clear the canvas. */
function showError(message: string, clearCanvas = false): void {
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.style.display = '';
  }
  if (clearCanvas && displayCanvas) {
    const ctx = displayCanvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
    displayCanvas.width = 0;
    displayCanvas.height = 0;
    currentImage = null;
    _onAnalysisImage(null);
  }
}

/** Hide the inline error message. */
function clearError(): void {
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.style.display = 'none';
  }
}

/**
 * Validate and load the selected file.
 * - Rejects non-JPEG types with an inline error.
 * - On success: draws to display canvas, produces downscaled ImageData.
 */
function handleFile(
  file: File | null,
  state: AppState,
  onStateChange: (state: AppState) => void,
): void {
  if (!file) return;

  // Validate MIME type before attempting to decode.
  if (file.type !== 'image/jpeg') {
    showError('Only JPEG images are supported. Please choose a .jpg or .jpeg file.');
    return;
  }

  clearError();

  const url = URL.createObjectURL(file);
  const img = new Image();

  img.onload = () => {
    URL.revokeObjectURL(url);
    currentImage = img;

    // Draw full-resolution image to the display canvas.
    if (displayCanvas) {
      displayCanvas.width = img.naturalWidth;
      displayCanvas.height = img.naturalHeight;
      const ctx = displayCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
      }
    }

    // Build the downscaled analysis copy.
    const analysisData = buildAnalysisCopy(img);
    _onAnalysisImage(analysisData);

    // Notify the app that an image is loaded (analysis will follow via worker).
    onStateChange({ ...state });
  };

  img.onerror = () => {
    URL.revokeObjectURL(url);
    showError('Could not decode the image. The file may be corrupt.', true);
  };

  img.src = url;
}

/**
 * Draw `img` to an off-screen canvas scaled so the long edge ≤ ANALYSIS_MAX_PX,
 * then extract and return the ImageData.
 */
function buildAnalysisCopy(img: HTMLImageElement): ImageData {
  const { naturalWidth: w, naturalHeight: h } = img;
  const scale = Math.min(1, ANALYSIS_MAX_PX / Math.max(w, h));
  const scaledW = Math.max(1, Math.round(w * scale));
  const scaledH = Math.max(1, Math.round(h * scale));

  const offscreen = document.createElement('canvas');
  offscreen.width = scaledW;
  offscreen.height = scaledH;

  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    // Fallback: return an empty 1×1 ImageData so callers never receive null.
    return new ImageData(1, 1);
  }

  ctx.drawImage(img, 0, 0, scaledW, scaledH);
  return ctx.getImageData(0, 0, scaledW, scaledH);
}

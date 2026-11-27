/**
 * canvas-picker.ts — manual color picker on the canvas.
 *
 * Registers a pointerdown listener on the display canvas.  On each pick:
 *   1. Maps the CSS pointer coordinate to the canvas's intrinsic pixel space.
 *   2. Samples a 5×5 neighborhood (clamped at edges) and averages the RGB.
 *   3. Creates a PickedColor with source "manual" and calls onPick.
 *   4. Draws a crosshair ring at the sample point on a persistent overlay canvas.
 *
 * Guards:
 *   - If the tray already holds 5 colors the pick is rejected and a brief
 *     inline notice is shown instead.
 *
 * DOM access is confined to this module; pure color math delegates to
 * colorMath.ts.
 */

import { rgbToHsl, rgbToHex } from '../lib/colorMath.js';
import type { PickedColor, RGB } from '../types.js';

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

/** The display canvas this module is bound to. */
let _canvas: HTMLCanvasElement | null = null;

/** Overlay canvas drawn on top of the display canvas for pick rings. */
let _overlay: HTMLCanvasElement | null = null;

/** Element used to show the tray-full inline notice. */
let _noticeEl: HTMLElement | null = null;

/** Timer id for auto-hiding the tray-full notice. */
let _noticeTimer: ReturnType<typeof setTimeout> | null = null;

/** Coordinates (in CSS pixels, relative to overlay) of each manual pick. */
interface PickCoord {
  id: string;
  cssX: number;
  cssY: number;
  hex: string;
}
let _pickCoords: PickCoord[] = [];

/** Most recent getter for the current color tray. */
let _getColors: (() => PickedColor[]) | null = null;

/** Callback invoked when a valid pick is made. */
let _onPick: ((color: PickedColor) => void) | null = null;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Bind the canvas picker to `canvas`.
 *
 * @param canvas     The display canvas rendered by upload.ts.
 * @param getColors  Returns the current Color_Tray contents (live reference).
 * @param onPick     Called with the new PickedColor when a valid pick is made.
 */
export function init(
  canvas: HTMLCanvasElement,
  getColors: () => PickedColor[],
  onPick: (color: PickedColor) => void,
): void {
  _canvas = canvas;
  _getColors = getColors;
  _onPick = onPick;

  // Create or locate the overlay canvas.
  _overlay = ensureOverlay(canvas);

  // Create or locate the tray-full notice element.
  _noticeEl = ensureNotice(canvas);

  canvas.addEventListener('pointerdown', handlePointerDown);
}

/**
 * Remove all pick rings from the overlay and clear stored coordinates.
 * Call when a new image is loaded.
 */
export function clearIndicator(): void {
  _pickCoords = [];
  redrawOverlay();
}

/**
 * Remove the ring for a specific pick (called when the user removes a swatch).
 *
 * @param id  The PickedColor.id whose ring should be removed.
 */
export function removePickCoord(id: string): void {
  _pickCoords = _pickCoords.filter(p => p.id !== id);
  redrawOverlay();
}

// ---------------------------------------------------------------------------
// Event handler
// ---------------------------------------------------------------------------

function handlePointerDown(event: PointerEvent): void {
  if (!_canvas || !_getColors || !_onPick) return;

  // Guard: reject pick when tray is full.
  const colors = _getColors();
  if (colors.length >= 5) {
    showNotice('5 colors maximum — remove one to pick another.');
    return;
  }

  // Map CSS coordinates → intrinsic canvas coordinates.
  const { x: cssX, y: cssY } = canvasRelativeCoords(event, _canvas);
  const scaleX = _canvas.width / _canvas.clientWidth;
  const scaleY = _canvas.height / _canvas.clientHeight;
  const intrinsicX = cssX * scaleX;
  const intrinsicY = cssY * scaleY;

  // Sample the 5×5 neighborhood.
  const rgb = sampleNeighborhood(_canvas, intrinsicX, intrinsicY, 5);

  const hsl = rgbToHsl(rgb);
  const hex = rgbToHex(rgb);

  const color: PickedColor = {
    id: crypto.randomUUID(),
    source: 'manual',
    rgb,
    hex,
    hsl,
  };

  // Store the CSS-space coordinate for redrawing rings on resize.
  _pickCoords.push({ id: color.id, cssX, cssY, hex });
  redrawOverlay();

  _onPick(color);
}

// ---------------------------------------------------------------------------
// Sampling
// ---------------------------------------------------------------------------

/**
 * Average the RGB values of a neighborhood around (cx, cy) in the canvas's
 * intrinsic pixel space.  The neighborhood is clamped to canvas bounds.
 *
 * @param canvas  The source canvas.
 * @param cx      Center x in intrinsic pixels.
 * @param cy      Center y in intrinsic pixels.
 * @param size    Neighborhood side length (must be odd; typically 5).
 */
function sampleNeighborhood(
  canvas: HTMLCanvasElement,
  cx: number,
  cy: number,
  size: number,
): RGB {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { r: 0, g: 0, b: 0 };

  const half = Math.floor(size / 2);
  const x0 = Math.max(0, Math.round(cx) - half);
  const y0 = Math.max(0, Math.round(cy) - half);
  const x1 = Math.min(canvas.width,  Math.round(cx) + half + 1);
  const y1 = Math.min(canvas.height, Math.round(cy) + half + 1);

  const regionW = x1 - x0;
  const regionH = y1 - y0;

  if (regionW <= 0 || regionH <= 0) return { r: 0, g: 0, b: 0 };

  const imageData = ctx.getImageData(x0, y0, regionW, regionH);
  const data = imageData.data;
  const pixelCount = regionW * regionH;

  let rSum = 0, gSum = 0, bSum = 0;
  for (let i = 0; i < data.length; i += 4) {
    rSum += data[i];
    gSum += data[i + 1];
    bSum += data[i + 2];
    // Alpha (data[i+3]) is not weighted — the image is always opaque JPEG.
  }

  return {
    r: Math.round(rSum / pixelCount),
    g: Math.round(gSum / pixelCount),
    b: Math.round(bSum / pixelCount),
  };
}

// ---------------------------------------------------------------------------
// Overlay canvas
// ---------------------------------------------------------------------------

/**
 * Create (or return the existing) overlay canvas positioned absolutely over
 * the display canvas.  Wraps both in a relative-positioned container div if
 * they are not already wrapped.
 */
function ensureOverlay(canvas: HTMLCanvasElement): HTMLCanvasElement {
  // If the overlay already exists (e.g. init called twice), return it.
  const existing = canvas.parentElement?.querySelector<HTMLCanvasElement>('.pick-overlay');
  if (existing) return existing;

  // Wrap canvas in a container if it isn't already.
  let container = canvas.parentElement;
  if (!container || !container.classList.contains('canvas-container')) {
    const wrapper = document.createElement('div');
    wrapper.className = 'canvas-container';
    wrapper.style.cssText = 'position: relative; display: inline-block;';
    canvas.parentNode?.insertBefore(wrapper, canvas);
    wrapper.appendChild(canvas);
    container = wrapper;
  }

  const overlay = document.createElement('canvas');
  overlay.className = 'pick-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText =
    'position: absolute; inset: 0; pointer-events: none;';

  container.appendChild(overlay);

  // Keep overlay dimensions in sync with the display canvas.
  syncOverlaySize(canvas, overlay);

  // Re-sync whenever the display canvas is resized (e.g. window resize, new
  // image loaded that changes canvas.width/height).
  const resizeObserver = new ResizeObserver(() => {
    syncOverlaySize(canvas, overlay);
    redrawOverlay();
  });
  resizeObserver.observe(canvas);

  return overlay;
}

/** Match overlay CSS size to the display canvas's CSS size. */
function syncOverlaySize(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement): void {
  // The overlay mirrors the canvas's CSS bounding box, not its intrinsic size.
  overlay.style.width  = `${canvas.clientWidth}px`;
  overlay.style.height = `${canvas.clientHeight}px`;
  // Intrinsic overlay size equals CSS size (1 overlay-px = 1 CSS-px for crisp rings).
  overlay.width  = canvas.clientWidth  || canvas.width;
  overlay.height = canvas.clientHeight || canvas.height;
}

/**
 * Redraw all pick-ring indicators on the overlay canvas.
 * Each ring is a filled outer circle in the swatch color plus an inner
 * contrasting stroke so it is visible on any background.
 */
function redrawOverlay(): void {
  if (!_overlay || !_canvas) return;

  syncOverlaySize(_canvas, _overlay);

  const ctx = _overlay.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, _overlay.width, _overlay.height);

  for (const pick of _pickCoords) {
    drawPickRing(ctx, pick.cssX, pick.cssY, pick.hex);
  }
}

/**
 * Draw a crosshair ring at (x, y) in CSS-pixel space.
 *
 * Visual design:
 *   - Outer ring: 2 px stroke in the picked color (hex).
 *   - Inner ring: 1 px stroke in white to ensure contrast on dark areas.
 *   - Crosshair: two short tick lines (3 px each side) aligned to the center.
 */
function drawPickRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hex: string,
): void {
  const OUTER_R = 10;
  const INNER_R = 7;
  const TICK    = 4;   // half-length of the crosshair ticks

  // Outer ring in the swatch color.
  ctx.beginPath();
  ctx.arc(x, y, OUTER_R, 0, Math.PI * 2);
  ctx.strokeStyle = hex;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Inner white ring for contrast.
  ctx.beginPath();
  ctx.arc(x, y, INNER_R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Crosshair ticks.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1;

  // Horizontal tick.
  ctx.beginPath();
  ctx.moveTo(x - TICK, y);
  ctx.lineTo(x + TICK, y);
  ctx.stroke();

  // Vertical tick.
  ctx.beginPath();
  ctx.moveTo(x, y - TICK);
  ctx.lineTo(x, y + TICK);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Tray-full notice
// ---------------------------------------------------------------------------

/**
 * Find or create a paragraph element that sits below the canvas container
 * and displays short-lived notices (e.g. tray full).
 */
function ensureNotice(canvas: HTMLCanvasElement): HTMLElement {
  const container = canvas.parentElement ?? document.body;

  let notice = container.parentElement?.querySelector<HTMLElement>('.picker-notice');
  if (!notice) {
    notice = document.createElement('p');
    notice.className = 'picker-notice';
    notice.setAttribute('aria-live', 'polite');
    notice.style.display = 'none';
    // Insert after the container element.
    const ref = container.parentElement ?? document.body;
    ref.appendChild(notice);
  }
  return notice;
}

/** Show a notice for 3 seconds then hide it. */
function showNotice(message: string): void {
  if (!_noticeEl) return;

  _noticeEl.textContent = message;
  _noticeEl.style.display = '';

  if (_noticeTimer !== null) clearTimeout(_noticeTimer);
  _noticeTimer = setTimeout(() => {
    if (_noticeEl) _noticeEl.style.display = 'none';
    _noticeTimer = null;
  }, 3000);
}

// ---------------------------------------------------------------------------
// Coordinate helpers
// ---------------------------------------------------------------------------

/**
 * Return the pointer's CSS coordinates relative to the canvas's top-left
 * corner, taking scroll and bounding-box offset into account.
 */
function canvasRelativeCoords(
  event: PointerEvent,
  canvas: HTMLCanvasElement,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

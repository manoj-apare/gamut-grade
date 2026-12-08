/**
 * canvas-picker.ts — manual color picker on the canvas.
 *
 * Registers a pointerdown listener on the display canvas.  On each pick:
 *   1. Maps the CSS pointer coordinate to the canvas's intrinsic pixel space.
 *   2. Samples a 5×5 neighborhood (clamped at edges) and averages the RGB.
 *   3. Creates a PickedColor with source "manual" and calls onPick.
 *   4. Draws a two-circle pick ring on a persistent overlay canvas.
 *
 * Guards:
 *   - If the tray already holds 5 colors the pick is rejected and the caller
 *     is asked to show the tray's brief inline notice instead.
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

/** Intrinsic image-canvas coordinates of each manual pick. */
interface PickCoord {
  id: string;
  x: number;
  y: number;
}
let _pickCoords: PickCoord[] = [];

/** Most recent getter for the current color tray. */
let _getColors: (() => PickedColor[]) | null = null;

/** Callback invoked when a valid pick is made. */
let _onPick: ((color: PickedColor) => void) | null = null;

/** Callback invoked when a pick is rejected because the tray is full. */
let _onTrayFull: (() => void) | null = null;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Bind the canvas picker to `canvas`.
 *
 * @param canvas     The display canvas rendered by upload.ts.
 * @param getColors  Returns the current Color_Tray contents (live reference).
 * @param onPick     Called with the new PickedColor when a valid pick is made.
 * @param onTrayFull Called when a pick is rejected at the five-color limit.
 */
export function init(
  canvas: HTMLCanvasElement,
  getColors: () => PickedColor[],
  onPick: (color: PickedColor) => void,
  onTrayFull: () => void,
): void {
  _canvas = canvas;
  _getColors = getColors;
  _onPick = onPick;
  _onTrayFull = onTrayFull;

  // Create or locate the overlay canvas.
  _overlay = ensureOverlay(canvas);

  canvas.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('resize', handleWindowResize);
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

/**
 * Reconcile rings with the tray after an add, remove, or auto-extraction.
 * Only manual colors can have rings; stale coordinates are discarded.
 */
export function syncPickIndicators(colors: PickedColor[]): void {
  const manualIds = new Set(
    colors.filter(color => color.source === 'manual').map(color => color.id),
  );
  _pickCoords = _pickCoords.filter(pick => manualIds.has(pick.id));
  redrawOverlay(colors);
}

// ---------------------------------------------------------------------------
// Event handler
// ---------------------------------------------------------------------------

function handleWindowResize(): void {
  // redrawOverlay() remaps intrinsic picks through the current CSS/intrinsic
  // ratio, so rings stay anchored to the same image pixels after a resize.
  redrawOverlay();
}

function handlePointerDown(event: PointerEvent): void {
  if (!_canvas || !_getColors || !_onPick) return;

  // Guard: reject pick when tray is full.
  const colors = _getColors();
  if (colors.length >= 5) {
    _onTrayFull?.();
    return;
  }

  // Map CSS coordinates → intrinsic canvas coordinates.
  const { x: cssX, y: cssY } = canvasRelativeCoords(event, _canvas);
  const rect = _canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const scaleX = _canvas.width / rect.width;
  const scaleY = _canvas.height / rect.height;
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

  // Keep the canonical coordinate in image pixels so resizing is lossless.
  _pickCoords.push({ id: color.id, x: intrinsicX, y: intrinsicY });
  redrawOverlay([...colors, color]);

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
    wrapper.style.position = 'relative';
    canvas.parentNode?.insertBefore(wrapper, canvas);
    wrapper.appendChild(canvas);
    container = wrapper;
  }
  container.style.position = 'relative';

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
    redrawOverlay();
  });
  resizeObserver.observe(canvas);

  return overlay;
}

/** Match overlay CSS size to the display canvas's CSS size. */
function syncOverlaySize(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement): void {
  const rect = canvas.getBoundingClientRect();
  const cssWidth = rect.width || canvas.clientWidth;
  const cssHeight = rect.height || canvas.clientHeight;

  overlay.style.width = `${cssWidth}px`;
  overlay.style.height = `${cssHeight}px`;
  // One overlay unit is approximately one CSS pixel, keeping ring sizes fixed.
  overlay.width = Math.max(1, Math.round(cssWidth));
  overlay.height = Math.max(1, Math.round(cssHeight));
}

/** Clear the overlay and redraw one ring for each current manual pick. */
function redrawOverlay(colors: PickedColor[] = _getColors?.() ?? []): void {
  if (!_overlay || !_canvas) return;

  syncOverlaySize(_canvas, _overlay);

  const ctx = _overlay.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, _overlay.width, _overlay.height);

  const rect = _canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0 || _canvas.width === 0 || _canvas.height === 0) return;

  const scaleX = _canvas.width / rect.width;
  const scaleY = _canvas.height / rect.height;
  const overlayScaleX = _overlay.width / rect.width;
  const overlayScaleY = _overlay.height / rect.height;
  const manualColors = new Map(
    colors
      .filter(color => color.source === 'manual')
      .map(color => [color.id, color] as const),
  );
  const accent = getComputedStyle(document.documentElement)
    .getPropertyValue('--accent').trim() || '#fff';

  for (const pick of _pickCoords) {
    const color = manualColors.get(pick.id);
    if (!color) continue;

    // Convert the stored image coordinate back through the current
    // CSS-to-intrinsic ratio, then into the overlay's rounded pixel grid.
    const x = (pick.x / scaleX) * overlayScaleX;
    const y = (pick.y / scaleY) * overlayScaleY;
    drawPickRing(ctx, x, y, color.hex, accent);
  }
}

/** Draw the two-circle pick indicator in CSS-pixel-sized overlay units. */
function drawPickRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hex: string,
  accent: string,
): void {
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.strokeStyle = hex;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  ctx.stroke();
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

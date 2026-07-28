import { samplePixelFromCanvas, rgbToHsl, rgbToHex, getColorName } from '../lib/colorMath.js';

/**
 * ColorPicker component - click on canvas to sample colors
 */

let colorIdCounter = 0;

export class ColorPicker {
  /**
   * @param {HTMLElement} container - DOM element to render into
   * @param {Object} imageData - { canvas, ctx, image } from ImageUpload
   * @param {Function} onColorsChange - Callback when colors are picked/removed
   *        Callback receives array of picked colors
   */
  constructor(container, imageData, onColorsChange) {
    this.container = container;
    this.imageData = imageData;
    this.onColorsChange = onColorsChange;

    this.colors = [];
    this.maxColors = 5;
    this.minColors = 3;

    this.setupCanvas();
    this.render();
  }

  setupCanvas() {
    const { canvas } = this.imageData;

    // Add click listener to canvas
    canvas.addEventListener('click', (e) => this.handleCanvasClick(e));
    canvas.style.cursor = 'crosshair';

    // Display instruction
    const infoEl = document.createElement('div');
    infoEl.className = 'info';
    infoEl.textContent = `Click on the image to pick colors (minimum ${this.minColors}, maximum ${this.maxColors}). The app will average a small area around your click to reduce noise.`;
    this.container.insertBefore(infoEl, this.container.firstChild);
  }

  handleCanvasClick(event) {
    if (this.colors.length >= this.maxColors) {
      alert(`You can pick maximum ${this.maxColors} colors.`);
      return;
    }

    // Get canvas coordinates
    const rect = this.imageData.canvas.getBoundingClientRect();
    const canvasX = Math.round((event.clientX - rect.left) * (this.imageData.canvas.width / rect.width));
    const canvasY = Math.round((event.clientY - rect.top) * (this.imageData.canvas.height / rect.height));

    // Sample pixel (5×5 neighborhood average)
    const rgb = samplePixelFromCanvas(this.imageData.ctx, canvasX, canvasY, 5);
    const hsl = rgbToHsl(rgb);
    const hex = rgbToHex(rgb);
    const name = getColorName(hsl);

    // Create picked color object
    const pickedColor = {
      id: `color_${colorIdCounter++}`,
      rgb,
      hex,
      hsl,
      name,
    };

    this.colors.push(pickedColor);
    this.render();
    this.notifyChange();
  }

  removeColor(id) {
    this.colors = this.colors.filter((c) => c.id !== id);
    this.render();
    this.notifyChange();
  }

  notifyChange() {
    if (this.onColorsChange) {
      this.onColorsChange(this.colors);
    }
  }

  render() {
    // Find or create swatch tray
    let swatchTray = this.container.querySelector('.swatch-tray');
    if (!swatchTray) {
      swatchTray = document.createElement('div');
      swatchTray.className = 'swatch-tray';
      this.container.appendChild(swatchTray);
    }

    swatchTray.innerHTML = '';

    if (this.colors.length === 0) {
      const placeholder = document.createElement('p');
      placeholder.textContent = 'No colors picked yet. Click on the image to start.';
      placeholder.style.color = '#999';
      swatchTray.appendChild(placeholder);
      return;
    }

    for (const color of this.colors) {
      const swatch = document.createElement('div');
      swatch.className = 'swatch';

      const colorBox = document.createElement('div');
      colorBox.className = 'swatch-color';
      colorBox.style.backgroundColor = `#${color.hex}`;

      const hexLabel = document.createElement('div');
      hexLabel.className = 'swatch-hex';
      hexLabel.textContent = `#${color.hex.toUpperCase()}`;

      const nameLabel = document.createElement('div');
      nameLabel.className = 'swatch-name';
      nameLabel.textContent = color.name;

      const removeBtn = document.createElement('button');
      removeBtn.className = 'swatch-remove';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => this.removeColor(color.id));

      swatch.appendChild(colorBox);
      swatch.appendChild(hexLabel);
      swatch.appendChild(nameLabel);
      swatch.appendChild(removeBtn);

      swatchTray.appendChild(swatch);
    }
  }
}

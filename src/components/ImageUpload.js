/**
 * ImageUpload component - handles file upload and canvas rendering
 */

export class ImageUpload {
  /**
   * @param {HTMLElement} container - DOM element to render into
   * @param {Function} onImageLoaded - Callback when image is ready for color picking
   *        Callback receives { canvas, ctx, image }
   */
  constructor(container, onImageLoaded) {
    this.container = container;
    this.onImageLoaded = onImageLoaded;
    this.image = null;
    this.canvas = null;
    this.ctx = null;

    this.render();
  }

  render() {
    this.container.innerHTML = `
      <div class="image-upload">
        <input type="file" id="imageInput" accept=".jpg,.jpeg" />
        <div id="uploadError" class="error hidden"></div>
        <div id="canvasContainer"></div>
      </div>
    `;

    const input = this.container.querySelector('#imageInput');
    input.addEventListener('change', (e) => this.handleFileSelect(e));
  }

  handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;

    const errorEl = this.container.querySelector('#uploadError');

    // Validate file type
    if (!file.type.match(/^image\/(jpeg|jpg)$/)) {
      errorEl.textContent =
        'Please upload a JPEG (.jpg or .jpeg) file only.';
      errorEl.classList.remove('hidden');
      return;
    }

    errorEl.classList.add('hidden');

    // Read file and render to canvas
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        this.renderImage(img);
      };
      img.onerror = () => {
        errorEl.textContent = 'Failed to load image. Please try another.';
        errorEl.classList.remove('hidden');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  renderImage(img) {
    this.image = img;

    // Create canvas with same dimensions as image
    const canvasContainer = this.container.querySelector('#canvasContainer');
    canvasContainer.innerHTML = '';

    this.canvas = document.createElement('canvas');
    this.canvas.width = img.width;
    this.canvas.height = img.height;

    // Limit canvas size for display (responsive)
    const maxWidth = Math.min(800, window.innerWidth - 40);
    const scale = maxWidth / img.width;
    this.canvas.style.maxWidth = '100%';
    this.canvas.style.height = 'auto';
    this.canvas.style.display = 'block';
    this.canvas.style.border = '1px solid #222831';
    this.canvas.style.borderRadius = '4px';

    this.ctx = this.canvas.getContext('2d');
    this.ctx.drawImage(img, 0, 0);

    canvasContainer.appendChild(this.canvas);

    // Notify parent that image is ready
    if (this.onImageLoaded) {
      this.onImageLoaded({
        canvas: this.canvas,
        ctx: this.ctx,
        image: img,
      });
    }
  }
}

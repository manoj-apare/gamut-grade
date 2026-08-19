export function wireCompareSlider(elements) {
  const { compareRange, compareContainer } = elements;

  const update = () => {
    compareContainer.style.setProperty('--split', `${compareRange.value}%`);
  };

  compareRange.addEventListener('input', update);
  update();
}

function paint(canvas, imageData) {
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  canvas.getContext('2d').putImageData(imageData, 0, 0);
}

export function paintCompare(elements, originalImageData, outputImageData) {
  if (originalImageData) {
    paint(elements.compareOriginalCanvas, originalImageData);
    elements.compareContainer.style.aspectRatio = `${originalImageData.width} / ${originalImageData.height}`;
  }
  if (outputImageData) paint(elements.compareOutputCanvas, outputImageData);
}

const ZONES = ['shadow', 'mid', 'highlight'];

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function swatchEl(elements, zone) {
  return elements[`swatch${capitalize(zone)}`];
}

export function paintPickCanvas(elements, imageData) {
  const canvas = elements.manualPickCanvas;
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  canvas.getContext('2d').putImageData(imageData, 0, 0);
}

export function wireManualPicker(elements, state, onSample) {
  let armedZone = null;

  function arm(zone) {
    armedZone = zone;
    for (const z of ZONES) {
      swatchEl(elements, z).classList.toggle('swatch--armed', z === zone);
    }
  }

  function disarm() {
    armedZone = null;
    for (const z of ZONES) {
      swatchEl(elements, z).classList.remove('swatch--armed');
    }
  }

  for (const zone of ZONES) {
    swatchEl(elements, zone).addEventListener('click', () => {
      if (state.colorMethod !== 'manual') return;
      arm(zone);
    });
  }

  elements.manualPickCanvas.addEventListener('click', (event) => {
    if (state.colorMethod !== 'manual' || !armedZone) return;

    const canvas = elements.manualPickCanvas;
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(canvas.width - 1, Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width));
    const y = Math.min(canvas.height - 1, Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height));
    const [r, g, b] = canvas.getContext('2d').getImageData(x, y, 1, 1).data;

    const sampledZone = armedZone;
    onSample(sampledZone, { r, g, b });

    const next = ZONES[(ZONES.indexOf(sampledZone) + 1) % ZONES.length];
    arm(next);
  });

  return {
    activate() {
      elements.manualPickCanvas.hidden = false;
      elements.methodHelpManual.hidden = false;
      elements.methodHelpDefault.hidden = true;
      for (const zone of ZONES) {
        swatchEl(elements, zone).classList.add('swatch--pickable');
      }
      arm('shadow');
    },
    deactivate() {
      elements.manualPickCanvas.hidden = true;
      elements.methodHelpManual.hidden = true;
      elements.methodHelpDefault.hidden = false;
      for (const zone of ZONES) {
        swatchEl(elements, zone).classList.remove('swatch--pickable');
      }
      disarm();
    },
  };
}

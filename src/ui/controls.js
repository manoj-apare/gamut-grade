import { COLOR_BLENDER_CHANNELS } from '../lib/color-blender.js';

const THEME_STORAGE_KEY = 'gamut-grade-theme';
const OUTPUT_FORMAT_STORAGE_KEY = 'gamut-grade-output-format';

const ZONE_LABELS_BY_FORMAT = {
  nxstudio: { shadow: 'Shadows', mid: 'Mid-tone', highlight: 'Highlights' },
  lightroom: { shadow: 'Shadows', mid: 'Midtones', highlight: 'Highlights' },
};

const COLUMN_LABELS_BY_FORMAT = {
  nxstudio: { chroma: 'Chroma', brightness: 'Brightness' },
  lightroom: { chroma: 'Saturation', brightness: 'Luminance' },
};

export function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function wireThemeToggle(button) {
  const prefersDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

  const apply = (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    button.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
  };

  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') {
    apply(saved);
  } else {
    button.textContent = prefersDark() ? 'Light theme' : 'Dark theme';
  }

  button.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || (prefersDark() ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_STORAGE_KEY, next);
    apply(next);
  });
}

export function wireColorMethodSelect(elements, state, onChange) {
  elements.colorMethodSelect.addEventListener('change', () => {
    state.colorMethod = elements.colorMethodSelect.value;
    onChange();
  });
}

export function getSavedOutputFormat() {
  const saved = localStorage.getItem(OUTPUT_FORMAT_STORAGE_KEY);
  return saved === 'nxstudio' || saved === 'lightroom' ? saved : 'lightroom';
}

export function wireOutputFormatOptions(elements, state, onChange) {
  elements.outputFormatOptions.addEventListener('change', (event) => {
    if (event.target.name !== 'output-format') return;
    state.outputFormat = event.target.value;
    localStorage.setItem(OUTPUT_FORMAT_STORAGE_KEY, state.outputFormat);
    onChange();
  });
}

export function setOutputFormatSelection(elements, format) {
  for (const radio of elements.outputFormatOptions.querySelectorAll('input[name="output-format"]')) {
    radio.checked = radio.value === format;
  }
}

export function applyOutputFormatChrome(elements, format) {
  const columns = COLUMN_LABELS_BY_FORMAT[format];
  elements.colorBlenderChromaHeader.textContent = columns.chroma;
  elements.colorBlenderBrightnessHeader.textContent = columns.brightness;
  elements.gradingChromaHeader.textContent = columns.chroma;
  elements.gradingBrightnessHeader.textContent = columns.brightness;
  elements.colorBlenderSection.hidden = format === 'lightroom';
}

export function wireControls(elements, state, onChange) {
  const recompute = debounce(onChange, 100);

  elements.presetOptions.addEventListener('change', (event) => {
    if (event.target.name !== 'preset') return;
    state.preset = event.target.value;
    recompute();
  });

  elements.blendingRange.addEventListener('input', () => {
    state.blending = Number(elements.blendingRange.value);
    elements.blendingValue.textContent = state.blending;
    recompute();
  });

  elements.balanceRange.addEventListener('input', () => {
    state.balance = Number(elements.balanceRange.value);
    elements.balanceValue.textContent = state.balance;
    recompute();
  });

  elements.skinProtectionToggle.addEventListener('change', () => {
    state.skinProtection = elements.skinProtectionToggle.checked;
    recompute();
  });
}

export function setPresetSelection(elements, preset) {
  for (const radio of elements.presetOptions.querySelectorAll('input[name="preset"]')) {
    radio.checked = radio.value === preset;
  }
}

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function renderSwatches(elements, zoneColors) {
  for (const zone of ['shadow', 'mid', 'highlight']) {
    const { h, s, l } = zoneColors[zone];
    elements[`swatch${capitalize(zone)}`].style.backgroundColor = `hsl(${h}, ${s}%, ${l}%)`;
  }
}

export function renderOutputTable(elements, nxExport, format) {
  const zoneLabels = ZONE_LABELS_BY_FORMAT[format];
  const rows = [
    [zoneLabels.shadow, nxExport.zones.shadow],
    [zoneLabels.mid, nxExport.zones.mid],
    [zoneLabels.highlight, nxExport.zones.highlight],
  ];

  elements.outputTableBody.innerHTML = rows
    .map(([label, zone]) => `<tr><td>${label}</td><td>${zone.hue}</td><td>${zone.chroma}</td><td>${zone.brightness}</td></tr>`)
    .join('');

  elements.outputBlending.textContent = nxExport.blending;
  elements.outputBalance.textContent = nxExport.balance;
}

export function renderColorBlenderTable(elements, colorBlender) {
  const rows = COLOR_BLENDER_CHANNELS.map(({ key, label }) => {
    const { hue, chroma, brightness } = colorBlender[key];
    return `<tr><td>${label}</td><td>${hue}</td><td>${chroma}</td><td>${brightness}</td></tr>`;
  });

  elements.colorBlenderTableBody.innerHTML = rows.join('');
}

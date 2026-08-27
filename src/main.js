import { applyHarmonyPreset } from './lib/harmony.js';
import { toNxStudioExport } from './lib/nxstudio-export.js';
import { computeColorBlender } from './lib/color-blender.js';
import { rgbToHsl } from './lib/color-convert.js';
import { renderPreview } from './ui/canvas-preview.js';
import { wireCompareSlider, paintCompare } from './ui/compare-slider.js';
import { paintPickCanvas, wireManualPicker } from './ui/manual-picker.js';
import {
  wireControls,
  wireColorMethodSelect,
  wireThemeToggle,
  renderSwatches,
  renderOutputTable,
  renderColorBlenderTable,
  setPresetSelection,
  getSavedOutputFormat,
  wireOutputFormatOptions,
  setOutputFormatSelection,
  applyOutputFormatChrome,
} from './ui/controls.js';

const ANALYSIS_MAX_DIMENSION = 200;

const elements = {
  fileInput: document.getElementById('file-input'),
  colorMethodSelect: document.getElementById('color-method-select'),
  presetOptions: document.getElementById('preset-options'),
  presetSuggestion: document.getElementById('preset-suggestion'),
  blendingRange: document.getElementById('blending-range'),
  blendingValue: document.getElementById('blending-value'),
  balanceRange: document.getElementById('balance-range'),
  balanceValue: document.getElementById('balance-value'),
  skinProtectionToggle: document.getElementById('skin-protection-toggle'),
  swatchShadow: document.getElementById('swatch-shadow'),
  swatchMid: document.getElementById('swatch-mid'),
  swatchHighlight: document.getElementById('swatch-highlight'),
  compareRange: document.getElementById('compare-range'),
  compareContainer: document.getElementById('compare-frame'),
  compareOriginalCanvas: document.getElementById('compare-original'),
  compareOutputCanvas: document.getElementById('compare-output'),
  outputTableBody: document.querySelector('#output-table tbody'),
  outputBlending: document.getElementById('output-blending'),
  outputBalance: document.getElementById('output-balance'),
  colorBlenderTableBody: document.querySelector('#color-blender-table tbody'),
  themeToggle: document.getElementById('theme-toggle'),
  methodStep: document.getElementById('method-step'),
  methodHelpDefault: document.getElementById('method-help-default'),
  methodHelpManual: document.getElementById('method-help-manual'),
  manualPickCanvas: document.getElementById('manual-pick-canvas'),
  presetStep: document.getElementById('preset-step'),
  controlsStep: document.getElementById('controls-step'),
  compareStep: document.getElementById('compare-step'),
  outputFormatStep: document.getElementById('output-format-step'),
  outputFormatOptions: document.getElementById('output-format-options'),
  outputStep: document.getElementById('output-step'),
  colorBlenderSection: document.getElementById('color-blender-section'),
  colorBlenderChromaHeader: document.getElementById('color-blender-chroma-header'),
  colorBlenderBrightnessHeader: document.getElementById('color-blender-brightness-header'),
  gradingChromaHeader: document.getElementById('grading-chroma-header'),
  gradingBrightnessHeader: document.getElementById('grading-brightness-header'),
};

const state = {
  zoneColors: null,
  thresholds: null,
  colorMethod: 'histogram',
  preset: 'monochromatic',
  blending: 20,
  balance: 0,
  skinProtection: false,
  outputFormat: getSavedOutputFormat(),
};
setOutputFormatSelection(elements, state.outputFormat);

let fullResImageData = null;
let analysisImageData = null;
const worker = new Worker(new URL('./workers/analyze.worker.js', import.meta.url), { type: 'module' });

wireThemeToggle(elements.themeToggle);
wireControls(elements, state, recompute);
wireColorMethodSelect(elements, state, runAnalysis);
wireOutputFormatOptions(elements, state, recompute);
wireCompareSlider(elements);
const manualPicker = wireManualPicker(elements, state, handleManualSample);
elements.fileInput.addEventListener('change', handleFileSelected);

function handleManualSample(zone, { r, g, b }) {
  state.zoneColors = { ...state.zoneColors, [zone]: rgbToHsl(r, g, b) };
  renderSwatches(elements, state.zoneColors);
  recompute();
}

function handleFileSelected(event) {
  const file = event.target.files[0];
  if (!file) return;

  const img = new Image();
  img.onload = () => {
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = img.naturalWidth;
    sourceCanvas.height = img.naturalHeight;
    const sourceCtx = sourceCanvas.getContext('2d');
    sourceCtx.drawImage(img, 0, 0);
    fullResImageData = sourceCtx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);

    const scale = Math.min(1, ANALYSIS_MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
    const analysisWidth = Math.round(img.naturalWidth * scale);
    const analysisHeight = Math.round(img.naturalHeight * scale);

    const analysisCanvas = document.createElement('canvas');
    analysisCanvas.width = analysisWidth;
    analysisCanvas.height = analysisHeight;
    const analysisCtx = analysisCanvas.getContext('2d');
    analysisCtx.drawImage(img, 0, 0, analysisWidth, analysisHeight);
    analysisImageData = analysisCtx.getImageData(0, 0, analysisWidth, analysisHeight);

    paintCompare(elements, fullResImageData, null);
    runAnalysis();

    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(file);
}

function runAnalysis() {
  if (!analysisImageData) return;
  worker.postMessage({ pixels: analysisImageData.data, colorMethod: state.colorMethod });
}

worker.onmessage = (event) => {
  const { thresholds, zoneColors, suggestedPreset, balance } = event.data;

  state.thresholds = thresholds;
  state.zoneColors = zoneColors;
  state.balance = Math.round(balance);
  state.preset = suggestedPreset ?? state.preset;

  elements.balanceRange.value = state.balance;
  elements.balanceValue.textContent = state.balance;
  setPresetSelection(elements, state.preset);
  elements.presetSuggestion.textContent = suggestedPreset
    ? `Suggested match: ${suggestedPreset}`
    : 'No strong harmony match — pick a preset manually.';

  renderSwatches(elements, zoneColors);
  if (state.colorMethod === 'manual') {
    paintPickCanvas(elements, fullResImageData);
    manualPicker.activate();
  } else {
    manualPicker.deactivate();
  }
  showSteps();
  recompute();
};

function showSteps() {
  for (const step of [elements.methodStep, elements.presetStep, elements.controlsStep, elements.compareStep, elements.outputFormatStep, elements.outputStep]) {
    step.hidden = false;
  }
}

function recompute() {
  if (!state.zoneColors || !fullResImageData) return;

  const presetHues = applyHarmonyPreset(
    { shadow: state.zoneColors.shadow.h, mid: state.zoneColors.mid.h, highlight: state.zoneColors.highlight.h },
    state.preset,
  );

  const gradedZoneColors = {
    shadow: { ...state.zoneColors.shadow, h: presetHues.shadow, brightness: 0 },
    mid: { ...state.zoneColors.mid, h: presetHues.mid, brightness: 0 },
    highlight: { ...state.zoneColors.highlight, h: presetHues.highlight, brightness: 0 },
  };

  const previewImageData = renderPreview({
    sourceImageData: fullResImageData,
    thresholds: state.thresholds,
    zoneColors: gradedZoneColors,
    blending: state.blending,
    skinProtection: state.skinProtection,
  });
  paintCompare(elements, null, previewImageData);

  const nxExport = toNxStudioExport({
    zoneColors: gradedZoneColors,
    blending: state.blending,
    balance: state.balance,
  });
  applyOutputFormatChrome(elements, state.outputFormat);
  renderOutputTable(elements, nxExport, state.outputFormat);

  const colorBlender = computeColorBlender(gradedZoneColors, state.blending);
  renderColorBlenderTable(elements, colorBlender);
}

import { ImageUpload } from './components/ImageUpload.js';
import { ColorPicker } from './components/ColorPicker.js';
import { HarmonizerSelect } from './components/HarmonizerSelect.js';
import { OutputPanel } from './components/OutputPanel.js';
import { App } from './App.js';

// Initialize the app
const app = new App({
  uploadContainer: document.getElementById('imageUploadContainer'),
  pickerContainer: document.getElementById('colorPickerContainer'),
  harmonizerContainer: document.getElementById('harmonizerSelectContainer'),
  outputContainer: document.getElementById('outputPanelContainer'),
  uploadSection: document.getElementById('uploadSection'),
  pickerSection: document.getElementById('pickerSection'),
  harmonizerSection: document.getElementById('harmonizerSection'),
  outputSection: document.getElementById('outputSection'),
});

app.init();

import { ImageUpload } from './components/ImageUpload.js';
import { ColorPicker } from './components/ColorPicker.js';
import { HarmonizerSelect } from './components/HarmonizerSelect.js';
import { OutputPanel } from './components/OutputPanel.js';
import { generateColorBlender } from './lib/blenderMapping.js';
import { generateColorGrading } from './lib/gradingMapping.js';
import { formatOutput } from './lib/outputSchema.js';

/**
 * App - main orchestration component that manages state and flow
 */

export class App {
  constructor(config) {
    this.config = config;
    this.state = {
      imageData: null,
      pickedColors: [],
      selectedScheme: null,
    };

    // Component instances
    this.imageUpload = null;
    this.colorPicker = null;
    this.harmonizerSelect = null;
    this.outputPanel = null;
  }

  init() {
    this.initImageUpload();
  }

  initImageUpload() {
    this.imageUpload = new ImageUpload(
      this.config.uploadContainer,
      (imageData) => this.onImageLoaded(imageData)
    );
  }

  onImageLoaded(imageData) {
    this.state.imageData = imageData;

    // Show picker section and initialize ColorPicker
    this.config.pickerSection.style.display = 'block';

    this.colorPicker = new ColorPicker(
      this.config.pickerContainer,
      imageData,
      (colors) => this.onColorsChanged(colors)
    );
  }

  onColorsChanged(colors) {
    this.state.pickedColors = colors;

    if (colors.length >= 3) {
      // Unlock harmonizer section
      if (this.harmonizerSelect === null) {
        this.config.harmonizerSection.style.display = 'block';
        this.initHarmonizer();
      }
    } else {
      // Hide harmonizer and output if we drop below 3 colors
      this.config.harmonizerSection.style.display = 'none';
      this.config.outputSection.style.display = 'none';
    }
  }

  initHarmonizer() {
    this.harmonizerSelect = new HarmonizerSelect(
      this.config.harmonizerContainer,
      (scheme) => this.onSchemeSelected(scheme)
    );
  }

  onSchemeSelected(scheme) {
    this.state.selectedScheme = scheme;

    // Generate output
    this.generateOutput();

    // Show output section
    this.config.outputSection.style.display = 'block';

    // Scroll to output
    setTimeout(() => {
      this.config.outputSection.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  }

  generateOutput() {
    if (
      !this.state.pickedColors ||
      this.state.pickedColors.length < 3 ||
      !this.state.selectedScheme
    ) {
      console.error('Not enough data to generate output');
      return;
    }

    try {
      // Generate Color Blender output
      const blenderChannels = generateColorBlender(
        this.state.pickedColors,
        this.state.selectedScheme
      );

      // Generate Color Grading output
      const gradingBands = generateColorGrading(
        this.state.pickedColors,
        this.state.selectedScheme
      );

      // Format and validate
      const output = formatOutput(blenderChannels, gradingBands);

      // Initialize output panel if needed
      if (this.outputPanel === null) {
        this.outputPanel = new OutputPanel(this.config.outputContainer);
      }

      // Render output
      this.outputPanel.render(output);
    } catch (error) {
      console.error('Error generating output:', error);
      this.config.outputContainer.innerHTML = `
        <div class="error">
          <strong>Error generating output:</strong><br/>
          ${error.message}
        </div>
      `;
    }
  }
}

/**
 * HarmonizerSelect component - radio selection of harmony scheme
 */

export class HarmonizerSelect {
  /**
   * @param {HTMLElement} container - DOM element to render into
   * @param {Function} onSchemeChange - Callback when scheme is selected
   *        Callback receives scheme string ('triadic', 'complementary', 'analogous')
   */
  constructor(container, onSchemeChange) {
    this.container = container;
    this.onSchemeChange = onSchemeChange;
    this.selectedScheme = null;

    this.schemes = [
      {
        id: 'triadic',
        label: 'Triadic Schemes',
        description:
          'Three colors evenly spaced on the color wheel. Creates vibrant, balanced color grades.',
      },
      {
        id: 'complementary',
        label: 'Complementary Schemes',
        description:
          'Two opposite hues on the color wheel. Creates high contrast and dramatic color grades.',
      },
      {
        id: 'analogous',
        label: 'Analogous Schemes',
        description:
          'Three colors close together on the color wheel. Creates harmonious, cohesive color grades.',
      },
    ];

    this.render();
  }

  render() {
    this.container.innerHTML = '';

    const radioGroup = document.createElement('div');
    radioGroup.className = 'radio-group';

    for (const scheme of this.schemes) {
      const option = document.createElement('label');
      option.className = 'radio-option';

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'harmonyScheme';
      radio.value = scheme.id;
      radio.addEventListener('change', () => this.handleSchemeChange(scheme.id));

      const label = document.createElement('label');
      label.style.margin = '0';
      label.style.padding = '0';
      label.innerHTML = `
        <strong>${scheme.label}</strong><br/>
        <small style="color: #393E46;">${scheme.description}</small>
      `;

      option.appendChild(radio);
      option.appendChild(label);
      radioGroup.appendChild(option);
    }

    this.container.appendChild(radioGroup);
  }

  handleSchemeChange(schemeId) {
    this.selectedScheme = schemeId;
    if (this.onSchemeChange) {
      this.onSchemeChange(schemeId);
    }
  }
}

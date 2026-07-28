import { outputToText, outputToJson } from '../lib/outputSchema.js';

/**
 * OutputPanel component - displays Color Blender and Color Grading tables
 */

export class OutputPanel {
  /**
   * @param {HTMLElement} container - DOM element to render into
   */
  constructor(container) {
    this.container = container;
    this.currentOutput = null;
  }

  render(output) {
    this.currentOutput = output;
    this.container.innerHTML = '';

    // Color Blender section
    const blenderSection = document.createElement('div');
    blenderSection.innerHTML = `
      <h3>Color Blender</h3>
      <p style="color: #666; font-size: 0.9rem;">Apply these values to each Color Blender channel:</p>
    `;

    const blenderTable = this.createTable(
      ['Channel', 'Hue', 'Chroma', 'Brightness'],
      output.colorBlender.map((ch) => [
        ch.channel,
        ch.hue.toString(),
        ch.chroma.toString(),
        ch.brightness.toString(),
      ])
    );
    blenderSection.appendChild(blenderTable);
    this.container.appendChild(blenderSection);

    // Color Grading section
    const gradingSection = document.createElement('div');
    gradingSection.style.marginTop = '2rem';
    gradingSection.innerHTML = `
      <h3>Color Grading</h3>
      <p style="color: #666; font-size: 0.9rem;">Apply these values to each tonal band</p>
    `;

    const gradingTable = this.createTable(
      ['Band', 'Hue', 'Chroma', 'Brightness', 'Blending', 'Balance'],
      output.colorGrading.reverse().map((band) => [
        band.band,
        band.hue.toString(),
        band.chroma.toString(),
        band.brightness.toString(),
        band.blending.toString(),
        band.balance.toString(),
      ])
    );
    gradingSection.appendChild(gradingTable);
    this.container.appendChild(gradingSection);

    // Copy buttons
    // const copySection = document.createElement('div');
    // copySection.style.marginTop = '2rem';
    // copySection.style.display = 'flex';
    // copySection.style.gap = '1rem';
    // copySection.style.flexWrap = 'wrap';

    // const copyTextBtn = document.createElement('button');
    // copyTextBtn.className = 'copy-button';
    // copyTextBtn.textContent = 'Copy as Text (Tab-Separated)';
    // copyTextBtn.addEventListener('click', () => this.copyAsText());

    // const copyJsonBtn = document.createElement('button');
    // copyJsonBtn.className = 'copy-button';
    // copyJsonBtn.textContent = 'Copy as JSON';
    // copyJsonBtn.addEventListener('click', () => this.copyAsJson());

    // copySection.appendChild(copyTextBtn);
    // copySection.appendChild(copyJsonBtn);
    // this.container.appendChild(copySection);

    // // Info
    // const infoEl = document.createElement('div');
    // infoEl.className = 'info';
    // infoEl.style.marginTop = '1.5rem';
    // infoEl.innerHTML = `
    //   <strong>Next steps:</strong><br/>
    //   1. Open Nikon NX Studio and load your photo.<br/>
    //   2. Go to <strong>Develop → Color Control → Flexible Color</strong>.<br/>
    //   3. Copy values from each channel/band above and enter them into NX Studio.<br/>
    //   4. Fine-tune by eye if needed.
    // `;
    // this.container.appendChild(infoEl);
  }

  createTable(headers, rows) {
    const table = document.createElement('table');
    table.className = 'output-table';

    // Header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    for (const header of headers) {
      const th = document.createElement('th');
      th.textContent = header;
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Body
    const tbody = document.createElement('tbody');
    for (const row of rows) {
      const tr = document.createElement('tr');
      for (let i = 0; i < row.length; i++) {
        const td = document.createElement('td');
        // First column (label) gets label style; others get value style
        if (i === 0) {
          td.className = 'table-label';
        } else {
          td.className = 'table-value';
        }
        td.textContent = row[i];
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    return table;
  }

  // copyAsText() {
  //   if (!this.currentOutput) return;

  //   const text = outputToText(this.currentOutput);
  //   this.copyToClipboard(text);
  // }

  // copyAsJson() {
  //   if (!this.currentOutput) return;

  //   const json = outputToJson(this.currentOutput);
  //   this.copyToClipboard(json);
  // }

  // copyToClipboard(text) {
  //   navigator.clipboard
  //     .writeText(text)
  //     .then(() => {
  //       alert('Copied to clipboard!');
  //     })
  //     .catch((err) => {
  //       console.error('Failed to copy:', err);
  //       alert('Failed to copy. Please try manually selecting the table.');
  //     });
  // }
}

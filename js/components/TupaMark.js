/**
 * Tupã — <tupa-mark>
 * A marca do gestor de e-mails, com símbolo vetorial de reserva.
 */

import { PajeElement } from '/paje-ui/js/core/PajeElement.js';

const LOGO_PATH = './image/logo/logo.png';

export class TupaMark extends PajeElement {
  static get observedAttributes() {
    return ['size'];
  }

  attributeChangedCallback() {
    if (this.isConnected) this.render();
  }

  render() {
    const size = parseInt(this.getAttribute('size') || '32', 10);

    this.style.display = 'inline-flex';
    this.style.width = `${size}px`;
    this.style.height = `${size}px`;
    this.style.flex = '0 0 auto';

    this.innerHTML = `<img src="${LOGO_PATH}" alt="Tupã" width="${size}" height="${size}"
                           style="width:100%;height:100%;object-fit:contain;" />`;

    this.firstElementChild.addEventListener('error', () => {
      this.innerHTML = TupaMark.svg(size);
    }, { once: true });
  }

  /** Envelope atravessado pelo raio, dentro do anel tribal. */
  static svg(size = 32) {
    const id = `tupa-${Math.random().toString(36).slice(2, 8)}`;

    return `
      <svg viewBox="0 0 100 100" width="${size}" height="${size}" fill="none" role="img" aria-label="Tupã">
        <defs>
          <linearGradient id="${id}" x1="14" y1="14" x2="86" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#F3B53F"/>
            <stop offset="0.55" stop-color="#E67E22"/>
            <stop offset="1" stop-color="#B85C1E"/>
          </linearGradient>
        </defs>

        <circle cx="50" cy="50" r="42" stroke="url(#${id})" stroke-width="3.4"
                stroke-dasharray="9 6" opacity="0.75"/>

        <rect x="22" y="33" width="56" height="36" rx="4"
              stroke="url(#${id})" stroke-width="4"/>
        <path d="M22 37 L50 56 L78 37" stroke="url(#${id})" stroke-width="4"
              stroke-linecap="round" stroke-linejoin="round"/>

        <path d="M54 24 L40 50 L49 50 L44 74 L61 46 L52 46 Z" fill="url(#${id})"
              stroke="#0E0E0E" stroke-width="2.4" stroke-linejoin="round"/>
      </svg>
    `;
  }
}

if (!customElements.get('tupa-mark')) {
  customElements.define('tupa-mark', TupaMark);
}

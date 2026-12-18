/**
 * Tupã — <tupa-toolbar>
 *
 * Duas faixas, como nos clientes de mesa: identidade e busca em cima, ações
 * sobre a mensagem e opções de exibição embaixo.
 */

import { PajeElement } from '/paje-ui/js/core/PajeElement.js';
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { tupaState } from '../services/TupaState.js';
import './TupaMark.js';

const FILTERS = [
  { id: 'all', label: 'Tudo' },
  { id: 'unread', label: 'Não lidas' },
  { id: 'starred', label: 'Com estrela' },
  { id: 'important', label: 'Importantes' },
  { id: 'attachments', label: 'Com anexo' }
];

const PANES = [
  { id: 'right', icon: 'panel-right', label: 'Leitura à direita' },
  { id: 'bottom', icon: 'view-details', label: 'Leitura abaixo' },
  { id: 'off', icon: 'view-list', label: 'Sem painel de leitura' }
];

export class TupaToolbar extends PajeElement {
  render() {
    this.innerHTML = `
      <div class="tupa-titlebar">
        <div class="tupa-brand">
          <tupa-mark size="28"></tupa-mark>
          <div class="tupa-brand-text">
            <strong>Tupã</strong>
            <span>Correio</span>
          </div>
        </div>

        <div class="tupa-search">
          <paje-symbol name="search" size="15"></paje-symbol>
          <input type="search" id="tupa-search-input" placeholder="Buscar em todas as mensagens…"
                 autocomplete="off" spellcheck="false" aria-label="Buscar mensagens" />
          <button type="button" class="tupa-search-clear" id="tupa-search-clear" hidden title="Limpar">
            <paje-symbol name="close" size="13"></paje-symbol>
          </button>
        </div>

        <div class="tupa-titlebar-actions">
          <button type="button" class="tupa-icon-btn" id="tupa-sync" title="Receber mensagens (F5)">
            <paje-symbol name="refresh" size="16"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" id="tupa-theme" title="Alternar tema">
            <paje-symbol name="theme" size="16"></paje-symbol>
          </button>
          <div class="tupa-window-controls">
            <button type="button" class="tupa-win-btn is-min" data-window="minimize" title="Minimizar"></button>
            <button type="button" class="tupa-win-btn is-max" data-window="maximize" title="Maximizar"></button>
            <button type="button" class="tupa-win-btn is-close" data-window="close" title="Fechar"></button>
          </div>
        </div>
      </div>

      <div class="tupa-actionbar">
        <button type="button" class="tupa-compose-btn" id="tupa-compose">
          <paje-symbol name="edit" size="15"></paje-symbol>
          <span>Escrever</span>
        </button>

        <div class="tupa-action-group" id="tupa-message-actions">
          <button type="button" class="tupa-icon-btn" data-action="archive" title="Arquivar (A)">
            <paje-symbol name="archive" size="16"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" data-action="trash" title="Excluir (Delete)">
            <paje-symbol name="trash" size="16"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" data-action="spam" title="Marcar como spam">
            <paje-symbol name="eye-off" size="16"></paje-symbol>
          </button>
          <span class="tupa-action-sep"></span>
          <button type="button" class="tupa-icon-btn" data-action="read" title="Marcar como lida (R)">
            <paje-symbol name="check" size="16"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" data-action="unread" title="Marcar como não lida (U)">
            <paje-symbol name="download" size="16"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" data-action="star" title="Alternar estrela (S)">
            <paje-symbol name="star" size="16"></paje-symbol>
          </button>
        </div>

        <div class="tupa-filters" id="tupa-filters" role="group" aria-label="Filtros rápidos">
          ${FILTERS.map(filter => `
            <button type="button" class="tupa-chip" data-filter="${filter.id}">${filter.label}</button>
          `).join('')}
        </div>

        <div class="tupa-action-group">
          <button type="button" class="tupa-icon-btn" id="tupa-thread-view" title="Agrupar por conversa">
            <paje-symbol name="queue" size="16"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" id="tupa-density" title="Densidade da lista">
            <paje-symbol name="view-list" size="16"></paje-symbol>
          </button>
          <div class="tupa-segmented" id="tupa-panes">
            ${PANES.map(pane => `
              <button type="button" class="tupa-segment" data-pane="${pane.id}" title="${pane.label}">
                <paje-symbol name="${pane.icon}" size="15"></paje-symbol>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  sync() {
    const filter = tupaState.get('filter');
    this.querySelectorAll('[data-filter]').forEach(chip => {
      chip.classList.toggle('is-active', chip.dataset.filter === filter);
    });

    const pane = tupaState.get('readingPane');
    this.querySelectorAll('[data-pane]').forEach(segment => {
      segment.classList.toggle('is-active', segment.dataset.pane === pane);
    });

    this.querySelector('#tupa-thread-view')?.classList.toggle('is-active', tupaState.get('threadView'));
    this.querySelector('#tupa-density')?.classList.toggle('is-active', tupaState.get('density') === 'compact');

    // As ações só fazem sentido com algo selecionado ou aberto.
    const hasTarget = tupaState.get('selection').length > 0 || Boolean(tupaState.get('openThread'));
    this.querySelectorAll('#tupa-message-actions button').forEach(button => {
      button.disabled = !hasTarget;
    });
  }

  setupEvents() {
    const input = this.querySelector('#tupa-search-input');
    const clear = this.querySelector('#tupa-search-clear');
    let debounce = null;

    this.listen(input, 'input', () => {
      clear.hidden = !input.value;
      clearTimeout(debounce);
      debounce = setTimeout(() => tupaState.set('query', input.value), 180);
    });

    this.listen(input, 'keydown', (event) => {
      if (event.key !== 'Escape') return;
      input.value = '';
      clear.hidden = true;
      tupaState.set('query', '');
      input.blur();
    });

    this.listen(clear, 'click', () => {
      input.value = '';
      clear.hidden = true;
      tupaState.set('query', '');
      input.focus();
    });

    this.listen(this.querySelector('#tupa-compose'), 'click', () => globalEventBus.emit('tupa:compose', {}));
    this.listen(this.querySelector('#tupa-sync'), 'click', () => globalEventBus.emit('tupa:sync'));
    this.listen(this.querySelector('#tupa-theme'), 'click', () => {
      tupaState.set('theme', tupaState.get('theme') === 'dark' ? 'light' : 'dark');
    });

    this.querySelectorAll('[data-action]').forEach(button => {
      this.listen(button, 'click', () => globalEventBus.emit('tupa:action', button.dataset.action));
    });

    this.querySelectorAll('[data-filter]').forEach(chip => {
      this.listen(chip, 'click', () => tupaState.set('filter', chip.dataset.filter));
    });

    this.querySelectorAll('[data-pane]').forEach(segment => {
      this.listen(segment, 'click', () => tupaState.set('readingPane', segment.dataset.pane));
    });

    this.listen(this.querySelector('#tupa-thread-view'), 'click', () => tupaState.toggle('threadView'));
    this.listen(this.querySelector('#tupa-density'), 'click', () => {
      tupaState.set('density', tupaState.get('density') === 'compact' ? 'comfortable' : 'compact');
    });

    this.querySelectorAll('[data-window]').forEach(button => {
      this.listen(button, 'click', () => globalEventBus.emit('tupa:window', button.dataset.window));
    });

    globalEventBus.on('tupa:focus-search', () => {
      input.focus();
      input.select();
    });

    ['filter', 'readingPane', 'threadView', 'density', 'selection', 'openThread'].forEach(key => {
      tupaState.subscribe(key, () => this.sync());
    });

    this.sync();
  }
}

if (!customElements.get('tupa-toolbar')) {
  customElements.define('tupa-toolbar', TupaToolbar);
}

/**
 * Tupã — <tupa-message-list>
 * A lista de conversas, agrupada por data e com seleção múltipla.
 */

import { PajeElement } from '/paje-ui/js/core/PajeElement.js';
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { escapeHtml, pluralize } from '/paje-ui/js/core/format.js';
import { tupaState } from '../services/TupaState.js';
import { mailStore, SYSTEM_FOLDERS, LABELS } from '../services/MailStore.js';
import { formatMailDate, dateGroupOf, initialsOf, avatarHue } from '../services/MailFormat.js';

export class TupaMessageList extends PajeElement {
  constructor() {
    super();
    /** @type {Array<object>} Conversas exibidas, na ordem da tela. */
    this.conversations = [];
  }

  render() {
    this.innerHTML = `
      <div class="tupa-list">
        <header class="tupa-list-head">
          <label class="tupa-check">
            <input type="checkbox" id="tupa-select-all" aria-label="Selecionar tudo" />
            <span></span>
          </label>
          <div class="tupa-list-title">
            <strong id="tupa-list-name">Caixa de entrada</strong>
            <span id="tupa-list-count"></span>
          </div>
        </header>
        <div class="tupa-list-items" id="tupa-list-items" role="listbox" tabindex="0"></div>
      </div>
    `;
  }

  /* -------------------------------- dados -------------------------------- */

  async refresh() {
    const route = tupaState.get('route');
    const query = tupaState.get('query');

    this.conversations = await mailStore.conversations({
      accountId: route.accountId,
      folder: route.folder,
      label: route.label,
      query,
      filter: tupaState.get('filter')
    });

    // Sem agrupamento por conversa, cada mensagem vira uma linha.
    if (!tupaState.get('threadView')) {
      this.conversations = this.conversations.flatMap(conversation => {
        if (conversation.count === 1) return [conversation];
        return [conversation];
      });
    }

    this.renderItems();
    this.renderHeader(query);
  }

  renderHeader(query) {
    const route = tupaState.get('route');
    const name = this.querySelector('#tupa-list-name');
    const count = this.querySelector('#tupa-list-count');

    if (name) {
      if (query.trim()) {
        name.textContent = 'Resultados da busca';
      } else if (route.label) {
        const allLabels = mailStore.getLabelsSync();
        name.textContent = allLabels.find(label => label.id === route.label)?.name || 'Marcador';
      } else {
        name.textContent = SYSTEM_FOLDERS.find(folder => folder.kind === route.folder)?.name || 'Mensagens';
      }
    }

    if (count) {
      const unread = this.conversations.filter(conversation => conversation.unread).length;
      count.textContent = unread
        ? `${pluralize(this.conversations.length, 'conversa', 'conversas')} · ${unread} não lida${unread === 1 ? '' : 's'}`
        : pluralize(this.conversations.length, 'conversa', 'conversas');
    }
  }

  renderItems() {
    const host = this.querySelector('#tupa-list-items');
    if (!host) return;

    if (!this.conversations.length) {
      host.innerHTML = `
        <div class="tupa-list-empty">
          <paje-symbol name="check" size="40"></paje-symbol>
          <p>Nada por aqui.</p>
          <span>${tupaState.get('query').trim() ? 'Nenhuma mensagem corresponde à busca.' : 'Esta pasta está vazia.'}</span>
        </div>
      `;
      return;
    }

    const selection = tupaState.get('selection');
    const openThread = tupaState.get('openThread');
    let lastGroup = null;

    host.innerHTML = this.conversations.map((conversation, index) => {
      const message = conversation.latest;
      const group = dateGroupOf(message.date);
      const header = group !== lastGroup ? `<div class="tupa-list-group">${group}</div>` : '';
      lastGroup = group;

      // Em Enviados e Rascunhos interessa o destinatário, não o remetente.
      const outgoing = ['sent', 'drafts'].includes(message.folder);
      const party = outgoing
        ? (message.to[0]?.name || message.to[0]?.email || 'sem destinatário')
        : message.from.name;

      const classes = ['tupa-item'];
      if (conversation.unread) classes.push('is-unread');
      if (conversation.threadId === openThread) classes.push('is-open');
      if (selection.includes(conversation.threadId)) classes.push('is-selected');

      return `
        ${header}
        <div class="${classes.join(' ')}" data-thread="${conversation.threadId}" data-index="${index}"
             role="option" tabindex="0" aria-selected="${conversation.threadId === openThread}">
          <label class="tupa-check">
            <input type="checkbox" data-select="${conversation.threadId}"
                   ${selection.includes(conversation.threadId) ? 'checked' : ''}
                   aria-label="Selecionar conversa" />
            <span></span>
          </label>

          <span class="tupa-avatar" style="--hue: ${avatarHue(message.from.email)}">${initialsOf(party)}</span>

          <div class="tupa-item-body">
            <div class="tupa-item-top">
              <span class="tupa-item-party">
                ${outgoing ? '<span class="tupa-item-prefix">Para:</span>' : ''}${escapeHtml(party)}
                ${conversation.count > 1 ? `<span class="tupa-thread-count">${conversation.count}</span>` : ''}
              </span>
              <span class="tupa-item-date">${formatMailDate(message.date)}</span>
            </div>

            <div class="tupa-item-subject">
              ${conversation.important ? '<span class="tupa-important" title="Importante">!</span>' : ''}
              ${escapeHtml(message.subject)}
            </div>

            <div class="tupa-item-preview">${escapeHtml(message.preview)}</div>

            ${conversation.labels.length ? `
              <div class="tupa-item-labels">
                ${conversation.labels.map(id => {
                  const label = mailStore.getLabelsSync(message.accountId).find(item => item.id === id);
                  return label ? `<span class="tupa-tag" style="--color: ${label.color}">${escapeHtml(label.name)}</span>` : '';
                }).join('')}
              </div>
            ` : ''}
          </div>

          <div class="tupa-item-marks">
            <button type="button" class="tupa-star ${conversation.starred ? 'is-on' : ''}"
                    data-star="${message.id}" title="${conversation.starred ? 'Remover estrela' : 'Marcar com estrela'}">
              <paje-symbol name="${conversation.starred ? 'star-fill' : 'star'}" size="14"></paje-symbol>
            </button>
            ${conversation.hasAttachments ? '<paje-symbol name="package" size="13" class="tupa-clip"></paje-symbol>' : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  /* ------------------------------- interação ------------------------------- */

  open(threadId) {
    tupaState.set('openThread', threadId);
    mailStore.markThread(threadId, { read: true }).then(() => {
      globalEventBus.emit('tupa:mail-changed', { silent: true });
    });
  }

  moveFocus(step) {
    const current = this.conversations.findIndex(item => item.threadId === tupaState.get('openThread'));
    const next = Math.max(0, Math.min(this.conversations.length - 1, (current === -1 ? 0 : current + step)));
    const conversation = this.conversations[next];
    if (!conversation) return;

    this.open(conversation.threadId);
    this.querySelector(`[data-thread="${conversation.threadId}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  setupEvents() {
    const host = this.querySelector('#tupa-list-items');

    this.listen(host, 'click', (event) => {
      const star = event.target.closest('[data-star]');
      if (star) {
        event.stopPropagation();
        return globalEventBus.emit('tupa:star', { id: star.dataset.star });
      }

      // O clique no rótulo da caixa e o clique que o navegador repassa ao
      // input chegam os dois aqui: só o segundo alterna, e nenhum dos dois
      // pode abrir a conversa.
      const check = event.target.closest('.tupa-check');
      if (check) {
        if (event.target.matches('[data-select]')) {
          tupaState.toggleSelection(event.target.dataset.select);
        }
        return;
      }

      const item = event.target.closest('[data-thread]');
      if (item) this.open(item.dataset.thread);
    });

    this.listen(host, 'keydown', (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        return this.moveFocus(1);
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        return this.moveFocus(-1);
      }
      if (event.key === 'Enter') {
        const item = event.target.closest('[data-thread]');
        if (item) this.open(item.dataset.thread);
      }
    });

    this.listen(this.querySelector('#tupa-select-all'), 'change', (event) => {
      tupaState.set('selection', event.target.checked
        ? this.conversations.map(conversation => conversation.threadId)
        : []);
    });

    ['route', 'query', 'filter', 'threadView'].forEach(key => {
      tupaState.subscribe(key, () => this.refresh());
    });
    tupaState.subscribe('selection', () => this.renderItems());
    tupaState.subscribe('openThread', () => this.renderItems());

    globalEventBus.on('tupa:mail-changed', () => this.refresh());
    globalEventBus.on('tupa:list-focus', () => host.focus());

    this.refresh();
  }
}

if (!customElements.get('tupa-message-list')) {
  customElements.define('tupa-message-list', TupaMessageList);
}

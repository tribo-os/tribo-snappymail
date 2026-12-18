/**
 * Tupã — <tupa-reader>
 * O painel de leitura: a conversa aberta, com todas as mensagens em ordem.
 */

import { PajeElement } from '/paje-ui/js/core/PajeElement.js';
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { escapeHtml, pluralize } from '/paje-ui/js/core/format.js';
import { tupaState } from '../services/TupaState.js';
import { mailStore, LABELS } from '../services/MailStore.js';
import { formatMailDateFull, initialsOf, avatarHue, formatSize, renderBody } from '../services/MailFormat.js';

/** Tipo do anexo -> símbolo. */
const ATTACHMENT_SYMBOLS = {
  sheet: 'sheet',
  document: 'document',
  image: 'image',
  archive: 'archive',
  code: 'code'
};

export class TupaReader extends PajeElement {
  constructor() {
    super();
    this.messages = [];
    /** @type {Set<string>} Mensagens recolhidas na conversa. */
    this.collapsed = new Set();
  }

  render() {
    this.innerHTML = '<div class="tupa-reader" id="tupa-reader"></div>';
  }

  async refresh() {
    const host = this.querySelector('#tupa-reader');
    if (!host) return;

    const threadId = tupaState.get('openThread');
    if (!threadId) {
      this.messages = [];
      host.innerHTML = this.emptyMarkup();
      return;
    }

    this.messages = await mailStore.thread(threadId);
    if (!this.messages.length) {
      host.innerHTML = this.emptyMarkup();
      return;
    }

    // Numa conversa longa, só a última chega aberta.
    this.collapsed = new Set(this.messages.slice(0, -1).map(message => message.id));
    host.innerHTML = this.threadMarkup();
    host.scrollTop = 0;
  }

  emptyMarkup() {
    return `
      <div class="tupa-reader-empty">
        <paje-symbol name="document" size="44"></paje-symbol>
        <p>Nenhuma mensagem aberta</p>
        <span>Escolha uma conversa na lista.</span>
      </div>
    `;
  }

  threadMarkup() {
    const last = this.messages[this.messages.length - 1];

    return `
      <header class="tupa-reader-head">
        <h1>${escapeHtml(last.subject)}</h1>
        <div class="tupa-reader-meta">
          ${this.messages.length > 1 ? `<span>${pluralize(this.messages.length, 'mensagem', 'mensagens')}</span>` : ''}
          ${last.labels.map(id => {
            const label = LABELS.find(item => item.id === id);
            return label ? `<span class="tupa-tag" style="--color: ${label.color}">${escapeHtml(label.name)}</span>` : '';
          }).join('')}
        </div>

        <div class="tupa-reader-actions">
          <button type="button" class="tupa-pill-btn" data-reply="reply">
            <paje-symbol name="reply" size="15"></paje-symbol><span>Responder</span>
          </button>
          <button type="button" class="tupa-pill-btn" data-reply="replyAll">
            <paje-symbol name="reply-all" size="15"></paje-symbol><span>Responder a todos</span>
          </button>
          <button type="button" class="tupa-pill-btn" data-reply="forward">
            <paje-symbol name="mail-forward" size="15"></paje-symbol><span>Encaminhar</span>
          </button>
          <span class="tupa-action-sep"></span>
          <button type="button" class="tupa-icon-btn" data-action="archive" title="Arquivar">
            <paje-symbol name="archive" size="15"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" data-action="trash" title="Excluir">
            <paje-symbol name="trash" size="15"></paje-symbol>
          </button>
          <button type="button" class="tupa-icon-btn" id="tupa-label-menu" title="Marcadores">
            <paje-symbol name="filter" size="15"></paje-symbol>
          </button>
        </div>

        <div class="tupa-label-picker" id="tupa-label-picker" hidden>
          ${LABELS.map(label => `
            <button type="button" class="tupa-label-option ${last.labels.includes(label.id) ? 'is-on' : ''}"
                    data-toggle-label="${label.id}">
              <span class="tupa-label-dot" style="--color: ${label.color}"></span>
              ${escapeHtml(label.name)}
            </button>
          `).join('')}
        </div>
      </header>

      <div class="tupa-messages">
        ${this.messages.map(message => this.messageMarkup(message)).join('')}
      </div>
    `;
  }

  messageMarkup(message) {
    const collapsed = this.collapsed.has(message.id);

    return `
      <article class="tupa-message ${collapsed ? 'is-collapsed' : ''}" data-message="${message.id}">
        <header class="tupa-message-head" data-toggle="${message.id}">
          <span class="tupa-avatar is-lg" style="--hue: ${avatarHue(message.from.email)}">${initialsOf(message.from.name)}</span>

          <div class="tupa-message-who">
            <div class="tupa-message-from">
              <strong>${escapeHtml(message.from.name)}</strong>
              <span class="tupa-message-address">&lt;${escapeHtml(message.from.email)}&gt;</span>
            </div>
            <div class="tupa-message-to">
              para ${message.to.map(person => escapeHtml(person.name || person.email)).join(', ') || '—'}
              ${message.cc.length ? ` · cc ${message.cc.map(person => escapeHtml(person.name || person.email)).join(', ')}` : ''}
            </div>
          </div>

          <div class="tupa-message-side">
            <span class="tupa-message-date">${formatMailDateFull(message.date)}</span>
            <button type="button" class="tupa-star ${message.starred ? 'is-on' : ''}" data-star="${message.id}"
                    title="${message.starred ? 'Remover estrela' : 'Marcar com estrela'}">
              <paje-symbol name="${message.starred ? 'star-fill' : 'star'}" size="14"></paje-symbol>
            </button>
          </div>
        </header>

        ${collapsed ? `<p class="tupa-message-collapsed">${escapeHtml(message.preview)}</p>` : `
          <div class="tupa-message-body">${renderBody(message.body)}</div>

          ${message.attachments.length ? `
            <div class="tupa-attachments">
              <div class="tupa-attachments-head">
                <paje-symbol name="package" size="13"></paje-symbol>
                ${pluralize(message.attachments.length, 'anexo', 'anexos')}
              </div>
              ${message.attachments.map(file => `
                <button type="button" class="tupa-attachment" data-attachment="${escapeHtml(file.name)}">
                  <paje-symbol name="${ATTACHMENT_SYMBOLS[file.type] || 'file'}" size="18"></paje-symbol>
                  <span class="tupa-attachment-name">${escapeHtml(file.name)}</span>
                  <span class="tupa-attachment-size">${formatSize(file.size)}</span>
                  <paje-symbol name="download" size="14"></paje-symbol>
                </button>
              `).join('')}
            </div>
          ` : ''}
        `}
      </article>
    `;
  }

  setupEvents() {
    this.listen(this, 'click', (event) => {
      const toggle = event.target.closest('[data-toggle]');
      if (toggle && !event.target.closest('[data-star]')) {
        const id = toggle.dataset.toggle;
        if (this.collapsed.has(id)) this.collapsed.delete(id);
        else this.collapsed.add(id);

        const host = this.querySelector('#tupa-reader');
        if (host) host.innerHTML = this.threadMarkup();
        return;
      }

      const star = event.target.closest('[data-star]');
      if (star) {
        event.stopPropagation();
        return globalEventBus.emit('tupa:star', { id: star.dataset.star });
      }

      const reply = event.target.closest('[data-reply]');
      if (reply) {
        const last = this.messages[this.messages.length - 1];
        return globalEventBus.emit('tupa:compose', { mode: reply.dataset.reply, message: last });
      }

      const action = event.target.closest('[data-action]');
      if (action) return globalEventBus.emit('tupa:action', action.dataset.action);

      if (event.target.closest('#tupa-label-menu')) {
        const picker = this.querySelector('#tupa-label-picker');
        if (picker) picker.hidden = !picker.hidden;
        return;
      }

      const label = event.target.closest('[data-toggle-label]');
      if (label) {
        const last = this.messages[this.messages.length - 1];
        return globalEventBus.emit('tupa:label', { id: last.id, labelId: label.dataset.toggleLabel });
      }

      const attachment = event.target.closest('[data-attachment]');
      if (attachment) {
        return globalEventBus.emit('tupa:attachment', { name: attachment.dataset.attachment });
      }
    });

    tupaState.subscribe('openThread', () => this.refresh());
    globalEventBus.on('tupa:mail-changed', (payload) => {
      // Marcar como lida não deve redesenhar a conversa que está sendo lida.
      if (!payload?.silent) this.refresh();
    });

    this.refresh();
  }
}

if (!customElements.get('tupa-reader')) {
  customElements.define('tupa-reader', TupaReader);
}

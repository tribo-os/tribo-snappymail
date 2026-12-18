/**
 * Tupã — <tupa-compose>
 * Janela de composição: nova mensagem, resposta e encaminhamento.
 */

import { PajeElement } from '/paje-ui/js/core/PajeElement.js';
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { escapeHtml } from '/paje-ui/js/core/format.js';
import { mailStore } from '../services/MailStore.js';
import { formatMailDateFull, plainBody } from '../services/MailFormat.js';

export class TupaCompose extends PajeElement {
  /**
   * @param {{mode?: 'reply'|'replyAll'|'forward', message?: object, draft?: object}} options
   */
  static open(options = {}) {
    document.querySelectorAll('tupa-compose').forEach(window => window.remove());

    const composer = document.createElement('tupa-compose');
    composer.options = options;
    document.body.appendChild(composer);
    return composer;
  }

  constructor() {
    super();
    this.options = {};
    this.accounts = [];
  }

  connectedCallback() {
    // As contas precisam estar carregadas antes do primeiro desenho.
    mailStore.accounts().then(accounts => {
      this.accounts = accounts;
      super.connectedCallback();
    });
  }

  /** Monta os campos a partir do modo: nova, resposta ou encaminhamento. */
  prefill() {
    const { mode, message, draft } = this.options;

    if (draft) {
      return {
        accountId: draft.accountId,
        to: (draft.to || []).map(person => person.email).join(', '),
        cc: (draft.cc || []).map(person => person.email).join(', '),
        subject: draft.subject || '',
        body: draft.body || '',
        id: draft.id,
        threadId: draft.threadId
      };
    }

    if (!message) {
      return { accountId: this.accounts[0]?.id, to: '', cc: '', subject: '', body: '' };
    }

    const quoted = `\n\n--- Em ${formatMailDateFull(message.date)}, ${message.from.name} escreveu ---\n${plainBody(message.body)}`;

    if (mode === 'forward') {
      return {
        accountId: message.accountId,
        to: '',
        cc: '',
        subject: `Enc: ${message.subject.replace(/^(Enc|Re):\s*/i, '')}`,
        body: quoted
      };
    }

    const recipients = mode === 'replyAll'
      ? [message.from, ...message.cc].map(person => person.email)
      : [message.from.email];

    return {
      accountId: message.accountId,
      to: [...new Set(recipients)].join(', '),
      cc: '',
      subject: `Re: ${message.subject.replace(/^Re:\s*/i, '')}`,
      body: quoted,
      threadId: message.threadId || message.id
    };
  }

  render() {
    const values = this.prefill();
    this.values = values;

    const titles = { reply: 'Responder', replyAll: 'Responder a todos', forward: 'Encaminhar' };
    const title = titles[this.options.mode] || 'Nova mensagem';

    this.className = 'tupa-compose-backdrop';
    this.innerHTML = `
      <div class="tupa-compose" role="dialog" aria-modal="true" aria-label="${title}">
        <header class="tupa-compose-head">
          <paje-symbol name="edit" size="16"></paje-symbol>
          <strong>${title}</strong>
          <button type="button" class="tupa-icon-btn is-sm" id="tupa-compose-close" title="Fechar (Esc)">
            <paje-symbol name="close" size="14"></paje-symbol>
          </button>
        </header>

        <div class="tupa-compose-fields">
          <label class="tupa-field">
            <span>De</span>
            <select id="tupa-from" class="tupa-input">
              ${this.accounts.map(account => `
                <option value="${account.id}" ${account.id === values.accountId ? 'selected' : ''}>
                  ${escapeHtml(account.name)} &lt;${escapeHtml(account.email)}&gt;
                </option>
              `).join('')}
            </select>
          </label>

          <label class="tupa-field">
            <span>Para</span>
            <input type="text" id="tupa-to" class="tupa-input" value="${escapeHtml(values.to)}"
                   placeholder="nome@exemplo.com, outro@exemplo.com" autocomplete="off" />
          </label>

          <label class="tupa-field" id="tupa-cc-field" ${values.cc ? '' : 'hidden'}>
            <span>Cc</span>
            <input type="text" id="tupa-cc" class="tupa-input" value="${escapeHtml(values.cc)}" autocomplete="off" />
          </label>

          <label class="tupa-field">
            <span>Assunto</span>
            <input type="text" id="tupa-subject" class="tupa-input" value="${escapeHtml(values.subject)}" autocomplete="off" />
          </label>
        </div>

        <textarea id="tupa-body" class="tupa-compose-body" placeholder="Escreva sua mensagem…">${escapeHtml(values.body)}</textarea>

        <footer class="tupa-compose-foot">
          <button type="button" class="tupa-send-btn" id="tupa-send">
            <paje-symbol name="send" size="15"></paje-symbol>
            <span>Enviar</span>
          </button>
          <button type="button" class="tupa-text-btn" id="tupa-save-draft">
            <paje-symbol name="download" size="14"></paje-symbol> Salvar rascunho
          </button>
          <button type="button" class="tupa-text-btn" id="tupa-toggle-cc">
            <paje-symbol name="plus" size="14"></paje-symbol> Cc
          </button>
          <button type="button" class="tupa-text-btn" id="tupa-attach">
            <paje-symbol name="package" size="14"></paje-symbol> Anexar
          </button>
          <span class="tupa-compose-spacer"></span>
          <button type="button" class="tupa-text-btn is-danger" id="tupa-discard">
            <paje-symbol name="trash" size="14"></paje-symbol> Descartar
          </button>
        </footer>
      </div>
    `;
  }

  /** Converte "nome@exemplo.com, outro@..." na lista de destinatários. */
  parseRecipients(raw) {
    return String(raw)
      .split(/[,;]/)
      .map(entry => entry.trim())
      .filter(Boolean)
      .map(email => ({ name: email.split('@')[0], email }));
  }

  collect() {
    return {
      id: this.values.id,
      threadId: this.values.threadId,
      accountId: this.querySelector('#tupa-from').value,
      to: this.parseRecipients(this.querySelector('#tupa-to').value),
      cc: this.parseRecipients(this.querySelector('#tupa-cc').value),
      subject: this.querySelector('#tupa-subject').value.trim() || '(sem assunto)',
      body: this.querySelector('#tupa-body').value
    };
  }

  setupEvents() {
    const close = () => this.remove();

    this.listen(this.querySelector('#tupa-compose-close'), 'click', close);
    this.listen(this.querySelector('#tupa-discard'), 'click', close);

    this.listen(this, 'pointerdown', (event) => {
      if (event.target === this) close();
    });

    this.listen(document, 'keydown', (event) => {
      if (event.key === 'Escape' && this.isConnected) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
      // Ctrl+Enter envia, como em qualquer cliente.
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && this.isConnected) {
        event.preventDefault();
        this.send();
      }
    }, { capture: true });

    this.listen(this.querySelector('#tupa-send'), 'click', () => this.send());

    this.listen(this.querySelector('#tupa-save-draft'), 'click', () => {
      globalEventBus.emit('tupa:save-draft', this.collect());
      close();
    });

    this.listen(this.querySelector('#tupa-toggle-cc'), 'click', () => {
      const field = this.querySelector('#tupa-cc-field');
      field.hidden = !field.hidden;
      if (!field.hidden) this.querySelector('#tupa-cc').focus();
    });

    this.listen(this.querySelector('#tupa-attach'), 'click', () => {
      globalEventBus.emit('tupa:attach-pending');
    });

    requestAnimationFrame(() => {
      const target = this.values.to ? this.querySelector('#tupa-body') : this.querySelector('#tupa-to');
      target?.focus();
      // Numa resposta, o cursor começa acima do texto citado.
      if (target?.id === 'tupa-body') target.setSelectionRange(0, 0);
    });
  }

  send() {
    const draft = this.collect();

    if (!draft.to.length) {
      const field = this.querySelector('#tupa-to');
      field.classList.add('is-invalid');
      field.focus();
      return;
    }

    globalEventBus.emit('tupa:send', draft);
    this.remove();
  }
}

if (!customElements.get('tupa-compose')) {
  customElements.define('tupa-compose', TupaCompose);
}

/**
 * Tupã — <tupa-reader>
 * O painel de leitura: a conversa aberta, com HTML isolado em sandbox e
 * bloqueio de imagens remotas por lista de domínios seguros / regex.
 */

import { PajeElement } from '/paje-ui/js/core/PajeElement.js';
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { PajeToast } from '/paje-ui/js/components/PajeToast.js';
import { escapeHtml, pluralize } from '/paje-ui/js/core/format.js';
import { tupaState } from '../services/TupaState.js';
import { mailStore } from '../services/MailStore.js';
import { formatMailDateFull, initialsOf, avatarHue, formatSize } from '../services/MailFormat.js';
import { mailSecurity, renderPlainTextSafe } from '../services/MailSecurity.js';

const ATTACHMENT_SYMBOLS = {
  sheet: 'sheet',
  document: 'document',
  image: 'image',
  archive: 'archive',
  code: 'code'
};

const SHIELD_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;

function detectHtmlSource(message) {
  if (message.bodyHtml && message.bodyHtml.trim()) return message.bodyHtml;
  const body = String(message.body || '').trim();
  if (/<(html|body|table|div|p|a|img|br)\b/i.test(body)) return body;
  return '';
}

export class TupaReader extends PajeElement {
  constructor() {
    super();
    this.messages = [];
    /** @type {Set<string>} Mensagens recolhidas na conversa. */
    this.collapsed = new Set();
    /** @type {Set<string>} Mensagens com carregamento único de imagens autorizado. */
    this.allowImagesOnce = new Set();
    /** @type {Map<string, string>} srcdoc pendente por message.id */
    this._pendingFrames = new Map();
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
      this.allowImagesOnce.clear();
      host.innerHTML = this.emptyMarkup();
      return;
    }

    await mailSecurity.loadRules();
    const prevThread = this._lastThreadId;
    this._lastThreadId = threadId;
    if (prevThread !== threadId) {
      this.allowImagesOnce.clear();
    }

    this.messages = await mailStore.thread(threadId);
    if (!this.messages.length) {
      host.innerHTML = this.emptyMarkup();
      return;
    }

    if (prevThread !== threadId) {
      this.collapsed = new Set(this.messages.slice(0, -1).map(message => message.id));
    }
    this.renderThread();
    if (prevThread !== threadId) host.scrollTop = 0;
  }

  renderThread() {
    const host = this.querySelector('#tupa-reader');
    if (!host) return;
    this._pendingFrames.clear();
    host.innerHTML = this.threadMarkup();
    // Aplica srcdoc após montar o DOM para evitar problemas de escape de atributos
    host.querySelectorAll('iframe.tupa-html-frame[data-frame-msg]').forEach(frame => {
      const id = frame.dataset.frameMsg;
      const doc = this._pendingFrames.get(id);
      if (doc) frame.srcdoc = doc;
    });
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
    const accountLabels = mailStore.getLabelsSync(last.accountId);

    return `
      <header class="tupa-reader-head">
        <h1>${escapeHtml(last.subject)}</h1>
        <div class="tupa-reader-meta">
          ${this.messages.length > 1 ? `<span>${pluralize(this.messages.length, 'mensagem', 'mensagens')}</span>` : ''}
          ${(last.labels || []).map(id => {
            const label = accountLabels.find(item => item.id === id);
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
          <button type="button" class="tupa-icon-btn" data-open-security="1" title="Domínios seguros para imagens">
            ${SHIELD_SVG}
          </button>
        </div>

        <div class="tupa-label-picker" id="tupa-label-picker" hidden>
          ${accountLabels.length ? accountLabels.map(label => `
            <button type="button" class="tupa-label-option ${(last.labels || []).includes(label.id) ? 'is-on' : ''}"
                    data-toggle-label="${escapeHtml(label.id)}">
              <span class="tupa-label-dot" style="--color: ${label.color}"></span>
              ${escapeHtml(label.name)}
            </button>
          `).join('') : `<div style="padding:8px 10px;font-size:12px;color:var(--paje-color-text-muted);">Nenhum marcador nesta conta</div>`}
        </div>
      </header>

      <div class="tupa-messages">
        ${this.messages.map(message => this.messageMarkup(message)).join('')}
      </div>
    `;
  }

  renderBodyBlock(message) {
    const rawHtml = detectHtmlSource(message);
    if (!rawHtml) {
      return `<div class="tupa-message-body">${renderPlainTextSafe(message.body)}</div>`;
    }

    const allowOnce = this.allowImagesOnce.has(message.id);
    const { html, blockedCount, blockedDomains } = mailSecurity.sanitizeEmailHtml(rawHtml, allowOnce);
    const srcdoc = mailSecurity.buildSandboxedSrcdoc(html);
    this._pendingFrames.set(message.id, srcdoc);

    const guardBanner = blockedCount > 0 ? `
      <div class="tupa-img-guard" role="region" aria-label="Proteção de imagens externas">
        <div class="tupa-img-guard-info">
          ${SHIELD_SVG}
          <span>
            <strong>${pluralize(blockedCount, 'imagem externa bloqueada', 'imagens externas bloqueadas')}</strong>
            por segurança (${blockedDomains.slice(0, 3).map(d => `<code>${escapeHtml(d)}</code>`).join(', ')}${blockedDomains.length > 3 ? ` +${blockedDomains.length - 3}` : ''}).
          </span>
        </div>
        <div class="tupa-img-guard-actions">
          <button type="button" class="paje-btn paje-btn-sm" data-allow-once="${escapeHtml(message.id)}">Carregar só neste e-mail</button>
          ${blockedDomains.slice(0, 2).map(dom => `
            <button type="button" class="paje-btn paje-btn-sm" data-trust-domain="${escapeHtml(dom)}">Confiar em ${escapeHtml(dom)}</button>
          `).join('')}
          <button type="button" class="paje-btn paje-btn-sm" data-open-security="1">Domínios seguros</button>
        </div>
      </div>
    ` : '';

    return `
      ${guardBanner}
      <div class="tupa-message-html-wrap">
        <iframe class="tupa-html-frame"
                data-frame-msg="${escapeHtml(message.id)}"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                referrerpolicy="no-referrer"
                title="Conteúdo do e-mail"></iframe>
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
          ${this.renderBodyBlock(message)}

          ${message.attachments.length ? `
            <div class="tupa-attachments">
              <div class="tupa-attachments-head">
                <paje-symbol name="package" size="13"></paje-symbol>
                ${pluralize(message.attachments.length, 'anexo', 'anexos')}
              </div>
              ${message.attachments.map((file, idx) => `
                <button type="button" class="tupa-attachment"
                        data-attachment="${escapeHtml(file.name)}"
                        data-attachment-msg="${escapeHtml(message.id)}"
                        data-attachment-idx="${idx}">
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
    this.listen(this, 'click', async (event) => {
      const allowOnceBtn = event.target.closest('[data-allow-once]');
      if (allowOnceBtn) {
        this.allowImagesOnce.add(allowOnceBtn.dataset.allowOnce);
        this.renderThread();
        return;
      }

      const trustBtn = event.target.closest('[data-trust-domain]');
      if (trustBtn) {
        const domain = trustBtn.dataset.trustDomain;
        try {
          await mailSecurity.addRule(domain, 'domain', 'Autorizado na leitura');
          PajeToast.show({
            type: 'success',
            title: 'Domínio autorizado',
            message: `Imagens de ${domain} liberadas.`
          });
          globalEventBus.emit('tupa:security-changed');
          this.renderThread();
        } catch (err) {
          PajeToast.show({ type: 'error', title: 'Erro', message: err.message });
        }
        return;
      }

      if (event.target.closest('[data-open-security]')) {
        return globalEventBus.emit('tupa:security');
      }

      const toggle = event.target.closest('[data-toggle]');
      if (toggle && !event.target.closest('[data-star]')) {
        const id = toggle.dataset.toggle;
        if (this.collapsed.has(id)) this.collapsed.delete(id);
        else this.collapsed.add(id);
        this.renderThread();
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
        return globalEventBus.emit('tupa:attachment', {
          name: attachment.dataset.attachment,
          messageId: attachment.dataset.attachmentMsg,
          index: Number(attachment.dataset.attachmentIdx || 0)
        });
      }
    });

    tupaState.subscribe('openThread', () => this.refresh());
    globalEventBus.on('tupa:security-changed', () => this.refresh());
    globalEventBus.on('tupa:mail-changed', (payload) => {
      if (!payload?.silent) this.refresh();
    });

    this.refresh();
  }
}

if (!customElements.get('tupa-reader')) {
  customElements.define('tupa-reader', TupaReader);
}

/**
 * Tupã — <tupa-sidebar>
 * Contas, pastas e marcadores, com as contagens de não lidas.
 */

import { PajeElement } from '/paje-ui/js/core/PajeElement.js';
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { escapeHtml } from '/paje-ui/js/core/format.js';
import { tupaState } from '../services/TupaState.js';
import { mailStore } from '../services/MailStore.js';
import { avatarHue, initialsOf } from '../services/MailFormat.js';

export class TupaSidebar extends PajeElement {
  render() {
    this.innerHTML = `
      <div class="tupa-sidebar">
        <div class="tupa-sidebar-scroll" id="tupa-sidebar-scroll"></div>
        <footer class="tupa-sidebar-foot" id="tupa-sidebar-foot"></footer>
      </div>
    `;
  }

  async refresh() {
    const host = this.querySelector('#tupa-sidebar-scroll');
    if (!host) return;

    const [accounts, unified, labels, stats] = await Promise.all([
      mailStore.accounts(),
      mailStore.folders(null),
      mailStore.labels(),
      mailStore.stats()
    ]);

    const perAccount = await Promise.all(accounts.map(async account => ({
      account,
      folders: await mailStore.folders(account.id)
    })));

    host.innerHTML = `
      <section class="tupa-sidebar-section">
        <div class="tupa-sidebar-title">Unificada</div>
        ${this.folderMarkup(unified, null)}
      </section>

      ${perAccount.map(({ account, folders }) => `
        <section class="tupa-sidebar-section">
          <div class="tupa-account" data-account="${account.id}">
            <span class="tupa-avatar" style="--hue: ${avatarHue(account.email)}">${initialsOf(account.name)}</span>
            <span class="tupa-account-text">
              <strong>${escapeHtml(account.name)}</strong>
              <span>${escapeHtml(account.email)}</span>
            </span>
          </div>
          ${this.folderMarkup(folders, account.id)}
        </section>
      `).join('')}

      <section class="tupa-sidebar-section">
        <div class="tupa-sidebar-title">Marcadores</div>
        ${labels.map(label => `
          <button type="button" class="tupa-folder" data-label="${label.id}">
            <span class="tupa-label-dot" style="--color: ${label.color}"></span>
            <span class="tupa-folder-name">${escapeHtml(label.name)}</span>
            ${label.count ? `<span class="tupa-folder-count is-muted">${label.count}</span>` : ''}
          </button>
        `).join('')}
      </section>
    `;

    const foot = this.querySelector('#tupa-sidebar-foot');
    if (foot) {
      foot.innerHTML = `
        <paje-symbol name="download" size="14"></paje-symbol>
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${stats.unread ? `${stats.unread} não lidas` : 'tudo lido'} · ${stats.total}</span>
        <button type="button" class="tupa-icon-btn" id="tupa-open-accounts" title="Configurar contas IMAP/SMTP" aria-label="Configurar contas IMAP/SMTP">
          <paje-symbol name="config" size="15"></paje-symbol>
        </button>
      `;
      foot.querySelector('#tupa-open-accounts').onclick = () => globalEventBus.emit('tupa:accounts');
    }

    this.bindItems();
    this.syncActive();
  }

  folderMarkup(folders, accountId) {
    return folders.map(folder => `
      <button type="button" class="tupa-folder"
              data-folder="${folder.kind}" data-account-scope="${accountId || ''}">
        <paje-symbol name="${folder.icon}" size="16"></paje-symbol>
        <span class="tupa-folder-name">${escapeHtml(folder.name)}</span>
        ${folder.unread ? `<span class="tupa-folder-count">${folder.unread}</span>` : ''}
      </button>
    `).join('');
  }

  bindItems() {
    this.querySelectorAll('[data-folder]').forEach(button => {
      this.listen(button, 'click', () => {
        tupaState.go({
          accountId: button.dataset.accountScope || null,
          folder: button.dataset.folder,
          label: null
        });
      });
    });

    this.querySelectorAll('[data-label]').forEach(button => {
      this.listen(button, 'click', () => tupaState.go({ label: button.dataset.label }));
    });

    this.querySelectorAll('[data-account]').forEach(item => {
      this.listen(item, 'click', () => {
        tupaState.go({ accountId: item.dataset.account, folder: 'inbox', label: null });
      });
    });
  }

  syncActive() {
    const { accountId, folder, label } = tupaState.get('route');

    this.querySelectorAll('[data-folder]').forEach(button => {
      const scope = button.dataset.accountScope || null;
      button.classList.toggle('is-active', !label && scope === accountId && button.dataset.folder === folder);
    });

    this.querySelectorAll('[data-label]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.label === label);
    });

    this.querySelectorAll('[data-account]').forEach(item => {
      item.classList.toggle('is-active', item.dataset.account === accountId);
    });
  }

  setupEvents() {
    tupaState.subscribe('route', () => this.syncActive());
    globalEventBus.on('tupa:mail-changed', () => this.refresh());

    this.refresh();
  }
}

if (!customElements.get('tupa-sidebar')) {
  customElements.define('tupa-sidebar', TupaSidebar);
}

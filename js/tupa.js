/**
 * Tupã — Módulo principal
 *
 * Gestor de e-mails do Pajé OS, na linha de Outlook e Thunderbird: contas,
 * pastas, conversas, painel de leitura e composição. Mesma arquitetura dos
 * demais apps — Web Components sobre o Pajé UI, EventBus e dados assíncronos.
 */

import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { PajeToast } from '/paje-ui/js/components/PajeToast.js';
import '/paje-ui/js/components/PajeSymbol.js';
import { pluralize } from '/paje-ui/js/core/format.js';
import { apiUrl } from '/paje-ui/js/core/TriboOrigin.js';

import { tupaState } from './services/TupaState.js';
import { mailStore } from './services/MailStore.js';

import './components/TupaMark.js';
import './components/TupaToolbar.js';
import './components/TupaSidebar.js';
import './components/TupaMessageList.js';
import './components/TupaReader.js';
import { TupaCompose } from './components/TupaCompose.js';
import { TupaAccounts } from './components/TupaAccounts.js';

export class TupaApp {
  constructor() {
    this.root = document.querySelector('.tupa-app-window');

    this.bindCompose();
    this.bindActions();
    this.bindLayout();
    this.bindShortcuts();

    this.applyTheme();
    this.applyLayout();
    mailStore.refreshFromBackend().then(ok => {
      if (ok) globalEventBus.emit('tupa:mail-changed');
      this.startAutoSync();
    });
  }

  startAutoSync() {
    if (this._autoSyncTimer) return;
    const runQuick = async (notify = true) => {
      try {
        const res = await mailStore.syncInboxQuick();
        if (res.synced > 0) {
          globalEventBus.emit('tupa:mail-changed', { silent: true });
          if (notify) {
            PajeToast.show({
              type: 'info',
              title: 'Novos e-mails',
              message: `${pluralize(res.synced, 'nova mensagem', 'novas mensagens')} na Caixa de Entrada.`
            });
          }
        }
      } catch {
        // silencioso em background
      }
    };
    setTimeout(() => runQuick(false), 3000);
    this._autoSyncTimer = setInterval(() => runQuick(true), 60000);
  }

  /* ------------------------------ composição ------------------------------ */

  bindCompose() {
    globalEventBus.on('tupa:accounts', () => TupaAccounts.open('accounts'));
    globalEventBus.on('tupa:security', () => TupaAccounts.open('security'));
    tupaState.subscribe('folder', () => TupaAccounts.close());
    tupaState.subscribe('label', () => TupaAccounts.close());
    globalEventBus.on('tupa:compose', (options) => TupaCompose.open(options || {}));

    globalEventBus.on('tupa:send', async (draft) => {
      try {
        const message = await mailStore.send(draft);
        globalEventBus.emit('tupa:mail-changed');
        PajeToast.show({
          type: 'success',
          title: 'Mensagem enviada',
          message: `Para ${message.to.map(person => person.email).join(', ')}`
        });
        setTimeout(async () => {
          try {
            const res = await mailStore.syncInboxQuick();
            if (res.synced > 0) globalEventBus.emit('tupa:mail-changed', { silent: true });
          } catch {}
        }, 6000);
      } catch (err) {
        PajeToast.show({
          type: 'error',
          title: 'Erro ao enviar',
          message: err.message || 'Falha no envio SMTP.'
        });
      }
    });

    globalEventBus.on('tupa:save-draft', async (draft) => {
      await mailStore.saveDraft({
        ...draft,
        date: new Date().toISOString(),
        preview: (draft.body || '').slice(0, 140)
      });
      globalEventBus.emit('tupa:mail-changed');
      PajeToast.show({ type: 'info', title: 'Rascunho salvo', message: draft.subject });
    });

    globalEventBus.on('tupa:attachment', async ({ name, messageId, index }) => {
      if (!messageId) return;
      const url = apiUrl(`/api/apps/tribo-os--2b1492c4ae9f5710b28a4ad83d871045/messages/${encodeURIComponent(messageId)}/attachments/${index || 0}`);
      PajeToast.show({ type: 'info', title: 'Baixando anexo', message: name || 'arquivo' });
      try {
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || `HTTP ${res.status}`);
        }
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = name || 'anexo';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } catch (err) {
        PajeToast.show({ type: 'error', title: 'Erro ao baixar anexo', message: err.message });
      }
    });
  }

  /* -------------------------------- ações -------------------------------- */

  /** Alvo das ações: a seleção múltipla, ou a conversa aberta. */
  targets() {
    const selection = tupaState.get('selection');
    if (selection.length) return selection;

    const open = tupaState.get('openThread');
    return open ? [open] : [];
  }

  bindActions() {
    globalEventBus.on('tupa:action', async (action) => {
      const threads = this.targets();
      if (!threads.length) return;

      const moves = { archive: 'archive', trash: 'trash', spam: 'spam' };
      const labels = { archive: 'Arquivada', trash: 'Movida para a lixeira', spam: 'Marcada como spam' };

      if (moves[action]) {
        await Promise.all(threads.map(threadId => mailStore.moveThread(threadId, moves[action])));
        this.afterBulk(`${pluralize(threads.length, 'conversa', 'conversas')} · ${labels[action]}`);
        return;
      }

      if (action === 'read' || action === 'unread') {
        await Promise.all(threads.map(threadId => mailStore.markThread(threadId, { read: action === 'read' })));
        this.afterBulk(null);
        return;
      }

      if (action === 'star') {
        await Promise.all(threads.map(async threadId => {
          const messages = await mailStore.thread(threadId);
          const on = messages.some(message => message.starred);
          await mailStore.markThread(threadId, { starred: !on });
        }));
        this.afterBulk(null);
      }
    });

    globalEventBus.on('tupa:star', async ({ id }) => {
      await mailStore.toggleStar(id);
      globalEventBus.emit('tupa:mail-changed');
    });

    globalEventBus.on('tupa:label', async ({ id, labelId }) => {
      await mailStore.setLabel(id, labelId);
      globalEventBus.emit('tupa:mail-changed');
    });

    globalEventBus.on('tupa:sync', async () => {
      PajeToast.show({
        type: 'info',
        title: 'Sincronizando',
        message: 'Atualizando pastas e marcadores via IMAP…'
      });
      try {
        const res = await mailStore.syncAllAccounts();
        globalEventBus.emit('tupa:mail-changed');
        PajeToast.show({
          type: 'success',
          title: 'Sincronização concluída',
          message: res.accounts
            ? `${res.synced} novas/atualizadas em ${pluralize(res.accounts, 'conta', 'contas')}.`
            : 'Nenhuma conta IMAP configurada.'
        });
      } catch (err) {
        PajeToast.show({
          type: 'error',
          title: 'Erro ao sincronizar',
          message: err.message
        });
      }
    });
  }

  /** Depois de uma ação em lote: limpa seleção, fecha a leitura e avisa. */
  afterBulk(message) {
    tupaState.clearSelection();
    tupaState.set('openThread', null);
    globalEventBus.emit('tupa:mail-changed');

    if (message) PajeToast.show({ type: 'success', title: 'Pronto', message });
  }

  /* -------------------------------- layout -------------------------------- */

  applyTheme() {
    document.documentElement.setAttribute('data-theme', tupaState.get('theme'));
  }

  applyLayout() {
    if (!this.root) return;

    this.root.classList.toggle('is-sidebar-hidden', !tupaState.get('sidebarOpen'));
    this.root.dataset.pane = tupaState.get('readingPane');
    this.root.dataset.density = tupaState.get('density');
  }

  bindLayout() {
    ['theme'].forEach(key => tupaState.subscribe(key, () => this.applyTheme()));
    ['sidebarOpen', 'readingPane', 'density'].forEach(key => {
      tupaState.subscribe(key, () => this.applyLayout());
    });

    globalEventBus.on('tupa:window', (action) => {
      if (action === 'maximize') {
        this.root?.classList.toggle('is-maximized');
        return;
      }
      PajeToast.show({
        type: 'info',
        title: action === 'minimize' ? 'Minimizar' : 'Fechar',
        message: 'O gerenciador de janelas do Pajé OS ainda será conectado.'
      });
    });
  }

  /* -------------------------------- atalhos -------------------------------- */

  bindShortcuts() {
    window.addEventListener('keydown', (event) => {
      const target = event.target;
      const typing = target instanceof HTMLElement
        && (target.matches('input, textarea, select') || target.isContentEditable);

      const ctrl = event.ctrlKey || event.metaKey;

      if (ctrl && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        return globalEventBus.emit('tupa:focus-search');
      }
      if (event.key === 'F5') {
        event.preventDefault();
        return globalEventBus.emit('tupa:sync');
      }
      if (event.key === 'F9') {
        event.preventDefault();
        return tupaState.toggle('sidebarOpen');
      }

      if (typing) return;

      // Nunca interceptar atalhos nativos do sistema/navegador (Ctrl+C, Ctrl+A, Ctrl+R, etc.)
      if (ctrl || event.altKey) return;

      if (event.key === 'Delete') {
        event.preventDefault();
        return globalEventBus.emit('tupa:action', 'trash');
      }
      if (event.key === 'Escape') {
        tupaState.clearSelection();
        return tupaState.set('openThread', null);
      }

      const hasSelection = Boolean(window.getSelection && window.getSelection().toString());
      if (hasSelection) return;

      switch (event.key.toLowerCase()) {
        case 'n':
          event.preventDefault();
          return globalEventBus.emit('tupa:compose', {});
        case 'a': return globalEventBus.emit('tupa:action', 'archive');
        case 'r': return globalEventBus.emit('tupa:action', 'read');
        case 'u': return globalEventBus.emit('tupa:action', 'unread');
        case 's': return globalEventBus.emit('tupa:action', 'star');
        case 'j':
        case 'k':
          event.preventDefault();
          return globalEventBus.emit('tupa:list-focus');
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.tupaApp = new TupaApp();
});

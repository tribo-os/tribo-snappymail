/**
 * Tupã / Tribo Mail — Painel inline de Contas IMAP/SMTP dentro de .tupa-panes
 * (largura fluida total, sem modal apertado).
 */
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { PajeToast } from '/paje-ui/js/components/PajeToast.js';
import { escapeHtml } from '/paje-ui/js/core/format.js';

const PRESETS = {
  gmail:   { imapHost: 'imap.gmail.com',        imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.gmail.com',        smtpPort: 587, smtpTls: 'starttls' },
  outlook: { imapHost: 'outlook.office365.com', imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.office365.com',    smtpPort: 587, smtpTls: 'starttls' },
  icloud:  { imapHost: 'imap.mail.me.com',      imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.mail.me.com',      smtpPort: 587, smtpTls: 'starttls' },
  yahoo:   { imapHost: 'imap.mail.yahoo.com',   imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.mail.yahoo.com',   smtpPort: 465, smtpTls: 'ssl' },
  custom:  { imapHost: '',                      imapPort: 993, imapTls: 'ssl',      smtpHost: '',                      smtpPort: 587, smtpTls: 'starttls' },
};

const STORAGE_KEY = 'tribo.mail.accounts.v1';

function loadSavedAccounts() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}

function saveAccountsList(list) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch {}
}

export class TupaAccounts {
  static close() {
    const panes = document.querySelector('.tupa-panes');
    if (!panes) return;
    const panel = panes.querySelector('#tupa-accounts-view');
    if (panel) panel.hidden = true;
    panes.classList.remove('is-accounts-open');
  }

  static open() {
    const panes = document.querySelector('.tupa-panes');
    if (!panes) return;

    let view = panes.querySelector('#tupa-accounts-view');
    if (!view) {
      view = document.createElement('section');
      view.id = 'tupa-accounts-view';
      view.className = 'tupa-accounts-view';
      view.setAttribute('aria-label', 'Configuração de Contas de E-mail');
      view.innerHTML = `
        <header class="tupa-acc-head">
          <div class="tupa-acc-head-left">
            <button type="button" class="paje-btn paje-btn-sm" data-close-acc>← Voltar aos e-mails</button>
            <div>
              <h3>Contas de E-mail (IMAP / SMTP)</h3>
              <small>Espelhamento IMAP em SQLite local — zero PHP, credenciais mantidas apenas nesta máquina.</small>
            </div>
          </div>
          <button type="button" id="tupa-acc-new" class="paje-btn paje-btn-primary paje-btn-sm">+ Nova conta</button>
        </header>
        <div class="tupa-acc-body">
          <aside class="tupa-acc-list-col">
            <div class="tupa-sidebar-title">Contas configuradas</div>
            <div id="tupa-acc-saved" class="tupa-acc-saved"></div>
          </aside>
          <form id="tupa-acc-form" class="tupa-acc-form">
            <input type="hidden" id="tupa-acc-id">
            <div class="tupa-acc-presets" role="group" aria-label="Provedor">
              <button type="button" class="tupa-acc-preset is-active" data-preset="gmail">Gmail</button>
              <button type="button" class="tupa-acc-preset" data-preset="outlook">Hotmail / Outlook</button>
              <button type="button" class="tupa-acc-preset" data-preset="icloud">iCloud</button>
              <button type="button" class="tupa-acc-preset" data-preset="yahoo">Yahoo</button>
              <button type="button" class="tupa-acc-preset" data-preset="custom">Personalizado</button>
            </div>
            <div class="tupa-acc-grid-2">
              <label><span>Nome de exibição</span><input id="tupa-acc-name" class="paje-input" required placeholder="Gleison"></label>
              <label><span>Endereço de e-mail</span><input id="tupa-acc-email" type="email" class="paje-input" required placeholder="voce@gmail.com"></label>
            </div>
            <label><span>Senha ou Senha de Aplicativo</span><input id="tupa-acc-pass" type="password" autocomplete="new-password" class="paje-input" placeholder="Para Gmail/Hotmail utilize Senha de App"></label>
            <fieldset class="tupa-acc-box">
              <legend>Recebimento (IMAP — Espelho)</legend>
              <div class="tupa-acc-grid-3">
                <label><span>Servidor IMAP</span><input id="tupa-imap-host" class="paje-input" required placeholder="imap.gmail.com"></label>
                <label><span>Porta</span><input id="tupa-imap-port" type="number" class="paje-input" required value="993"></label>
                <label><span>Segurança</span>
                  <select id="tupa-imap-tls" class="paje-input">
                    <option value="ssl">SSL/TLS (993)</option>
                    <option value="starttls">STARTTLS (143)</option>
                  </select>
                </label>
              </div>
            </fieldset>
            <fieldset class="tupa-acc-box">
              <legend>Envio (SMTP)</legend>
              <div class="tupa-acc-grid-3">
                <label><span>Servidor SMTP</span><input id="tupa-smtp-host" class="paje-input" required placeholder="smtp.gmail.com"></label>
                <label><span>Porta</span><input id="tupa-smtp-port" type="number" class="paje-input" required value="587"></label>
                <label><span>Segurança</span>
                  <select id="tupa-smtp-tls" class="paje-input">
                    <option value="starttls">STARTTLS (587)</option>
                    <option value="ssl">SSL/TLS (465)</option>
                  </select>
                </label>
              </div>
            </fieldset>
            <label class="tupa-acc-mirror">
              <input id="tupa-acc-mirror" type="checkbox" checked>
              <span><strong>Espelhamento IMAP seguro:</strong> manter todas as mensagens originais no servidor (nunca apagar ao sincronizar).</span>
            </label>
            <div id="tupa-acc-status" class="tupa-acc-status" role="status"></div>
            <footer class="tupa-acc-foot">
              <button type="button" id="tupa-acc-test" class="paje-btn paje-btn-sm">Testar conexão</button>
              <button type="button" id="tupa-acc-del" class="paje-btn paje-btn-sm" hidden>Remover conta</button>
              <span style="flex:1"></span>
              <button type="submit" class="paje-btn paje-btn-primary paje-btn-sm">Salvar conta</button>
            </footer>
          </form>
        </div>
      `;
      panes.appendChild(view);
      view.querySelector('[data-close-acc]').onclick = () => TupaAccounts.close();
    }

    const $ = id => view.querySelector('#' + id);
    const applyPreset = key => {
      const p = PRESETS[key] || PRESETS.custom;
      view.querySelectorAll('.tupa-acc-preset').forEach(b => b.classList.toggle('is-active', b.dataset.preset === key));
      if (p.imapHost) $('tupa-imap-host').value = p.imapHost;
      $('tupa-imap-port').value = p.imapPort;
      $('tupa-imap-tls').value = p.imapTls;
      if (p.smtpHost) $('tupa-smtp-host').value = p.smtpHost;
      $('tupa-smtp-port').value = p.smtpPort;
      $('tupa-smtp-tls').value = p.smtpTls;
    };

    const fillForm = acc => {
      $('tupa-acc-id').value = acc?.id || '';
      $('tupa-acc-name').value = acc?.name || '';
      $('tupa-acc-email').value = acc?.email || '';
      $('tupa-acc-pass').value = '';
      applyPreset(acc?.provider || 'gmail');
      if (acc?.imapHost) $('tupa-imap-host').value = acc.imapHost;
      if (acc?.imapPort) $('tupa-imap-port').value = acc.imapPort;
      if (acc?.imapTls) $('tupa-imap-tls').value = acc.imapTls;
      if (acc?.smtpHost) $('tupa-smtp-host').value = acc.smtpHost;
      if (acc?.smtpPort) $('tupa-smtp-port').value = acc.smtpPort;
      if (acc?.smtpTls) $('tupa-smtp-tls').value = acc.smtpTls;
      $('tupa-acc-mirror').checked = acc ? acc.mirrorOnly !== false : true;
      $('tupa-acc-del').hidden = !acc;
      $('tupa-acc-status').textContent = '';
    };

    const renderList = () => {
      const list = loadSavedAccounts();
      const host = $('tupa-acc-saved');
      if (!list.length) {
        host.innerHTML = '<div class="tupa-acc-empty">Nenhuma conta cadastrada.<br>Preencha ao lado para adicionar Gmail, Hotmail ou IMAP próprio.</div>';
        return;
      }
      host.innerHTML = list.map(a => `
        <button type="button" class="tupa-acc-card ${a.id === $('tupa-acc-id').value ? 'is-active' : ''}" data-acc="${escapeHtml(a.id)}">
          <strong>${escapeHtml(a.name)}</strong>
          <span>${escapeHtml(a.email)}</span>
          <small>${escapeHtml(a.imapHost)}:${escapeHtml(String(a.imapPort))} · ${a.mirrorOnly !== false ? 'Espelho IMAP' : 'Padrão'}</small>
        </button>
      `).join('');
      host.querySelectorAll('[data-acc]').forEach(btn => {
        btn.onclick = () => {
          const found = loadSavedAccounts().find(x => x.id === btn.dataset.acc);
          fillForm(found);
          renderList();
        };
      });
    };

    view.querySelectorAll('.tupa-acc-preset').forEach(b => { b.onclick = () => applyPreset(b.dataset.preset); });
    $('tupa-acc-new').onclick = () => { fillForm(null); renderList(); $('tupa-acc-name').focus(); };
    $('tupa-acc-test').onclick = () => {
      const h = $('tupa-imap-host').value.trim();
      const p = $('tupa-imap-port').value;
      $('tupa-acc-status').textContent = h
        ? `Parâmetros validados (${h}:${p}). Teste IMAP real será conectado na etapa FastAPI + SQLite.`
        : 'Informe o servidor IMAP antes de testar.';
    };
    $('tupa-acc-del').onclick = () => {
      const id = $('tupa-acc-id').value;
      if (!id) return;
      saveAccountsList(loadSavedAccounts().filter(x => x.id !== id));
      fillForm(null);
      renderList();
      PajeToast.show({ type: 'info', title: 'Conta removida', message: 'Configuração removida localmente.' });
      globalEventBus.emit('tupa:mail-changed');
    };
    $('tupa-acc-form').onsubmit = ev => {
      ev.preventDefault();
      const list = loadSavedAccounts();
      const id = $('tupa-acc-id').value || ('acc-' + Date.now());
      const preset = view.querySelector('.tupa-acc-preset.is-active')?.dataset.preset || 'custom';
      const item = {
        id,
        name: $('tupa-acc-name').value.trim(),
        email: $('tupa-acc-email').value.trim(),
        provider: preset,
        imapHost: $('tupa-imap-host').value.trim(),
        imapPort: Number($('tupa-imap-port').value) || 993,
        imapTls: $('tupa-imap-tls').value,
        smtpHost: $('tupa-smtp-host').value.trim(),
        smtpPort: Number($('tupa-smtp-port').value) || 587,
        smtpTls: $('tupa-smtp-tls').value,
        mirrorOnly: $('tupa-acc-mirror').checked,
      };
      const idx = list.findIndex(x => x.id === id);
      if (idx >= 0) list[idx] = item; else list.push(item);
      saveAccountsList(list);
      fillForm(item);
      renderList();
      $('tupa-acc-status').textContent = 'Conta salva localmente.';
      PajeToast.show({ type: 'success', title: 'Conta salva', message: item.email });
      globalEventBus.emit('tupa:mail-changed');
    };

    const existing = loadSavedAccounts();
    fillForm(existing[0] || null);
    renderList();
    view.hidden = false;
    panes.classList.add('is-accounts-open');
  }
}

/**
 * Tupã / Tribo Mail — Painel inline de Contas IMAP/SMTP conectado ao backend FastAPI + SQLite.
 */
import { globalEventBus } from '/paje-ui/js/core/EventBus.js';
import { PajeToast } from '/paje-ui/js/components/PajeToast.js';
import { escapeHtml } from '/paje-ui/js/core/format.js';
import { apiUrl } from '/paje-ui/js/core/TriboOrigin.js';
import { mailStore } from '../services/MailStore.js';
import { mailSecurity } from '../services/MailSecurity.js';

const APP_API = () => apiUrl('/api/apps/tribo-os--2b1492c4ae9f5710b28a4ad83d871045');

const PRESETS = {
  gmail:   {
    imapHost: 'imap.gmail.com',        imapPort: 993, imapTls: 'ssl',
    smtpHost: 'smtp.gmail.com',        smtpPort: 587, smtpTls: 'starttls',
    helpText: 'O Gmail não aceita a senha normal no IMAP/SMTP. Crie uma Senha de App (16 letras) na sua Conta Google:',
    helpLabel: 'Gerar Senha de App do Google',
    helpUrl: 'https://myaccount.google.com/apppasswords',
  },
  outlook: {
    imapHost: 'outlook.office365.com', imapPort: 993, imapTls: 'ssl',
    smtpHost: 'smtp.office365.com',    smtpPort: 587, smtpTls: 'starttls',
    helpText: 'Contas Microsoft (Hotmail/Outlook) com verificação em duas etapas exigem uma Senha de Aplicativo:',
    helpLabel: 'Abrir Segurança da Conta Microsoft',
    helpUrl: 'https://account.live.com/proofs/manage/additional',
  },
  icloud:  {
    imapHost: 'imap.mail.me.com',      imapPort: 993, imapTls: 'ssl',
    smtpHost: 'smtp.mail.me.com',      smtpPort: 587, smtpTls: 'starttls',
    helpText: 'O iCloud Mail exige uma senha específica de aplicativo:',
    helpLabel: 'Gerar Senha de App no iCloud',
    helpUrl: 'https://appleid.apple.com/account/manage',
  },
  yahoo:   {
    imapHost: 'imap.mail.yahoo.com',   imapPort: 993, imapTls: 'ssl',
    smtpHost: 'smtp.mail.yahoo.com',   smtpPort: 465, smtpTls: 'ssl',
    helpText: 'O Yahoo Mail exige uma Senha de Aplicativo para conexão IMAP/SMTP:',
    helpLabel: 'Gerar Senha de App no Yahoo',
    helpUrl: 'https://login.yahoo.com/account/security/app-passwords',
  },
  custom:  {
    imapHost: '',                      imapPort: 993, imapTls: 'ssl',
    smtpHost: '',                      smtpPort: 587, smtpTls: 'starttls',
    helpText: '', helpLabel: '', helpUrl: '',
  },
};

async function apiJson(path, opts = {}) {
  const res = await fetch(`${APP_API()}${path}`, {
    credentials: 'include',
    cache: 'no-store',
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data;
}

export class TupaAccounts {
  static close() {
    const panes = document.querySelector('.tupa-panes');
    if (!panes) return;
    const panel = panes.querySelector('#tupa-accounts-view');
    if (panel) panel.hidden = true;
    panes.classList.remove('is-accounts-open');
  }

  static async open(initialTab = 'accounts') {
    const panes = document.querySelector('.tupa-panes');
    if (!panes) return;

    let view = panes.querySelector('#tupa-accounts-view');
    if (!view) {
      view = document.createElement('section');
      view.id = 'tupa-accounts-view';
      view.className = 'tupa-accounts-view';
      view.setAttribute('aria-label', 'Configurações do Tribo Mail');
      view.innerHTML = `
        <header class="tupa-acc-head">
          <div class="tupa-acc-head-left">
            <button type="button" class="paje-btn paje-btn-sm" data-close-acc>← Voltar aos e-mails</button>
            <div>
              <h3>Configurações do Tribo Mail</h3>
              <small>Espelhamento IMAP em SQLite local e política de segurança para imagens remotas.</small>
            </div>
          </div>
          <div class="tupa-acc-tabs" role="tablist">
            <button type="button" class="tupa-acc-preset is-active" data-acc-tab="accounts">Contas IMAP / SMTP</button>
            <button type="button" class="tupa-acc-preset" data-acc-tab="security">Domínios Seguros (Imagens)</button>
            <button type="button" id="tupa-acc-new" class="paje-btn paje-btn-primary paje-btn-sm">+ Nova conta</button>
          </div>
        </header>
        <div class="tupa-acc-body" id="tupa-tab-accounts">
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
            <label><span>Senha ou Senha de Aplicativo</span><input id="tupa-acc-pass" type="password" autocomplete="new-password" class="paje-input" placeholder="Para Gmail/Hotmail utilize Senha de App (deixe vazio para manter a atual)"></label>
            <div id="tupa-acc-help" class="tupa-acc-help" hidden>
              <span id="tupa-acc-help-text"></span>
              <a id="tupa-acc-help-link" href="#" target="_blank" rel="noopener noreferrer"></a>
            </div>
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
              <button type="button" id="tupa-acc-sync" class="paje-btn paje-btn-sm" hidden>Sincronizar IMAP</button>
              <button type="button" id="tupa-acc-del" class="paje-btn paje-btn-sm" hidden>Remover</button>
              <span style="flex:1"></span>
              <button type="submit" class="paje-btn paje-btn-primary paje-btn-sm">Salvar conta</button>
            </footer>
          </form>
        </div>
        <div class="tupa-acc-body tupa-sec-body" id="tupa-tab-security" hidden>
          <aside class="tupa-acc-list-col">
            <div class="tupa-sidebar-title">Regras autorizadas</div>
            <div id="tupa-sec-list" class="tupa-acc-saved"></div>
          </aside>
          <div class="tupa-acc-form">
            <fieldset class="tupa-acc-box">
              <legend>Liberar imagens externas por Domínio ou Regex</legend>
              <p class="tupa-sec-hint">Por padrão, toda imagem externa (<code>http://</code> / <code>https://</code>) é bloqueada na leitura para evitar pixels de rastreamento e ataques. Apenas domínios que casarem com uma regra abaixo serão renderizados automaticamente.</p>
              <form id="tupa-sec-form" class="tupa-sec-form">
                <div class="tupa-acc-grid-3">
                  <label><span>Tipo de regra</span>
                    <select id="tupa-sec-mode" class="paje-input">
                      <option value="domain">Domínio (ex.: github.com)</option>
                      <option value="regex">Regex (ex.: ^.*\\.google(usercontent)?\\.com$)</option>
                    </select>
                  </label>
                  <label style="grid-column: span 2;"><span>Domínio ou expressão regular</span>
                    <input id="tupa-sec-pattern" class="paje-input" required placeholder="github.com ou *.googleusercontent.com">
                  </label>
                </div>
                <div class="tupa-acc-grid-2">
                  <label><span>Descrição (opcional)</span>
                    <input id="tupa-sec-label" class="paje-input" placeholder="Ex.: CDN do GitHub">
                  </label>
                  <div style="display:flex;align-items:flex-end;">
                    <button type="submit" class="paje-btn paje-btn-primary paje-btn-sm">+ Adicionar regra segura</button>
                  </div>
                </div>
              </form>
              <div id="tupa-sec-status" class="tupa-acc-status" role="status"></div>
            </fieldset>
            <fieldset class="tupa-acc-box">
              <legend>Testar domínio contra suas regras</legend>
              <div class="tupa-acc-grid-2">
                <label><span>Hostname de teste</span>
                  <input id="tupa-sec-test-host" class="paje-input" placeholder="ci3.googleusercontent.com">
                </label>
                <div style="display:flex;align-items:flex-end;">
                  <div id="tupa-sec-test-result" class="tupa-sec-test-result">Digite um domínio para testar.</div>
                </div>
              </div>
            </fieldset>
          </div>
        </div>
      `;
      panes.appendChild(view);
      view.querySelector('[data-close-acc]').onclick = () => TupaAccounts.close();
    }

    const $ = id => view.querySelector('#' + id);
    let accountsCache = [];

    const applyPreset = key => {
      const p = PRESETS[key] || PRESETS.custom;
      view.querySelectorAll('.tupa-acc-preset').forEach(b => b.classList.toggle('is-active', b.dataset.preset === key));
      if (p.imapHost) $('tupa-imap-host').value = p.imapHost;
      $('tupa-imap-port').value = p.imapPort;
      $('tupa-imap-tls').value = p.imapTls;
      if (p.smtpHost) $('tupa-smtp-host').value = p.smtpHost;
      $('tupa-smtp-port').value = p.smtpPort;
      $('tupa-smtp-tls').value = p.smtpTls;
      const helpBox = $('tupa-acc-help');
      if (p.helpUrl) {
        helpBox.hidden = false;
        $('tupa-acc-help-text').textContent = p.helpText;
        const link = $('tupa-acc-help-link');
        link.href = p.helpUrl;
        link.textContent = `${p.helpLabel} (${p.helpUrl})`;
      } else {
        helpBox.hidden = true;
      }
    };

    const readPayload = () => ({
      id: $('tupa-acc-id').value.trim(),
      name: $('tupa-acc-name').value.trim(),
      email: $('tupa-acc-email').value.trim(),
      password: $('tupa-acc-pass').value,
      provider: view.querySelector('.tupa-acc-preset.is-active')?.dataset.preset || 'custom',
      imapHost: $('tupa-imap-host').value.trim(),
      imapPort: Number($('tupa-imap-port').value) || 993,
      imapTls: $('tupa-imap-tls').value,
      smtpHost: $('tupa-smtp-host').value.trim(),
      smtpPort: Number($('tupa-smtp-port').value) || 587,
      smtpTls: $('tupa-smtp-tls').value,
      mirrorOnly: $('tupa-acc-mirror').checked,
    });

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
      $('tupa-acc-sync').hidden = !acc;
      $('tupa-acc-status').textContent = acc?.hasPassword ? 'Senha salva no banco SQLite local.' : '';
    };

    const renderList = () => {
      const host = $('tupa-acc-saved');
      if (!accountsCache.length) {
        host.innerHTML = '<div class="tupa-acc-empty">Nenhuma conta cadastrada no SQLite.<br>Preencha ao lado para conectar Gmail, Hotmail, iCloud, Yahoo ou IMAP próprio.</div>';
        return;
      }
      host.innerHTML = accountsCache.map(a => `
        <button type="button" class="tupa-acc-card ${a.id === $('tupa-acc-id').value ? 'is-active' : ''}" data-acc="${escapeHtml(a.id)}">
          <strong>${escapeHtml(a.name)}</strong>
          <span>${escapeHtml(a.email)}</span>
          <small>${escapeHtml(a.imapHost)}:${escapeHtml(String(a.imapPort))} · ${a.hasPassword ? 'Pronta' : 'Sem senha'}</small>
        </button>
      `).join('');
      host.querySelectorAll('[data-acc]').forEach(btn => {
        btn.onclick = () => {
          const found = accountsCache.find(x => x.id === btn.dataset.acc);
          fillForm(found);
          renderList();
        };
      });
    };

    const loadAccounts = async (selectId = null) => {
      try {
        const res = await apiJson('/accounts');
        accountsCache = res.accounts || [];
        const picked = selectId ? accountsCache.find(a => a.id === selectId) : accountsCache[0];
        fillForm(picked || null);
        renderList();
      } catch (e) {
        $('tupa-acc-status').textContent = 'Erro ao carregar contas: ' + e.message;
      }
    };

    view.querySelectorAll('.tupa-acc-preset').forEach(b => { b.onclick = () => applyPreset(b.dataset.preset); });
    $('tupa-acc-new').onclick = () => { fillForm(null); renderList(); $('tupa-acc-name').focus(); };

    $('tupa-acc-test').onclick = async () => {
      $('tupa-acc-status').textContent = 'Testando autenticação IMAP e SMTP…';
      try {
        const res = await apiJson('/accounts/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(readPayload()),
        });
        $('tupa-acc-status').textContent = res.detail || 'Conexão validada!';
        PajeToast.show({ type: 'success', title: 'Conexão OK', message: res.detail || 'IMAP e SMTP OK' });
      } catch (e) {
        $('tupa-acc-status').textContent = 'Falha: ' + e.message;
        PajeToast.show({ type: 'error', title: 'Falha na conexão', message: e.message });
      }
    };

    $('tupa-acc-sync').onclick = async () => {
      const id = $('tupa-acc-id').value;
      if (!id) return;
      const syncBtn = $('tupa-acc-sync');
      syncBtn.disabled = true;
      const plan = [
        ['inbox', 'Caixa de Entrada', 25],
        ['sent', 'Enviados', 15],
        ['drafts', 'Rascunhos', 15],
        ['spam', 'Spam', 15],
        ['trash', 'Lixeira', 15],
      ];
      let totalSynced = 0;
      try {
        for (const [folder, label, limit] of plan) {
          $('tupa-acc-status').textContent = `Espelhando ${label} via IMAP…`;
          const res = await apiJson(`/accounts/${encodeURIComponent(id)}/sync?folder=${folder}&limit=${limit}`, { method: 'POST' });
          totalSynced += Number(res.synced || 0);
        }
        await mailStore.refreshFromBackend();
        globalEventBus.emit('tupa:mail-changed');
        $('tupa-acc-status').textContent = `Sincronização completa (Entrada, Enviados, Rascunhos, Spam e Lixeira)! ${totalSynced} novas mensagens espelhadas.`;
        PajeToast.show({ type: 'success', title: 'IMAP sincronizado', message: `${totalSynced} novas mensagens em todas as pastas.` });
      } catch (e) {
        $('tupa-acc-status').textContent = 'Erro ao sincronizar: ' + e.message;
        PajeToast.show({ type: 'error', title: 'Erro IMAP', message: e.message });
      } finally {
        syncBtn.disabled = false;
      }
    };

    $('tupa-acc-del').onclick = async () => {
      const id = $('tupa-acc-id').value;
      if (!id) return;
      try {
        await apiJson(`/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
        await loadAccounts();
        await mailStore.refreshFromBackend();
        globalEventBus.emit('tupa:mail-changed');
        PajeToast.show({ type: 'info', title: 'Conta removida', message: 'Conta removida do SQLite local.' });
      } catch (e) {
        $('tupa-acc-status').textContent = 'Erro ao remover: ' + e.message;
      }
    };

    $('tupa-acc-form').onsubmit = async ev => {
      ev.preventDefault();
      $('tupa-acc-status').textContent = 'Salvando conta no SQLite local…';
      try {
        const res = await apiJson('/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(readPayload()),
        });
        await loadAccounts(res.account?.id);
        await mailStore.refreshFromBackend();
        globalEventBus.emit('tupa:mail-changed');
        $('tupa-acc-status').textContent = `Conta ${res.account?.email || ''} salva no SQLite! Clique em "Testar conexão" ou "Sincronizar IMAP".`;
        PajeToast.show({ type: 'success', title: 'Conta salva', message: res.account?.email || '' });
      } catch (e) {
        $('tupa-acc-status').textContent = 'Erro ao salvar: ' + e.message;
        PajeToast.show({ type: 'error', title: 'Erro ao salvar', message: e.message });
      }
    };

    const renderSecurityRules = async () => {
      const rules = await mailSecurity.loadRules(true);
      const list = $('tupa-sec-list');
      if (!list) return;
      if (!rules.length) {
        list.innerHTML = '<div class="tupa-acc-empty">Nenhum domínio autorizado ainda.<br>Todas as imagens externas estão bloqueadas por padrão.</div>';
        return;
      }
      list.innerHTML = rules.map(r => `
        <div class="tupa-sec-rule">
          <div class="tupa-sec-rule-info">
            <span class="tupa-sec-badge">${r.mode === 'regex' ? 'REGEX' : 'DOMÍNIO'}</span>
            <strong>${escapeHtml(r.pattern)}</strong>
            ${r.label ? `<small>${escapeHtml(r.label)}</small>` : ''}
          </div>
          <button type="button" class="paje-btn paje-btn-sm" data-del-rule="${escapeHtml(r.id)}" title="Remover regra">Remover</button>
        </div>
      `).join('');
      list.querySelectorAll('[data-del-rule]').forEach(btn => {
        btn.onclick = async () => {
          try {
            await mailSecurity.removeRule(btn.dataset.delRule);
            await renderSecurityRules();
            globalEventBus.emit('tupa:security-changed');
            PajeToast.show({ type: 'info', title: 'Regra removida', message: 'Domínio removido da lista segura.' });
          } catch (err) {
            $('tupa-sec-status').textContent = 'Erro: ' + err.message;
          }
        };
      });
    };

    const secMode = $('tupa-sec-mode');
    if (secMode) {
      secMode.onchange = () => {
        const pat = $('tupa-sec-pattern');
        if (!pat) return;
        pat.placeholder = secMode.value === 'regex'
          ? '^([a-z0-9-]+\\.)?google(usercontent)?\\.com$'
          : 'github.com ou *.googleusercontent.com';
      };
    }

    const secForm = $('tupa-sec-form');
    if (secForm) {
      secForm.onsubmit = async ev => {
        ev.preventDefault();
        const mode = $('tupa-sec-mode').value;
        const pattern = $('tupa-sec-pattern').value.trim();
        const label = $('tupa-sec-label').value.trim();
        try {
          await mailSecurity.addRule(pattern, mode, label);
          $('tupa-sec-pattern').value = '';
          $('tupa-sec-label').value = '';
          $('tupa-sec-status').textContent = `Regra "${pattern}" adicionada com sucesso!`;
          await renderSecurityRules();
          globalEventBus.emit('tupa:security-changed');
          PajeToast.show({ type: 'success', title: 'Domínio seguro salvo', message: pattern });
        } catch (err) {
          $('tupa-sec-status').textContent = 'Erro: ' + err.message;
          PajeToast.show({ type: 'error', title: 'Regra inválida', message: err.message });
        }
      };
    }

    const testInput = $('tupa-sec-test-host');
    if (testInput) {
      testInput.oninput = () => {
        const val = testInput.value.trim();
        const out = $('tupa-sec-test-result');
        if (!val) {
          out.textContent = 'Digite um domínio para testar.';
          out.dataset.state = '';
          return;
        }
        const host = val.includes('://') ? mailSecurity.extractHost(val) : val.toLowerCase();
        const allowed = mailSecurity.isDomainAllowed(host);
        out.textContent = allowed ? `Autorizado (${host})` : `Bloqueado (${host})`;
        out.dataset.state = allowed ? 'ok' : 'blocked';
      };
    }

    const switchTab = async (tab) => {
      const isSec = tab === 'security';
      $('tupa-tab-accounts').hidden = isSec;
      $('tupa-tab-security').hidden = !isSec;
      $('tupa-acc-new').hidden = isSec;
      view.querySelectorAll('[data-acc-tab]').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.accTab === tab);
      });
      if (isSec) await renderSecurityRules();
      else await loadAccounts();
    };

    view.querySelectorAll('[data-acc-tab]').forEach(btn => {
      btn.onclick = () => switchTab(btn.dataset.accTab);
    });

    view.hidden = false;
    panes.classList.add('is-accounts-open');
    await switchTab(initialTab);
  }
}

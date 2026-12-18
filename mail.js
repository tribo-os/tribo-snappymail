/* Tribo Mail 2.0 — Interface nativa (HTML/CSS tokens + pronto para FastAPI/SQLite/IMAP) */

const PRESETS = {
  gmail:   { imapHost: 'imap.gmail.com',         imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.gmail.com',         smtpPort: 587, smtpTls: 'starttls' },
  outlook: { imapHost: 'outlook.office365.com',  imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.office365.com',     smtpPort: 587, smtpTls: 'starttls' },
  icloud:  { imapHost: 'imap.mail.me.com',       imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.mail.me.com',       smtpPort: 587, smtpTls: 'starttls' },
  yahoo:   { imapHost: 'imap.mail.yahoo.com',    imapPort: 993, imapTls: 'ssl',      smtpHost: 'smtp.mail.yahoo.com',    smtpPort: 465, smtpTls: 'ssl' },
  custom:  { imapHost: '',                       imapPort: 993, imapTls: 'ssl',      smtpHost: '',                       smtpPort: 587, smtpTls: 'starttls' },
};

const FOLDERS = [
  { id: 'inbox',   label: 'Caixa de Entrada', icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>' },
  { id: 'starred', label: 'Favoritos',        icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' },
  { id: 'sent',    label: 'Enviados',         icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>' },
  { id: 'drafts',  label: 'Rascunhos',        icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' },
  { id: 'spam',    label: 'Spam',             icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>' },
  { id: 'trash',   label: 'Lixeira',          icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>' },
];

const STORAGE_KEY = 'tribo.mail.v2.state';

const DEFAULT_STATE = {
  accounts: [
    {
      id: 'acc-demo',
      name: 'Conta Principal',
      email: 'gleison@tribo.local',
      provider: 'gmail',
      imapHost: 'imap.gmail.com',
      imapPort: 993,
      imapTls: 'ssl',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 587,
      smtpTls: 'starttls',
      mirrorOnly: true,
    },
  ],
  activeAccountId: 'acc-demo',
  messages: [
    {
      id: 'm1',
      accountId: 'acc-demo',
      folder: 'inbox',
      fromName: 'Tribo OS',
      fromEmail: 'sistema@tribo-os.local',
      to: 'gleison@tribo.local',
      subject: 'Bem-vindo ao novo Tribo Mail 2.0 (100% nativo, sem PHP)',
      date: 'Agora',
      unread: true,
      starred: true,
      attachments: [{ name: 'arquitetura-imap-sqlite.txt', size: '4 KB' }],
      body: 'Olá!\n\nEsta é a nova interface nativa do Tribo Mail, construída com os tokens visuais do Tribo OS.\n\n• Sem PHP e sem painel administrativo externo.\n• Suporte a múltiplas contas (Gmail, Hotmail/Outlook, iCloud, Yahoo e IMAP/SMTP personalizado).\n• Espelhamento IMAP seguro em SQLite local.\n\nClique em "Adicionar conta" ou no ícone de engrenagem no canto superior esquerdo para testar a configuração de contas.',
    },
    {
      id: 'm2',
      accountId: 'acc-demo',
      folder: 'inbox',
      fromName: 'Sincronização IMAP',
      fromEmail: 'imap@tribo-os.local',
      to: 'gleison@tribo.local',
      subject: 'Próxima etapa: conectar API FastAPI + SQLite',
      date: 'Hoje',
      unread: false,
      starred: false,
      attachments: [],
      body: 'Assim que esta interface estiver aprovada, conectaremos o backend FastAPI isolado em backend/router.py usando imaplib, smtplib e sqlite3 nativos do Python 3.12.',
    },
  ],
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return structuredClone(DEFAULT_STATE);
}

let state = loadState();
let currentFolder = 'inbox';
let currentFilter = 'all';
let searchQuery = '';
let selectedMsgId = state.messages[0]?.id || null;

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

const $ = id => document.getElementById(id);
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg) {
  const el = $('mailToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 3000);
}

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || '?';
}

function renderAccountsSelect() {
  const sel = $('accountSelect');
  const fromSel = $('composeFrom');
  sel.replaceChildren();
  fromSel.replaceChildren();
  for (const acc of state.accounts) {
    sel.add(new Option(`${acc.name} (${acc.email})`, acc.id));
    fromSel.add(new Option(`${acc.name} <${acc.email}>`, acc.id));
  }
  if (!state.accounts.some(a => a.id === state.activeAccountId)) {
    state.activeAccountId = state.accounts[0]?.id || '';
  }
  sel.value = state.activeAccountId;
  fromSel.value = state.activeAccountId;
}

function renderFolders() {
  const host = $('folderList');
  const accMsgs = state.messages.filter(m => m.accountId === state.activeAccountId);
  host.innerHTML = FOLDERS.map(f => {
    const unreadCount = f.id === 'starred'
      ? accMsgs.filter(m => m.starred && m.folder !== 'trash').length
      : accMsgs.filter(m => m.folder === f.id && m.unread).length;
    return `
      <button type="button" class="folder-btn ${currentFolder === f.id ? 'active' : ''}" data-folder="${f.id}">
        ${f.icon}
        <span>${f.label}</span>
        ${unreadCount > 0 ? `<span class="folder-badge">${unreadCount}</span>` : ''}
      </button>`;
  }).join('');

  host.querySelectorAll('[data-folder]').forEach(btn => {
    btn.onclick = () => {
      currentFolder = btn.dataset.folder;
      selectedMsgId = null;
      renderAll();
    };
  });
}

function filteredMessages() {
  return state.messages.filter(m => {
    if (m.accountId !== state.activeAccountId) return false;
    if (currentFolder === 'starred') {
      if (!m.starred || m.folder === 'trash') return false;
    } else if (m.folder !== currentFolder) {
      return false;
    }
    if (currentFilter === 'unread' && !m.unread) return false;
    if (currentFilter === 'starred' && !m.starred) return false;
    if (currentFilter === 'attachments' && (!m.attachments || !m.attachments.length)) return false;
    if (searchQuery) {
      const hay = `${m.fromName} ${m.fromEmail} ${m.subject} ${m.body}`.toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });
}

function renderList() {
  const host = $('messageList');
  const rows = filteredMessages();
  if (!rows.length) {
    host.innerHTML = '<div class="mail-empty-state"><p>Nenhuma mensagem nesta pasta.</p></div>';
    return;
  }
  host.innerHTML = rows.map(m => `
    <button type="button" class="mail-item ${m.unread ? 'unread' : ''} ${m.id === selectedMsgId ? 'selected' : ''}" data-msg="${esc(m.id)}">
      <span class="mail-avatar">${esc(initials(m.fromName))}</span>
      <span class="mail-item-body">
        <span class="mail-item-top">
          <span class="mail-item-sender">${esc(m.fromName)}</span>
          <span class="mail-item-date">${esc(m.date)}</span>
        </span>
        <span class="mail-item-subject">${esc(m.subject)}</span>
        <span class="mail-item-snippet">${esc((m.body || '').replace(/\s+/g, ' ').slice(0, 90))}</span>
      </span>
    </button>
  `).join('');

  host.querySelectorAll('[data-msg]').forEach(btn => {
    btn.onclick = () => {
      selectedMsgId = btn.dataset.msg;
      const msg = state.messages.find(x => x.id === selectedMsgId);
      if (msg && msg.unread) {
        msg.unread = false;
        saveState();
      }
      renderAll();
    };
  });
}

function renderReader() {
  const empty = $('emptyState');
  const view = $('messageView');
  const msg = state.messages.find(m => m.id === selectedMsgId);
  if (!msg) {
    empty.hidden = false;
    view.hidden = true;
    return;
  }
  empty.hidden = true;
  view.hidden = false;
  view.innerHTML = `
    <div class="msg-toolbar">
      <button type="button" class="btn-secondary" data-act="reply">Responder</button>
      <button type="button" class="btn-secondary" data-act="forward">Encaminhar</button>
      <button type="button" class="btn-secondary" data-act="star">${msg.starred ? 'Remover favorito' : 'Favoritar'}</button>
      <button type="button" class="btn-secondary" data-act="unread">Marcar não lido</button>
      <div class="spacer"></div>
      <button type="button" class="btn-secondary" data-act="delete">${msg.folder === 'trash' ? 'Apagar definitivamente' : 'Mover para Lixeira'}</button>
    </div>
    <header class="msg-header">
      <h1>${esc(msg.subject)}</h1>
      <div class="msg-meta">
        <span><strong>${esc(msg.fromName)}</strong> &lt;${esc(msg.fromEmail)}&gt; → ${esc(msg.to)}</span>
        <span>${esc(msg.date)}</span>
      </div>
    </header>
    <div class="msg-content">${esc(msg.body)}</div>
    ${msg.attachments?.length ? `
      <div class="msg-attachments">
        ${msg.attachments.map(a => `<span class="att-chip">${esc(a.name)} <small>(${esc(a.size)})</small></span>`).join('')}
      </div>` : ''}
  `;

  view.querySelector('[data-act="reply"]').onclick = () => openCompose({ to: msg.fromEmail, subject: msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}` });
  view.querySelector('[data-act="forward"]').onclick = () => openCompose({ subject: `Fwd: ${msg.subject}`, body: `\n\n--- Mensagem encaminhada ---\n${msg.body}` });
  view.querySelector('[data-act="star"]').onclick = () => { msg.starred = !msg.starred; saveState(); renderAll(); };
  view.querySelector('[data-act="unread"]').onclick = () => { msg.unread = true; saveState(); renderAll(); };
  view.querySelector('[data-act="delete"]').onclick = () => {
    if (msg.folder === 'trash') {
      state.messages = state.messages.filter(x => x.id !== msg.id);
      selectedMsgId = null;
      toast('Mensagem removida localmente.');
    } else {
      msg.folder = 'trash';
      selectedMsgId = null;
      toast('Movida para a Lixeira.');
    }
    saveState();
    renderAll();
  };
}

function renderAll() {
  renderAccountsSelect();
  renderFolders();
  renderList();
  renderReader();
}

// Compose
function openCompose(prefill = {}) {
  $('composeTo').value = prefill.to || '';
  $('composeCc').value = prefill.cc || '';
  $('composeSubject').value = prefill.subject || '';
  $('composeBody').value = prefill.body || '';
  $('composeDialog').showModal();
}

$('btnCompose').onclick = () => openCompose();
$('btnSaveDraft').onclick = () => {
  const acc = state.accounts.find(a => a.id === $('composeFrom').value) || state.accounts[0];
  state.messages.unshift({
    id: 'm-' + Date.now(),
    accountId: acc.id,
    folder: 'drafts',
    fromName: acc.name,
    fromEmail: acc.email,
    to: $('composeTo').value || '(sem destinatário)',
    subject: $('composeSubject').value || '(sem assunto)',
    date: 'Rascunho',
    unread: false,
    starred: false,
    attachments: [],
    body: $('composeBody').value,
  });
  saveState();
  $('composeDialog').close();
  toast('Rascunho salvo localmente.');
  renderAll();
};

$('composeForm').onsubmit = ev => {
  ev.preventDefault();
  const acc = state.accounts.find(a => a.id === $('composeFrom').value) || state.accounts[0];
  state.messages.unshift({
    id: 'm-' + Date.now(),
    accountId: acc.id,
    folder: 'sent',
    fromName: acc.name,
    fromEmail: acc.email,
    to: $('composeTo').value,
    subject: $('composeSubject').value,
    date: 'Agora',
    unread: false,
    starred: false,
    attachments: [],
    body: $('composeBody').value,
  });
  saveState();
  $('composeDialog').close();
  toast('Mensagem registrada em Enviados (envio SMTP será conectado na etapa FastAPI).');
  renderAll();
};

// Accounts Config Modal
function applyPreset(key) {
  const p = PRESETS[key] || PRESETS.custom;
  document.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === key));
  if (p.imapHost) $('accImapHost').value = p.imapHost;
  $('accImapPort').value = p.imapPort;
  $('accImapTls').value = p.imapTls;
  if (p.smtpHost) $('accSmtpHost').value = p.smtpHost;
  $('accSmtpPort').value = p.smtpPort;
  $('accSmtpTls').value = p.smtpTls;
}

function loadAccountIntoForm(acc) {
  $('accId').value = acc?.id || '';
  $('accName').value = acc?.name || '';
  $('accEmail').value = acc?.email || '';
  $('accPassword').value = '';
  applyPreset(acc?.provider || 'gmail');
  if (acc?.imapHost) $('accImapHost').value = acc.imapHost;
  if (acc?.imapPort) $('accImapPort').value = acc.imapPort;
  if (acc?.imapTls) $('accImapTls').value = acc.imapTls;
  if (acc?.smtpHost) $('accSmtpHost').value = acc.smtpHost;
  if (acc?.smtpPort) $('accSmtpPort').value = acc.smtpPort;
  if (acc?.smtpTls) $('accSmtpTls').value = acc.smtpTls;
  $('accMirrorOnly').checked = acc ? acc.mirrorOnly !== false : true;
  $('accountFormStatus').textContent = '';
}

function renderSavedAccounts() {
  const host = $('savedAccountsList');
  host.innerHTML = state.accounts.map(acc => `
    <div class="saved-acc-card ${acc.id === $('accId').value ? 'active' : ''}" data-edit-acc="${esc(acc.id)}">
      <strong>${esc(acc.name)}</strong>
      <small>${esc(acc.email)}</small>
      <small>${esc(acc.imapHost)}:${esc(acc.imapPort)}</small>
    </div>
  `).join('');
  host.querySelectorAll('[data-edit-acc]').forEach(card => {
    card.onclick = () => {
      const acc = state.accounts.find(a => a.id === card.dataset.editAcc);
      loadAccountIntoForm(acc);
      renderSavedAccounts();
    };
  });
}

function openAccountsModal(createNew = false) {
  const active = createNew ? null : state.accounts.find(a => a.id === state.activeAccountId);
  loadAccountIntoForm(active);
  renderSavedAccounts();
  $('accountsDialog').showModal();
}

$('btnAccounts').onclick = () => openAccountsModal(false);
$('btnAddAccount').onclick = () => openAccountsModal(true);
$('btnNewAccountForm').onclick = () => { loadAccountIntoForm(null); renderSavedAccounts(); };

document.querySelectorAll('.preset-btn').forEach(btn => {
  btn.onclick = () => applyPreset(btn.dataset.preset);
});

$('btnTestConn').onclick = () => {
  const host = $('accImapHost').value.trim();
  const port = $('accImapPort').value;
  $('accountFormStatus').textContent = host
    ? `Configuração válida (${host}:${port}). Teste IMAP real será conectado na etapa FastAPI.`
    : 'Informe o host IMAP antes de testar.';
};

$('accountForm').onsubmit = ev => {
  ev.preventDefault();
  const existingId = $('accId').value;
  const activePreset = document.querySelector('.preset-btn.active')?.dataset.preset || 'custom';
  const entry = {
    id: existingId || ('acc-' + Date.now()),
    name: $('accName').value.trim(),
    email: $('accEmail').value.trim(),
    provider: activePreset,
    imapHost: $('accImapHost').value.trim(),
    imapPort: Number($('accImapPort').value) || 993,
    imapTls: $('accImapTls').value,
    smtpHost: $('accSmtpHost').value.trim(),
    smtpPort: Number($('accSmtpPort').value) || 587,
    smtpTls: $('accSmtpTls').value,
    mirrorOnly: $('accMirrorOnly').checked,
  };
  const idx = state.accounts.findIndex(a => a.id === entry.id);
  if (idx >= 0) state.accounts[idx] = entry;
  else state.accounts.push(entry);
  state.activeAccountId = entry.id;
  saveState();
  renderAll();
  renderSavedAccounts();
  $('accountFormStatus').textContent = 'Conta salva localmente.';
  toast(`Conta ${entry.email} salva!`);
};

// Misc UI bindings
$('accountSelect').onchange = e => { state.activeAccountId = e.target.value; selectedMsgId = null; saveState(); renderAll(); };
$('searchInput').oninput = e => { searchQuery = e.target.value.trim().toLowerCase(); renderList(); };
document.querySelectorAll('.filter-chip').forEach(btn => {
  btn.onclick = () => {
    currentFilter = btn.dataset.filter;
    document.querySelectorAll('.filter-chip').forEach(b => b.classList.toggle('active', b === btn));
    renderList();
  };
});
$('btnSync').onclick = () => toast('Interface pronta — sincronização IMAP real entra na próxima etapa (FastAPI + SQLite).');
document.querySelectorAll('[data-close-dialog]').forEach(btn => {
  btn.onclick = () => $(btn.dataset.closeDialog)?.close();
});

renderAll();

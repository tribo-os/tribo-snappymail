/**
 * Tupã — MailStore
 *
 * Contas, pastas, conversas e mensagens.
 *
 * Mesma estratégia dos demais apps do Pajé OS: API assíncrona sobre um driver
 * trocável. Hoje tudo vive no localStorage; com o backend, o driver passa a
 * falar IMAP/SMTP através do FastAPI sem que a interface mude.
 */

import { apiUrl } from '/paje-ui/js/core/TriboOrigin.js';

const APP_API = () => apiUrl('/api/apps/tribo-os--2b1492c4ae9f5710b28a4ad83d871045');
const MAIL_KEY = 'tupa_mail';
const MAIL_VERSION_KEY = 'tupa_mail_version';
const MAIL_VERSION = '1';

/** Pastas padrão de toda conta, na ordem em que aparecem. */
export const SYSTEM_FOLDERS = [
  { kind: 'inbox', name: 'Caixa de entrada', icon: 'download' },
  { kind: 'drafts', name: 'Rascunhos', icon: 'edit' },
  { kind: 'sent', name: 'Enviados', icon: 'share' },
  { kind: 'archive', name: 'Arquivo', icon: 'archive' },
  { kind: 'spam', name: 'Spam', icon: 'eye-off' },
  { kind: 'trash', name: 'Lixeira', icon: 'trash' }
];

export const LABELS = [
  { id: 'lb-projeto', name: 'Projeto', color: '#E67E22' },
  { id: 'lb-infra', name: 'Infra', color: '#3498DB' },
  { id: 'lb-design', name: 'Design', color: '#9B59B6' },
  { id: 'lb-financeiro', name: 'Financeiro', color: '#2ECC71' },
  { id: 'lb-urgente', name: 'Urgente', color: '#E74C3C' }
];

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60000).toISOString();
}

function hoursAgo(hours) {
  return minutesAgo(hours * 60);
}

function daysAgo(days) {
  return minutesAgo(days * 1440);
}

function buildSeed() {
  const accounts = [
    { id: 'ac-paje', name: 'Pajé OS', email: 'gleison@pajeos.dev', color: '#E67E22', signature: '—\nGleison · Pajé OS' },
    { id: 'ac-pessoal', name: 'Pessoal', email: 'gleisonnanet@gmail.com', color: '#3498DB', signature: '—\nGleison' }
  ];

  const person = (name, email) => ({ name, email });

  const msg = (id, extra) => ({
    id,
    accountId: 'ac-paje',
    folder: 'inbox',
    threadId: id,
    to: [person('Gleison', 'gleison@pajeos.dev')],
    cc: [],
    read: false,
    starred: false,
    important: false,
    labels: [],
    attachments: [],
    ...extra
  });

  const messages = [
    msg('m-ci-01', {
      from: person('Pajé CI', 'ci@pajeos.dev'),
      subject: 'Build do Pajé OS alpha concluído — 2.1 GB',
      date: minutesAgo(12),
      labels: ['lb-infra'],
      preview: 'A imagem pajeos-alpha.iso foi gerada com sucesso em 8 min 42 s.',
      body: `A imagem <b>pajeos-alpha.iso</b> foi gerada com sucesso.

Duração: 8 min 42 s
Tamanho: 2,1 GB
Pacotes: 1.284
Falhas: nenhuma

Artefatos disponíveis em ~/Downloads.`
    }),
    msg('m-icones-01', {
      from: person('Marina Tavares', 'marina@pajeos.dev'),
      subject: 'Ícones: faltam 12 no manifesto',
      date: minutesAgo(48),
      labels: ['lb-design'],
      starred: true,
      preview: 'Revisei o output/icons e comparei com o required_icones.md. Faltam doze.',
      attachments: [{ name: 'faltantes.csv', size: 2140, type: 'sheet' }],
      body: `Revisei o <code>output/icons</code> e comparei com o <code>required_icones.md</code>.

Faltam doze ícones — a lista completa vai no anexo. Os mais urgentes:

• scanner-3d
• vpn-split-tunnel
• backup-incremental

Consigo gerar hoje à tarde se você liberar a GPU depois das 15h.`
    }),
    msg('m-saci-01', {
      from: person('Rafael Nunes', 'rafael@pajeos.dev'),
      subject: 'Saci — visão em colunas ficou muito boa',
      date: hoursAgo(3),
      threadId: 'th-saci',
      read: true,
      labels: ['lb-projeto'],
      preview: 'Testei aqui e a navegação por colunas resolve o problema que eu tinha com projetos aninhados.',
      body: `Testei aqui e a navegação por colunas resolve o problema que eu tinha com projetos aninhados.

Uma coisa: seria possível lembrar a largura de cada coluna por pasta? No Finder isso ajuda bastante quando você volta a um projeto conhecido.`
    }),
    msg('m-saci-02', {
      from: person('Gleison', 'gleison@pajeos.dev'),
      to: [person('Rafael Nunes', 'rafael@pajeos.dev')],
      folder: 'sent',
      subject: 'Re: Saci — visão em colunas ficou muito boa',
      date: hoursAgo(2),
      threadId: 'th-saci',
      read: true,
      labels: ['lb-projeto'],
      preview: 'Boa ideia. Dá para guardar no mesmo lugar das preferências de exibição.',
      body: `Boa ideia. Dá para guardar no mesmo lugar das preferências de exibição, junto do modo e da ordenação.

Anotei para a próxima leva.`
    }),
    msg('m-comfy-01', {
      from: person('Infra Pajé', 'infra@pajeos.dev'),
      subject: 'ComfyUI: GPU em 94% há 40 minutos',
      date: hoursAgo(5),
      labels: ['lb-infra', 'lb-urgente'],
      important: true,
      preview: 'O servidor 192.168.15.6 está com a GPU saturada. Fila com 38 jobs.',
      body: `O servidor <code>192.168.15.6</code> está com a GPU saturada.

Fila: 38 jobs
VRAM: 23,1 GB / 24 GB
Temperatura: 78 °C

Se for geração em lote de ícones, vale espaçar os envios.`
    }),
    msg('m-fatura-01', {
      from: person('Cloud Norte', 'faturas@cloudnorte.com.br'),
      subject: 'Sua fatura de setembro está disponível',
      date: hoursAgo(9),
      read: true,
      labels: ['lb-financeiro'],
      attachments: [{ name: 'fatura-setembro.pdf', size: 184320, type: 'document' }],
      preview: 'Vencimento em 20/09. Valor: R$ 412,90.',
      body: `Olá, Gleison.

A fatura de setembro já está disponível.

Vencimento: 20/09
Valor: R$ 412,90

O detalhamento vai no anexo.`
    }),
    msg('m-uirapuru-01', {
      from: person('Marina Tavares', 'marina@pajeos.dev'),
      subject: 'Uirapuru: as capas geradas ficaram ótimas',
      date: hoursAgo(14),
      labels: ['lb-design'],
      preview: 'Aquela ideia de desenhar a capa a partir da semente resolveu os álbuns sem arte.',
      body: `Aquela ideia de desenhar a capa a partir da semente resolveu os álbuns sem arte — não fica mais nenhum quadrado cinza na grade.

Só acho que o matiz podia variar um pouco mais. Hoje quase tudo cai no laranja.`
    }),
    msg('m-reuniao-01', {
      from: person('Rafael Nunes', 'rafael@pajeos.dev'),
      subject: 'Convite: arquitetura do backend — quinta, 14h',
      date: daysAgo(1),
      labels: ['lb-projeto'],
      preview: 'Pauta: contratos do WorkspaceFS, MusicLibrary e MediaLibrary sobre FastAPI.',
      body: `Pauta:

1. Contratos do WorkspaceFS, MusicLibrary e MediaLibrary sobre FastAPI
2. Monitoramento de processos (cópia de arquivos, ffmpeg)
3. Autenticação entre apps do Pajé OS

Uma hora deve bastar.`
    }),
    msg('m-newsletter-01', {
      from: person('Linux Semanal', 'boletim@linuxsemanal.com.br'),
      subject: 'Edição 412: o que mudou no Wayland neste mês',
      date: daysAgo(1),
      read: true,
      preview: 'Fracionamento de escala, novo protocolo de captura e o estado do HDR.',
      body: `Nesta edição:

• Fracionamento de escala finalmente estável
• Novo protocolo de captura de tela
• O estado do HDR no Linux

Para cancelar a inscrição, responda com "sair".`
    }),
    msg('m-boitata-01', {
      from: person('Camila Duarte', 'camila@pajeos.dev'),
      subject: 'Boitatá: sugestão para o painel de estatísticas',
      date: daysAgo(2),
      read: true,
      labels: ['lb-projeto'],
      preview: 'Seria útil ver um gráfico da taxa de bits ao longo do tempo, não só o número atual.',
      body: `Seria útil ver um gráfico da taxa de bits ao longo do tempo, não só o número atual.

No VLC eu sempre sinto falta disso quando estou diagnosticando travamento de reprodução.`
    }),
    msg('m-dominio-01', {
      from: person('Registro BR', 'noreply@registro.br'),
      subject: 'pajeos.dev renova em 14 dias',
      date: daysAgo(3),
      labels: ['lb-financeiro'],
      preview: 'A renovação automática está ativa. Nenhuma ação necessária.',
      body: `O domínio <b>pajeos.dev</b> renova em 14 dias.

A renovação automática está ativa. Nenhuma ação necessária.`
    }),
    msg('m-spam-01', {
      from: person('Ofertas Imperdíveis', 'promo@ofertas-incriveis.biz'),
      folder: 'spam',
      subject: 'VOCÊ FOI SELECIONADO!!! clique agora',
      date: daysAgo(1),
      preview: 'Parabéns! Você ganhou um prêmio exclusivo. Clique para resgatar.',
      body: 'Parabéns! Você ganhou um prêmio exclusivo. Clique para resgatar.'
    }),
    msg('m-draft-01', {
      from: person('Gleison', 'gleison@pajeos.dev'),
      to: [person('Marina Tavares', 'marina@pajeos.dev')],
      folder: 'drafts',
      subject: 'Paleta dos ícones de mídia',
      date: hoursAgo(6),
      read: true,
      preview: 'Marina, sobre a família de ícones de mídia — acho que podíamos',
      body: 'Marina, sobre a família de ícones de mídia — acho que podíamos'
    }),
    msg('m-arquivo-01', {
      from: person('Rafael Nunes', 'rafael@pajeos.dev'),
      folder: 'archive',
      subject: 'Decisão: Web Components em vez de framework',
      date: daysAgo(9),
      read: true,
      labels: ['lb-projeto'],
      preview: 'Fechamos por Web Components nativos. Registrando aqui o porquê.',
      body: `Fechamos por Web Components nativos. Registrando aqui o porquê:

• Sem etapa de build para as aplicações do sistema
• Um só design system (Pajé UI) compartilhado
• Ciclo de vida previsível para janelas e painéis`
    }),

    // Conta pessoal
    msg('m-pessoal-01', {
      accountId: 'ac-pessoal',
      from: person('Banco Oriente', 'avisos@bancooriente.com.br'),
      to: [person('Gleison', 'gleisonnanet@gmail.com')],
      subject: 'Comprovante de pagamento — R$ 412,90',
      date: hoursAgo(7),
      labels: ['lb-financeiro'],
      preview: 'Pagamento realizado com sucesso para Cloud Norte.',
      body: 'Pagamento realizado com sucesso para Cloud Norte.\n\nValor: R$ 412,90\nData: hoje'
    }),
    msg('m-pessoal-02', {
      accountId: 'ac-pessoal',
      from: person('Helena', 'helena@exemplo.com'),
      to: [person('Gleison', 'gleisonnanet@gmail.com')],
      subject: 'Fotos da trilha no fim de semana',
      date: daysAgo(2),
      read: true,
      starred: true,
      attachments: [
        { name: 'trilha-01.jpg', size: 2411520, type: 'image' },
        { name: 'trilha-02.jpg', size: 1987654, type: 'image' }
      ],
      preview: 'Ficaram melhores do que eu esperava! Mandei as duas que mais gostei.',
      body: 'Ficaram melhores do que eu esperava! Mandei as duas que mais gostei.\n\nQuando quiser voltar lá, é só avisar.'
    }),
    msg('m-pessoal-03', {
      accountId: 'ac-pessoal',
      from: person('Livraria da Mata', 'pedidos@livrariadamata.com.br'),
      to: [person('Gleison', 'gleisonnanet@gmail.com')],
      subject: 'Seu pedido foi enviado',
      date: daysAgo(4),
      read: true,
      preview: 'O pedido #88213 saiu para entrega e chega até sexta.',
      body: 'O pedido #88213 saiu para entrega e chega até sexta.'
    })
  ];

  return { accounts, messages };
}

/* ------------------------------------------------------------------ *
 * Drivers
 * ------------------------------------------------------------------ */

export class LocalMailDriver {
  constructor() {
    this.ensureSeed();
  }

  ensureSeed() {
    if (localStorage.getItem(MAIL_VERSION_KEY) !== MAIL_VERSION || !localStorage.getItem(MAIL_KEY)) {
      localStorage.setItem(MAIL_KEY, JSON.stringify(buildSeed()));
      localStorage.setItem(MAIL_VERSION_KEY, MAIL_VERSION);
    }
  }

  read() {
    try {
      return JSON.parse(localStorage.getItem(MAIL_KEY)) || buildSeed();
    } catch {
      return buildSeed();
    }
  }

  write(data) {
    localStorage.setItem(MAIL_KEY, JSON.stringify(data));
  }

  reset() {
    localStorage.removeItem(MAIL_KEY);
    localStorage.removeItem(MAIL_VERSION_KEY);
    this.ensureSeed();
  }
}

/** Contrato para quando as mensagens vierem de IMAP pelo backend. */
export class HttpMailDriver {
  constructor(baseUrl = '/api/mail') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async request(endpoint, options = {}) {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    if (!response.ok) throw new Error(`MailStore: ${response.status} em ${endpoint}`);
    return response.json();
  }
}

/* ------------------------------------------------------------------ *
 * Fachada
 * ------------------------------------------------------------------ */

export class MailStore {
  constructor(driver = new LocalMailDriver()) {
    this.driver = driver;
  }

  async accounts() {
    return this.driver.read().accounts;
  }

  /** Pastas de uma conta, com a contagem de não lidas. */
  async folders(accountId = null) {
    const data = this.driver.read();

    return SYSTEM_FOLDERS.map(folder => {
      const scope = data.messages.filter(message =>
        message.folder === folder.kind && (!accountId || message.accountId === accountId));

      return {
        ...folder,
        total: scope.length,
        // Rascunhos contam o total; o resto conta o que ainda não foi lido.
        unread: folder.kind === 'drafts' ? scope.length : scope.filter(message => !message.read).length
      };
    });
  }

  getLabelsSync(accountId = null) {
    const data = this.driver.read();
    const isReal = Array.isArray(data.accounts) && data.accounts.some(a => String(a.id).startsWith('acc-'));
    const source = isReal ? (Array.isArray(data.labels) ? data.labels : []) : LABELS;
    if (!accountId) return source;
    return source.filter(l => !l.accountId || l.accountId === accountId);
  }

  async labels(accountId = null) {
    const data = this.driver.read();
    const list = this.getLabelsSync(accountId);
    return list.map(label => ({
      ...label,
      count: data.messages.filter(message =>
        (!accountId || message.accountId === accountId)
        && (!label.accountId || message.accountId === label.accountId)
        && Array.isArray(message.labels)
        && message.labels.includes(label.id)
      ).length
    }));
  }

  /**
   * Conversas de uma pasta, agrupadas por thread e já ordenadas.
   * @param {{accountId?: string|null, folder?: string, label?: string|null,
   *          query?: string, filter?: 'all'|'unread'|'starred'|'attachments'|'important'}} options
   */
  async conversations(options = {}) {
    const { accountId = null, folder = 'inbox', label = null, query = '', filter = 'all' } = options;
    const data = this.driver.read();
    const needle = query.trim().toLowerCase();

    let scope = data.messages.filter(message => {
      if (accountId && message.accountId !== accountId) return false;
      if (label) return message.labels.includes(label);
      // A busca atravessa as pastas, menos lixeira e spam.
      if (needle) return !['trash', 'spam'].includes(message.folder);
      return message.folder === folder;
    });

    if (needle) {
      scope = scope.filter(message =>
        message.subject.toLowerCase().includes(needle)
        || message.from.name.toLowerCase().includes(needle)
        || message.from.email.toLowerCase().includes(needle)
        || message.preview.toLowerCase().includes(needle)
        || message.body.toLowerCase().includes(needle));
    }

    scope = this.applyFilter(scope, filter);

    // Agrupa por conversa: a lista mostra a mensagem mais recente de cada uma.
    const threads = new Map();
    scope.forEach(message => {
      const key = message.threadId || message.id;
      if (!threads.has(key)) threads.set(key, []);
      threads.get(key).push(message);
    });

    return [...threads.entries()]
      .map(([threadId, items]) => {
        const sorted = [...items].sort((a, b) => new Date(b.date) - new Date(a.date));
        const latest = sorted[0];

        return {
          threadId,
          latest,
          count: sorted.length,
          unread: sorted.some(message => !message.read),
          starred: sorted.some(message => message.starred),
          important: sorted.some(message => message.important),
          hasAttachments: sorted.some(message => message.attachments.length > 0),
          labels: [...new Set(sorted.flatMap(message => message.labels))],
          participants: [...new Set(sorted.map(message => message.from.name))]
        };
      })
      .sort((a, b) => new Date(b.latest.date) - new Date(a.latest.date));
  }

  applyFilter(messages, filter) {
    switch (filter) {
      case 'unread': return messages.filter(message => !message.read);
      case 'starred': return messages.filter(message => message.starred);
      case 'attachments': return messages.filter(message => message.attachments.length > 0);
      case 'important': return messages.filter(message => message.important);
      default: return messages;
    }
  }

  /** Todas as mensagens de uma conversa, da mais antiga para a mais recente. */
  async thread(threadId) {
    const data = this.driver.read();
    return data.messages
      .filter(message => (message.threadId || message.id) === threadId)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  async message(id) {
    return this.driver.read().messages.find(message => message.id === id) || null;
  }

  /* ------------------------------- ações ------------------------------- */

  update(ids, patch) {
    const data = this.driver.read();
    const list = Array.isArray(ids) ? ids : [ids];

    data.messages.forEach(message => {
      if (list.includes(message.id)) Object.assign(message, patch);
    });

    this.driver.write(data);

    // Persiste no backend SQLite + espelha flags/pasta no IMAP (apenas mensagens reais)
    const realIds = list.filter(id => /^(imap-|sent-|draft-)/.test(String(id)));
    if (realIds.length) {
      const payload = { ids: realIds };
      if (typeof patch.read === 'boolean') payload.read = patch.read;
      if (typeof patch.starred === 'boolean') payload.starred = patch.starred;
      if (typeof patch.folder === 'string') payload.folder = patch.folder;
      if (Array.isArray(patch.labels)) payload.labels = patch.labels;
      if (Object.keys(payload).length > 1) {
        fetch(`${APP_API()}/messages/update`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }
    }
  }

  async markRead(ids, read = true) {
    this.update(ids, { read });
  }

  async toggleStar(id) {
    const message = await this.message(id);
    if (!message) return false;
    this.update(id, { starred: !message.starred });
    return !message.starred;
  }

  async toggleImportant(id) {
    const message = await this.message(id);
    if (!message) return false;
    this.update(id, { important: !message.important });
    return !message.important;
  }

  async move(ids, folder) {
    this.update(ids, { folder });
  }

  /** Marca a conversa inteira, não só a mensagem visível. */
  async markThread(threadId, patch) {
    const messages = await this.thread(threadId);
    this.update(messages.map(message => message.id), patch);
  }

  async moveThread(threadId, folder) {
    const messages = await this.thread(threadId);
    this.update(messages.map(message => message.id), { folder });
  }

  async setLabel(id, labelId) {
    const message = await this.message(id);
    if (!message) return;

    const labels = message.labels.includes(labelId)
      ? message.labels.filter(item => item !== labelId)
      : [...message.labels, labelId];

    this.update(id, { labels });
  }

  /** Grava um rascunho novo ou atualiza o existente. */
  async saveDraft(draft) {
    const data = this.driver.read();
    const account = data.accounts.find(item => item.id === draft.accountId) || data.accounts[0];
    let savedId = draft.id || `draft-${Date.now()}`;

    if (account && String(account.id).startsWith('acc-')) {
      try {
        const res = await fetch(`${APP_API()}/drafts`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: draft.id || '',
            accountId: account.id,
            threadId: draft.threadId || '',
            to: (draft.to || []).map(p => p.email || p),
            cc: (draft.cc || []).map(p => p.email || p),
            subject: draft.subject || '(sem assunto)',
            body: draft.body || '',
          }),
        });
        if (res.ok) {
          const out = await res.json();
          if (out.id) savedId = out.id;
        }
      } catch {}
    }

    const existing = data.messages.find(message => message.id === savedId);
    if (existing) {
      Object.assign(existing, draft, { id: savedId });
    } else {
      data.messages.push({
        id: savedId,
        accountId: account?.id || draft.accountId,
        threadId: draft.threadId || savedId,
        folder: 'drafts',
        read: true,
        starred: false,
        important: false,
        labels: [],
        attachments: [],
        ...draft,
        id: savedId,
      });
    }

    this.driver.write(data);
  }

  /** Envia: a mensagem passa para Enviados com a data do envio. */
  async send(draft) {
    const data = this.driver.read();
    const account = data.accounts.find(item => item.id === draft.accountId) || data.accounts[0];
    let id = draft.id || `m-sent-${Date.now()}`;

    const rawAttachments = Array.isArray(draft.attachments) ? draft.attachments : [];
    const metaAttachments = rawAttachments.map(a => ({
      name: a.name,
      size: a.size || 0,
      mime: a.mime || 'application/octet-stream',
    }));

    if (account.id.startsWith('acc-')) {
      const res = await fetch(`${APP_API()}/send`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: account.id,
          to: (draft.to || []).map(p => p.email || p),
          cc: (draft.cc || []).map(p => p.email || p),
          subject: draft.subject,
          body: draft.body,
          attachments: rawAttachments.map(a => ({
            name: a.name,
            mime: a.mime || 'application/octet-stream',
            contentBase64: a.contentBase64 || '',
          })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `SMTP HTTP ${res.status}`);
      }
      const out = await res.json().catch(() => ({}));
      if (out.id) id = out.id;
    }

    const message = {
      id,
      accountId: account.id,
      threadId: draft.threadId || id,
      folder: 'sent',
      from: { name: account.name, email: account.email },
      to: draft.to,
      cc: draft.cc || [],
      subject: draft.subject,
      preview: draft.body.slice(0, 140),
      body: draft.body,
      date: new Date().toISOString(),
      read: true,
      starred: false,
      important: false,
      labels: [],
      attachments: metaAttachments
    };

    const index = data.messages.findIndex(item => item.id === id);
    if (index === -1) data.messages.push(message);
    else data.messages[index] = message;

    this.driver.write(data);
    return message;
  }

  async emptyFolder(folder, accountId = null) {
    const data = this.driver.read();
    const before = data.messages.length;

    data.messages = data.messages.filter(message =>
      !(message.folder === folder && (!accountId || message.accountId === accountId)));

    this.driver.write(data);
    return before - data.messages.length;
  }

  async stats() {
    const data = this.driver.read();
    return {
      total: data.messages.length,
      unread: data.messages.filter(message => !message.read && message.folder === 'inbox').length
    };
  }

  async reset() {
    this.driver.reset();
  }

  async refreshFromBackend() {
    try {
      const [accRes, msgRes, lblRes] = await Promise.all([
        fetch(`${APP_API()}/accounts`, { credentials: 'include', cache: 'no-store' }),
        fetch(`${APP_API()}/messages`, { credentials: 'include', cache: 'no-store' }),
        fetch(`${APP_API()}/labels`, { credentials: 'include', cache: 'no-store' }),
      ]);
      if (!accRes.ok) return false;
      const { accounts = [] } = await accRes.json();
      const { messages = [] } = msgRes.ok ? await msgRes.json() : { messages: [] };
      const { labels = [] } = lblRes.ok ? await lblRes.json() : { labels: [] };
      if (!accounts.length) return false;
      const data = this.driver.read();
      data.accounts = accounts.map(a => ({
        id: a.id,
        name: a.name,
        email: a.email,
        color: a.color || '#3b82f6',
        signature: `—\n${a.name}`,
      }));
      data.messages = messages;
      data.labels = labels;
      this.driver.write(data);
      return true;
    } catch {
      return false;
    }
  }

  async syncInboxQuick() {
    if (this._syncInFlight) return { synced: 0, accounts: 0, skipped: true };
    const accounts = await this.accounts();
    const real = accounts.filter(a => String(a.id).startsWith('acc-'));
    if (!real.length) return { synced: 0, accounts: 0 };
    this._syncInFlight = true;
    let total = 0;
    try {
      for (const acc of real) {
        const res = await fetch(`${APP_API()}/accounts/${encodeURIComponent(acc.id)}/sync?folder=inbox&limit=25`, {
          method: 'POST',
          credentials: 'include',
        });
        if (res.ok) {
          const out = await res.json().catch(() => ({}));
          total += Number(out.synced || 0);
        }
      }
      if (total > 0) await this.refreshFromBackend();
      return { synced: total, accounts: real.length };
    } finally {
      this._syncInFlight = false;
    }
  }

  async syncAllAccounts() {
    if (this._syncInFlight) return { synced: 0, accounts: 0, skipped: true };
    const accounts = await this.accounts();
    const real = accounts.filter(a => String(a.id).startsWith('acc-'));
    if (!real.length) return { synced: 0, accounts: 0 };
    this._syncInFlight = true;
    const folders = [
      { key: 'inbox', limit: 25 },
      { key: 'sent', limit: 15 },
      { key: 'drafts', limit: 15 },
      { key: 'spam', limit: 15 },
      { key: 'trash', limit: 15 },
    ];
    let total = 0;
    try {
      for (const acc of real) {
        for (const f of folders) {
          const res = await fetch(`${APP_API()}/accounts/${encodeURIComponent(acc.id)}/sync?folder=${f.key}&limit=${f.limit}`, {
            method: 'POST',
            credentials: 'include',
          });
          if (res.ok) {
            const out = await res.json().catch(() => ({}));
            total += Number(out.synced || 0);
          }
        }
      }
      await this.refreshFromBackend();
      return { synced: total, accounts: real.length };
    } finally {
      this._syncInFlight = false;
    }
  }
}

export const mailStore = new MailStore();

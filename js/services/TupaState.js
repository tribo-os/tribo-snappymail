/**
 * Tupã — TupaState
 * Rota (conta/pasta/marcador), seleção e preferências de interface.
 */

import { Store } from '/paje-ui/js/core/Store.js';

const PREFS_KEY = 'tupa_prefs';

const PERSISTED = ['readingPane', 'density', 'sidebarOpen', 'theme', 'threadView'];

const DEFAULTS = {
  /** null na conta = caixa unificada. */
  route: { accountId: null, folder: 'inbox', label: null },
  query: '',
  /** 'all' | 'unread' | 'starred' | 'attachments' | 'important' */
  filter: 'all',
  /** Conversa aberta no painel de leitura. */
  openThread: null,
  /** Seleção múltipla na lista, por threadId. */
  selection: [],

  /** 'right' | 'bottom' | 'off' */
  readingPane: 'right',
  /** 'comfortable' | 'compact' */
  density: 'comfortable',
  threadView: true,
  sidebarOpen: true,
  theme: 'dark'
};

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    const merged = { ...DEFAULTS };
    PERSISTED.forEach(key => {
      if (saved[key] !== undefined) merged[key] = saved[key];
    });
    return merged;
  } catch {
    return { ...DEFAULTS };
  }
}

class TupaStateStore extends Store {
  constructor() {
    super(loadPrefs());
    this.subscribe(() => this.persist());
  }

  get(key) {
    return this.state[key];
  }

  set(key, value) {
    this.state[key] = value;
    return value;
  }

  toggle(key) {
    return this.set(key, !this.state[key]);
  }

  /** Navega para uma pasta ou marcador; o Proxy exige nova referência. */
  go({ accountId = undefined, folder = undefined, label = undefined }) {
    const current = this.state.route;
    this.set('route', {
      accountId: accountId === undefined ? current.accountId : accountId,
      folder: folder === undefined ? current.folder : folder,
      // Pasta e marcador se excluem.
      label: label === undefined ? (folder !== undefined ? null : current.label) : label
    });
    this.set('openThread', null);
    this.set('selection', []);
  }

  /** Alterna um item da seleção múltipla. */
  toggleSelection(threadId) {
    const selection = this.state.selection;
    this.set('selection', selection.includes(threadId)
      ? selection.filter(id => id !== threadId)
      : [...selection, threadId]);
  }

  clearSelection() {
    if (this.state.selection.length) this.set('selection', []);
  }

  persist() {
    const payload = {};
    PERSISTED.forEach(key => { payload[key] = this.state[key]; });
    localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
  }
}

export const tupaState = new TupaStateStore();

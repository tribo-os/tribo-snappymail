/**
 * Tupã — MailFormat
 * Formatações próprias de um cliente de e-mail.
 */

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function pad(value) {
  return String(value).padStart(2, '0');
}

/**
 * Data curta, como em qualquer cliente: hoje mostra a hora, esta semana o dia
 * da semana, o resto a data.
 */
export function formatMailDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((startOfToday - new Date(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);

  if (days === 0) return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (days === 1) return 'ontem';
  if (days < 7) return WEEKDAYS[date.getDay()];
  if (date.getFullYear() === now.getFullYear()) return `${pad(date.getDate())} ${MONTHS[date.getMonth()]}`;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** Cabeçalho da mensagem aberta: data por extenso. */
export function formatMailDateFull(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad(date.getDate())} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Agrupamento da lista: Hoje, Ontem, Esta semana, Mais antigas. */
export function dateGroupOf(iso) {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((startOfToday - new Date(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);

  if (days <= 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  if (days < 7) return 'Esta semana';
  if (days < 30) return 'Este mês';
  return 'Mais antigas';
}

/** Iniciais para o avatar do remetente. */
export function initialsOf(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Cor estável do avatar, derivada do endereço. */
export function avatarHue(email = '') {
  let hash = 0;
  for (let i = 0; i < email.length; i += 1) {
    hash = (hash * 31 + email.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

/** Tamanho de anexo. */
export function formatSize(bytes) {
  const units = ['B', 'KB', 'MB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1).replace('.', ',')} ${units[unit]}`;
}

/** Corpo sem a marcação mínima — é o que vai para a citação ao responder. */
export function plainBody(body = '') {
  return String(body).replace(/<\/?(b|i|code|em|strong)>/g, '');
}

/**
 * Corpo da mensagem para exibição. O conteúdo do sandbox é texto com marcação
 * mínima; só as etiquetas conhecidas passam, o resto é escapado.
 */
export function renderBody(body = '') {
  const escaped = body
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return escaped
    .replace(/&lt;(\/?)(b|i|code|em|strong)&gt;/g, '<$1$2>')
    .replace(/\n/g, '<br>');
}

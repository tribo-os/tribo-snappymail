/**
 * Tribo Mail — MailSecurity
 * Sanitização de HTML de e-mails e controle de imagens remotas por domínios seguros / regex.
 */

import { apiUrl } from '/paje-ui/js/core/TriboOrigin.js';

const APP_API = () => apiUrl('/api/apps/tribo-os--2b1492c4ae9f5710b28a4ad83d871045');

const BLOCKED_TAGS = new Set([
  'SCRIPT', 'IFRAME', 'FRAME', 'FRAMESET', 'OBJECT', 'EMBED', 'APPLET',
  'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'OPTION',
  'META', 'BASE', 'LINK', 'AUDIO', 'VIDEO', 'SOURCE', 'TRACK', 'NOSCRIPT'
]);

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp);base64,/i;
const DANGEROUS_URL_RE = /^\s*(javascript|vbscript|data\s*:\s*text\/html)/i;
const CSS_URL_RE = /url\(\s*(['"]?)(https?:\/\/[^'")\s]+)\1\s*\)/gi;

export class MailSecurityService {
  constructor() {
    this.rules = [];
    this.loaded = false;
  }

  async loadRules(force = false) {
    if (this.loaded && !force) return this.rules;
    try {
      const res = await fetch(`${APP_API()}/security/image-domains`, {
        credentials: 'include',
        cache: 'no-store'
      });
      if (res.ok) {
        const data = await res.json();
        this.rules = Array.isArray(data.rules) ? data.rules : [];
        this.loaded = true;
      }
    } catch {
      // mantém cache atual
    }
    return this.rules;
  }

  async addRule(pattern, mode = 'domain', label = '') {
    const res = await fetch(`${APP_API()}/security/image-domains`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pattern, mode, label })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
    await this.loadRules(true);
    return data.rule;
  }

  async removeRule(ruleId) {
    const res = await fetch(`${APP_API()}/security/image-domains/${encodeURIComponent(ruleId)}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await this.loadRules(true);
  }

  isDomainAllowed(hostname, rules = this.rules) {
    const host = String(hostname || '').trim().toLowerCase();
    if (!host) return false;
    for (const rule of rules) {
      const pat = String(rule.pattern || '').trim();
      if (!pat) continue;
      if (rule.mode === 'regex') {
        try {
          if (new RegExp(pat, 'i').test(host)) return true;
        } catch {
          // ignora regex inválida
        }
      } else {
        const clean = pat.toLowerCase().replace(/^\*\./, '');
        if (host === clean || host.endsWith(`.${clean}`)) return true;
      }
    }
    return false;
  }

  extractHost(rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.hostname.toLowerCase();
    } catch {
      return '';
    }
  }

  sanitizeEmailHtml(rawHtml, allowAllOnce = false, rules = this.rules) {
    const doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html');
    const blockedDomains = new Set();
    let blockedCount = 0;

    // Remove tags perigosas
    doc.querySelectorAll([...BLOCKED_TAGS].join(',').toLowerCase()).forEach(el => el.remove());

    // Remove <style> com @import externo
    doc.querySelectorAll('style').forEach(styleEl => {
      const css = styleEl.textContent || '';
      styleEl.textContent = css
        .replace(/@import[^;]+;/gi, '')
        .replace(CSS_URL_RE, (match, _q, url) => {
          const host = this.extractHost(url);
          if (!host) return 'none';
          if (allowAllOnce || this.isDomainAllowed(host, rules)) return match;
          blockedDomains.add(host);
          blockedCount += 1;
          return 'none';
        });
    });

    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
    const elements = [];
    while (walker.nextNode()) elements.push(walker.currentNode);

    for (const el of elements) {
      // Remove event handlers inline e URLs perigosas
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        const val = attr.value || '';
        if (name.startsWith('on') || name === 'srcdoc') {
          el.removeAttribute(attr.name);
          continue;
        }
        if ((name === 'href' || name === 'src' || name === 'action' || name === 'xlink:href') && DANGEROUS_URL_RE.test(val)) {
          el.removeAttribute(attr.name);
          continue;
        }
      }

      // Links seguros em nova aba
      if (el.tagName === 'A') {
        const href = el.getAttribute('href') || '';
        if (href && !DANGEROUS_URL_RE.test(href)) {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
      }

      // Atributo background legado em tabelas HTML
      if (el.hasAttribute('background')) {
        const bg = el.getAttribute('background') || '';
        const host = this.extractHost(bg);
        if (host && !(allowAllOnce || this.isDomainAllowed(host, rules))) {
          el.removeAttribute('background');
          blockedDomains.add(host);
          blockedCount += 1;
        }
      }

      // CSS inline com background-image: url(http...)
      if (el.hasAttribute('style')) {
        const styleVal = el.getAttribute('style') || '';
        if (CSS_URL_RE.test(styleVal)) {
          CSS_URL_RE.lastIndex = 0;
          const filtered = styleVal.replace(CSS_URL_RE, (match, _q, url) => {
            const host = this.extractHost(url);
            if (!host) return 'none';
            if (allowAllOnce || this.isDomainAllowed(host, rules)) return match;
            blockedDomains.add(host);
            blockedCount += 1;
            return 'none';
          });
          el.setAttribute('style', filtered);
        }
      }

      // Imagens
      if (el.tagName === 'IMG') {
        el.setAttribute('referrerpolicy', 'no-referrer');
        const src = (el.getAttribute('src') || '').trim();
        const srcset = (el.getAttribute('srcset') || '').trim();

        if (srcset) {
          // Bloqueia srcset de domínios não autorizados
          const allAllowed = srcset.split(',').every(entry => {
            const url = entry.trim().split(/\s+/)[0];
            const host = this.extractHost(url);
            if (!host) return SAFE_DATA_IMAGE_RE.test(url);
            if (allowAllOnce || this.isDomainAllowed(host, rules)) return true;
            blockedDomains.add(host);
            return false;
          });
          if (!allAllowed) {
            el.removeAttribute('srcset');
          }
        }

        if (!src) continue;
        if (SAFE_DATA_IMAGE_RE.test(src)) continue;

        const host = this.extractHost(src);
        if (!host) {
          // cid: não resolvido ou esquema desconhecido
          el.removeAttribute('src');
          el.setAttribute('data-blocked-img', '1');
          continue;
        }
        if (allowAllOnce || this.isDomainAllowed(host, rules)) {
          continue;
        }

        // Bloqueia imagem remota não confiável
        el.removeAttribute('src');
        el.setAttribute('data-blocked-img', host);
        blockedDomains.add(host);
        blockedCount += 1;
      }
    }

    return {
      html: doc.body ? doc.body.innerHTML : '',
      blockedCount,
      blockedDomains: [...blockedDomains]
    };
  }

  buildSandboxedSrcdoc(sanitizedHtml) {
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http:; font-src data:;">
<style>
  :root { color-scheme: light; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #1c2430;
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.55;
    word-break: break-word;
    overflow-x: auto;
  }
  body { padding: 18px 20px; }
  a { color: #1d6fe9; text-decoration: underline; }
  img { max-width: 100%; height: auto; }
  img[data-blocked-img] {
    display: inline-block;
    min-width: 24px;
    min-height: 20px;
    padding: 3px 8px;
    border: 1px dashed #cbd5e1;
    border-radius: 6px;
    background: #f8fafc;
    color: #64748b;
    font-size: 11px;
    vertical-align: middle;
  }
  table { max-width: 100% !important; border-collapse: collapse; }
  pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
  pre { overflow-x: auto; padding: 10px 12px; background: #f1f5f9; border-radius: 6px; }
  blockquote { margin: 8px 0; padding-left: 12px; border-left: 3px solid #cbd5e1; color: #475569; }
</style>
</head>
<body>${sanitizedHtml}</body>
</html>`;
  }
}

export function renderPlainTextSafe(body = '') {
  const escaped = String(body)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const withLinks = escaped.replace(
    /(https?:\/\/[^\s<>"']+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
  );

  return withLinks
    .replace(/&lt;(\/?)(b|i|code|em|strong)&gt;/g, '<$1$2>')
    .replace(/\n/g, '<br>');
}

export const mailSecurity = new MailSecurityService();

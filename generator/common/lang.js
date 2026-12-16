// Statičke jezične verzije: HR je na /, EN na /en/. Obje se generiraju iz istih predložaka.
const { escapeHtml } = require('./site');

function getByPath(obj, key) {
  return key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

// Elementima s data-i18n zamijeni tekst prijevodom (isto što je radio i18next u pregledniku).
function localizeHtml(html, locale) {
  return html.replace(/(<([a-z0-9]+)\b[^>]*?\bdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/gi, (m, open, tag, key, inner, close) => {
    const v = getByPath(locale, key);
    return typeof v === 'string' ? open + escapeHtml(v) + close : m;
  });
}

// Prijelomi redaka u tekstu moraju preživjeti minifikaciju HTML-a (CSS ih prikazuje s white-space: pre-line).
function keepNewlines(html) {
  return html.replace(/(<([a-z0-9]+)\b[^>]*?\bdata-i18n="[^"]+"[^>]*>)([^<]*)(<\/\2>)/gi, (m, open, tag, inner, close) => open + inner.replace(/\r?\n/g, '&#10;') + close);
}

// Stranica u podmapi (/en/): relativne putanje do resursa dobivaju ../ ispred.
function rebaseHtml(html) {
  return html.replace(/\b(src|href|srcset|data-src|poster)="(?!https?:|\/\/|#|\{\{|mailto:|tel:|data:|\/|\.\.\/)([^"]*)"/g, (m, attr, val) => {
    if (attr === 'srcset') return `${attr}="${val.split(',').map((p) => { p = p.trim(); return /^(https?:|\/)/.test(p) ? p : '../' + p.replace(/^\.\//, ''); }).join(', ')}"`;
    return `${attr}="../${val.replace(/^\.\//, '')}"`;
  });
}

module.exports = { keepNewlines, localizeHtml, rebaseHtml, getByPath };

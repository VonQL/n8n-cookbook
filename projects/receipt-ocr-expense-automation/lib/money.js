function toCents(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    if (Math.abs(value) < 1e-6) return 0;
  } else if (typeof value !== 'string') return null;
  let s = String(value)
    .trim()
    .replace(/[₱$€£¥]/g, '')
    .trim();
  if ((s.match(/-/g) || []).length > 1 || (/^-|-$/.test(s) && /[()]/.test(s)))
    return null;
  const neg = /^-|-$|^\(.*\)$|^(?:[a-z]{3}|p)\s*-/i.test(s);
  s = s
    .replace(/^\((.*)\)$/, '$1')
    .replace(/^-|-$/, '')
    .trim()
    .replace(/^[a-z]{3}|[a-z]{3}$/gi, '')
    .trim()
    .replace(/^p(?=\s*[\d.-])/i, '')
    .trim()
    .replace(/^-|-$/, '')
    .trim()
    .replace(/(?<=\d)\s+(?=\d)/g, '');
  if (/(?:^,|,$|,,|,\.|\.,)/.test(s)) return null;
  if (s.includes(',')) {
    if (s.includes('.'))
      s =
        s.lastIndexOf(',') > s.lastIndexOf('.')
          ? s.replaceAll('.', '').replace(',', '.')
          : s.replaceAll(',', '');
    else
      s = /^\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replaceAll(',', '');
  } else if (/^\d+(?:\.\d{3}){2,}$/.test(s)) s = s.replaceAll('.', '');
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const [whole, f = ''] = s.split('.'),
    cents =
      Number(whole) * 100 +
      Number(f.padEnd(2, '0').slice(0, 2)) +
      (f[2] >= '5' ? 1 : 0);
  return cents >= 1e12 ? null : neg && cents ? -cents : cents;
}
function fromCents(c) {
  return c == null ? null : c / 100;
}
function multiplyCents(cents, factor) {
  if (!Number.isFinite(cents) || !Number.isFinite(factor)) return null;
  const r = cents * factor;
  return Math.sign(r) * Math.floor(Math.abs(r) + 0.5 + 1e-9);
}
function formatPhp(cents) {
  return cents == null
    ? '—'
    : (cents < 0 ? '-' : '') +
        '₱' +
        Math.floor(Math.abs(cents) / 100).toLocaleString('en-US') +
        '.' +
        String(Math.abs(cents) % 100).padStart(2, '0');
}
// @exports toCents, fromCents, multiplyCents, formatPhp

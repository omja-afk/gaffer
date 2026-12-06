/* Display formatting: money, dates, names, ratings. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** €72.5m / €850k / €4,500 — the scale a transfer list actually reads at. */
export function money(v) {
  const n = Math.round(v || 0);
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}€${(a / 1e9).toFixed(a >= 1e10 ? 1 : 2)}bn`;
  if (a >= 1e6) return `${sign}€${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}m`;
  if (a >= 1e4) return `${sign}€${Math.round(a / 1e3)}k`;
  if (a >= 1e3) return `${sign}€${(a / 1e3).toFixed(1)}k`;
  return `${sign}€${a.toLocaleString('en-GB')}`;
}

export const wage = (v) => `${money(v)}/wk`;

export const moneyFull = (v) =>
  `${v < 0 ? '-' : ''}€${Math.abs(Math.round(v)).toLocaleString('en-GB')}`;

/* ------------------------------------------------------------------ dates */

/** Day number -> {y,m,d}. Day 0 is 1 July of the edition's first season. */
export function dayToDate(startYear, day) {
  const t = Date.UTC(startYear, 6, 1) + day * 86400000;
  const d = new Date(t);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() };
}

export function fmtDate(startYear, day, style = 'long') {
  const { y, m, d, wd } = dayToDate(startYear, day);
  if (style === 'short') return `${d} ${MONTHS[m]}`;
  if (style === 'day') return `${DAYS[wd]} ${d} ${MONTHS[m]}`;
  return `${DAYS[wd]} ${d} ${MONTHS[m]} ${y}`;
}

export const fmtMonthYear = (startYear, day) => {
  const { y, m } = dayToDate(startYear, day);
  return `${MONTHS[m]} ${y}`;
};

/* ----------------------------------------------------------------- misc */

export const ovrClass = (v) =>
  v >= 85 ? 'e' : v >= 79 ? 'a' : v >= 72 ? 'b' : v >= 64 ? 'c' : 'd';

export const posGroup = (p) =>
  p === 'GK' ? 'gk'
  : ['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(p) ? 'df'
  : ['CDM', 'CM', 'CAM', 'LM', 'RM'].includes(p) ? 'mf'
  : 'fw';

/** 0–100 to a 0.5-step star rating, the way the game shows club strength. */
export function stars(v) {
  const n = Math.max(0.5, Math.min(5, Math.round((v / 100) * 10) / 2));
  const full = Math.floor(n);
  const half = n - full >= 0.5;
  let s = '';
  for (let i = 0; i < 5; i++) {
    s += i < full ? '★' : (i === full && half ? '⯨' : '☆');
  }
  return s;
}

export const pct = (v) => `${Math.round(v * 100)}%`;

export const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** "M. Salah" from "Mohamed Salah" when a column is too tight for the full name. */
export function shortName(full) {
  const parts = (full || '').trim().split(/\s+/);
  if (parts.length < 2) return full || '';
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

export const initials = (name) =>
  (name || '?').split(/\s+/).filter(Boolean).slice(0, 2)
    .map((w) => w[0]).join('').toUpperCase();

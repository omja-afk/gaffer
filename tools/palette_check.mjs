/* Checks the interface palette against the things that actually went wrong.
 *
 * Two different questions need two different tools, which is the point of this
 * file. "Can you read this text?" is a luminance question, so it uses the WCAG
 * contrast ratio. "Are these two accent colours telling me different things?" is
 * not — lime and cyan at the same lightness have a ratio near 1.0 and are
 * obviously different colours — so it uses a CIELAB distance instead.
 *
 * The palette this guards replaced one where small secondary text failed AA on
 * every panel, adjacent surfaces differed by a contrast ratio of 1.05 (which is
 * what "looks flat" actually means), and the top rating colour was the same hex
 * as the button accent, so an 85-rated player's badge carried no signal.
 *
 *   node tools/palette_check.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const css = fs.readFileSync(path.join(ROOT, 'assets/css/game.css'), 'utf8');

/* Read the variables straight out of the stylesheet, so this cannot drift. */
const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
const V = {};
for (const m of root.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) V[m[1]] = m[2];

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => {
  const [hi, lo] = lum(a) > lum(b) ? [lum(a), lum(b)] : [lum(b), lum(a)];
  return (hi + 0.05) / (lo + 0.05);
};

/* CIELAB, for "are these two colours telling me different things". */
const lab = (hex) => {
  let [r, g, b] = rgb(hex).map(lin);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};
const deltaE = (a, b) => {
  const A = lab(a), B = lab(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
};

let fails = 0, checks = 0;
const want = (label, value, min, unit = '') => {
  checks++;
  const ok = value >= min;
  if (!ok) fails++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(46)} ${value.toFixed(2)}${unit} (need ${min})`);
};

/* ---- legibility: WCAG, on the surfaces each colour is actually used on ----
 *
 * The surface sets differ because the usage differs, and checking a combination
 * the stylesheet never produces only forces a colour to be wrong for the places
 * it does appear. --panel-3 is a control surface — button hovers, meter tracks,
 * chip and badge fills — and every rule that puts text on it uses --ink or
 * --ink-2. The semantic colours are body text inside panels, so they are held to
 * the surfaces panels are actually made of. */
const SURFACES = ['bg', 'bg-2', 'panel', 'panel-2', 'panel-3'];
const TEXT_SURFACES = ['bg', 'bg-2', 'panel', 'panel-2'];

console.log('text is readable where it is used (WCAG AA small text = 4.5)');
for (const ink of ['ink', 'ink-2', 'ink-3']) {
  want(`${ink} on its worst surface`, Math.min(...SURFACES.map((s) => ratio(V[ink], V[s]))), 4.5);
}
for (const c of ['acc', 'hi', 'good', 'cyan', 'gold', 'red', 'amber']) {
  want(`${c} on its worst text surface`,
    Math.min(...TEXT_SURFACES.map((s) => ratio(V[c], V[s]))), 4.5);
}

/* ---- depth: surfaces have to read as separate layers ---- */
console.log('\nsurfaces read as distinct layers (1.05 is what "flat" looked like)');
// Surfaces step gently here on purpose. The reference interface separates
// things with borders and with one strongly contrasting accent rather than by
// stacking ever-lighter greys, so the steps only have to be perceptible — and
// the border has to do real work, which is why its bar is the higher one.
want('bg → bg-2 (two tones of the page)', ratio(V.bg, V['bg-2']), 1.08);
want('a panel lifts off the page', ratio(V.bg, V.panel), 1.22);
for (let i = 1; i < SURFACES.length - 1; i++) {
  want(`${SURFACES[i]} → ${SURFACES[i + 1]}`, ratio(V[SURFACES[i]], V[SURFACES[i + 1]]), 1.10);
}
want('a border carries the separation', ratio(V.line, V.panel), 1.60);
want('a soft divider is still visible', ratio(V['line-soft'], V.panel), 1.08);

/* ---- the rating ramp has to be a ladder ---- */
console.log('\nthe rating ramp is a ladder you can read at a glance');
const RAMP = ['r-elite', 'r-great', 'r-good', 'r-ok', 'r-poor'];
for (const k of RAMP) want(`${k} legible on a panel`, ratio(V[k], V.panel), 4.5);
for (let i = 0; i < RAMP.length - 1; i++) {
  want(`${RAMP[i]} vs ${RAMP[i + 1]}`, deltaE(V[RAMP[i]], V[RAMP[i + 1]]), 22, ' ΔE');
}

/* ---- no colour doing two jobs ---- */
console.log('\nno colour is doing two jobs at once');
// The accent points at things; --good says a value is good. One colour doing
// both is why every highlight and every positive number used to look the same.
want('brand teal is not the selection coral', deltaE(V.acc, V.hi), 40, ' ΔE');
want('brand teal is not the positive mint', deltaE(V.acc, V.good), 25, ' ΔE');
want('selection coral is not the positive mint', deltaE(V.hi, V.good), 40, ' ΔE');
want('accent is not the elite rating colour', deltaE(V.acc, V['r-elite']), 22, ' ΔE');
want('positive is not the elite rating colour', deltaE(V.good, V['r-elite']), 12, ' ΔE');
want('accent is not the cyan secondary', deltaE(V.acc, V.cyan), 22, ' ΔE');
want('warning and danger are distinguishable', deltaE(V.amber, V.red), 22, ' ΔE');
want('accent works as a button background', ratio(V.acc, V['acc-ink']), 4.5);

console.log(fails ? `\nFAILED — ${checks - fails}/${checks}` : `\nPASSED — ${checks}/${checks} checks`);
process.exit(fails ? 1 : 0);

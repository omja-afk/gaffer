/* Late-career UI sweep: fast-forwards a hands-off Man Utd career several
 * seasons, then renders every screen and every squad player's card and reports
 * console errors and broken text (NaN, undefined, Infinity, [object Object]).
 *   tools/late_career.html?seasons=4
 */
import { closeModal } from '../src/ui/components.js';
import { openPlayer } from '../src/ui/screens/player.js';
import { App } from '../src/ui/app.js';
import { Game } from '../src/game/world.js';
import { loadEdition } from '../src/core/data.js';

const out = document.querySelector('#check');
const root = document.querySelector('#app');
const seasons = Number(new URLSearchParams(location.search).get('seasons') || 4);
const errors = [];
const origError = console.error;
console.error = (...a) => { errors.push(a.map(String).join(' ').slice(0, 300)); origError(...a); };
addEventListener('error', (e) => errors.push('uncaught: ' + e.message));
addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + (e.reason?.stack || e.reason)));
const tick = () => new Promise((r) => setTimeout(r, 0));

const data = await loadEdition('fc27');
const game = Game.create(data, { clubId: 'manutd-premie', managerName: 'Sweep', nationality: '—', difficulty: 'normal', seed: 4242 });
for (let s = 0; s < seasons; s++) {
  let g = 0;
  while (g++ < 3000) {
    game.myClubState().boardConfidence = 0.9;
    const o = game.advance(); if (o.seasonEnd) break;
    delete game.save.talksReady;
    if (game.save.pendingMatch) { game.coverForMatch(); game.instantSimPendingMatch(); }
    if (g % 20 === 0) { out.textContent = `Season ${s + 1}, day ${game.day}`; await tick(); }
  }
  if (s < seasons - 1) game.startNextSeason();
}
// Leave the last season's review in place, then go into the next one so both get seen.
const app = new App(root, game, data);
window.__late = { app, game, data };
const bad = /\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|null%/;
const findings = [];
const scan = (where) => {
  const text = root.innerText + ' ' + (document.querySelector('.modal')?.innerText || '');
  const m = text.match(new RegExp('.{0,60}(' + bad.source + ').{0,60}'));
  if (m) findings.push(`${where}: …${m[0].replace(/\s+/g, ' ')}…`);
};
const visit = async (screen) => {
  try { closeModal(); app.go(screen); await tick(); scan(screen); }
  catch (e) { findings.push(`${screen}: threw ${e.message}`); }
};
for (const sc of ['hub', 'briefing', 'table', 'fixtures', 'stats', 'inbox', 'squad', 'tactics', 'academy', 'market',
  'transfersHistory', 'finances', 'calendar', 'career', 'jobs', 'board', 'manager', 'club', 'settings']) await visit(sc);
game.startNextSeason();
for (const sc of ['hub', 'squad', 'market', 'finances', 'inbox', 'table']) await visit(sc + '');
for (const p of game.mySquad()) { try { closeModal(); openPlayer(app, p.id); await tick(); scan('player ' + p.name); } catch (e) { findings.push(`player ${p.name}: threw ${e.message}`); } }
closeModal(); app.go('hub');
window.__lateResult = { findings, errors, season: game.seasonLabel, club: game.club.name };
out.textContent = `Sweep done · ${findings.length} findings · ${errors.length} console errors`;

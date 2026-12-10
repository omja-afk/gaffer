/* Transfer search by position, and an enquiry that runs its course.
 *
 * A position search lists players whose natural position it is; players who can
 * only cover it come in when asked. An enquiry for a player at a club outside
 * the simulated divisions must survive the days until the club replies, and the
 * reply must flag the front end to offer talks.
 *
 *   node tools/enquiry_check.mjs [edition] [club]
 */

import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
/* The game resolves its data against the module with import.meta.url, so under
   Node those arrive as file:// URLs rather than page-relative paths. Handle
   both: a URL is converted back to a path, anything else is read from the repo
   root as before. */
globalThis.fetch = async (url) => {
  const raw = String(url).split('?')[0];
  const file = raw.startsWith('file://') ? fileURLToPath(raw) : path.join(ROOT, raw);
  if (!fs.existsSync(file)) return { ok: false, status: 404 };
  const text = fs.readFileSync(file, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
};

const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { loadEdition } = await imp('src/core/data.js');
const { Game } = await imp('src/game/world.js');
const { reply } = await imp('src/game/story.js');
const { searchTransfers, searchLoans } = await imp('src/game/market.js');
const { enquire } = await imp('src/game/negotiation.js');

const edition = process.argv[2] || 'fc27';
const clubQuery = (process.argv[3] || 'arsenal').toLowerCase();
const data = await loadEdition(edition);
const club = data.clubs.find((c) => c.id.toLowerCase().includes(clubQuery))
          || data.clubs.find((c) => c.name.toLowerCase().includes(clubQuery));
const game = Game.create(data, { clubId: club.id, managerName: 'Test', nationality: '—', difficulty: 'normal', seed: 2707 });

let fails = 0, checks = 0;
const ok = (label, cond, detail = '') => {
  checks++; if (!cond) fails++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
};
console.log(`${data.edition.label} — ${club.name}\n`);

console.log('position search');
for (const pos of ['ST', 'GK', 'CB', 'LW']) {
  const rows = searchTransfers(game, { pos, minOvr: 60 });
  const off = rows.filter((p) => p.pos !== pos);
  ok(`transfer search for ${pos} lists only natural ${pos}s`, rows.length > 0 && !off.length,
     `${rows.length} rows${off.length ? ', e.g. ' + off[0].name + ' (' + off[0].pos + ')' : ''}`);
  const loans = searchLoans(game, { pos, maxAge: 24 }).rows || [];
  ok(`loan search for ${pos} lists only natural ${pos}s`, loans.every((p) => p.pos === pos), `${loans.length} rows`);
}
const wide = searchTransfers(game, { pos: 'ST', minOvr: 60, alt: true });
const strict = searchTransfers(game, { pos: 'ST', minOvr: 60 });
ok('ticking "can cover it" adds players who can play there',
   wide.some((p) => p.pos !== 'ST' && (p.alt || []).includes('ST')), `${strict.length} → ${wide.length}`);

console.log('\nenquiry');
// Move into the window if the career starts outside it.
for (let i = 0; i < 40 && !game.transferWindow(); i++) game.advance();
const simulated = new Set(Object.keys(game.save.rosters));
const target = data.players.find((p) => p.clubId != null && !simulated.has(p.clubId)
  && !game.state(p.id) && p.ovr >= 70 && p.ovr <= 78);
ok('found a player at a club outside the simulated divisions', !!target, target ? `${target.name}` : '');
const neg = enquire(game, target.id);
ok('the enquiry gives him a live state', !!game.state(target.id));
let granted = false;
for (let d = 0; d < 3; d++) {
  game.advance();
  if (game.save.pendingMatch) game.instantSimPendingMatch();
  if (game.save.talksReady) granted = true;
}
const now = game.save.negotiations.find((n) => n.playerId === target.id);
ok('the enquiry is still alive after the reply day', now && !['dead'].includes(now.stage) || now?.log.at(-1).text.includes('refused'),
   `stage ${now?.stage} · ${now?.log.at(-1)?.text}`);
ok('permission flags the front end to offer talks', now?.stage !== 'club' || (granted && game.save.talksReady?.playerId === target.id));
void neg;

console.log('\nsigned players leave the market');
// Sign two more outside the simulated divisions: one arriving next window, one
// loaned straight back. Neither should still be offered for sale.
const signAs = (player, terms) => {
  enquire(game, player.id);
  for (let d = 0; d < 3; d++) { game.advance(); if (game.save.pendingMatch) game.instantSimPendingMatch(); delete game.save.talksReady; }
  let n = game.save.negotiations.find((x) => x.playerId === player.id);
  for (let k = 0; k < 6 && n.stage === 'club'; k++) { game.negotiate(player.id, { fee: Math.round(n.ask * 1.1), instalments: 1 }); n = game.save.negotiations.find((x) => x.playerId === player.id); }
  for (let k = 0; k < 3 && n.stage === 'player'; k++) game.offerTerms(player.id, { wage: n.demand.wage * 1.6, years: 4, role: 'rotation', ...terms });
  return n.stage;
};
const pool = data.players.filter((p) => !simulated.has(p.clubId) && p.ovr >= 62 && p.ovr <= 68 && p.age <= 24);
const deferred = pool[0], back = pool[1];
const st1 = signAs(deferred, { arrival: 'next' }), st2 = signAs(back, { arrival: 'now', loanBack: true });
const found = (p) => searchTransfers(game, { text: p.name, minOvr: 40 }).some((r) => r.id === p.id);
ok('a player signed for next window is not for sale in search', st1 === 'done' && !!game.state(deferred.id).futureMove && !found(deferred), `${deferred.name} · ${st1}`);
ok('a player loaned back to his old club is not for sale in search', st2 === 'done' && game.state(back.id).loan?.parentClubId === game.save.manager.clubId && !found(back), `${back.name} · ${st2}`);

console.log('\nwindow');
// The deadline never runs past the window, and once it shuts no enquiry opens.
const shut = game.calendar.transferWindows.find((w) => w.from <= game.day && w.to >= game.day);
ok('an enquiry deadline ends with the window', now?.deadline <= shut.to, `deadline ${now?.deadline} · window ends ${shut.to}`);
while (game.transferWindow()) { game.advance(); if (game.save.pendingMatch) game.instantSimPendingMatch(); }
const later = data.players.find((p) => p.clubId !== game.save.manager.clubId && p.ovr >= 74
  && !game.save.negotiations.some((n) => n.playerId === p.id));
const closed = enquire(game, later.id);
ok('with the window shut, an enquiry is refused and says when it opens', closed.closed && closed.opens > game.day,
   `opens day ${closed.opens}`);
ok('and no negotiation is left behind to lapse', !game.save.negotiations.some((n) => n.playerId === later.id));
const dead = game.save.negotiations.filter((n) => n.stage === 'dead').map((n) => n.log.at(-1)?.text);
ok('talks that end say why', !dead.some((t) => /unavailable or the negotiation deadline/.test(t)), dead.slice(-1)[0] || '');

console.log(`\n${fails ? 'FAILED' : 'PASSED'} — ${checks - fails}/${checks} checks`);
process.exit(fails ? 1 : 0);

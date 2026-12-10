/* The manager's selection survives the calendar.
 *
 * A side picked by hand must not be re-picked behind the manager's back: when a
 * starter cannot play, only his place changes, filled from the bench first, and
 * the bench keeps its order. Playing through the fixtures changes nothing the
 * manager set unless somebody became unavailable.
 *
 *   node tools/selection_check.mjs [edition] [club]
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
const t = game.save.tactics;

// The manager's own changes: swap the first two bench players with two
// outfield starters, and put a reserve on the bench.
const xiOut = [5, 6].map((i) => t.lineup[i]);
const benchIn = t.bench.slice(0, 2);
t.lineup[5] = benchIn[0]; t.lineup[6] = benchIn[1];
const reserve = game.mySquad().find((p) => !t.lineup.includes(p.id) && !t.bench.includes(p.id) && p.pos !== 'GK');
t.bench = [xiOut[0], xiOut[1], ...t.bench.slice(2, 6), reserve.id];
const mine = { lineup: [...t.lineup], bench: [...t.bench] };

console.log('repair');
const victim = t.lineup[3];
game.state(victim).injury = { days: 20, name: 'Hamstring' };
const changed = game.repairSelection();
const same = t.lineup.filter((id, i) => i !== 3 && id === mine.lineup[i]).length;
ok('one unavailable starter changes one place', changed === 1 && same === 10, `${changed} changed, ${same}/10 kept`);
ok('his replacement comes from the bench', mine.bench.includes(t.lineup[3]));
ok('the bench keeps its order and is topped up to seven', t.bench.length === 7
   && mine.bench.filter((id) => id !== t.lineup[3]).every((id, i) => t.bench[i] === id), t.bench.length + ' on the bench');
ok('the injured man is out of the matchday squad', !t.lineup.includes(victim) && !t.bench.includes(victim));
game.state(victim).injury = null;

console.log('\ncalendar');
const before = { lineup: [...t.lineup], bench: [...t.bench] };
let played = 0, lost = new Set();
for (let d = 0; d < 50; d++) {
  if (game.save.pendingMatch) {
    if (game.lineupIssues().some((i) => i.kind === 'bad')) game.repairSelection();
    game.instantSimPendingMatch(); played++;
  }
  game.advance();
  for (const id of [...before.lineup, ...before.bench]) if (game.player(id)?.available === false) lost.add(id);
}
const kept = before.lineup.filter((id, i) => lost.has(id) || t.lineup[i] === id).length;
ok('seven weeks of fixtures leave the hand-picked XI alone', played > 0 && kept === 11, `${played} played · ${kept}/11 kept · ${lost.size} became unavailable`);
const benchKept = before.bench.filter((id) => lost.has(id) || t.bench.includes(id) || t.lineup.includes(id)).length;
ok('and the bench', benchKept === before.bench.length, `${benchKept}/${before.bench.length}`);

console.log('\nfor one match only');
for (let d = 0; d < 30 && !game.save.pendingMatch; d++) game.advance();
const own = { lineup: [...t.lineup], bench: [...t.bench] };
const hurt = own.lineup[8];
game.state(hurt).injury = { days: 2, name: 'Knock' };
const covered = game.coverForMatch();
ok('the cover changes one place for the match', covered === 1 && !t.lineup.includes(hurt));
game.instantSimPendingMatch();
ok('after the match the manager\'s own XI and bench are back', own.lineup.every((id, i) => t.lineup[i] === id)
   && own.bench.every((id, i) => t.bench[i] === id) && !game.save.selectionRestore);
game.state(hurt).injury = null;

console.log(`\n${fails ? 'FAILED' : 'PASSED'} — ${checks - fails}/${checks} checks`);
process.exit(fails ? 1 : 0);

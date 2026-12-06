/* The academy, end to end on a real save.
 *
 * Two things here are easy to get wrong and invisible when you do. Academy
 * players live in their own roster, so every move in or out has to keep the
 * roster bookkeeping honest — a prospect counted in two places gets developed
 * and paid twice. And the potential a prospect is *shown* must not be the
 * potential he *has*, or the whole judgement collapses into reading a number.
 *
 *   node tools/academy_check.mjs [edition] [club]
 */

import fs from 'node:fs';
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
const { ACADEMY, LEAVING_AGE, runIntake } = await imp('src/game/academy.js');

const edition = process.argv[2] || 'fc27';
const clubQuery = (process.argv[3] || 'liverpool').toLowerCase();
const data = await loadEdition(edition);
const club = data.clubs.find((c) => c.id.toLowerCase().includes(clubQuery))
          || data.clubs.find((c) => c.name.toLowerCase().includes(clubQuery));
const game = Game.create(data, {
  clubId: club.id, managerName: 'Test', nationality: '—', difficulty: 'normal',
});

let fails = 0, checks = 0;
const ok = (label, cond, detail = '') => {
  checks++; if (!cond) fails++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
};
const rosterCount = (id) => Object.values(game.save.rosters)
  .filter((r) => r.some((x) => +x === +id)).length;

console.log(`${data.edition.label} — ${club.name}\n`);

/* ------------------------------------------------------------ the setup */
console.log('the academy exists from the start');
let squad = game.academySquad();
ok('a career opens with prospects', squad.length > 0, `${squad.length} of them`);
ok('they are not in the senior squad',
   squad.every((p) => !game.mySquad().some((q) => q.id === p.id)));
ok('each sits on exactly one roster', squad.every((p) => rosterCount(p.id) === 1));
ok('and that roster is the academy',
   squad.every((p) => game.state(p.id).clubId === ACADEMY));
ok('they cost nothing on the senior wage bill',
   game.mySquad().every((p) => p.live.clubId !== ACADEMY));

/* ------------------------------------------------- what you actually know */
console.log('\nwhat you know about them');
{
  const p = squad[0];
  const r0 = game.potentialRange(p.live);
  ok('ceiling starts as a range, not a number', !r0.known && r0.high > r0.low,
     `${r0.low}–${r0.high} at ${Math.round(r0.seen * 100)}% seen`);
  ok('the range does not simply give away the true ceiling',
     squad.some((q) => {
       const r = game.potentialRange(q.live);
       return Math.abs((r.low + r.high) / 2 - q.live.pot) >= 1;
     }), 'at least one midpoint is off the true value');

  // Watching him should narrow it.
  const before = r0.high - r0.low;
  for (let i = 0; i < 140; i++) {
    const out = game.advance();
    if (out.seasonEnd) break;
    if (out.match) { const m = game.createUserMatch(); game.finishUserMatch(m.runToEnd()); }
  }
  const after = game.potentialRange(game.state(p.id));
  ok('watching him narrows the range', (after.high - after.low) < before,
     `${before} → ${after.high - after.low} points wide`);
  ok('confidence rose', after.seen > r0.seen,
     `${Math.round(r0.seen * 100)}% → ${Math.round(after.seen * 100)}%`);
}

/* ------------------------------------------------------------- scouting */
console.log('\nscouting');
{
  const first = game.sendScout('southam');
  ok('a scout can be sent', first.ok, first.message.slice(0, 60));
  ok('the same region cannot be double-scouted', !game.sendScout('southam').ok);
  const a = game.academy();
  while (a.scouts.length < a.slots) game.sendScout(
    ['europe', 'africa', 'eastern', 'home'].find((r) => !a.scouts.some((s) => s.region === r)));
  ok('scouts are limited', !game.sendScout('home').ok,
     `${a.scouts.length} of ${a.slots} out`);

  // Scouts report back on a day, so this has to advance the calendar rather than
  // just tick the week — weeklyTick() alone leaves the date where it was and the
  // scout is away forever.
  const had = game.academySquad().length;
  let guard = 0;
  while (game.academy().scouts.length && guard++ < 200) {
    const out = game.advance();
    if (out.seasonEnd) break;
    if (out.match) { const m = game.createUserMatch(); game.finishUserMatch(m.runToEnd()); }
  }
  ok('scouts come back with players', game.academySquad().length > had,
     `${had} → ${game.academySquad().length}`);
  ok('nobody arrived on two rosters',
     game.academySquad().every((p) => rosterCount(p.id) === 1));
}

/* ------------------------------------------------------ up, out and away */
console.log('\npromotion, release and ageing out');
{
  const p = game.academySquad()[0];
  const seniorBefore = game.mySquad().length;
  const res = game.promoteYouth(p.id);
  ok('a prospect can be promoted', res.ok, res.message.slice(0, 50));
  ok('he joined the senior squad', game.mySquad().length === seniorBefore + 1);
  ok('and left the academy', !game.academySquad().some((q) => q.id === p.id));
  ok('still on exactly one roster', rosterCount(p.id) === 1);
  ok('he is on a senior contract now', game.state(p.id).contract.wage >= 1500,
     `€${game.state(p.id).contract.wage}/wk`);

  const r = game.academySquad()[0];
  const rel = game.releaseYouth(r.id);
  ok('a prospect can be released', rel.ok);
  ok('and belongs to nobody', !game.state(r.id).clubId && rosterCount(r.id) === 0);
}

/* ------------------------------------------------------- over the years */
console.log('\nacross seasons');
{
  const before = game.academySquad().length;
  for (let s = 0; s < 3; s++) {
    let guard = 0;
    while (guard++ < 2000) {
      const out = game.advance();
      if (out.seasonEnd) break;
      if (out.match) { const m = game.createUserMatch(); game.finishUserMatch(m.runToEnd()); }
    }
    game.startNextSeason();
  }
  const now = game.academySquad();
  ok('a new intake arrives each summer', now.length > 0, `${before} → ${now.length}`);
  ok('nobody overstays the age limit', now.every((p) => p.live.age < LEAVING_AGE),
     `oldest is ${Math.max(0, ...now.map((p) => p.live.age))}`);
  ok('the academy has not run away with itself', now.length <= 14, `${now.length} on the books`);
  ok('roster bookkeeping still holds', now.every((p) => rosterCount(p.id) === 1));

  // The invariant the season harness enforces, re-checked with an extra roster
  // in play: a club id and a roster must always agree.
  let mismatched = 0;
  for (const id in game.save.states) {
    const ps = game.save.states[id];
    if (!ps.clubId) continue;
    const roster = game.save.rosters[ps.clubId];
    if (roster && !roster.includes(+id)) mismatched++;
  }
  ok('every player sits in the squad his state names', mismatched === 0,
     `${mismatched} mismatches`);
}

/* ----------------------------------------------------------- investment */
console.log('\ninvestment');
{
  const a = game.academy();
  const cs = game.myClubState();
  cs.budget = 200_000_000;
  const level = a.facility;
  const res = game.upgradeAcademy('facility');
  ok('facilities can be upgraded', res.ok, res.message.slice(0, 50));
  ok('the level went up', a.facility === level + 1, `${level} → ${a.facility}`);
  ok('it was paid for', cs.budget < 200_000_000,
     `€${(cs.budget / 1e6).toFixed(0)}m left`);
  cs.budget = 0;
  ok('and cannot be bought without the money', !game.upgradeAcademy('coaching').ok);
}

console.log(`\n${fails ? 'FAILED' : 'PASSED'} — ${checks - fails}/${checks} checks`);
process.exit(fails ? 1 : 0);

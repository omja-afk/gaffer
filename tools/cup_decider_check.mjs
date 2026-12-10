/* Asserts no knockout tie is settled without a decider.
 *
 * QA found a drawn National Cup tie (Arsenal 1-1 Coventry) that ended at 90
 * minutes with no extra time or penalties: the bracket then put through the side
 * with the higher expected goals. Domestic ties were drawn without a decider, so
 * the engine never played on, and the bracket invented a winner afterwards.
 *
 * This runs the QA career and two more, user ties and AI-vs-AI ties alike, and
 * checks every played knockout tie: a single-leg tie carries a decider, a level
 * tie went to penalties, and the club that went through is the one the score or
 * the shootout produced.
 *
 *   node tools/cup_decider_check.mjs
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadEdition } from '../src/core/data.js';
import { Game } from '../src/game/world.js';
import { buildCup, drawCupRound, recordCupResult, resultFor, theName } from '../src/game/season.js';
import { decisiveMargin } from '../src/game/europe.js';
import { applyPreset } from '../src/game/tactics.js';
import { makeRng } from '../src/core/rng.js';

const store = new Map();
globalThis.localStorage = {getItem:k => store.get(k) ?? null, setItem:(k,v) => store.set(k,v), removeItem:k => store.delete(k)};
globalThis.fetch = async url => ({ ok:true, json:async () => JSON.parse(await readFile(new URL(url),'utf8')) });

/* ---- Competition names that already carry "The" are not given another. */
assert.equal(theName('The National Cup'), 'The National Cup');
assert.equal(theName('Premier League'), 'the Premier League');

/* ---- The bracket alone: a level score needs a shootout winner, never xG. */
{
  const cup = buildCup(['a','b','c','d'], makeRng(1), { id:'domestic', name:'Cup' });
  for (const tie of drawCupRound(cup, makeRng(2))) assert.ok(tie.decider?.single, 'drawn tie has no decider');
  const [t] = cup.ties;
  const level = { homeId:t.home, awayId:t.away, homeGoals:1, awayGoals:1,
    stats:{ home:{xg:0.4}, away:{xg:2.2} } };
  const warn = console.warn; console.warn = () => {};
  recordCupResult(cup, level); console.warn = warn;
  assert.ok(t.undecided, 'a level tie with no shootout winner must be flagged, never passed off as settled');
  t.played = false; delete t.undecided;
  assert.equal(recordCupResult(cup, {...level, extraTime:true, penWinner:t.home, shootout:[5,4]}), t.home);
  assert.ok(t.extraTime && t.shootout, 'tie does not record how it was settled');
}

/* ---- Whole careers. */
let ties = 0, level = 0, extraTime = 0, userLevel = 0;
const fails = [];
const fail = msg => { fails.push(msg); if (fails.length <= 10) console.log('  FAIL ' + msg); };

function checkTie(label, cup, t) {
  if (!t.played || t.winner == null) return;
  ties++;
  if (!t.decider) return fail(`${label}: ${t.home} v ${t.away} has a winner but no decider`);
  const margin = decisiveMargin(t.decider, t.homeGoals, t.awayGoals);
  if (margin) {
    if (t.winner !== (margin > 0 ? t.home : t.away)) fail(`${label}: winner contradicts the score`);
    if (t.shootout) fail(`${label}: shootout after a decisive score`);
    if (t.extraTime) extraTime++;
    return;
  }
  level++;
  if (!t.shootout) return fail(`${label}: ${t.home} ${t.homeGoals}-${t.awayGoals} ${t.away} went through without penalties`);
  if (!t.extraTime) fail(`${label}: penalties without extra time`);
  if (t.winner !== (t.shootout[0] > t.shootout[1] ? t.home : t.away)) fail(`${label}: winner is not the shootout winner`);
}

function checkUserReport(g) {
  const r = g.save.lastMatchReport;
  if (!r || r.type !== 'cup') return;
  const cup = g.save.cups[r.cup];
  const t = [...(cup.ties || []), ...(cup.results || []).flatMap(x => x.ties)]
    .find(t => t.played && t.home === r.homeId && t.away === r.awayId && t.homeGoals === r.homeGoals);
  if (!t?.decider) return;
  const types = new Set(r.events.map(e => e.type));
  if (decisiveMargin(t.decider, r.homeGoals, r.awayGoals) === 0) {
    userLevel++;
    if (!types.has('extra-time') || !types.has('shootout')) fail(`user tie ${r.competition}: report lacks extra-time/shootout events`);
    if (!r.decider || !r.shootout || !r.qualifier) fail(`user tie ${r.competition}: report lacks decider, shootout or qualifier`);
    if (!/penalties/.test(r.events.find(e => e.type === 'fulltime')?.text)) fail(`user tie ${r.competition}: full-time line omits penalties`);
    // The saved result row and the inbox message say how the tie was settled.
    const row = g.save.results.filter(x => x.mine).at(-1);
    if (!row?.extraTime || !row.shootout || row.penWinner !== r.penWinner) fail(`user tie ${r.competition}: results row omits extra time or the shootout`);
    const f = resultFor(row, g.club.id);
    if (f.letter !== 'D' || !f.pens) fail(`user tie ${r.competition}: a shootout should read as a D with the shootout outcome beside it`);
    const mail = g.save.inbox.find(m => m.kind === 'result' && /^\d+–\d+/.test(m.title));
    const said = `${mail?.title} ${mail?.body}`;
    if (!new RegExp(`${f.pens} \\d+–\\d+ on penalties`).test(mail?.title || '')) fail(`user tie: inbox headline "${mail?.title}" does not say ${f.pens} on penalties`);
    if (/\bdraw\b/.test(mail?.title || '')) fail(`user tie: inbox headline "${mail?.title}" calls a shootout a draw`);
    if (!/after extra time/.test(said)) fail(`user tie: inbox message omits extra time`);
  }
  for (const m of g.save.inbox) if (/\bthe The\b/.test(`${m.title} ${m.body}`)) fail(`inbox doubles "the": ${m.title}`);
}

const careers = [
  ['fc27', 'Arsenal', 103, 'doublePivot'],      // the QA repro
  ['fc27', 'Liverpool', 2707, null],
  ['fifa18', 'Real Madrid', 41, null],
];
for (const [edition, name, seed, preset] of careers) {
  const data = await loadEdition(edition);
  const club = data.clubs.find(c => c.name === name) || data.clubs.find(c => c.name.includes(name));
  const g = Game.create(data, { clubId:club.id, seed });
  if (preset) g.save.tactics = applyPreset(g.save.tactics, preset);
  g.autoSelect();
  const domestic = g.save.cups.domestic;
  let guard = 0, replayed = false;
  while (!domestic.winner && guard++ < 400) {
    if (!replayed && g.save.pendingMatch?.type === 'cup' && g.save.pendingMatch.cup === 'domestic') {
      replayed = true;
      // Replay the user's first cup tie minute by minute, as the matchday screen
      // does, from varied engine states until a few of them go to penalties.
      for (let k = 1, shootouts = 0; k <= 300 && shootouts < 3; k++) {
        const copy = new Game(data, structuredClone(g.save));
        copy.rng.seed(k * 7919);
        const m = copy.createUserMatch();
        assert.ok(m.state.decider, 'the user cup tie reaches the engine without a decider');
        let steps = 0;
        while (!m.state.finished && steps++ < 400) { if (m.pending()) m.decide('shoot'); m.step(); }
        copy.finishUserMatch(m.result());
        const before = userLevel;
        checkUserReport(copy);
        if (userLevel > before) shootouts++;
        const tie = copy.save.cups.domestic.results.at(-1)?.ties.find(t => t.home === m.state.home.club.id)
          || copy.save.cups.domestic.ties.find(t => t.home === m.state.home.club.id);
        if (tie) checkTie(`${name} replay ${k}`, copy.save.cups.domestic, tie);
      }
      assert.ok(userLevel >= 3, 'no replayed user cup tie went to penalties');
    }
    if (g.save.pendingMatch) { g.instantSimPendingMatch(); checkUserReport(g); }
    else g.advance();
  }
  assert.ok(domestic.winner, `${name}: the domestic cup never finished`);
  // A little further, so the European knockouts get played too.
  for (let i = 0; i < 120; i++) {
    if (g.save.pendingMatch) { g.instantSimPendingMatch(); checkUserReport(g); }
    else g.advance();
  }
  for (const [id, cup] of Object.entries(g.save.cups)) {
    const all = [...(cup.results || []).flatMap(r => r.ties), ...(cup.ties || [])];
    if (!cup.europe) for (const t of all) if (!t.decider) fail(`${name} ${id}: domestic tie without a decider`);
    for (const t of all) checkTie(`${name} ${id} ${cup.name}`, cup, t);
  }
}

console.log(`Knockout ties checked: ${ties} · level after 90/120 → penalties: ${level} · won in extra time: ${extraTime} · user shootouts: ${userLevel}`);
assert.ok(level > 0, 'no level ties were played, so nothing was tested');
if (fails.length) { console.log(`${fails.length} failure(s)`); process.exit(1); }
console.log('OK: every level knockout tie went to extra time and penalties');

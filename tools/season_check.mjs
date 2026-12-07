/* Plays whole seasons headlessly to catch crashes and check the season actually
 * behaves: the table adds up, players develop, transfers happen, the board reacts.
 *
 *   node tools/season_check.mjs [edition] [club-substring] [seasons]
 *
 * The browser modules expect fetch and localStorage, so both are shimmed to the
 * filesystem and to memory before anything is imported.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// --- shims -----------------------------------------------------------------
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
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
const { standings, positionOf } = await imp('src/game/season.js');
const { avgRating } = await imp('src/game/progress.js');
const { retrainPlan, startRetrain } = await imp('src/game/plans.js');
const { fitRating } = await imp('src/game/tactics.js');

// --- run -------------------------------------------------------------------
const edition = process.argv[2] || 'fc27';
const clubQuery = (process.argv[3] || 'liverpool').toLowerCase();
const SEASONS = Number(process.argv[4] || 2);

const data = await loadEdition(edition);
const club = data.clubs.find((c) => c.id.toLowerCase().includes(clubQuery))
          || data.clubs.find((c) => c.name.toLowerCase().includes(clubQuery));
if (!club) throw new Error(`no club matching "${clubQuery}"`);

console.log(`${data.edition.label} — ${club.name} (${club.league})\n`);

const game = Game.create(data, {
  clubId: club.id, managerName: 'Test', nationality: '—', difficulty: 'normal', seed: Number(process.argv[5] || (edition === 'fc27' ? 2707 : 1807)),
});

// Snapshot every tracked player's starting rating so development can be measured.
const startOvr = new Map();
for (const id in game.save.states) startOvr.set(+id, game.save.states[id].ovr);

const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); };

/* Put a young player on a development plan before kick-off, so a full season
   proves he actually learns the position and is rated at it afterwards. A plan
   that quietly never finishes is the worst kind of feature. */
const prospect = game.mySquad().filter((p) => p.live.age <= 23)
  .sort((a, b) => b.ovr - a.ovr)[0];
let planTarget = null, planBefore = 0, planWeeks = 0;
if (prospect) {
  planTarget = ['RB', 'LB', 'CB', 'CM', 'CAM', 'RW', 'ST']
    .find((t) => retrainPlan(prospect, t).ok);
  if (planTarget) {
    planWeeks = retrainPlan(prospect, planTarget).weeks;
    planBefore = fitRating(prospect, planTarget);
    startRetrain(prospect.live, planTarget);
  }
}

for (let season = 0; season < SEASONS; season++) {
  let guard = 0;
  let matchesPlayed = 0;
  let ended = null;

  while (guard++ < 2000) {
    const out = game.advance();
    if (out.seasonEnd) { ended = out.seasonEnd; break; }
    if (out.match) {
      // Manage an injury crisis via the same academy promotion action a
      // manager has in the UI. Suspended players remain ineligible.
      const missing=11-game.mySquad().filter(p=>p.available!==false).length;
      if(missing>0) {
        const prospects=game.academySquad().filter(p=>p.available!==false).sort((a,b)=>b.ovr-a.ovr);
        for(const youth of prospects.slice(0,missing))game.promoteYouth(youth.id);
      }
      // Pick an eligible side, as the pre-match assistant does before kick-off.
      game.autoSelect();
      const res = game.instantSimPendingMatch();
      matchesPlayed++;
      const nextAfter = game.nextFixture(game.day);
      check(!(nextAfter && nextAfter.day === game.day
        && nextAfter.home === res.homeId && nextAfter.away === res.awayId),
      'a completed user fixture was still reported as the next fixture');
      check(res.homeGoals >= 0 && res.awayGoals >= 0, 'negative scoreline');
      check(res.players.home.length >= 11, `short home XI: ${res.homeId} on day ${game.day} of ${game.seasonLabel} · ${game.roster(res.homeId).filter(p=>p.available!==false).length} available`);
      check(res.players.away.length >= 11, `short away XI: ${res.awayId} on day ${game.day} of ${game.seasonLabel} · ${game.roster(res.awayId).filter(p=>p.available!==false).length} available`);
      for (const side of ['home', 'away']) {
        for (const l of res.players[side]) {
          check(l.rating >= 3 && l.rating <= 10, `rating out of range: ${l.rating}`);
        }
      }
    }
    if (game.save.sacked) { console.log('  (sacked mid-season)'); break; }
  }

  const me = game.save.manager.clubId;
  const table = standings(game.save.table);
  const row = game.save.table[me];
  const pos = positionOf(game.save.table, me);

  // The table has to add up: every club plays 2×(n−1), and goals balance.
  // A sacking abandons the season part-way, so only check completeness when the
  // season actually ran to the end.
  const n = game.save.leagueClubs.length;
  const expected = (n - 1) * 2;
  const gf = table.reduce((a, r) => a + r.gf, 0);
  const ga = table.reduce((a, r) => a + r.ga, 0);
  if (ended) {
    const europe=Object.values(game.save.cups).filter(c=>c.europe);
    for(const c of europe){
      check(!!c.winner && c.results.filter(r=>r.round<0).length===8, c.name+' did not complete qualifying and crown a champion');
      check(game.save.nextEuropeAccess.holders[c.id]===c.winner,c.name+' titleholder missing from next season');
    }
    const earned=Object.values(game.save.nextEuropeAccess.earned);
    check(new Set(earned).size===earned.length,'Duplicate club awarded a European place');
    const wrongPlayed = table.filter((r) => r.p !== expected);
    check(!wrongPlayed.length,
      `${wrongPlayed.length} clubs did not play ${expected} games `
      + `(e.g. ${wrongPlayed[0]?.clubId} played ${wrongPlayed[0]?.p})`);
  }
  check(gf === ga, `goals scored (${gf}) ≠ goals conceded (${ga})`);
  for (const r of table) {
    check(r.pts === r.w * 3 + r.d, `points wrong for ${r.clubId}`);
    check(r.w + r.d + r.l === r.p, `W/D/L ≠ played for ${r.clubId}`);
  }

  // Roster bookkeeping: a player in two squads gets developed, paid and picked
  // twice, which is invisible until his rating does something impossible.
  {
    const seen = new Map();
    for (const cid in game.save.rosters) {
      for (const id of game.save.rosters[cid]) {
        if (seen.has(id)) {
          check(false, `player ${id} is in two squads: ${seen.get(id)} and ${cid}`);
        }
        seen.set(id, cid);
        const ps = game.save.states[id];
        check(!!ps, `player ${id} is in ${cid}'s squad with no state`);
        if (ps) {
          check(ps.clubId === cid,
            `player ${id} sits in ${cid}'s squad but his state says ${ps.clubId}`);
        }
      }
    }
    for (const id in game.save.states) {
      const ps = game.save.states[id];
      if (!ps.clubId) continue;
      const roster = game.save.rosters[ps.clubId];
      if (roster) {
        check(roster.includes(+id),
          `player ${id} thinks he is at ${ps.clubId} but is not in that squad`);
      }
    }
  }

  const squad = game.mySquad();
  const scorers = squad.slice().sort((a, b) =>
    (b.live?.season.goals ?? 0) - (a.live?.season.goals ?? 0));
  const cup = game.save.cups.domestic;

  console.log(`Season ${game.seasonLabel}  —  ${matchesPlayed} matches played`);
  console.log(`  Final: ${pos}. ${club.name}  ${row.w}W ${row.d}D ${row.l}L  `
            + `${row.gf}:${row.ga}  ${row.pts}pts`);
  console.log(`  Champions: ${data.clubById.get(table[0].clubId)?.name} `
            + `(${table[0].pts}pts)   Bottom: `
            + `${data.clubById.get(table[n - 1].clubId)?.name} (${table[n - 1].pts}pts)`);
  console.log(`  Cup: ${cup.winner ? data.clubById.get(cup.winner)?.name + ' won it'
                                   : 'unfinished'}`);
  console.log(`  Top scorer: ${scorers[0]?.name} ${scorers[0]?.live.season.goals} goals `
            + `in ${scorers[0]?.live.season.apps}`);
  const rated = squad.filter((p) => p.live?.season.apps >= 5);
  if (rated.length) {
    const best = rated.sort((a, b) => avgRating(b.live.season) - avgRating(a.live.season))[0];
    console.log(`  Best average: ${best.name} ${avgRating(best.live.season).toFixed(2)}`);
  }
  console.log(`  Board confidence: ${(game.myClubState().boardConfidence * 100).toFixed(0)}%`
            + `   Budget: €${(game.myClubState().budget / 1e6).toFixed(1)}m`
            + `   Inbox: ${game.save.inbox.length}`);
  const injured = squad.filter((p) => p.live?.injury).length;
  console.log(`  Squad: ${squad.length} players, ${injured} injured, `
            + `avg age ${(squad.reduce((a, p) => a + p.live.age, 0) / squad.length).toFixed(1)}`);

  /* The competition breakdown has to add up to the season line above it.
     Keeping a total in one place and its parts in another is how the two drift,
     and a player whose competitions do not sum to his season is worse than no
     breakdown at all. */
  const COUNTED = ['apps', 'starts', 'minutes', 'goals', 'assists',
                   'yellows', 'reds', 'motm', 'cleanSheets'];
  let checkedPlayers = 0;
  for (const id in game.save.states) {
    const sn = game.save.states[id].season;
    if (!sn?.apps) continue;
    checkedPlayers++;
    const rows = Object.values(sn.byComp || {});
    for (const field of COUNTED) {
      const parts = rows.reduce((a, r) => a + (r[field] || 0), 0);
      check(parts === (sn[field] || 0),
        `${field} does not add up for player ${id}: `
        + `${parts} across competitions, ${sn[field] || 0} on the season`);
    }
    const sum = rows.reduce((a, r) => a + r.ratingSum, 0);
    check(Math.abs(sum - sn.ratingSum) < 1e-6,
      `rating total does not add up for player ${id}`);
  }
  check(checkedPlayers > 0, 'nobody had a season to break down by competition');

  if (planTarget && season === 0) {
    const now = game.player(prospect.id);
    const learned = (now?.live.altLearned || []).includes(planTarget);
    const after = now ? fitRating(now, planTarget) : 0;
    check(learned, `${prospect.name} never learned ${planTarget} in a whole season `
      + `(predicted ${planWeeks} weeks)`);
    check(!learned || after > planBefore + 3,
      `${prospect.name} learned ${planTarget} and is no better at it `
      + `(${planBefore.toFixed(0)} → ${after.toFixed(0)})`);
    console.log(`  Development plan: ${prospect.name} ${prospect.pos}→${planTarget} `
      + `in ~${planWeeks} weeks — ${learned ? `learned, rated ${planBefore.toFixed(0)}`
        + `→${after.toFixed(0)} there` : 'NOT learned'}`);
  }

  const mineComps = new Map();
  for (const p of squad) {
    for (const [name, line] of Object.entries(p.live?.season.byComp || {})) {
      const t = mineComps.get(name) || { apps: 0, goals: 0 };
      t.apps += line.apps; t.goals += line.goals;
      mineComps.set(name, t);
    }
  }
  console.log(`  By competition (${checkedPlayers} players check out): `
    + [...mineComps].map(([n, t]) => `${n} ${t.goals}g/${t.apps}app`).join('  ·  '));

  if (ended && season < SEASONS - 1) {
    game.startNextSeason();
    const after = game.mySquad();
    check(after.length >= 16, `squad collapsed to ${after.length} after the rollover`);
    console.log(`  → rolled over: ${after.length} players, `
              + `${after.filter((p) => p.live.age <= 19).length} teenagers\n`);
  }
  if (game.save.sacked) break;
}

// --- development report -----------------------------------------------------
{
  const moved = [];
  for (const id in game.save.states) {
    const ps = game.save.states[id];
    const from = startOvr.get(+id);
    if (from == null) continue;
    const b = game.base(+id);
    if (!b) continue;
    moved.push({ name: b.name, from, to: ps.ovr, d: ps.ovr - from, age: ps.age, pot: ps.pot });
  }
  moved.sort((a, b) => b.d - a.d);
  const risers = moved.filter((m) => m.d > 0);
  const fallers = moved.filter((m) => m.d < 0);

  console.log(`\nDevelopment over ${SEASONS} season(s): `
    + `${risers.length} improved, ${fallers.length} declined, `
    + `${moved.length - risers.length - fallers.length} unchanged`);
  console.log('  Biggest risers:');
  for (const m of moved.slice(0, 5)) {
    console.log(`    +${m.d}  ${m.name.padEnd(22)} ${m.from}→${m.to} `
      + `(age ${m.age}, ceiling ${m.pot})`);
  }
  console.log('  Biggest fallers:');
  for (const m of moved.slice(-4)) {
    console.log(`    ${m.d}  ${m.name.padEnd(22)} ${m.from}→${m.to} (age ${m.age})`);
  }
  // weeklyDevelopment caps growth at ~6.5 a season, so anything past 7 means the
  // cap has been bypassed rather than that a wonderkid had a good year.
  const bigJump = moved.find((m) => m.d > 7 * SEASONS);
  check(!bigJump, `implausible growth: ${bigJump?.name} +${bigJump?.d} in ${SEASONS} season(s)`);
  // Decline is not linear in age — the curve in weeklyDevelopment steepens with
  // every year past 29 — so a flat per-season bound flags a 37-year-old losing
  // five points, which is exactly what the model is built to do. The bound is
  // the one for a player in his early thirties; the very old get the steeper one.
  const dropBound = (m) => (m.age >= 35 ? -7.5 : -4.5) * SEASONS;
  const bigDrop = moved.find((m) => m.d < dropBound(m));
  check(!bigDrop, `implausible decline: ${bigDrop?.name} ${bigDrop?.d} in ${SEASONS} `
    + `season(s), finishing at ${bigDrop?.to} aged ${bigDrop?.age}`);
  check(risers.length > 0, 'nobody improved all season');
}

// --- transfer smoke test ---------------------------------------------------
// Keep the transfer workflow independent of a completed season or dismissal.
// Exercise it in an open registration window on a separate club save.
{
  const game = Game.create(data, {clubId:club.id, managerName:'Market check', nationality:'—', seed:7103});
  // The 2017 first qualifying round precedes the July registration window.
  while (game.day < 0) { game.advance(); if(game.save.pendingMatch)game.instantSimPendingMatch(); }
  check(!!game.transferWindow(), 'summer registration window did not open');
  const me = game.save.manager.clubId;
  const budget = game.myClubState().budget;
  const target = game.data.players
    .map((p) => game.player(p.id))
    .filter((p) => p && p.clubId && p.clubId !== me && p.ovr >= 78 && p.ovr <= 84)
    .map((p) => ({ p, price: game.priceFor(p.id, me) }))
    .filter((x) => x.price > 0 && x.price < budget * 0.5)
    .sort((a, b) => b.p.ovr - a.p.ovr)[0];

  if (!target) {
    console.log('\nTransfer test: no affordable target found — skipped.');
  } else {
    const before = game.mySquad().length;
    let res = game.bidFor(target.p.id, { fee: Math.round(target.price * 0.5) });
    check(res.verdict !== 'accept', 'a 50% lowball bid was accepted');

    // Meet the asking price, then settle personal terms generously.
    res = game.bidFor(target.p.id, { fee: Math.round(target.price * 1.05) });
    check(res.verdict === 'accept',
      `full-price bid was ${res.verdict}, not accepted (${res.message})`);

    if (res.verdict === 'accept') {
      const demand = res.negotiation.demand;
      let signed = false;
      for (let attempt = 0; attempt < 3 && !signed; attempt++) {
        const out = game.offerTerms(target.p.id, {
          wage: Math.round(demand.wage * 1.4), years: demand.years, release: 0,
        });
        signed = out.ok;
      }
      check(signed, `${target.p.name} refused terms at 140% of his demand three times`);
      if (signed) {
        const after = game.mySquad();
        check(after.length === before + 1, 'squad size did not grow after a signing');
        check(after.some((p) => p.id === target.p.id), 'the signing is not in the squad');
        check(game.myClubState().budget < budget, 'the fee was not deducted');
        console.log(`\nTransfer test: signed ${target.p.name} (${target.p.ovr}) for `
          + `€${(res.negotiation.agreedFee / 1e6).toFixed(1)}m — squad ${before} → ${after.length}, `
          + `budget €${(budget / 1e6).toFixed(0)}m → €${(game.myClubState().budget / 1e6).toFixed(0)}m`);
      }
    }
  }
}

// Save round-trip: the thing that silently loses a career if it breaks.
const json = JSON.stringify(game.save);
const reloaded = new Game(data, JSON.parse(json));
check(reloaded.mySquad().length === game.mySquad().length, 'squad differs after a save reload');
check(reloaded.day === game.day, 'day differs after a save reload');
console.log(`\nSave round-trip: ${(json.length / 1024).toFixed(0)} KB, `
          + `${reloaded.mySquad().length} players restored`);

if (problems.length) {
  console.log(`\n${problems.length} PROBLEM(S):`);
  for (const p of [...new Set(problems)].slice(0, 20)) console.log('  ✗ ' + p);
  process.exit(1);
}
console.log('\nAll season invariants hold.');

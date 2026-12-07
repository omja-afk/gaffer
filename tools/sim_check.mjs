/* Calibration harness for the match engine.
 *
 *   node tools/sim_check.mjs [edition] [matches]
 *
 * Plays a large number of fixtures between real squads and prints the rates that
 * decide whether the simulation feels like football. The targets in the header of
 * src/game/match.js are what these numbers are checked against.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { makeRng, clamp } = await import(path.join(ROOT, 'src/core/rng.js'));
const { autoPickXI, autoPickBench, defaultTactics, bestFormationFor, FORMATIONS } =
  await import(path.join(ROOT, 'src/game/tactics.js'));
const { makeSide, createMatch } = await import(path.join(ROOT, 'src/game/match.js'));

const edition = process.argv[2] || 'fc27';
const N = Number(process.argv[3] || 2000);

const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', edition, f), 'utf8'));
const meta = read('meta.json');
const { clubs } = read('clubs.json');
const praw = read('players.json');

const players = praw.rows.map((row) => {
  const p = {};
  praw.fields.forEach((f, i) => { p[f] = row[i]; });
  p.foot = p.foot === 'L' ? 'Left' : 'Right';
  return p;
});

const byClub = new Map();
for (const p of players) {
  if (!byClub.has(p.clubId)) byClub.set(p.clubId, []);
  byClub.get(p.clubId).push(p);
}
for (const arr of byClub.values()) arr.sort((a, b) => b.ovr - a.ovr);

// Use one real top division so the strength spread is realistic.
const league = meta.leagues.find((l) => l.playable && l.size >= 18);
const pool = clubs.filter((c) => c.league === league.name);
console.log(`Edition ${edition} — ${league.name}, ${pool.length} clubs, ${N} matches\n`);

const setups = new Map();
for (const c of pool) {
  const squad = (byClub.get(c.id) || []).map((p) => ({ ...p, condition: 1 }));
  const formation = bestFormationFor(squad.slice(0, 24));
  const t = defaultTactics(formation);
  t.lineup = autoPickXI(squad, formation);
  t.bench = autoPickBench(squad, t.lineup);
  setups.set(c.id, { squad, t });
}

const build = (c, isHome) => {
  const { squad, t } = setups.get(c.id);
  const find = (id) => squad.find((p) => p.id === id);
  const xi = t.lineup.map((id, i) => ({
    player: find(id), slot: FORMATIONS[t.formation].slots[i][0], condition: 1,
  })).filter((e) => e.player);
  const bench = t.bench.map((id) => ({ player: find(id), slot: find(id)?.pos, condition: 1 }))
    .filter((e) => e.player);
  return makeSide(c, xi, bench, t, { morale: 0.5 });
};

const rng = makeRng(20261206);
const agg = {
  games: 0, goals: 0, hw: 0, d: 0, aw: 0, hg: 0, ag: 0,
  shots: 0, onTarget: 0, yellow: 0, red: 0, fouls: 0, corners: 0, xg: 0,
  cleanSheets: 0, over25: 0, nilnil: 0,
};
const scoreline = new Map();
const ratings = [];
const scorers = new Map();

for (let i = 0; i < N; i++) {
  const hi = Math.floor(rng() * pool.length);
  let ai = Math.floor(rng() * pool.length);
  if (ai === hi) ai = (ai + 1) % pool.length;

  const m = createMatch({ home: build(pool[hi], true), away: build(pool[ai], false), rng });
  const r = m.runToEnd();

  agg.games++;
  agg.hg += r.homeGoals; agg.ag += r.awayGoals;
  agg.goals += r.homeGoals + r.awayGoals;
  if (r.homeGoals > r.awayGoals) agg.hw++;
  else if (r.homeGoals === r.awayGoals) agg.d++;
  else agg.aw++;
  if (r.homeGoals + r.awayGoals > 2.5) agg.over25++;
  if (r.homeGoals + r.awayGoals === 0) agg.nilnil++;
  if (r.homeGoals === 0 || r.awayGoals === 0) agg.cleanSheets++;

  for (const s of [r.stats.home, r.stats.away]) {
    agg.shots += s.shots; agg.onTarget += s.onTarget; agg.yellow += s.yellow;
    agg.red += s.red; agg.fouls += s.fouls; agg.corners += s.corners; agg.xg += s.xg;
  }
  const key = `${r.homeGoals}-${r.awayGoals}`;
  scoreline.set(key, (scoreline.get(key) || 0) + 1);

  for (const side of ['home', 'away']) {
    for (const p of r.players[side]) {
      if (p.minutes > 60) ratings.push(p.rating);
      if (p.goals) scorers.set(p.id, (scorers.get(p.id) || 0) + p.goals);
    }
  }
}

const g = agg.games;
const per = (v) => (v / g).toFixed(2);
const perTeam = (v) => (v / g / 2).toFixed(2);
const pc = (v) => `${((v / g) * 100).toFixed(1)}%`;

const row = (label, got, target) => {
  const ok = target ? (Math.abs(parseFloat(got) - target[0]) <= target[1] ? ' ok ' : ' OFF') : '    ';
  if (N >= 1000 && ok === ' OFF') process.exitCode=1;
  const want = target ? `target ${target[0]} ±${target[1]}` : '';
  console.log(`  ${ok}  ${label.padEnd(22)} ${String(got).padStart(7)}   ${want}`);
};

console.log('Per match');
row('goals', per(agg.goals), [2.70, 0.35]);
row('home goals', per(agg.hg), [1.55, 0.3]);
row('away goals', per(agg.ag), [1.15, 0.3]);
row('shots / team', perTeam(agg.shots), [12.5, 2.5]);
row('on target / team', perTeam(agg.onTarget), [4.6, 1.2]);
row('xG / team', perTeam(agg.xg), [1.35, 0.4]);
row('corners / team', perTeam(agg.corners), [5.0, 2.0]);
row('fouls / team', perTeam(agg.fouls), [11.0, 3.0]);
row('yellows', per(agg.yellow), [3.6, 1.0]);
row('reds', per(agg.red), [0.12, 0.12]);

console.log('\nOutcomes');
row('home win', pc(agg.hw), [45, 6]);
row('draw', pc(agg.d), [25, 5]);
row('away win', pc(agg.aw), [30, 6]);
row('over 2.5', pc(agg.over25), [50, 9]);
row('0-0', pc(agg.nilnil), [7.5, 4]);
row('a clean sheet', pc(agg.cleanSheets), [50, 10]);

ratings.sort((a, b) => a - b);
const q = (p) => ratings[Math.floor(p * (ratings.length - 1))].toFixed(1);
console.log('\nPlayer ratings (60+ minutes)');
console.log(`       p10 ${q(0.1)}   median ${q(0.5)}   p90 ${q(0.9)}   max ${q(1)}`
          + `   mean ${(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)}`);

console.log('\nMost common scorelines');
const top = [...scoreline.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
console.log('  ' + top.map(([k, v]) => `${k} (${((v / g) * 100).toFixed(1)}%)`).join('   '));

const byId = new Map(players.map((p) => [p.id, p]));
const topScorers = [...scorers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
const gamesPerClub = (N * 2) / pool.length;
console.log(`\nTop scorers (scaled to a 38-game season, ~${gamesPerClub.toFixed(0)} played)`);
for (const [id, n] of topScorers) {
  const p = byId.get(id);
  console.log(`  ${String(Math.round(n / gamesPerClub * 38)).padStart(3)} goals  `
            + `${p.name.padEnd(22)} ${p.ovr}  ${p.pos}`);
}

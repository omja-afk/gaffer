/* Does any of it actually matter?
 *
 *   node tools/tactics_check.mjs [edition] [reps]
 *
 * Every lever the game puts in front of a manager is pulled here over a few
 * thousand repetitions of the same fixture, and the effect is printed. A lever
 * that moves nothing is a lie on the screen, so each one is held against a
 * minimum swing and the run fails if it does not clear it.
 *
 * It is the answer to "do ratings and tactics do anything", and it is meant to
 * be read, not just passed.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k), clear: () => store.clear(),
};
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
const { makeSide, createMatch } = await imp('src/game/match.js');
const {
  MENTALITIES, PRESSING, BUILD_UP, WIDTH, FORMATIONS, autoPickXI, autoPickBench,
  defaultTactics, shapeOf, fitRating,
} = await imp('src/game/tactics.js');
const { ROLES_FOR, roleById, roleBonus } = await imp('src/game/roles.js');
const { makeRng } = await imp('src/core/rng.js');

const edition = process.argv[2] || 'fc27';
const REPS = Number(process.argv[3] || 400);

const data = await loadEdition(edition);
const home = data.clubs.find((c) => /liverpool/i.test(c.name)) || data.clubs[0];
const away = data.clubs.find((c) => /everton|aston villa|sevilla/i.test(c.name))
          || data.clubs[1];

const game = Game.create(data, {
  clubId: home.id, managerName: 'Test', nationality: '—', difficulty: 'normal', seed:2707,
});

const problems = [];
const need = (cond, msg) => { if (!cond) problems.push(msg); };

/* ------------------------------------------------------------- the rig */

/** Play one fixture `reps` times and average what came of it. */
function run(label, { tweakHome, xi } = {}, reps = REPS) {
  let gf = 0, ga = 0, w = 0, d = 0, l = 0, shots = 0, poss = 0;
  for (let i = 0; i < reps; i++) {
    const rng = makeRng(90210 + i);
    const h = game.buildSide(home.id, true);
    const a = game.buildSide(away.id, false);
    if (xi) xi(h);
    if (tweakHome) tweakHome(h.tactics);
    // The side is built from the tactics, so anything changed above has to be
    // folded back in before kick-off.
    const rebuilt = makeSide(h.club, h.onPitch.map((p) => ({
      player: p.player, slot: p.slot, index: p.index, condition: p.condition ?? 1,
    })), h.bench, h.tactics, { morale: h.morale, isUser: false, autoSub: true });
    const m = createMatch({ home: rebuilt, away: a, rng, competition: 'League' });
    const res = m.runToEnd();
    gf += res.homeGoals; ga += res.awayGoals;
    shots += res.stats.home.shots;
    poss += res.stats.home.possession || 50;
    if (res.homeGoals > res.awayGoals) w++;
    else if (res.homeGoals === res.awayGoals) d++; else l++;
  }
  return {
    label, gf: gf / reps, ga: ga / reps, shots: shots / reps,
    poss: poss / reps, win: (w / reps) * 100, draw: (d / reps) * 100, loss: (l / reps) * 100,
  };
}

const row = (r) => `  ${r.label.padEnd(22)} ${r.gf.toFixed(2)}–${r.ga.toFixed(2)}`
  + `   win ${r.win.toFixed(0).padStart(3)}%   shots ${r.shots.toFixed(1).padStart(5)}`;

const spread = (rows, pick) => Math.max(...rows.map(pick)) - Math.min(...rows.map(pick));

console.log(`${data.edition.label} — ${home.name} v ${away.name}, `
          + `${REPS} runs per setting\n`);

/* --------------------------------------------------------- 1. mentality */

console.log('Mentality');
const ment = MENTALITIES.map((o) => run(o.name, { tweakHome: (t) => { t.mentality = o.id; } }));
ment.forEach((r) => console.log(row(r)));
const mentAtt = spread(ment, (r) => r.gf);
const mentDef = spread(ment, (r) => r.ga);
console.log(`  → ${mentAtt.toFixed(2)} goals scored between the extremes, `
          + `${mentDef.toFixed(2)} conceded\n`);
need(mentAtt > 0.25, `mentality barely changes what you score (${mentAtt.toFixed(2)})`);
need(mentDef > 0.25, `mentality barely changes what you concede (${mentDef.toFixed(2)})`);

/* ---------------------------------------------------- 2. build-up style */

console.log('Build-up style');
const bu = BUILD_UP.map((o) => run(o.name, { tweakHome: (t) => { t.tempo = o.id; } }));
bu.forEach((r) => console.log(row(r)));
const buShots = spread(bu, (r) => r.shots);
console.log(`  → ${buShots.toFixed(1)} shots between the extremes\n`);
need(buShots > 0.8, `build-up style barely changes the shot count (${buShots.toFixed(1)})`);

/* ----------------------------------------------- 3. defensive approach */

console.log('Defensive approach');
const press = PRESSING.map((o) => run(o.name, { tweakHome: (t) => { t.pressing = o.id; } }));
press.forEach((r) => console.log(row(r)));
const prGa = spread(press, (r) => r.ga);
console.log(`  → ${prGa.toFixed(2)} goals conceded between the extremes\n`);
need(prGa > 0.15, `the defensive approach barely changes what you concede (${prGa.toFixed(2)})`);

/* ------------------------------------------------------------ 4. width */

console.log('Width');
const wid = WIDTH.map((o) => run(o.name, { tweakHome: (t) => { t.width = o.id; } }));
wid.forEach((r) => console.log(row(r)));
const widGa = spread(wid, (r) => r.ga);
console.log(`  → ${widGa.toFixed(2)} goals conceded between narrow and wide\n`);
need(widGa > 0.12, `width barely changes anything (${widGa.toFixed(2)} goals)`);

/* ------------------------------------------------------- 5. the players */

console.log('Ratings');
const squad = game.mySquad();
const best = run('Best eleven', {});
const worstXi = (h) => {
  // The eleven the manager would never pick: lowest-rated fit men available.
  const slots = shapeOf(h.tactics);
  const pool = squad.slice().sort((a, b) => a.ovr - b.ovr);
  const used = new Set();
  h.onPitch = slots.map((sl, i) => {
    const p = pool.find((q) => !used.has(q.id) && (sl[0] === 'GK') === (q.pos === 'GK'))
           || pool.find((q) => !used.has(q.id));
    used.add(p.id);
    return { player: p, slot: sl[0], index: i, condition: 1 };
  });
};
const worst = run('Worst eleven', { xi: worstXi });
[best, worst].forEach((r) => console.log(row(r)));
const ratingSwing = (best.gf - best.ga) - (worst.gf - worst.ga);
console.log(`  → ${ratingSwing.toFixed(2)} goals of difference between the best `
          + `and worst elevens the same squad can field\n`);
need(ratingSwing > 1.0, `who you pick barely matters (${ratingSwing.toFixed(2)} goals)`);

/* --------------------------------------------------------- 6. the roles */

console.log('Roles');
const pickRoles = (how) => (t) => {
  const slots = shapeOf(t);
  t.roles = slots.map((sl, i) => {
    const legal = (ROLES_FOR[sl[0]] || ROLES_FOR.CM).map(roleById);
    const p = game.mySquad().find((q) => q.id === t.lineup[i]);
    if (!p) return { role: legal[0].id, focus: 'balanced' };
    const scored = legal.map((r) => ({ r, v: roleBonus(p, r.id, sl[0]) }))
      .sort((a, b) => (how === 'best' ? b.v - a.v : a.v - b.v));
    const r = scored[0].r;
    return { role: r.id, focus: r.focuses.includes('balanced') ? 'balanced' : r.focuses[0] };
  });
};
const bestRoles = run('Best-suited roles', { tweakHome: pickRoles('best') });
const worstRoles = run('Worst-suited roles', { tweakHome: pickRoles('worst') });
[bestRoles, worstRoles].forEach((r) => console.log(row(r)));
const roleSwing = (bestRoles.gf - bestRoles.ga) - (worstRoles.gf - worstRoles.ga);
console.log(`  → ${roleSwing.toFixed(2)} goals of difference from the roles alone\n`);
need(Math.abs(roleSwing) > 0.12, `roles barely matter (${roleSwing.toFixed(2)} goals)`);

/* ------------------------------------------------------------- verdict */

if (problems.length) {
  console.log(`${problems.length} PROBLEM(S):`);
  for (const p of problems) console.log('  ✗ ' + p);
  process.exit(1);
}
console.log(`PASSED — every lever moves the game.`);

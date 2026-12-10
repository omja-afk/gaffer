/* Squad depth and the scouting pool over several seasons.
 *
 * Plays a short career headlessly in each edition and, every day, holds every
 * club in the division to its minimum natural cover (DEPTH_GROUPS in
 * transfers.js: two goalkeepers, three centre-backs, two full-backs, three
 * central midfielders, three forwards or wingers). Headcount alone was never
 * the problem: a club can field twenty-four players and no keeper.
 *
 * After each rollover it also checks what the transfer and loan searches can
 * see: nobody who has retired or lost his live state, and every generated
 * player (AI academy graduates, regens) at another club.
 *
 *   node tools/squad_depth_check.mjs [edition club seasons seed]
 *   (no arguments: fc27 arsenal and fifa18 realmadrid, 3 seasons, seed 31337)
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
const { DEPTH_GROUPS, depthCounts } = await imp('src/game/transfers.js');
const { scoutablePlayers, searchTransfers, searchLoans, isGone } = await imp('src/game/market.js');
const { loanEligibility } = await imp('src/game/deals.js');

const runs = process.argv[2]
  ? [[process.argv[2], process.argv[3] || 'arsenal', +(process.argv[4] || 3), +(process.argv[5] || 31337)]]
  : [['fc27', 'arsenal', 3, 31337], ['fifa18', 'realmadrid', 3, 31337]];

let fails = 0, checks = 0;
const ok = (label, cond, detail = '') => {
  checks++;
  if (!cond) fails++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
};

for (const [edition, clubQuery, SEASONS, seed] of runs) {
  const data = await loadEdition(edition);
  const club = data.clubs.find((c) => c.id.toLowerCase().includes(clubQuery))
            || data.clubs.find((c) => c.name.toLowerCase().includes(clubQuery));
  const game = Game.create(data, { clubId: club.id, managerName: 'Depth', nationality: '—',
                                   difficulty: 'normal', seed });
  const s = game.save;
  const name = (cid) => data.clubById.get(cid)?.name || cid;
  console.log(`\n${data.edition?.label || edition} — ${club.name}, ${SEASONS} seasons, seed ${seed}`);

  // Every day is a checkpoint; a breach is counted once per club, group and season phase.
  const breaches = new Map();
  const lows = Object.fromEntries(DEPTH_GROUPS.map((g) => [g.id, Infinity]));
  let checkpoints = 0;
  const inspect = (phase) => {
    checkpoints++;
    for (const cid of s.leagueClubs) {
      const counts = depthCounts(game.roster(cid).map((p) => p.pos));
      for (const g of DEPTH_GROUPS) {
        lows[g.id] = Math.min(lows[g.id], counts[g.id]);
        if (counts[g.id] < g.min) {
          const key = `${phase} · ${name(cid)} · ${g.id} ${counts[g.id]}/${g.min}`;
          breaches.set(key, (breaches.get(key) || 0) + 1);
        }
      }
    }
  };

  const searchTimes = [];
  const scoutPool = (label) => {
    const pool = scoutablePlayers(game);
    const ids = new Set(pool.map((x) => x.base.id));
    const retired = (s.retired || []).filter((id) => data.byId.has(id));
    ok(`${label}: no retired player is scoutable`, !(s.retired || []).some((id) => ids.has(id)),
       `${retired.length} edition players retired so far`);
    const ghosts = pool.filter((x) => !x.ps && s.clubs[x.base.clubId]);
    ok(`${label}: nobody at a simulated club without a live state`, !ghosts.length,
       ghosts.slice(0, 3).map((x) => x.base.name).join(', '));
    // A retiree looked up by name, with every filter opened up, is not there.
    const probe = retired.map((id) => data.byId.get(id)).find((b) => b.ovr >= 40);
    if (probe) {
      const hits = searchTransfers(game, { text: probe.name, minOvr: 0, maxAge: 99 });
      ok(`${label}: a name search for ${probe.name} (retired) finds nothing of him`,
         !hits.some((p) => p.id === probe.id) && isGone(game, probe));
    }

    const generated = (s.youthPlayers || []).filter((b) => {
      const ps = s.states[b.id];
      return ps?.clubId && ps.clubId !== s.manager.clubId && data.clubById.has(ps.clubId);
    });
    const missing = generated.filter((b) => !ids.has(b.id));
    ok(`${label}: every generated player at another club is scoutable`,
       generated.length > 0 && !missing.length,
       `${generated.length} generated, ${missing.length} missing`);
    const sample = generated.slice().sort((a, b) => s.states[b.id].ovr - s.states[a.id].ovr)[0];
    if (sample) {
      const hits = searchTransfers(game, { text: sample.name, minOvr: 0, maxAge: 99 });
      ok(`${label}: transfer search finds ${sample.name} (generated, ${name(s.states[sample.id].clubId)})`,
         hits.some((p) => p.id === sample.id));
    }
    // A generated youngster the loan model would lend shows up in loan search.
    const lendable = generated.find((b) => {
      const ps = s.states[b.id];
      if (ps.age > 24 || ps.ovr < 58) return false;
      const order = game.roster(ps.clubId).map((p) => p.id);
      const idx = order.indexOf(b.id);
      const rank = order.length && idx >= 0 ? 1 - idx / order.length : 0.5;
      return loanEligibility(ps, rank, data.clubById.get(ps.clubId)?.rep ?? 60).ok;
    });
    if (lendable) {
      const { rows } = searchLoans(game, { text: lendable.name, maxAge: 24 });
      ok(`${label}: loan search finds ${lendable.name} (generated)`, rows.some((p) => p.id === lendable.id));
    }

    // Speed: the default transfer search and the default loan search.
    const t0 = performance.now();
    const listed = searchTransfers(game, {});
    const t1 = performance.now();
    const off = listed.filter((p) => p.price !== game.priceFor(p.id, s.manager.clubId));
    ok(`${label}: search prices match the asking price`, listed.length && !off.length,
       `${listed.length} listed, ${off.length} differ`);
    searchLoans(game, {});
    const t2 = performance.now();
    searchTimes.push([label, t1 - t0, t2 - t1, pool.length]);
  };

  inspect('opening');
  for (let n = 0; n < SEASONS; n++) {
    let guard = 0, ended = false;
    while (guard++ < 3000) {
      const out = game.advance();
      inspect(`${game.seasonLabel} in season`);
      if (out.seasonEnd) { ended = true; break; }
      if (out.match) { game.autoSelect(); game.instantSimPendingMatch(); }
      if (s.sacked) game.takeRescueJob(game.rescueJobs()[0].club.id);
    }
    ok(`${game.seasonLabel} finished`, ended);
    game.startNextSeason();
    inspect(`${game.seasonLabel} opening`);
    scoutPool(game.seasonLabel);
  }

  const squads = s.leagueClubs.map((cid) => game.roster(cid).length);
  console.log(`  squad health: ${checkpoints} checkpoints × ${s.leagueClubs.length} clubs · `
    + `lowest cover ${DEPTH_GROUPS.map((g) => `${g.id} ${lows[g.id]}`).join(', ')} · `
    + `squads ${Math.min(...squads)}–${Math.max(...squads)}`);
  for (const [label, transfer, loan, size] of searchTimes) {
    console.log(`  search ${label}: transfer ${transfer.toFixed(0)}ms, loans ${loan.toFixed(0)}ms over ${size} players`);
  }
  for (const [key, days] of [...breaches].slice(0, 12)) console.log(`    ${key} (${days} days)`);
  ok('every club kept its minimum cover at every checkpoint', !breaches.size,
     `${breaches.size} club/group/phase breaches`);
}

console.log(`\n${fails ? 'FAILED' : 'PASSED'} — ${checks - fails}/${checks} checks`);
process.exit(fails ? 1 : 0);

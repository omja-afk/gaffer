/* Asserts the league calendar is a real one, across every playable league size.
 *
 * This exists because the first version looked correct and was not: venues were
 * derived from the circle method's slot index, a club advances one slot a round,
 * so the parity came out identical every round and clubs played their first
 * eighteen matches at home. Balance alone would not have caught it — 19 home and
 * 19 away was already true. The ordering is what was wrong, so the ordering is
 * what this measures.
 *
 *   node tools/fixture_check.mjs
 */

import { buildFixtures } from '../src/game/season.js';
import { makeRng } from '../src/core/rng.js';

const SIZES = [10, 14, 18, 20, 21, 24];
const SEEDS = 40;
const MAX_RUN = 4;              // real leagues sit at 2–3; 4 is the tolerance

let violations = 0;
let worstRun = 0;
let clubSeasons = 0;
const fail = (msg) => { violations++; if (violations <= 10) console.log(`  FAIL ${msg}`); };

for (const size of SIZES) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const ids = Array.from({ length: size }, (_, i) => `c${i}`);
    const rounds = buildFixtures(ids, makeRng(seed));
    const venues = new Map(ids.map((i) => [i, []]));
    const opponents = new Map(ids.map((i) => [i, new Map()]));

    for (const round of rounds) {
      const seen = new Set();
      for (const f of round) {
        if (seen.has(f.home) || seen.has(f.away)) fail(`${size}/${seed}: a club plays twice in one round`);
        seen.add(f.home); seen.add(f.away);
        venues.get(f.home).push('H');
        venues.get(f.away).push('A');
        const m = opponents.get(f.home);
        m.set(f.away, (m.get(f.away) || 0) + 1);
      }
    }

    for (const id of ids) {
      clubSeasons++;
      const seq = venues.get(id).join('');
      const home = (seq.match(/H/g) || []).length;
      const away = (seq.match(/A/g) || []).length;
      const run = Math.max(...(seq.match(/(.)\1*/g) || ['']).map((r) => r.length));
      worstRun = Math.max(worstRun, run);

      if (home + away !== (size - 1) * 2) fail(`${size}/${seed} ${id}: played ${home + away}`);
      if (home !== away) fail(`${size}/${seed} ${id}: ${home}H ${away}A`);
      if (run > MAX_RUN) fail(`${size}/${seed} ${id}: run of ${run} — ${seq}`);

      // Everyone else, home and away, exactly once each.
      const faced = opponents.get(id);
      const all = ids.filter((o) => o !== id);
      if (faced.size !== all.length) fail(`${size}/${seed} ${id}: hosted ${faced.size} of ${all.length}`);
      for (const [, times] of faced) {
        if (times !== 1) fail(`${size}/${seed} ${id}: hosted an opponent ${times} times`);
      }
    }
  }
}

console.log(`${clubSeasons} club-seasons across ${SIZES.join(', ')}-club leagues`);
console.log(`longest run at one venue: ${worstRun} (limit ${MAX_RUN})`);
console.log(violations ? `FAILED — ${violations} violations` : 'PASSED — fixtures balanced and alternating');
process.exit(violations ? 1 : 0);

/* Loan wage splits reach the ledger.
 *
 * The wage screen has always shown a loanee at his agreed share, but payroll
 * charged the borrowing club his full wage and the parent club nothing. This
 * runs payroll on a real save with three loans in place and checks every club's
 * cash moves by exactly its own share:
 *   - a loan in (Arsenal borrow M. Penders from Chelsea at 70% of his wage),
 *   - a loan out (one of ours to an AI club at 60%),
 *   - a loan between two AI clubs (40%),
 * and that the borrower's and parent's shares add up to the contracted wage.
 *
 *   node tools/loan_wage_check.mjs [edition] [club]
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
const { Game, loanWageSplit } = await imp('src/game/world.js');

const edition = process.argv[2] || 'fc27';
const clubQuery = (process.argv[3] || 'arsenal').toLowerCase();
const data = await loadEdition(edition);
const club = data.clubs.find((c) => c.id.toLowerCase().includes(clubQuery))
          || data.clubs.find((c) => c.name.toLowerCase().includes(clubQuery));
const game = Game.create(data, { clubId: club.id, managerName: 'Test', difficulty: 'normal', seed: 31337 });
const s = game.save;
const me = s.manager.clubId;

let fails = 0, checks = 0;
const ok = (label, cond, detail = '') => {
  checks++;
  if (!cond) fails++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
};
const eur = (v) => `€${Math.round(v).toLocaleString('en-GB')}`;

console.log(`${data.edition.label} — ${club.name}\n`);

/* Put a loan in place the way deals.js does: the borrower's roster holds him,
   the loan names the parent and the borrower's agreed weekly share. */
function lend(playerId, parentId, borrowerId, share, wage) {
  const ps = game.state(playerId) || game.adoptPlayer(playerId);
  if (wage != null) ps.contract.wage = wage;
  if (ps.clubId !== parentId) game.movePlayer(playerId, parentId);
  game.movePlayer(playerId, borrowerId);
  ps.loan = { parentClubId: parentId, wageShare: share, untilSeason: s.seasonNo, buyOption: 0 };
  ps.loanWage = Math.round(ps.contract.wage * share);
  return ps;
}

/* 1. The QA case: Arsenal borrow Penders from Chelsea, covering 70% of €75,000. */
const chelsea = data.clubs.find((c) => c.name === 'Chelsea' && s.clubs[c.id]);
const pendersBase = data.players.find((p) => /Penders/.test(p.name));
const loanIn = pendersBase && chelsea
  ? pendersBase
  : game.roster(Object.keys(s.clubs).find((c) => c !== me && game.roster(c).length > 20))[0];
const parentIn = chelsea?.id ?? game.state(loanIn.id).clubId;
const psIn = lend(loanIn.id, parentIn, me, 0.7, 75_000);

/* 2. A loan out: one of our reserves to an AI club at 60%. */
const reserves = game.mySquad().filter((p) => !p.live.loan).sort((a, b) => a.ovr - b.ovr);
const reserve = reserves.find((p) => p.live.contract.wage >= 10_000) || reserves[0];
const aiClubs = Object.keys(s.clubs).filter((c) => c !== me && c !== parentIn && s.rosters[c]?.length > 18);
const outTo = aiClubs[0];
const psOut = lend(reserve.id, me, outTo, 0.6);

/* 3. Between two AI clubs, nothing to do with us: 40%. */
const aiParent = aiClubs[1], aiBorrower = aiClubs[2];
const aiPlayer = game.roster(aiParent).sort((a, b) => b.live.contract.wage - a.live.contract.wage)[3];
const psAi = lend(aiPlayer.id, aiParent, aiBorrower, 0.4);

console.log('the split itself');
for (const [label, ps] of [['loan in', psIn], ['loan out', psOut], ['AI to AI', psAi]]) {
  const { borrower, parent } = loanWageSplit(ps);
  ok(`${label}: shares add up to the contract`, borrower + parent === ps.contract.wage,
     `${eur(borrower)} + ${eur(parent)} = ${eur(ps.contract.wage)}`);
}
ok('Penders costs Arsenal €52,500 on the wage screen', game.weeklyWage(loanIn.id) === 52_500,
   eur(game.weeklyWage(loanIn.id)));
ok('our loanee out still costs us the 40% we kept',
   game.weeklyWage(reserve.id) === psOut.contract.wage - psOut.loanWage, eur(game.weeklyWage(reserve.id)));

/* What payroll should do, worked out independently of payWages: each club pays
   its own players in full, a borrower pays its agreed share, and a parent pays
   the remainder of every player it has out on loan. */
const income = (cid) => {
  const c = data.clubById.get(cid);
  return Math.round(c.capacity * 34 + c.rep * 9000);
};
const expected = {};
for (const cid in s.clubs) expected[cid] = income(cid);
for (const cid in s.clubs) {
  for (const id of s.rosters[cid] || []) {
    const ps = s.states[id];
    if (!ps) continue;
    if (!ps.loan) { expected[cid] -= ps.contract.wage; continue; }
    expected[cid] -= ps.loanWage;
    if (expected[ps.loan.parentClubId] != null) {
      expected[ps.loan.parentClubId] -= ps.contract.wage - ps.loanWage;
    }
  }
}

console.log('\npayroll');
const before = Object.fromEntries(Object.keys(s.clubs).map((c) => [c, s.clubs[c].balance]));
game.payWages();
const delta = (cid) => s.clubs[cid].balance - before[cid];
const name = (cid) => data.clubById.get(cid)?.name;

const wrong = Object.keys(s.clubs).filter((c) => delta(c) !== expected[c]);
ok('every club is charged exactly its own wages', !wrong.length,
   wrong.slice(0, 3).map((c) => `${name(c)} ${eur(delta(c))} vs ${eur(expected[c])}`).join('; '));

// Same payroll with the loans undone, to read off what each loan cost each club.
const plain = structuredClone(s);
for (const ps of [psIn, psOut, psAi]) {
  const st = plain.states[ps.id];
  plain.rosters[st.clubId] = plain.rosters[st.clubId].filter((x) => +x !== +ps.id);
  plain.rosters[st.loan.parentClubId].push(ps.id);
  st.clubId = st.loan.parentClubId;
  delete st.loan; st.loanWage = null;
}
const alt = new Game(data, plain);
const altBefore = Object.fromEntries(Object.keys(plain.clubs).map((c) => [c, plain.clubs[c].balance]));
alt.payWages();
const altDelta = (cid) => plain.clubs[cid].balance - altBefore[cid];
// Positive = the loan cost this club that much more than keeping the player would.
const loanCost = (cid) => altDelta(cid) - delta(cid);

ok(`${club.name} pay ${eur(psIn.loanWage)} for ${loanIn.name}, not ${eur(psIn.contract.wage)}`,
   loanCost(me) === psIn.loanWage - psOut.loanWage,
   `net of the ${eur(psOut.loanWage)} saved on our loanee out: ${eur(loanCost(me))}`);
ok(`${name(parentIn)} pay the other ${eur(psIn.contract.wage - psIn.loanWage)}`,
   -loanCost(parentIn) === psIn.loanWage,
   `${name(parentIn)} saved ${eur(-loanCost(parentIn))}`);
ok(`${name(outTo)} pay their ${eur(psOut.loanWage)} share of our loanee`,
   loanCost(outTo) === psOut.loanWage, eur(loanCost(outTo)));
ok(`AI to AI: ${name(aiBorrower)} pay ${eur(psAi.loanWage)}`,
   loanCost(aiBorrower) === psAi.loanWage, eur(loanCost(aiBorrower)));
ok(`AI to AI: ${name(aiParent)} still pay ${eur(psAi.contract.wage - psAi.loanWage)}`,
   -loanCost(aiParent) === psAi.loanWage, `saved ${eur(-loanCost(aiParent))}`);
const total = Object.keys(s.clubs).reduce((a, c) => a + delta(c), 0);
const altTotal = Object.keys(plain.clubs).reduce((a, c) => a + altDelta(c), 0);
ok('loans move wages between clubs, never create or lose any', total === altTotal,
   `${eur(total)} vs ${eur(altTotal)}`);

console.log(`\n${checks - fails}/${checks} checks passed`);
if (fails) process.exit(1);

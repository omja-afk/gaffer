/* Drives loans, renewals and counter-offers on a real save.
 *
 * These are the paths that move a player between clubs or rewrite a contract, so
 * the thing worth asserting is not the wording but the bookkeeping: that a
 * loanee lands on exactly one roster, costs only his agreed wage share, and goes
 * home at the end of the season; that a renewal actually replaces the contract;
 * and that haggling over an incoming bid either improves it or loses it, never
 * silently both.
 *
 *   node tools/deals_check.mjs [edition] [club]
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
  checks++;
  if (!cond) fails++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
};
const rosterCount = (id) => Object.values(game.save.rosters)
  .filter((r) => r.some((x) => +x === +id)).length;

console.log(`${data.edition.label} — ${club.name}\n`);

/* ---------------------------------------------------------------- loans */
console.log('loans');
const me = game.save.manager.clubId;

// A club's best player should never be lendable.
const rivalClub = data.clubs.find((c) => c.id !== me && (c.rep ?? 0) > 70);
const theirBest = game.roster(rivalClub.id).slice().sort((a, b) => b.ovr - a.ovr)[0];
const starVerdict = game.loanVerdict(theirBest.id, { wageShare: 1 });
ok('a club will not lend its best player at any wage share', !starVerdict.ok,
   `→ "${starVerdict.message.slice(0, 70)}"`);

// Find somebody who genuinely is lendable.
let loanee = null;
for (const base of data.players) {
  const ps = game.state(base.id);
  const cid = ps?.clubId ?? base.clubId;
  if (!cid || cid === me) continue;
  const c = data.clubById.get(cid);
  const ovr = ps?.ovr ?? base.ovr;
  const age = ps?.age ?? base.age;
  if (age > 22 || ovr < 66 || ovr >= (c?.rep ?? 60)) continue;
  if (game.loanVerdict(base.id, { wageShare: 1 }).ok) { loanee = base; break; }
}
ok('somebody in the world is lendable', !!loanee, loanee ? loanee.name : '');

if (loanee) {
  const stingy = game.loanVerdict(loanee.id, { wageShare: 0 });
  ok('covering none of the wages is refused', !stingy.ok,
     `→ "${String(stingy.message).slice(0, 60)}"`);

  const parentId = game.state(loanee.id).clubId;
  const fullWage = game.state(loanee.id).contract.wage;
  const res = game.loanIn(loanee.id, { wageShare: 0.6, buyOption: true });
  ok('the loan completes', res.ok, res.message.slice(0, 70));
  ok('he is on exactly one roster', rosterCount(loanee.id) === 1,
     `rosters: ${rosterCount(loanee.id)}`);
  ok('that roster is ours', game.save.rosters[me].some((x) => +x === +loanee.id));
  ok('his state points at us', game.state(loanee.id).clubId === me);
  ok('we pay only the agreed share',
     game.weeklyWage(loanee.id) === Math.round(fullWage * 0.6),
     `${game.weeklyWage(loanee.id)} of ${fullWage}`);
  ok('an option to buy was agreed', game.state(loanee.id).loan.buyOption > 0,
     `€${(game.state(loanee.id).loan.buyOption / 1e6).toFixed(1)}m`);

  // He should go home when the season does.
  const before = game.save.seasonNo;
  let guard = 0;
  while (game.save.day <= game.calendar.seasonEnd && guard++ < 500) {
    if (game.save.pendingMatch) { game.save.pendingMatch = null; }
    const out = game.advance();
    if (out.seasonEnd) break;
  }
  game.startNextSeason();
  ok('the season rolled over', game.save.seasonNo === before + 1);
  ok('the loanee went home', game.state(loanee.id)?.clubId === parentId,
     `now at ${game.data.clubById.get(game.state(loanee.id)?.clubId)?.name || 'nobody'}`);
  ok('and is on one roster still', rosterCount(loanee.id) <= 1);
}

/* --------------------------------------------------------- loaning out */
console.log('\nloaning out');
{
  const squad = game.mySquad().filter((p) => !p.live.loan);
  // Somebody surplus: a young reserve rather than a starter.
  const spare = squad.slice().sort((a, b) => a.ovr - b.ovr)
    .find((p) => (p.live.age ?? 99) <= 23) || squad[squad.length - 1];
  const fullWage = spare.live.contract.wage;
  const squadBefore = game.mySquad().length;
  const billBefore = game.wageBill();

  const suitor = data.clubs.find((c) => c.id !== me && (c.rep ?? 0) > 60);
  game.save.loanOffersIn.push({
    id: 'loan-out-test', playerId: spare.id, fromClubId: suitor.id,
    wageShare: 0.6, day: game.save.day, expiresDay: game.save.day + 6,
  });

  const res = game.acceptLoanOut('loan-out-test');
  ok('the loan out completes', res.ok, res.message.slice(0, 70));
  ok('he is on exactly one roster', rosterCount(spare.id) === 1,
     `rosters: ${rosterCount(spare.id)}`);
  ok('that roster is theirs', game.state(spare.id).clubId === suitor.id);
  ok('he has left our squad', game.mySquad().length === squadBefore - 1);
  ok('we keep paying the share they did not take',
     game.weeklyWage(spare.id) === fullWage - Math.round(fullWage * 0.6),
     `we pay ${game.weeklyWage(spare.id)} of ${fullWage}`);
  ok('the wage bill still counts him',
     Math.abs(game.wageBill() - (billBefore - Math.round(fullWage * 0.6))) <= 1,
     `${billBefore} → ${game.wageBill()}`);
  ok('he is listed as out on loan',
     game.loanedOut().some((l) => l.id === spare.id));

  // Recall brings him straight back.
  const recall = game.recallLoan(spare.id);
  ok('recalling him works', recall.ok, recall.message.slice(0, 50));
  ok('and he is ours again', game.state(spare.id).clubId === me
     && rosterCount(spare.id) === 1);
  ok('full wage is ours again', game.weeklyWage(spare.id) === fullWage);

  // Send him out again and roll the season to prove he comes home.
  game.save.loanOffersIn.push({
    id: 'loan-out-test-2', playerId: spare.id, fromClubId: suitor.id,
    wageShare: 0.5, day: game.save.day, expiresDay: game.save.day + 6,
  });
  game.acceptLoanOut('loan-out-test-2');
  ok('out on loan again', game.state(spare.id).clubId === suitor.id);
  let guard = 0;
  while (game.save.day <= game.calendar.seasonEnd && guard++ < 500) {
    if (game.save.pendingMatch) game.save.pendingMatch = null;
    const out = game.advance();
    if (out.seasonEnd) break;
  }
  game.startNextSeason();
  ok('he came back in the summer', game.state(spare.id)?.clubId === me,
     `at ${game.data.clubById.get(game.state(spare.id)?.clubId)?.name || 'nobody'}`);
  ok('and is on one roster', rosterCount(spare.id) === 1);
  ok('with no loan left on his record', !game.state(spare.id).loan);
}

/* ------------------------------------------------------------ renewals */
console.log('\nrenewals');
const squad = game.mySquad();
const target = squad.slice().sort((a, b) =>
  (a.live.contract.years) - (b.live.contract.years))[0];
const info = game.renewalInfo(target.id);
ok('a renewal demand is produced', !!info?.demand?.wage,
   `${target.name} wants €${Math.round((info?.demand?.wage || 0) / 1000)}k`);

const mean = game.previewRenew(target.id, { wage: Math.round(info.demand.wage * 0.6), years: 2 });
const generous = game.previewRenew(target.id, { wage: Math.round(info.demand.wage * 1.5), years: 4 });
ok('paying more makes him likelier to sign', generous.probability > mean.probability,
   `${Math.round(mean.probability * 100)}% → ${Math.round(generous.probability * 100)}%`);

const oldWage = target.live.contract.wage;
let signed = null;
for (let i = 0; i < 6 && !signed; i++) {
  const r = game.renewContract(target.id, { wage: Math.round(info.demand.wage * 1.6), years: 4 });
  if (r.ok) signed = r;
}
ok('a generous offer eventually gets signed', !!signed, signed ? signed.message.slice(0, 60) : '');
if (signed) {
  ok('the contract was actually replaced',
     game.state(target.id).contract.years === 4
     && game.state(target.id).contract.wage !== oldWage,
     `${game.state(target.id).contract.years} yr @ €${Math.round(game.state(target.id).contract.wage / 1000)}k`);
}

/* ------------------------------------------------- bids for your players */
console.log('\nbids for your players');
const sellable = game.mySquad().find((p) => !p.live.loan);
game.save.offersIn.push({
  id: 'test-offer', playerId: sellable.id, fromClubId: rivalClub.id,
  fee: 10_000_000, ask: 20_000_000, wage: 50_000,
  day: game.save.day, expiresDay: game.save.day + 7,
});
const modest = game.counterBid('test-offer', 11_000_000);
ok('a modest counter is met or improved', modest.ok, modest.message.slice(0, 70));
const feeAfter = game.save.offersIn.find((o) => o.id === 'test-offer')?.fee;
ok('the offer on the table went up', feeAfter > 10_000_000,
   `€${(feeAfter / 1e6).toFixed(1)}m`);

game.save.offersIn.push({
  id: 'test-offer-2', playerId: sellable.id, fromClubId: rivalClub.id,
  fee: 10_000_000, ask: 20_000_000, wage: 50_000,
  day: game.save.day, expiresDay: game.save.day + 7,
});
const greedy = game.counterBid('test-offer-2', 90_000_000);
ok('an outrageous counter loses the bid', !greedy.ok && greedy.gone,
   greedy.message.slice(0, 70));
ok('and the offer is off the table',
   !game.save.offersIn.some((o) => o.id === 'test-offer-2'));

console.log(`\n${fails ? 'FAILED' : 'PASSED'} — ${checks - fails}/${checks} checks`);
process.exit(fails ? 1 : 0);

/* The transfer market: asking prices, negotiation, player persuasion, AI dealing. */

import { clamp, randInt, stableUnit, weighted } from '../core/rng.js';
import { contractExpiring } from './progress.js';

/* ------------------------------------------------------------ valuations */

/**
 * What a selling club wants for a player.
 *
 * Market value is the starting point. Clubs charge a premium for players they
 * depend on and for long contracts, and discount anyone in the last year of a deal
 * or already listed — which is how a bargain gets found.
 */
/**
 * Is this player simply not for sale?
 *
 * A big club's best player, on a long contract, who has not asked to leave. Clubs
 * will still name a number, but it is a number meant to end the conversation.
 */
export function isUntouchable(ps, ctx = {}) {
  return (ctx.squadRank ?? 0.5) > 0.9
      && ps.contract.years >= 3
      && !ps.listed
      && !ps.unhappy
      && (ctx.sellerRep ?? 50) > 70;
}

export function askingPrice(ps, base, ctx = {}) {
  let price = ps.value;

  const importance = clamp(ctx.squadRank ?? 0.5, 0, 1);   // 1 = the best player there
  price *= 1 + importance * 0.35;

  const years = ps.contract.years;
  if (years <= 1) price *= 0.55;
  else if (years === 2) price *= 0.88;
  else if (years >= 4) price *= 1.16;

  if (ps.listed) price *= 0.78;
  if (ps.unhappy) price *= 0.84;
  if (ps.age >= 32) price *= 0.82;
  if (ps.pot - ps.ovr >= 8 && ps.age <= 21) price *= 1.3;

  // Selling to a rival in your own division costs extra.
  if (ctx.sameLeague) price *= 1.12;

  // The prohibitive premium belongs here, not inside evaluateBid: whatever price
  // the scouting screen shows has to be the price a bid is actually judged against.
  const locked = isUntouchable(ps, ctx);
  if (locked) price *= 1.4;

  const noise = 0.92 + stableUnit(ps.id, 21) * 0.2;
  // The premiums above multiply together, and on a world-class player on a long
  // deal they compound into a number nobody would ever print. The cap is what
  // actually bounds the top of the market: about twice his value to prise a player
  // his club does not want to sell, and well under that for anyone else.
  return roundFee(Math.min(price * noise, ps.value * (locked ? 2.0 : 1.7)));
}

export const roundFee = (v) => {
  const a = Math.max(25_000, v);
  const step = a >= 20e6 ? 500_000 : a >= 5e6 ? 250_000 : a >= 1e6 ? 100_000 : a >= 250_000 ? 25_000 : 5_000;
  return Math.round(a / step) * step;
};

/** A release clause is binding: meet it and the club has no say. */
export const releaseClause = (ps) => ps.contract.release || 0;

/* ------------------------------------------------------- club negotiation */

/**
 * The selling club's answer to a bid.
 * Returns {verdict: 'accept'|'counter'|'reject', fee, message}.
 */
export function evaluateBid(bid, ps, base, ctx = {}) {
  const ask = ctx.ask ?? askingPrice(ps, base, ctx);
  const clause = releaseClause(ps);
  const total = bid.fee + (bid.addOns || 0) * 0.45;

  if (clause && bid.fee >= clause) {
    return { verdict: 'accept', fee: bid.fee,
             message: `The release clause has been met. ${base.name} is free to talk to you.` };
  }

  // `ask` already carries the prohibitive premium; this only shapes the wording.
  const untouchable = isUntouchable(ps, ctx);
  const effectiveAsk = ask;

  if (total >= effectiveAsk * 0.985) {
    return { verdict: 'accept', fee: bid.fee,
             message: `${ctx.sellerName || 'The club'} accept your offer for ${base.name}.` };
  }
  if (total >= effectiveAsk * 0.72) {
    const counter = roundFee(effectiveAsk * (1.0 + stableUnit(ps.id, 31) * 0.05));
    return { verdict: 'counter', fee: counter,
             message: untouchable
               ? `${base.name} is not for sale at that price. It would take ${fmt(counter)} to even start a conversation.`
               : `Close, but not enough. ${ctx.sellerName || 'They'} will do business at ${fmt(counter)}.` };
  }
  return { verdict: 'reject', fee: effectiveAsk,
           message: untouchable
             ? `${ctx.sellerName || 'The club'} have no interest in selling ${base.name}.`
             : `The bid has been dismissed out of hand. They value him far higher.` };
}

const fmt = (v) => `€${v >= 1e6 ? (v / 1e6).toFixed(1) + 'm' : Math.round(v / 1e3) + 'k'}`;

/* ------------------------------------------------------ player persuasion */

/** What a player wants to sign: wages, length, and how he reads the move. */
export function contractDemand(ps, base, buyer, ctx = {}) {
  const current = ps.contract.wage;
  const standing = clamp((ps.ovr - 58) / 34, 0, 1.5);

  // Moving up in the world means a rise; dropping down needs a bigger one.
  const repGap = (buyer.rep - (ctx.sellerRep ?? buyer.rep)) / 100;
  let want = current * (1.22 + standing * 0.35 - repGap * 0.45);

  if (contractExpiring(ps)) want *= 0.95;
  if (ps.age >= 32) want *= 0.92;
  want = Math.max(current * 1.05, want);

  return {
    wage: Math.round(want / 500) * 500,
    years: ps.age >= 32 ? 2 : ps.age <= 22 ? 5 : 4,
    signingBonus: Math.round(want * 14 / 100_000) * 100_000,
    agentFee: Math.round(want * 9 / 100_000) * 100_000,
  };
}

/**
 * Will he come? Wages matter most, then whether the move is a step up, then
 * whether he'd actually play.
 */
export function persuasion(ps, base, buyer, offer, ctx = {}) {
  const demand = ctx.demand ?? contractDemand(ps, base, buyer, ctx);
  const ratio = offer.wage / demand.wage;

  let score = 0;
  score += clamp((ratio - 0.85) * 2.1, -0.9, 0.95);

  const repGap = (buyer.rep - (ctx.sellerRep ?? 50)) / 100;
  score += clamp(repGap * 1.25, -0.65, 0.65);

  // Would he be a starter, a squad player, or a reserve?
  const role = ctx.projectedRole ?? 0.5;         // 1 = clearly first choice
  score += (role - 0.45) * 0.7;

  if (ps.unhappy) score += 0.22;
  if (ps.listed) score += 0.18;
  if (contractExpiring(ps)) score += 0.14;
  if (ps.age >= 31 && offer.years >= 4) score += 0.1;
  if (offer.years < demand.years - 1) score -= 0.18;

  score += (stableUnit(ps.id, 41) - 0.5) * 0.25;

  const p = clamp(0.5 + score * 0.5, 0.02, 0.98);
  const reasons = [];
  if (ratio < 0.9) reasons.push('the wages fall short of what he is asking');
  if (repGap < -0.15) reasons.push('he sees it as a step down');
  if (role < 0.35) reasons.push('he is not convinced he would play');
  if (ratio >= 1.1) reasons.push('the money is persuasive');
  if (repGap > 0.15) reasons.push('the move appeals to his ambition');
  return { probability: p, demand, reasons };
}

/** Where a signing would slot in — used both for persuasion and AI squad building. */
export function projectedRole(player, squadPlayers) {
  const samePos = squadPlayers.filter((p) =>
    p.pos === player.pos || (p.alt || []).includes(player.pos));
  if (!samePos.length) return 1;
  const better = samePos.filter((p) => p.ovr > player.ovr).length;
  return clamp(1 - better / 2.2, 0, 1);
}

/* ---------------------------------------------------------- squad depth */

/**
 * The natural-position cover every club has to carry. Headcount alone is not
 * enough: a club can have twenty-four players and no goalkeeper, and the old
 * rollover only ever counted heads. Groups go by a player's natural position,
 * because a centre-back who can play full-back in a pinch is still one man.
 *
 * `fill` is the order positions are generated in when a club has to promote a
 * youngster to plug the gap.
 */
export const DEPTH_GROUPS = [
  { id: 'GK', label: 'goalkeepers', positions: ['GK'], min: 2, fill: ['GK'] },
  { id: 'CB', label: 'centre-backs', positions: ['CB'], min: 3, fill: ['CB'] },
  { id: 'FB', label: 'full-backs', positions: ['LB', 'RB', 'LWB', 'RWB'], min: 2, fill: ['LB', 'RB'] },
  { id: 'CM', label: 'central midfielders', positions: ['CDM', 'CM', 'CAM'], min: 3, fill: ['CM', 'CDM', 'CAM'] },
  { id: 'FW', label: 'forwards and wingers', positions: ['ST', 'CF', 'LF', 'RF', 'LW', 'RW', 'LM', 'RM'], min: 3, fill: ['ST', 'LW', 'RW'] },
];
const GROUP_OF = new Map(DEPTH_GROUPS.flatMap((g) => g.positions.map((p) => [p, g])));

/** The depth group a natural position belongs to, or null. */
export const depthGroup = (pos) => GROUP_OF.get(pos) || null;

/** Natural-position counts for a list of positions: {GK: 2, CB: 4, ...}. */
export function depthCounts(positions) {
  const out = Object.fromEntries(DEPTH_GROUPS.map((g) => [g.id, 0]));
  for (const pos of positions) {
    const g = GROUP_OF.get(pos);
    if (g) out[g.id]++;
  }
  return out;
}

/** Groups below their minimum, thinnest first, as [group, missing] pairs. */
export function depthShortfall(positions) {
  const counts = depthCounts(positions);
  return DEPTH_GROUPS
    .filter((g) => counts[g.id] < g.min)
    .map((g) => [g, g.min - counts[g.id]])
    .sort((a, b) => (a[0].id === 'GK' ? -1 : b[0].id === 'GK' ? 1 : b[1] - a[1]));
}

/** Can a club with these counts let a player of this natural position go? */
export function canRelease(counts, pos) {
  const g = GROUP_OF.get(pos);
  return !g || (counts[g.id] ?? 0) > g.min;
}

/* ------------------------------------------------------------- AI market */

/**
 * What a club needs. Returns positions ordered by how thin the squad is there,
 * which is what the AI shops for and what the scouting screen highlights.
 */
export function squadNeeds(squad, formationSlots) {
  const need = new Map();
  for (const slot of formationSlots) {
    const covers = squad.filter((p) =>
      p.pos === slot || (p.alt || []).includes(slot));
    const best = covers.sort((a, b) => b.ovr - a.ovr);
    const depth = best.length;
    const quality = best[0]?.ovr ?? 0;
    const score = (depth < 2 ? 2.2 : depth < 3 ? 0.9 : 0.2) + Math.max(0, 72 - quality) * 0.05;
    need.set(slot, Math.max(need.get(slot) ?? 0, score));
  }
  return [...need.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * One AI club's window activity. Deliberately conservative: a handful of moves per
 * window across the division, so the league still looks like itself in March.
 */
export function aiTransferPass(ctx, rng) {
  const { club, squad, states, candidates, budget, needs } = ctx;
  const moves = [];
  if (budget < 500_000 || !needs.length) return moves;

  let spend = 0;
  const wanted = needs.slice(0, 3);

  // What every selling club has left, by natural position. The candidate pool is
  // built once per market round, so a player's club is read from his live state
  // rather than from the pool: two buyers in one round must not between them
  // strip a club of both its keepers.
  let depth = null;
  const depthOf = () => {
    if (depth) return depth;
    depth = new Map();
    for (const p of candidates) {
      const cid = states[p.id]?.clubId;
      if (!cid || states[p.id].futureMove) continue;
      const counts = depth.get(cid) || depth.set(cid, depthCounts([])).get(cid);
      const g = depthGroup(p.pos);
      if (g) counts[g.id]++;
    }
    return depth;
  };

  for (const [slot, severity] of wanted) {
    if (rng() > clamp(0.18 + severity * 0.16, 0.1, 0.55)) continue;

    const best = squad.filter((p) => p.pos === slot || (p.alt || []).includes(slot))
      .sort((a, b) => b.ovr - a.ovr)[0];
    const bar = best ? best.ovr : 60;

    const shortlist = candidates.filter((p) => {
      if (p.pos !== slot && !(p.alt || []).includes(slot)) return false;
      const ps = states[p.id];
      if (!ps || !ps.clubId || ps.clubId === club.id) return false;
      // No club sells the man who keeps it above its minimum cover.
      if (!canRelease(depthOf().get(ps.clubId) || {}, p.pos)) return false;
      if (ps.ovr < bar - 1) return false;
      const price = askingPrice(ps, p, { squadRank: 0.5 });
      return price <= (budget - spend) * 0.72;
    });
    if (!shortlist.length) continue;

    const target = weighted(rng, shortlist.slice(0, 40), (p) => {
      const ps = states[p.id];
      return Math.pow(Math.max(1, ps.ovr - bar + 4), 2) * (ps.listed ? 1.6 : 1);
    });
    if (!target) continue;

    const ps = states[target.id];
    const fee = askingPrice(ps, target, { squadRank: 0.5 });
    if (fee > budget - spend) continue;

    if (moves.some((m) => m.playerId === target.id)) continue;

    spend += fee;
    const g = depthGroup(target.pos);
    if (g) {
      depthOf().get(ps.clubId)[g.id]--;
      const mine = depthOf().get(club.id);
      if (mine) mine[g.id]++;
    }
    moves.push({ playerId: target.id, from: ps.clubId, to: club.id, fee,
                 wage: Math.round(ps.contract.wage * 1.2 / 500) * 500 });
  }
  return moves;
}

/**
 * Do rival clubs want one of yours? Produces the offers that land in the inbox.
 */
export function generateIncomingOffers(ctx, rng) {
  const { mySquad, states, rivals, clubs, day } = ctx;
  const offers = [];
  if (!mySquad.length || !rivals.length) return offers;
  const funds = new Map(rivals.map(c => [c.id, clubs[c.id]?.budget ?? 0]));

  for (const p of mySquad) {
    const ps = states[p.id];
    if (!ps || ps.injury || ps.loan || ps.futureMove) continue;

    // Interest tracks quality, form and availability.
    let heat = (ps.ovr - 68) / 90;
    if (ps.listed) heat += 0.38;
    if (ps.unhappy) heat += 0.12;
    if (contractExpiring(ps)) heat += 0.08;
    heat += clamp((ps.form - 6.4) * 0.05, -0.06, 0.12);
    if (heat <= 0) continue;

    if (rng() > clamp(heat * 0.055, 0, 0.1)) continue;

    // Someone plausible: a club that could afford him and would rate him.
    const ask = askingPrice(ps, p, { squadRank: 0.6 });
    const fee = roundFee(ask * (ps.listed ? 0.9 : 0.72 + rng() * 0.4));
    const suitors = rivals.filter((c) => c.rep >= ps.ovr - 22 && c.rep <= ps.ovr + 32 && funds.get(c.id) >= fee);
    if (!suitors.length) continue;
    const buyer = suitors[Math.floor(rng() * suitors.length)];

    funds.set(buyer.id, funds.get(buyer.id) - fee);
    offers.push({
      id: `off-${p.id}-${day}`,
      playerId: p.id,
      fromClubId: buyer.id,
      fee,
      ask,
      wage: Math.round(ps.contract.wage * (1.15 + rng() * 0.35) / 500) * 500,
      day,
      expiresDay: day + randInt(rng, 4, 9),
    });
  }
  return offers;
}

/* ------------------------------------------------------------- free agents */

export function freeAgentDemand(ps, base, club) {
  const d = contractDemand(ps, base, club, { sellerRep: club.rep });
  return { ...d, wage: Math.round(d.wage * 0.92 / 500) * 500, fee: 0 };
}

/* ----------------------------------------------------------------- youth */

const YOUTH_FIRST = ['Alex', 'Mateo', 'Luca', 'Noah', 'Diego', 'Finn', 'Omar', 'Kai',
  'Jonas', 'Ravi', 'Leo', 'Tom', 'Yusuf', 'Sam', 'Nico', 'Elias', 'Theo', 'Idris',
  'Marco', 'Dani', 'Rui', 'Arne', 'Felix', 'Tariq', 'Milan', 'Ivan', 'Hugo', 'Ousmane'];
const YOUTH_LAST = ['Varela', 'Okafor', 'Lindqvist', 'Moreau', 'Dubois', 'Kovač',
  'Haaland', 'Mensah', 'Rossi', 'Castro', 'Nakamura', 'Baptista', 'Vermeer', 'Sørensen',
  'Delgado', 'Marchetti', 'Novak', 'Bakayoko', 'Pires', 'Ferreira', 'Grimaldo',
  'Osei', 'Jankovic', 'Almeida', 'Toussaint', 'Berg', 'Kowalski', 'Adeyemi'];

/**
 * An academy intake. Ratings are modest, ceilings are the point, and the odd one
 * is genuinely special — the same shape as a real youth pull.
 *
 * `forced` optionally names the position of each youngster in turn, for a club
 * that is promoting a boy to cover a gap rather than taking whoever is next.
 */
export function generateYouth(club, rng, nextId, count = 4, forced = null) {
  const positions = ['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'ST'];
  const out = [];
  const quality = clamp((club.rep - 30) / 70, 0.1, 1);

  for (let i = 0; i < count; i++) {
    const id = nextId + i;
    // The roll is always made, so asking for a position does not shift the
    // random stream for everything generated after it.
    const rolled = positions[Math.floor(rng() * positions.length)];
    const pos = forced?.[i] || rolled;
    const age = randInt(rng, 16, 18);
    const roll = rng();
    const ovr = Math.round(46 + quality * 10 + roll * 14);
    const special = rng() < 0.07 + quality * 0.07;
    const pot = Math.round(clamp(
      ovr + 10 + quality * 12 + rng() * 14 + (special ? 10 : 0), ovr + 4, 93));

    const name = `${YOUTH_FIRST[Math.floor(rng() * YOUTH_FIRST.length)]} `
               + `${YOUTH_LAST[Math.floor(rng() * YOUTH_LAST.length)]}`;

    const attrs = {};
    const seedAttr = (lo, hi) => randInt(rng, lo, hi);
    out.push({
      id, name, fullName: name, pos, alt: [], clubId: club.id,
      nat: club.nation || '—', age, ovr, pot,
      value: Math.round(ovr * ovr * 110 * quality / 10_000) * 10_000 + 50_000,
      wage: 500 + Math.round(ovr * 12 / 100) * 100,
      foot: rng() < 0.76 ? 'Right' : 'Left',
      sm: randInt(rng, 2, 4), wf: randInt(rng, 2, 4),
      rep: 1, height: randInt(rng, 170, 193), weight: randInt(rng, 63, 84),
      workAtt: 'Medium', workDef: 'Medium', traits: [],
      youth: true,
      ...youthAttrs(pos, ovr, seedAttr, attrs),
    });
  }
  return out;
}

function youthAttrs(pos, ovr, r) {
  const near = (bias = 0) => clamp(ovr + bias + r(-8, 8), 20, 90);
  const gk = pos === 'GK';
  return {
    crossing: near(gk ? -35 : -3), finishing: near(pos === 'ST' ? 4 : -10),
    heading: near(-2), shortPass: near(2), volleys: near(-8),
    dribbling: near(pos === 'GK' ? -40 : 2), curve: near(-5), fkAccuracy: near(-9),
    longPass: near(0), ballControl: near(gk ? -38 : 3),
    acceleration: near(gk ? -25 : 6), sprintSpeed: near(gk ? -25 : 6),
    agility: near(4), reactions: near(0), balance: near(3),
    shotPower: near(-2), jumping: near(2), stamina: near(5), strength: near(-6),
    longShots: near(-9), aggression: near(-4), interceptions: near(pos.includes('B') ? 4 : -6),
    positioning: near(0), vision: near(-3), penalties: near(-6), composure: near(-4),
    marking: near(pos === 'CB' ? 6 : -8), standTackle: near(pos.includes('B') ? 5 : -7),
    slideTackle: near(pos.includes('B') ? 4 : -9),
    gkDiving: gk ? near(4) : r(5, 14), gkHandling: gk ? near(2) : r(5, 14),
    gkKicking: gk ? near(0) : r(5, 14), gkPositioning: gk ? near(3) : r(5, 14),
    gkReflexes: gk ? near(5) : r(5, 14),
  };
}

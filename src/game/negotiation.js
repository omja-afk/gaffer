/* Transfer negotiation as a conversation rather than a yes/no box.
 *
 * Three things make it one. The selling club has a stance and a patience that
 * you can spend: lowball them and they stop taking your calls. The deal has a
 * shape as well as a price — add-ons, a sell-on share and payment over several
 * years are all worth something to them and cost you differently, so there is
 * more than one way to meet a valuation. And other clubs are in the room; leave
 * a bid sitting and somebody else may bid over it.
 *
 * Every roll is drawn from the seeded RNG via stableUnit on ids that do not
 * change, so a negotiation cannot be re-rolled by reloading the save.
 */

import { stableUnit } from '../core/rng.js';
import { askingPrice, isUntouchable, roundFee, releaseClause, contractDemand,
         persuasion, projectedRole } from './transfers.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const money = (v) => (v >= 1e6 ? `€${(v / 1e6).toFixed(1)}m`
                    : v >= 1e3 ? `€${Math.round(v / 1e3)}k` : `€${Math.round(v)}`);

/** How long a club will keep talking before it walks away. */
const START_PATIENCE = 1;

/* ------------------------------------------------------------- the stance */

/**
 * How the selling club feels about losing him. This is the thing the player is
 * really negotiating against, so it is shown on screen rather than hidden.
 */
export function sellerStance(game, playerId) {
  const ps = game.state(playerId) || game.adoptPlayer(playerId);
  const base = game.base(playerId);
  const ctx = game.sellContext(playerId, game.save.manager.clubId) || {};
  const ask = game.priceFor(playerId, game.save.manager.clubId);
  const locked = isUntouchable(ps, ctx);

  const expiring = (ps.contract?.years ?? 2) <= 1;
  const listed = !!ps.listed;
  const squadRank = ctx.squadRank ?? 0.5;
  const fringe = squadRank <= 0.45;

  let mood, note;
  if (listed) {
    mood = 'keen';
    note = 'He is on the list. They want him off the wage bill.';
  } else if (locked) {
    mood = 'hostile';
    note = 'He is one of the first names on their teamsheet. They do not want to sell at any sane price.';
  } else if (expiring && !fringe) {
    mood = 'open';
    note = 'A year left on his deal. They would rather bank something than lose him free.';
  } else if (fringe) {
    mood = 'willing';
    note = 'He is not in their plans. The right offer gets this done.';
  } else {
    mood = 'firm';
    note = 'A useful player for them. They will want full value.';
  }

  return {
    mood, note, ask, locked, listed, expiring, fringe,
    sellerId: ps.clubId,
    sellerName: ctx.sellerName || game.data.clubById.get(ps.clubId)?.name || 'The club',
    // How far below the asking price they will ultimately go.
    // The least they will take, as a share of the asking price. Above 1 for a
    // club that does not want to sell at all: that is a prohibitive number, not
    // a negotiating position.
    floor: mood === 'keen' ? 0.76 : mood === 'willing' ? 0.85
         : mood === 'open' ? 0.90 : mood === 'firm' ? 0.97 : 1.08,
    // How quickly lowballing burns through the conversation.
    temper: mood === 'hostile' ? 0.45 : mood === 'firm' ? 0.28 : 0.18,
  };
}

/* ------------------------------------------------------- what an offer is worth */

/**
 * What the selling club actually hears when you make an offer.
 *
 * Cash now is worth its face value. Add-ons are contingent so they discount them
 * hard. A sell-on share costs you nothing today and is worth real money to them.
 * Spreading payments is cheaper for you this season and worth less to them — the
 * trade-off that makes deal structure a decision rather than a slider.
 */
export function offerValue(offer, player) {
  const fee = offer.fee || 0;
  const addOns = offer.addOns || 0;
  const sellOn = offer.sellOn || 0;             // percent, 0–30
  const years = Math.max(1, offer.instalments || 1);

  const spreadPenalty = years === 1 ? 1 : years === 2 ? 0.965 : years === 3 ? 0.93 : 0.90;
  const value = player?.live?.value ?? player?.value ?? fee;

  return Math.round(fee * spreadPenalty
    + addOns * 0.42
    + (sellOn / 100) * value * 0.55);
}

/** What the deal costs your budget this season. */
export const cashThisSeason = (offer) =>
  Math.round((offer.fee || 0) / Math.max(1, offer.instalments || 1));

/* ---------------------------------------------------------------- opening */

export function findNegotiation(game, playerId) {
  return game.save.negotiations.find((n) => n.playerId === playerId) || null;
}

export function openTalks(game, playerId) {
  let neg = findNegotiation(game, playerId);
  if (neg && neg.stage !== 'dead') return neg;

  const stance = sellerStance(game, playerId);
  const base = game.base(playerId);

  neg = {
    playerId,
    stage: 'club',
    openedDay: game.save.day,
    rounds: 0,
    attempts: 0,
    patience: START_PATIENCE,
    ask: stance.ask,
    // What they wanted before anyone started talking. Counters are derived from
    // this, never from the last counter — otherwise each round compounds on the
    // one before and the price climbs the longer you negotiate.
    baseAsk: stance.ask,
    structure: { fee: 0, addOns: 0, sellOn: 0, instalments: 1 },
    rivals: [],
    log: [{
      day: game.save.day, who: 'them',
      text: `${stance.sellerName} will listen to offers for ${base.name}. ${stance.note}`,
    }],
  };
  // Replace a dead record for the same player rather than stacking them up.
  game.save.negotiations = game.save.negotiations.filter((n) => n.playerId !== playerId);
  game.save.negotiations.push(neg);
  return neg;
}

export function abandonTalks(game, playerId) {
  const neg = findNegotiation(game, playerId);
  if (!neg) return;
  neg.stage = 'dead';
  neg.log.push({ day: game.save.day, who: 'you', text: 'You withdrew from the negotiation.' });
}

/* -------------------------------------------------------------- the haggle */

/**
 * Put an offer to the selling club. Returns {verdict, message, counter?}.
 * Verdicts: accept | counter | reject | collapsed.
 */
export function makeOffer(game, playerId, offer) {
  if (!Number.isFinite(offer.fee) || offer.fee <= 0 || [offer.sellOn,offer.addOns].some((x) => x != null && (!Number.isFinite(x) || x < 0))) {
    return {verdict:'reject',message:'Enter a positive fee and valid clauses.'};
  }
  const years = offer.instalments ?? 1;
  if (!Number.isInteger(years) || years < 1 || years > 4 || cashThisSeason(offer) > game.myClubState().budget) {
    return {verdict:'reject',message:'Choose up to four payments with the first inside your transfer budget.'};
  }
  const neg = findNegotiation(game, playerId) || openTalks(game, playerId);
  if (neg.stage === 'dead') {
    return { verdict: 'collapsed', message: 'These talks are over.' };
  }
  if (neg.stage !== 'club') {
    return { verdict: 'collapsed', message: 'A fee has already been agreed.' };
  }

  const ps = game.state(playerId) || game.adoptPlayer(playerId);
  const base = game.base(playerId);
  const player = game.player(playerId);
  const stance = sellerStance(game, playerId);
  const clause = releaseClause(ps);

  neg.rounds++;
  neg.structure = { ...offer };
  neg.log.push({
    day: game.save.day, who: 'you',
    text: describeOffer(offer),
    offer: { ...offer },
  });

  const heard = offerValue(offer, player);
  const baseAsk = neg.baseAsk || neg.ask;
  // Rivals raise the floor; nothing else does.
  const ask = Math.max(baseAsk, highestRival(neg) * 1.02);

  // A release clause ends the argument.
  if (clause && (offer.fee || 0) >= clause) {
    return settle(game, neg, offer, base,
      `The release clause has been met. ${stance.sellerName} have no say — you can talk to ${base.name}.`);
  }

  if (heard >= ask * 0.985) {
    return settle(game, neg, offer, base,
      `${stance.sellerName} accept. ${base.name} can talk to you.`);
  }

  // How far short they are, as a share of what they want.
  const short = (ask - heard) / ask;
  neg.patience = clamp(neg.patience - short * stance.temper * 2.4 - 0.08, 0, 1);

  if (neg.patience <= 0.001 || short > 0.42) {
    neg.stage = 'dead';
    const msg = short > 0.42
      ? `${stance.sellerName} are insulted by that and have ended the conversation.`
      : `${stance.sellerName} have run out of patience and withdrawn ${base.name} from sale.`;
    neg.log.push({ day: game.save.day, who: 'them', text: msg });
    return { verdict: 'collapsed', message: msg };
  }

  // They give ground as the conversation goes on, walking down from the asking
  // price towards their floor — never past it, and never upwards.
  const give = clamp(0.06 * neg.rounds * (1 - stance.temper), 0, 0.14);
  const target = ask * Math.max(stance.floor, 1 - give);
  const counter = roundFee(Math.max(target, heard * 1.04));

  neg.ask = counter;
  const msg = counterText(stance, base, counter, short, neg);
  neg.log.push({ day: game.save.day, who: 'them', text: msg, counter });
  return { verdict: 'counter', counter, message: msg, patience: neg.patience };
}

function settle(game, neg, offer, base, message) {
  const ps = game.state(neg.playerId);
  const seller = game.data.clubById.get(ps.clubId);
  neg.stage = 'player';
  neg.agreedFee = offer.fee;
  neg.agreed = { ...offer };
  neg.demand = {
    ...contractDemand(ps, base, game.club, { sellerRep: seller?.rep ?? 50 }),
    role: 'rotation',
    squadNumber: null,
  };
  neg.log.push({ day: game.save.day, who: 'them', text: message });
  return { verdict: 'accept', message, negotiation: neg };
}

function counterText(stance, base, counter, short, neg) {
  const pressure = neg.patience < 0.3 ? ' This is the last time they will say it.'
                 : neg.patience < 0.55 ? ' They are losing interest in haggling.' : '';
  if (stance.mood === 'hostile') {
    return `${stance.sellerName} are not interested in selling ${base.name}. `
         + `${money(counter)} is what it would take to make them think again.${pressure}`;
  }
  if (short > 0.22) {
    return `${stance.sellerName} call that nowhere near. They want ${money(counter)}.${pressure}`;
  }
  return `${stance.sellerName} are close to doing business. ${money(counter)} gets it done.${pressure}`;
}

function describeOffer(o) {
  const bits = [money(o.fee || 0)];
  if (o.addOns) bits.push(`${money(o.addOns)} in add-ons`);
  if (o.sellOn) bits.push(`${o.sellOn}% sell-on`);
  if ((o.instalments || 1) > 1) bits.push(`paid over ${o.instalments} years`);
  return `You offered ${bits.join(', ')}.`;
}

/* ---------------------------------------------------------- personal terms */

/** What his people will say to a contract offer, before you commit to it. */
export function readTerms(game, playerId, terms) {
  const neg = findNegotiation(game, playerId);
  if (!neg || neg.stage !== 'player') return null;

  const ps = game.state(playerId);
  const base = game.base(playerId);
  const seller = game.data.clubById.get(ps.clubId);
  const role = projectedRole(game.player(playerId), game.mySquad());
  const res = persuasion(ps, base, game.club, terms, {
    sellerRep: seller?.rep ?? 50, projectedRole: role, demand: neg.demand,
  });

  // Promising him a bigger part than the squad supports is persuasive now and
  // expensive later — an unkept promise sours him once the season starts.
  const promised = ROLE_WEIGHT[terms.role] ?? 0.5;
  const overPromise = Math.max(0, promised - role);
  const probability = clamp(res.probability + (promised - 0.5) * 0.22, 0, 0.98);

  return { ...res, probability, role, promised, overPromise };
}

export const ROLES = [
  { id: 'star', label: 'Star player', note: 'He plays every week, whatever form he is in.' },
  { id: 'important', label: 'Important player', note: 'First choice when fit.' },
  { id: 'rotation', label: 'Squad rotation', note: 'In and out of the side.' },
  { id: 'prospect', label: 'One for the future', note: 'Learning his trade here.' },
];
const ROLE_WEIGHT = { star: 0.95, important: 0.75, rotation: 0.45, prospect: 0.2 };

/* ------------------------------------------------------------- rival bids */

/**
 * Other clubs noticing. Called once a day from the world tick — a negotiation
 * you leave sitting is one somebody else can gatecrash, which is what stops
 * opening talks early and ignoring them being free.
 */
export function rivalInterestTick(game) {
  const s = game.save;
  for (const neg of s.negotiations) {
    if (neg.stage !== 'club') continue;
    const age = s.day - neg.openedDay;
    if (age < 2) continue;

    const base = game.base(neg.playerId);
    const ps = game.state(neg.playerId);
    if (!base || !ps) continue;

    // Good players attract company; the longer you dither the likelier it is.
    const appeal = clamp((ps.ovr - 68) / 24, 0, 1);
    const chance = appeal * 0.05 * Math.min(4, age / 3);
    if (stableUnit(neg.playerId * 7 + s.day, 93) > chance) continue;
    neg.rivals ||= [];
    neg.log ||= [];
    if (neg.rivals.length >= 2) continue;

    const suitor = pickSuitor(game, ps);
    if (!suitor) continue;

    const bid = roundFee(neg.ask * (0.95 + stableUnit(neg.playerId + s.day, 51) * 0.18));
    neg.rivals.push({ clubId: suitor.id, fee: bid, day: s.day });
    neg.ask = Math.max(neg.ask, roundFee(bid * 1.03));
    neg.log.push({
      day: s.day, who: 'them',
      text: `${suitor.name} have bid ${money(bid)} for ${base.name}. `
          + `${game.data.clubById.get(ps.clubId)?.name || 'The club'} will want more than that now.`,
    });
    game.post('transfer', `Competition for ${base.name}`,
      `${suitor.name} have made an offer of ${money(bid)}. If you want him you will have to beat it.`);
  }
}

const highestRival = (neg) =>
  (neg.rivals || []).reduce((a, r) => Math.max(a, r.fee), 0);

function pickSuitor(game, ps) {
  const myId = game.save.manager.clubId;
  const pool = game.data.clubs.filter((c) =>
    c.id !== myId && c.id !== ps.clubId && (c.rep ?? 50) >= ps.ovr - 6);
  if (!pool.length) return null;
  const pick = Math.floor(stableUnit(ps.id + game.save.day, 17) * pool.length);
  return pool[Math.min(pool.length - 1, pick)];
}

/** Not a negotiation: why there cannot be one yet, and when there can. */
function closedWindow(game, playerId) {
  const next = game.calendar.transferWindows.filter((w) => w.from > game.day).sort((a, b) => a.from - b.from)[0];
  return { playerId, stage: 'closed', opens: next?.from ?? null, log: [], closed: true };
}

export function enquire(game, playerId) {
  const prev = findNegotiation(game, playerId);
  if (prev && (prev.stage !== 'dead' || prev.deadline >= game.day)) return prev;
  // Players at clubs outside the simulated divisions have no live state until
  // someone deals for them. Give him one now, or the daily check below finds
  // nobody and calls the talks off.
  // Clubs only talk while the window is open, and a reply that would land
  // after it shuts is no reply at all: say so rather than open talks that the
  // next day calls off.
  const window = game.transferWindow();
  if (!window || window.to < game.day + 2) return closedWindow(game, playerId);
  if (!game.state(playerId)) game.adoptPlayer(playerId);
  const neg = openTalks(game, playerId);
  neg.stage = 'enquiry';
  neg.owner = game.player(playerId).clubId;
  neg.replyDay = game.day + 2;
  neg.deadline = Math.min(game.day + 10, window.to);
  neg.log = [{day:game.day,who:'you',text:'Requested permission to discuss a permanent transfer.'}];
  return neg;
}

export function negotiationDay(game) {
  const s = game.save;
  for (const n of s.negotiations) {
    if (n.deadline == null || ['dead','done'].includes(n.stage)) continue;
    // Enquiries saved before players were adopted on enquiry: adopt now.
    const ps = game.state(n.playerId) || (game.base(n.playerId) ? game.adoptPlayer(n.playerId) : null);
    let note;
    if (ps?.clubId !== n.owner || ps?.loan || ps?.futureMove || !game.transferWindow() || s.day > n.deadline) {
      n.stage = 'dead';
      const buyer = game.data.clubById.get(ps?.clubId)?.name;
      note = ps?.clubId !== n.owner ? `He has joined ${buyer || 'another club'}, so the talks are over.`
        : ps?.loan ? 'He has gone out on loan, so the talks are over.'
        : ps?.futureMove ? 'He has agreed a move elsewhere, so the talks are over.'
        : !game.transferWindow() ? 'The transfer window has closed, so the talks are over.'
        : 'The deadline passed without a bid, so the talks are over.';
    } else if (n.stage === 'enquiry' && s.day >= n.replyDay) {
      const deny = game.notForSale(n.playerId) && !ps.contract.release;
      n.stage = deny ? 'dead' : 'club';
      note = deny ? 'The club has refused permission to negotiate.' : 'Permission granted. The selling club will hear an offer.';
      // The front end stops a run of days and asks whether to open talks.
      if (!deny) s.talksReady = { playerId: n.playerId, deadline: n.deadline };
    } else if (n.delegated && n.stage === 'club') {
      n.delegated = false;
      const fee = Math.min(n.ask,game.myClubState().budget);
      note = fee > 0 ? game.negotiate(n.playerId,{fee,instalments:1}).message : 'The director has no budget for this bid.';
    } else if (n.rivals?.length && n.stage === 'club' && s.day === n.deadline) {
      const rival = n.rivals.at(-1), buyer = s.clubs[rival.clubId];
      if (buyer && buyer.budget >= rival.fee && game.roster(rival.clubId).length < 32) {
        buyer.budget -= rival.fee;
        if (s.clubs[ps.clubId]) s.clubs[ps.clubId].budget += rival.fee;
        game.movePlayer(ps.id,rival.clubId); n.stage = 'dead';
        note = game.data.clubById.get(rival.clubId).name + ' completed the rival bid.';
      }
    }
    if (note) {
      n.log.push({day:s.day,who:'them',text:note});
      game.post('transfer',game.base(n.playerId).name+' · Transfer update',note,
        ['dead','done'].includes(n.stage) ? null : {kind:'negotiation',player:n.playerId,deadline:n.deadline});
    }
  }
}

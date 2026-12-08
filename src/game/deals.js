import { transferMoment } from './moments.js';
/* The rest of a transfer window: loans, contract renewals, listing players, and
 * haggling over the bids that come in for your own.
 *
 * Buying was the only thing you could really do before. These are the decisions
 * that actually fill a season — a teenager who needs a year of football, a
 * thirty-year-old running his deal down, a bid from a bigger club that is twenty
 * per cent short. Each one is answerable rather than automatic.
 */

import { stableUnit } from '../core/rng.js';
import { askingPrice, roundFee, persuasion, projectedRole } from './transfers.js';
import { renewalDemand, contractExpiring, happiness } from './progress.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const money = (v) => (v >= 1e6 ? `€${(v / 1e6).toFixed(1)}m`
                    : v >= 1e3 ? `€${Math.round(v / 1e3)}k` : `€${Math.round(v)}`);

/* ------------------------------------------------------------------ loans */

/**
 * What a club would make of a loan request.
 *
 * Clubs lend players they are not using, and only to somewhere the player will
 * actually play. A big club will not lend you its first-choice striker at any
 * wage share, so the answer turns on his standing in their squad rather than on
 * money — which is why a loan is a different question from a bid, not a cheaper
 * version of one.
 */
/**
 * Whether a club would entertain lending him at all, before money is discussed.
 *
 * Exported because the loan market list and the enquiry itself must agree: a
 * list built from a looser rule shows you Pedri and Bellingham and then refuses
 * every one of them, which is worse than showing nothing.
 *
 * `rank` is the 0–1 standing inside the selling club's squad that sellContext
 * produces, where 1 is their best player — not a position index.
 */
export function loanEligibility(ps, rank, sellerRep = 60) {
  if (ps.loan || ps.futureMove) return {ok:false, reason:(name) => name+' already has an agreed move.'};
  const young = ps.age <= 21;
  const fringe = rank <= 0.45;

  if (rank >= 0.78) {
    return { ok: false,
      reason: (name, club) => `${name} is in ${club}'s first eleven. He is going nowhere.` };
  }
  if (!fringe && !(young && rank < 0.68)) {
    return { ok: false,
      reason: (name, club) => `${club} are using ${name}. They are not lending him out.` };
  }
  if (ps.ovr >= sellerRep - 2 && !young) {
    return { ok: false,
      reason: (name, club) => `${name} is too good for ${club} to let go for a season.` };
  }
  return { ok: true, young, fringe };
}

export function evaluateLoan(game, playerId, offer) {
  const ps = game.state(playerId) || game.adoptPlayer(playerId);
  const base = game.base(playerId);
  const ctx = game.sellContext(playerId, game.save.manager.clubId) || {};
  const seller = game.data.clubById.get(ps.clubId);
  const sellerName = ctx.sellerName || seller?.name || 'The club';

  const rank = clamp(ctx.squadRank ?? 0.5, 0, 1);
  const wageShare = clamp(offer.wageShare ?? 0.5, 0, 1);
  const young = ps.age <= 21;
  const fringe = rank <= 0.45;

  const gate = loanEligibility(ps, rank, seller?.rep ?? 60);
  if (!gate.ok) {
    return { ok: false, message: gate.reason(base.name, sellerName) };
  }

  // What they want covered, and how much they care about game time.
  const wantShare = young ? 0.35 : fringe ? 0.65 : 0.85;
  const role = projectedRole(game.player(playerId), game.mySquad());
  const needsFootball = young ? 0.5 : 0.25;

  if (wageShare + 0.04 < wantShare) {
    return {
      ok: false,
      counter: wantShare,
      message: `${sellerName} want ${Math.round(wantShare * 100)}% of his wages covered.`,
    };
  }
  if (role < needsFootball) {
    return {
      ok: false,
      message: young
        ? `${sellerName} want ${base.name} playing every week. He would not get that here.`
        : `${sellerName} are not convinced he would play enough to be worth it.`,
    };
  }

  return {
    ok: true,
    message: `${sellerName} agree to loan ${base.name} for the season.`,
  };
}

/** Take a player on loan until the end of the season. */
export function takeLoan(game, playerId, offer) {
  const verdict = evaluateLoan(game, playerId, offer);
  if (!verdict.ok) return verdict;

  const s = game.save;
  const ps = game.state(playerId);
  const base = game.base(playerId);
  const fromId = ps.clubId;

  const room = game.registrationRoom(Math.round(ps.contract.wage * clamp(offer.wageShare ?? 0.5, 0, 1)));
  if (room) return {ok:false,message:room};
  game.movePlayer(playerId, s.manager.clubId);
  ps.loan = {
    parentClubId: fromId,
    wageShare: clamp(offer.wageShare ?? 0.5, 0, 1),
    untilSeason: s.seasonNo,
    buyOption: offer.buyOption ? roundFee(askingPrice(ps, base, {}) * 0.95) : 0,
  };
  // Only the share you agreed to shows up on the wage bill.
  ps.loanWage = Math.round(ps.contract.wage * ps.loan.wageShare);

  transferMoment(game,playerId,fromId,s.manager.clubId,0,'Loan');
  game.post('transfer', `Loan: ${base.name}`,
    `${base.name} joins on loan from ${game.data.clubById.get(fromId)?.name} `
    + `until the end of the season. We cover ${Math.round(ps.loan.wageShare * 100)}% `
    + `of his wages`
    + (ps.loan.buyOption ? `, with an option to buy at ${money(ps.loan.buyOption)}.` : '.'));
  return { ok: true, message: verdict.message };
}

/** Exercise a loan's option to buy. */
export function buyLoanee(game, playerId) {
  const s = game.save;
  const ps = game.state(playerId);
  if (!ps?.loan?.buyOption) return { ok: false, message: 'There is no option to buy.' };
  const cs = s.clubs[s.manager.clubId];
  if (cs.budget < ps.loan.buyOption) {
    return { ok: false, message: 'The budget will not cover the option.' };
  }
  const base = game.base(playerId);
  const fee = ps.loan.buyOption;
  const parent = ps.loan.parentClubId;

  cs.budget -= fee;
  if (s.clubs[parent]) s.clubs[parent].budget += fee;
  s.finance.spend.push({ season: s.seasonNo, day: s.day, kind: 'transfer', amount: fee, playerId });
  ps.loan = null;
  ps.loanWage = null;

  transferMoment(game,playerId,parent,s.manager.clubId,fee,'Option to buy',ps.contract.years);
  game.post('transfer', `Signed: ${base.name}`,
    `${base.name}'s loan has been made permanent for ${money(fee)}.`);
  return { ok: true, message: `${base.name} is ours permanently.` };
}

/**
 * Send every loan home at the end of a season, in both directions: players who
 * were here go back, and players of ours who were away come back to us.
 *
 * The parent club is the one record that matters, so this moves everybody to
 * `loan.parentClubId` and only varies the wording by which side we were on.
 */
export function returnLoans(game) {
  const s = game.save;
  const me = s.manager.clubId;
  const cameBack = [];
  const wentHome = [];

  for (const id in s.states) {
    const ps = s.states[id];
    if (!ps.loan) continue;
    const parent = ps.loan.parentClubId;
    const wasOurs = parent === me;
    const name = game.base(+id)?.name;

    ps.loan = null;
    ps.loanWage = null;
    ps.loanListed = false;

    if (ps.clubId === parent) continue;          // already where he belongs
    game.movePlayer(+id, parent);
    if (wasOurs) cameBack.push(name);
    else if (ps.clubId === parent) wentHome.push(name);
    else wentHome.push(name);
  }

  if (wentHome.length) {
    game.post('transfer', 'Loans expire',
      `${wentHome.join(', ')} ${wentHome.length === 1 ? 'returns' : 'return'} to `
      + 'their parent club now the season is over.');
  }
  if (cameBack.length) {
    game.post('transfer', 'Loanees return',
      `${cameBack.join(', ')} ${cameBack.length === 1 ? 'is' : 'are'} back from loan `
      + 'and available again.');
  }
  return { cameBack, wentHome };
}

/* ------------------------------------------------------- loaning out */

/**
 * Clubs coming in for players of yours who are not getting a game.
 *
 * Interest is driven by what a loan is actually for: a young player with a
 * ceiling well above his current rating, or anyone you have made available. A
 * settled first-teamer attracts nothing, because no club wants a season-long
 * loan of somebody who will be recalled the moment he plays well.
 */
export function generateLoanOffers(game, rng) {
  const s = game.save;
  const me = s.manager.clubId;
  const out = [];

  const rivals = game.data.clubs.filter((c) => c.id !== me);
  if (!rivals.length) return out;

  for (const p of game.mySquad()) {
    const ps = s.states[p.id];
    if (!ps || ps.loan || ps.injury) continue;
    if (s.loanOffersIn.some((o) => o.playerId === p.id)) continue;

    const gap = (ps.pot ?? ps.ovr) - ps.ovr;
    const young = ps.age <= 22;
    const minutes = ps.season?.minutes ?? 0;
    const benched = minutes < (s.table[me]?.p ?? 0) * 25;

    let heat = 0;
    if (ps.loanListed) heat += 0.5;
    if (young && gap >= 4) heat += 0.3;
    if (benched) heat += 0.18;
    if (!young && !ps.loanListed) heat -= 0.3;
    if (heat <= 0) continue;

    if (rng() > clamp(heat * 0.09, 0, 0.14)) continue;

    // Somebody at a level where he would actually play.
    const suitors = rivals.filter((c) => (c.rep ?? 50) >= ps.ovr - 16
                                      && (c.rep ?? 50) <= ps.ovr + 8);
    if (!suitors.length) continue;
    const club = suitors[Math.floor(rng() * suitors.length)];

    // What they will cover. A club keener on him pays more of the wage.
    const share = clamp(0.35 + (ps.ovr - 62) / 70 + rng() * 0.2, 0.25, 1);

    out.push({
      id: `loan-${p.id}-${s.day}`,
      playerId: p.id,
      fromClubId: club.id,
      wageShare: Math.round(share * 20) / 20,
      day: s.day,
      expiresDay: s.day + 5 + Math.floor(rng() * 5),
    });
  }
  return out;
}

/** Send one of your players out on loan for the rest of the season. */
export function acceptLoanOut(game, offerId) {
  const s = game.save;
  const off = s.loanOffersIn.find((o) => o.id === offerId);
  if (!off) return { ok: false, message: 'That enquiry has lapsed.' };

  const ps = s.states[off.playerId];
  const base = game.base(off.playerId);
  if (!ps || ps.clubId !== game.club.id || ps.loan || ps.futureMove) return { ok: false, message: 'He is no longer available.' };
  if (game.mySquad().length <= 18) {
    return { ok: false,
      message: 'The squad is too thin to let anybody go — you would drop below 18.' };
  }

  const to = game.data.clubById.get(off.fromClubId);
  game.movePlayer(off.playerId, off.fromClubId);
  ps.loan = {
    parentClubId: s.manager.clubId,
    wageShare: off.wageShare,
    untilSeason: s.seasonNo,
    buyOption: 0,
  };
  // What THEY pay. Our retained share is the rest, and still on our wage bill.
  ps.loanWage = Math.round(ps.contract.wage * off.wageShare);
  transferMoment(game,off.playerId,s.manager.clubId,off.fromClubId,0,'Loan');
  ps.loanListed = false;
  s.loanOffersIn = s.loanOffersIn.filter((o) => o.id !== offerId);

  game.post('transfer', `${base?.name} joins ${to?.name} on loan`,
    `${base?.name} leaves on loan for the rest of the season. `
    + `${to?.name} cover ${Math.round(off.wageShare * 100)}% of his wages; we keep `
    + `the remaining ${Math.round((1 - off.wageShare) * 100)}%. He comes back in the summer.`);
  return { ok: true, message: `${base?.name} joins ${to?.name} on loan.` };
}

export function rejectLoanOut(game, offerId) {
  game.save.loanOffersIn = game.save.loanOffersIn.filter((o) => o.id !== offerId);
}

/** Players of ours currently out on loan elsewhere. */
export function loanedOut(game) {
  const s = game.save;
  const me = s.manager.clubId;
  const out = [];
  for (const id in s.states) {
    const ps = s.states[id];
    if (ps.loan?.parentClubId === me && ps.clubId !== me) {
      out.push({
        id: +id,
        base: game.base(+id),
        state: ps,
        club: game.data.clubById.get(ps.clubId),
        retained: Math.max(0, ps.contract.wage - (ps.loanWage ?? 0)),
      });
    }
  }
  return out.sort((a, b) => b.state.ovr - a.state.ovr);
}

/** Cut a loan short and bring him back now. */
export function recallLoan(game, playerId) {
  const s = game.save;
  const ps = s.states[playerId];
  if (!ps?.loan || ps.loan.parentClubId !== s.manager.clubId) {
    return { ok: false, message: 'He is not out on loan from here.' };
  }
  const base = game.base(playerId);
  const from = game.data.clubById.get(ps.clubId);
  game.movePlayer(playerId, s.manager.clubId);
  ps.loan = null;
  ps.loanWage = null;
  // Being pulled back mid-season is not popular.
  ps.morale = clamp(ps.morale - 0.1, 0, 1);
  game.post('transfer', `${base?.name} recalled`,
    `${base?.name} has been recalled from his loan at ${from?.name}. `
    + 'He is available again, and not especially pleased about it.');
  return { ok: true, message: `${base?.name} is back.` };
}

/* ---------------------------------------------------------- renewals */

/** What one of your own players wants to sign a new deal. */
export function renewalTerms(game, playerId) {
  const ps = game.state(playerId);
  const base = game.base(playerId);
  if (!ps) return null;
  const demand = renewalDemand(ps, base, game.club.rep ?? 60);
  const mood = happiness(ps, {
    minutesShare: minutesShare(game, ps),
    squadAvg: squadAverage(game),
    leaguePosition: null,
  });
  return { demand, mood, expiring: contractExpiring(ps) };
}

/**
 * Offer an existing player a new contract. The club does not have to persuade
 * him to join — he is already here — but he does have to want to stay, which is
 * mostly about money and minutes.
 */
export function offerRenewal(game, playerId, terms) {
  const s = game.save;
  const ps = game.state(playerId);
  const base = game.base(playerId);
  if (!ps || ps.clubId !== s.manager.clubId) {
    return { ok: false, message: 'He is not your player.' };
  }
  if (ps.loan) return { ok: false, message: 'He is on loan here — his deal is not yours to extend.' };

  if (!Number.isFinite(terms.wage) || terms.wage <= 0 || !Number.isInteger(terms.years) || terms.years < 1 || terms.years > 8) {
    return {ok:false, message:'Enter valid wages and contract length.'};
  }
  const room = game.registrationRoom(terms.wage - ps.contract.wage, 0);
  if (room && terms.wage > ps.contract.wage) return {ok:false, message:room};

  const info = renewalTerms(game, playerId);
  const res = persuasion(ps, base, game.club, terms, {
    sellerRep: game.club.rep ?? 60,
    projectedRole: projectedRole(game.player(playerId), game.mySquad()),
    demand: info.demand,
  });

  // Staying is an easier sell than moving: he knows the place.
  const probability = clamp(res.probability + 0.12 + (info.mood.score - 0.5) * 0.4, 0.02, 0.98);

  ps.renewAttempts = (ps.renewAttempts || 0) + 1;
  const roll = game.rng();
  if (roll < probability) {
    ps.contract = {
      wage: terms.wage,
      years: terms.years,
      release: terms.release || ps.contract.release || 0,
    };
    ps.renewAttempts = 0;
    ps.unhappy = null;
    ps.morale = clamp(ps.morale + 0.08, 0, 1);
    game.post('transfer', `${base.name} signs a new deal`,
      `${base.name} has committed for ${terms.years} more `
      + `${terms.years === 1 ? 'year' : 'years'} on €${Math.round(terms.wage / 1000)}k a week.`);
    return { ok: true, message: `${base.name} has signed.` };
  }

  return {
    ok: false,
    message: `${base.name} has turned it down — ${res.reasons[0] || 'he wants more'}.`,
    reasons: res.reasons,
    probability,
  };
}

export function previewRenewal(game, playerId, terms) {
  const ps = game.state(playerId);
  const base = game.base(playerId);
  if (!ps) return null;
  const info = renewalTerms(game, playerId);
  const res = persuasion(ps, base, game.club, terms, {
    sellerRep: game.club.rep ?? 60,
    projectedRole: projectedRole(game.player(playerId), game.mySquad()),
    demand: info.demand,
  });
  return {
    ...res,
    probability: clamp(res.probability + 0.12 + (info.mood.score - 0.5) * 0.4, 0.02, 0.98),
    demand: info.demand,
    mood: info.mood,
  };
}

/* ------------------------------------------------- bids for your players */

/**
 * Ask a bidding club for more. They improve, hold firm, or walk — and walking is
 * real, which is what stops countering every bid from being free.
 */
export function counterIncoming(game, offerId, askFee) {
  const s = game.save;
  const off = s.offersIn.find((o) => o.id === offerId);
  if (!off || off.expiresDay < s.day) return { ok: false, message: 'That offer is gone.' };
  if (!Number.isSafeInteger(askFee) || askFee < off.fee) return { ok: false, message: 'Enter a fee at least as high as their current bid.' };

  const buyer = game.data.clubById.get(off.fromClubId);
  const base = game.base(off.playerId);
  off.counters = (off.counters || 0) + 1;

  const stretch = askFee / off.fee;
  // How far a buyer will go over their opening bid before they lose interest.
  const ceiling = 1.08 + (buyer?.rep ?? 60) / 600 + stableUnit(off.playerId, 63) * 0.16;

  if (off.counters > 2) {
    game.rejectOffer(offerId);
    return { ok: false, gone: true,
      message: `${buyer?.name} have tired of the haggling and withdrawn.` };
  }
  if (stretch > ceiling) {
    game.rejectOffer(offerId);
    return { ok: false, gone: true,
      message: `${buyer?.name} will not go to ${money(askFee)} for ${base.name}. `
             + 'They have walked away.' };
  }

  const improved = Math.min(askFee, roundFee(askFee), game.saleBidLimit(off));
  if (improved <= off.fee || !game.fundSaleBid(off, improved)) {
    return {ok:true, message:`${buyer?.name} are holding at ${money(off.fee)}. Their bid is still open.`};
  }
  if (improved === askFee) {
    return { ok: true, message: `${buyer?.name} have agreed to ${money(improved)}.` };
  }
  return { ok: true, improved: true,
    message: `${buyer?.name} will go to ${money(improved)}, and no further.` };
}

/* ----------------------------------------------------------- availability */

/** Put a player on the list, or take him off it. */
export function setListed(game, playerId, listed, forLoan = false) {
  const ps = game.state(playerId);
  if (!ps) return;
  ps.listed = !!listed;
  ps.loanListed = !!forLoan;
  if (listed) ps.morale = clamp(ps.morale - 0.06, 0, 1);
}

/* ------------------------------------------------------------- helpers */

function minutesShare(game, ps) {
  const played = ps.season?.minutes ?? 0;
  const possible = Math.max(1, (game.save.table[game.save.manager.clubId]?.p ?? 1) * 90);
  return clamp(played / possible, 0, 1);
}

function squadAverage(game) {
  const squad = game.mySquad();
  if (!squad.length) return 70;
  return squad.reduce((a, p) => a + p.ovr, 0) / squad.length;
}

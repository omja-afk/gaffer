/* Who the scouting screens can find.
 *
 * The transfer and loan searches used to walk the edition database and nothing
 * else. That got two things wrong as a career went on: a player who retired
 * lost his live state, so the search fell back to his original record and put
 * him back on the market at his old club; and every player the world generated
 * since (AI academy graduates, regens) lived only in the save and could never
 * be found. Both searches now go through here. */

import { searchName } from '../core/fmt.js';
import { loanEligibility } from './deals.js';
import { askingPrice } from './transfers.js';
import { clamp } from '../core/rng.js';

/**
 * Each selling club's squad order, built once per search. Pricing a player
 * needs his standing in his club, and asking the game for it per player rebuilt
 * the whole roster every time: most of the cost of a search.
 */
function rosterRanks(game) {
  const cache = new Map();
  return (clubId, playerId) => {
    let order = cache.get(clubId);
    if (!order) {
      const ids = (game.roster(clubId) || []).map((p) => p.id);
      order = { size: ids.length, at: new Map(ids.map((id, i) => [id, i])) };
      cache.set(clubId, order);
    }
    const idx = order.at.get(playerId);
    return order.size && idx != null ? 1 - idx / order.size : 0.5;
  };
}

/** The same figure as game.priceFor, with the club's squad order shared. */
function quickPrice(game, rankOf, base, clubId, buyerClubId) {
  const ps = game.effectiveState(base.id);
  if (!ps || !ps.clubId) return 0;
  const seller = game.data.clubById.get(ps.clubId);
  const buyer = game.data.clubById.get(buyerClubId);
  return askingPrice(ps, base, {
    squadRank: clamp(rankOf(ps.clubId, base.id), 0, 1),
    sameLeague: seller?.league === buyer?.league,
    sellerRep: seller?.rep ?? 50,
    sellerName: seller?.name,
  });
}

/**
 * Is this player gone from the game? Retired, or an edition record for a club
 * the save simulates that no longer has a live state behind it (retired before
 * retirements were recorded, or left out of the squad when the career began).
 * Generated players only ever exist through their live state.
 */
export function isGone(game, base, retired = retiredSet(game)) {
  if (retired.has(base.id)) return true;
  if (game.save.states[base.id]) return false;
  return !!base.youth || !!game.save.clubs[base.clubId];
}

/** The save's retirement list as a set, for repeated lookups. */
export function retiredSet(game) {
  return new Set(game.save.retired || []);
}

/**
 * Every player another club could sell or lend: [{base, ps, clubId}]. `ps` is
 * null for players at clubs outside the simulated division, which only ever
 * exist as their edition record until somebody signs them.
 */
export function scoutablePlayers(game) {
  const s = game.save;
  const me = s.manager.clubId;
  const clubs = game.data.clubById;
  const retired = retiredSet(game);
  const out = [];
  const consider = (base) => {
    const ps = s.states[base.id] || null;
    if (isGone(game, base, retired)) return;
    const clubId = ps ? ps.clubId : base.clubId;
    // Free agents have their own tab; the academy is yours.
    if (!clubId || clubId === me || !clubs.has(clubId)) return;
    // Already yours, out on loan (a loan-back included), or already agreed to
    // join a club in the next window: none of them is for sale here.
    if (ps?.loan?.parentClubId === me || ps?.futureMove) return;
    out.push({ base, ps, clubId });
  };
  for (const base of game.data.players) consider(base);
  for (const base of s.youthPlayers || []) consider(base);
  return out;
}

/**
 * The position filter matches a player's natural position. Players who can
 * also cover it (a winger listed at ST) come in only when `alt` is ticked, so
 * a search for strikers lists strikers.
 */
export function playsAt(base, ps, f) {
  if (!f.pos || base.pos === f.pos) return true;
  return !!f.alt && ((base.alt || []).includes(f.pos) || (ps?.altLearned || []).includes(f.pos));
}

const DEFAULT_FILTER = { text: '', pos: '', maxValue: 0, maxAge: 40, minOvr: 60, minPot: 0,
                         league: '', nation: '' };

/** Transfer search: the best 300 who match, rated highest first. */
export function searchTransfers(game, filter = {}) {
  const f = { ...DEFAULT_FILTER, ...filter };
  const me = game.save.manager.clubId;
  const text = searchName(f.text);
  const rankOf = rosterRanks(game);
  const out = [];

  for (const { base, ps, clubId } of scoutablePlayers(game)) {
    const ovr = ps?.ovr ?? base.ovr;
    const pot = ps?.pot ?? base.pot;
    const age = ps?.age ?? base.age;
    if (ovr < f.minOvr || pot < (f.minPot || 0) || age > f.maxAge) continue;
    if (f.nation && base.nat !== f.nation) continue;
    if (!playsAt(base, ps, f)) continue;
    if (text && !searchName(base.name).includes(text)
        && !searchName(base.fullName).includes(text)) continue;
    if (f.league && game.data.clubById.get(clubId)?.league !== f.league) continue;
    const price = quickPrice(game, rankOf, base, clubId, me);
    if (f.maxValue && price > f.maxValue) continue;

    out.push({ ...(game.player(base.id) || base), price });
    if (out.length > 4000) break;
  }

  out.sort((a, b) => b.ovr - a.ovr);
  return out.slice(0, 300);
}

/**
 * Loan search: players a club would actually lend. This runs the same gate the
 * enquiry runs, so the list cannot promise somebody the model will refuse.
 * Returns {rows, total}: the best 250 by potential, and how many matched.
 */
export function searchLoans(game, filter = {}) {
  const f = { text: '', pos: '', maxAge: 24, ...filter };
  const text = searchName(f.text);

  // Squad standing needs each selling club's roster in rating order; building
  // that per player would mean thousands of rebuilds, so each club is ordered
  // once and reused.
  const rankOf = rosterRanks(game);

  const out = [];
  for (const { base, ps, clubId } of scoutablePlayers(game)) {
    const age = ps?.age ?? base.age;
    const ovr = ps?.ovr ?? base.ovr;
    if (age > f.maxAge || ovr < 58) continue;
    if (!playsAt(base, ps, f)) continue;
    if (text && !searchName(base.name).includes(text)) continue;

    const club = game.data.clubById.get(clubId);
    const live = ps || game.effectiveState(base.id);
    if (!live) continue;
    if (!loanEligibility(live, rankOf(clubId, base.id), club?.rep ?? 60).ok) continue;

    out.push({ ...(game.player(base.id) || base), live, clubName: club?.name || '' });
    if (out.length > 400) break;
  }
  out.sort((a, b) => (b.live?.pot ?? b.pot) - (a.live?.pot ?? a.pot));
  return { rows: out.slice(0, 250), total: out.length };
}

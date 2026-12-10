/* Season structure: fixture lists, the calendar, league tables and cup brackets. */

import { shuffle } from '../core/rng.js';
import { decisiveMargin } from './europe.js';

/* ------------------------------------------------------------- fixtures */

/**
 * Double round-robin by the circle method. Every club plays every other home and
 * away; the second half mirrors the first with the venues swapped.
 */
export function buildFixtures(clubIds, rng) {
  let ids = shuffle(rng, clubIds);
  const bye = ids.length % 2 === 1;
  if (bye) ids = ids.concat([null]);

  const n = ids.length;
  const half = n / 2;
  const pairs = [];
  let arr = ids.slice();

  // Circle method: who plays whom. Venues are decided afterwards.
  for (let r = 0; r < n - 1; r++) {
    const round = [];
    for (let i = 0; i < half; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a == null || b == null) continue;
      round.push([a, b]);
    }
    pairs.push(round);
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }

  const first = assignVenues(pairs);
  // The second half is the first with every tie reversed, which keeps everyone
  // level at home and away. Playing those rounds back to front matters: taken in
  // order, the last round of the first half and the first of the second can land
  // a club at the same venue twice and stretch a run across the seam. Reversed,
  // round 20 is always the inverse of round 19, so the alternation holds.
  const second = first.map((rd) => rd.map((f) => ({ home: f.away, away: f.home }))).reverse();
  return first.concat(second);
}

/**
 * Decide home and away for each tie.
 *
 * Deriving venues from the circle method's slot index looks right and is not: a
 * club advances one slot per round, so any parity rule based on that index comes
 * out the same round after round, and a club can end up with its first eighteen
 * matches at home. Instead this walks the rounds and picks greedily — whoever is
 * more overdue a home match gets it, and a club is never given a third straight
 * match at the same venue if the other way round is available.
 */
function assignVenues(pairs) {
  const played = new Map();   // clubId -> {home, away, run: +n at home / -n away}
  const of = (id) => {
    let st = played.get(id);
    if (!st) played.set(id, (st = { home: 0, away: 0, run: 0 }));
    return st;
  };

  return pairs.map((round) => round.map(([a, b]) => {
    const sa = of(a), sb = of(b);
    const stuck = (st) => Math.abs(st.run) >= 2;

    let aAtHome;
    if (stuck(sa) || stuck(sb)) {
      // Somebody has to break a run; if both are stuck they want opposite things
      // and whoever is deeper into theirs gets first call.
      const wantA = stuck(sa) ? sa.run < 0 : sb.run > 0;
      const wantB = stuck(sb) ? sb.run < 0 : sa.run > 0;
      aAtHome = wantA === wantB ? Math.abs(sa.run) >= Math.abs(sb.run) ? wantA : !wantB
                                : wantA;
    } else {
      // Nobody is stuck: give it to whoever is furthest behind on home matches,
      // and failing that to whoever played away last.
      const debtA = sa.away - sa.home, debtB = sb.away - sb.home;
      aAtHome = debtA !== debtB ? debtA > debtB : sa.run <= sb.run;
    }

    const home = aAtHome ? a : b;
    const away = aAtHome ? b : a;
    const hs = of(home), as = of(away);
    hs.home++; hs.run = hs.run >= 0 ? hs.run + 1 : 1;
    as.away++; as.run = as.run <= 0 ? as.run - 1 : -1;
    return { home, away };
  }));
}

/* --------------------------------------------------------------- tables */

/** `seed` is the club's reputation: it breaks ties, so before a ball is kicked the
 *  table reads like a pre-season prediction rather than an alphabetical list. */
export function emptyRow(clubId, seed = 0) {
  return { clubId, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, seed, form: [] };
}

export function applyResult(table, res) {
  const h = table[res.homeId], a = table[res.awayId];
  if (!h || !a) return;
  h.p++; a.p++;
  h.gf += res.homeGoals; h.ga += res.awayGoals;
  a.gf += res.awayGoals; a.ga += res.homeGoals;
  if (res.homeGoals > res.awayGoals) {
    h.w++; a.l++; h.pts += 3; h.form.push('W'); a.form.push('L');
  } else if (res.homeGoals < res.awayGoals) {
    a.w++; h.l++; a.pts += 3; a.form.push('W'); h.form.push('L');
  } else {
    h.d++; a.d++; h.pts++; a.pts++; h.form.push('D'); a.form.push('D');
  }
  if (h.form.length > 8) h.form.shift();
  if (a.form.length > 8) a.form.shift();
}

/** Points, then goal difference, then goals scored — the usual order. */
export function standings(table) {
  return Object.values(table).slice().sort((x, y) =>
    y.pts - x.pts ||
    (y.gf - y.ga) - (x.gf - x.ga) ||
    y.gf - x.gf ||
    (y.seed ?? 0) - (x.seed ?? 0) ||
    x.clubId.localeCompare(y.clubId));
}

export const positionOf = (table, clubId) =>
  standings(table).findIndex((r) => r.clubId === clubId) + 1;

/* ----------------------------------------------------------------- cups */

/**
 * A straight knockout bracket. Clubs are seeded loosely by reputation so the big
 * sides don't all meet in round one, then drawn at random inside their band.
 */
export function buildCup(clubIds, rng, { name, id, legs = 1 }) {
  const size = 2 ** Math.ceil(Math.log2(clubIds.length));
  const entrants = shuffle(rng, clubIds);
  return {
    id, name, legs,
    round: 0,
    roundNames: roundNames(size),
    alive: entrants,
    ties: [], byes: [],
    results: [],
    winner: null,
    eliminated: {},
  };
}

function roundNames(size) {
  const names = [];
  let n = size;
  while (n > 1) {
    names.push(n === 2 ? 'Final' : n === 4 ? 'Semi-final' : n === 8 ? 'Quarter-final'
               : n === 16 ? 'Round of 16' : `Round of ${n}`);
    n /= 2;
  }
  return names;
}

/** Draw the next round's ties from whoever is still alive. */
export function drawCupRound(cup, rng) {
  const pool = shuffle(rng, cup.alive);
  const tieCount = pool.length - 2 ** (Math.ceil(Math.log2(pool.length)) - 1);
  cup.byes = pool.splice(tieCount * 2);
  const ties = [];
  for (let i = 0; i + 1 < pool.length; i += 2) {
    ties.push({ home: pool[i], away: pool[i + 1], played: false, decider: singleLegDecider() });
  }
  cup.ties = ties;
  return ties;
}

/* A single-leg knockout tie is settled on the night: level after 90 means extra
 * time, level after 120 means penalties. This is the same decider the European
 * finals pass to the engine, marked single so the report doesn't call it an
 * aggregate. Without it the engine stops at 90 and a draw has no real winner. */
export const singleLegDecider = () => ({ home: 0, away: 0, awayGoals: false, single: true });

/** Give every unplayed tie of a domestic cup its decider. Ties drawn by saves
 *  from before deciders existed are repaired here before they are played. */
export function ensureCupDeciders(cup) {
  if (!cup || cup.europe) return;
  for (const tie of cup.ties || []) if (!tie.played && !tie.decider) tie.decider = singleLegDecider();
}

export function recordCupResult(cup, res) {
  const tie = cup.ties.find((t) =>
    !t.played && t.home === res.homeId && t.away === res.awayId);
  if (!tie) return null;
  tie.played = true;
  tie.homeGoals = res.homeGoals;
  tie.awayGoals = res.awayGoals;

  // The winner is whoever the engine's decider produced: the score after 90 or
  // 120 minutes, then the shootout. Nothing here invents a result.
  const margin = decisiveMargin(tie.decider || singleLegDecider(), res.homeGoals, res.awayGoals);
  let winner = margin > 0 ? res.homeId : margin < 0 ? res.awayId : res.penWinner;
  if (!winner) {
    // Only a tie drawn by an older save, before deciders existed, and already
    // played without one should reach this. The match is over, so the bracket
    // still needs a club to go through; it is flagged so it is never mistaken for
    // a shootout, and the cup check fails on any flagged tie that had a decider.
    if (tie.decider) console.warn(`Cup tie ${res.homeId} v ${res.awayId} ended level without a winner`);
    winner = res.stats.home.xg >= res.stats.away.xg ? res.homeId : res.awayId;
    tie.undecided = true;
  }
  if (res.extraTime) tie.extraTime = true;
  if (res.shootout) tie.shootout = res.shootout;
  tie.winner = winner;
  cup.eliminated[tie.home === winner ? tie.away : tie.home] = cup.round;
  return winner;
}

/** Advance once every tie in the round has a winner. */
export function closeCupRound(cup) {
  if (!cup.ties.length) return false;
  if (cup.ties.some((t) => !t.played)) return false;

  cup.alive = (cup.byes || []).concat(cup.ties.map((t) => t.winner).filter(Boolean));
  cup.byes = [];
  cup.results.push({ round: cup.round, ties: cup.ties });
  cup.lastRound = { round: cup.round, name: cupRoundName(cup), ties: cup.ties };
  // Clearing the ties is what makes the next round get drawn. Leaving the played
  // ties in place stalls the competition: the next round finds a full, already
  // played list, plays nothing, and closes again immediately.
  cup.ties = [];
  cup.round++;
  if (cup.alive.length === 1) cup.winner = cup.alive[0];
  return true;
}

export const cupRoundName = (cup,round=cup.round) => round<0 ?
  ['First qualifying round','Second qualifying round','Third qualifying round','Qualifying play-offs'][Math.floor((round+8)/2)]+' · '+(round%2?'Second leg':'First leg') :
  cup.roundNames[round] || 'Final';

/* ------------------------------------------------------------- calendar */

const WEEK = 7;

/**
 * Lay the season out across real dates.
 *
 * Day 0 is 1 July. Pre-season runs to mid-August, league rounds take the weekends,
 * and cup rounds drop onto midweeks so they never clash with a league fixture.
 */
export function buildCalendar(leagueRounds, cups, rng, year, friendlies = []) {
  const days = new Map();          // day -> [{type, ...}]
  const add = (day, entry) => {
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(entry);
  };

  // First league weekend: the Saturday nearest 12 August (day 42).
  const july = year == null ? 0 : new Date(Date.UTC(year, 6, 1)).getUTCDay();
  let day = year == null ? 44 : 42 + (6 - (july + 42) % 7 + 7) % 7;
  const weekends = day;

  const european = cups.filter(c => c.europe);
  for (const cup of european) cup.dates.forEach((on,round) => {
    for (const d of on) add(d,{type:'cup',cup:cup.id,round});
  });
  for (const cup of european) (cup.qualDates || []).forEach((dates,index)=>{
    for (const d of dates) add(d,{type:'cup',cup:cup.id,round:index-8});
  });
  for (const f of friendlies) add(f.day, f);
  let week = 0;
  const leagueDays = [];
  for (let r = 0; r < leagueRounds.length; r++) {
    let matchDay = day;
    // A round moved off a European date must not land a day before the next
    // one: every league round keeps at least two clear days after the last.
    const rest = (leagueDays.at(-1) ?? -99) + 3;
    if (european.length && (days.has(matchDay) || matchDay < rest)) {
      // The full division moves together. European competitions can share a
      // date with each other because their registered fields are disjoint.
      const first = rest;
      let distance = 1;
      while (days.has(matchDay) || matchDay < first) {
        const choices = [day+distance,day-distance].filter(d => d >= first && !days.has(d));
        if (choices.length) matchDay=choices[0];
        distance++;
      }
    }
    add(matchDay, { type: 'league', round: r });
    leagueDays.push(matchDay);
    // Two midweek rounds squeezed in keeps a 38-game season inside the year.
    const gap = (r === 9 || r === 24) ? 4 : WEEK;
    if (year == null) day += gap;
    else {
      const midweek = leagueRounds.length > 42 ? r % 3 === 1 : r === 9 || r === 24;
      if (midweek && (july + day) % 7 !== 3) day = weekends + week * WEEK + 4;
      else { week++; day = weekends + week * WEEK + (r % 4 === 1 ? 1 : 0); }
    }
  }
  const seasonEnd = year == null ? day + 10 : Math.max(310, day + 10,...european.map(c => c.dates.at(-1)[0]+4));

  // Cup rounds: midweeks spread between the league's start and its last month.
  for (const cup of cups.filter(c => !c.europe)) {
    const slots = cup.roundNames.length;
    const first = 70, last = seasonEnd - 26;
    let previous = 0;
    for (let r = 0; r < slots; r++) {
      let d = Math.round(first + ((last - first) * r) / Math.max(1, slots - 1));
      // Nudge off any league day, then onto a midweek.
      let guard = 0;
      while ((days.get(d) || []).length && guard++ < 10) d += 1;
      if (year != null) {
        // Reserve a separated midweek for the round, including other cups.
        const target = d;
        const possible = [];
        for (let i = Math.max(48, previous + 2); i < seasonEnd; i++) {
          if (![2, 3, 4].includes((july + i) % 7)) continue;
          if (![i - 1, i, i + 1].some((j) => days.has(j))) possible.push(i);
        }
        possible.sort((a,b) => Math.abs(a - target) - Math.abs(b - target));
        if (possible.length) d = possible[0];
      }
      add(d, { type: 'cup', cup: cup.id, round: r });
      previous = d;
    }
  }

  return {
    days,
    leagueDays,
    seasonEnd,
    transferWindows: [
      { from: 0, to: 62, name: 'Summer' },      // 1 Jul – 1 Sep
      { from: 184, to: 215, name: 'Winter' },   // 1 Jan – 1 Feb
    ],
  };
}

export const entriesOn = (cal, day) => cal.days.get(day) || [];

export const windowOpen = (cal, day) =>
  cal.transferWindows.find((w) => day >= w.from && day <= w.to) || null;

/* ---------------------------------------------------------- prize money */

/** End-of-season league payout, scaled by the division's standing. */
export function prizeMoney(position, size, leagueTier) {
  const share = (size - position + 1) / size;          // 1 for the champions
  const pot = 28_000_000 * Math.max(0.12, leagueTier);
  return Math.round((pot * (0.35 + 0.65 * share * share)) / 100_000) * 100_000;
}

export function leagueOutcome(position, size) {
  if (position === 1) return { kind: 'champions', label: 'Champions' };
  if (position <= 4 && size >= 18) return { kind: 'continental', label: 'Continental qualification' };
  if (position <= 6 && size >= 18) return { kind: 'secondary', label: 'Secondary European place' };
  if (position > size - 3) return { kind: 'relegation', label: 'Relegation' };
  return { kind: 'midtable', label: 'Mid-table' };
}

/* -------------------------------------------------------------- results */

/**
 * One played match from a club's side. A knockout tie settled on penalties is a
 * draw in the score and is counted as a D everywhere a form letter or a W-D-L
 * record is kept (that is how football's records treat it: the
 * shootout decides the tie, not the match). What it does carry is who went
 * through, so every reader can say "won on penalties" next to that D.
 *   letter  'W' | 'D' | 'L' by the score after 90 or 120 minutes
 *   pens    'won' | 'lost' | null, the shootout from this club's side
 *   aet     the match went to extra time
 *   points  3 / 1 / 0, the same reading as the letter
 */
export function resultFor(r, clubId) {
  const home = r.homeId === clubId;
  const my = home ? r.hg : r.ag, th = home ? r.ag : r.hg;
  const letter = my > th ? 'W' : my < th ? 'L' : 'D';
  const pens = r.penWinner ? (r.penWinner === clubId ? 'won' : 'lost') : null;
  const shoot = r.shootout ? (home ? r.shootout : [r.shootout[1], r.shootout[0]]) : null;
  return { my, th, letter, pens, aet: !!(r.extraTime || r.shootout), shootout: shoot,
    points: letter === 'W' ? 3 : letter === 'D' ? 1 : 0 };
}

/** "won 7–6 on penalties", "after extra time" or '' for a club's result. */
export function deciderNote(r, clubId) {
  const f = resultFor(r, clubId);
  if (f.pens && f.shootout) return `${f.pens} ${f.shootout[0]}–${f.shootout[1]} on penalties`;
  return f.aet ? 'after extra time' : '';
}

/** A neutral score line: "0–0 (aet, 7–6 pens)", "2–1 (aet)" or "1–0". */
export function scoreLine(r) {
  const tail = r.shootout ? ` (aet, ${r.shootout[0]}–${r.shootout[1]} pens)`
    : r.extraTime ? ' (aet)' : '';
  return `${r.hg}–${r.ag}${tail}`;
}

/** "the Premier League", but "The National Cup" stays as it is named. */
export const theName = (name) => (/^the\s/i.test(String(name || '')) ? name : `the ${name}`);

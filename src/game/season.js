/* Season structure: fixture lists, the calendar, league tables and cup brackets. */

import { shuffle } from '../core/rng.js';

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
  const rounds = [];
  let arr = ids.slice();

  for (let r = 0; r < n - 1; r++) {
    const fixtures = [];
    for (let i = 0; i < half; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a == null || b == null) continue;
      // Alternate venues round on round so nobody gets a long home run.
      fixtures.push((r + i) % 2 === 0 ? { home: a, away: b } : { home: b, away: a });
    }
    rounds.push(fixtures);
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }

  const second = rounds.map((rd) => rd.map((f) => ({ home: f.away, away: f.home })));
  return rounds.concat(shuffle(rng, second));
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
  // Round the field down to a power of two by giving the strongest clubs a bye.
  let size = 1;
  while (size * 2 <= clubIds.length) size *= 2;
  const entrants = shuffle(rng, clubIds).slice(0, size);

  return {
    id, name, legs,
    round: 0,
    roundNames: roundNames(size),
    alive: entrants,
    ties: [],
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
  const ties = [];
  for (let i = 0; i + 1 < pool.length; i += 2) {
    ties.push({ home: pool[i], away: pool[i + 1], played: false });
  }
  cup.ties = ties;
  return ties;
}

export function recordCupResult(cup, res) {
  const tie = cup.ties.find((t) =>
    !t.played && t.home === res.homeId && t.away === res.awayId);
  if (!tie) return null;
  tie.played = true;
  tie.homeGoals = res.homeGoals;
  tie.awayGoals = res.awayGoals;

  let winner;
  if (res.homeGoals !== res.awayGoals) {
    winner = res.homeGoals > res.awayGoals ? res.homeId : res.awayId;
  } else {
    // Extra time then penalties, decided by the margin the engine already produced.
    tie.extra = true;
    winner = res.penWinner || (res.stats.home.xg >= res.stats.away.xg ? res.homeId : res.awayId);
    tie.pens = true;
  }
  tie.winner = winner;
  cup.eliminated[tie.home === winner ? tie.away : tie.home] = cup.round;
  return winner;
}

/** Advance once every tie in the round has a winner. */
export function closeCupRound(cup) {
  if (!cup.ties.length) return false;
  if (cup.ties.some((t) => !t.played)) return false;

  cup.alive = cup.ties.map((t) => t.winner).filter(Boolean);
  cup.lastRound = { round: cup.round, name: cupRoundName(cup), ties: cup.ties };
  // Clearing the ties is what makes the next round get drawn. Leaving the played
  // ties in place stalls the competition: the next round finds a full, already
  // played list, plays nothing, and closes again immediately.
  cup.ties = [];
  cup.round++;
  if (cup.alive.length === 1) cup.winner = cup.alive[0];
  return true;
}

export const cupRoundName = (cup) => cup.roundNames[cup.round] || 'Final';

/* ------------------------------------------------------------- calendar */

const WEEK = 7;

/**
 * Lay the season out across real dates.
 *
 * Day 0 is 1 July. Pre-season runs to mid-August, league rounds take the weekends,
 * and cup rounds drop onto midweeks so they never clash with a league fixture.
 */
export function buildCalendar(leagueRounds, cups, rng) {
  const days = new Map();          // day -> [{type, ...}]
  const add = (day, entry) => {
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(entry);
  };

  // First league weekend: the Saturday nearest 12 August (day 42).
  let day = 44;
  const leagueDays = [];
  for (let r = 0; r < leagueRounds.length; r++) {
    add(day, { type: 'league', round: r });
    leagueDays.push(day);
    // Two midweek rounds squeezed in keeps a 38-game season inside the year.
    const gap = (r === 9 || r === 24) ? 4 : WEEK;
    day += gap;
  }
  const seasonEnd = day + 10;

  // Cup rounds: midweeks spread between the league's start and its last month.
  for (const cup of cups) {
    const slots = cup.roundNames.length;
    const first = 70, last = seasonEnd - 26;
    for (let r = 0; r < slots; r++) {
      let d = Math.round(first + ((last - first) * r) / Math.max(1, slots - 1));
      // Nudge off any league day, then onto a midweek.
      let guard = 0;
      while ((days.get(d) || []).length && guard++ < 10) d += 1;
      add(d, { type: 'cup', cup: cup.id, round: r });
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

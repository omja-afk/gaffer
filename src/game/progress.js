/* Everything that changes about a player between matches:
 * fitness, sharpness, form, morale, injuries, development and contracts. */

import { clamp, stableUnit, randInt } from '../core/rng.js';
import { realiseChange, ageDrift, ratingDelta, compactAttrs } from './development.js';

export const TRAINING = [
  { id: 'balanced',  name: 'Balanced',               growth: 1.00, fatigue: 1.00, injury: 1.00,
    note: 'Steady progress, no cost.' },
  { id: 'fitness',   name: 'Fitness & Conditioning', growth: 0.85, fatigue: 0.72, injury: 0.75,
    note: 'Keeps legs fresh through a crowded month.' },
  { id: 'attacking', name: 'Attacking Drills',       growth: 1.10, fatigue: 1.12, injury: 1.05,
    note: 'Faster growth, a little more fatigue.' },
  { id: 'defending', name: 'Defensive Shape',        growth: 1.10, fatigue: 1.08, injury: 1.00,
    note: 'Faster growth, a little more fatigue.' },
  { id: 'technical', name: 'Technical Work',         growth: 1.18, fatigue: 1.05, injury: 0.95,
    note: 'The best growth for the fatigue it costs.' },
  { id: 'intense',   name: 'Double Sessions',        growth: 1.38, fatigue: 1.55, injury: 1.50,
    note: 'Quickest development, and half again the injury risk.' },
  { id: 'recovery',  name: 'Recovery',               growth: 0.55, fatigue: 0.40, injury: 0.60,
    note: 'Barely develops anyone, but they come back fit.' },
];

export const trainingById = (id) => TRAINING.find((t) => t.id === id) || TRAINING[0];

const INJURY_TYPES = [
  ['Knock', 2, 6], ['Bruised ribs', 4, 9], ['Dead leg', 3, 8],
  ['Hamstring strain', 10, 28], ['Groin strain', 12, 26], ['Ankle sprain', 14, 35],
  ['Calf strain', 10, 24], ['Twisted knee', 20, 55], ['Torn hamstring', 35, 80],
  ['Broken metatarsal', 50, 100], ['Cruciate ligament damage', 150, 260],
];

export function rollInjury(rng, severityBias = 1) {
  const r = Math.pow(rng(), 2.1 / severityBias);
  const [name, lo, hi] = INJURY_TYPES[Math.min(INJURY_TYPES.length - 1,
    Math.floor(r * INJURY_TYPES.length))];
  return { name, days: randInt(rng, lo, hi) };
}

/** Fresh mutable state for a player at the start of a save. */
export function initPlayerState(p, rng) {
  return {
    id: p.id,
    clubId: p.clubId,
    ovr: p.ovr,
    pot: p.pot,
    age: p.age,
    value: p.value,
    fitness: 0.92 + stableUnit(p.id, 3) * 0.08,
    sharpness: 0.55 + stableUnit(p.id, 4) * 0.2,
    morale: 0.6 + stableUnit(p.id, 5) * 0.2,
    form: 6.4,
    recent: [],
    injury: null,
    bannedMatches: 0,
    yellowsRunning: 0,
    training: 'balanced',
    xp: 0,
    contract: {
      wage: p.wage,
      years: 1 + Math.floor(stableUnit(p.id, 6) * 4),
      release: stableUnit(p.id, 9) < 0.25 ? Math.round(p.value * (1.4 + stableUnit(p.id, 10))) : 0,
    },
    listed: false,
    unhappy: null,
    season: blankSeason(),
    career: { apps: 0, goals: 0, assists: 0, trophies: [] },
  };
}

export const blankSeason = () => ({
  apps: 0, starts: 0, minutes: 0, goals: 0, assists: 0,
  ratingSum: 0, yellows: 0, reds: 0, motm: 0, cleanSheets: 0,
});

export const avgRating = (s) => (s.apps ? s.ratingSum / s.apps : 0);

/** Match condition: what the engine multiplies a player's rating by. */
export const conditionOf = (ps) =>
  clamp(ps.fitness * (0.80 + 0.20 * ps.sharpness) * (0.92 + 0.16 * ps.morale), 0.3, 1.08);

export const isAvailable = (ps) =>
  !ps.injury && ps.bannedMatches <= 0;

/* ------------------------------------------------------------ daily tick */

export function dailyTick(ps, rng, ctx) {
  // Injuries heal.
  if (ps.injury) {
    ps.injury.days--;
    ps.fitness = clamp(ps.fitness - 0.004, 0.25, 1);
    ps.sharpness = clamp(ps.sharpness - 0.012, 0.15, 1);
    if (ps.injury.days <= 0) {
      ps.injury = null;
      ps.fitness = Math.max(ps.fitness, 0.70);
      return { recovered: true };
    }
    return null;
  }

  const tr = trainingById(ps.training);

  // Rest and recovery between matches.
  const rest = 0.055 / tr.fatigue;
  ps.fitness = clamp(ps.fitness + rest, 0, 1);

  // Sharpness only comes from minutes; training alone can't replace matches.
  ps.sharpness = clamp(ps.sharpness - 0.004 + (ctx?.trainedToday ? 0.006 : 0), 0.1, 1);

  // Training injuries.
  const risk = 0.0016 * tr.injury * (1.5 - ps.fitness) * (ps.age > 31 ? 1.4 : 1);
  if (rng() < risk) {
    const inj = rollInjury(rng, 0.7);
    ps.injury = inj;
    return { injured: inj };
  }
  return null;
}

/* ------------------------------------------------------- after a match */

export function applyMatchToPlayer(ps, line, rng) {
  const played = line.minutes > 0;
  if (!played) {
    ps.sharpness = clamp(ps.sharpness - 0.015, 0.1, 1);
    ps.morale = clamp(ps.morale - 0.012, 0, 1);
    return;
  }

  const s = ps.season;
  s.apps++;
  if (!line.cameOn) s.starts++;
  s.minutes += line.minutes;
  s.goals += line.goals;
  s.assists += line.assists;
  s.ratingSum += line.rating;
  s.yellows += line.yellow >= 1 ? 1 : 0;
  s.reds += line.red ? 1 : 0;
  ps.career.apps++;
  ps.career.goals += line.goals;
  ps.career.assists += line.assists;

  ps.recent.push(line.rating);
  if (ps.recent.length > 6) ps.recent.shift();
  ps.form = ps.recent.reduce((a, b) => a + b, 0) / ps.recent.length;

  ps.fitness = clamp(ps.fitness - (line.minutes / 90) * (0.26 + (1 - line.stamina) * 0.16), 0.2, 1);
  ps.sharpness = clamp(ps.sharpness + (line.minutes / 90) * 0.17, 0, 1);

  const moraleSwing = (line.rating - 6.5) * 0.05 + line.goals * 0.04;
  ps.morale = clamp(ps.morale + moraleSwing, 0.05, 1);

  // A good performance nudges development along. This shares the `xp` counter with
  // weeklyDevelopment, so it has to be on the same scale — a full match played well
  // is worth a fraction of a rating point's progress, not most of one.
  ps.xp += (line.minutes / 90) * Math.max(0, line.rating - 6.6) * 0.008;

  // Suspensions: five bookings, or a straight red.
  if (line.yellow >= 1) {
    ps.yellowsRunning += 1;
    if (ps.yellowsRunning >= 5) { ps.bannedMatches += 1; ps.yellowsRunning = 0; }
  }
  if (line.red) ps.bannedMatches += line.yellow >= 2 ? 1 : 3;

  if (line.injured && line.injuryDays > 0) {
    ps.injury = { name: rollInjury(rng, 1).name, days: line.injuryDays };
  }
}

/* ----------------------------------------------------------- development */

/**
 * Weekly development. Young players with a gap to their ceiling and plenty of
 * minutes improve; players past 30 decline whatever they do.
 *
 * Returns the rating change, if any, so the caller can post news about it.
 */
export function weeklyDevelopment(ps, rng, ctx = {}) {
  const tr = trainingById(ps.training);
  const gap = ps.pot - ps.ovr;
  const age = ps.age;
  const minutesShare = clamp(ctx.minutesShare ?? 0.5, 0, 1);
  const facility = ctx.facility ?? 1;

  // Rate per week, per point of unrealised potential. A regular 19-year-old with
  // ten points to find gains roughly five or six over a season; a 26-year-old with
  // two to find gains about one.
  const rate = age <= 20 ? 0.016
             : age <= 23 ? 0.013
             : age <= 26 ? 0.008
             : age <= 29 ? 0.004
             : 0.0015;
  let delta = rate * gap;

  // Minutes are the single biggest driver of a young player's progress.
  delta *= 0.35 + minutesShare * 1.1;
  delta *= tr.growth * facility;
  delta *= 0.8 + ps.morale * 0.4;
  if (ps.injury) delta *= 0.15;

  // Ceiling on how fast anyone can improve: a little over six rating points in a
  // season. Without it a 16-year-old with twenty points of headroom who plays every
  // week closes most of that gap in one year.
  delta = Math.min(delta, 0.15);

  // Decline, steepening with age: around a point a season at 31, two or so at 34,
  // three by 37. A player who has stopped playing falls away faster, and the very
  // best manage their decline better than squad players do.
  if (age >= 30) {
    const over = age - 29;
    const resilience = ps.ovr >= 84 ? 0.55 : ps.ovr >= 78 ? 0.75 : 1;
    delta -= 0.009 * over * (1 + over * 0.04) * resilience
             * (0.75 + (1 - minutesShare) * 0.45);
  }

  // Match performances bank into ps.xp as they happen; spend that here so a
  // player who keeps playing well develops faster than one who only trains well.
  // Moving development onto attributes orphaned this counter until it was spent
  // somewhere, and good form briefly stopped counting for anything.
  delta += ps.xp || 0;
  ps.xp = 0;

  const moved = delta + (rng() - 0.5) * 0.02;

  // Spend it on actual attributes rather than on the headline number. The
  // weighted movement of what his position is rated on comes to `moved`, so the
  // calibrated curve above still decides how fast he develops — it just decides
  // it through his legs, his touch and his reading of the game.
  const base = ctx.base;
  if (base) {
    const headroom = ps.ovr < ps.pot || moved < 0;
    if (headroom) realiseChange(ps, base, moved, rng, ctx.pos || base.pos);
    ageDrift(ps, base, rng, ctx.pos || base.pos);
    compactAttrs(ps);

    const before = ps.ovr;
    ps.ovr = clamp(Math.round(base.ovr + ratingDelta(ps, base, ctx.pos || base.pos)), 40, 99);
    if (ps.ovr > ps.pot) ps.ovr = ps.pot;
    const change = ps.ovr - before;

    if (change > 0 && age <= 21 && ps.ovr >= ps.pot - 1 && rng() < 0.16) {
      ps.pot = Math.min(96, ps.pot + 1 + (rng() < 0.3 ? 1 : 0));
    }
    return change;
  }

  // No attribute data to hand (an invented youngster, say) — move the rating
  // directly, which is what the old model did for everyone.
  ps.xp = moved;
  let change = 0;
  while (ps.xp >= 1 && ps.ovr < ps.pot) { ps.ovr++; ps.xp -= 1; change++; }
  while (ps.xp <= -1 && ps.ovr > 40) { ps.ovr--; ps.xp += 1; change--; }
  if (change > 0 && age <= 21 && ps.ovr >= ps.pot - 1 && rng() < 0.16) {
    ps.pot = Math.min(96, ps.pot + 1 + (rng() < 0.3 ? 1 : 0));
  }
  return change;
}

/** Market value follows rating, age and the ceiling still to come. */
export function revalue(ps, base) {
  const dOvr = ps.ovr - base.ovr;
  const ageFactor = ps.age <= 23 ? 1.12 : ps.age <= 27 ? 1.0 : ps.age <= 30 ? 0.78 : 0.42;
  const potFactor = 1 + Math.max(0, ps.pot - ps.ovr) * (ps.age <= 23 ? 0.05 : 0.018);
  const formFactor = clamp(0.9 + (ps.form - 6.4) * 0.07, 0.82, 1.3);
  const v = base.value * Math.pow(1.19, dOvr) * (ageFactor / (base.age <= 23 ? 1.12
            : base.age <= 27 ? 1.0 : base.age <= 30 ? 0.78 : 0.42)) * potFactor * formFactor;
  ps.value = Math.max(20_000, Math.round(v / 50_000) * 50_000 || 50_000);
  return ps.value;
}

/* -------------------------------------------------------------- contracts */

export const contractExpiring = (ps) => ps.contract.years <= 1;

/** What a player wants to re-sign: better players and better form ask for more. */
export function renewalDemand(ps, base, clubRep) {
  const standing = clamp((ps.ovr - 60) / 32, 0, 1.4);
  const formBump = clamp((ps.form - 6.4) * 0.09, -0.12, 0.3);
  const repBump = clamp((clubRep - 55) / 180, -0.15, 0.25);
  const wage = Math.round(ps.contract.wage * (1.12 + standing * 0.4 + formBump - repBump) / 500) * 500;
  return {
    wage: Math.max(ps.contract.wage, wage),
    years: ps.age >= 31 ? 1 + (ps.ovr > 80 ? 1 : 0) : ps.age <= 23 ? 4 : 3,
    signingBonus: Math.round(wage * 12),
  };
}

/** How content a player is — drives transfer requests and renewal willingness. */
export function happiness(ps, ctx = {}) {
  const reasons = [];
  let score = 0.5;

  const share = ctx.minutesShare ?? 0.5;
  if (ps.ovr >= (ctx.squadAvg ?? 70) + 4 && share < 0.3) {
    score -= 0.28; reasons.push('is not playing enough for a player of his standing');
  } else if (share < 0.15) {
    score -= 0.15; reasons.push('wants more minutes');
  } else if (share > 0.6) {
    score += 0.12;
  }

  if (ctx.leaguePosition && ctx.leagueSize) {
    const third = ctx.leagueSize / 3;
    if (ctx.leaguePosition <= third) score += 0.12;
    else if (ctx.leaguePosition > ctx.leagueSize - third) {
      score -= 0.14; reasons.push('is unconvinced by the club\'s league position');
    }
  }

  if (contractExpiring(ps)) { score -= 0.1; reasons.push('wants his future resolved'); }
  if (ps.listed) { score -= 0.2; reasons.push('knows he has been made available'); }

  score += (ps.morale - 0.5) * 0.4;
  return { score: clamp(score, 0, 1), reasons };
}

/* Everything that changes about a player between matches:
 * fitness, sharpness, form, morale, injuries, development and contracts. */

import { clamp, stableUnit, randInt } from '../core/rng.js';
import { realiseChange, ageDrift, ratingDelta, compactAttrs, trainSkillFocus, growthProfile, positionFall } from './development.js';

export const TRAINING = [
  { id: 'balanced',  name: 'Balanced',               growth: 1.00, fatigue: 1.00, injury: 1.00,
    note: 'Steady progress, no cost.' },
  { id: 'fitness', skills:['stamina', 'strength', 'sprintSpeed', 'acceleration'],   name: 'Fitness & Conditioning', growth: 0.85, fatigue: 0.72, injury: 0.75,
    note: 'Keeps legs fresh through a crowded month.' },
  { id: 'attacking', skills:['finishing', 'positioning', 'shotPower', 'crossing'], name: 'Attacking Drills',       growth: 1.10, fatigue: 1.12, injury: 1.05,
    note: 'Faster growth, a little more fatigue.' },
  { id: 'defending', skills:['interceptions', 'marking', 'standTackle', 'slideTackle'], name: 'Defensive Shape',        growth: 1.10, fatigue: 1.08, injury: 1.00,
    note: 'Faster growth, a little more fatigue.' },
  { id: 'technical', skills:['shortPass', 'longPass', 'ballControl', 'dribbling'], name: 'Technical Work',         growth: 1.18, fatigue: 1.05, injury: 0.95,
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
    squadRole: null,       // set by the manager; null means "work it out from his rating"
    xp: 0,
    contract: {
      wage: p.wage, wageOrigin: 'opening',
      years: 1 + Math.floor(stableUnit(p.id, 6) * 4),
      release: stableUnit(p.id, 9) < 0.25 ? Math.round(p.value * (1.4 + stableUnit(p.id, 10))) : 0,
    },
    listed: false,
    unhappy: null,
    season: blankSeason(),
    career: { apps: 0, goals: 0, assists: 0, trophies: [] },
  };
}

/* One set of counting stats. The same shape is used for a whole season and for
 * each competition inside it, so a single function can credit both and they
 * cannot drift apart. */
export const blankLine = () => ({
  apps: 0, starts: 0, minutes: 0, goals: 0, assists: 0,
  ratingSum: 0, yellows: 0, reds: 0, motm: 0, cleanSheets: 0,
});

export const blankSeason = () => ({ ...blankLine(), byComp: {} });

export const avgRating = (s) => (s && s.apps ? s.ratingSum / s.apps : 0);

/* ---------------------------------------------------- per competition */

/**
 * The competition a fixture belongs to.
 *
 * Cup fixtures carry the round in their name — "FA Cup · Quarter-Finals" — and
 * a player's record is kept by competition, not by round, or a cup run would
 * come out as five separate one-game competitions.
 */
export const competitionKey = (name) =>
  String(name || '').split(' · ')[0].trim() || 'League';

/** A competition's line inside a season, created the first time it is needed. */
export function compLine(season, competition) {
  if (!season || !competition) return null;
  const by = (season.byComp || (season.byComp = {}));
  const key = competitionKey(competition);
  return (by[key] || (by[key] = blankLine()));
}

/**
 * Credit a counting stat to the season and to the competition within it.
 *
 * Every increment goes through here. Writing the season total in one place and
 * the competition line in another is how the two end up disagreeing, and a
 * player whose competition rows do not add up to his season is worse than no
 * breakdown at all.
 */
export function credit(season, competition, field, n = 1) {
  if (!season) return;
  season[field] = (season[field] || 0) + n;
  const line = compLine(season, competition);
  if (line) line[field] = (line[field] || 0) + n;
}

/**
 * The season's competitions, best first, as rows to print.
 *
 * Careers that were being played before stats were split keep their totals and
 * start the breakdown from the next match, which is why a row can add up to
 * less than the season line above it.
 */
export function competitionRows(season) {
  if (!season?.byComp) return [];
  return Object.entries(season.byComp)
    .filter(([, l]) => l.apps > 0)
    .map(([name, l]) => ({ name, ...l, avg: avgRating(l) }))
    .sort((a, b) => b.apps - a.apps);
}

/* An empty line, for a competition a player has not appeared in. Frozen so a
 * caller cannot write to the shared blank by accident. */
export const EMPTY_LINE = Object.freeze(blankLine());

/**
 * One competition's line out of a season, or the whole season for 'all'.
 *
 * Returns the empty line rather than null for a competition the player has not
 * featured in, so a table can read `.goals` off it without a guard on every
 * column.
 */
export function lineFor(season, comp) {
  if (!season) return EMPTY_LINE;
  if (!comp || comp === 'all') return season;
  return (season.byComp || {})[competitionKey(comp)] || EMPTY_LINE;
}

/** How much of the season is missing from the breakdown, for saves predating it. */
export const unattributedApps = (season) =>
  Math.max(0, (season?.apps || 0)
    - competitionRows(season).reduce((a, r) => a + r.apps, 0));

/* --------------------------------------------------------- squad status */

/**
 * What the player has been told his place in the side is.
 *
 * `expect` is the share of available minutes that promise implies; a player
 * getting far less than his role suggests grows unhappy, and one who never
 * expected to play does not. Saying it out loud is the manager's job, so the
 * default is read off his standing in the squad until somebody sets it.
 */
export const SQUAD_ROLES = [
  { id: 'crucial',   name: 'Crucial',   expect: 0.78,
    note: 'He starts when fit, and he knows it.' },
  { id: 'important', name: 'Important', expect: 0.56,
    note: 'In the side most weeks.' },
  { id: 'rotation',  name: 'Rotation',  expect: 0.32,
    note: 'In and out, and content with it.' },
  { id: 'sporadic',  name: 'Sporadic',  expect: 0.12,
    note: 'Cover. He will not expect much football.' },
  { id: 'surplus',   name: 'Surplus',   expect: 0.03,
    note: 'Not in the manager\u2019s plans. He will want to leave.' },
];
export const squadRoleById = (id) => SQUAD_ROLES.find((r) => r.id === id) || SQUAD_ROLES[2];

/** His role, or the one his standing implies while nobody has set it. */
export function squadRoleOf(ps, squadAvg) {
  if (ps.squadRole) return squadRoleById(ps.squadRole);
  const avg = squadAvg ?? ps.ovr;
  const d = ps.ovr - avg;
  return squadRoleById(d >= 3 ? 'crucial' : d >= -1 ? 'important'
    : d >= -5 ? 'rotation' : 'sporadic');
}

/* The four things that make a player more or less than his rating on the day,
 * each as a multiplier on it, and what each one reads at its neutral value.
 * Keeping them separate — rather than one opaque "condition" number — is what
 * lets the profile show you *why* a man is playing below himself. */
export const FACTORS = {
  fitness:   { label: 'Physical condition', f: (ps) => clamp(ps.fitness, 0.25, 1), neutral: 1 },
  sharpness: { label: 'Match sharpness', f: (ps) => 0.80 + 0.20 * ps.sharpness, neutral: 1 },
  morale:    { label: 'Morale',        f: (ps) => 0.92 + 0.16 * ps.morale, neutral: 0.92 + 0.16 * 0.6 },
  form:      { label: 'Form',          f: (ps) => 0.96 + clamp((ps.form - 6.4) * 0.012, -0.04, 0.055),
                                       neutral: 0.96 },
};

/** Match condition: what the engine multiplies a player's rating by. */
export const conditionOf = (ps) =>
  clamp(FACTORS.fitness.f(ps) * FACTORS.sharpness.f(ps)
      * FACTORS.morale.f(ps) * (FACTORS.form.f(ps) / FACTORS.form.neutral),
        0.3, 1.08);

/* How much of a player's rating is actually on the day. The engine damps
 * condition hard — a man at 70% is not 70% of a footballer — and the same
 * damping has to be used here or the screen would report a world-class
 * defender as a 60 for having had a busy week. */
const CONDITION_FLOOR = 0.80, CONDITION_SWING = 0.20;

/**
 * The same number, broken into the parts the profile prints.
 *
 * Each delta is "what this factor alone is worth to him today, in rating
 * points": the factor at its real value against the same factor at neutral,
 * through the identical damping the engine applies. They are read off the very
 * multipliers it uses, so the card cannot flatter a player the simulation is
 * quietly punishing.
 */
export function ovrBreakdown(ps, baseOvr) {
  const ovr = baseOvr ?? ps.ovr;
  const out = { base: Math.round(ovr) };
  let product = 1;
  for (const [k, F] of Object.entries(FACTORS)) {
    const ratio = F.f(ps) / F.neutral;
    out[k] = Math.round(ovr * CONDITION_SWING * (ratio - 1));
    product *= ratio;
  }
  out.total = out.fitness + out.sharpness + out.morale + out.form;
  out.effective = Math.round(
    ovr * (CONDITION_FLOOR + CONDITION_SWING * clamp(product, 0.3, 1.08)));
  return out;
}

const band = (v, steps) => steps.find((s) => v >= s[0])?.[1] ?? steps[steps.length - 1][1];

export const formLabel = (ps) => band(ps.form,
  [[7.3, 'Excellent'], [6.9, 'Good'], [6.2, 'OK'], [5.8, 'Poor'], [-1, 'Bad']]);
export const moraleLabel = (ps) => band(ps.morale,
  [[0.86, 'Ecstatic'], [0.68, 'Happy'], [0.46, 'Content'], [0.28, 'Unsettled'], [-1, 'Unhappy']]);
export const sharpnessLabel = (ps) => band(ps.sharpness,
  [[0.82, 'Sharp'], [0.6, 'Match-ready'], [0.38, 'Rusty'], [-1, 'Very Rusty']]);
export const conditionLabel = (ps) => (ps.injury ? 'Injured'
  : ps.bannedMatches > 0 ? 'Suspended'
  : band(ps.fitness, [[0.88, 'Ready to Play'], [0.72, 'Fit'], [0.55, 'Tired'], [-1, 'Exhausted']]));

export const isAvailable = (ps) =>
  !ps.injury && ps.bannedMatches <= 0;

/* ------------------------------------------------------------ daily tick */

export function dailyTick(ps, rng, ctx) {
  // Injuries heal.
  if (ps.injury) {
    ps.injury.days--;
    if (ps.season) ps.season.injuredDays = (ps.season.injuredDays || 0) + 1;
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

/* ------------------------------------------------------ the summer review */

/**
 * Re-rate a player's ceiling from the season he actually had.
 *
 * Potential used to be fixed for life: a twenty-year-old who led the line to a
 * European trophy kept the same ceiling as one who never left the bench. Scouts
 * revise it every summer from minutes, average rating and age.
 *  - Young players who play and play well have their ceiling raised (up to +3).
 *    A youngster who is not picked keeps his; not playing at 19 is normal.
 *  - In his prime, a standout season raises it a point or two, a poor one drops it.
 *  - From 22, two straight seasons of barely playing cost potential.
 * Returns the change, so the caller can report it.
 */
export function seasonPotentialReview(ps, availableMinutes) {
  const s = ps.season || {};
  const share = availableMinutes > 0 ? clamp((s.minutes || 0) / availableMinutes, 0, 1) : 0;
  const raw = avgRating(s), age = ps.age, before = ps.pot;
  // Consistency counts: a steady run of sevens is worth more than tens and fives.
  const spread = s.apps >= 12 && s.ratingSq ? Math.sqrt(Math.max(0, s.ratingSq / s.apps - raw * raw)) : 0.8;
  const avg = raw + (spread < 0.6 ? 0.06 : spread > 1.05 ? -0.06 : 0);
  // A late bloomer is judged as a younger player; an early developer as an older one.
  const stage = age - growthProfile(ps).shift;
  let change = 0;
  const big = Object.keys(s.byComp || {}).some((k) =>
    /champions|europa|conference|libertadores|sudamericana/i.test(k) && s.byComp[k].apps >= 4);

  // Thresholds follow the engine's own spread of season averages for regulars:
  // median about 6.4, top tenth 6.85, top fiftieth 7.1, bottom tenth 5.95.
  if (stage <= 21) {
    if (share >= 0.35 && avg >= 6.55) change = 1 + (avg >= 6.8 ? 1 : 0) + (share >= 0.6 && avg >= 6.95 ? 1 : 0);
    else if (share >= 0.35 && avg < 5.95) change = -1;
  } else if (stage <= 27) {
    if (share >= 0.5 && avg >= 6.75) change = 1 + (avg >= 7.0 ? 1 : 0);
    else if (share >= 0.4 && avg < 5.95) change = -1;
  } else if (stage <= 30) {
    if (share >= 0.5 && avg >= 6.95) change = 1;
  }
  if (change > 0 && big) change += 1;
  // World-class ceilings are hard to raise further.
  if (change > 0 && ps.pot >= 92) change -= 1;
  // What the season already earned him during it is not counted twice.
  if (change > 0) change = Math.max(0, change - (s.potUp || 0));
  ps.potXp = 0;

  // A season mostly lost to injury costs a developing player some of his ceiling.
  if (age >= 23 && (s.injuredDays || 0) >= 120) change -= 1;

  // Wasting years on the bench.
  if (age >= 22 && share < 0.15) {
    ps.benchSeasons = (ps.benchSeasons || 0) + 1;
    if (ps.benchSeasons >= 2) change -= age >= 25 ? 2 : 1;
  } else ps.benchSeasons = 0;

  ps.pot = clamp(Math.round(ps.pot + clamp(change, -3, 3)), ps.ovr, 96);
  // Past his peak, his ceiling is what he is now, give or take a point.
  if (age >= 31 + Math.max(0, growthProfile(ps).decline)) ps.pot = Math.max(ps.ovr, Math.min(ps.pot, ps.ovr + 1));
  return ps.pot - before;
}

/* ------------------------------------------------------- after a match */

export function applyMatchToPlayer(ps, line, rng, competition) {
  const played = line.minutes > 0;
  if (!played) {
    ps.sharpness = clamp(ps.sharpness - 0.015, 0.1, 1);
    ps.morale = clamp(ps.morale - 0.012, 0, 1);
    return;
  }

  const s = ps.season;
  const c = competition;
  credit(s, c, 'apps');
  if (!line.cameOn) credit(s, c, 'starts');
  credit(s, c, 'minutes', line.minutes);
  credit(s, c, 'goals', line.goals);
  credit(s, c, 'assists', line.assists);
  credit(s, c, 'ratingSum', line.rating);
  s.ratingSq = (s.ratingSq || 0) + line.rating * line.rating;
  if (line.yellow >= 1) credit(s, c, 'yellows');
  if (line.red) credit(s, c, 'reds');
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
  // Big nights count for more, and a stinker costs a little: a player who keeps
  // turning in fives is not quietly improving in the background.
  const stage = /champions|europa|conference|libertadores|sudamericana|final/i.test(c || '') ? 1.5 : 1;
  const minutes = line.minutes / 90;
  if (line.rating >= 6.6) ps.xp += minutes * (line.rating - 6.6) * 0.012 * stage;
  else if (line.rating < 6.1) ps.xp -= minutes * (6.1 - line.rating) * 0.006;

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
  const profile = growthProfile(ps);
  // His development clock: a late bloomer of 24 develops like a standard 22.
  const stage = age - profile.shift;

  // Rate per week, per point of unrealised potential. A regular 19-year-old with
  // ten points to find gains roughly five or six over a season; a 26-year-old with
  // two to find gains about one.
  const rate = stage <= 18 ? 0.017
             : stage <= 21 ? 0.015
             : stage <= 24 ? 0.011
             : stage <= 27 ? 0.006
             : stage <= 30 ? 0.003
             : 0.0012;
  let delta = rate * gap;

  // Minutes are the single biggest driver of a young player's progress, and
  // from 22 growth depends on them more than on training.
  delta *= stage <= 21 ? 0.35 + minutesShare * 1.1 : 0.2 + minutesShare * 1.25;
  delta *= tr.growth * facility * profile.growth;
  // From 22 the gap closes on performance: an average season (about 6.4)
  // realises it slowly, a standout one quickly, a poor one barely at all.
  if (stage > 21) {
    const s = ps.season, rated = s?.apps >= 5 ? s.ratingSum / s.apps : ps.form;
    delta *= clamp(0.75 + (rated - 6.4) * 1.1, 0.35, 1.3);
  }
  delta *= 0.8 + ps.morale * 0.4;
  if (ps.injury) delta *= 0.15;

  // Ceiling on how fast anyone can improve: a little over six rating points in a
  // season. Without it a 16-year-old with twenty points of headroom who plays every
  // week closes most of that gap in one year.
  delta = Math.min(delta, 0.15);

  // Decline, steepening with age: around a point a season at 31, two or so at 34,
  // three by 37. A player who has stopped playing falls away faster, and the very
  // best manage their decline better than squad players do.
  // Peak years run to 30; decline starts at 31, earlier or later by profile,
  // and bites hardest on positions that live on pace.
  const declineFrom = 30 + profile.decline;
  if (age > declineFrom) {
    const over = age - declineFrom;
    const resilience = ps.ovr >= 84 ? 0.8 : ps.ovr >= 78 ? 0.9 : 1;
    delta -= 0.009 * over * (1 + over * 0.04) * resilience * profile.fall
             * positionFall(ctx.pos || ctx.base?.pos)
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
  // A player already at his ceiling who keeps playing well raises it as the
  // season goes, the way scouts revise an in-form player, instead of waiting
  // for the summer: without this a 24-year-old at 85/85 averaging 7.4 every
  // week could not move until June.
  inFormCeiling(ps, minutesShare, stage);

  const base = ctx.base;
  if (base) {
    const headroom = ps.ovr < ps.pot || moved < 0;
    if (headroom) realiseChange(ps, base, moved, rng, ctx.pos || base.pos, tr.skills);
    trainSkillFocus(ps, base, tr);
    ageDrift(ps, base, rng, ctx.pos || base.pos);
    compactAttrs(ps);

    const before = ps.ovr;
    ps.ovr = clamp(Math.round(base.ovr + ratingDelta(ps, base, ctx.pos || base.pos)), 40, 99);
    if (ps.ovr > ps.pot) ps.ovr = ps.pot;
    const change = ps.ovr - before;

    // Ceilings move once a season, in seasonPotentialReview, from the year he had.
    return change;
  }

  // No attribute data to hand (an invented youngster, say) — move the rating
  // directly, which is what the old model did for everyone.
  ps.xp = moved;
  let change = 0;
  while (ps.xp >= 1 && ps.ovr < ps.pot) { ps.ovr++; ps.xp -= 1; change++; }
  while (ps.xp <= -1 && ps.ovr > 40) { ps.ovr--; ps.xp += 1; change--; }
  return change;
}

/**
 * In-season potential for a player at (or a point from) his ceiling. Credit
 * builds each week from how far his season average sits above a good level
 * (6.7) and how much he plays; each full point of credit raises the ceiling
 * by one, up to three in a season. Late twenties count for half; past his peak
 * for nothing, and world-class ceilings move more slowly.
 */
export function inFormCeiling(ps, minutesShare, stage) {
  const s = ps.season;
  if (!s || !(s.apps >= 6) || ps.pot - ps.ovr > 1 || stage > 30 || ps.pot >= 96) return 0;
  const rated = s.ratingSum / s.apps;
  const over = rated - 6.7;
  if (over <= 0) return 0;
  const ageFactor = stage <= 27 ? 1 : 0.5;
  const eliteFactor = ps.pot >= 90 ? 0.6 : ps.pot >= 86 ? 0.8 : 1;
  ps.potXp = (ps.potXp || 0) + over * 0.15 * minutesShare * ageFactor * eliteFactor;
  if (ps.potXp < 1 || (s.potUp || 0) >= 3) return 0;
  ps.potXp -= 1;
  ps.pot += 1;
  s.potUp = (s.potUp || 0) + 1;
  return 1;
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
  const role = squadRoleOf(ps);

  /* What he was promised against what he is getting. A player told he is
   * crucial and left out is a problem the manager created; one told he is a
   * squad player and used like one has nothing to complain about, however good
   * he is. This is the whole point of the role being a setting rather than a
   * label. */
  const gap = role.expect - share;
  if (gap > 0.28) {
    score -= 0.30;
    reasons.push(`was told he would be ${role.name.toLowerCase()} to the side and is not playing`);
  } else if (gap > 0.14) {
    score -= 0.14; reasons.push('expected to be playing more than this');
  } else if (gap < -0.2) {
    score += 0.14;
  }

  if (ps.ovr >= (ctx.squadAvg ?? 70) + 4 && share < 0.3 && role.expect >= 0.5) {
    score -= 0.16; reasons.push('is too good to be watching this much football');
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

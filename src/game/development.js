/* Player development at the level the games actually model it: individual
 * attributes, not one overall number.
 *
 * The headline rating stays the thing the rest of the game reads, but it is now
 * *derived* from where a player's attributes have moved, rather than being a
 * number that drifts on its own. That is what makes development legible — a
 * thirty-three-year-old does not simply "get worse", he loses a yard of pace
 * while his composure and positioning keep climbing, and you can see it happen
 * on his profile.
 *
 * Two forces act every week:
 *
 *   growth    a budget of attribute points, spent where the player's position
 *             values them and where there is headroom under his potential.
 *   drift     an age reshaping that is deliberately rating-neutral: it moves
 *             points from legs to head without changing what he is worth, so a
 *             veteran's profile ages even in a season where his rating does not.
 *
 * Keeping drift rating-neutral is what lets this sit under the existing, already
 * calibrated rating curve without pulling season-long development out of band.
 */

import { stableUnit } from '../core/rng.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ------------------------------------------------------- growth profiles */

/**
 * Players do not all peak or fade at the same age. Each has one of six
 * profiles, fixed for his career and read off his id so it never changes
 * between saves:
 *   shift      years his development clock runs behind (+) or ahead (−)
 *   growth     multiplier on how fast he closes the gap to his ceiling
 *   decline    years his decline starts later (+) or earlier (−) than 31
 *   fall       multiplier on how quickly he declines once it starts
 */
export const GROWTH_PROFILES = [
  { id: 'standard', name: 'Standard',         weight: 40, shift: 0,  growth: 1.00, decline: 0,  fall: 1.00,
    note: 'Develops and declines on the usual curve.' },
  { id: 'early',    name: 'Early developer',  weight: 12, shift: -2, growth: 1.15, decline: -1, fall: 1.10,
    note: 'Grows fast as a teenager and reaches his level early.' },
  { id: 'late',     name: 'Late bloomer',     weight: 14, shift: 2,  growth: 0.92, decline: 1,  fall: 0.90,
    note: 'Keeps improving into his mid-twenties.' },
  { id: 'prime',    name: 'Long prime',       weight: 12, shift: 0,  growth: 1.00, decline: 2,  fall: 0.65,
    note: 'Holds his level well into his thirties.' },
  { id: 'fade',     name: 'Early decline',    weight: 10, shift: -1, growth: 1.00, decline: -2, fall: 1.30,
    note: 'Peaks on time, then fades sooner than most.' },
  { id: 'steady',   name: 'Steady',           weight: 12, shift: 1,  growth: 0.85, decline: 1,  fall: 0.80,
    note: 'Slow to grow, slow to fade.' },
];
const PROFILE_TOTAL = GROWTH_PROFILES.reduce((a, p) => a + p.weight, 0);
export function growthProfile(ps) {
  let r = stableUnit(ps?.id ?? 0, 41) * PROFILE_TOTAL;
  for (const p of GROWTH_PROFILES) { if ((r -= p.weight) < 0) return p; }
  return GROWTH_PROFILES[0];
}

/* How hard each position's game is hit by age. Keepers last longest; wide
 * players who live on acceleration go first. */
const POSITION_FALL = { GK: 0.55, CB: 0.85, CDM: 0.8, CM: 0.8, CAM: 0.85, ST: 1, CF: 1,
  LB: 1.15, RB: 1.15, LWB: 1.15, RWB: 1.15, LM: 1.2, RM: 1.2, LW: 1.25, RW: 1.25 };
export const positionFall = (pos) => POSITION_FALL[pos] ?? 1;

/* ------------------------------------------------------------- the groups */

export const ATTR_GROUP = {
  acceleration: 'physical', sprintSpeed: 'physical', agility: 'physical',
  balance: 'physical', jumping: 'physical', stamina: 'physical', strength: 'physical',

  crossing: 'technical', finishing: 'technical', heading: 'technical',
  shortPass: 'technical', volleys: 'technical', dribbling: 'technical',
  curve: 'technical', fkAccuracy: 'technical', longPass: 'technical',
  ballControl: 'technical', shotPower: 'technical', longShots: 'technical',
  penalties: 'technical',

  reactions: 'mental', aggression: 'mental', interceptions: 'mental',
  positioning: 'mental', vision: 'mental', composure: 'mental',
  marking: 'mental', standTackle: 'mental', slideTackle: 'mental',

  gkDiving: 'keeping', gkHandling: 'keeping', gkKicking: 'keeping',
  gkPositioning: 'keeping', gkReflexes: 'keeping',
};

export const ALL_ATTRS = Object.keys(ATTR_GROUP);

/**
 * When each kind of attribute stops improving and starts going backwards.
 *
 * Legs go first and go hardest; what a player knows keeps growing well into his
 * thirties. Keepers are the outlier the real game is famous for — a 34-year-old
 * goalkeeper is often still at his peak.
 */
const CURVE = {
  physical:  { peak: 25, declineFrom: 27, fall: 1.00 },
  technical: { peak: 28, declineFrom: 31, fall: 0.40 },
  mental:    { peak: 31, declineFrom: 34, fall: 0.18 },
  keeping:   { peak: 31, declineFrom: 34, fall: 0.30 },
};

/* ------------------------------------------------------ position profiles */

/* What each position is rated on. These are the weights the headline rating is
 * recomputed from, so they also decide where growth is worth spending. */
const W = {
  GK:  { gkReflexes: 3, gkDiving: 3, gkHandling: 2.5, gkPositioning: 2.5, gkKicking: 1.5,
         reactions: 1.5, composure: 1 },
  CB:  { marking: 3, standTackle: 2.8, interceptions: 2.5, heading: 2.2, strength: 2,
         slideTackle: 1.6, positioning: 1.5, composure: 1.4, shortPass: 1,
         sprintSpeed: 1.2, jumping: 1.2, reactions: 1.2 },
  LB:  { standTackle: 2.2, marking: 2, interceptions: 2, crossing: 2, sprintSpeed: 2.2,
         stamina: 2.2, acceleration: 2, ballControl: 1.5, shortPass: 1.5, agility: 1.2 },
  CDM: { interceptions: 2.8, standTackle: 2.4, shortPass: 2.4, marking: 2, longPass: 2,
         strength: 1.8, positioning: 1.6, composure: 1.6, stamina: 1.6, vision: 1.4 },
  CM:  { shortPass: 2.8, vision: 2.4, ballControl: 2.2, longPass: 2.2, stamina: 2,
         composure: 1.8, dribbling: 1.6, interceptions: 1.4, positioning: 1.4,
         longShots: 1.2, agility: 1.2 },
  CAM: { vision: 2.8, shortPass: 2.4, ballControl: 2.4, dribbling: 2.4, composure: 2,
         agility: 1.8, longShots: 1.8, curve: 1.6, finishing: 1.6, positioning: 1.4 },
  LW:  { dribbling: 2.8, acceleration: 2.6, agility: 2.4, sprintSpeed: 2.4,
         ballControl: 2.2, crossing: 1.8, finishing: 1.6, curve: 1.4, balance: 1.4,
         shortPass: 1.2 },
  ST:  { finishing: 3, positioning: 2.6, shotPower: 2, ballControl: 1.8, heading: 1.8,
         composure: 1.8, acceleration: 1.8, strength: 1.6, sprintSpeed: 1.6,
         volleys: 1.2, dribbling: 1.2 },
};
W.RB = W.LB;
W.LWB = W.LB;
W.RWB = W.LB;
W.LM = W.LW;
W.RM = W.LW;
W.RW = W.LW;
W.CF = W.ST;

export const weightsFor = (pos) => W[pos] || W.CM;

/* ------------------------------------------------------------- accessors */

/** A player's current value for one attribute: his base plus what has changed. */
export function attrValue(ps, base, key) {
  const start = base?.[key];
  if (start == null) return null;
  return clamp(Math.round(start + ((ps.attr && ps.attr[key]) || 0)), 1, 99);
}

/** Every attribute the player has, with its current value. */
export function attrSheet(ps, base) {
  const out = {};
  for (const k of ALL_ATTRS) {
    const v = attrValue(ps, base, k);
    if (v != null) out[k] = v;
  }
  return out;
}

/**
 * The rating implied by where his attributes now sit.
 *
 * This is expressed as a delta from his starting rating rather than an absolute,
 * so it never has to reproduce EA's own overall formula — which is not published
 * and would be guesswork. The weighted movement of his attributes since the save
 * began is what moves his rating, and nothing else does.
 */
export function ratingDelta(ps, base, pos = base?.pos) {
  if (!ps.attr) return 0;
  const w = weightsFor(pos);
  let total = 0, sum = 0;
  for (const k in w) {
    if (base?.[k] == null) continue;
    sum += w[k];
    total += w[k] * ((ps.attr[k] || 0));
  }
  return sum ? total / sum : 0;
}

/* -------------------------------------------------------------- movement */

const bump = (ps, key, by) => {
  if (!ps.attr) ps.attr = {};
  ps.attr[key] = (ps.attr[key] || 0) + by;
};

/**
 * Spend (or take back) an amount of weighted rating across his attributes.
 *
 * `want` is in rating points: pass +0.4 and his attributes move far enough that
 * the position-weighted average rises by 0.4. Growth goes where his position
 * values it and where there is room under his ceiling; decline comes off the
 * attributes that age is already pulling down.
 */
export function realiseChange(ps, base, want, rng, pos = base?.pos, skills) {
  if (!want || !base) return;
  const w = weightsFor(pos);
  const age = ps.age;
  const growing = want > 0;

  const shares = [];
  let total = 0;
  let sumW = 0;
  for (const k in w) {
    const start = base[k];
    if (start == null) continue;
    const now = attrValue(ps, base, k);
    const group = ATTR_GROUP[k];
    const curve = CURVE[group] || CURVE.technical;

    let appetite;
    if (growing) {
      // Headroom under 99, and no more improving the legs once they have peaked.
      const room = clamp((99 - now) / 25, 0, 1);
      const agedOut = age > curve.peak ? clamp(1 - (age - curve.peak) / 6, 0, 1) : 1;
      appetite = w[k] * room * agedOut * (skills?.includes(k) ? 2 : 1);
    } else {
      // What goes first: whatever this age is already taking, weighted by how
      // much there is left to lose.
      const past = Math.max(0, age - curve.declineFrom);
      appetite = w[k] * curve.fall * (0.35 + past * 0.3) * clamp(now / 70, 0.2, 1.4);
    }
    sumW += w[k];
    if (appetite <= 0) continue;
    shares.push([k, appetite]);
    total += appetite;
  }
  if (!total || !sumW) return;

  // Normalise so the movement comes to exactly what was asked for — against the
  // same weighted *mean* that ratingDelta reads back. Targeting the weighted sum
  // instead divides the whole curve by the sum of the position's weights, which
  // is about twenty: development all but stopped, and three seasons produced a
  // single rating point for the best teenager in the division.
  let weighted = 0;
  for (const [k, appetite] of shares) weighted += w[k] * (appetite / total);
  weighted /= sumW;
  if (!weighted) return;
  const scale = want / weighted;

  for (const [k, appetite] of shares) {
    const move = (appetite / total) * scale;
    if (!move) continue;
    bump(ps, k, move + (rng ? (rng() - 0.5) * Math.abs(move) * 0.25 : 0));
  }
}

/**
 * The reshaping that age does on its own: a yard off the legs, a yard on inside
 * the head.
 *
 * Moved point for point rather than by rating weight. Weighting the give-back
 * made it rating-neutral but concentrated it — a winger's pace carries far more
 * weight than his composure, so handing the same *weighted* amount to six
 * lightly-weighted mental attributes added eleven points of composure in three
 * seasons. Point-for-point keeps the numbers believable, and the rating effect
 * that falls out of it is itself correct: a winger who lives on pace really
 * should age worse than a centre-half who lives on reading the game.
 */
export function ageDrift(ps, base, rng, pos = base?.pos) {
  if (!base) return;
  const age = ps.age;
  if (age < 26) return;

  const legs = ['acceleration', 'sprintSpeed', 'agility', 'balance', 'stamina', 'jumping'];
  const head = ['composure', 'positioning', 'vision', 'reactions', 'interceptions',
                'marking', 'shortPass', 'longPass'];

  const amount = clamp((age - 25) * 0.0035, 0, 0.04) * (0.7 + (rng ? rng() : 0.5) * 0.6);

  let moved = 0;
  for (const k of legs) {
    if (base[k] == null) continue;
    const now = attrValue(ps, base, k);
    if (now <= 32) continue;                 // nothing left worth taking
    bump(ps, k, -amount);
    moved += amount;
  }
  if (moved <= 0) return;

  const takers = head.filter((k) => base[k] != null && attrValue(ps, base, k) < 95);
  if (!takers.length) return;
  const each = moved / takers.length;
  for (const k of takers) bump(ps, k, each);
}

/**
 * Keep the stored deltas small. These are the only per-player data the save
 * gained, and a full-precision float per attribute per player is most of a
 * megabyte across a tracked division — three decimals is far finer than the
 * rounding that displays them.
 */
export function compactAttrs(ps) {
  if (!ps.attr) return;
  for (const k in ps.attr) {
    const v = Math.round(ps.attr[k] * 1000) / 1000;
    if (Math.abs(v) < 0.005) delete ps.attr[k];
    else ps.attr[k] = v;
  }
  if (!Object.keys(ps.attr).length) delete ps.attr;
}

// A focus is an eight-session block. Preview and training both use this quote.
export const FOCUS_WEEKS = 8;
export function focusOptions(base) {
  return ALL_ATTRS.filter(key => Number.isFinite(base[key]) && (base.pos === 'GK' || ATTR_GROUP[key] !== 'keeping'));
}

export function focusQuote(ps, base, keys, programme) {
  const options = focusOptions(base);
  const valid = Array.isArray(keys) && keys.length >= 1 && keys.length <= 3 &&
    new Set(keys).size === keys.length && keys.every(k => options.includes(k));
  if (!valid) return null;
  const runway = clamp((ps.pot - ps.ovr + 2) / 10, 0.15, 1);
  const workload = Math.min(1, 23 / ps.age) * programme.growth * runway / Math.sqrt(keys.length);
  const gains = keys.map(key => {
    const room = Math.max(0, 99 - base[key] - (ps.attr?.[key] || 0));
    const emphasis = programme.skills?.includes(key) ? 1.5 : 1;
    return Math.min(room, workload * Math.min(1, room / 15) * emphasis);
  });
  return {gains, fatigue: Math.round((1 + keys.length) * programme.fatigue * 10) / 10};
}

export function startSkillFocus(ps, base, keys, programme) {
  if (ps.plan || !focusQuote(ps, base, keys, programme)) return false;
  ps.plan = {kind:'skills', keys:[...keys], weeks:0, progress:0};
  return true;
}

export function trainSkillFocus(ps, base, programme) {
  const plan = ps.plan;
  if (plan?.kind !== 'skills' || !base || ps.injury) return;
  const quote = focusQuote(ps, base, plan.keys, programme);
  if (!quote) { ps.plan = null; return; }
  plan.keys.forEach((key,i) => bump(ps,key,quote.gains[i]));
  ps.fitness = clamp(ps.fitness - quote.fatigue / 100, 0.2, 1);
  plan.weeks++;
  plan.progress = plan.weeks / FOCUS_WEEKS;
  if (plan.weeks >= FOCUS_WEEKS) {
    ps.lastSkillFocus = [...plan.keys];
    ps.plan = null;
  }
}

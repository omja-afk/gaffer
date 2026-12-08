/* Development plans: teaching a player a new position.
 *
 * A squad is not a fixed set of positions. The best answer to a hole at
 * right-back is often a winger who can be taught to defend, and a manager who
 * cannot make that call is missing most of what squad building is. This is
 * that call.
 *
 * It is deliberately slow and age-sensitive. A nineteen-year-old can be shown
 * a new job in a few months; a thirty-year-old mostly cannot, and the plan
 * will say so before it is started rather than quietly wasting a season.
 */

import { clamp } from '../core/rng.js';
import { trainingById } from './progress.js';
import { ATTR_LABELS } from '../core/data.js';
import { fitRating } from './tactics.js';

/** The positions a player can be retrained into. */
export const RETRAIN_SLOTS = ['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM',
                              'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST'];

/* How fast a player picks up a new job. Young players learn; old ones are what
 * they are, which is why converting a veteran is a last resort rather than a
 * plan. */
function ageFactor(age) {
  return age <= 20 ? 1.6 : age <= 23 ? 1.3 : age <= 26 ? 1.0 : age <= 29 ? 0.7 : 0.4;
}

/** Every position he already plays, learned ones included. */
export const positionsOf = (player) =>
  [...new Set([player.pos, ...(player.alt || []), ...(player.live?.altLearned || [])].filter(Boolean))];

/**
 * What retraining into `target` would involve, without starting it.
 *
 * `weeks` is how long it would take at today's rate, and it is the number the
 * screen shows: a plan whose answer is "about three years" is one you want to
 * see before you commit a player to it.
 */
export function retrainPlan(player, target) {
  const ps = player.live;
  const age = ps?.age ?? player.age;

  if (positionsOf(player).includes(target)) {
    return { ok: false, reason: `${player.name} already plays there.` };
  }
  if ((player.pos === 'GK') !== (target === 'GK')) {
    return { ok: false, reason: 'Goalkeepers and outfielders are different sports.' };
  }

  // How far the new job is from anything he knows, in rating points.
  const gap = clamp(player.ovr - fitRating(player, target), 1, 16);
  const perWeek = 0.10 * ageFactor(age) * trainingById(ps?.training).growth * (6 / (gap + 4));
  const weeks = Math.ceil(1 / perWeek);

  return {
    ok: true, gap, perWeek, weeks,
    note: weeks <= 14 ? 'He would pick this up quickly.'
      : weeks <= 26 ? 'A season-long project.'
      : weeks <= 45 ? 'A long haul, but it would get there.'
      : 'Too far, at his age. He would be learning it forever.',
    hard: weeks > 45,
  };
}

/** Put a player on a plan. */
export function startRetrain(ps, target) {
  ps.plan = { kind: 'position', target, progress: 0 };
  return ps.plan;
}

export function cancelPlan(ps) { ps.plan = null; }

/** The plan as the squad screen prints it. */
export function planLabel(ps) {
  if (!ps?.plan) return null;
  if (ps.plan.kind === 'skills') return ps.plan.keys.map(k => ATTR_LABELS[k]).join(', ');
  if (ps.plan.kind === 'position') {
    return `${ps.plan.target} · ${Math.round(ps.plan.progress * 100)}%`;
  }
  return null;
}

/**
 * One week of work on the plan.
 *
 * Returns the position he has just learned, or null. Playing him there counts
 * for half as much again as training alone, because it should.
 */
export function planTick(ps, player, { playedThere = false } = {}) {
  const plan = ps.plan;
  if (ps.injury || !plan || plan.kind !== 'position') return null;

  const info = retrainPlan({ ...player, live: ps }, plan.target);
  // He may have learned it another way, or aged out of the attempt.
  if (!info.ok) { ps.plan = null; return null; }

  plan.progress += info.perWeek * (playedThere ? 1.5 : 1);
  if (plan.progress < 1) return null;

  ps.altLearned = [...(ps.altLearned || []), plan.target];
  ps.plan = null;
  return plan.target;
}

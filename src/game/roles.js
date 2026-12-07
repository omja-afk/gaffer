/* Player roles, focuses, and the shape of the tactical setup around them.
 *
 * A formation says where eleven men stand. It does not say what any of them is
 * being asked to do, which is most of what a manager actually decides: the same
 * 4-3-3 with a holding midfielder and with a deep-lying playmaker are two
 * different sides. Roles are that second decision.
 *
 * Every role here does three things, and the screen shows all three:
 *   - it shifts what the player contributes to attack, midfield and defence;
 *   - it rewards or punishes the player's own attributes, so a poacher is a
 *     poor role for a target man and a very good one for a finisher;
 *   - it nudges the team's shape, which is what the tactical radar reads.
 */

import { clamp } from '../core/rng.js';

/* --------------------------------------------------------------- focuses */

export const FOCUSES = {
  defend:   { id: 'defend',   name: 'Defend',   att: -0.18, def: 0.20, len: -0.9 },
  balanced: { id: 'balanced', name: 'Balanced', att: 0,     def: 0,    len: 0 },
  attack:   { id: 'attack',   name: 'Attack',   att: 0.20,  def: -0.17, len: 0.9 },
  buildUp:  { id: 'buildUp',  name: 'Build-Up', att: 0.04,  def: 0.02, mid: 0.22, bld: 1.2 },
  roaming:  { id: 'roaming',  name: 'Roaming',  att: 0.12,  def: -0.08, mid: 0.10, wid: 0.5 },
};

/* ----------------------------------------------------------------- roles */

/* `w` scales the slot's own attack / midfield / defence weighting.
 * `wants` are the attributes the role leans on, and `fit` is how hard; a player
 * strong in them is worth a little more in that role than his rating says.
 * `shape` feeds the radar: att, def, wid(th), len(gth), bld (build-up patience)
 * and end (how much running it asks for), each roughly -2..2. */
const R = (id, name, w, wants, shape, focuses, note) =>
  ({ id, name, w, wants, shape, focuses, note });

const ALL = [
  /* goalkeeper */
  R('goalkeeper', 'Goalkeeper', { def: 1 },
    ['gkReflexes', 'gkDiving', 'gkPositioning'], { def: 0.4 },
    ['defend', 'balanced'], 'Stays in his box and keeps the ball out of the net.'),
  R('sweeperKeeper', 'Sweeper Keeper', { def: 0.94, mid: 1.5 },
    ['gkReflexes', 'gkKicking', 'gkPositioning', 'composure'], { def: -0.2, bld: 1.1, len: 0.8 },
    ['balanced', 'buildUp'], 'Comes off his line and starts the move with his feet.'),
  R('ballPlayingKeeper', 'Ball Playing Keeper', { def: 0.97, mid: 1.7 },
    ['gkKicking', 'gkHandling', 'composure', 'gkReflexes'], { bld: 1.5 },
    ['buildUp', 'balanced'], 'The move starts with him. Asks a lot of his feet.'),

  /* centre-backs */
  R('defender', 'Defender', { def: 1 },
    ['marking', 'standTackle', 'heading', 'strength'], { def: 0.5 },
    ['defend', 'balanced'], 'Defends his penalty area and little else.'),
  R('stopper', 'Stopper', { def: 1.04, mid: 1.1 },
    ['aggression', 'standTackle', 'interceptions', 'sprintSpeed'], { def: 0.3, len: 0.9, end: 0.8 },
    ['defend', 'balanced'], 'Steps out to meet the ball rather than waiting for it.'),
  R('ballPlaying', 'Ball-Playing Defender', { def: 0.96, mid: 1.35, att: 1.1 },
    ['shortPass', 'longPass', 'composure', 'vision'], { bld: 1.2, len: 0.3 },
    ['defend', 'balanced', 'buildUp'], 'Takes the ball under pressure and plays through the lines.'),

  /* full-backs */
  R('fullback', 'Fullback', { def: 1 },
    ['marking', 'standTackle', 'stamina', 'crossing'], { def: 0.3, wid: 0.4 },
    ['defend', 'balanced', 'attack'], 'Holds the flank and gets back.'),
  R('wingback', 'Attacking Wingback', { def: 0.86, mid: 1.15, att: 1.5 },
    ['crossing', 'stamina', 'sprintSpeed', 'dribbling'], { att: 0.6, wid: 1.4, end: 1.3 },
    ['balanced', 'attack'], 'Lives on the touchline and provides the width.'),
  R('falseback', 'Falseback', { def: 0.95, mid: 1.5, att: 0.9 },
    ['shortPass', 'vision', 'composure', 'interceptions'], { bld: 1.1, wid: -0.9 },
    ['defend', 'balanced', 'buildUp'], 'Tucks inside in possession to make an extra midfielder.'),
  R('invertedFullback', 'Inverted Wingback', { def: 1.02, mid: 1.3 },
    ['interceptions', 'shortPass', 'strength'], { def: 0.3, wid: -1.0 },
    ['defend', 'balanced'], 'Steps into midfield to screen the counter-attack.'),

  /* holding midfield */
  R('holding', 'Holding', { def: 1.25, mid: 1.05, att: 0.8 },
    ['interceptions', 'marking', 'standTackle', 'aggression'], { def: 0.8, len: -0.9 },
    ['defend', 'balanced'], 'Sits in front of the back four and breaks things up.'),
  R('centreHalf', 'Centre-Half', { def: 1.4, mid: 0.95, att: 0.7 },
    ['marking', 'heading', 'strength', 'standTackle'], { def: 1.0, len: -1.2 },
    ['defend'], 'Drops between the centre-backs and makes a back three.'),
  R('deepPlaymaker', 'Deep-Lying Playmaker', { def: 0.92, mid: 1.4, att: 1.05 },
    ['longPass', 'vision', 'shortPass', 'composure'], { bld: 1.5 },
    ['defend', 'balanced', 'buildUp'], 'Takes the ball off the defence and sets the tempo.'),

  /* central midfield */
  R('boxToBox', 'Box-To-Box', { def: 1.05, mid: 1.15, att: 1.2 },
    ['stamina', 'longShots', 'interceptions', 'shortPass'], { end: 1.6, att: 0.3, def: 0.3 },
    ['balanced', 'attack'], 'Covers every blade of grass, in both boxes.'),
  R('playmaker', 'Playmaker', { def: 0.85, mid: 1.35, att: 1.3 },
    ['vision', 'shortPass', 'ballControl', 'composure'], { bld: 1.2, att: 0.4 },
    ['balanced', 'attack', 'roaming'], 'Everything goes through him.'),
  R('halfWinger', 'Half-Winger', { def: 0.86, mid: 1.1, att: 1.35 },
    ['crossing', 'dribbling', 'sprintSpeed', 'curve'], { wid: 1.2, att: 0.5, end: 0.8 },
    ['balanced', 'attack'], 'Drifts wide to overload the flank.'),

  /* attacking midfield */
  R('shadowStriker', 'Shadow Striker', { def: 0.6, mid: 0.95, att: 1.55 },
    ['finishing', 'positioning', 'longShots', 'acceleration'], { att: 1.1, len: 1.1 },
    ['attack'], 'Runs beyond the striker and finishes the move himself.'),
  R('classicTen', 'Classic 10', { def: 0.55, mid: 1.2, att: 1.4 },
    ['vision', 'shortPass', 'dribbling', 'curve'], { bld: 0.8, att: 0.7 },
    ['balanced', 'attack', 'roaming'], 'Finds the pass nobody else sees, and does not track back.'),

  /* wide */
  R('winger', 'Winger', { def: 0.72, mid: 0.95, att: 1.4 },
    ['dribbling', 'crossing', 'sprintSpeed', 'agility'], { wid: 1.6, att: 0.6 },
    ['balanced', 'attack'], 'Stays wide, takes his man on, puts it in the box.'),
  R('insideForward', 'Inside Forward', { def: 0.68, mid: 0.95, att: 1.5 },
    ['finishing', 'dribbling', 'curve', 'longShots'], { wid: -0.8, att: 1.0 },
    ['balanced', 'attack'], 'Cuts inside onto his stronger foot and shoots.'),
  R('widePlaymaker', 'Wide Playmaker', { def: 0.8, mid: 1.3, att: 1.15 },
    ['vision', 'shortPass', 'ballControl', 'curve'], { bld: 1.0, wid: 0.5 },
    ['balanced', 'attack', 'roaming'], 'Comes inside to knit the play together from the flank.'),
  R('wideMidfielder', 'Wide Midfielder', { def: 1.0, mid: 1.05, att: 1.05 },
    ['stamina', 'crossing', 'interceptions'], { wid: 0.9, def: 0.4, end: 1.0 },
    ['defend', 'balanced'], 'Doubles up on the full-back and gets up and down.'),

  /* forwards */
  R('advancedForward', 'Advanced Forward', { def: 0.5, mid: 0.8, att: 1.5 },
    ['finishing', 'dribbling', 'acceleration', 'composure'], { att: 1.2, len: 1.2 },
    ['attack'], 'The furthest man forward, running at the last defender.'),
  R('poacher', 'Poacher', { def: 0.42, mid: 0.62, att: 1.7 },
    ['finishing', 'positioning', 'reactions', 'acceleration'], { att: 1.4, len: 1.4, bld: -0.8 },
    ['attack'], 'Lives in the box and does nothing else well, on purpose.'),
  R('targetForward', 'Target Forward', { def: 0.62, mid: 0.9, att: 1.42 },
    ['heading', 'strength', 'jumping', 'shotPower'], { att: 0.8, bld: -1.3 },
    ['balanced', 'attack'], 'Something to aim at: holds it up and wins it in the air.'),
  R('falseNine', 'False 9', { def: 0.6, mid: 1.3, att: 1.25 },
    ['vision', 'shortPass', 'ballControl', 'dribbling'], { bld: 1.3, len: -0.6 },
    ['balanced', 'roaming'], 'Drops off the front to drag a centre-back out with him.'),
];

const BY_ID = new Map(ALL.map((r) => [r.id, r]));
export const ROLE_LIST = ALL;
export const roleById = (id) => BY_ID.get(id) || BY_ID.get('fullback');

/** Which roles a position may be asked to play, best-known first. */
export const ROLES_FOR = {
  GK:  ['goalkeeper', 'sweeperKeeper', 'ballPlayingKeeper'],
  CB:  ['defender', 'stopper', 'ballPlaying'],
  LB:  ['fullback', 'wingback', 'falseback', 'invertedFullback'],
  RB:  ['fullback', 'wingback', 'falseback', 'invertedFullback'],
  LWB: ['wingback', 'fullback', 'falseback'],
  RWB: ['wingback', 'fullback', 'falseback'],
  CDM: ['holding', 'deepPlaymaker', 'centreHalf', 'boxToBox'],
  CM:  ['boxToBox', 'playmaker', 'holding', 'deepPlaymaker', 'halfWinger'],
  CAM: ['playmaker', 'shadowStriker', 'classicTen', 'halfWinger'],
  LM:  ['wideMidfielder', 'winger', 'widePlaymaker', 'insideForward'],
  RM:  ['wideMidfielder', 'winger', 'widePlaymaker', 'insideForward'],
  LW:  ['winger', 'insideForward', 'widePlaymaker'],
  RW:  ['winger', 'insideForward', 'widePlaymaker'],
  CF:  ['falseNine', 'advancedForward', 'targetForward'],
  ST:  ['advancedForward', 'poacher', 'targetForward', 'falseNine'],
};

export const rolesFor = (slot) => (ROLES_FOR[slot] || ROLES_FOR.CM).map(roleById);
export const defaultRole = (slot) => (ROLES_FOR[slot] || ROLES_FOR.CM)[0];

/** The focus a role starts on: its middle option, or the only one it has. */
export function defaultFocus(roleId) {
  const f = roleById(roleId).focuses;
  return f.includes('balanced') ? 'balanced' : f[Math.floor(f.length / 2)] || 'balanced';
}

/** The role assignment for a lineup index, filled in from the slot if unset. */
export function assignmentAt(tactics, index, slot) {
  const a = (tactics.roles || [])[index];
  const legal = ROLES_FOR[slot] || ROLES_FOR.CM;
  const role = a && legal.includes(a.role) ? a.role : legal[0];
  const r = roleById(role);
  const focus = a && r.focuses.includes(a.focus) ? a.focus : defaultFocus(role);
  return { role, focus };
}

export function setAssignment(tactics, index, role, focus) {
  const roles = (tactics.roles = (tactics.roles || []).slice());
  const r = roleById(role);
  roles[index] = { role, focus: r.focuses.includes(focus) ? focus : defaultFocus(role) };
  return roles[index];
}

/* -------------------------------------------------------------- effects */

/**
 * How well the player suits the role, in rating points.
 *
 * Measured against the OTHER roles his position could be given, not against his
 * own rating and not against the league. That is the question actually being
 * asked on this screen — of the three jobs a centre-back can be given, which
 * one is this centre-back best at — and it is the only version of the question
 * that discriminates. Scored against his overall, every centre-back alive came
 * out at the +4.5 cap, because a defender's tackling is always far above his
 * own finishing; the number was a constant dressed up as a judgement.
 *
 * It nets to roughly zero across a squad, so putting the right man in the right
 * job is worth something without inflating anybody.
 */
export function roleBonus(player, roleId, slot) {
  const r = roleById(roleId);
  if (!r.wants?.length) return 0;

  const peers = (ROLES_FOR[slot] || roleSiblings(roleId)).map(roleById)
    .filter((q) => q.wants?.length);
  if (peers.length < 2) return 0;

  const score = (q) => q.wants.reduce((a, k) => a + (player[k] ?? 60), 0) / q.wants.length;
  const mine = score(r);
  const par = peers.reduce((a, q) => a + score(q), 0) / peers.length;
  return clamp((mine - par) * 0.38, -4, 4);
}

/** The roles that share a position with this one, for when no slot is given. */
function roleSiblings(roleId) {
  for (const list of Object.values(ROLES_FOR)) if (list.includes(roleId)) return list;
  return [roleId];
}

/** The slot's phase weights after the role and focus have had their say. */
export function phaseWeights(base, roleId, focusId) {
  const r = roleById(roleId);
  const f = FOCUSES[focusId] || FOCUSES.balanced;
  return {
    att: base.att * (r.w.att ?? 1) * (1 + (f.att ?? 0)),
    mid: base.mid * (r.w.mid ?? 1) * (1 + (f.mid ?? 0)),
    def: base.def * (r.w.def ?? 1) * (1 + (f.def ?? 0)),
  };
}

/* ------------------------------------------------------- tactical radar */

export const RADAR_AXES = [
  { id: 'att', label: 'ATK', name: 'Attacking intent' },
  { id: 'def', label: 'DEF', name: 'Defensive solidity' },
  { id: 'wid', label: 'WID', name: 'Width' },
  { id: 'len', label: 'LEN', name: 'Length of the side' },
  { id: 'bld', label: 'BLD', name: 'Patience in build-up' },
  { id: 'end', label: 'END', name: 'How much running it asks for' },
];

/**
 * Read the side's tactical identity off the setup, 0..1 per axis.
 *
 * Every term here comes from something that actually reaches the engine — the
 * mentality, the build-up style, the defensive approach, and the eleven roles —
 * so the shape on the screen is the shape being played.
 */
export function radar(tactics, slots, { mentality, buildUp, defApproach } = {}) {
  const acc = { att: 0, def: 0, wid: 0, len: 0, bld: 0, end: 0 };
  const n = slots.length || 1;

  slots.forEach((sl, i) => {
    const { role, focus } = assignmentAt(tactics, i, sl[0]);
    const r = roleById(role), f = FOCUSES[focus] || FOCUSES.balanced;
    for (const k of Object.keys(acc)) acc[k] += (r.shape[k] ?? 0) + (f[k] ?? 0);
    // Where he actually stands matters as much as what he is called.
    acc.len += (sl[2] - 50) / 34;
    acc.wid += Math.abs(sl[1] - 50) > 28 ? 0.35 : -0.1;
  });

  for (const k of Object.keys(acc)) acc[k] /= n;

  acc.att += (mentality?.att ?? 0) * 3.2;
  acc.def += (mentality?.def ?? 0) * 3.2 + (defApproach?.def ?? 0) * 3;
  acc.len += (defApproach?.turnover ?? 0) * 2.6;
  acc.end += ((defApproach?.stamina ?? 1) - 1) * 2.4;
  acc.bld += (buildUp?.quality ?? 0) * 6 - (buildUp?.chance ?? 0) * 5;
  acc.end += (buildUp?.chance ?? 0) * 2;

  const out = {};
  for (const k of Object.keys(acc)) out[k] = clamp(0.5 + acc[k] * 0.33, 0.04, 1);
  return out;
}

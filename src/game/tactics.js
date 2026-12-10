/* Formations, position familiarity, lineup selection and team strength.
 *
 * Everything the match engine knows about a side comes out of here: it is handed a
 * squad plus a tactical setup and returns the three phase ratings (attack, midfield,
 * defence) the simulation actually plays with.
 */

import { clamp } from '../core/rng.js';
import { assignmentAt, phaseWeights, roleBonus, defaultRole, defaultFocus } from './roles.js';

/* --------------------------------------------------------------- formations */

/** Slot coordinates are percentages of the pitch: x across, y up from own goal. */
/**
 * The shape a side is actually lined up in: the formation's own slots, unless
 * the manager has dragged somebody somewhere else.
 *
 * Everything that needs to know where players stand goes through this — the
 * pitch, the build-up screen and, most importantly, the match engine. A custom
 * shape the engine did not read would be a lie on the screen.
 */
export function shapeOf(tactics) {
  const base = formationOf(tactics?.formation).slots;
  const custom = tactics?.shape;
  return Array.isArray(custom) && custom.length === base.length ? custom : base;
}

/** True when the side has been moved off its formation's default shape. */
export const isCustomShape = (tactics) =>
  Array.isArray(tactics?.shape)
  && tactics.shape.length === formationOf(tactics?.formation).slots.length;

/**
 * What position a spot on the pitch is.
 *
 * Dragging a player somewhere should change what he is being asked to do, not
 * just where his card sits — drop the holding midfielder twenty yards further
 * on and he is a number ten, and is rated as one. x runs left to right, y from
 * your own goal (0) to theirs (100).
 */
export function slotNameAt(x, y) {
  const wideL = x < 23, wideR = x > 77;
  if (y < 14) return 'GK';
  if (y < 33) return wideL ? 'LB' : wideR ? 'RB' : 'CB';
  if (y < 46) return x < 19 ? 'LWB' : x > 81 ? 'RWB' : 'CDM';
  if (y < 60) return wideL ? 'LM' : wideR ? 'RM' : 'CM';
  if (y < 76) return wideL ? 'LM' : wideR ? 'RM' : 'CAM';
  if (wideL) return 'LW';
  if (wideR) return 'RW';
  return y >= 82 ? 'ST' : 'CF';
}

/* Every formation EA SPORTS FC 27 ships, with the slot lists taken from the
 * game's own tactics data rather than from memory — including the named
 * variants of the same shape, which are different sides: a 4-3-3 Holding sits
 * a midfielder in front of the back four, a 4-3-3 Attack pushes one into the
 * ten, and a 4-3-3 Defend plays two holders. Twenty-nine of them.
 *
 * Coordinates are generated from those slot lists rather than placed by hand,
 * so every back four is the same back four and a shape cannot be subtly wrong
 * in one formation and right in the next. */
export const FORMATIONS = {
  '4-3-1-2': { name: '4-3-1-2', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CM', 69, 51], ['CM', 50, 51], ['CM', 31, 51],
    ['CAM', 50, 67], ['ST', 60, 85], ['ST', 40, 85]] },
  '4-2-1-3': { name: '4-2-1-3', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 63, 39], ['CDM', 37, 39], ['CAM', 50, 67],
    ['RW', 85, 77], ['ST', 50, 86], ['LW', 15, 77]] },
  '4-1-2-1-2': { name: '4-1-2-1-2 Narrow', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 50, 39], ['CM', 62, 51], ['CM', 38, 51],
    ['CAM', 50, 67], ['ST', 60, 85], ['ST', 40, 85]] },
  '4-1-2-1-2-wide': { name: '4-1-2-1-2 Wide', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 50, 39], ['RM', 84, 52], ['LM', 16, 52],
    ['CAM', 50, 67], ['ST', 60, 85], ['ST', 40, 85]] },
  '4-3-3-holding': { name: '4-3-3 Holding', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 50, 39], ['CM', 62, 51], ['CM', 38, 51],
    ['RW', 85, 77], ['ST', 50, 86], ['LW', 15, 77]] },
  '4-4-1-1': { name: '4-4-1-1', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['RM', 84, 52], ['CM', 62, 51], ['CM', 38, 51],
    ['LM', 16, 52], ['CAM', 50, 67], ['ST', 50, 86]] },
  '4-3-3-attack': { name: '4-3-3 Attack', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CM', 62, 51], ['CM', 38, 51], ['CAM', 50, 67],
    ['RW', 85, 77], ['ST', 50, 86], ['LW', 15, 77]] },
  '4-2-3-1-wide': { name: '4-2-3-1 Wide', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 63, 39], ['CDM', 37, 39], ['RM', 84, 52],
    ['LM', 16, 52], ['CAM', 50, 67], ['ST', 50, 86]] },
  '4-4-2': { name: '4-4-2', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['RM', 84, 52], ['CM', 62, 51], ['CM', 38, 51],
    ['LM', 16, 52], ['ST', 60, 85], ['ST', 40, 85]] },
  '4-3-2-1': { name: '4-3-2-1', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CM', 69, 51], ['CM', 50, 51], ['CM', 31, 51],
    ['CAM', 62, 67], ['CAM', 38, 67], ['ST', 50, 86]] },
  '4-2-3-1': { name: '4-2-3-1', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 63, 39], ['CDM', 37, 39], ['CAM', 75, 67],
    ['CAM', 50, 67], ['CAM', 25, 67], ['ST', 50, 86]] },
  '4-3-3-defend': { name: '4-3-3 Defend', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 63, 39], ['CDM', 37, 39], ['CM', 50, 51],
    ['RW', 85, 77], ['ST', 50, 86], ['LW', 15, 77]] },
  '4-2-2-2': { name: '4-2-2-2', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 63, 39], ['CDM', 37, 39], ['CAM', 62, 67],
    ['CAM', 38, 67], ['ST', 60, 85], ['ST', 40, 85]] },
  '4-3-3': { name: '4-3-3', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CM', 69, 51], ['CM', 50, 51], ['CM', 31, 51],
    ['RW', 85, 77], ['ST', 50, 86], ['LW', 15, 77]] },
  '4-1-4-1': { name: '4-1-4-1', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 50, 39], ['RM', 84, 52], ['CM', 62, 51],
    ['CM', 38, 51], ['LM', 16, 52], ['ST', 50, 86]] },
  '4-2-4': { name: '4-2-4', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CM', 62, 51], ['CM', 38, 51], ['RW', 85, 77],
    ['ST', 60, 85], ['ST', 40, 85], ['LW', 15, 77]] },
  '4-4-2-holding': { name: '4-4-2 Holding', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 63, 39], ['CDM', 37, 39], ['RM', 84, 52],
    ['LM', 16, 52], ['ST', 60, 85], ['ST', 40, 85]] },
  '4-1-3-2': { name: '4-1-3-2', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['CDM', 50, 39], ['RM', 84, 52], ['CM', 50, 51],
    ['LM', 16, 52], ['ST', 60, 85], ['ST', 40, 85]] },
  '3-5-2': { name: '3-5-2', slots: [
    ['GK', 50, 6], ['CB', 71, 19], ['CB', 50, 19], ['CB', 29, 19],
    ['CDM', 63, 39], ['CDM', 37, 39], ['RWB', 84, 30], ['LWB', 16, 30],
    ['CAM', 50, 67], ['ST', 60, 85], ['ST', 40, 85]] },
  '5-2-1-2': { name: '5-2-1-2', slots: [
    ['GK', 50, 6], ['RWB', 87, 26], ['CB', 71, 19], ['CB', 50, 19],
    ['CB', 29, 19], ['LWB', 13, 26], ['CM', 62, 51], ['CM', 38, 51],
    ['CAM', 50, 67], ['ST', 60, 85], ['ST', 40, 85]] },
  '4-5-1-attack': { name: '4-5-1 Attack', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['RM', 84, 52], ['CM', 50, 51], ['LM', 16, 52],
    ['CAM', 62, 67], ['CAM', 38, 67], ['ST', 50, 86]] },
  '4-5-1': { name: '4-5-1 Flat', slots: [
    ['GK', 50, 6], ['RB', 87, 26], ['CB', 64, 19], ['CB', 36, 19],
    ['LB', 13, 26], ['RM', 84, 52], ['CM', 69, 51], ['CM', 50, 51],
    ['CM', 31, 51], ['LM', 16, 52], ['ST', 50, 86]] },
  '3-4-1-2': { name: '3-4-1-2', slots: [
    ['GK', 50, 6], ['CB', 71, 19], ['CB', 50, 19], ['CB', 29, 19],
    ['RWB', 84, 30], ['CM', 62, 51], ['CM', 38, 51], ['LWB', 16, 30],
    ['CAM', 50, 67], ['ST', 60, 85], ['ST', 40, 85]] },
  '3-1-4-2': { name: '3-1-4-2', slots: [
    ['GK', 50, 6], ['CB', 71, 19], ['CB', 50, 19], ['CB', 29, 19],
    ['CDM', 50, 39], ['RWB', 84, 30], ['CM', 62, 51], ['CM', 38, 51],
    ['LWB', 16, 30], ['ST', 60, 85], ['ST', 40, 85]] },
  '3-4-3': { name: '3-4-3', slots: [
    ['GK', 50, 6], ['CB', 71, 19], ['CB', 50, 19], ['CB', 29, 19],
    ['RWB', 84, 30], ['CM', 62, 51], ['CM', 38, 51], ['LWB', 16, 30],
    ['RW', 85, 77], ['ST', 50, 86], ['LW', 15, 77]] },
  '5-3-2': { name: '5-3-2', slots: [
    ['GK', 50, 6], ['RWB', 87, 26], ['CB', 71, 19], ['CB', 50, 19],
    ['CB', 29, 19], ['LWB', 13, 26], ['CDM', 50, 39], ['CM', 62, 51],
    ['CM', 38, 51], ['ST', 60, 85], ['ST', 40, 85]] },
  '3-4-2-1': { name: '3-4-2-1', slots: [
    ['GK', 50, 6], ['CB', 71, 19], ['CB', 50, 19], ['CB', 29, 19],
    ['RWB', 84, 30], ['CM', 62, 51], ['CM', 38, 51], ['LWB', 16, 30],
    ['CAM', 62, 67], ['CAM', 38, 67], ['ST', 50, 86]] },
  '5-2-3': { name: '5-2-3', slots: [
    ['GK', 50, 6], ['RWB', 87, 26], ['CB', 71, 19], ['CB', 50, 19],
    ['CB', 29, 19], ['LWB', 13, 26], ['CM', 62, 51], ['CM', 38, 51],
    ['RW', 85, 77], ['ST', 50, 86], ['LW', 15, 77]] },
  '5-4-1': { name: '5-4-1', slots: [
    ['GK', 50, 6], ['RWB', 87, 26], ['CB', 71, 19], ['CB', 50, 19],
    ['CB', 29, 19], ['LWB', 13, 26], ['RM', 84, 52], ['CM', 62, 51],
    ['CM', 38, 51], ['LM', 16, 52], ['ST', 50, 86]] },
};

/* Shapes that have been renamed. A career saved under the old id has to keep
   working, so the id is translated rather than the save being migrated. */
const FORMATION_ALIASES = { '4-4-2-d': '4-4-2-holding' };

/** A formation id that certainly exists, translating anything retired. */
export const formationId = (id) =>
  (FORMATIONS[id] ? id : (FORMATION_ALIASES[id] && FORMATIONS[FORMATION_ALIASES[id]])
    ? FORMATION_ALIASES[id] : '4-2-3-1');

export const formationOf = (id) => FORMATIONS[formationId(id)];

export const FORMATION_IDS = Object.keys(FORMATIONS);

/* ------------------------------------------------- position familiarity */

/** Rating penalty for playing a natural-X player in slot Y. 0 = his own position. */
const NEAR = {
  GK: {},
  CB: { LB: -7, RB: -7, CDM: -5, LWB: -10, RWB: -10 },
  LB: { LWB: -1, RB: -5, CB: -6, LM: -4, LW: -8, RWB: -7 },
  RB: { RWB: -1, LB: -5, CB: -6, RM: -4, RW: -8, LWB: -7 },
  LWB: { LB: -1, LM: -2, RWB: -5, CB: -9, LW: -5 },
  RWB: { RB: -1, RM: -2, LWB: -5, CB: -9, RW: -5 },
  CDM: { CM: -2, CB: -5, CAM: -6, LM: -8, RM: -8 },
  CM: { CDM: -2, CAM: -2, LM: -4, RM: -4, CB: -11 },
  CAM: { CM: -2, CF: -3, LM: -5, RM: -5, LW: -5, RW: -5, CDM: -7, ST: -6 },
  LM: { LW: -2, LWB: -4, CM: -4, LB: -6, CAM: -5, RM: -5 },
  RM: { RW: -2, RWB: -4, CM: -4, RB: -6, CAM: -5, LM: -5 },
  LW: { LM: -2, CF: -4, ST: -5, RW: -3, CAM: -4, LWB: -8 },
  RW: { RM: -2, CF: -4, ST: -5, LW: -3, CAM: -4, RWB: -8 },
  CF: { ST: -1, CAM: -3, LW: -4, RW: -4 },
  ST: { CF: -1, LW: -5, RW: -5, CAM: -6 },
};

const OUTFIELD_IN_GOAL = -40;   // a striker in goal is a disaster, and should be
const GK_OUTFIELD = -34;

/**
 * Effective rating for `player` in `slot`, counting his alternate positions.
 * Wrong-footed wide players lose a little more on top.
 */
export function fitRating(player, slot) {
  const base = player.ovr;
  if (slot === 'GK') return player.pos === 'GK' ? base : base + OUTFIELD_IN_GOAL;
  if (player.pos === 'GK') return base + GK_OUTFIELD;

  let best = player.pos === slot ? 0 : (NEAR[player.pos]?.[slot] ?? -13);
  for (const alt of player.alt || []) {
    const pen = alt === slot ? -1 : (NEAR[alt]?.[slot] ?? -13) - 1;
    if (pen > best) best = pen;
  }

  // Playing on the "wrong" flank for your foot costs a touch unless the weak foot
  // is strong — the inverted winger case.
  const leftSlot = slot[0] === 'L';
  const rightSlot = slot[0] === 'R';
  if ((leftSlot && player.foot === 'Right') || (rightSlot && player.foot === 'Left')) {
    if (['LW', 'RW', 'LM', 'RM'].includes(slot)) best += player.wf >= 4 ? 0 : -1;
    else best += player.wf >= 4 ? -1 : -3;
  }
  return base + best;
}

export const fitLabel = (player, slot) => {
  const d = fitRating(player, slot) - player.ovr;
  return d >= 0 ? 'natural' : d >= -3 ? 'accomplished' : d >= -8 ? 'unconvincing' : 'out of position';
};

/* ----------------------------------------------------------- tactical setup */

export const MENTALITIES = [
  { id: 'ultraDefensive', name: 'Ultra Defensive', att: -0.22, def: 0.20, tempo: -0.20 },
  { id: 'defensive', name: 'Defensive', att: -0.11, def: 0.11, tempo: -0.10 },
  { id: 'balanced', name: 'Balanced', att: 0, def: 0, tempo: 0 },
  { id: 'attacking', name: 'Attacking', att: 0.12, def: -0.11, tempo: 0.10 },
  { id: 'ultraAttacking', name: 'Ultra Attacking', att: 0.24, def: -0.23, tempo: 0.22 },
];

/* The defensive approach: how high the side defends and how hard it presses. */
export const PRESSING = [
  { id: 'deep', name: 'Deep', def: 0.08, stamina: 0.85, turnover: -0.1,
    note: 'Sit in, keep the shape, give them the ball in front of you.' },
  { id: 'balanced', name: 'Balanced', def: 0, stamina: 1, turnover: 0,
    note: 'Hold a normal line and press when the moment is right.' },
  { id: 'high', name: 'High', def: -0.04, stamina: 1.2, turnover: 0.14,
    note: 'Squeeze the pitch and win it back near their goal.' },
  { id: 'aggressive', name: 'Aggressive Press', def: -0.1, stamina: 1.45, turnover: 0.24,
    note: 'Hunt the ball everywhere. It wins possession and it empties legs.' },
];

/* Build-up style. The ids 'slow' / 'normal' / 'fast' are still read so careers
 * saved before this existed keep the setting they had. */
export const BUILD_UP = [
  { id: 'short', name: 'Short Passing', chance: -0.06, quality: 0.08,
    note: 'Work it through the thirds. Fewer chances, better ones.' },
  { id: 'balanced', name: 'Balanced', chance: 0, quality: 0,
    note: 'Take what is on — through the lines or over them.' },
  { id: 'counter', name: 'Counter', chance: 0.03, quality: 0.06,
    note: 'Invite them on, then go at them the moment the ball turns over.' },
  { id: 'long', name: 'Long Ball', chance: 0.08, quality: -0.05,
    note: 'Go early and go direct. More of everything, worse of it.' },
];
const BUILD_UP_LEGACY = { slow: 'short', normal: 'balanced', fast: 'long' };
export const TEMPO = BUILD_UP;

/* Width was on the screen and doing almost nothing — a third of a shot and
 * four hundredths of a goal between narrow and wide, which is no decision at
 * all. It is a trade now: stretching a side creates more openings and leaves
 * more room through the middle, and packing it does the reverse. */
export const WIDTH = [
  { id: 'narrow', name: 'Narrow', wide: -0.12, central: 0.10, chance: -0.07, def: 0.045,
    note: 'Squeeze the middle. Fewer openings, and far less room through you.' },
  { id: 'normal', name: 'Balanced', wide: 0, central: 0, chance: 0, def: 0,
    note: 'Use the width you have when it is there.' },
  { id: 'wide', name: 'Wide', wide: 0.13, central: -0.08, chance: 0.08, def: -0.05,
    note: 'Stretch them. More openings for you, and more room through you.' },
];

export function defaultTactics(formation = '4-2-3-1') {
  return {
    formation,
    lineup: [],            // 11 player ids, index-matched to the formation's slots
    bench: [],             // up to 7 ids
    // Role and focus per lineup index. Left empty, every slot plays the first
    // role its position offers, which is what the old game effectively did.
    roles: [],
    mentality: 'balanced',
    pressing: 'balanced',
    tempo: 'balanced',
    width: 'normal',
    captain: null,
    penalties: null,
    freeKicks: null,
    corners: null,
  };
}

const opt = (list, id) => list.find((o) => o.id === id) || list[1] || list[0];
export const mentalityOf = (t) => opt(MENTALITIES, t.mentality);
export function pressingOf(t) {
  const base = opt(PRESSING, t.pressing);
  const depth = ((t.lineHeight ?? 50) - 50) / 50;
  return { ...base, def: base.def - depth * 0.035, turnover: base.turnover + depth * 0.12 };
}
export const tempoOf = (t) => opt(BUILD_UP, BUILD_UP_LEGACY[t.tempo] || t.tempo);
export const buildUpOf = tempoOf;
export const widthOf = (t) => opt(WIDTH, t.width);

/* ------------------------------------------------------------ team strength */

const PHASE_WEIGHT = {
  GK:  { att: 0.00, mid: 0.02, def: 0.30 },
  CB:  { att: 0.02, mid: 0.06, def: 0.24 },
  LB:  { att: 0.06, mid: 0.10, def: 0.16 },
  RB:  { att: 0.06, mid: 0.10, def: 0.16 },
  LWB: { att: 0.10, mid: 0.12, def: 0.13 },
  RWB: { att: 0.10, mid: 0.12, def: 0.13 },
  CDM: { att: 0.05, mid: 0.22, def: 0.17 },
  CM:  { att: 0.14, mid: 0.26, def: 0.11 },
  CAM: { att: 0.24, mid: 0.20, def: 0.03 },
  LM:  { att: 0.16, mid: 0.18, def: 0.08 },
  RM:  { att: 0.16, mid: 0.18, def: 0.08 },
  LW:  { att: 0.24, mid: 0.11, def: 0.02 },
  RW:  { att: 0.24, mid: 0.11, def: 0.02 },
  CF:  { att: 0.28, mid: 0.09, def: 0.01 },
  ST:  { att: 0.32, mid: 0.05, def: 0.01 },
};

/**
 * Turn a selected XI into the numbers the match engine plays with.
 * `entries` is [{player, slot, condition}] where condition is 0..1 (fitness × form).
 */
export function teamStrength(entries, tactics) {
  const m = mentalityOf(tactics), pr = pressingOf(tactics), w = widthOf(tactics);
  const acc = { att: 0, mid: 0, def: 0 }, wsum = { att: 0, mid: 0, def: 0 };

  let gk = 55;
  entries.forEach((e, i) => {
    const base = PHASE_WEIGHT[e.slot] || PHASE_WEIGHT.CM;
    // The role is attached to the shirt, so it is read by lineup index. An
    // entry that knows its own index says so; otherwise its place in the list
    // is the index, which is how buildSide assembles it.
    const { role, focus } = assignmentAt(tactics, e.index ?? i, e.slot);
    const weights = phaseWeights(base, role, focus);
    const rating = (fitRating(e.player, e.slot) + roleBonus(e.player, role, e.slot))
                 * (0.80 + 0.20 * clamp(e.condition, 0, 1.1));
    if (e.slot === 'GK') gk = rating;
    for (const k of ['att', 'mid', 'def']) {
      acc[k] += rating * weights[k];
      wsum[k] += weights[k];
    }
  });

  const out = {
    att: wsum.att ? acc.att / wsum.att : 50,
    mid: wsum.mid ? acc.mid / wsum.mid : 50,
    def: wsum.def ? acc.def / wsum.def : 50,
    gk,
  };

  out.att *= 1 + m.att + w.wide * 0.05;
  out.def *= 1 + m.def + pr.def + w.def;
  out.mid *= 1 + m.tempo * 0.06 + pr.turnover * 0.09;

  // Wide play needs wide players; a narrow shape with no width creates less.
  const wingers = entries.filter((e) => ['LW', 'RW', 'LM', 'RM', 'LWB', 'RWB'].includes(e.slot)).length;
  if (w.id === 'wide' && wingers < 2) out.att *= 0.95;
  if (w.id === 'narrow' && wingers >= 3) out.att *= 0.97;

  out.overall = out.att * 0.34 + out.mid * 0.33 + out.def * 0.33;
  out.staminaDrain = pr.stamina * (1 + (tempoOf(tactics).chance || 0) * 0.5);
  return out;
}

/* ------------------------------------------------------------ auto-selection */

/**
 * How good a player is in a slot, for selection purposes.
 *
 * Fitness is damped the same way the match engine damps it, so a slightly fresher
 * squad player never leapfrogs a clearly better one — the bug that put a central
 * midfielder at left-back while a fit, higher-rated left-back sat on the bench.
 */
const selectionScore = (p, slot) =>
  fitRating(p, slot) * (0.85 + 0.15 * clamp(p.condition ?? 1, 0, 1.1));

// The wing-back position uses the same side's specialist full-back when a
// squad lists RB/LB as its primary positions.
const flankPartner = {RWB:'RB', LWB:'LB', RB:'RWB', LB:'LWB'};

function selectionTier(p, slot) {
  if (p.pos === slot || p.pos === flankPartner[slot]) return 0;
  if (slot === 'GK' || p.pos === 'GK') return 5;
  if (p.alt?.includes(slot)) return 1;
  if (p.alt?.includes(flankPartner[slot]) || fitRating(p, slot) >= p.ovr - 3) return 2;
  return fitRating(p, slot) >= p.ovr - 8 ? 3 : 4;
}

/** Minimum-cost assignment across the entire XI. A versatile player cannot
 * take the only specialist's place and leave a different shirt uncovered.
 * Lack of cover falls back to the best available emergency option. */
export function autoPickXI(available, formationId, slots = formationOf(formationId).slots) {
  const n = slots.length;
  const m = Math.max(n, available.length);
  const weights = [0, 9, 22, 140, 320, 1800];
  const costs = slots.map(([slot]) => Array.from({length:m}, (_,j) => {
    const p = available[j];
    return p ? weights[selectionTier(p,slot)] - selectionScore(p,slot) : 4000;
  }));
  const rowBias = new Float64Array(n+1), colBias = new Float64Array(m+1);
  const matched = new Int32Array(m+1), previous = new Int32Array(m+1);
  for (let i=1; i<=n; i++) {
    matched[0]=i;
    let column=0;
    const distance = new Float64Array(m+1).fill(Infinity), used = new Uint8Array(m+1);
    do {
      used[column]=1;
      const row=matched[column];
      let next=0, step=Infinity;
      for (let j=1;j<=m;j++) {
        if (used[j]) continue;
        const cost=costs[row-1][j-1]-rowBias[row]-colBias[j];
        if(cost<distance[j]) { distance[j]=cost; previous[j]=column; }
        if(distance[j]<step) { step=distance[j]; next=j; }
      }
      for(let j=0;j<=m;j++) {
        if(used[j]) {rowBias[matched[j]]+=step; colBias[j]-=step;}
        else distance[j]-=step;
      }
      column=next;
    } while(matched[column]);
    while(column) {const prior=previous[column]; matched[column]=matched[prior]; column=prior;}
  }
  const xi=Array(n).fill(null);
  for(let j=1;j<=available.length;j++) if(matched[j]) xi[matched[j]-1]=available[j-1].id;
  return xi;
}

/** Seven substitutes: a spare keeper first, then the best of what is left. */
export function autoPickBench(available, lineupIds, size = 7) {
  const taken = new Set(lineupIds.filter(Boolean));
  const rest = available.filter((p) => !taken.has(p.id));
  const bench = [];
  const gk = rest.find((p) => p.pos === 'GK');
  if (gk) { bench.push(gk.id); rest.splice(rest.indexOf(gk), 1); }
  rest.sort((a, b) => (b.ovr * (0.85 + 0.15 * (b.condition ?? 1)))
                    - (a.ovr * (0.85 + 0.15 * (a.condition ?? 1))));
  for (const p of rest) {
    if (bench.length >= size) break;
    bench.push(p.id);
  }
  return bench;
}

/** The formation that suits a squad best — used when the AI builds a side. */
export function bestFormationFor(available) {
  let best = '4-2-3-1', bestScore = -Infinity;
  for (const id of FORMATION_IDS) {
    const xi = autoPickXI(available, id);
    const entries = xi.map((pid, i) => {
      const p = available.find((q) => q.id === pid);
      return p ? { player: p, slot: FORMATIONS[id].slots[i][0], condition: p.condition ?? 1 } : null;
    }).filter(Boolean);
    if (entries.length < 11) continue;
    const s = teamStrength(entries, defaultTactics(id));
    if (s.overall > bestScore) { bestScore = s.overall; best = id; }
  }
  return best;
}

/* ------------------------------------------------------- squad selection */

export const BENCH_SIZE = 7;

/**
 * Where a player currently is in the matchday squad.
 * 'xi' | 'bench' | 'reserve'
 */
export function placementOf(tactics, playerId) {
  if ((tactics.lineup || []).includes(playerId)) return 'xi';
  if ((tactics.bench || []).includes(playerId)) return 'bench';
  return 'reserve';
}

/**
 * Move a player into the eleven, onto the bench, or out of the squad entirely,
 * without a mouse.
 *
 * Dragging is the quick way to do this and the only way the screen used to
 * offer, which left anybody whose drop landed a few pixels wide of a card with
 * no way through at all. The profile calls this instead.
 *
 * Returns { ok, message } so the caller can say what happened.
 */
export function assignTo(tactics, player, where, squadById) {
  const id = player.id;
  const lineup = tactics.lineup || (tactics.lineup = []);
  const bench = tactics.bench || (tactics.bench = []);
  const dropBench = () => { tactics.bench = tactics.bench.filter((x) => x !== id); };
  const name = player.name;

  if (where === 'reserve') {
    const i = lineup.indexOf(id);
    if (i >= 0) lineup[i] = null;
    dropBench();
    return { ok: true, message: `${name} is left out.` };
  }

  if (where === 'bench') {
    if (bench.includes(id) && !lineup.includes(id)) return { ok: true, message: `${name} is already a substitute.` };
    // Count the bench as it really is: a saved entry for a player since sold,
    // loaned out or moved into the XI does not take a place.
    tactics.bench = bench.filter((x) => x !== id && squadById.has(x) && !lineup.includes(x));
    if (tactics.bench.length >= BENCH_SIZE) {
      return { ok: false, message: 'The bench is full — take someone off it first.' };
    }
    const i = lineup.indexOf(id);
    if (i >= 0) lineup[i] = null;
    tactics.bench = [...tactics.bench, id];
    return { ok: true, message: `${name} is named among the substitutes.` };
  }

  // Into the eleven: the slot where bringing him in gains the most, which is
  // not always his own position — a better player in a slot he is merely
  // accomplished in can still be the right call.
  const slots = shapeOf(tactics);
  if (lineup.includes(id)) return { ok: true, message: `${name} is already starting.` };

  let best = -1, bestGain = -Infinity;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i][0];
    const holder = lineup[i] != null ? squadById.get(lineup[i]) : null;
    const gain = fitRating(player, slot) - (holder ? fitRating(holder, slot) : -40);
    if (gain > bestGain) { bestGain = gain; best = i; }
  }
  if (best < 0) return { ok: false, message: 'No position to put him in.' };

  const displaced = lineup[best];
  dropBench();
  lineup[best] = id;
  if (displaced != null) {
    tactics.bench = [...tactics.bench.filter((x) => x !== displaced), displaced]
      .slice(0, BENCH_SIZE);
  }
  return {
    ok: true,
    message: `${name} starts at ${slots[best][0]}`
      + (displaced != null && squadById.get(displaced)
          ? `, ${squadById.get(displaced).name} drops to the bench.` : '.'),
  };
}

/* --------------------------------------------------------------- presets */

/**
 * Whole tactical setups, the way the games ship them.
 *
 * A preset is a formation, the three team settings and a role for every slot —
 * one click instead of fourteen decisions. Each says plainly what it asks of
 * the side, because "4-2-3-1 Balanced" tells you nothing about how it plays.
 */
const overloadRoles = { CDM:'holding', CM:'deepPlaymaker', RM:'insideForward', LM:'insideForward',
  RB:'wingback', LB:'wingback', ST:'targetForward', CAM:'playmaker' };
export const PRESETS = [
  { id:'doublePivot', name:'Double Pivot', formation:'4-2-3-1-wide', overload:'read',
    mentality:'balanced', pressing:'balanced', tempo:'balanced', width:'normal', roles:overloadRoles,
    note:'The pivot feeds a striker or releases a full-back behind a narrowing winger. After Mourinho’s weak- and strong-side overloads.' },
  { id:'twinForwards', name:'Two Forwards', formation:'4-4-2', overload:'read',
    mentality:'balanced', pressing:'balanced', tempo:'balanced', width:'normal', roles:overloadRoles,
    note:'Two forwards occupy the centre-backs while the wide midfielders attack from either flank. Mourinho’s two-striker overload.' },
  {
    id: 'balanced', name: 'Club Standard', formation: '4-2-3-1',
    mentality: 'balanced', pressing: 'balanced', tempo: 'balanced', width: 'normal',
    note: 'Two holding midfielders, a ten, and nothing clever. It beats the sides '
        + 'it should beat and loses honourably to the rest.',
    roles: { CDM: 'holding', CAM: 'playmaker', ST: 'advancedForward', LM: 'winger', RM: 'winger' },
  },
  {
    id: 'counterPunch', name: 'Counter Punch', formation: '4-4-2-holding',
    mentality: 'defensive', pressing: 'deep', tempo: 'counter', width: 'narrow',
    note: 'Rope-a-dope. Two banks of four defend the width of the box, and the '
        + 'moment the ball turns over it goes forward in three passes.',
    roles: { CB: 'defender', LB: 'fullback', RB: 'fullback', CM: 'boxToBox',
             LM: 'wideMidfielder', RM: 'wideMidfielder', ST: 'poacher' },
  },
  {
    id: 'gegenpress', name: 'Press and Suffocate', formation: '4-3-3-attack',
    mentality: 'attacking', pressing: 'aggressive', tempo: 'short', width: 'wide',
    note: 'Win it back within six seconds, thirty yards from their goal. It asks '
        + 'for lungs more than it asks for feet, and it empties them by the hour.',
    roles: { CDM: 'holding', CM: 'boxToBox', LW: 'winger', RW: 'winger',
             ST: 'advancedForward', LB: 'wingback', RB: 'wingback', CB: 'stopper' },
  },
  {
    id: 'possession', name: 'Keep the Ball', formation: '4-3-3-holding',
    mentality: 'balanced', pressing: 'high', tempo: 'short', width: 'wide',
    note: 'The ball does the running. Full-backs tuck in, the holding midfielder '
        + 'drops between the centre-backs, and the game is played in their half.',
    roles: { CB: 'ballPlaying', LB: 'falseback', RB: 'falseback', CDM: 'deepPlaymaker',
             CM: 'playmaker', LW: 'winger', RW: 'insideForward', ST: 'falseNine' },
  },
  {
    id: 'wingPlay', name: 'Get It Wide', formation: '4-2-3-1',
    mentality: 'attacking', pressing: 'balanced', tempo: 'balanced', width: 'wide',
    note: 'Two wingers holding the touchline, wing-backs outside them, and a '
        + 'target man to aim at. Old-fashioned, and very hard to defend.',
    roles: { LB: 'wingback', RB: 'wingback', CDM: 'holding', CAM: 'classicTen',
             LM: 'winger', RM: 'winger', ST: 'targetForward' },
  },
  {
    id: 'lowBlock', name: 'Park the Bus', formation: '5-2-1-2',
    mentality: 'ultraDefensive', pressing: 'deep', tempo: 'long', width: 'narrow',
    note: 'Five across the back, everybody behind the ball, and a long one up to '
        + 'the front two when it comes. For the days you need a point.',
    roles: { CB: 'defender', LWB: 'fullback', RWB: 'fullback', CM: 'holding',
             CAM: 'shadowStriker', ST: 'targetForward' },
  },
  {
    id: 'overload', name: 'Chase the Game', formation: '4-2-2-2',
    mentality: 'ultraAttacking', pressing: 'high', tempo: 'long', width: 'wide',
    note: 'Four forwards and a prayer. Use it with twenty minutes left and a '
        + 'goal to find, not from kick-off.',
    roles: { CDM: 'boxToBox', CAM: 'shadowStriker', LM: 'insideForward',
             RM: 'insideForward', ST: 'poacher', LB: 'wingback', RB: 'wingback' },
  },
  {
    id: 'controlled', name: 'Control the Middle', formation: '4-1-4-1',
    mentality: 'balanced', pressing: 'high', tempo: 'short', width: 'normal',
    note: 'A screen in front of the back four and four across the middle. Nobody '
        + 'plays through you; you create less, and concede far less.',
    roles: { CDM: 'centreHalf', CM: 'playmaker', LM: 'wideMidfielder',
             RM: 'wideMidfielder', ST: 'targetForward', CB: 'ballPlaying' },
  },
];

export const presetById = (id) => PRESETS.find((p) => p.id === id) || null;

/**
 * Put a preset on. Roles are assigned per slot of the preset's own formation,
 * and anything the preset does not name falls back to that position's default.
 */
export function applyPreset(tactics, presetId) {
  const p = presetById(presetId);
  if (!p) return tactics;
  tactics.formation = p.formation;
  tactics.shape = null;
  tactics.mentality = p.mentality;
  tactics.pressing = p.pressing;
  tactics.tempo = p.tempo;
  tactics.width = p.width;
  tactics.preset = p.id;
  tactics.overload = p.overload || 'off';
  delete tactics.instructions;
  delete tactics.gamePlan;
  const slots = formationOf(p.formation).slots;
  tactics.roles = slots.map(([slot]) => {
    const role = p.roles?.[slot] || defaultRole(slot);
    return { role, focus: defaultFocus(role) };
  });
  return tactics;
}

/** Roles are tied to the shape; a new formation starts from its own defaults. */
export function resetRoles(tactics) {
  const slots = shapeOf(tactics);
  tactics.roles = slots.map(([slot]) => {
    const role = defaultRole(slot);
    return { role, focus: defaultFocus(role) };
  });
  return tactics.roles;
}

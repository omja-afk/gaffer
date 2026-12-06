/* Formations, position familiarity, lineup selection and team strength.
 *
 * Everything the match engine knows about a side comes out of here: it is handed a
 * squad plus a tactical setup and returns the three phase ratings (attack, midfield,
 * defence) the simulation actually plays with.
 */

import { clamp } from '../core/rng.js';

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
  const base = (FORMATIONS[tactics?.formation] || FORMATIONS['4-2-3-1']).slots;
  const custom = tactics?.shape;
  return Array.isArray(custom) && custom.length === base.length ? custom : base;
}

/** True when the side has been moved off its formation's default shape. */
export const isCustomShape = (tactics) =>
  Array.isArray(tactics?.shape)
  && tactics.shape.length === ((FORMATIONS[tactics?.formation] || FORMATIONS['4-2-3-1']).slots.length);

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

export const FORMATIONS = {
  '4-3-3': { name: '4-3-3', slots: [
    ['GK', 50, 6], ['LB', 15, 26], ['CB', 36, 20], ['CB', 64, 20], ['RB', 85, 26],
    ['CDM', 50, 40], ['CM', 31, 50], ['CM', 69, 50],
    ['LW', 15, 76], ['ST', 50, 84], ['RW', 85, 76]] },

  '4-2-3-1': { name: '4-2-3-1', slots: [
    ['GK', 50, 6], ['LB', 15, 26], ['CB', 36, 20], ['CB', 64, 20], ['RB', 85, 26],
    ['CDM', 37, 40], ['CDM', 63, 40],
    ['LM', 16, 62], ['CAM', 50, 64], ['RM', 84, 62], ['ST', 50, 85]] },

  '4-4-2': { name: '4-4-2', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['LM', 15, 54], ['CM', 38, 50], ['CM', 62, 50], ['RM', 85, 54],
    ['ST', 38, 83], ['ST', 62, 83]] },

  '4-4-1-1': { name: '4-4-1-1', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['LM', 15, 52], ['CM', 38, 48], ['CM', 62, 48], ['RM', 85, 52],
    ['CAM', 50, 68], ['ST', 50, 86]] },

  '4-1-2-1-2': { name: '4-1-2-1-2 (narrow)', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['CDM', 50, 38], ['CM', 30, 54], ['CM', 70, 54], ['CAM', 50, 68],
    ['ST', 38, 85], ['ST', 62, 85]] },

  '3-5-2': { name: '3-5-2', slots: [
    ['GK', 50, 6], ['CB', 28, 20], ['CB', 50, 18], ['CB', 72, 20],
    ['LWB', 10, 50], ['CM', 34, 48], ['CDM', 50, 40], ['CM', 66, 48], ['RWB', 90, 50],
    ['ST', 38, 84], ['ST', 62, 84]] },

  '3-4-3': { name: '3-4-3', slots: [
    ['GK', 50, 6], ['CB', 28, 20], ['CB', 50, 18], ['CB', 72, 20],
    ['LWB', 11, 52], ['CM', 38, 46], ['CM', 62, 46], ['RWB', 89, 52],
    ['LW', 18, 78], ['ST', 50, 86], ['RW', 82, 78]] },

  '5-3-2': { name: '5-3-2', slots: [
    ['GK', 50, 6], ['LWB', 10, 34], ['CB', 28, 18], ['CB', 50, 16], ['CB', 72, 18], ['RWB', 90, 34],
    ['CM', 32, 48], ['CDM', 50, 42], ['CM', 68, 48],
    ['ST', 38, 82], ['ST', 62, 82]] },

  '4-5-1': { name: '4-5-1', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['LM', 13, 56], ['CM', 34, 48], ['CDM', 50, 42], ['CM', 66, 48], ['RM', 87, 56],
    ['ST', 50, 84]] },

  '4-1-4-1': { name: '4-1-4-1', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['CDM', 50, 38],
    ['LM', 15, 58], ['CM', 38, 56], ['CM', 62, 56], ['RM', 85, 58],
    ['ST', 50, 85]] },

  '4-3-1-2': { name: '4-3-1-2', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['CM', 26, 48], ['CDM', 50, 42], ['CM', 74, 48], ['CAM', 50, 66],
    ['ST', 38, 85], ['ST', 62, 85]] },

  '4-2-2-2': { name: '4-2-2-2', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['CDM', 37, 42], ['CDM', 63, 42], ['CAM', 24, 66], ['CAM', 76, 66],
    ['ST', 38, 86], ['ST', 62, 86]] },

  '3-4-2-1': { name: '3-4-2-1', slots: [
    ['GK', 50, 6], ['CB', 27, 21], ['CB', 50, 18], ['CB', 73, 21],
    ['LWB', 12, 48], ['CM', 38, 46], ['CM', 62, 46], ['RWB', 88, 48],
    ['CAM', 34, 70], ['CAM', 66, 70], ['ST', 50, 87]] },

  '4-3-2-1': { name: '4-3-2-1', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['CM', 26, 48], ['CM', 50, 44], ['CM', 74, 48],
    ['CF', 34, 72], ['CF', 66, 72], ['ST', 50, 88]] },

  '5-2-1-2': { name: '5-2-1-2', slots: [
    ['GK', 50, 6], ['LWB', 10, 34], ['CB', 29, 19], ['CB', 50, 16], ['CB', 71, 19],
    ['RWB', 90, 34], ['CM', 38, 50], ['CM', 62, 50], ['CAM', 50, 68],
    ['ST', 38, 86], ['ST', 62, 86]] },

  '4-4-2-d': { name: '4-4-2 diamond', slots: [
    ['GK', 50, 6], ['LB', 14, 27], ['CB', 36, 20], ['CB', 64, 20], ['RB', 86, 27],
    ['CDM', 50, 38], ['LM', 22, 54], ['RM', 78, 54], ['CAM', 50, 68],
    ['ST', 38, 86], ['ST', 62, 86]] },
};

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

export const PRESSING = [
  { id: 'deep', name: 'Drop Back', def: 0.08, stamina: 0.85, turnover: -0.1 },
  { id: 'balanced', name: 'Balanced', def: 0, stamina: 1, turnover: 0 },
  { id: 'high', name: 'High Press', def: -0.04, stamina: 1.2, turnover: 0.14 },
  { id: 'aggressive', name: 'Constant Pressure', def: -0.1, stamina: 1.45, turnover: 0.24 },
];

export const TEMPO = [
  { id: 'slow', name: 'Patient Build-up', chance: -0.06, quality: 0.08 },
  { id: 'normal', name: 'Normal', chance: 0, quality: 0 },
  { id: 'fast', name: 'Fast Tempo', chance: 0.08, quality: -0.05 },
];

export const WIDTH = [
  { id: 'narrow', name: 'Narrow', wide: -0.12, central: 0.1 },
  { id: 'normal', name: 'Balanced', wide: 0, central: 0 },
  { id: 'wide', name: 'Wide', wide: 0.13, central: -0.08 },
];

export function defaultTactics(formation = '4-2-3-1') {
  return {
    formation,
    lineup: [],            // 11 player ids, index-matched to the formation's slots
    bench: [],             // up to 7 ids
    mentality: 'balanced',
    pressing: 'balanced',
    tempo: 'normal',
    width: 'normal',
    captain: null,
    penalties: null,
    freeKicks: null,
    corners: null,
  };
}

const opt = (list, id) => list.find((o) => o.id === id) || list[1] || list[0];
export const mentalityOf = (t) => opt(MENTALITIES, t.mentality);
export const pressingOf = (t) => opt(PRESSING, t.pressing);
export const tempoOf = (t) => opt(TEMPO, t.tempo);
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
  for (const e of entries) {
    const weights = PHASE_WEIGHT[e.slot] || PHASE_WEIGHT.CM;
    const rating = fitRating(e.player, e.slot) * (0.80 + 0.20 * clamp(e.condition, 0, 1.1));
    if (e.slot === 'GK') gk = rating;
    for (const k of ['att', 'mid', 'def']) {
      acc[k] += rating * weights[k];
      wsum[k] += weights[k];
    }
  }

  const out = {
    att: wsum.att ? acc.att / wsum.att : 50,
    mid: wsum.mid ? acc.mid / wsum.mid : 50,
    def: wsum.def ? acc.def / wsum.def : 50,
    gk,
  };

  out.att *= 1 + m.att + w.wide * 0.05;
  out.def *= 1 + m.def + pr.def;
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

/**
 * Best available XI for a formation.
 *
 * Two passes: a greedy fill (scarcest slot first), then pairwise improvement —
 * swap any two shirts, or swap a starter for someone left out, whenever it raises
 * the total. Greedy alone gets the hard slots wrong often enough to matter.
 */
export function autoPickXI(available, formationId) {
  const f = FORMATIONS[formationId] || FORMATIONS['4-2-3-1'];
  const slotNames = f.slots.map((s) => s[0]);
  const pool = available.slice();
  const chosen = new Array(slotNames.length).fill(null);

  // Scarcest first — goalkeepers, then whichever slot has the fewest good options.
  const scarcity = (slot) => {
    if (slot === 'GK') return -1;
    return pool.filter((p) => fitRating(p, slot) >= p.ovr - 3).length;
  };
  const order = slotNames
    .map((slot, index) => ({ slot, index }))
    .sort((a, b) => scarcity(a.slot) - scarcity(b.slot));

  const used = new Set();
  for (const s of order) {
    let best = null, bestScore = -Infinity;
    for (const p of pool) {
      if (used.has(p.id)) continue;
      const score = selectionScore(p, s.slot);
      if (score > bestScore) { best = p; bestScore = score; }
    }
    if (!best) continue;
    chosen[s.index] = best.id;
    used.add(best.id);
  }

  // Local improvement.
  const byId = new Map(pool.map((p) => [p.id, p]));
  const scoreAt = (id, i) => {
    const p = byId.get(id);
    return p ? selectionScore(p, slotNames[i]) : -1000;
  };

  for (let pass = 0; pass < 4; pass++) {
    let improved = false;

    // Swap two players already in the side.
    for (let i = 0; i < chosen.length; i++) {
      for (let j = i + 1; j < chosen.length; j++) {
        if (!chosen[i] || !chosen[j]) continue;
        const now = scoreAt(chosen[i], i) + scoreAt(chosen[j], j);
        const swapped = scoreAt(chosen[j], i) + scoreAt(chosen[i], j);
        if (swapped > now + 0.01) {
          [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
          improved = true;
        }
      }
    }

    // Bring someone in from outside the XI.
    const inXI = new Set(chosen.filter(Boolean));
    for (let i = 0; i < chosen.length; i++) {
      let best = chosen[i], bestScore = chosen[i] ? scoreAt(chosen[i], i) : -Infinity;
      for (const p of pool) {
        if (inXI.has(p.id)) continue;
        const s = selectionScore(p, slotNames[i]);
        if (s > bestScore + 0.01) { best = p.id; bestScore = s; }
      }
      if (best !== chosen[i]) {
        if (chosen[i]) inXI.delete(chosen[i]);
        chosen[i] = best;
        inXI.add(best);
        improved = true;
      }
    }

    if (!improved) break;
  }

  return chosen;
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
    if (bench.includes(id)) return { ok: true, message: `${name} is already a substitute.` };
    const i = lineup.indexOf(id);
    if (i >= 0) lineup[i] = null;
    if (tactics.bench.length >= BENCH_SIZE) {
      return { ok: false, message: 'The bench is full — take someone off it first.' };
    }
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

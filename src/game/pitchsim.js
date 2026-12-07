/* The tactical view: a top-down picture of the match that is already being played.
 *
 * This is deliberately NOT a second simulation. The engine in match.js decides
 * everything — who shoots, who scores, who gets booked — and this module is handed
 * that minute's events and asked to show them. If the two ever disagreed the screen
 * would be lying, so the only facts the animation invents are the ones nobody
 * records anyway: which team-mate the ball went through on the way.
 *
 * Coordinates are pitch percentages: x runs 0 (home's own goal line) to 100 (away's),
 * y runs 0 (one touchline) to 100 (the other). Formations store the opposite
 * convention — x across, y up from your own goal — so both shapes are rotated on
 * the way in, the away side through half a turn so the two teams face each other.
 */

const PITCH = { len: 105, wid: 68 };

/* Real-pitch measurements as percentages of each axis, so the markings stay in
 * proportion however the canvas is sized. */
export const MARKS = {
  boxDepth: 16.5 / PITCH.len * 100,
  boxHalf: (40.32 / 2) / PITCH.wid * 100,
  sixDepth: 5.5 / PITCH.len * 100,
  sixHalf: (18.32 / 2) / PITCH.wid * 100,
  spot: 11 / PITCH.len * 100,
  circleX: 9.15 / PITCH.len * 100,
  circleY: 9.15 / PITCH.wid * 100,
  goalHalf: (7.32 / 2) / PITCH.wid * 100,
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;

/* Rotate a formation slot into pitch space. Home attacks towards x=100. */
function place(slot, isHome) {
  const [, sx, sy] = slot;
  return isHome
    ? { x: sy, y: sx }
    : { x: 100 - sy, y: 100 - sx };
}

/**
 * A live tactical view.
 *
 * `side.entries` is the same [{player, slot}] list the engine was given, in the
 * same order as `side.shape`, so shirt N on the screen is shirt N in the model.
 */
export function createPitch(home, away) {
  const men = [];

  const build = (side, isHome) => {
    const shape = side.shape || [];
    side.entries.forEach((e, i) => {
      const slot = shape[i] || ['CM', 50, 50];
      const p = place(slot, isHome);
      men.push({
        side: isHome ? 'home' : 'away',
        isHome,
        id: e.player?.id ?? `${isHome ? 'h' : 'a'}${i}`,
        name: e.player?.name || slot[0],
        num: e.player?.num ?? i + 1,
        slot: e.slot || slot[0],
        keeper: (e.slot || slot[0]) === 'GK',
        bx: p.x, by: p.y,          // where he lines up
        x: p.x, y: p.y,            // where he is
        tx: p.x, ty: p.y,          // where he is heading
        phase: Math.random() * Math.PI * 2,
        off: false,
      });
    });
  };
  build(home, true);
  build(away, false);

  const state = {
    men,
    ball: { x: 50, y: 50, z: 0, from: { x: 50, y: 50 }, to: { x: 50, y: 50 } },
    holder: null,          // the man on the ball
    beats: [],
    beat: null,
    elapsed: 0,
    rate: 1,               // beats run faster when the queue is behind
    flash: null,           // { text, sub, kind, left }
    shake: 0,
    trail: [],
    ballSide: 'home',
    minute: 0,
  };

  /* ------------------------------------------------------------- queueing */

  /**
   * Hand the view one minute of the match.
   * `budget` is how long the matchday loop will take before the next minute
   * arrives, so the beats can be stretched or squeezed to land on time.
   */
  function minute(mi, events, opts = {}) {
    state.minute = mi;
    state.plans = opts.plans;
    const budget = Math.max(90, opts.budget ?? 420);
    const beats = buildBeats(state, events || [], opts);
    if (!beats.length) return;
    const total = beats.reduce((s, b) => s + b.dur, 0) || 1;
    const scale = budget / total;
    for (const b of beats) b.dur *= scale;
    // A minute that arrives while the last one is still running wins: the screen
    // must never fall behind the scoreline it sits under.
    state.beats = beats;
    state.beat = null;
    state.elapsed = 0;
  }

  /* -------------------------------------------------------------- stepping */

  function tick(dt) {
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt / 260);
    if (state.flash) {
      state.flash.left -= dt;
      if (state.flash.left <= 0) state.flash = null;
    }

    let left = dt;
    let guard = 0;
    while (left > 0 && guard++ < 40) {
      if (!state.beat) {
        state.beat = state.beats.shift() || null;
        state.elapsed = 0;
        if (!state.beat) break;
        startBeat(state, state.beat);
      }
      const step = Math.min(left, state.beat.dur - state.elapsed);
      state.elapsed += step;
      left -= step;
      applyBeat(state, state.elapsed / Math.max(1, state.beat.dur));
      if (state.elapsed >= state.beat.dur) {
        endBeat(state, state.beat);
        state.beat = null;
      }
    }

    moveMen(state, dt);
    trail(state, dt);
  }

  return {
    state,
    minute,
    tick,
    get ball() { return state.ball; },
    get men() { return state.men; },
    get flash() { return state.flash; },
    /** Who the lower third should be naming right now. */
    carrier: () => state.holder,
    /** Mark a man as substituted so he stops being drawn. */
    swap(offId, onPlayer, slot) {
      const m = state.men.find((p) => p.id === offId);
      if (!m) return;
      m.id = onPlayer?.id ?? m.id;
      m.name = onPlayer?.name || m.name;
      m.num = onPlayer?.num ?? m.num;
      m.slot = slot || m.slot;
    },
    /** Re-read a side's shape after the manager changes it mid-match. */
    reshape(isHome, shape) {
      if (!Array.isArray(shape)) return;
      let i = 0;
      for (const m of state.men) {
        if (m.isHome !== isHome) continue;
        const slot = shape[i++];
        if (!slot) continue;
        const p = place(slot, isHome);
        m.bx = p.x; m.by = p.y; m.slot = slot[0];
      }
    },
  };
}

/* ----------------------------------------------------------------- beats */

const BEAT = {
  pass: 1, carry: 1, shot: 1, goal: 1, save: 1, wide: 1,
  restart: 1, hold: 1, foul: 1, flag: 1,
};

function pick(list, fn) {
  let best = null, bestV = -Infinity;
  for (const it of list) { const v = fn(it); if (v > bestV) { bestV = v; best = it; } }
  return best;
}

const sideMen = (s, which) => s.men.filter((m) => m.side === which && !m.off);
const goalX = (which) => (which === 'home' ? 100 : 0);

/**
 * Turn one minute of engine events into something to watch.
 *
 * The shape of a minute is always the same — a side wins it, moves the ball
 * forward through two or three team-mates, and the minute ends in whatever the
 * engine actually recorded. With no event at all it ends in a turnover, which is
 * what most minutes of football are.
 */
function buildBeats(s, events, opts) {
  const out = [];
  const shots = events.filter((e) => ['goal', 'save', 'shot-off'].includes(e.type));
  const cards = events.filter((e) => e.type === 'card-y' || e.type === 'card-r');
  const flags = events.filter((e) => e.type === 'offside');
  const big = events.find((e) => e.type === 'kickoff' || e.type === 'halftime'
                              || e.type === 'fulltime');

  if (big && big.type !== 'kickoff' && !shots.length) {
    out.push({ t: 'restart', to: { x: 50, y: 50 }, dur: 260, which: 'home' });
    out.push({ t: 'hold', dur: 340 });
    return out;
  }

  // Whose minute is it? A side that had a shot plainly had the ball; otherwise
  // the possession tick the engine just awarded decides it.
  const ev = shots[0] || cards[0] || flags[0];
  const which = ev?.team || (opts.possHome ? 'home' : 'away');
  const other = which === 'home' ? 'away' : 'home';
  s.ballSide = which;

  const mine = sideMen(s, which);
  const gx = goalX(which);
  const dir = which === 'home' ? 1 : -1;

  // Start the move with whoever is deepest on the side that has it.
  let carrier = s.holder && s.holder.side === which
    ? s.holder
    : pick(mine.filter((m) => !m.keeper), (m) => -m.x * dir);
  if (!carrier) carrier = mine[0];

  const target = ev ? 76 : 58 + Math.random() * 14;   // how far upfield the move gets
  const range=s.plans?.[which]?.range ?? 1;
  const steps=(ev?3:2)+1-range;

  for (let i = 0; i < steps; i++) {
    const want = which === 'home'
      ? lerp(carrier.x, 50 + target / 2, (i + 1) / steps)
      : lerp(carrier.x, 50 - target / 2, (i + 1) / steps);
    const next = pick(
      mine.filter((m) => m !== carrier && !m.keeper),
      (m) => -(Math.abs(m.x - want) * 1.5 + Math.abs(m.y - carrier.y) * 0.5)
             + (Math.random() * 8));
    if (!next) break;
    out.push({ t: Math.random() < 0.25 ? 'carry' : 'pass', man: next, dur: 230 });
    carrier = next;
  }

  if (flags.length && !shots.length) {
    out.push({ t: 'flag', man: carrier, dur: 260, which });
    out.push({ t: 'restart', to: { x: gx === 100 ? 72 : 28, y: 50 }, dur: 240, which: other });
    return out;
  }

  if (cards.length && !shots.length) {
    const victim = pick(sideMen(s, other), (m) => -Math.abs(m.x - carrier.x));
    out.push({ t: 'foul', man: victim || carrier, dur: 300, which: other,
               red: cards[0].type === 'card-r' });
    out.push({ t: 'hold', dur: 220 });
    return out;
  }

  for (const shot of shots) {
    // Shoot from wherever the man with the ball has arrived, not from a fixed spot.
    const which = shot.team;
    const other = which === 'home' ? 'away' : 'home';
    const gx = goalX(which), dir = which === 'home' ? 1 : -1;
    const shooters = sideMen(s, which);
    const shooter = shooters.find((p) => p.id === (shot.data?.scorer ?? shot.data?.shooter)) || pick(shooters.filter((m) => !m.keeper),
      (m) => m.x * dir + (m === carrier ? 22 : 0) + Math.random() * 10);
    out.push({ t: 'carry', man: shooter, dur: 180 });
    const keeper = sideMen(s, other).find((m) => m.keeper);
    const aim = { x: gx, y: 50 + (Math.random() - 0.5) * 2 * MARKS.goalHalf * 0.8 };

    if (shot.type === 'goal') {
      out.push({ t: 'shot', man: shooter, to: aim, dur: 300 });
      out.push({ t: 'goal', man: shooter, to: aim, dur: 760, which });
      out.push({ t: 'restart', to: { x: 50, y: 50 }, dur: 260, which: other });
    } else if (shot.type === 'save') {
      const save = { x: gx + (which === 'home' ? -3 : 3), y: 50 + (Math.random() - 0.5) * 16 };
      out.push({ t: 'shot', man: shooter, to: save, dur: 290 });
      out.push({ t: 'save', man: keeper, to: save, dur: 360, which: other });
    } else {
      const miss = { x: gx + (which === 'home' ? 2 : -2),
                     y: 50 + (Math.random() < 0.5 ? -1 : 1) * (MARKS.goalHalf + 4 + Math.random() * 7) };
      out.push({ t: 'shot', man: shooter, to: miss, dur: 300 });
      out.push({ t: 'wide', man: shooter, to: miss, dur: 300, which });
      out.push({ t: 'restart', to: { x: gx === 100 ? 94 : 6, y: 50 }, dur: 240, which: other });
    }
  }

  if (!shots.length) {
    // Nothing came of it: the other lot win it back.
    const winner = pick(sideMen(s, other), (m) => -Math.abs(m.x - carrier.x) - Math.abs(m.y - carrier.y));
    if (winner) out.push({ t: 'pass', man: winner, dur: 260 });
  }
  return out;
}

/* --------------------------------------------------------------- playback */

function startBeat(s, b) {
  s.ball.from = { x: s.ball.x, y: s.ball.y };
  if (b.man) s.ball.to = { x: b.man.x, y: b.man.y };
  if (b.to) s.ball.to = { x: b.to.x, y: b.to.y };
  if (b.t === 'pass' || b.t === 'carry' || b.t === 'save') s.holder = b.man || s.holder;
  if (b.t === 'shot') s.holder = b.man || s.holder;
  if (b.which) s.ballSide = b.which;

  if (b.t === 'goal') {
    s.flash = { text: 'GOAL', sub: b.man?.name || '', kind: 'goal', left: 1500, side: b.which };
    s.shake = 1;
  } else if (b.t === 'save') {
    s.flash = { text: 'SAVED', sub: b.man?.name || '', kind: 'save', left: 900, side: b.which };
  } else if (b.t === 'wide') {
    s.flash = { text: 'OFF TARGET', sub: b.man?.name || '', kind: 'miss', left: 850, side: b.which };
  } else if (b.t === 'foul') {
    s.flash = { text: b.red ? 'RED CARD' : 'FOUL', sub: '', kind: b.red ? 'red' : 'foul',
                left: 900, side: b.which };
  } else if (b.t === 'flag') {
    s.flash = { text: 'OFFSIDE', sub: '', kind: 'foul', left: 800, side: b.which };
  }
}

function applyBeat(s, t) {
  const b = s.beat;
  if (!b || b.t === 'hold') return;
  const to = b.to || b.man || s.ball.to;
  const e = b.t === 'carry' ? t : 1 - Math.pow(1 - t, 2);   // passes arrive, carries travel
  s.ball.x = lerp(s.ball.from.x, to.x, e);
  s.ball.y = lerp(s.ball.from.y, to.y, e);
  // Shots and long passes leave the deck.
  const far = Math.hypot(to.x - s.ball.from.x, to.y - s.ball.from.y);
  s.ball.z = (b.t === 'shot' ? 1 : far > 26 ? 0.5 : 0) * Math.sin(Math.PI * t);
}

function endBeat(s, b) {
  if (b.t === 'pass' || b.t === 'carry') s.holder = b.man || s.holder;
  if (b.t === 'goal') { s.ball.x = b.to.x; s.ball.y = b.to.y; }
  if (b.t === 'restart') { s.holder = null; s.ballSide = b.which || s.ballSide; }
}

/* -------------------------------------------------------------- movement */

/**
 * Where everyone drifts between the ball's touches.
 *
 * Both teams slide towards the ball along the length of the pitch, which is the
 * single thing that makes a top-down view read as football rather than as dots:
 * a back four that stayed on its own eighteen-yard line all game would look like
 * a diagram, not a defence. Keepers hold their line.
 */
function moveMen(s, dt) {
  const ball = s.ball;
  const push = (ball.x - 50) * 0.30;
  const t = performance.now() / 1000;

  for (const m of s.men) {
    if (m.off) continue;
    if (m.keeper) {
      m.tx = m.isHome ? clamp(2 + (ball.x - 50) * 0.06, 1.5, 8)
                      : clamp(98 + (ball.x - 50) * 0.06, 92, 98.5);
      m.ty = clamp(50 + (ball.y - 50) * 0.42, 30, 70);
    } else {
      // The side with the ball commits; the side without it compresses.
      const inPossession = m.side === s.ballSide, plan = s.plans?.[m.side];
      const own = inPossession ? 1.12 : .9;
      const advance = inPossession ? (plan?.mentality ?? 1)-1 : (plan?.press ?? 1)-1;
      const width = inPossession ? 1 : 1+((plan?.width ?? 1)-1)*.16;
      const roam = inPossession && (plan?.roam || plan?.support) ? 3.5 : 1.6;
      m.tx = clamp(m.bx * own + (m.isHome ? (1 - own) * 12 : (1 - own) * 88) + push + (m.isHome?1:-1)*advance*5, 4, 96);
      m.ty = clamp(50 + (m.by-50)*width + (ball.y - 50) * 0.16 + Math.sin(t * 0.7 + m.phase) * roam, 4, 96);
      // Whoever has it goes to it.
      if (s.holder === m) { m.tx = ball.x; m.ty = ball.y; }
      else if (m.side !== s.ballSide
               && Math.hypot(m.x - ball.x, m.y - ball.y) < 14) {
        m.tx = lerp(m.tx, ball.x, 0.5); m.ty = lerp(m.ty, ball.y, 0.5);
      }
    }
    // Speed is in pitch-percent per second; a sprint is about a third of the
    // pitch in two seconds, which is roughly what a footballer manages.
    const k = Math.min(1, dt / 1000 * (s.holder === m ? 9 : 5.5));
    m.x = lerp(m.x, m.tx, k);
    m.y = lerp(m.y, m.ty, k);
  }
}

function trail(s, dt) {
  s.trail.push({ x: s.ball.x, y: s.ball.y, life: 620 });
  for (const p of s.trail) p.life -= dt;
  while (s.trail.length && s.trail[0].life <= 0) s.trail.shift();
  if (s.trail.length > 60) s.trail.splice(0, s.trail.length - 60);
}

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
    if (!state.beat && !state.beats.length) state.plan = null;   // nothing queued: plan from the screen
    const beats = buildBeats(state, events || [], opts);
    if (!beats.length) return;
    const total = beats.reduce((s, b) => s + b.dur, 0) || 1;
    // Fit the minute to its budget, but never faster than football can look.
    const scale = Math.max(budget / total, 0.35);
    for (const b of beats) b.dur *= scale;
    // Queue behind whatever is still playing; if the queue grows beyond a
    // minute's worth, play it faster so the screen keeps up with the score.
    state.beats.push(...beats);
    const left = (state.beat ? state.beat.dur - state.elapsed : 0) + state.beats.reduce((s, b) => s + b.dur, 0);
    state.rate = Math.max(1, left / (budget * 1.15));
  }

  /* -------------------------------------------------------------- stepping */

  function tick(dt) {
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt / 260);
    if (state.flash) {
      state.flash.left -= dt;
      if (state.flash.left <= 0) state.flash = null;
    }

    let left = dt * (state.rate || 1);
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
    carrier: () => state.holder || state.receiver,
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

/*
 * The ball always belongs to somebody, or is travelling between two people.
 * It changes hands only the ways it does in football: a pass that arrives, a
 * pass that is cut out, a tackle, a keeper's save, or a restart. A minute that
 * the engine gives to the other side therefore opens with them winning the ball
 * where it is, never with the ball appearing at somebody's feet.
 *
 * Beats are planned from where the previous minute's beats will leave things,
 * not from the frame on screen, so a minute that arrives early queues behind the
 * last one instead of cutting it off mid-pass.
 */

function pick(list, fn) {
  let best = null, bestV = -Infinity;
  for (const it of list) { const v = fn(it); if (v > bestV) { bestV = v; best = it; } }
  return best;
}

const sideMen = (s, which) => s.men.filter((m) => m.side === which && !m.off);
const goalX = (which) => (which === 'home' ? 100 : 0);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const otherSide = (w) => (w === 'home' ? 'away' : 'home');

/* Where a man will roughly be when the ball reaches him: a step forward from
   his line-up position towards where the play is. */
function spotOf(m, ball) {
  const dir = m.isHome ? 1 : -1;
  return { x: clamp(lerp(m.bx, ball.x, 0.25) + dir * 4, 3, 97), y: clamp(lerp(m.by, ball.y, 0.18), 4, 96) };
}

/* The planner's own idea of the state, advanced beat by beat as it plans. */
function planner(s) {
  const q = s.plan || { holder: s.holder, side: s.ballSide, ball: { x: s.ball.x, y: s.ball.y } };
  return { holder: q.holder, side: q.side, ball: { ...q.ball }, out: [] };
}

function add(p, beat) {
  p.out.push(beat);
  if (beat.end) Object.assign(p, beat.end);
  if (beat.at) p.ball = { ...beat.at };
}

/** The other side wins the ball where it is: a tackle near it, else a cut-out pass. */
function turnover(s, p, winners) {
  const ball = p.ball;
  const near = pick(sideMen(s, winners).filter((m) => !m.keeper), (m) => -dist(spotOf(m, ball), ball));
  if (!near) return;
  const gap = dist(spotOf(near, ball), ball);
  if (gap < 16 || !p.holder) {
    add(p, { t: 'tackle', man: near, dur: 440, at: ball, end: { holder: near, side: winners } });
    return;
  }
  // A pass from the man on the ball towards a team-mate, read and cut out.
  const losers = p.holder.side;
  const aim = pick(sideMen(s, losers).filter((m) => m !== p.holder && !m.keeper),
    (m) => -Math.abs(dist(spotOf(m, ball), ball) - 18));
  const lane = aim ? spotOf(aim, ball) : ball;
  const cut = pick(sideMen(s, winners).filter((m) => !m.keeper),
    (m) => -dist(spotOf(m, ball), { x: (ball.x + lane.x) / 2, y: (ball.y + lane.y) / 2 }));
  const at = { x: lerp(ball.x, lane.x, 0.55), y: lerp(ball.y, lane.y, 0.55) };
  add(p, { t: 'pass', man: cut || near, to: at, dur: 420, at, end: { holder: cut || near, side: winners } });
}

/** Move it on through team-mates towards `targetX`, with the odd run with the ball. */
function buildUp(s, p, passes, targetX) {
  const which = p.side, dir = which === 'home' ? 1 : -1;
  const opponents = sideMen(s, otherSide(which));
  for (let i = 0; i < passes && p.holder; i++) {
    if (Math.random() < 0.3 && !p.holder.keeper) {
      // He runs with it: the ball goes where he goes, not to anybody else.
      const to = { x: clamp(p.ball.x + dir * (5 + Math.random() * 7), 4, 96),
                   y: clamp(p.ball.y + (Math.random() - 0.5) * 8, 5, 95) };
      add(p, { t: 'carry', man: p.holder, to, dur: 620, at: to });
    }
    const from = p.ball;
    const want = lerp(from.x, targetX, (i + 1) / passes);
    const next = pick(sideMen(s, which).filter((m) => m !== p.holder && !m.keeper), (m) => {
      const at = spotOf(m, from), d = dist(at, from);
      const open = Math.min(14, Math.min(...opponents.map((o) => dist(spotOf(o, from), at))));
      return -Math.abs(at.x - want) * 1.4 - (d < 7 ? 20 : d > 34 ? (d - 34) * 2 : 0) + open * 0.8 + Math.random() * 3;
    });
    if (!next) break;
    const to = spotOf(next, from);
    add(p, { t: 'pass', man: next, to, dur: 360 + dist(from, to) * 9, at: to, end: { holder: next } });
  }
}

/** A dead ball: placed at a spot and given to the man who takes it. */
function restart(s, p, which, at, taker) {
  const man = taker || pick(sideMen(s, which).filter((m) => !m.keeper), (m) => -dist(m, at));
  add(p, { t: 'restart', man, to: at, which, dur: 420, at, end: { holder: man, side: which } });
}

function buildBeats(s, events, opts) {
  const p = planner(s);
  const shots = events.filter((e) => ['goal', 'save', 'shot-off'].includes(e.type));
  const cards = events.filter((e) => e.type === 'card-y' || e.type === 'card-r');
  const flags = events.filter((e) => e.type === 'offside');
  const kickoff = events.find((e) => e.type === 'kickoff');
  const pause = events.find((e) => e.type === 'halftime' || e.type === 'fulltime');

  if (pause && !shots.length) {
    add(p, { t: 'restart', to: { x: 50, y: 50 }, dur: 300, which: 'home', at: { x: 50, y: 50 }, end: { holder: null } });
    add(p, { t: 'hold', dur: 400 });
    return finish(s, p);
  }

  // Whose minute is it? A shot or an offside says so; a booking means the other
  // side had the ball and was fouled; otherwise the engine's possession tick.
  const which = shots[0]?.team || flags[0]?.team
    || (cards[0] ? otherSide(cards[0].team) : null) || (opts.possHome ? 'home' : 'away');
  const range = s.plans?.[which]?.range ?? 1;

  if (kickoff || !p.holder) {
    const centre = { x: 50, y: 50 };
    const taker = pick(sideMen(s, which).filter((m) => !m.keeper), (m) => -dist({ x: m.bx, y: m.by }, centre));
    if (kickoff || dist(p.ball, centre) < 3) restart(s, p, which, centre, taker);
    else add(p, { t: 'tackle', man: pick(sideMen(s, which), (m) => -dist(m, p.ball)), dur: 380, end: { side: which } });
    p.holder = p.out.at(-1).man; p.side = which;
  } else if (p.side !== which) {
    turnover(s, p, which);
  }

  const gx = goalX(which), dir = which === 'home' ? 1 : -1;
  const attackX = gx - dir * (shots.length ? 24 : 30 + Math.random() * 18);
  const passes = Math.max(1, (shots.length ? 2 : 1) + (range < 1 ? 1 : 0) + (Math.random() < 0.4 ? 1 : 0));
  buildUp(s, p, passes, attackX);

  if (flags.length && !shots.length) {
    const runner = pick(sideMen(s, which).filter((m) => !m.keeper), (m) => m.x * dir);
    const to = { x: clamp(runner.x + dir * 8, 5, 95), y: runner.y };
    add(p, { t: 'pass', man: runner, to, dur: 420, at: to, end: { holder: runner } });
    add(p, { t: 'flag', man: runner, dur: 380, which });
    restart(s, p, otherSide(which), to);
    return finish(s, p);
  }

  if (cards.length && !shots.length) {
    const fouler = pick(sideMen(s, cards[0].team), (m) => -dist(m, p.ball));
    add(p, { t: 'foul', man: fouler, victim: p.holder, dur: 460, which: cards[0].team, red: cards[0].type === 'card-r' });
    add(p, { t: 'hold', dur: 300 });
    if (p.holder) restart(s, p, which, { ...p.ball }, p.holder);
    return finish(s, p);
  }

  shots.forEach((shot, n) => {
    const team = shot.team, sgx = goalX(team), sdir = team === 'home' ? 1 : -1;
    const keeper = sideMen(s, otherSide(team)).find((m) => m.keeper);
    if (p.side !== team) turnover(s, p, team);
    const named = sideMen(s, team).find((m) => m.id === (shot.data?.scorer ?? shot.data?.shooter));
    const shooter = named || pick(sideMen(s, team).filter((m) => !m.keeper), (m) => m.x * sdir);
    // The ball is worked to the man who shoots, and he gets within range.
    if (shooter && p.holder !== shooter) {
      const to = { x: clamp(sgx - sdir * (14 + Math.random() * 10), 4, 96), y: clamp(50 + (shooter.by - 50) * 0.45, 18, 82) };
      add(p, { t: 'pass', man: shooter, to, dur: 420 + dist(p.ball, to) * 7, at: to, end: { holder: shooter } });
    } else if (shooter && Math.abs(sgx - p.ball.x) > 26) {
      const to = { x: sgx - sdir * 20, y: clamp(p.ball.y, 25, 75) };
      add(p, { t: 'carry', man: shooter, to, dur: 600, at: to });
    }
    const aim = { x: sgx, y: 50 + (Math.random() - 0.5) * 2 * MARKS.goalHalf * 0.8 };
    if (shot.type === 'goal') {
      add(p, { t: 'shot', man: shooter, to: aim, dur: 320, at: aim, end: { holder: null } });
      add(p, { t: 'goal', man: shooter, to: aim, dur: 900, which: team, at: aim });
      const centre = { x: 50, y: 50 }, against = otherSide(team);
      restart(s, p, against, centre, pick(sideMen(s, against).filter((m) => !m.keeper), (m) => -dist({ x: m.bx, y: m.by }, centre)));
    } else if (shot.type === 'save') {
      const save = { x: sgx - sdir * 3, y: 50 + (Math.random() - 0.5) * 16 };
      add(p, { t: 'shot', man: shooter, to: save, dur: 300, at: save, end: { holder: null } });
      add(p, { t: 'save', man: keeper, to: save, dur: 420, which: otherSide(team), at: save,
               end: { holder: keeper, side: otherSide(team) } });
      // Another shot this minute means the keeper only parried it.
      if (shots[n + 1]?.team === team) {
        const loose = { x: sgx - sdir * 12, y: clamp(save.y + (Math.random() - 0.5) * 20, 20, 80) };
        const onto = pick(sideMen(s, team).filter((m) => !m.keeper), (m) => -dist(m, loose));
        add(p, { t: 'pass', man: onto, to: loose, dur: 380, at: loose, end: { holder: onto, side: team } });
      }
    } else {
      const miss = { x: sgx + sdir * 2, y: 50 + (Math.random() < 0.5 ? -1 : 1) * (MARKS.goalHalf + 4 + Math.random() * 7) };
      add(p, { t: 'shot', man: shooter, to: miss, dur: 320, at: miss, end: { holder: null } });
      add(p, { t: 'wide', man: shooter, to: miss, dur: 340, which: team, at: miss });
      const against = otherSide(team);
      restart(s, p, against, { x: sgx - sdir * MARKS.sixDepth, y: 50 }, sideMen(s, against).find((m) => m.keeper));
    }
  });
  return finish(s, p);
}

/* Remember where these beats leave the ball, for planning the next minute. */
function finish(s, p) {
  s.plan = { holder: p.holder, side: p.side, ball: { ...p.ball } };
  return p.out;
}

/* --------------------------------------------------------------- playback */

function startBeat(s, b) {
  s.ball.from = { x: s.ball.x, y: s.ball.y };
  s.ball.to = b.to ? { ...b.to } : { x: s.ball.x, y: s.ball.y };
  if (b.which) s.ballSide = b.which;
  s.receiver = null; s.tackler = null;
  if (b.t === 'pass') { s.passer = s.holder; s.holder = null; s.receiver = b.man; }
  else if (b.t === 'carry') s.holder = b.man || s.holder;
  else if (b.t === 'tackle') s.tackler = b.man;
  else if (b.t === 'shot') { s.holder = null; }
  else if (b.t === 'restart') { s.holder = null; s.receiver = b.man || null; }
  else if (b.t === 'foul') s.tackler = b.man;

  if (b.t === 'goal') {
    s.flash = { text: 'GOAL', sub: b.man?.name || '', kind: 'goal', left: 1500, side: b.which };
    s.shake = 1;
  } else if (b.t === 'save') {
    s.flash = { text: 'SAVED', sub: b.man?.name || '', kind: 'save', left: 900, side: b.which };
  } else if (b.t === 'wide') {
    s.flash = { text: 'OFF TARGET', sub: b.man?.name || '', kind: 'miss', left: 850, side: b.which };
  } else if (b.t === 'foul') {
    s.flash = { text: b.red ? 'RED CARD' : 'FOUL', sub: b.man?.name || '', kind: b.red ? 'red' : 'foul',
                left: 900, side: b.which };
  } else if (b.t === 'flag') {
    s.flash = { text: 'OFFSIDE', sub: b.man?.name || '', kind: 'foul', left: 800, side: b.which };
  }
}

function applyBeat(s, t) {
  const b = s.beat;
  if (!b || ['hold', 'tackle', 'foul', 'flag', 'goal', 'wide'].includes(b.t)) {
    if (b?.t === 'tackle' || b?.t === 'foul') {
      // A tussle: the ball shifts a yard as the two of them meet it.
      s.ball.x = s.ball.from.x + Math.sin(t * Math.PI * 3) * 0.6;
      s.ball.y = s.ball.from.y + Math.cos(t * Math.PI * 2) * 0.5;
    }
    return;
  }
  const to = s.ball.to;
  const e = b.t === 'carry' ? t : 1 - Math.pow(1 - t, 2);   // passes arrive, carries travel
  s.ball.x = lerp(s.ball.from.x, to.x, e);
  s.ball.y = lerp(s.ball.from.y, to.y, e);
  const far = Math.hypot(to.x - s.ball.from.x, to.y - s.ball.from.y);
  s.ball.z = (b.t === 'shot' ? 1 : b.t === 'pass' && far > 26 ? 0.5 : 0) * Math.sin(Math.PI * t);
}

function endBeat(s, b) {
  if (b.at) { s.ball.x = b.at.x; s.ball.y = b.at.y; }
  s.ball.z = 0;
  if (b.end && 'holder' in b.end) s.holder = b.end.holder;
  if (b.end?.side) s.ballSide = b.end.side;
  if (b.t === 'tackle' && b.man) { s.holder = b.man; s.ballSide = b.man.side; }
  s.receiver = null; s.tackler = null; s.passer = null;
}

/* -------------------------------------------------------------- movement */

/**
 * Where everyone drifts between the ball's touches.
 *
 * Both teams slide towards the ball along the length of the pitch, which is the
 * single thing that makes a top-down view read as football rather than as dots.
 * The man on the ball runs with it, the man a pass is meant for runs onto it,
 * and the nearest defender closes him down. Keepers hold their line.
 */
function moveMen(s, dt) {
  const ball = s.ball;
  const push = (ball.x - 50) * 0.30;
  const t = performance.now() / 1000;
  // One man from the side without it steps out to press the ball.
  const chasing = s.ballSide === 'home' ? 'away' : 'home';
  const presser = s.tackler || pick(s.men.filter((m) => m.side === chasing && !m.off && !m.keeper), (m) => -dist(m, ball));

  for (const m of s.men) {
    if (m.off) continue;
    if (m.keeper && s.holder !== m && s.receiver !== m) {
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
      if (s.holder === m) { m.tx = ball.x; m.ty = ball.y; }
      else if (s.receiver === m) { m.tx = ball.to.x; m.ty = ball.to.y; }
      else if (m === presser) {
        // Close him down, stopping a yard off unless it is a tackle.
        const k = s.tackler === m ? 1 : 0.8;
        m.tx = lerp(m.tx, ball.x, k); m.ty = lerp(m.ty, ball.y, k);
      }
    }
    const fast = s.holder === m || s.receiver === m || s.tackler === m;
    const k = Math.min(1, dt / 1000 * (fast ? 7 : 4.5));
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

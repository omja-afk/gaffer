/* Drawing the tactical view.
 *
 * Everything on this canvas comes out of pitchsim, which in turn only ever shows
 * what the engine already decided. Nothing here changes the match; if the drawing
 * and the scoreline ever disagreed, the drawing is wrong.
 */

import { h } from '../../core/dom.js';
import { MARKS } from '../../game/pitchsim.js';

/* Read from the stylesheet rather than repeated here, so the canvas pitch and
 * the two CSS pitches cannot drift into three different shades of green. */
let THEME = null;
function theme() {
  if (THEME) return THEME;
  const cs = getComputedStyle(document.documentElement);
  const pick = (name, fallback) => (cs.getPropertyValue(name).trim() || fallback);
  THEME = {
    grass: [pick('--grass', '#15402a'), pick('--grass-2', '#10351f')],
    edge: pick('--grass-edge', '#081a13'),
    line: pick('--grass-line', 'rgba(236,248,243,.26)'),
  };
  return THEME;
}

/**
 * A canvas that paints a pitchsim.
 *
 * Returns { el, start, stop, resize }. It owns its own animation frame rather
 * than being driven by the matchday loop, because the loop runs at one tick a
 * minute and football does not.
 */
export function tacticalView(pitchSim, opts) {
  const canvas = h('canvas.md-pitch');
  const el = h('div.md-stage-pitch', canvas);
  const ctx = canvas.getContext('2d');

  /* Thirty frames a second is more than enough for dots on a pitch, and it is
   * the rate the watchdog below runs at. */
  const FRAME_MS = 1000 / 30;

  let raf = null, timer = null, last = 0, lastPaint = 0, w = 0, hgt = 0;

  function resize() {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = r.width; hgt = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${hgt}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Advance the view and repaint it. Both loops below come through here. */
  function paint(now) {
    const dt = Math.min(90, now - (last || now));
    last = now;
    lastPaint = now;
    if (!w) { resize(); if (!w) return; }
    if (!opts.paused?.()) { pitchSim.tick(dt); opts.onFrame?.(); }
    if (pitchSim.flash && !pitchSim.flash.expires) pitchSim.flash.expires = now + pitchSim.flash.left;
    draw(ctx, w, hgt, pitchSim, opts);
  }

  function frame(now) {
    // The screen can be replaced without anybody telling us; a loop left running
    // against a detached canvas is a leak and a wasted frame every 16ms.
    if (!canvas.isConnected) { stopLoops(); return; }
    raf = requestAnimationFrame(frame);
    paint(now);
  }

  /**
   * The watchdog, and the reason this has two loops rather than one.
   *
   * requestAnimationFrame is not a promise that anything will happen. A window
   * that is open but not being composited — a browser pane behind another
   * pane, an embedded view, a backgrounded tab — can throttle it to a single
   * frame and then nothing at all, while reporting document.hidden as false
   * the whole time. Measured on the deployed site: one frame in eight hundred
   * milliseconds.
   *
   * The clock beside the pitch runs on a timer, so it keeps counting. The
   * result is a match that is plainly being played next to a picture that has
   * stopped dead, which does not look like a throttled animation. It looks
   * like there is no match in there at all.
   *
   * So the timer drives the view and rAF is only an optimisation: when it is
   * firing it does the work and this does nothing, and when it is not, this
   * keeps the game moving.
   */
  function watchdog() {
    if (!canvas.isConnected) { stopLoops(); return; }
    const now = performance.now();
    if (now - lastPaint < FRAME_MS * 1.6) return;
    paint(now);
  }

  function stopLoops() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    if (timer) clearInterval(timer);
    timer = null;
  }

  /* The panel can change size without the window doing anything — the pane is
   * dragged, the feed grows, the stylesheet reloads — and a canvas sized once
   * at start would stay at whatever it was then. */
  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => resize()) : null;

  return {
    el,
    canvas,
    resize,
    start() {
      if (raf || timer) return;
      last = 0;
      lastPaint = 0;
      resize();
      ro?.observe(el);
      raf = requestAnimationFrame(frame);
      timer = setInterval(watchdog, FRAME_MS);
    },
    stop() {
      ro?.disconnect();
      stopLoops();
    },
  };
}

/* ------------------------------------------------------------------ paint */

/* A pitch is 105 by 68. Stretching one to whatever shape the panel happens to be
 * squashes the whole picture — a back four ends up looking like a back four
 * standing on each other — so the playing surface keeps its own proportions and
 * the panel letterboxes around it. */
const ASPECT = 105 / 68;

function draw(ctx, w, h, sim, opts) {
  const margin = Math.max(8, Math.min(20, Math.min(w, h) * 0.035));
  const availW = w - margin * 2, availH = h - margin * 2;
  let pw = availW, ph = pw / ASPECT;
  if (ph > availH) { ph = availH; pw = ph * ASPECT; }
  const padX = (w - pw) / 2, padY = (h - ph) / 2;
  const X = (x) => padX + (x / 100) * pw;
  const Y = (y) => padY + (y / 100) * ph;
  const pad = padX;

  const shake = sim.state.shake || 0;
  ctx.save();
  if (shake > 0 && !opts.reducedMotion) {
    ctx.translate((Math.random() - 0.5) * 6 * shake, (Math.random() - 0.5) * 6 * shake);
  }

  ctx.clearRect(-30, -30, w + 60, h + 60);
  grass(ctx, w, h, padX, padY, pw, ph);
  markings(ctx, X, Y, pw, ph);

  /* The ball's recent path. Drawn as a comet rather than a hairline: it is the
     one thing on the pitch the eye has to be able to find instantly, and a
     four-pixel dot with a faint line behind it could be lost among
     twenty-two coloured discs. */
  const beat = sim.state.beat;
  if (beat && (beat.t === 'pass' || beat.t === 'shot')) {
    const target = beat.to || beat.man;
    if (target) {
      const x = X(target.x), y = Y(target.y);
      const dx = x - X(sim.ball.x), dy = y - Y(sim.ball.y);
      if (Math.hypot(dx, dy) > 10) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.strokeStyle = beat.t === 'shot' ? '#ffdf79' : 'rgba(229,255,250,.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const distance=Math.hypot(dx,dy);
        ctx.moveTo(-distance,0);
        if (beat.t==='shot') ctx.quadraticCurveTo(-distance/2,-Math.min(16,distance/8),0,0);
        else ctx.lineTo(0,0);
        ctx.moveTo(-7, -4); ctx.lineTo(0, 0); ctx.lineTo(-7, 4);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  const path=sim.state.decisionPath;
  if(path && path.expires>performance.now()){
    const x=X(path.to.x),y=Y(path.to.y);
    ctx.save();ctx.strokeStyle='#fff6bc';ctx.lineWidth=3;ctx.setLineDash([5,4]);ctx.beginPath();
    ctx.moveTo(X(path.from.x),Y(path.from.y));ctx.lineTo(x,y);ctx.stroke();
    ctx.setLineDash([]);ctx.fillStyle='#fff6bc';ctx.font='bold 14px system-ui';ctx.fillText(path.label,x-15,y-10);ctx.restore();
  }
  const tr = sim.state.trail;
  if (tr.length > 1) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 1; i < tr.length; i++) {
      const t = i / tr.length;                 // 0 oldest, 1 newest
      ctx.strokeStyle = `rgba(214, 255, 240, ${(0.42 * t * t).toFixed(3)})`;
      ctx.lineWidth = 0.8 + 2.6 * t;
      ctx.beginPath();
      ctx.moveTo(X(tr[i - 1].x), Y(tr[i - 1].y));
      ctx.lineTo(X(tr[i].x), Y(tr[i].y));
      ctx.stroke();
    }
  }

  const r = Math.max(8, Math.min(18, Math.min(pw * 0.02, ph * 0.034)));
  const holder = sim.state.holder;

  // Away first so the home side reads on top when they overlap — the user's own
  // team is the one being watched.
  const order = [...sim.men].sort((a, b) => (a.side === 'home' ? 1 : 0) - (b.side === 'home' ? 1 : 0));
  const drawn=[];
  for (const m of order) {
    if (m.off) continue;
    let cx=X(m.x), cy=Y(m.y);
    if (holder!==m) for (const p of drawn) {
      const dx=cx-p.x, dy=cy-p.y, d=Math.hypot(dx,dy), gap=2*r-d;
      if (gap>0) { cx+=gap*(d?dx/d:1); cy+=gap*(d?dy/d:0); }
    }
    cx=Math.min(padX+pw-r,Math.max(padX+r,cx));
    cy=Math.min(padY+ph-r,Math.max(padY+r,cy)); drawn.push({x:cx,y:cy});
    const col = m.side === 'home' ? opts.home : opts.away;
    man(ctx, cx, cy, r, col, m, holder === m);
  }

  ball(ctx, X(sim.ball.x), Y(sim.ball.y), sim.ball.z, r);
  ctx.restore();

  if (sim.flash && (!opts.paused || performance.now() < sim.flash.expires)) flash(ctx, w, h, sim.flash, opts);
}

function grass(ctx, w, h, padX, padY, pw, ph) {
  const t = theme();
  ctx.fillStyle = t.edge;
  ctx.fillRect(-30, -30, w + 60, h + 60);
  ctx.fillStyle = t.grass[0];
  ctx.fillRect(padX, padY, pw, ph);
  // Mown bands across the pitch; seven of them, as a camera would show.
  const bands = 7;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = t.grass[i % 2];
    ctx.fillRect(padX + (pw / bands) * i, padY, pw / bands + 0.5, ph);
  }
  // Vignette, so the eye goes to the middle where the ball is.
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25,
                                     w / 2, h / 2, Math.max(w, h) * 0.72);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,.45)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function markings(ctx, X, Y, pw, ph) {
  ctx.strokeStyle = theme().line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(X(0), Y(0), pw, ph);
  ctx.moveTo(X(50), Y(0)); ctx.lineTo(X(50), Y(100));
  ctx.stroke();

  // Centre circle: an ellipse, because the two axes are different lengths.
  ctx.beginPath();
  ctx.ellipse(X(50), Y(50), (MARKS.circleX / 100) * pw, (MARKS.circleY / 100) * ph,
              0, 0, Math.PI * 2);
  ctx.stroke();
  dot(ctx, X(50), Y(50));

  for (const side of [0, 1]) {
    const sgn = side ? -1 : 1;
    const base = side ? 100 : 0;
    ctx.beginPath();
    ctx.rect(X(base), Y(50 - MARKS.boxHalf),
             (MARKS.boxDepth / 100) * pw * sgn, (MARKS.boxHalf * 2 / 100) * ph);
    ctx.rect(X(base), Y(50 - MARKS.sixHalf),
             (MARKS.sixDepth / 100) * pw * sgn, (MARKS.sixHalf * 2 / 100) * ph);
    ctx.stroke();
    dot(ctx, X(base + MARKS.spot * sgn), Y(50));
    // Goal, drawn outside the line.
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(X(base) - (side ? 0 : 5), Y(50 - MARKS.goalHalf), 5,
                 (MARKS.goalHalf * 2 / 100) * ph);
    ctx.strokeRect(X(base) - (side ? 0 : 5), Y(50 - MARKS.goalHalf), 5,
                   (MARKS.goalHalf * 2 / 100) * ph);
  }
}

const dot = (ctx, x, y) => {
  ctx.fillStyle = theme().line;
  ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
};

function man(ctx, x, y, r, col, m, onBall) {
  // A ring on the grass under the man in possession, as the broadcast overlays
  // do it — it says who has it before you have found the ball.
  if (onBall) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.55, r * 1.5, r * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = m.keeper ? col.keeper : col.kit;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.lineWidth = onBall ? 2.4 : 1.2;
  ctx.strokeStyle = onBall ? '#ffffff' : 'rgba(0,0,0,.42)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();

  ctx.fillStyle = col.ink;
  ctx.font = `700 ${Math.round(r * 1.05)}px Barlow, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(m.num), x, y + 0.5);

  if (onBall) {
    const surname = (m.name || '').split(' ').pop();
    ctx.font = `600 ${Math.round(r * 0.78)}px Barlow, system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.strokeText(surname, x, y + r + 2);
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.fillText(surname, x, y + r + 2);
  }
}

/**
 * The ball.
 *
 * It was a four-pixel white dot and it disappeared. This is the only object on
 * the pitch that everything else is about, so it gets size, a dark rim so it
 * holds up against white shirts, a glow, and a shadow that shrinks as it goes
 * up — which is the cheapest way to show that a shot has left the ground.
 */
function ball(ctx, x, y, z, r) {
  const R = Math.max(5.5, r * 0.62);
  const lift = z * r * 2.2;

  // Shadow stays on the deck and tightens as the ball rises.
  ctx.fillStyle = `rgba(0,0,0,${(0.42 - z * 0.16).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(x, y, R * (1 - z * 0.3), R * 0.45 * (1 - z * 0.3), 0, 0, Math.PI * 2);
  ctx.fill();

  const by = y - lift;
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,.85)';
  ctx.shadowBlur = 14 + z * 10;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x, by, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // A rim, so it still reads when it crosses a white shirt or the six-yard box.
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(10,20,16,.85)';
  ctx.beginPath(); ctx.arc(x, by, R, 0, Math.PI * 2); ctx.stroke();

  // The classic panel, just enough to read as a football rather than a dot.
  ctx.fillStyle = 'rgba(12,24,20,.9)';
  ctx.beginPath(); ctx.arc(x, by, R * 0.30, 0, Math.PI * 2); ctx.fill();
}

function flash(ctx, w, h, f, opts) {
  const t = Math.min(1, f.left / 320);
  ctx.save();
  ctx.globalAlpha = t;
  const big = f.kind === 'goal';
  const col = f.kind === 'goal' ? (f.side === 'home' ? opts.home.kit : opts.away.kit)
    : f.kind === 'red' ? '#ff5a5a' : '#ffffff';

  ctx.font = `800 ${big ? Math.round(w * 0.085) : Math.round(w * 0.04)}px `
           + `"Barlow Condensed", Barlow, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = big ? 7 : 4;
  ctx.strokeStyle = 'rgba(0,0,0,.65)';
  ctx.strokeText(f.text, w / 2, h / 2);
  ctx.fillStyle = col;
  ctx.fillText(f.text, w / 2, h / 2);

  if (f.sub) {
    ctx.font = `700 ${Math.round(w * 0.024)}px Barlow, system-ui, sans-serif`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,.65)';
    ctx.strokeText(f.sub.toUpperCase(), w / 2, h / 2 + (big ? w * 0.062 : w * 0.034));
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillText(f.sub.toUpperCase(), w / 2, h / 2 + (big ? w * 0.062 : w * 0.034));
  }
  ctx.restore();
}

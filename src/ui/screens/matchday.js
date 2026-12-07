import { venueBand } from './venue.js';
import { matchConsequences } from './report.js';
import { pressRoom } from './press.js';
import { crowd, sound, mix, audioGesture } from '../../core/audio.js';
/* Matchday: the live game. Minute-by-minute commentary, running stats, and the
 * touchline decisions — substitutions and a change of shape while it is happening. */

import { h, icon, clear, mount } from '../../core/dom.js';
import { crest, portrait, ovrPill, posPill, meter, modal, closeModal, toast,
         performanceList, performanceHeader, matchRatingColour } from '../components.js';
import { MENTALITIES, PRESSING, FORMATIONS, fitRating, shapeOf } from '../../game/tactics.js';
import { getSettings, setSetting } from '../../game/save.js';
import { createPitch } from '../../game/pitchsim.js';
import { tacticalView } from './matchview.js';
import { CHANCE_CALLS, callOdds as chanceOdds } from '../../game/match.js';
import { positionOf } from '../../game/season.js';

const SPEEDS = { slow: 2200, normal: 1150, fast: 470 };

export function renderMatchday(app) {
  const g = app.game;
  const pm = g.save.pendingMatch;
  if (!pm) { app.go('hub'); return h('div'); }

  const m = app.liveMatch || (app.liveMatch = g.createUserMatch());
  const me = g.save.manager.clubId;
  const homeClub = g.data.clubById.get(pm.home);
  const awayClub = g.data.clubById.get(pm.away);

  const settings = getSettings();
  const ui = {
    speed: SPEEDS[settings.commentarySpeed] ? settings.commentarySpeed : 'normal',
    playing: false,
    timer: null,
    sidePanel: 'stats',
    showPitch: settings.tacticalView !== false,
    // Watch mode: the match plays out and never stops to ask you anything.
    // Being asked is the point of key moments for some people and an
    // interruption for others, and that is a preference, not a setting to go
    // hunting for in Options.
    watchOnly: settings.watchOnly === true,
  };
  if (ui.watchOnly) m.state.keyMoments = false;
  app.matchUI = ui;

  /* ------------------------------------------------------------- layout */

  const hGoals = h('b.md-sb-goals', '0');
  const aGoals = h('b.md-sb-goals', '0');
  const clock = h('span.md-sb-clock', '00:00');
  const ticker = h('div.md-ticker');
  const feed = h('div.md-feed');
  const side = h('div.md-side');
  const foot = h('div.md-foot');

  /* The scoreboard the broadcast would put up: competition, both sides in three
   * letters, the score, and a running clock. The clock counts seconds between
   * engine minutes so it reads as a game being played rather than a list being
   * stepped through — the minute underneath it is the real one. */
  const scoreBar = h('div.md-score',
    h('div.md-sb',
      h('span.md-sb-comp', compCode(pm.competition)),
      crest(homeClub, 20),
      h('span.md-sb-team', abbr(homeClub?.name)),
      hGoals, h('span.md-sb-dash', '–'), aGoals,
      h('span.md-sb-team', abbr(awayClub?.name)),
      crest(awayClub, 20),
      clock),
    ticker,
    h('div.grow'),
    h('button.btn.sm', { 'aria-pressed':String(!settings.muted), onclick:(e) => {
      const muted = !getSettings().muted;
      setSetting('muted',muted); audioGesture(); mix();
      e.currentTarget.textContent = muted ? 'Sound off' : 'Sound on';
      e.currentTarget.setAttribute('aria-pressed',String(!muted));
    } }, settings.muted ? 'Sound off' : 'Sound on'),
    h('button.btn.sm', { onclick: async (e) => {
      const button = e.currentTarget;
      const expand = () => {
        const on = root.classList.toggle('match-theatre');
        button.textContent = on ? 'Exit full screen' : 'Full screen';
      };
      if (root.classList.contains('match-theatre')) { expand(); return; }
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else {
          await document.documentElement.requestFullscreen();
          if (!document.fullscreenElement) { expand(); return; }
          button.textContent = 'Exit full screen';
          document.addEventListener('fullscreenchange', () => { button.textContent = 'Full screen'; },{once:true});
        }
      } catch { expand(); }
    } }, 'Full screen'),
    h('div.md-live', h('i'), 'LIVE'));

  /* ---------------------------------------------------- the tactical view */

  const colours = kits(homeClub, awayClub);

  const sim = createPitch(
    { entries: m.state.home.onPitch, shape: shapeOf(m.state.home.tactics) },
    { entries: m.state.away.onPitch, shape: shapeOf(m.state.away.tactics) });
  app.matchSim = sim;

  const lower = h('div.md-lower');
  const chance = h('div.md-chance');
  const moment = h('div.md-moment.on',
    h('small', pm.competition.toUpperCase()),
    h('b', `${homeClub?.name}  v  ${awayClub?.name}`),
    h('span', 'KICK OFF'));
  let recording = null;
  const frame = () => {
    if (!recording || recording.frames.length >= 80) return;
    recording.frames.push({ball:{...sim.ball}, men:sim.men.map((p) => [p.x,p.y]),
      trail:sim.state.trail.map((p) => ({...p})), flash:sim.flash && {...sim.flash}});
  };
  const view = tacticalView(sim, { ...colours, onFrame:frame, paused: () => !ui.playing, reducedMotion: settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches });
  const stage = h('div.md-stage', view.el, lower, chance, moment);
  app.matchView = view;

  const main = h(`div.md-main${ui.showPitch ? '' : '.no-pitch'}`, stage, feed);
  const root = h('div.md', scoreBar, h('div.md-body', main, side), foot);
  if (ui.showPitch) view.start();

  /* -------------------------------------------------------------- draw */

  let lastDrawn = 0;

  const teamColour = {
    home: (homeClub?.colours || [])[0] || 'var(--acc)',
    away: (awayClub?.colours || [])[0] || 'var(--red)',
  };
  const teamName = { home: homeClub?.name, away: awayClub?.name };

  const drawEvents = () => {
    const evs = m.state.events;
    for (let i = lastDrawn; i < evs.length; i++) {
      feed.appendChild(eventNode(evs[i], teamColour, teamName));
      if (evs[i].type === 'goal') showMoment(evs[i]);
    }
    lastDrawn = evs.length;
    feed.scrollTop = feed.scrollHeight;
  };

  let momentTimer = setTimeout(() => moment.classList.remove('on'), 1650);
  const showMoment = (event) => {
    clearTimeout(momentTimer);
    clear(moment);
    const side = event.team === 'away' ? awayClub : homeClub;
    moment.append(
      h('small', `${event.minute}' · ${side?.name || 'GOAL'}`),
      h('b', 'GOAL'),
      h('span', event.text.replace(/^GOAL!\s*/i, '').split('. ')[0]));
    moment.classList.add('goal', 'on');
    momentTimer = setTimeout(() => moment.classList.remove('on'), 2400);
  };

  const drawScore = () => {
    hGoals.textContent = String(m.state.home.goals);
    aGoals.textContent = String(m.state.away.goals);
    const mi = m.state.minute;
    clock.textContent = m.state.finished ? 'FT' : `${String(mi).padStart(2, '0')}:00`;
    clock.classList.toggle('ft', m.state.finished);
    const last = [...m.state.events].reverse()
      .find((e) => ['goal', 'card-y', 'card-r', 'sub', 'injury', 'penalty'].includes(e.type));
    clear(ticker);
    if (last) {
      ticker.append(
        h(`span.md-tick-kind.${last.type}`, TICKER_LABEL[last.type] || ''),
        h('span.md-tick-txt', `${last.minute}'  ${tickerName(last, m)}`));
    }
  };

  /* Seconds between engine minutes. The engine knows nothing about them; this
     only stops the clock from sitting still for most of a second. */
  let clockStart = 0;
  const runClock = () => {
    if (m.state.finished || !ui.playing) return;
    const span = SPEEDS[ui.speed] || 420;
    const frac = Math.min(0.98, (performance.now() - clockStart) / span);
    const secs = Math.floor(frac * 60);
    clock.textContent = `${String(m.state.minute).padStart(2, '0')}:`
                      + `${String(secs).padStart(2, '0')}`;
  };

  const drawSide = () => {
    clear(side);
    app.matchRedraw = drawAll;
    side.appendChild(sidePanel(app, m, ui, drawAll));
  };

  const drawFoot = () => {
    clear(foot);
    foot.append(...footControls(app, m, ui, { drawAll, drawFoot, tick, finish,
                                              feedPitch, drawScore, drawEvents, drawSide,
                                              chance }));
  };

  const drawAll = () => { drawScore(); drawEvents(); drawSide(); drawFoot(); };

  /* -------------------------------------------------------------- loop */

  /* The possession tick the engine awarded for the minute just played — the
     cumulative counters, differenced, because the engine does not record it. */
  let possBefore = { home: 0, away: 0 };

  const feedPitch = (evs) => {
    if (!ui.showPitch) return;
    recording = null;
    const event = evs.find((e) => e.type === 'goal') || evs.find((e) => ['save','shot-off'].includes(e.type));
    if (event && (!m.highlight?.frames.length || event.type === 'goal')) {
      recording = {event, frames:[], players:sim.men.map((p) => ({...p}))};
      m.highlight = recording;
    }
    const t = m.state.possessionTicks;
    const possHome = (t.home - possBefore.home) >= (t.away - possBefore.away);
    possBefore = { ...t };
    sim.minute(m.state.minute, evs, {
      budget: Math.max(150, SPEEDS[ui.speed] || 420),
      possHome,
    });
  };

  const drawLower = () => {
    if (!ui.showPitch) return;
    const c = sim.carrier();
    if (!c) { lower.classList.remove('on'); return; }
    if (lower.dataset.id === String(c.id)) return;
    lower.dataset.id = String(c.id);
    const club = c.side === 'home' ? homeClub : awayClub;
    const live = (c.side === 'home' ? m.state.home : m.state.away)
      .onPitch.find((p) => p.player.id === c.id);
    clear(lower);
    lower.classList.add('on');
    lower.append(
      h('span.md-lower-bar', { style: { background: colours[c.side].kit } }),
      crest(club, 18),
      h('b', c.name),
      h('span.md-lower-pos', c.slot),
      live ? h('span.md-lower-rate',
        { style: { color: matchRatingColour(live.rating) } }, live.rating.toFixed(1)) : null);
  };

  const interval = h('div.interval');
  const mine = m.state.home.club.id === me ? m.state.home : m.state.away;
  root.insertBefore(interval, foot);
  function halfTime() {
    if (m.state.minute !== 45 || ui.halfReleased || m.pending()) return false;
    stop(); sound('whistle'); clock.textContent = 'HT · 45:00';
    if (!interval.childElementCount) interval.append(
      h('div', h('small', 'DRESSING ROOM · HALF-TIME'), h('h2', `${homeClub.name} ${m.state.home.goals}–${m.state.away.goals} ${awayClub.name}`),
        h('p', `Shots ${m.state.home.stats.shots}–${m.state.away.stats.shots} · Make changes before the second half.`)),
      h('div.interval-actions', ['Encourage', 'Demand a response'].map((label, i) => h('button.btn', {
        onclick: () => {
          const behind = mine.goals < (mine === m.state.home ? m.state.away : m.state.home).goals;
          const delta = i ? (behind ? 0.065 : -0.025) : 0.035;
          mine.morale = Math.max(0, Math.min(1, mine.morale + delta));
          for (const p of mine.onPitch.filter((p) => !p.off)) {
            const ps = g.state(p.player.id);
            if (ps) ps.morale = Math.max(0, Math.min(1, ps.morale + delta));
          }
          for (const b of interval.querySelectorAll('.interval-actions button')) b.disabled = true;
          toast(delta > 0 ? 'The team responded. Morale rose.' : 'The criticism unsettled the team.');
        },
      }, label))),
      h('button.btn.pri', {onclick: () => {
        ui.halfReleased = true; interval.hidden = true; sound('whistle'); play();
      }}, 'Start second half'));
    interval.hidden = false; drawFoot(); return true;
  }
  interval.hidden = true;
  ui.togglePitch = () => {
    ui.showPitch = !ui.showPitch; setSetting('tacticalView', ui.showPitch);
    main.classList.toggle('no-pitch', !ui.showPitch);
    if (ui.showPitch) view.start(); else view.stop();
    drawFoot();
  };
  function tick() {
    if (halfTime()) return;
    if (m.state.finished) { stop(); finish(); return; }
    if (m.pending()) { stop(); askChance(); return; }
    const evs = m.step();
    feedPitch(evs);
    crowd(evs.some((e) => e.type === 'goal') ? 1.5 : evs.some((e) => ['save','shot-off','penalty'].includes(e.type)) ? 0.85 : 0.32);
    clockStart = performance.now();
    drawScore();
    drawEvents();
    if (ui.sidePanel === 'stats') drawSide();
    if (m.pending()) { stop(); askChance(); return; }
    if (m.state.finished) { stop(); finish(); } else halfTime();
  }

  function stop() {
    ui.playing = false; crowd(0);
    if (ui.timer) { clearInterval(ui.timer); ui.timer = null; }
    if (ui.frameTimer) { clearInterval(ui.frameTimer); ui.frameTimer = null; }
    drawFoot();
  }

  function play() {
    if (m.state.finished || ui.playing || halfTime()) return;
    if (m.pending()) { askChance(); return; }
    chance.classList.remove('on');
    const delay = SPEEDS[ui.speed];
    crowd(0.32);
    ui.playing = true;
    clockStart = performance.now();
    ui.timer = setInterval(tick, delay);
    // The clock and the name bar move between engine minutes; the pitch has its
    // own animation frame and does not need this.
    ui.frameTimer = setInterval(() => { runClock(); drawLower(); }, 110);
    drawFoot();
  }
  ui.play = play;
  ui.stop = stop;

  /* --------------------------------------------------------- your chances */

  /**
   * The engine has stopped on one of your side's chances and wants an answer.
   *
   * Nothing is recorded until a button here is pressed: no shot, no xG, no
   * rating. The call shifts the odds the engine then rolls against, so the
   * answer matters without the screen deciding the outcome.
   */
  function askChance() {
    const pc = m.pending();
    if (!pc) return;
    const sp = pc.shooter.player;
    clear(chance);
    chance.classList.add('on');
    chance.appendChild(h('div.md-chance-card',
      h('div.md-chance-kick', `${m.state.minute}' · YOUR CALL`),
      h('h4', `${sp.name} is through`),
      h('div.md-chance-calls',
        ...CHANCE_CALLS.map((c) => h('button.md-call', {
          onclick: () => {
            chance.classList.remove('on');
            const evs = m.decide(c.id);
            feedPitch(evs);
            drawScore(); drawEvents(); drawSide();
            if (!m.state.finished) play(); else { stop(); finish(); }
          },
        }, h('b', c.name), h('span', c.note), h('i', callOdds(c.id, sp)))))));
  }

  function finish() {
    const res = m.result();
    if (app.matchCommitted) return;
    app.matchCommitted = true;
    sound('whistle'); crowd(0); view.stop();
    g.finishUserMatch(res);
    app.autosave();
    drawAll();
    setTimeout(() => showFullTime(app, res, m), 500);
  }

  drawAll();
  // A short beat before kick-off so the screen settles.
  sound('whistle'); play();
  return root;
}

/* -------------------------------------------------------------- events */

const EVENT_ICON = {
  goal: 'ball', save: 'whistle', 'shot-off': 'next', 'card-y': 'card', 'card-r': 'card',
  sub: 'swap', injury: 'injury', kickoff: 'whistle', halftime: 'whistle',
  fulltime: 'whistle', penalty: 'ball', offside: 'whistle', added: 'whistle',
  blocked: 'whistle',
};

function eventNode(e, colour, names) {
  const cls = e.kind === 'goal' ? 'goal' : e.kind === 'card-y' ? 'card-y'
    : e.kind === 'card-r' ? 'card-r' : e.kind === 'injury' ? 'injury'
    : e.kind === 'big' ? 'big' : '';
  return h(`div.ev${cls ? '.' + cls : ''}`,
    h('div.min', e.minute ? `${e.minute}'` : ''),
    h('div.ic',
      // A stripe in the club's colour, so you can read at a glance whose chance
      // or whose booking it was without parsing the sentence.
      e.team ? h('span.ev-team', {
        style: { background: colour[e.team] }, title: names[e.team],
      }) : null,
      icon(EVENT_ICON[e.type] || 'doc')),
    h('p', e.text));
}

/* ----------------------------------------------------------- side panel */

function sidePanel(app, m, ui, redraw) {
  const tabs = h('div', {
    style: { display: 'flex', gap: '4px', padding: '12px 14px 0' },
  },
    ...['stats', 'home', 'away'].map((id) => h(`button.btn.sm${ui.sidePanel === id ? '.on' : ''}`,
      { onclick: () => { ui.sidePanel = id; redraw(); } },
      id === 'stats' ? 'Stats'
        : id === 'home' ? m.state.home.club.name.slice(0, 12)
        : m.state.away.club.name.slice(0, 12))));

  if (ui.sidePanel === 'stats') return h('div', tabs, statsPanel(m));
  const side = ui.sidePanel === 'home' ? m.state.home : m.state.away;
  return h('div', tabs, teamSheet(app, m, side));
}

function statsPanel(m) {
  const h_ = m.state.home.stats, a = m.state.away.stats;
  const bar = (label, hv, av, fmt = (v) => String(v)) => {
    const total = (hv + av) || 1;
    return h('div.statbar', { style: { marginBottom: '12px' } },
      h('label', h('b', fmt(hv)), h('span', label), h('b', fmt(av))),
      h('div.track',
        h('i.h', { style: { width: `${(hv / total) * 100}%` } }),
        h('i.a', { style: { width: `${(av / total) * 100}%` } })));
  };

  return h('div.md-bar',
    bar('Possession', h_.possession || possessionNow(m, 'home'),
        a.possession || possessionNow(m, 'away'), (v) => `${v}%`),
    bar('Shots', h_.shots, a.shots),
    bar('On target', h_.onTarget, a.onTarget),
    bar('Expected goals', h_.xg, a.xg, (v) => v.toFixed(2)),
    bar('Corners', h_.corners, a.corners),
    bar('Fouls', h_.fouls, a.fouls),
    bar('Yellow cards', h_.yellow, a.yellow),
    bar('Offsides', h_.offside, a.offside));
}

function possessionNow(m, which) {
  const t = m.state.possessionTicks;
  const total = t.home + t.away || 1;
  return Math.round((t[which] / total) * 100);
}

/**
 * A side's squad as the games show it: the eleven, then whoever has come on,
 * then the bench, with the position column as its own strip and the arrows
 * marking each change. Picking a row puts that player in the card above it.
 */
function teamSheet(app, m, side) {
  const g = app.game;
  const isMine = side.club.id === g.save.manager.clubId;
  const ui = app.matchUI;
  const capId = isMine ? g.save.tactics?.captain : null;

  // Starters first, then substitutes who are on, then the unused bench — which
  // is the order the list is read in.
  const rows = [];
  for (const p of side.onPitch) {
    rows.push({
      id: p.player.id, player: p.player, pos: p.slot, name: p.player.name,
      rating: p.rating, goals: p.goals || 0, assists: p.assists || 0,
      yellow: p.yellow >= 1, red: !!p.red,
      captain: p.player.id === capId,
      minutes: p.minutes,
      // cameOn is the minute he arrived, and starters simply do not have one.
      onBench: p.cameOn > 0, cameOn: p.cameOn > 0, wentOff: !!p.off,
    });
  }
  for (const b of side.bench) {
    if (b.used) continue;
    rows.push({
      id: b.player.id, player: b.player, pos: b.player.pos, name: b.player.name,
      rating: null, goals: 0, assists: 0, onBench: true,
    });
  }

  if (ui.sheetSel == null || !rows.some((r) => r.id === ui.sheetSel)) {
    ui.sheetSel = rows[0]?.id ?? null;
  }
  const sel = rows.find((r) => r.id === ui.sheetSel);

  return h('div.md-sheet',
    performanceHeader(sel?.player, sel, g.data),
    performanceList(rows, {
      selectedId: ui.sheetSel,
      onSelect: (r) => { ui.sheetSel = r.id; app.matchRedraw?.(); },
    }),
    isMine && !m.state.finished
      ? h('div', { style: { padding: '12px 14px' } },
          h('button.btn.pri', { style: { width: '100%' },
            onclick: () => openSubs(app, m) }, icon('swap'), 'Make a Substitution'))
      : null);
}

/* ------------------------------------------------------------- controls */

function footControls(app, m, ui, ctl) {
  const g = app.game;
  const finished = m.state.finished;

  // The words the games use, rather than a generic media player's.
  const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'],
                  ['instant', 'Sim to End']];
  const speed = h('div.speedsel',
    ...SPEEDS.map(([id, label]) =>
      h(`button${ui.speed === id ? '.on' : ''}`, {
        onclick: () => {
          if (id === 'instant') {
            const wasPlaying = ui.playing;
            ui.stop();
            let confirmed = false;
            modal({ title: 'Simulate the remaining minutes?', size: 'narrow',
              body: h('p', 'The assistant will resolve all remaining chances and record the final result.'),
              actions: [h('button.btn', { onclick: closeModal }, 'Keep watching'),
                h('button.btn.pri', { onclick: () => {
                  confirmed = true; closeModal(); m.runToEnd(); ctl.drawAll(); ctl.finish();
                } }, 'Simulate to full time')],
              onClose: () => { if (!confirmed && wasPlaying) ui.play(); } });
            return;
          }
          ui.speed = id;
          if (ui.playing) { ui.stop(); ui.play(); } else ctl.drawAll();
        },
      }, label)));

  if (finished) {
    return [
      h('div', { style: { flex: 1 } },
        h('span.num', { style: { fontSize: '16px' } }, 'Full time'),
        h('span.muted.tiny', { style: { marginLeft: '10px' } },
          `${m.state.home.club.name} ${m.state.home.goals}–`
          + `${m.state.away.goals} ${m.state.away.club.name}`)),
      h('button.btn', { onclick: () => showFullTime(app, m.result(), m) },
        icon('chart'), 'Player Performance'),
      h('button.btn.pri', {
        onclick: () => {
          app.matchView?.stop();
          app.liveMatch = null; app.matchCommitted = false; app.matchSim = null;
          app.screen = 'hub'; app.render();
        },
      }, 'Continue', icon('next')),
    ];
  }

  const mine = m.state.home.club.id === g.save.manager.clubId ? m.state.home : m.state.away;

  return [
    ui.playing
      ? h('button.btn', { onclick: () => ui.stop() }, 'Pause')
      : h('button.btn.pri', { onclick: () => ui.play(), disabled: m.state.minute === 45 && !ui.halfReleased }, icon('play'), 'Resume'),
    h('button.btn', { onclick: () => ctl.tick(), disabled: ui.playing || (m.state.minute === 45 && !ui.halfReleased) }, 'Advance a Minute'),
    speed,
    h('div', { style: { flex: 1 } }),
    h(`button.btn${ui.showPitch ? '.on' : ''}`, {
      onclick: ui.togglePitch,
    }, icon('tactics'), ui.showPitch ? 'Tactical View' : 'Commentary Only'),
    h(`button.btn${ui.watchOnly ? '.on' : ''}`, {
      title: ui.watchOnly
        ? 'The game plays itself out. Press again to be asked about your chances.'
        : 'Watch it without being asked to call the big chances.',
      onclick: () => {
        ctl.wasChance = !!m.pending();
        ui.watchOnly = !ui.watchOnly;
        setSetting('watchOnly', ui.watchOnly);
        m.state.keyMoments = !ui.watchOnly;
        // A chance already on screen is answered the safe way rather than
        // left hanging when you switch to watching.
        if (ui.watchOnly && m.pending()) {
          const evs = m.decide('shoot');
          ctl.feedPitch(evs); ctl.drawScore(); ctl.drawEvents(); ctl.drawSide();
          ctl.chance.classList.remove('on');
        }
        ctl.drawFoot();
        if (ui.watchOnly && !ui.playing && !m.state.finished && !ui.halfReleased && m.state.minute === 45) ui.play();
        else if (ui.watchOnly && !ui.playing && !m.state.finished && ctl.wasChance) ui.play();
      },
    }, icon('play'), ui.watchOnly ? 'Watching' : 'Watch Only'),
    h('button.btn', { onclick: () => openTouchline(app, m) }, icon('whistle'), 'Touchline'),
    h(`button.btn${mine.subsLeft > 0 ? '.pri' : ''}`, {
      onclick: () => openSubs(app, m), disabled: mine.subsLeft <= 0,
    }, icon('swap'), `Substitutions · ${mine.subsLeft}`),
  ];
}

/* ----------------------------------------------------------------- subs */

/**
 * Substitutions.
 *
 * The old version was two lists of thin rows and a Cancel/Confirm pair, which
 * made the one thing you are actually weighing — is this man tired enough to
 * come off, and is that man any good in his position — the hardest thing to
 * see. This shows condition and the replacement's rating *in the slot he would
 * fill*, states the change in a sentence before you commit to it, and stays
 * open so a double change is one visit rather than two.
 */
function openSubs(app, m) {
  const g = app.game;
  const mine = m.state.home.club.id === g.save.manager.clubId ? m.state.home : m.state.away;
  if (mine.subsLeft <= 0) { toast('No substitutions left.', 'warn'); return; }

  let offId = null, onId = null;
  const wasPlaying = app.matchUI.playing;
  app.matchUI.stop();

  const offList = h('div.sub-col');
  const onList = h('div.sub-col');
  const preview = h('div.sub-preview');
  const confirm = h('button.btn.pri', { disabled: true }, 'Make the change');
  const title = h('span');

  const slotOf = (id) => mine.onPitch.find((p) => p.player.id === id)?.slot;

  const redraw = () => {
    const onPitch = mine.onPitch.filter((p) => !p.off);
    const bench = mine.bench.filter((b) => !b.used);
    title.textContent = `Substitutions — ${mine.subsLeft} remaining`;

    clear(offList);
    for (const p of onPitch) {
      const spent = p.stamina < 0.62;
      offList.appendChild(h(`div.sub-row${offId === p.player.id ? '.on' : ''}`, {
        onclick: () => { offId = p.player.id; redraw(); },
      },
        h('span.sub-slot', p.slot),
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('div.sub-name', p.player.name),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px',
                              marginTop: '3px' } },
            h('div', { style: { width: '54px' } }, meter(p.stamina, 1, 0.6, 0.4)),
            h('span.tiny', { style: { color: spent ? 'var(--r-poor)' : 'var(--ink-3)' } },
              spent ? 'Running on empty' : `${Math.round(p.stamina * 100)}%`))),
        h('span.sub-rate', { style: { color: ratingColour(p.rating) } },
          p.rating.toFixed(1))));
    }
    if (!onPitch.length) offList.appendChild(h('div.empty.tiny', 'Nobody to bring off.'));

    clear(onList);
    const slot = offId ? slotOf(offId) : null;
    for (const b of bench) {
      const fit = slot ? Math.round(fitRating(b.player, slot)) : null;
      const drop = fit != null ? fit - b.player.ovr : 0;
      onList.appendChild(h(`div.sub-row${onId === b.player.id ? '.on' : ''}`, {
        onclick: () => { onId = b.player.id; redraw(); },
      },
        posPill(b.player.pos),
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('div.sub-name', b.player.name),
          h('div.tiny', { style: { marginTop: '3px', color: 'var(--ink-3)' } },
            slot
              ? (drop <= -4 ? `Out of position at ${slot}` : `Comfortable at ${slot}`)
              : 'Pick who comes off first')),
        fit != null
          ? h('span.sub-rate', { style: { color: drop <= -4 ? 'var(--amber)' : 'var(--ink)' } },
              String(fit))
          : null,
        ovrPill(b.player.ovr)));
    }
    if (!bench.length) onList.appendChild(h('div.empty.tiny', 'The bench is empty.'));

    clear(preview);
    if (offId && onId) {
      const off = onPitch.find((p) => p.player.id === offId);
      const on = bench.find((b) => b.player.id === onId);
      preview.append(
        h('span.sub-off', `${off.player.name} off`),
        h('span.sub-arrow', '→'),
        h('span.sub-on', `${on.player.name} on at ${off.slot}`));
      confirm.disabled = false;
    } else {
      preview.append(h('span.tiny.muted',
        offId ? 'Now choose who comes on.' : 'Choose who comes off.'));
      confirm.disabled = true;
    }
  };

  confirm.addEventListener('click', () => {
    if (!offId || !onId) return;
    const slot = slotOf(offId);
    const name = mine.bench.find((b) => b.player.id === onId)?.player.name;
    const ok = m.substitute(mine, offId, onId, slot);
    if (!ok) { toast('That change could not be made.', 'bad'); return; }
    toast(`${name} is on.`);
    offId = onId = null;
    if (mine.subsLeft <= 0) {
      closeModal();
      if (wasPlaying) app.matchUI.play();
      return;
    }
    redraw();   // stay open: a double change should not mean two visits
  });

  redraw();
  modal({
    title,
    body: h('div',
      h('div.grid.g2', { style: { gap: '14px' } },
        h('div', h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, 'Coming off'),
          offList),
        h('div', h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, 'Going on'),
          onList)),
      preview),
    actions: [
      h('button.btn', { onclick: () => { closeModal(); if (wasPlaying) app.matchUI.play(); } },
        'Back to Match'),
      confirm,
    ],
    onClose: () => { if (wasPlaying && !app.matchUI.playing) app.matchUI.play(); },
  });
}

function openTouchline(app, m) {
  const g = app.game;
  const mine = m.state.home.club.id === g.save.manager.clubId ? m.state.home : m.state.away;
  const wasPlaying = app.matchUI.playing;
  app.matchUI.stop();

  const group = (label, list, key) => h('div', { style: { marginBottom: '14px' } },
    h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, label),
    h('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
      list.map((o) => h(`button.btn.sm${mine.tactics[key] === o.id ? '.on' : ''}`, {
        onclick: (e) => {
          mine.tactics[key] = o.id;
          g.save.tactics[key] = o.id;
          for (const b of e.currentTarget.parentNode.children) b.classList.remove('on');
          e.currentTarget.classList.add('on');
        },
      }, o.name))));

  modal({
    title: 'Touchline instructions',
    size: 'narrow',
    body: h('div',
      h('p.tiny.dim', 'Changes take effect from the next minute.'),
      group('Mentality', MENTALITIES, 'mentality'),
      group('Defensive line', PRESSING, 'pressing')),
    actions: [h('button.btn.pri', { onclick: () => closeModal() }, 'Back to Match')],
    onClose: () => { if (wasPlaying) app.matchUI.play(); },
  });
}

/* ------------------------------------------------------------ full time */

function showFullTime(app, res, m) {
  const g = app.game;
  const home = g.data.clubById.get(res.homeId);
  const away = g.data.clubById.get(res.awayId);
  const motm = res.motm ? g.base(res.motm.id) : null;
  const me = g.save.manager.clubId;
  const leaguePosition = res.competition === g.league.name
    ? positionOf(g.save.table, me) : null;

  const stat = (label, key, fmt = (v) => String(v)) => h('div.ft-stat',
    h('b', fmt(res.stats.home[key])), h('span', label), h('b', fmt(res.stats.away[key])));

  const ratingTable = (side, label) => {
    const lines = res.players[side];
    const starters = lines.filter((l) => !(l.cameOn > 0));
    const subs = lines.filter((l) => l.cameOn > 0);
    const offIds = new Set((res.subs?.[side] || []).map((x) => x.off));

    const rows = [...starters, ...subs].map((l) => ({
      id: l.id,
      player: g.player(l.id) || g.base(l.id),
      pos: l.slot,
      name: g.base(l.id)?.name || '—',
      rating: l.rating,
      goals: l.goals || 0,
      assists: l.assists || 0,
      yellow: l.yellow >= 1,
      red: !!l.red,
      minutes: l.minutes,
      onBench: l.cameOn > 0,
      cameOn: l.cameOn > 0,
      wentOff: offIds.has(l.id),
    }));

    const state = { sel: rows[0]?.id ?? null };
    const host = h('div');
    const draw = () => {
      clear(host);
      const sel = rows.find((r) => r.id === state.sel);
      host.append(
        h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, label),
        h('div.panel', { style: { overflow: 'hidden' } },
          performanceHeader(sel?.player, sel, g.data),
          performanceList(rows, {
            selectedId: state.sel,
            onSelect: (r) => { state.sel = r.id; draw(); },
          })));
    };
    draw();
    return host;
  };
  modal({
    title: 'Full time',
    size: 'wide',
    body: h('div',
      h('div.md-score', { style: { border: 0, marginBottom: '14px' } },
        h('div.md-team.a', h('b', home?.name), crest(home, 46)),
        h('div.md-nums',
          h('div.g', String(res.homeGoals)),
          h('div.md-clock', h('span', 'FT')),
          h('div.g', String(res.awayGoals))),
        h('div.md-team', crest(away, 46), h('b', away?.name))),
      motm ? h('div', {
        style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px',
                 background: 'rgba(0,240,160,.08)', borderRadius: '3px', marginBottom: '14px' },
      },
        icon('star'),
        h('div', h('div.tiny.muted.up', 'Player of the match'),
          h('div.num', { style: { fontSize: '17px' } },
            `${motm.name} — ${res.motm.rating.toFixed(1)}`))) : null,
      venueBand(g,g.save.lastMatchReport),
      h('div.ft-summary',
        h('div.ft-summary-head', h('span', 'MATCH FACTS'),
          leaguePosition ? h('b', `League position · ${leaguePosition}`) : h('b', res.competition)),
        stat('Possession', 'possession', (v) => `${v}%`),
        stat('Shots', 'shots'), stat('Shots on target', 'onTarget'),
        stat('Expected goals', 'xg', (v) => Number(v).toFixed(2)),
        stat('Corners', 'corners'), stat('Fouls', 'fouls')),
      matchConsequences(g.save.lastMatchReport),
      pressRoom(app,'post',g.save.results.filter((r) => r.mine).at(-1)),
      h('details.report-highlights', { open: true }, h('summary', 'Match highlights'),
        m.state.events.filter((e) => ['goal', 'card-r', 'injury', 'penalty'].includes(e.type)).map((e) =>
          h('p', h('b', `${e.minute}′ `), e.text)),
        m.highlight?.frames.length > 1 ? h('button.btn', { onclick: () => replay(app, m, res) }, 'Watch highlight') : null),
      h('div.grid.g2', ratingTable('home', home?.name), ratingTable('away', away?.name))),
    actions: [
      h('button.btn.pri', {
        onclick: () => {
          closeModal();
          app.liveMatch = null; app.matchCommitted = false;
          app.screen = 'hub'; app.render();
        },
      }, 'Continue'),
    ],
  });
}

function replay(app, match, result) {
  const {event,frames,players} = match.highlight;
  const {home,away} = match.state;
  let elapsed = 0;
  const sim = {men:players.map((p) => ({...p})), state:{trail:[]}, ball:frames[0].ball,
    tick(dt) {
      elapsed += dt;
      const f = frames[Math.min(frames.length - 1, Math.floor(elapsed * frames.length / 3200))];
      this.ball = f.ball; this.flash = f.flash; this.state.trail = f.trail;
      this.men.forEach((p,i) => { [p.x,p.y] = f.men[i]; });
    }};
  const view = tacticalView(sim, kits(home.club, away.club));
  modal({title: `Highlight · ${event.minute}′`, size: 'wide',
    body: h('div', h('div.replay-pitch', view.el), h('p', event.text)),
    actions: [h('button.btn', {onclick: () => showFullTime(app, result, match)}, 'Back to report')],
    onClose: () => view.stop()});
  view.start();
}

/* Match ratings read the way the reference does: mint for a good one, peach for
   an ordinary one, magenta for a poor one. The top band used to be --acc, which
   is now the interface accent — a 9.0 would have been the same colour as the
   Resume button. */
const ratingColour = (r) => (r >= 8 ? 'var(--r-elite)' : r >= 7 ? 'var(--r-great)'
  : r >= 6.2 ? 'var(--r-good)' : 'var(--r-poor)');

/* ------------------------------------------------------------- scoreboard */

/* Three letters for the scoreboard, the way a broadcast graphic does it: the
   first word that is not a club-type prefix, so "Real Madrid" is MAD and
   "1. FC Köln" is KOL rather than "1. " or "FC ". */
const SKIP = new Set(['fc', 'afc', 'cf', 'ac', 'as', 'sc', 'ss', 'ssc', 'us', 'sv',
                      'vfl', 'vfb', 'rc', 'cd', 'ud', 'sd', 'real', 'club', 'athletic',
                      'atletico', 'atlético', 'olympique', 'deportivo', '1.', 'borussia']);
function abbr(name) {
  if (!name) return '---';
  const words = name.replace(/[.()]/g, ' ').split(/\s+/).filter(Boolean);
  const main = words.find((w) => !SKIP.has(w.toLowerCase())) || words[0] || name;
  return main.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, main.slice(0, 1).toUpperCase());
}

/**
 * A club colour as hue, saturation and lightness.
 *
 * The squad data carries both notations — some clubs are stored as hsl(), some
 * as #rrggbb — so a parser that only understood one of them quietly reported
 * "no clash" for every hex club, which is how Liverpool and Ipswich ended up on
 * the pitch in the same red.
 */
function toHsl(colour) {
  const c = String(colour || '').trim();
  const m = /hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(c);
  if (m) return { h: +m[1] % 360, s: +m[2], l: +m[3] };

  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (!hex) return null;
  const t = hex[1].length === 3 ? hex[1].split('').map((x) => x + x).join('') : hex[1];
  const n = parseInt(t, 16);
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  let hh = 0;
  if (d) {
    hh = mx === r ? ((g - b) / d + (g < b ? 6 : 0))
       : mx === g ? ((b - r) / d + 2)
       : ((r - g) / d + 4);
    hh *= 60;
  }
  return { h: hh, s: d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0, l: l * 100 };
}

/* Black text on a light shirt, white on a dark one. A club's own colour is the
   dot's fill, and the shirt number sitting on it has to stay readable. */
function inkOn(colour) {
  const c = toHsl(colour);
  return c && c.l > 58 ? '#10100f' : '#ffffff';
}

const TICKER_LABEL = {
  goal: 'GOAL', 'card-y': 'YELLOW CARD', 'card-r': 'RED CARD',
  sub: 'SUBSTITUTION', injury: 'INJURY', penalty: 'PENALTY',
};

function tickerName(e, m) {
  const ids = [...m.state.home.onPitch, ...m.state.away.onPitch];
  if (e.type === 'goal' && e.data?.scorer) {
    return ids.find((p) => p.player.id === e.data.scorer)?.player.name || '';
  }
  // Everything else only has the sentence, so take the first name-shaped run of
  // words out of it rather than inventing one.
  const match = /([A-ZÁÉÍÓÚÑÖÜÅØ][\wáéíóúñöüåø'’-]+(?:\s[A-ZÁÉÍÓÚÑÖÜÅØ][\wáéíóúñöüåø'’-]+)?)/
    .exec(e.text || '');
  return match ? match[1] : '';
}

/** The chance of a call coming off, as the overlay prints it. */
function callOdds(id, player) {
  const p = chanceOdds(id, player);
  return p >= 1 ? 'certain to get the shot away' : `${Math.round(p * 100)}% to come off`;
}

/* ------------------------------------------------------------------ kits */

/* Two shirts a human could not tell apart on a top-down view. Hue alone is not
   enough — a dark red and a dark maroon are 15 degrees and a world apart in
   name, and identical as dots. */
function clashes(a, b) {
  const x = toHsl(a), y = toHsl(b);
  if (!x || !y) return false;
  let d = Math.abs(x.h - y.h);
  if (d > 180) d = 360 - d;
  const lowSat = x.s < 14 && y.s < 14;
  return (lowSat || d < 42) && Math.abs(x.l - y.l) < 26;
}

/**
 * What each side wears on the tactical view.
 *
 * Both clubs playing in their first colour is how the view looked on its first
 * run — Ipswich and Liverpool in the same red, twenty-two indistinguishable
 * dots. The away side changes, to its own second colour where that is distinct
 * and to a neutral change strip where it is not, which is what actually happens.
 */
function kits(homeClub, awayClub) {
  const hc = (homeClub?.colours || [])[0] || 'hsl(160 60% 45%)';
  const ac = (awayClub?.colours || [])[0] || 'hsl(8 70% 56%)';
  const alt = (awayClub?.colours || [])[1];
  let away = ac;
  if (clashes(hc, ac)) {
    away = alt && !clashes(hc, alt) ? alt
      : (toHsl(hc)?.l ?? 50) > 56 ? 'hsl(222 48% 26%)' : 'hsl(52 92% 62%)';
  }
  const keeper = (base, other) => {
    const g = 'hsl(84 62% 52%)';
    return clashes(g, base) || clashes(g, other) ? 'hsl(292 52% 62%)' : g;
  };
  return {
    home: { kit: hc, keeper: keeper(hc, away), ink: inkOn(hc) },
    away: { kit: away, keeper: keeper(away, hc), ink: inkOn(away) },
  };
}

/* The competition in the corner of the scoreboard: initials when it has several
   words, the first three letters when it does not. "Premier League" is PL, not
   "PRE". */
function compCode(name) {
  if (!name) return 'LGE';
  const words = String(name).split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  if (words.length >= 2) {
    return words.map((w) => w[0]).join('').toUpperCase().slice(0, 4);
  }
  return (words[0] || name).slice(0, 3).toUpperCase();
}

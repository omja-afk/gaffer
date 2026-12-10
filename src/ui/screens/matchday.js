import { gamePlanDesk } from './gameplan.js';
import { kits } from '../../game/kits.js';
import { fixtureFacts } from '../../game/matchfacts.js';
import { venueBand } from './venue.js';
import { matchConsequences, tacticalBreakdown } from './report.js';
import { pressRoom } from './press.js';
import { crowd, sound, mix, audioGesture, whistle, matchMoments } from '../../core/audio.js';
import { stinger } from '../../core/music.js';
import { stadium } from '../../core/stadium.js';
/* Matchday: the live game. Minute-by-minute commentary, running stats, and the
 * touchline decisions — substitutions and a change of shape while it is happening. */

import { h, icon, clear, mount } from '../../core/dom.js';
import { competitionBadge, crest, portrait, ovrPill, posPill, meter, modal, closeModal, toast,
         performanceList, performanceHeader, matchRatingColour } from '../components.js';
import { FORMATIONS, fitRating, shapeOf } from '../../game/tactics.js';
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
  const scorers = {home:h('small.goal-list'),away:h('small.goal-list')};
  const team = (club,side) => h('div.broadcast-team',crest(club,38),
    h('div',h('strong',club.name),scorers[side]));
  const scoreBar = h('div.md-score.broadcast',
    h('div.broadcast-board',team(homeClub,'home'),h('div.broadcast-centre',
      h('small.competition-label',competitionBadge(g.data,pm.competition,18),pm.competition),h('div',hGoals,' – ',aGoals),clock),team(awayClub,'away')),
    h('div.broadcast-tools',ticker,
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
    h('div.md-live', h('i'), 'LIVE')));

  /* ---------------------------------------------------- the tactical view */

  const colours = kits(homeClub,awayClub,pm.kitSelection,fixtureFacts(g,pm).exact?.shirts);

  m.colours=colours;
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
    home: colours.home.kit, away: colours.away.kit,
  };
  root.style.setProperty('--home-shirt',teamColour.home);
  root.style.setProperty('--away-shirt',teamColour.away);
  const teamName = { home: homeClub?.name, away: awayClub?.name };

  const drawEvents = () => {
    const evs = m.state.events;
    for (let i = lastDrawn; i < evs.length; i++) {
      const event=evs[i];
      if(event.type==='sub' && event.data) {
        const on=m.state[event.team].onPitch.find(e=>e.player.id===event.data.on);
        if(on) sim.swap(event.data.off,on.player,on.slot);
      }
      if(event.type==='card-r') {
        const dismissed=sim.men.find(p=>p.id===event.data?.player);
        if(dismissed) dismissed.off=true;
      }
      feed.appendChild(eventNode(event, teamColour, teamName));
      if (['goal','card-y','card-r'].includes(evs[i].type)) showMoment(evs[i]);
    }
    lastDrawn = evs.length;
    feed.scrollTop = feed.scrollHeight;
  };

  let momentTimer = setTimeout(() => moment.classList.remove('on'), 2200);
  function clearOverlays() {
    clearTimeout(momentTimer);
    moment.classList.remove('on');
    sim.state.flash = null; sim.state.decisionPath=null;
  }
  root.addEventListener('clear-match-overlays',clearOverlays);
  const showMoment = (event) => {
    clearTimeout(momentTimer);
    clear(moment);
    const side = event.team === 'away' ? awayClub : homeClub;
    moment.append(
      h('small', `${event.minute}' · ${side?.name || 'GOAL'}`),
      h('b', TICKER_LABEL[event.type]),
      h('span', tickerName(event,m)));
    moment.classList.add('goal', 'on');
    momentTimer = setTimeout(() => moment.classList.remove('on'), 2400);
  };

  const drawScore = () => {
    hGoals.textContent = String(m.state.home.goals);
    aGoals.textContent = String(m.state.away.goals);
    for (const side of ['home','away']) scorers[side].textContent = goalLine(m,side);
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
      possHome, plans:{home:m.state.home.plan,away:m.state.away.plan},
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
      live ? portrait(live.player, 30, g.data) : crest(club, 26),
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
    stop(); clearOverlays(); whistle(2); clock.textContent = 'HT · 45:00';
    if (!interval.childElementCount) interval.append(
      h('div', h('small', 'DRESSING ROOM · HALF-TIME'), h('h2', `${homeClub.name} ${m.state.home.goals}–${m.state.away.goals} ${awayClub.name}`),
        h('p', `Shots ${m.state.home.stats.shots}–${m.state.away.stats.shots} · Make changes before the second half.`)),
      h('div.interval-review',h('section',h('h3','First-half facts'),statsPanel(m)),
        h('section',h('h3',mine.club.name+' · live ratings'),h('div.interval-ratings',mine.onPitch.filter(p=>!p.off).map(p=>
          h('div',h('small',p.slot),h('span',p.player.name),h('b',{style:{color:ratingColour(p.rating)}},p.rating.toFixed(1))))))),
      h('div.interval-management',
        h('button.btn',{onclick:()=>openSubs(app,m)},'Substitutions'),
        h('button.btn',{onclick:()=>openTouchline(app,m)},'Touchline tactics')),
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
        ui.halfReleased = true; interval.hidden = true; whistle(1); play();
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
    const mineSide = mine === m.state.home ? 'home' : 'away';
    const margin = mine.goals - (mine === m.state.home ? m.state.away : m.state.home).goals;
    matchMoments(evs, { mine: mineSide, minute: m.state.minute, margin });
    stadium(evs, { side: mineSide, club: mine.club.id, rival: (mine === m.state.home ? m.state.away : m.state.home).club.id, minute: m.state.minute, margin });
    clockStart = performance.now();
    drawScore();
    drawEvents();
    drawSide();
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
    if (chance.classList.contains('on')) return;
    clearOverlays();
    const sp = pc.shooter.player;
    let seconds = 15;
    const counter = h('span.chance-count',{title:'Hit it is selected when time expires'},seconds+'s');
    const resolve = id => {
      if (m.pending() !== pc) return;
      clearInterval(ui.choiceTimer);
      chance.classList.remove('on');
      const evs = m.decide(id);
      const from=sim.men.find(p=>p.id===sp.id), outcome=evs.find(e=>['goal','save','shot-off','blocked'].includes(e.type));
      if(from && outcome) {
        const mate=sim.men.find(p=>p.id===(outcome.data?.scorer ?? outcome.data?.shooter));
        const direction=from.side==='home'?1:-1;
        const goal=direction===1?100:0;
        const to=id==='square' && mate && mate!==from?mate:
          {x:id==='shoot'?goal:Math.min(99,Math.max(1,from.x+direction*11)),y:id==='shoot'?50:Math.min(97,Math.max(3,from.y+(from.y>50?-6:6)))};
        sim.state.decisionPath={from:{x:from.x,y:from.y},to:{x:to.x,y:to.y},label:CHANCE_CALLS.find(c=>c.id===id).name,expires:performance.now()+1500};
      }
      feedPitch(evs);
      drawAll();
      if (!m.state.finished) play(); else { stop(); finish(); }
    };
    ui.choiceTimer = setInterval(() => {
      if (!root.isConnected || m.pending() !== pc) { clearInterval(ui.choiceTimer); return; }
      if (document.querySelector('.modal') || document.hidden) return;
      counter.textContent = --seconds + 's';
      counter.style.setProperty('--remaining',String(seconds / 15 * 100)+'%');
      if (!seconds) resolve('shoot');
    },1000);
    clear(chance);
    chance.classList.add('on');
    chance.appendChild(h('div.md-chance-card',
      h('div.md-chance-kick', counter, `${m.state.minute}' · YOUR CALL · Hit it at zero`),
      h('h4', `${sp.name} is through`),
      h('div.md-chance-calls',
        ...CHANCE_CALLS.map((c) => h('button.md-call', {
          onclick: () => resolve(c.id),
        }, h('b', c.name), h('span', c.note), h('i', callOdds(c.id, sp)))))));
  }

  function finish() {
    const res = m.result();
    if (app.matchCommitted) return;
    clearOverlays(); clearInterval(ui.choiceTimer);
    app.matchCommitted = true;
    whistle(3); crowd(0); view.stop();
    { // The result lands as music once the whistle has gone.
      const me = g.club.id, my = res.homeId === me ? res.homeGoals : res.awayGoals, th = res.homeId === me ? res.awayGoals : res.homeGoals;
      const pens = res.penWinner ? (res.penWinner === me ? 'win' : 'loss') : null;
      setTimeout(() => stinger(pens || (my > th ? 'win' : my < th ? 'loss' : 'draw')), 1500);
    }
    g.finishUserMatch(res);
    app.autosave();
    drawAll();
    setTimeout(() => showFullTime(app, res, m), 500);
  }

  drawAll();
  // A short beat before kick-off so the screen settles.
  whistle(1); play();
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
    : e.kind === 'big' ? 'big' : ['sub','penalty'].includes(e.type)?'major':'';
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
  const tabs = h('div.match-tabs', ['stats','lineups','momentum'].map(id =>
    h('button.btn.sm',{class:ui.sidePanel===id?'on':'','aria-pressed':String(ui.sidePanel===id),
      onclick:()=>{ui.sidePanel=id;redraw();}},id[0].toUpperCase()+id.slice(1))));
  if (ui.sidePanel === 'stats') return h('div',tabs,statsPanel(m));
  if (ui.sidePanel === 'momentum') {
    const bins = Array.from({length:Math.max(6,Math.ceil(m.state.minute/15))},()=>({home:0,away:0}));
    for (const ev of m.state.events) if (ev.team && ['goal','save','shot-off','blocked'].includes(ev.type))
      bins[Math.max(0,Math.floor((ev.minute-1)/15))][ev.team]++;
    const max = Math.max(1,...bins.flatMap(b=>[b.home,b.away]));
    return h('section',tabs,h('div.panel-body',h('h3','Attacking momentum'),h('p.tiny.dim','Shot events per 15 minutes · home / away'),
      bins.map((b,i)=>h('div.momentum-row',h('small',(15*i+1)+'–'+(15*i+15)+'′'),h('div',
        ['home','away'].map(k=>h('i',{style:{width:(b[k]/max*100)+'%',background:'var(--'+k+'-shirt)'}}))),
        h('b',b.home+' / '+b.away)))));
  }
  const which = ui.lineupSide || 'home';
  const side = m.state[which];
  tabs.append(...['home','away'].map(k=>h('button.btn.sm',{title:m.state[k].club.name,
    class:k===which?'on':'',onclick:()=>{ui.lineupSide=k;redraw();}},abbr(m.state[k].club.name))));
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

  // One side's share decides the other's, so the pair always reads 100% —
  // and before anyone has had the ball it is an even split, not 0 against 100.
  const homeShare = h_.possession || possessionNow(m, 'home');
  return h('div.md-bar',
    bar('Possession', homeShare, 100 - homeShare, (v) => `${v}%`),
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
  const total = t.home + t.away;
  if (!total) return 50;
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
        disabled:!!m.pending(),title:m.pending()?'Choose how to finish the chance first':label,
        onclick: () => {
          if (id === 'instant') {
            const wasPlaying = ui.playing;
            ui.stop();
            if (!getSettings().confirmQuickSim) { m.runToEnd(); ctl.drawAll(); ctl.finish(); return; }
            const remember=h('input',{type:'checkbox'});
            let confirmed = false;
            modal({ title: 'Simulate the remaining minutes?', size: 'narrow',
              body: h('div',h('p','The assistant will resolve all remaining chances and record the final result.'),h('label',remember," Don't ask again")),
              actions: [h('button.btn', { onclick: closeModal }, 'Keep watching'),
                h('button.btn.pri', { onclick: () => {
                  confirmed = true; if (remember.checked) setSetting('confirmQuickSim',false); closeModal(); m.runToEnd(); ctl.drawAll(); ctl.finish();
                } }, 'Simulate to full time')],
              onClose: () => { if (!confirmed && wasPlaying) ui.play(); } });
            return;
          }
          ui.speed = id; setSetting('commentarySpeed',id);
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
      : h('button.btn.pri', { onclick: () => ui.play(), disabled: !!m.pending() || (m.state.minute === 45 && !ui.halfReleased) }, icon('play'), 'Resume'),
    h('button.btn', { onclick: () => ctl.tick(), disabled: ui.playing || !!m.pending() || (m.state.minute === 45 && !ui.halfReleased) }, 'Advance a Minute'),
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
          clearInterval(ui.choiceTimer);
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
    app.matchRedraw?.(); toast(`${name} is on.`);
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

  modal({
    title: 'Touchline tactics', size: 'wide',
    body: gamePlanDesk(app, mine),
    actions: [h('button.btn.pri', { onclick: closeModal }, 'Back to Match')],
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

  const colours=m.colours;
  const stat = (label,key,fmt=String) => {
    const hv=res.stats.home[key], av=res.stats.away[key], total=hv+av || 1;
    return h('div.ft-stat',h('b',fmt(hv)),h('span',label),h('b',fmt(av)),
      h('div.fact-track',['home','away'].map(k=>h('i',{style:{width:(res.stats[k][key]/total*100)+'%',background:colours[k].kit}}))));
  };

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
  const interview=pressRoom(app,'post',g.save.results.filter(r=>r.mine).at(-1));
  modal({
    title: 'Full time',
    size: 'wide',
    body: h('div.full-report',
      h('div.md-score.final-score', { style: { border: 0, marginBottom: '14px' } },
        h('div.md-team.a', h('div',h('b',home?.name),h('small.goal-list',goalLine(m,'home'))), crest(home, 50)),
        h('div.md-nums',
          h('div.g', String(res.homeGoals)),
          h('div.md-clock', h('span', 'FT')),
          h('div.g', String(res.awayGoals))),
        h('div.md-team', crest(away, 50), h('div',h('b',away?.name),h('small.goal-list',goalLine(m,'away'))))),
      motm ? h('div', {
        style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px',
                 background: 'rgba(0,240,160,.08)', borderRadius: '3px', marginBottom: '14px' },
      },
        portrait(motm,64,g.data),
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
      tacticalBreakdown(res,home,away),
      matchConsequences(g.save.lastMatchReport),
      h('details.report-highlights', { open: true }, h('summary', 'Match highlights'),
        m.state.events.filter((e) => ['goal', 'card-r', 'injury', 'penalty'].includes(e.type)).map((e) =>
          h('p', h('b', `${e.minute}′ `), e.text)),
        m.highlight?.frames.length > 1 ? h('button.btn', { onclick: () => replay(app, m, res) }, 'Watch highlight') : null),
      h('div.grid.g2', ratingTable('home', home?.name), ratingTable('away', away?.name))),
    actions: [
      interview ? h('button.btn',{onclick:()=>{modal({title:'Post-match interview',size:'wide',body:interview,
        actions:[h('button.btn',{onclick:()=>showFullTime(app,res,m)},'Return to report')]});interview.activateMedia();}},'Post-match interview') : null,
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
  const view = tacticalView(sim, match.colours);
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
const TICKER_LABEL = {
  goal: 'GOAL', 'card-y': 'YELLOW CARD', 'card-r': 'RED CARD',
  sub: 'SUBSTITUTION', injury: 'INJURY', penalty: 'PENALTY',
};

function goalLine(m,side) {
  return m.state.events.filter(e=>e.type==='goal' && e.team===side)
    .map(e=>tickerName(e,m)+' '+e.minute+'′').join(' · ');
}
function tickerName(e, m) {
  const ids = [...m.state.home.onPitch, ...m.state.away.onPitch];
  if (e.type === 'goal' && e.data?.scorer) {
    return ids.find((p) => p.player.id === e.data.scorer)?.player.name || '';
  }
  if (e.data?.player) return ids.find(p=>p.player.id===e.data.player)?.player.name || e.text;
  // Everything else only has the sentence, so take the first name-shaped run of
  // words out of it rather than inventing one.
  const match = /([A-ZÁÉÍÓÚÑÖÜÅØ][\wáéíóúñöüåø'’-]+(?:\s[A-ZÁÉÍÓÚÑÖÜÅØ][\wáéíóúñöüåø'’-]+)?)/
    .exec(e.text || '');
  return match ? match[1] : '';
}

/** The chance of a call coming off, as the overlay prints it. */
function callOdds(id, player) {
  const p = chanceOdds(id, player);
  return p >= 1 ? '100% to take the shot' : `${Math.round(p * 100)}% to come off`;
}

/* ------------------------------------------------------------------ kits */

/* Two shirts a human could not tell apart on a top-down view. Hue alone is not
   enough — a dark red and a dark maroon are 15 degrees and a world apart in
   name, and identical as dots. */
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

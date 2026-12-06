/* Matchday: the live game. Minute-by-minute commentary, running stats, and the
 * touchline decisions — substitutions and a change of shape while it is happening. */

import { h, icon, clear, mount } from '../../core/dom.js';
import { crest, portrait, ovrPill, posPill, meter, modal, closeModal, toast }
  from '../components.js';
import { MENTALITIES, PRESSING, FORMATIONS, fitRating } from '../../game/tactics.js';
import { getSettings } from '../../game/save.js';

const SPEEDS = { slow: 900, normal: 420, fast: 150, instant: 0 };

export function renderMatchday(app) {
  const g = app.game;
  const pm = g.save.pendingMatch;
  if (!pm) { app.go('hub'); return h('div'); }

  const m = app.liveMatch || (app.liveMatch = g.createUserMatch());
  const me = g.save.manager.clubId;
  const homeClub = g.data.clubById.get(pm.home);
  const awayClub = g.data.clubById.get(pm.away);

  const ui = {
    speed: getSettings().commentarySpeed,
    playing: false,
    timer: null,
    sidePanel: 'stats',
  };
  app.matchUI = ui;

  /* ------------------------------------------------------------- layout */

  const hGoals = h('div.g', '0');
  const aGoals = h('div.g', '0');
  const clock = h('div.md-clock', h('span', "0'"), h('small', 'KICK OFF'));
  const feed = h('div.md-feed');
  const side = h('div.md-side');
  const foot = h('div.md-foot');

  const scoreBar = h('div.md-score',
    h('div.md-team.a', h('b', homeClub?.name), crest(homeClub, 52)),
    h('div.md-nums', hGoals, clock, aGoals),
    h('div.md-team', crest(awayClub, 52), h('b', awayClub?.name)));

  const root = h('div.md', scoreBar, h('div.md-body', feed, side), foot);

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
    }
    lastDrawn = evs.length;
    feed.scrollTop = feed.scrollHeight;
  };

  const drawScore = () => {
    hGoals.textContent = String(m.state.home.goals);
    aGoals.textContent = String(m.state.away.goals);
    const mi = m.state.minute;
    const label = m.state.finished ? 'FULL TIME'
      : mi === 0 ? 'KICK OFF'
      : mi > 90 ? `+${mi - 90}` : m.state.half === 2 ? 'SECOND HALF' : 'FIRST HALF';
    clear(clock);
    clock.append(h('span', `${Math.min(mi, 90)}'`), h('small', label));
  };

  const drawSide = () => {
    clear(side);
    side.appendChild(sidePanel(app, m, ui, drawAll));
  };

  const drawFoot = () => {
    clear(foot);
    foot.append(...footControls(app, m, ui, { drawAll, tick, finish }));
  };

  const drawAll = () => { drawScore(); drawEvents(); drawSide(); drawFoot(); };

  /* -------------------------------------------------------------- loop */

  function tick() {
    if (m.state.finished) { stop(); finish(); return; }
    m.step();
    drawScore();
    drawEvents();
    if (ui.sidePanel === 'stats') drawSide();
    if (m.state.finished) { stop(); finish(); }
  }

  function stop() {
    ui.playing = false;
    if (ui.timer) { clearInterval(ui.timer); ui.timer = null; }
    drawFoot();
  }

  function play() {
    if (m.state.finished) return;
    const delay = SPEEDS[ui.speed] ?? 420;
    if (delay === 0) {
      while (!m.state.finished) m.step();
      drawScore(); drawEvents(); drawSide(); stop(); finish();
      return;
    }
    ui.playing = true;
    ui.timer = setInterval(tick, delay);
    drawFoot();
  }
  ui.play = play;
  ui.stop = stop;

  function finish() {
    const res = m.result();
    if (app.matchCommitted) return;
    app.matchCommitted = true;
    g.finishUserMatch(res);
    app.autosave();
    drawAll();
    setTimeout(() => showFullTime(app, res, m), 500);
  }

  drawAll();
  // A short beat before kick-off so the screen settles.
  setTimeout(() => { if (!m.state.finished) play(); }, 700);
  return root;
}

/* -------------------------------------------------------------- events */

const EVENT_ICON = {
  goal: 'ball', save: 'whistle', 'shot-off': 'next', 'card-y': 'card', 'card-r': 'card',
  sub: 'swap', injury: 'injury', kickoff: 'whistle', halftime: 'whistle',
  fulltime: 'whistle', penalty: 'ball', offside: 'whistle', added: 'whistle',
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

function teamSheet(app, m, side) {
  const g = app.game;
  const isMine = side.club.id === g.save.manager.clubId;

  const row = (p, onBench) => h('div', {
    style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 14px',
             borderBottom: '1px solid var(--line-soft)',
             opacity: p.off ? 0.45 : 1 },
  },
    h('span.tiny.muted', { style: { width: '30px' } }, onBench ? 'SUB' : p.slot),
    h('span', { style: { flex: 1, fontSize: '12.5px' } }, p.player.name),
    p.goals ? h('span.chip.good.tiny', `${p.goals}⚽`) : null,
    p.yellow === 1 ? h('span', { style: { color: 'var(--gold)' } }, '▮') : null,
    p.red ? h('span', { style: { color: 'var(--red)' } }, '▮') : null,
    !onBench ? h('div', { style: { width: '34px' } }, meter(p.stamina)) : null,
    !onBench ? h('span.num.tiny', { style: { width: '24px', textAlign: 'right' } },
      p.rating.toFixed(1)) : null);

  return h('div',
    h('div', side.onPitch.filter((p) => !p.off).map((p) => row(p, false))),
    h('div.tiny.muted.up', { style: { padding: '10px 14px 4px' } },
      `Bench · ${side.subsLeft} change${side.subsLeft === 1 ? '' : 's'} left`),
    h('div', side.bench.filter((b) => !b.used).map((b) => row({
      player: b.player, slot: b.player.pos, rating: 6, goals: 0, stamina: b.condition ?? 1,
    }, true))),
    isMine && !m.state.finished
      ? h('div', { style: { padding: '12px 14px' } },
          h('button.btn.pri', { style: { width: '100%' },
            onclick: () => openSubs(app, m) }, icon('swap'), 'Make a substitution'))
      : null);
}

/* -------------------------------------------------------------- footer */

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
          app.liveMatch = null; app.matchCommitted = false;
          app.screen = 'hub'; app.render();
        },
      }, 'Continue', icon('next')),
    ];
  }

  const mine = m.state.home.club.id === g.save.manager.clubId ? m.state.home : m.state.away;

  return [
    ui.playing
      ? h('button.btn', { onclick: () => ui.stop() }, 'Pause')
      : h('button.btn.pri', { onclick: () => ui.play() }, icon('play'), 'Resume'),
    h('button.btn', { onclick: () => ctl.tick(), disabled: ui.playing }, 'Advance a Minute'),
    speed,
    h('div', { style: { flex: 1 } }),
    h('button.btn', { onclick: () => openTouchline(app, m) }, icon('tactics'), 'Tactical View'),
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
      app.matchUI.play();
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

  const ratingTable = (side, label) => {
    const lines = res.players[side].slice().sort((a, b) => b.rating - a.rating);
    return h('div',
      h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, label),
      h('table.tbl', h('tbody', lines.map((l) => {
        const p = g.base(l.id);
        return h('tr',
          h('td', { style: { width: '42px' } }, posPill(l.slot)),
          h('td', p?.name || '—'),
          h('td.right', { style: { width: '54px' } },
            l.goals ? h('span.chip.good.tiny', `${l.goals} ⚽`) : ''),
          h('td.right', { style: { width: '46px' } },
            h('span.num', { style: { color: ratingColour(l.rating) } }, l.rating.toFixed(1))));
      }))));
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

/* Match ratings read the way the reference does: mint for a good one, peach for
   an ordinary one, magenta for a poor one. The top band used to be --acc, which
   is now the interface accent — a 9.0 would have been the same colour as the
   Resume button. */
const ratingColour = (r) => (r >= 8 ? 'var(--r-elite)' : r >= 7 ? 'var(--r-great)'
  : r >= 6.2 ? 'var(--r-good)' : 'var(--r-poor)');

/* The squad: the side you pick, the list you read, and what they work on.
 *
 * One screen with three tabs rather than three screens, because picking an XI,
 * checking who is fit and deciding what they train are the same job. */

import { h, icon } from '../../core/dom.js';
import { money, wage, posGroup } from '../../core/fmt.js';
import { portrait, flag, ovrPill, posPill, potPill, meter, usageMeter, statusChip,
         dataTable, pageHead, panel, toast, statStrip, subTabs } from '../components.js';
import { avgRating, TRAINING, trainingById } from '../../game/progress.js';
import { openPlayer } from './player.js';
import { pitchView } from './tactics.js';

export function renderSquad(app) {
  const g = app.game;
  const squad = g.mySquad();
  const view = app.squadView || (app.squadView = { tab: 'pitch', filter: 'all' });

  const available = squad.filter((p) => p.available !== false).length;
  const injured = squad.filter((p) => p.live?.injury).length;
  const wageBill = squad.reduce((a, p) => a + g.weeklyWage(p.id), 0);
  const avgAge = squad.length
    ? squad.reduce((a, p) => a + (p.live?.age ?? p.age), 0) / squad.length : 0;
  const avgOvr = squad.length
    ? squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 11)
        .reduce((a, p) => a + p.ovr, 0) / Math.min(11, squad.length) : 0;

  return h('div',
    pageHead('Squad', g.club.name),

    statStrip(
      ['Squad', String(squad.length), squad.length < 18 ? 'var(--amber)' : null,
        `${available} available`],
      ['Best XI', String(Math.round(avgOvr)), 'var(--acc)', 'average rating'],
      ['Average age', avgAge.toFixed(1), null, 'across the squad'],
      ['Injured', String(injured), injured ? 'var(--red)' : null,
        injured ? 'out of contention' : 'nobody out'],
      ['Wage bill', wage(wageBill),
        wageBill > g.myClubState().wageBudget ? 'var(--red)' : null,
        `of ${wage(g.myClubState().wageBudget)}`]),

    subTabs(view.tab, (id) => { view.tab = id; app.refresh(); },
      [['pitch', 'Pitch'], ['list', 'List'], ['training', 'Training']]),

    view.tab === 'pitch' ? pitchView(app)
      : view.tab === 'training' ? trainingView(app, squad)
      : listView(app, squad, view));
}

/* ----------------------------------------------------------------- list */

function listView(app, squad, view) {
  const g = app.game;

  const counts = {
    all: squad.length,
    gk: squad.filter((p) => posGroup(p.pos) === 'gk').length,
    df: squad.filter((p) => posGroup(p.pos) === 'df').length,
    mf: squad.filter((p) => posGroup(p.pos) === 'mf').length,
    fw: squad.filter((p) => posGroup(p.pos) === 'fw').length,
  };
  const filtered = view.filter === 'all'
    ? squad : squad.filter((p) => posGroup(p.pos) === view.filter);

  const filterBtn = (id, label) => h(`button.btn.sm${view.filter === id ? '.on' : ''}`,
    { onclick: () => { view.filter = id; app.refresh(); } }, `${label} ${counts[id]}`);

  const wageBill = squad.reduce((a, p) => a + (p.live?.contract.wage || 0), 0);
  const squadValue = squad.reduce((a, p) => a + (p.live?.value || 0), 0);
  const avgAge = squad.length
    ? squad.reduce((a, p) => a + (p.live?.age ?? p.age), 0) / squad.length : 0;

  const table = dataTable(filtered, columns(app), {
    sortKey: 'ovr', sortDir: -1,
    onRow: (p) => openPlayer(app, p.id),
    rowClass: (p) => (g.save.tactics.lineup.includes(p.id) ? 'me' : ''),
    empty: 'No players match that filter.',
  });

  return h('div',
    h('div', { style: { display: 'flex', gap: '6px', marginBottom: '12px' } },
      filterBtn('all', 'All'), filterBtn('gk', 'GK'), filterBtn('df', 'DEF'),
      filterBtn('mf', 'MID'), filterBtn('fw', 'FWD')),
    h('div.grid.g-main',
      h('div.panel', { style: { overflow: 'hidden' } }, table),
      h('div.grid',
        panel('Squad summary', h('div.panel-body',
          stat('Average age', avgAge.toFixed(1)),
          stat('Squad value', money(squadValue)),
          stat('Weekly wages', wage(wageBill)),
          stat('Wage budget', wage(g.myClubState().wageBudget)),
          h('div', { style: { marginTop: '10px' } },
            h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Wage bill used'),
            usageMeter(wageBill, g.myClubState().wageBudget)),
          wageBill > g.myClubState().wageBudget
            ? h('p.tiny', { style: { color: 'var(--red)', marginTop: '8px' } },
                'Over the wage budget — the board have noticed.') : null)),
        academyPanel(app, squad))));
}

/* ------------------------------------------------------------- training */

function trainingView(app, squad) {
  const g = app.game;
  const counts = new Map();
  for (const p of squad) counts.set(p.live?.training || 'balanced',
    (counts.get(p.live?.training || 'balanced') || 0) + 1);

  const setAll = (id) => {
    for (const p of squad) if (p.live) p.live.training = id;
    toast(`Whole squad switched to ${trainingById(id).name}`);
    app.refresh();
  };

  const tired = squad.filter((p) => (p.live?.fitness ?? 1) < 0.75).length;
  const injured = squad.filter((p) => p.live?.injury).length;

  const regimeCols = [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Player', value: (p) => p.name, defaultDir: 1,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 26, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', `${p.live?.age ?? p.age} · ${p.ovr} ovr`))) },
    { key: 'gap', label: 'Room to grow', width: '110px',
      value: (p) => (p.live?.pot ?? p.pot) - p.ovr,
      render: (p) => {
        const gap = (p.live?.pot ?? p.pot) - p.ovr;
        return h('span.num', { style: { color: gap > 4 ? 'var(--acc)' : 'var(--ink-3)' } },
          gap > 0 ? `+${gap}` : '—');
      } },
    { key: 'fit', label: 'Fitness', width: '82px',
      value: (p) => p.live?.fitness ?? 1,
      render: (p) => meter(p.live?.fitness ?? 1, 1, 0.78, 0.6) },
    { key: 'status', label: '', width: '104px', sortable: false,
      render: (p) => statusChip(p) || '' },
    { key: 'reg', label: 'Programme', width: '172px', sortable: false,
      render: (p) => h('select.input', {
        style: { fontSize: '12px', padding: '4px 6px' },
        onchange: (e) => {
          if (p.live) p.live.training = e.target.value;
          app.refresh();
        },
        onclick: (e) => e.stopPropagation(),
      }, TRAINING.map((t) => h('option',
        { value: t.id, selected: (p.live?.training || 'balanced') === t.id }, t.name))) },
  ];

  return h('div.grid.g-main',
    h('div.panel', { style: { overflow: 'hidden' } },
      dataTable(squad, regimeCols, { sortKey: 'gap', sortDir: -1, empty: 'No players.' })),
    h('div.grid',
      panel('Set the whole squad', h('div.panel-body',
        h('p.tiny.dim', { style: { marginBottom: '10px', lineHeight: 1.6 } },
          'Heavier programmes develop players faster but tire them and raise the '
          + 'injury risk. Individual players can be set in the table.'),
        h('div', { style: { display: 'grid', gap: '4px' } },
          TRAINING.map((t) => h('div', {
            style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '5px 0',
                     borderBottom: '1px solid var(--line-soft)' },
          },
            h('div', { style: { flex: 1 } },
              h('div', { style: { fontSize: '12.5px' } }, t.name),
              t.note ? h('div.tiny.muted', t.note) : null),
            h('span.chip.tiny', String(counts.get(t.id) || 0)),
            h('button.btn.sm', { onclick: () => setAll(t.id) }, 'All')))))),
      panel('Fitness', h('div.panel-body',
        stat('Below 75% fit', String(tired)),
        stat('Injured', String(injured)),
        tired > 4
          ? h('p.tiny', { style: { color: 'var(--amber)', marginTop: '8px', lineHeight: 1.6 } },
              'A lot of tired legs. Recovery sessions this week would help more than drills.')
          : null)),
      academyPanel(app, squad)));
}

function columns(app) {
  const g = app.game;
  return [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Player', value: (p) => p.name,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 28, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', { style: { display: 'flex', alignItems: 'center', gap: '5px' } },
            flag(p.nat, g.data, 14), `${p.live?.age ?? p.age}`,
            (p.alt || []).length ? ` · ${p.alt.join(' ')}` : ''))),
      defaultDir: 1 },
    { key: 'ovr', label: 'OVR', width: '56px', align: 'center',
      value: (p) => p.ovr, render: (p) => ovrPill(p.ovr) },
    { key: 'pot', label: 'POT', width: '48px', align: 'center',
      value: (p) => p.live?.pot ?? p.pot,
      render: (p) => h('span.num', { style: { color: 'var(--ink-2)' } },
        String(p.live?.pot ?? p.pot)) },
    { key: 'cond', label: 'Fit', width: '62px',
      value: (p) => p.live?.fitness ?? 1,
      render: (p) => meter(p.live?.fitness ?? 1, 1, 0.78, 0.6) },
    { key: 'form', label: 'Form', width: '52px', align: 'right',
      value: (p) => p.live?.form ?? 0,
      render: (p) => h('span.num', (p.live?.season.apps
        ? avgRating(p.live.season).toFixed(1) : '—')) },
    { key: 'apps', label: 'Apps', width: '48px', align: 'right',
      value: (p) => p.live?.season.apps ?? 0,
      render: (p) => h('span.num', String(p.live?.season.apps ?? 0)) },
    { key: 'goals', label: 'G/A', width: '58px', align: 'right',
      value: (p) => (p.live?.season.goals ?? 0) * 100 + (p.live?.season.assists ?? 0),
      render: (p) => h('span.num', `${p.live?.season.goals ?? 0}/${p.live?.season.assists ?? 0}`) },
    { key: 'wage', label: 'Wage', width: '78px', align: 'right',
      value: (p) => p.live?.contract.wage ?? p.wage,
      render: (p) => h('span.num.tiny', wage(p.live?.contract.wage ?? p.wage)) },
    { key: 'value', label: 'Value', width: '82px', align: 'right',
      value: (p) => p.live?.value ?? p.value,
      render: (p) => h('span.num.tiny', money(p.live?.value ?? p.value)) },
    { key: 'status', label: '', width: '110px', sortable: false,
      render: (p) => statusChip(p) || '' },
  ];
}

function academyPanel(app, squad) {
  const youngsters = squad
    .filter((p) => (p.live?.age ?? p.age) <= 21)
    .sort((a, b) => (b.live?.pot ?? b.pot) - (a.live?.pot ?? a.pot))
    .slice(0, 6);

  return panel('Ones to watch',
    youngsters.length ? h('div', { style: { padding: '6px 0' } },
      youngsters.map((p) => h('div', {
        style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '6px 14px',
                 cursor: 'pointer' },
        onclick: () => openPlayer(app, p.id),
      },
        portrait(p, 28, app.game.data),
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('div', { style: { fontSize: '13px' } }, p.name),
          h('div.tiny.muted', `${p.live?.age ?? p.age} · ${p.pos}`)),
        ovrPill(p.ovr),
        h('span.num', { style: { color: 'var(--acc)', width: '26px', textAlign: 'right' } },
          String(p.live?.pot ?? p.pot)))))
      : h('div.empty', 'No under-21s in the squad.'));
}

const stat = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '5px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

/* The squad list — the screen you live on between matches. */

import { h, icon } from '../../core/dom.js';
import { money, wage, posGroup } from '../../core/fmt.js';
import { portrait, flag, ovrPill, posPill, potPill, meter, usageMeter, statusChip,
         dataTable, pageHead, panel, toast } from '../components.js';
import { avgRating, TRAINING, trainingById } from '../../game/progress.js';
import { openPlayer } from './player.js';

export function renderSquad(app) {
  const g = app.game;
  const squad = g.mySquad();
  const state = app.squadView || (app.squadView = { filter: 'all', sort: 'ovr' });

  const counts = {
    all: squad.length,
    gk: squad.filter((p) => posGroup(p.pos) === 'gk').length,
    df: squad.filter((p) => posGroup(p.pos) === 'df').length,
    mf: squad.filter((p) => posGroup(p.pos) === 'mf').length,
    fw: squad.filter((p) => posGroup(p.pos) === 'fw').length,
  };

  const filtered = state.filter === 'all'
    ? squad : squad.filter((p) => posGroup(p.pos) === state.filter);

  const filterBtn = (id, label) => h(`button.btn.sm${state.filter === id ? '.on' : ''}`,
    { onclick: () => { state.filter = id; app.refresh(); } },
    `${label} ${counts[id]}`);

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
    pageHead('Squad', `${squad.length} players · ${g.club.name}`,
      h('div', { style: { display: 'flex', gap: '6px' } },
        filterBtn('all', 'All'), filterBtn('gk', 'GK'), filterBtn('df', 'DEF'),
        filterBtn('mf', 'MID'), filterBtn('fw', 'FWD'))),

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
        trainingPanel(app, squad),
        academyPanel(app, squad))));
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

function trainingPanel(app, squad) {
  const g = app.game;
  const counts = new Map();
  for (const p of squad) {
    const t = p.live?.training || 'balanced';
    counts.set(t, (counts.get(t) || 0) + 1);
  }

  const apply = (id) => {
    for (const p of squad) if (p.live) p.live.training = id;
    toast(`Whole squad switched to ${trainingById(id).name}`);
    app.refresh();
  };

  return panel('Training',
    h('div.panel-body',
      h('p.tiny.dim', { style: { marginBottom: '10px' } },
        'Training drives development and fatigue. Heavier sessions improve players '
        + 'faster but tire them and raise the injury risk.'),
      h('div', { style: { display: 'grid', gap: '4px' } },
        TRAINING.map((t) => h('div', {
          style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' },
        },
          h('span', { style: { flex: 1, fontSize: '12.5px' } }, t.name),
          h('span.chip.tiny', `${counts.get(t.id) || 0}`),
          h('button.btn.sm', { onclick: () => apply(t.id) }, 'All')))),
    ));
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

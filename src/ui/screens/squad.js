/* The squad: the side you pick, the list you read, and what they work on.
 *
 * One screen with three tabs rather than three screens, because picking an XI,
 * checking who is fit and deciding what they train are the same job. */

import { h, icon } from '../../core/dom.js';
import { money, wage, posGroup } from '../../core/fmt.js';
import { portrait, flag, ovrPill, posPill, potPill, meter, usageMeter, statusChip,
         dataTable, panel, toast, statStrip, subTabs, sixValues, ratingWord,
         matchRatingColour }
  from '../components.js';
import { avgRating, TRAINING, trainingById, SQUAD_ROLES, squadRoleOf, ovrBreakdown,
         formLabel, moraleLabel, sharpnessLabel, conditionLabel, competitionRows }
  from '../../game/progress.js';
import { planLabel } from '../../game/plans.js';
import { developmentPanel } from './development.js';
import { wageOrigin } from '../../core/wages.js';
import { openPlayer } from './player.js';
import { pitchView } from './tactics.js';
import { placementOf, assignTo } from '../../game/tactics.js';

export function renderSquad(app) {
  const g = app.game;
  const squad = g.mySquad();
  const view = app.squadView || (app.squadView = { tab: 'pitch', hub: 'status', filter: 'all' });
  // 'list' was what the hub used to be called; an open screen must not break.
  view.hub ||= 'status';view.filter ||= 'all';
  if (view.tab === 'list') view.tab = 'hub';

  const available = squad.filter((p) => p.available !== false).length;
  const injured = squad.filter((p) => p.live?.injury).length;
  const wageBill = g.wageBill();
  const avgAge = squad.length
    ? squad.reduce((a, p) => a + (p.live?.age ?? p.age), 0) / squad.length : 0;
  const avgOvr = squad.length
    ? squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 11)
        .reduce((a, p) => a + p.ovr, 0) / Math.min(11, squad.length) : 0;

  return h('div',
    view.tab !== 'pitch' && statStrip(
      ['Squad', String(squad.length), squad.length < 18 ? 'var(--amber)' : null,
        `${available} available`],
      ['Top 11 base OVR', String(Math.round(avgOvr)), 'var(--good)', 'average rating'],
      ['Average age', avgAge.toFixed(1), null, 'across the squad'],
      ['Injured', String(injured), injured ? 'var(--red)' : null,
        injured ? 'out of contention' : 'nobody out'],
      ['Wage bill', wage(wageBill),
        wageBill > g.myClubState().wageBudget ? 'var(--red)' : null,
        `of ${wage(g.myClubState().wageBudget)}`]),

    view.tab === 'pitch' ? pitchView(app)
      : view.tab === 'training' ? trainingView(app, squad)
      : listView(app, squad, view));
}

/* ----------------------------------------------------------------- list */

function listView(app, squad, view) {
  const g = app.game;

  const reported=new Set(g.lineupIssues().map(i=>i.playerId));
  const issues=p=>p.available===false || p.condition<.72 || reported.has(p.id);
  const counts = {
    issues:squad.filter(issues).length,
    all: squad.length,
    gk: squad.filter((p) => posGroup(p.pos) === 'gk').length,
    df: squad.filter((p) => posGroup(p.pos) === 'df').length,
    mf: squad.filter((p) => posGroup(p.pos) === 'mf').length,
    fw: squad.filter((p) => posGroup(p.pos) === 'fw').length,
  };
  const filtered = view.filter === 'all'
    ? squad : view.filter==='issues' ? squad.filter(issues) : squad.filter((p) => posGroup(p.pos) === view.filter);

  const filterBtn = (id, label) => h(`button.btn.sm${view.filter === id ? '.on' : ''}`,
    { onclick: () => { view.filter = id; app.refresh(); } }, `${label} ${counts[id]}`);

  const wageBill = g.wageBill();
  // The role a player is assumed to have while nobody has set one is read off
  // his standing in this squad, so the mean has to come from the squad.
  const squadAvg = squad.length
    ? squad.reduce((a, p) => a + p.ovr, 0) / squad.length : 70;
  const squadValue = squad.reduce((a, p) => a + (p.live?.value || 0), 0);
  const avgAge = squad.length
    ? squad.reduce((a, p) => a + (p.live?.age ?? p.age), 0) / squad.length : 0;

  const hubTabs = subTabs(view.hub, (id) => { view.hub = id; app.refresh(); },
    [['status', 'Status'], ['stats', 'Stats'], ['attributes', 'Attributes'],
     ['financial', 'Financial']], { small: true });

  // The man whose card is showing. Picking a row fills the panel beside the
  // list rather than throwing a modal over it, which is how the games do it
  // and what makes scanning a squad possible at all.
  if (!filtered.some((p) => p.id === view.sel)) view.sel = filtered[0]?.id ?? null;
  const selected = filtered.find((p) => p.id === view.sel) || null;

  const set = COLUMN_SETS[view.hub] || COLUMN_SETS.status;
  const columns=set.columns(app,squad);
  if(!columns.some(c=>c.key==='age')) columns.splice(2,0,{key:'age',label:'Age',width:'46px',align:'center',value:p=>p.live?.age ?? p.age});
  const order = view.sort?.[view.hub] || {key:set.sort,dir:-1};
  const sortValue = (key,dir) => key==='age' ? String(dir) : key+':'+dir;
  const sortOptions = columns.filter(c=>c.label && c.sortable!==false).flatMap(c=>[1,-1].map(dir=>{
    const labels = c.key==='age' ? ['youngest first','oldest first'] : ['name','pos'].includes(c.key) ? ['A–Z','Z–A'] : ['low to high','high to low'];
    return h('option',{value:sortValue(c.key,dir)},c.label+' · '+labels[dir===1?0:1]);
  }));
  const ageOrder = h('select.input', {'aria-label':'Squad order', onchange:e=>{
    const [key,dir] = e.target.value.includes(':') ? e.target.value.split(':') : ['age',e.target.value];
    (view.sort ||= {})[view.hub]={key,dir:Number(dir)};
    app.refresh();
  }}, sortOptions);
  ageOrder.value = sortValue(order.key,order.dir);
  const table = dataTable(filtered, columns, {
    sortKey:view.sort?.[view.hub]?.key || set.sort,sortDir:view.sort?.[view.hub]?.dir || -1,
    onSort:(key,dir)=>{(view.sort ||= {})[view.hub]={key,dir};ageOrder.value=sortValue(key,dir);},
    onRow: (p) => { view.sel = p.id; app.refresh(); },
    rowId: (p) => p.id,
    selected: view.sel,
    rowClass: (p) => (g.save.tactics.lineup.includes(p.id) ? 'me' : ''),
    empty: 'No players match that filter.',
  });

  return h('div',
    h('div.hub-bar',
      hubTabs,
      h('div.grow'), ageOrder,
      filterBtn('all', 'All'), filterBtn('gk', 'GK'), filterBtn('df', 'DEF'),
      filterBtn('mf', 'MID'), filterBtn('fw', 'FWD'),filterBtn('issues','Only issues')),
    h('div.hub-split',
      h('div.hub-list', table),
      h('div.grid', { style: { gap: '12px', alignContent: 'start' } },
        hubDetail(app, selected, view.hub, squadAvg),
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

/* --------------------------------------------------------- the big card */

/**
 * The player beside the list: render, rating, name, and the facts that belong
 * to whichever tab you are reading.
 *
 * The games put the same panel on every tab of the hub and change only the
 * bottom half of it, so the player you are looking at never moves while you
 * flip between what you want to know about him.
 */
function hubDetail(app, p, hubTab, squadAvg) {
  if (!p) return h('div.pbig', h('div.empty.tiny', 'Pick a player.'));
  const g = app.game;
  const ps = p.live;
  const b = ps ? ovrBreakdown(ps, p.ovr) : null;
  const tactics = g.save.tactics;
  const placement = placementOf(tactics, p.id);
  const mod = (v) => (v > 0 ? `+${v}` : v < 0 ? String(v) : '+0');

  const facts = (...pairs) => h('div.pbig-facts',
    pairs.filter(Boolean).map(([label, value, tone]) => h('div',
      h('label', label),
      h('b', tone ? { style: { color: tone } } : {}, value))));

  let body;
  if (hubTab === 'stats') {
    const rows = competitionRows(ps?.season);
    body = rows.length
      ? h('div.comps',
          h('div.comprow.comphead', h('span', 'Competition'),
            h('b', 'APP'), h('b', 'GLS'), h('b', 'AST'), h('b', 'CS'), h('b', 'AVG')),
          rows.map((r) => h('div.comprow', h('span', { title: r.name }, r.name),
            h('b', String(r.apps)), h('b', String(r.goals)), h('b', String(r.assists)),
            h('b', String(r.cleanSheets)),
            h('b', { style: { color: matchRatingColour(r.avg) } }, r.avg.toFixed(2)))))
      : h('p.tiny.dim', 'He has not played yet this season.');
  } else if (hubTab === 'attributes') {
    body = h('div',
      h('div.six', { style: { marginBottom: '12px' } },
        sixValues(p).map(([label, v]) => h('div',
          h('label', label),
          h('b', { style: { color: `var(--r-${ratingWord(v)})` } }, String(v))))),
      facts(
        ['Potential', String(ps?.pot ?? p.pot)],
        ['Skill moves', '★'.repeat(p.sm)],
        ['Weak foot', '★'.repeat(p.wf)],
        ['Preferred foot', p.foot],
        ['Work rate', `${p.workAtt} / ${p.workDef}`],
        ['Programme', trainingById(ps?.training || 'balanced').name]));
  } else if (hubTab === 'financial') {
    body = facts(
      ['Expected market value', money(ps?.value ?? p.value)],
      ['Weekly wage', wage(ps?.contract.wage ?? p.wage)],
      ['Wage basis', wageOrigin(g,p)],
      ['Contract until', `${ps?.contract.years ?? 0}y 0m`,
        (ps?.contract.years ?? 9) <= 1 ? 'var(--amber)' : null],
      ['Release clause', ps?.contract.release ? money(ps.contract.release) : 'None'],
      ['Age', String(ps?.age ?? p.age)],
      ['Squad role', squadRoleOf(ps, squadAvg).name]);
  } else {
    body = facts(
      ['Age', String(ps?.age ?? p.age)],
      ['Height & weight', `${p.height}cm / ${p.weight}kg`],
      ['Physical condition', ps ? conditionLabel(ps) : '—'],
      ['Form', ps ? `${formLabel(ps)} (${mod(b.form)})` : '—'],
      ['Squad role', ps ? squadRoleOf(ps, squadAvg).name : '—'],
      ['Minutes played', String(ps?.season.minutes ?? 0)]);
  }

  return h('div.pbig',
    h('div.pbig-shot', portrait(p, 220, g.data)),
    h('div.pbig-top',
      h('div.pbig-pos', p.pos),
      h('div.pbig-name',
        h('span.pbig-ovr', { style: { color: `var(--r-${ratingWord(p.ovr)})` } },
          String(p.ovr)),
        flag(p.nat, g.data, 20),
        h('b', (p.name || '').toUpperCase())),
      ps ? h('div.pbig-chips',
        h('span', h('i', 'POT'), String(ps.pot)),
        h('span', h('i', 'TODAY'), String(b.effective)),
        h('span', h('i', 'FORM'), mod(b.form)),
        h('span', h('i', 'MORALE'), mod(b.morale)),
        h('span', { title: 'Physical condition' }, h('i', 'CONDITION'), Math.round(ps.fitness*100)+'%'),
        h('span', { title: 'Match sharpness' }, h('i', 'SHARPNESS'), Math.round(ps.sharpness*100)+'% ('+mod(b.sharpness)+' OVR)')) : null),
    developmentPanel(app,p),
    h('div.pbig-body', body),
    h('div.pbig-selection',
      h('span', h('i', 'MATCHDAY SQUAD'),
        placement === 'xi' ? 'Starting XI' : placement === 'bench' ? 'Substitutes' : 'Reserves'),
      h('div.pbig-select-actions',
        quickPlace(app, p, 'xi', 'Starting XI', placement),
        quickPlace(app, p, 'bench', 'Bench', placement),
        quickPlace(app, p, 'reserve', 'Reserves', placement))),
    h('div.pbig-foot',
      h('button.btn.sm', { onclick: () => { app.squadView.tab = 'pitch'; app.refresh(); } },
        'View Team Sheet'),
      h('button.btn.sm.pri', { onclick: () => openPlayer(app, p.id) }, 'Full profile')));
}

function quickPlace(app, p, to, label, placement) {
  const on = placement === to;
  return h(`button${on ? '.on' : ''}`, {
    disabled: on,
    onclick: () => {
      const squad = app.game.mySquad();
      delete app.game.save.selectionRestore;
      const result = assignTo(app.game.save.tactics, p, to,
        new Map(squad.map((q) => [q.id, q])));
      toast(result.message, result.ok ? '' : 'warn');
      if (result.ok) app.refresh();
    },
  }, label);
}

/* ------------------------------------------------------------- training */

function trainingView(app, squad) {
  const g = app.game;
  const counts = new Map();
  for (const p of squad) counts.set(p.live?.training || 'balanced',
    (counts.get(p.live?.training || 'balanced') || 0) + 1);

  const setAll = (id) => {
    for (const p of squad) if (p.live) p.live.training = id;
    app.autosave();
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
        return h('span.num', { style: { color: gap > 4 ? 'var(--good)' : 'var(--ink-3)' } },
          gap > 0 ? `+${gap}` : '—');
      } },
    { key: 'fit', label: 'Condition', title: 'Physical condition', width: '82px',
      value: (p) => p.live?.fitness ?? 1,
      render: (p) => h('div',Math.round((p.live?.fitness ?? 1)*100)+'%',meter(p.live?.fitness ?? 1, 1, 0.78, 0.6)) },
    { key: 'status', label: '', width: '104px', sortable: false,
      render: (p) => statusChip(p) || '' },
    { key: 'plan', label:'Plan', sortable:false, render:p=>h('button.btn.sm',{onclick:()=>openPlayer(app,p.id,'Development')},planLabel(p.live) || 'Set a plan') },
    { key: 'reg', label: 'Programme', width: '172px', sortable: false,
      render: (p) => h('select.input', {
        style: { fontSize: '12px', padding: '4px 6px' },
        onchange: (e) => {
          if (p.live) p.live.training = e.target.value;
          app.autosave();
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
      panel('Physical condition', h('div.panel-body',
        stat('Below 75% condition', String(tired)),
        stat('Injured', String(injured)),
        tired > 4
          ? h('p.tiny', { style: { color: 'var(--amber)', marginTop: '8px', lineHeight: 1.6 } },
              'A lot of tired legs. Recovery sessions this week would help more than drills.')
          : null)),
      academyPanel(app, squad)));
}

/* ------------------------------------------------------------ the hub */

/* The squad read four ways, the way the games split it: who is available and
 * what he has been promised, what he has done, what he is made of, and what he
 * costs. One table, four sets of columns, because they are four questions
 * about the same thirty men. */

const nameCol = (app) => ({
  key: 'name', label: 'Name', value: (p) => p.name,
  render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
    portrait(p, 28, app.game.data),
    h('div', h('div', { style: { fontWeight: 600 } }, p.name),
      h('div.tiny.muted', { style: { display: 'flex', alignItems: 'center', gap: '5px' } },
        flag(p.nat, app.game.data, 14),
        (p.alt || []).length ? ` \u00b7 ${p.alt.join(' ')}` : ''))),
  defaultDir: 1,
});

const posCol = { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
                 render: (p) => posPill(p.pos), defaultDir: 1 };
const ovrCol = { key: 'ovr', label: 'OVR', width: '56px', align: 'center',
                 value: (p) => p.ovr, render: (p) => ovrPill(p.ovr) };

/** A +2 / -1 style modifier, coloured, or a dash when it is nothing. */
const delta = (v) => h('span.num.tiny', {
  style: { color: v > 0 ? 'var(--good)' : v < 0 ? 'var(--r-poor)' : 'var(--ink-3)' },
}, v > 0 ? `+${v}` : v < 0 ? String(v) : '—');

const mod = (value, v) => h('div.mod', h('b', value), delta(v));

const COLUMN_SETS = {
  status: {
    sort: 'ovr',
    columns: (app, squad) => {
      const avg = squad.reduce((a, p) => a + p.ovr, 0) / Math.max(1, squad.length);
      return [
        posCol, nameCol(app), ovrCol,
        { key: 'eff', label: 'Today', width: '62px', align: 'center',
          value: (p) => (p.live ? ovrBreakdown(p.live, p.ovr).effective : p.ovr),
          render: (p) => {
            if (!p.live) return h('span.num', String(p.ovr));
            // A man who cannot play has no rating today, and printing one next
            // to "Injured" invites the reader to pick him.
            if (p.live.injury || p.live.bannedMatches > 0) {
              return h('span.num.muted', '\u2014');
            }
            const b = ovrBreakdown(p.live, p.ovr);
            return h('span.num', {
              style: { color: b.effective >= b.base ? 'var(--good)'
                : b.effective <= b.base - 3 ? 'var(--r-poor)' : 'var(--ink-2)' },
            }, String(b.effective));
          } },
        { key: 'form', label: 'Form', width: '74px',
          value: (p) => p.live?.form ?? 0,
          render: (p) => (p.live
            ? mod(formLabel(p.live), ovrBreakdown(p.live, p.ovr).form) : '') },
        { key: 'morale', label: 'Morale', width: '80px',
          value: (p) => p.live?.morale ?? 0,
          render: (p) => (p.live
            ? mod(moraleLabel(p.live), ovrBreakdown(p.live, p.ovr).morale) : '') },
        { key: 'sharp', label: 'Sharpness', title: 'Match sharpness', width: '94px',
          value: (p) => p.live?.sharpness ?? 0,
          render: (p) => (p.live
            ? mod(sharpnessLabel(p.live), ovrBreakdown(p.live, p.ovr).sharpness) : '') },
        { key: 'cond', label: 'Condition', title: 'Physical condition', width: '104px',
          value: (p) => p.live?.fitness ?? 1,
          render: (p) => h('div',
            h('div.tiny', { style: { marginBottom: '3px' } },
              p.live ? conditionLabel(p.live) : '\u2014'),
            meter(p.live?.fitness ?? 1, 1, 0.78, 0.6)) },
        { key: 'role', label: 'Role', width: '128px', sortable: false,
          render: (p) => {
            if (!p.live) return '';
            const cur = squadRoleOf(p.live, avg);
            const sel = h('select.input.sm', {
              title: cur.note,
              onclick: (e) => e.stopPropagation(),
              onchange: (e) => {
                p.live.squadRole = e.target.value;
                toast(`${p.name}: ${SQUAD_ROLES.find((r) => r.id === e.target.value).note}`);
                app.refresh();
              },
            }, SQUAD_ROLES.map((r) => h('option',
              { value: r.id, selected: cur.id === r.id }, r.name)));
            return sel;
          } },
        { key: 'status', label: '', width: '96px', sortable: false,
          render: (p) => statusChip(p) || '' },
      ];
    },
  },

  stats: {
    sort: 'goals',
    columns: (app) => [
      posCol, nameCol(app),
      { key: 'apps', label: 'App', width: '56px', align: 'right',
        value: (p) => p.live?.season.apps ?? 0,
        render: (p) => h('span.num', String(p.live?.season.apps ?? 0)) },
      { key: 'mins', label: 'Mins', width: '62px', align: 'right',
        value: (p) => p.live?.season.minutes ?? 0,
        render: (p) => h('span.num.tiny', String(p.live?.season.minutes ?? 0)) },
      { key: 'goals', label: 'Goals', width: '58px', align: 'right',
        value: (p) => p.live?.season.goals ?? 0,
        render: (p) => h('span.num', String(p.live?.season.goals ?? 0)) },
      { key: 'assists', label: 'Assists', width: '64px', align: 'right',
        value: (p) => p.live?.season.assists ?? 0,
        render: (p) => h('span.num', String(p.live?.season.assists ?? 0)) },
      { key: 'cs', label: 'CS', width: '48px', align: 'right',
        value: (p) => p.live?.season.cleanSheets ?? 0,
        render: (p) => h('span.num', String(p.live?.season.cleanSheets ?? 0)) },
      { key: 'motm', label: 'MOTM', width: '58px', align: 'right',
        value: (p) => p.live?.season.motm ?? 0,
        render: (p) => h('span.num', String(p.live?.season.motm ?? 0)) },
      { key: 'cards', label: 'Cards', width: '64px', align: 'right',
        value: (p) => (p.live?.season.reds ?? 0) * 100 + (p.live?.season.yellows ?? 0),
        render: (p) => h('span.num.tiny',
          `${p.live?.season.yellows ?? 0} / ${p.live?.season.reds ?? 0}`) },
      { key: 'avg', label: 'Avg', width: '56px', align: 'right',
        value: (p) => (p.live?.season.apps ? avgRating(p.live.season) : 0),
        render: (p) => h('span.num', p.live?.season.apps
          ? avgRating(p.live.season).toFixed(2) : '\u2014') },
    ],
  },

  attributes: {
    sort: 'ovr',
    columns: (app) => [
      posCol, nameCol(app), ovrCol,
      { key: 'pot', label: 'POT', width: '58px', align: 'center',
        value: (p) => p.live?.pot ?? p.pot,
        render: (p) => {
          const pot = p.live?.pot ?? p.pot;
          return h('span.num', {
            style: { color: pot > p.ovr ? 'var(--good)' : 'var(--ink-3)' },
          }, String(pot));
        } },
      /* Outfielders and goalkeepers are rated on different six, so the header
         names the outfield one and each goalkeeper's row labels its own. */
      ...['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'].map((label, i) => ({
        key: `s${i}`, width: '54px', align: 'center', label,
        value: (p) => sixValues(p)[i][1],
        render: (p) => {
          const [lab, v] = sixValues(p)[i];
          return h('div.sixcell',
            lab === label ? null : h('label', lab),
            h('b', { style: { color: `var(--r-${ratingWord(v)})` } }, String(v)));
        },
      })),
      /* The development plan, as the games head this column. The training
         programme has its own tab; this is the position he is learning. */
      { key: 'plan', label: 'Plan', width: '124px', sortable: false,
        render: (p) => {
          const lab = planLabel(p.live);
          if (!lab) {
            return h('button.btn.sm', {
              onclick: (e) => { e.stopPropagation(); openPlayer(app, p.id, 'Development'); },
            }, 'Set a plan');
          }
          const pct = Math.round((p.live.plan.progress || 0) * 100);
          return h('div.plan-cell',
            h('b', lab),
            h('div.cl-bar', h('i', { style: { width: `${pct}%`, background: 'var(--acc)' } })),
            h('span.tiny.muted', `${pct}%`));
        } },
    ],
  },

  financial: {
    sort: 'value',
    columns: (app) => [
      posCol, nameCol(app),
      { key: 'age', label: 'Age', width: '52px', align: 'center',
        value: (p) => p.live?.age ?? p.age,
        render: (p) => h('span.num', String(p.live?.age ?? p.age)) },
      { key: 'value', label: 'Value', width: '96px', align: 'right',
        value: (p) => p.live?.value ?? p.value,
        render: (p) => h('span.num', money(p.live?.value ?? p.value)) },
      { key: 'wage', label: 'Wage', width: '92px', align: 'right',
        value: (p) => p.live?.contract.wage ?? p.wage,
        render: (p) => h('span.num', {title:wageOrigin(app.game,p)}, wage(p.live?.contract.wage ?? p.wage)) },
      { key: 'contract', label: 'Contract', width: '92px', align: 'right',
        value: (p) => p.live?.contract.years ?? 0,
        render: (p) => {
          const y = p.live?.contract.years ?? 0;
          return h('span.num', { style: { color: y <= 1 ? 'var(--amber)' : 'var(--ink-2)' } },
            `${y}y 0m`);
        } },
      { key: 'release', label: 'Release clause', width: '118px', align: 'right',
        value: (p) => p.live?.contract.release ?? 0,
        render: (p) => h('span.num.tiny', p.live?.contract.release
          ? money(p.live.contract.release)
          : h('span.muted', 'None')) },
      { key: 'status', label: '', width: '96px', sortable: false,
        render: (p) => statusChip(p) || '' },
    ],
  },
};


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
        h('span.num', { style: { color: 'var(--good)', width: '26px', textAlign: 'right' } },
          String(p.live?.pot ?? p.pot)))))
      : h('div.empty', 'No under-21s in the squad.'));
}

const stat = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '5px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

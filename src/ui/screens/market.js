import { lineupMap } from './lineup.js';
import { fitRating,shapeOf } from '../../game/tactics.js';
/* Transfers: search the whole database, shortlist targets, negotiate a deal, and
 * deal with the offers that come in for your own players. */

import { h, icon, clear } from '../../core/dom.js';
import { money, wage, ordinal, posGroup } from '../../core/fmt.js';
import { portrait, flag, crest, ovrPill, posPill, dataTable, panel, pageHead,
         toast, modal, closeModal, meter, statusChip, fcCard, statStrip, subTabs }
  from '../components.js';
import { openPlayer } from './player.js';
import { transferSplash } from './splash.js';
import { loanEligibility } from '../../game/deals.js';

const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM', 'CAM',
                   'LM', 'RM', 'LW', 'RW', 'CF', 'ST'];

export function renderMarket(app) {
  const g = app.game;
  const tab = app.marketTab || (app.marketTab = 'search');

  if (app.pendingTarget) {
    const id = app.pendingTarget;
    app.pendingTarget = null;
    setTimeout(() => openNegotiation(app, id), 0);
  }

  const win = g.transferWindow();
  const cs = g.myClubState();
  const squad = g.mySquad();
  const wageBill = g.wageBill();
  const expiring = squad.filter((p) => (p.live?.contract?.years ?? 9) <= 1).length;
  const loansIn = squad.filter((p) => p.live?.loan).length;
  const out = g.loanedOut();

  // The count on the heading is everything in flight, not just bids of ours:
  // a club asking to take one of yours on loan is a negotiation too.
  const liveTalks = g.save.negotiations.filter(
      (n) => n.stage !== 'done' && n.stage !== 'dead').length
    + g.save.offersIn.length + (g.save.loanOffersIn || []).length;

  const freeAgents = g.freeAgents();
  const tabs = subTabs(tab, (id) => { app.marketTab = id; app.refresh(); }, [
    ['search', 'Scouting'],
    ['free', 'Free agents', freeAgents.length],
    ['loans', 'Loan market'],
    ['shortlist', 'Shortlist', g.save.shortlist.length],
    ['contracts', 'Contracts', expiring],
    ['offers', 'Offers in', g.save.offersIn.length + (g.save.loanOffersIn || []).length],
    ['talks', 'Active negotiations', liveTalks],
  ]);

  return h('div',
    pageHead('Transfers', win ? `${win.name} window open` : 'Window closed', tabs),

    // The numbers every transfer decision is made against, kept on screen rather
    // than a click away on another tab.
    statStrip(
      ['Transfer budget', money(cs.budget), cs.budget <= 0 ? 'var(--red)' : 'var(--good)'],
      ['Wage bill', wage(wageBill),
        wageBill > cs.wageBudget ? 'var(--red)' : null, `of ${wage(cs.wageBudget)}`],
      ['Squad', String(squad.length), squad.length < 18 ? 'var(--amber)' : null,
        [loansIn ? `${loansIn} in` : null, out.length ? `${out.length} out` : null]
          .filter(Boolean).join(', ') || 'no loans'],
      ['Deals owed', money((g.save.finance.obligations || [])
        .reduce((a, o) => a + o.amount, 0)), null, 'future instalments'],
      ['Expiring', String(expiring), expiring ? 'var(--amber)' : null, 'one year or less']),

    !win ? h('div.panel', { style: { marginBottom: '14px' } },
      h('div.panel-body', h('span.chip.warn',
        'The transfer window is shut — you can scout, shortlist and renew contracts, '
        + 'free agents can still sign.'))) : null,

    tab === 'search' ? searchTab(app)
      : tab === 'free' ? freeAgentTab(app, freeAgents)
      : tab === 'loans' ? loansTab(app)
      : tab === 'shortlist' ? shortlistTab(app)
      : tab === 'contracts' ? contractsTab(app)
      : tab === 'offers' ? offersTab(app)
      : talksTab(app));
}

/* ----------------------------------------------------------- free agents */

/**
 * Players without a club.
 *
 * They were in the save from the beginning — a contract that runs out sets
 * clubId to null — and nothing ever showed them to you, so they simply
 * vanished from the game. They cost no fee and, unlike everybody else here,
 * they can be signed with the window shut, which is the whole point of them.
 */
function freeAgentTab(app, agents) {
  const g = app.game;
  const view = app.faView || (app.faView = {
    filter: 'all', minAge: 16, maxAge: 45, minOvr: 40, minPot: 0,
    maxWage: 0, sort: 'ovr',
  });

  const filtered = agents.filter((p) => {
    const age = p.live?.age ?? p.age;
    const pot = p.live?.pot ?? p.pot;
    const asked = p.live?.contract?.wage ?? p.wage;
    return (view.filter === 'all' || posGroup(p.pos) === view.filter)
      && age >= view.minAge && age <= view.maxAge
      && p.ovr >= view.minOvr && pot >= view.minPot
      && (!view.maxWage || asked <= view.maxWage);
  });

  const counts = {
    all: agents.length,
    gk: agents.filter((p) => posGroup(p.pos) === 'gk').length,
    df: agents.filter((p) => posGroup(p.pos) === 'df').length,
    mf: agents.filter((p) => posGroup(p.pos) === 'mf').length,
    fw: agents.filter((p) => posGroup(p.pos) === 'fw').length,
  };
  const filterBtn = (id, label) => h(`button.btn.sm${view.filter === id ? '.on' : ''}`,
    { onclick: () => { view.filter = id; app.refresh(); } }, `${label} ${counts[id]}`);

  const cols = [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Name', value: (p) => p.name, defaultDir: 1,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 30, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', { style: { display: 'flex', alignItems: 'center', gap: '5px' } },
            flag(p.nat, g.data, 20), `${p.live.age}`,
            (p.alt || []).length ? ` · ${p.alt.join(' ')}` : ''))) },
    { key: 'ovr', label: 'OVR', width: '56px', align: 'center',
      value: (p) => p.ovr, render: (p) => ovrPill(p.ovr) },
    { key: 'age', label: 'Age', width: '48px', align: 'center',
      value: (p) => p.live?.age ?? p.age,
      render: (p) => h('span.num', String(p.live?.age ?? p.age)) },
    { key: 'pot', label: 'POT', width: '52px', align: 'center',
      value: (p) => p.live.pot,
      render: (p) => h('span.num', {
        style: { color: p.live.pot > p.ovr ? 'var(--good)' : 'var(--ink-3)' },
      }, String(p.live.pot)) },
    { key: 'wage', label: 'Asking wage', width: '110px', align: 'right',
      value: (p) => p.live.contract.wage,
      render: (p) => h('span.num', wage(p.live.contract.wage)) },
    { key: 'value', label: 'Worth', width: '96px', align: 'right',
      value: (p) => p.live.value,
      render: (p) => h('span.num.tiny', money(p.live.value)) },
    { key: 'sign', label: '', width: '92px', sortable: false,
      render: (p) => h('button.btn.sm.pri', {
        onclick: (e) => { e.stopPropagation(); signFreeDialog(app, p); },
      }, 'Sign') },
  ];

  return h('div',
    h('p.tiny.dim', { style: { margin: '0 0 12px', lineHeight: 1.6 } },
      'Out of contract and free to sign — no fee, and no window. You pay only '
      + 'the wages, which is where the catch is.'),
    h('div', { style: { display: 'flex', gap: '6px', marginBottom: '12px' } },
      filterBtn('all', 'All'), filterBtn('gk', 'GK'), filterBtn('df', 'DEF'),
      filterBtn('mf', 'MID'), filterBtn('fw', 'FWD')),
    h('div.panel.fa-filters', { style: { marginBottom: '12px' } },
      h('div.panel-body',
        h('div.field', h('label', `Age ${view.minAge}–${view.maxAge}`),
          h('div.range-pair',
            h('input.input', { type: 'number', min: 16, max: view.maxAge,
              value: view.minAge, onchange: (e) => {
                view.minAge = Math.min(view.maxAge, Math.max(16, +e.target.value || 16));
                app.refresh();
              } }),
            h('input.input', { type: 'number', min: view.minAge, max: 45,
              value: view.maxAge, onchange: (e) => {
                view.maxAge = Math.max(view.minAge, Math.min(45, +e.target.value || 45));
                app.refresh();
              } }))),
        h('div.field', h('label', `Minimum OVR ${view.minOvr}`),
          h('input.input', { type: 'range', min: 40, max: 90, value: view.minOvr,
            oninput: (e) => { view.minOvr = +e.target.value; app.refresh(); } })),
        h('div.field', h('label', `Minimum POT ${view.minPot || 'Any'}`),
          h('input.input', { type: 'range', min: 0, max: 94, value: view.minPot,
            oninput: (e) => { view.minPot = +e.target.value; app.refresh(); } })),
        h('div.field', h('label', 'Maximum wage'),
          h('select.input', { onchange: (e) => { view.maxWage = +e.target.value; app.refresh(); } },
            [[0, 'Any'], [5000, '€5k'], [10000, '€10k'], [25000, '€25k'],
             [50000, '€50k'], [100000, '€100k'], [250000, '€250k']]
              .map(([v, label]) => h('option', {
                value: v, selected: view.maxWage === v,
              }, label)))),
        h('div.field', h('label', 'Sort list by'),
          h('select.input', { onchange: (e) => { view.sort = e.target.value; app.refresh(); } },
            [['ovr', 'Overall'], ['pot', 'Potential'], ['wage', 'Lowest wage'],
             ['value', 'Market value'], ['age', 'Youngest']]
              .map(([v, label]) => h('option', { value: v, selected: view.sort === v }, label)))),
        h('button.btn.sm', { onclick: () => {
          app.faView = { filter: 'all', minAge: 16, maxAge: 45, minOvr: 40,
                         minPot: 0, maxWage: 0, sort: 'ovr' };
          app.refresh();
        } }, 'Reset filters'))),
    h('div.tiny.muted', { style: { margin: '-4px 0 10px' } },
      `${filtered.length} of ${agents.length} available players`),
    h('div.panel', { style: { overflow: 'hidden' } },
      filtered.length
        ? dataTable(filtered, cols, {
            sortKey: view.sort, sortDir: view.sort === 'wage' || view.sort === 'age' ? 1 : -1,
            onRow: (p) => openPlayer(app, p.id),
            empty: 'Nobody here.',
          })
        : h('div.empty', 'No free agents in that position.')));
}

function signFreeDialog(app, p) {
  const g = app.game;
  const asked = p.live.contract.wage;
  const st = { wage: asked, years: 2 };

  const body = h('div');
  const draw = () => {
    clear(body);
    const after = g.wageBill() + st.wage;
    const budget = g.myClubState().wageBudget;
    body.append(
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px',
                          marginBottom: '14px' } },
        portrait(p, 56, g.data), ovrPill(p.ovr),
        h('div', h('div.num', { style: { fontSize: '16px' } }, p.name),
          h('div.tiny.muted', `${p.pos} · ${p.live.age} · free agent`))),
      h('div.field',
        h('label', `Wage — he is asking ${wage(asked)}`),
        h('input.input', { type: 'range', min: Math.round(asked * 0.6),
          max: Math.round(asked * 1.8), step: 500, value: st.wage,
          oninput: (e) => { st.wage = +e.target.value; draw(); } }),
        h('div.num', { style: { marginTop: '4px' } }, wage(st.wage))),
      h('div.field', { style: { marginTop: '10px' } },
        h('label', 'Length'),
        h('div', { style: { display: 'flex', gap: '5px' } },
          [1, 2, 3, 4].map((y) => h(`button.btn.sm${st.years === y ? '.on' : ''}`,
            { onclick: () => { st.years = y; draw(); } }, `${y}y`)))),
      h('p.tiny', { style: { marginTop: '12px', lineHeight: 1.6,
                             color: after > budget ? 'var(--amber)' : 'var(--ink-3)' } },
        `Wage bill would be ${wage(after)} of ${wage(budget)}.`
        + (st.wage < asked * 0.85 ? ' He may well say no to that.' : '')));
  };
  draw();

  modal({
    title: `Sign ${p.name}`,
    size: 'narrow',
    body,
    actions: [
      h('button.btn', { onclick: () => closeModal() }, 'Cancel'),
      h('button.btn.pri', {
        onclick: () => {
          // Lowballing a free agent is a real risk: he has other offers.
          const keen = st.wage >= asked * 0.85 || p.ovr < 68;
          if (!keen) {
            toast(`${p.name} has turned that down.`, 'bad');
            return;
          }
          const r = g.signFreeAgent(p.id, { wage: st.wage, years: st.years });
          toast(r.message, r.ok ? '' : 'bad');
          if (r.ok) { closeModal(); app.refresh(); app.autosave(); }
        },
      }, 'Offer the contract'),
    ],
  });
}

/* ---------------------------------------------------------------- search */

function searchTab(app) {
  const g = app.game;
  const f = app.marketFilter || (app.marketFilter = {
    text: '', pos: '', maxValue: 0, maxAge: 40, minOvr: 60, minPot: 0,
    league: '', nation: '', sort: 'ovr',
  });

  const apply = () => app.refresh();

  function range(label,key,min,max) {
    const output=h('output',String(f[key]));
    const position=()=>{output.style.left=(100*(f[key]-min)/(max-min))+'%';output.style.transform='translateX(-'+(100*(f[key]-min)/(max-min))+'%)';};
    position();
    return h('label.field',label,h('div.slider-value',output),h('input.input',{type:'range',min,max,value:f[key],'aria-label':label,
      oninput:e=>{f[key]=+e.target.value;output.textContent=e.target.value;position();},onchange:apply}),
      h('div.range-ends',h('small',min),h('small',max)));
  }
  const controls = h('div.panel', { style: { marginBottom: '14px' } },
    h('div.panel-body', h('div.scout-filters', {
      style: { display: 'grid', gridTemplateColumns: 'minmax(160px,1.4fr) repeat(7, minmax(0,1fr)) auto',
               gap: '10px', alignItems: 'end' },
    },
      h('div.field', h('label', 'Name'),
        h('input.input', { value: f.text, placeholder: 'Search players…',
          oninput: (e) => { f.text = e.target.value; clearTimeout(app._t);
            app._t = setTimeout(apply, 260); } })),
      h('div.field', h('label', 'Position'),
        h('select.input', { onchange: (e) => { f.pos = e.target.value; apply(); } },
          h('option', { value: '' }, 'Any'),
          POSITIONS.map((p) => h('option', { value: p, selected: f.pos === p }, p)))),
      h('div.field', h('label', 'League'),
        h('select.input', { onchange: (e) => { f.league = e.target.value; apply(); } },
          h('option', { value: '' }, 'All leagues'),
          g.data.leagues.filter((l) => l.playable).map((l) =>
            h('option', { value: l.name, selected: f.league === l.name }, l.name)))),
      h('div.field', h('label', 'Nationality'),
        h('select.input', { onchange: (e) => { f.nation = e.target.value; apply(); } },
          h('option', { value: '' }, 'Any nation'),
          [...new Set(g.data.players.map((p) => p.nat))].sort().map((n) =>
            h('option', { value: n, selected: f.nation === n }, n)))),
      range('Min rating','minOvr',40,94),range('Min potential','minPot',0,94),range('Max age','maxAge',16,40),
      h('div.field', h('label', 'Max price'),
        h('select.input', { onchange: (e) => { f.maxValue = +e.target.value; apply(); } },
          [[0, 'Any'], [1e6, '€1m'], [5e6, '€5m'], [15e6, '€15m'], [40e6, '€40m'],
           [80e6, '€80m'], [200e6, '€200m']].map(([v, l]) =>
            h('option', { value: v, selected: f.maxValue === v }, l)))),
      h('button.btn', {
        onclick: () => {
          app.marketFilter = { text: '', pos: '', maxValue: 0, maxAge: 40, minOvr: 60,
                               minPot: 0, league: '', nation: '', sort: 'ovr' };
          apply();
        },
      }, 'Reset'))));

  const results = searchPlayers(app, f);
  const view = app.recruitmentView || (app.recruitmentView = {});
  if (!results.some((p) => p.id === view.selected)) view.selected = results[0]?.id ?? null;
  const selected = results.find((p) => p.id === view.selected) || null;

  return h('div', controls,
    h('div.recruit-layout',
      h('div.panel.recruit-results',
        h('h3', h('span', 'Scouting Results'), h('div.grow'),
          h('span.muted.tiny', `${results.length} player${results.length === 1 ? '' : 's'}`
            + (results.length >= 300 ? ' · best 300' : ''))),
        dataTable(results, targetColumns(app), {
          sortKey: 'ovr', sortDir: -1,
          onRow: (p) => { view.selected = p.id; app.refresh(); },
          rowId: (p) => p.id,
          selected: view.selected,
          empty: 'Nobody matches those filters.',
        })),
      recruitmentDossier(app, selected)));
}

function recruitmentDossier(app, p) {
  if (!p) return h('div.recruit-dossier', h('div.empty', 'Select a scouting result.'));
  const g = app.game;
  const ps = p.live || g.effectiveState(p.id);
  const club = g.data.clubById.get(ps?.clubId ?? p.clubId);
  const price = p.price ?? g.priceFor(p.id, g.save.manager.clubId);
  const shortlisted = g.save.shortlist.includes(p.id);
  const age = ps?.age ?? p.age;
  const pot = ps?.pot ?? p.pot;
  const growth = Math.max(0, pot - p.ovr);
  const squad = g.mySquad();
  const sameGroup = squad.filter((q) => posGroup(q.pos) === posGroup(p.pos));
  const groupBest = sameGroup.length ? Math.max(...sameGroup.map((q) => q.ovr)) : 0;
  const verdict = p.ovr > groupBest ? 'Immediate starter'
    : p.ovr >= groupBest - 3 ? 'First-team competition'
    : growth >= 5 && age <= 23 ? 'Development target' : 'Squad depth';

  const fact = (label, value, tone) => h('div', h('span', label), h('b',
    tone ? { style: { color: tone } } : {}, value));
  const slots=shapeOf(g.save.tactics), xi=g.save.tactics.lineup.map(id=>id?g.player(id):null);
  const fits=slots.map(([role],i)=>({i,role,fit:fitRating(p,role),gain:fitRating(p,role)-(xi[i]?fitRating(xi[i],role):0)}))
    .filter(v=>(p.pos==='GK')===(v.role==='GK')).sort((a,b)=>b.fit-a.fit || b.gain-a.gain);
  const best=fits[0], proposed=xi.slice();
  if(best) proposed[best.i]=p;
  const actions=h('div.recruit-actions',
      h('button.btn', { onclick: () => openPlayer(app, p.id) }, 'Full Scout Report'),
      h('button.btn', { onclick: () => toggleShortlist(app, p) },
        shortlisted ? '★ Shortlisted' : '☆ Add to Shortlist'),
      h('button.btn.pri', {
        disabled: !g.transferWindow(),
        onclick: () => { app.negotiatingId = p.id; app.go('negotiate'); },
      }, icon('transfer'), 'Approach to Buy'));
  return h('aside.recruit-dossier',
    actions, h('div.recruit-art', portrait(p, 190, g.data),
      h('div.recruit-rating', h('b', String(p.ovr)), h('span', p.pos))),
    h('div.recruit-name', h('small', 'SCOUT REPORT'), h('h2', p.name),
      h('p', crest(club, 18), club?.name || 'Unknown club', ' · ', flag(p.nat, g.data, 20), p.nat)),
    h('div.recruit-verdict', h('span', 'SQUAD FIT'), h('b', verdict),
      h('small', sameGroup.length ? `${sameGroup.length} players compete in this unit` : 'No natural cover in this unit')),
    h('div.recruit-facts',
      fact('Age', String(age)), fact('Potential', String(pot), growth >= 5 ? 'var(--good)' : null),
      fact('Expected fee', money(price)), fact('Weekly wage', wage(ps?.contract.wage ?? p.wage)),
      fact('Preferred foot', p.foot), fact('Contract', `${ps?.contract?.years ?? '—'} years`)),
    best ? h('details.fit-report',h('summary','Fit in my XI · '+best.role),h('p',p.name+' at '+best.role+' · '+Math.round(best.fit)+' position rating · '+(xi[best.i]?'in place of '+xi[best.i].name:'fills a vacancy')),lineupMap(g.save.tactics,proposed,best.i)) : null,
    price>g.myClubState().budget ? h('p.budget-notice','Over budget by '+money(price-g.myClubState().budget)+'. Negotiate instalments or sell players to cover the fee.') : null);
}

function searchPlayers(app, f) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const text = f.text.trim().toLowerCase();
  const out = [];

  for (const base of g.data.players) {
    const ps = g.state(base.id);
    const clubId = ps?.clubId ?? base.clubId;
    if (clubId === me) continue;
    if (!clubId) continue;

    const ovr = ps?.ovr ?? base.ovr;
    const pot = ps?.pot ?? base.pot;
    const age = ps?.age ?? base.age;
    if (ovr < f.minOvr || pot < (f.minPot || 0) || age > f.maxAge) continue;
    if (f.nation && base.nat !== f.nation) continue;
    if (f.pos && base.pos !== f.pos && !(base.alt || []).includes(f.pos)) continue;
    if (text && !base.name.toLowerCase().includes(text)
        && !(base.fullName || '').toLowerCase().includes(text)) continue;
    if (f.league) {
      const c = g.data.clubById.get(clubId);
      if (c?.league !== f.league) continue;
    }
    const price = g.priceFor(base.id, me);
    if (f.maxValue && price > f.maxValue) continue;

    out.push({ ...(g.player(base.id) || base), price });
    if (out.length > 4000) break;
  }

  out.sort((a, b) => b.ovr - a.ovr);
  return out.slice(0, 300);
}

function targetColumns(app) {
  const g = app.game;
  return [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Player', value: (p) => p.name, defaultDir: 1,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 28, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', { style: { display: 'flex', alignItems: 'center', gap: '5px' } },
            flag(p.nat, g.data, 20), `${p.live?.age ?? p.age}`))) },
    { key: 'club', label: 'Club', value: (p) => g.data.clubById.get(p.clubId)?.name || '',
      defaultDir: 1,
      render: (p) => {
        const c = g.data.clubById.get(p.clubId);
        return h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          crest(c, 20), h('span.tiny', c?.name || 'Free agent'));
      } },
    { key: 'ovr', label: 'OVR', width: '54px', align: 'center',
      value: (p) => p.ovr, render: (p) => ovrPill(p.ovr) },
    { key: 'pot', label: 'POT', width: '48px', align: 'center',
      value: (p) => p.live?.pot ?? p.pot,
      render: (p) => h('span.num', { style: { color: 'var(--ink-2)' } },
        String(p.live?.pot ?? p.pot)) },
    { key: 'price', label: 'Price', width: '92px', align: 'right',
      value: (p) => p.price, render: (p) => h('span.num',money(p.price),p.price>g.myClubState().budget?h('small.over-budget','Over budget'):null) },
    { key: 'wage', label: 'Wage', width: '84px', align: 'right',
      value: (p) => p.live?.contract.wage ?? p.wage,
      render: (p) => h('span.num.tiny', wage(p.live?.contract.wage ?? p.wage)) },
    { key: 'act', label: '', width: '150px', sortable: false,
      render: (p) => h('div', { style: { display: 'flex', gap: '5px', justifyContent: 'flex-end' } },
        h('button.btn.sm', {
          onclick: (e) => { e.stopPropagation(); toggleShortlist(app, p); },
        }, g.save.shortlist.includes(p.id) ? '★' : '☆'),
        h('button.btn.sm.pri', {
          onclick: (e) => { e.stopPropagation(); app.negotiatingId = p.id; app.go('negotiate'); },
          disabled: !g.transferWindow(),
        }, 'Bid')) },
  ];
}

function toggleShortlist(app, p) {
  const sl = app.game.save.shortlist;
  const i = sl.indexOf(p.id);
  if (i >= 0) sl.splice(i, 1); else sl.push(p.id);
  app.refresh();
}

/* ------------------------------------------------------------- shortlist */

function shortlistTab(app) {
  const g = app.game;
  const list = g.save.shortlist
    .map((id) => {
      const p = g.player(id);
      return p ? { ...p, price: g.priceFor(id, g.save.manager.clubId) } : null;
    })
    .filter(Boolean);

  return h('div.panel',
    h('h3', 'Shortlist'),
    dataTable(list, targetColumns(app), {
      sortKey: 'ovr', sortDir: -1,
      onRow: (p) => openPlayer(app, p.id),
      empty: 'Nobody shortlisted yet. Star a player from the search to add him.',
    }));
}

/* ---------------------------------------------------------------- offers */

function offersTab(app) {
  const g = app.game;
  const offers = g.save.offersIn;
  const loanOffers = g.save.loanOffersIn || [];

  if (!offers.length && !loanOffers.length) {
    return h('div.panel', h('h3', 'Offers received'),
      h('div.empty', 'Nobody has come in for your players.'));
  }

  return h('div.grid',
    loanOffers.map((o) => loanOfferCard(app, o)).filter(Boolean),
    offers.map((o) => {
    const p = g.player(o.playerId);
    const from = g.data.clubById.get(o.fromClubId);
    if (!p) return null;
    const fair = o.fee >= o.ask * 0.97;
    const countered = o.counters || 0;

    return h('div.panel',
      h('h3', h('span', `${o.loan ? 'Loan enquiry' : 'Offer'} for ${p.name}`), h('div.grow'),
        h('span.tiny.muted', `Expires in ${Math.max(0, o.expiresDay - g.day)} days`)),
      h('div.panel-body',
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '18px' } },
          portrait(p, 54, g.data),
          h('div', h('div.num', { style: { fontSize: '17px' } }, p.name),
            h('div.tiny.muted', `${p.pos} · ${p.live?.age}y · rated ${p.ovr}`)),
          h('div', { style: { paddingLeft: '18px', borderLeft: '1px solid var(--line)' } },
            h('div.tiny.muted.up', 'From'),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              crest(from, 22), h('span.num', from?.name))),
          h('div', h('div.tiny.muted.up', 'Their offer'),
            h('div.num', { style: { fontSize: '19px',
                                    color: fair ? 'var(--good)' : 'var(--amber)' } },
              money(o.fee))),
          h('div', h('div.tiny.muted.up', 'We value him at'), h('div.num', money(o.ask))),
          h('div.grow', { style: { flex: 1 } })),

        h('p.tiny.dim', { style: { margin: '10px 0', lineHeight: 1.6 } },
          fair ? 'That is at or above what we value him at.'
               : `That is ${Math.round((1 - o.fee / o.ask) * 100)}% below our valuation. `
                 + 'Asking for more may work — or may lose the bid entirely.'),

        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          h('button.btn.pri', {
            onclick: () => {
              const before = g.myClubState().budget;
              g.acceptOffer(o.id);
              transferSplash(app, {
                player: p, from: g.club, to: g.data.clubById.get(o.fromClubId),
                fee: o.fee, direction: 'out',
                budget: g.myClubState().budget,
                delta: g.myClubState().budget - before,
              });
              app.refresh();
            },
          }, `Accept ${money(o.fee)}`),
          h('button.btn', {
            disabled: countered >= 2,
            onclick: () => askForMore(app, o, p),
          }, countered >= 2 ? 'No more haggling' : 'Ask for more'),
          h('button.btn.danger', {
            onclick: () => { g.rejectOffer(o.id); toast('Offer rejected'); app.refresh(); },
          }, 'Reject'),
          h('div.grow', { style: { flex: 1 } }),
          countered
            ? h('span.tiny.muted', `${countered} counter${countered === 1 ? '' : 's'} made`)
            : null)));
  }).filter(Boolean));
}

/** A club asking to borrow one of yours for the season. */
function loanOfferCard(app, o) {
  const g = app.game;
  const p = g.player(o.playerId);
  const from = g.data.clubById.get(o.fromClubId);
  if (!p) return null;

  const full = p.live?.contract?.wage ?? 0;
  const theirs = Math.round(full * o.wageShare);
  const ours = full - theirs;
  const minutes = p.live?.season?.minutes ?? 0;
  const gap = (p.live?.pot ?? p.pot) - p.ovr;

  return h('div.panel',
    h('h3', h('span', `Loan enquiry for ${p.name}`), h('div.grow'),
      h('span.tiny.muted', `Expires in ${Math.max(0, o.expiresDay - g.day)} days`)),
    h('div.panel-body',
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '18px' } },
        portrait(p, 54, g.data),
        h('div', h('div.num', { style: { fontSize: '17px' } }, p.name),
          h('div.tiny.muted', `${p.pos} · ${p.live?.age}y · rated ${p.ovr}`
            + (gap > 0 ? ` · can reach ${p.live?.pot ?? p.pot}` : ''))),
        h('div', { style: { paddingLeft: '18px', borderLeft: '1px solid var(--line)' } },
          h('div.tiny.muted.up', 'Would join'),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
            crest(from, 22), h('span.num', from?.name))),
        h('div', h('div.tiny.muted.up', 'They cover'),
          h('div.num', { style: { fontSize: '19px', color: 'var(--good)' } },
            `${Math.round(o.wageShare * 100)}%`)),
        h('div', h('div.tiny.muted.up', 'We keep paying'), h('div.num', wage(ours))),
        h('div.grow', { style: { flex: 1 } })),

      h('p.tiny.dim', { style: { margin: '10px 0', lineHeight: 1.6 } },
        gap >= 4 && (p.live?.age ?? 99) <= 22
          ? `He has ${gap} points of growth left and ${Math.round(minutes / 90)} `
            + 'starts worth of football here. A season playing every week is worth '
            + 'more to him than a seat on this bench.'
          : 'He comes back at the end of the season, whatever happens.'),

      h('div', { style: { display: 'flex', gap: '8px' } },
        h('button.btn.pri', {
          onclick: () => {
            const r = g.acceptLoanOut(o.id);
            toast(r.message, r.ok ? '' : 'bad');
            app.refresh();
          },
        }, 'Let him go'),
        h('button.btn.danger', {
          onclick: () => { g.rejectLoanOut(o.id); toast('Enquiry declined'); app.refresh(); },
        }, 'Keep him'))));
}

function askForMore(app, offer, p) {
  const g = app.game;
  let want = Math.round(Math.max(offer.ask, offer.fee * 1.2));
  const out = h('div.num', { style: { fontSize: '21px' } }, money(want));

  modal({
    title: `Ask more for ${p.name}`,
    size: 'narrow',
    body: h('div',
      h('p.dim', { style: { lineHeight: 1.6 } },
        `They have offered ${money(offer.fee)}. Push too hard and they walk — `
        + 'you get two attempts before they lose interest.'),
      h('div.field', { style: { marginTop: '14px' } },
        h('label', 'What we want'), out,
        h('input.input', {
          type: 'range', min: offer.fee, max: Math.round(offer.ask * 1.8),
          step: 100000, value: want,
          oninput: (e) => { want = +e.target.value; out.textContent = money(want); },
        }))),
    actions: [
      h('button.btn', { onclick: () => closeModal() }, 'Cancel'),
      h('button.btn.pri', {
        onclick: () => {
          const res = g.counterBid(offer.id, want);
          closeModal();
          toast(res.message, res.ok ? '' : 'bad');
          app.refresh();
        },
      }, 'Put it to them'),
    ],
  });
}

/* ------------------------------------------------------------ loan market */

function loansTab(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const f = app.loanFilter || (app.loanFilter = { text: '', pos: '', maxAge: 24 });

  const apply = () => app.refresh();

  const controls = h('div.panel', { style: { marginBottom: '14px' } },
    h('div.panel-body', h('div.grid', {
      style: { gridTemplateColumns: '2fr 1fr 1fr', gap: '12px' },
    },
      h('div.field', h('label', 'Search'),
        h('input.input', { value: f.text, placeholder: 'Player name…',
          oninput: (e) => { f.text = e.target.value; clearTimeout(app._lt);
            app._lt = setTimeout(apply, 280); } })),
      h('div.field', h('label', 'Position'),
        h('select.input', { onchange: (e) => { f.pos = e.target.value; apply(); } },
          [h('option', { value: '' }, 'Any'),
           ...POSITIONS.map((x) => h('option', { value: x, selected: f.pos === x }, x))])),
      h('div.field', h('label', `Max age ${f.maxAge}`),
        h('input.input', { type: 'range', min: 17, max: 34, value: f.maxAge,
          oninput: (e) => { f.maxAge = +e.target.value; clearTimeout(app._lt);
            app._lt = setTimeout(apply, 200); } })))));

  // Only players a club would actually lend. This runs the same gate the enquiry
  // runs, so the list cannot promise somebody the model will refuse.
  //
  // Squad standing needs each selling club's roster in rating order; building
  // that per player would mean thousands of rebuilds, so each club is ordered
  // once and reused.
  const text = f.text.trim().toLowerCase();
  const rankCache = new Map();
  const rankOf = (clubId, playerId) => {
    let order = rankCache.get(clubId);
    if (!order) {
      order = (g.roster(clubId) || []).map((p) => p.id);
      rankCache.set(clubId, order);
    }
    const idx = order.indexOf(playerId);
    return order.length && idx >= 0 ? 1 - idx / order.length : 0.5;
  };

  const out = [];
  for (const base of g.data.players) {
    const ps = g.state(base.id);
    const clubId = ps?.clubId ?? base.clubId;
    if (!clubId || clubId === me) continue;
    const age = ps?.age ?? base.age;
    const ovr = ps?.ovr ?? base.ovr;
    if (age > f.maxAge || ovr < 58) continue;
    if (f.pos && base.pos !== f.pos && !(base.alt || []).includes(f.pos)) continue;
    if (text && !base.name.toLowerCase().includes(text)) continue;

    const club = g.data.clubById.get(clubId);
    const live = ps || g.effectiveState(base.id);
    if (!live) continue;
    if (!loanEligibility(live, rankOf(clubId, base.id), club?.rep ?? 60).ok) continue;

    out.push({ ...(g.player(base.id) || base), live, clubName: club?.name || '' });
    if (out.length > 400) break;
  }
  out.sort((a, b) => (b.live?.pot ?? b.pot) - (a.live?.pot ?? a.pot));
  const rows = out.slice(0, 250);

  const cols = [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Player', value: (p) => p.name, defaultDir: 1,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 28, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', `${p.live?.age ?? p.age} · ${p.clubName}`))) },
    { key: 'ovr', label: 'OVR', width: '54px', align: 'center',
      value: (p) => p.ovr, render: (p) => ovrPill(p.ovr) },
    { key: 'pot', label: 'POT', width: '48px', align: 'center',
      value: (p) => p.live?.pot ?? p.pot,
      render: (p) => h('span.num', { style: { color: 'var(--good)' } },
        String(p.live?.pot ?? p.pot)) },
    { key: 'wage', label: 'Full wage', width: '92px', align: 'right',
      value: (p) => p.live?.contract?.wage ?? p.wage,
      render: (p) => h('span.num.tiny', wage(p.live?.contract?.wage ?? p.wage)) },
    { key: 'act', label: '', width: '110px', sortable: false,
      render: (p) => h('button.btn.sm.pri', {
        disabled: !g.transferWindow(),
        onclick: (e) => { e.stopPropagation(); loanDialog(app, p); },
      }, 'Enquire') },
  ];

  return h('div', controls,
    h('div.panel',
      h('h3', h('span', 'Available for loan'), h('div.grow'),
        h('span.muted.tiny', `${rows.length} shown of ${out.length}`)),
      dataTable(rows, cols, {
        sortKey: 'pot', sortDir: -1,
        onRow: (p) => openPlayer(app, p.id),
        empty: 'Nobody matches those filters.',
      })));
}

function loanDialog(app, p) {
  const g = app.game;
  let share = 0.5;
  let buyOption = false;

  const shareOut = h('div.num', { style: { fontSize: '19px' } }, '50%');
  const costOut = h('div.tiny.dim');
  const verdictEl = h('div.tiny', { style: { minHeight: '34px', lineHeight: 1.55,
                                             marginTop: '8px' } });

  const refresh = () => {
    shareOut.textContent = `${Math.round(share * 100)}%`;
    const full = p.live?.contract?.wage ?? p.wage;
    costOut.textContent = `You would pay ${wage(Math.round(full * share))} of `
      + `${wage(full)} a week.`;
    const v = g.loanVerdict(p.id, { wageShare: share, buyOption });
    verdictEl.textContent = v.message;
    verdictEl.style.color = v.ok ? 'var(--good)' : 'var(--amber)';
  };

  const slider = h('input.input', {
    type: 'range', min: 0, max: 100, value: 50,
    oninput: (e) => { share = +e.target.value / 100; refresh(); },
  });

  modal({
    title: `Loan enquiry — ${p.name}`,
    size: 'narrow',
    body: h('div',
      h('p.dim', { style: { lineHeight: 1.6 } },
        'A loan runs to the end of the season. Clubs lend players they are not '
        + 'using, and only where they will play — the wage share matters, but so '
        + 'does whether he would get a game here.'),
      h('div.field', { style: { marginTop: '14px' } },
        h('label', 'Share of his wages we cover'), shareOut, slider, costOut),
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '9px',
                            marginTop: '12px', cursor: 'pointer', fontSize: '13px' } },
        h('input', { type: 'checkbox',
          onchange: (e) => { buyOption = e.target.checked; refresh(); } }),
        'Ask for an option to buy'),
      verdictEl),
    actions: [
      h('button.btn', { onclick: () => closeModal() }, 'Cancel'),
      h('button.btn.pri', {
        onclick: () => {
          const res = g.loanIn(p.id, { wageShare: share, buyOption });
          closeModal();
          toast(res.message, res.ok ? '' : 'bad');
          app.refresh();
        },
      }, 'Make the enquiry'),
    ],
  });
  refresh();
}

/* -------------------------------------------------------------- contracts */

function contractsTab(app) {
  const g = app.game;
  const squad = g.mySquad().filter((p) => !p.live?.loan);
  const onLoan = g.mySquad().filter((p) => p.live?.loan);

  const cols = [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Player', value: (p) => p.name, defaultDir: 1,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 28, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', `${p.live?.age ?? p.age} · ${p.ovr} ovr`))) },
    { key: 'years', label: 'Years left', width: '104px', align: 'center',
      value: (p) => p.live?.contract?.years ?? 9,
      render: (p) => {
        const y = p.live?.contract?.years ?? 0;
        return h('span.num', {
          style: { color: y <= 0 ? 'var(--red)' : y <= 1 ? 'var(--amber)' : 'var(--ink-2)' },
        }, y <= 0 ? 'Expired' : `${y} yr`);
      } },
    { key: 'wage', label: 'Wage', width: '92px', align: 'right',
      value: (p) => p.live?.contract?.wage ?? 0,
      render: (p) => h('span.num.tiny', wage(p.live?.contract?.wage ?? 0)) },
    { key: 'listed', label: 'Availability', width: '168px', sortable: false,
      render: (p) => h('div', { style: { display: 'flex', gap: '4px' } },
        h(`button.btn.sm${p.live?.listed ? '.on' : ''}`, {
          title: 'Make him available for transfer',
          onclick: (e) => {
            e.stopPropagation();
            g.listPlayer(p.id, !p.live?.listed, p.live?.loanListed);
            app.refresh();
          },
        }, 'Sell'),
        h(`button.btn.sm${p.live?.loanListed ? '.on' : ''}`, {
          title: 'Let clubs know he is available on loan',
          onclick: (e) => {
            e.stopPropagation();
            g.listPlayer(p.id, p.live?.listed, !p.live?.loanListed);
            app.refresh();
          },
        }, 'Loan')) },
    { key: 'act', label: '', width: '104px', sortable: false,
      render: (p) => h('button.btn.sm.pri', {
        onclick: (e) => { e.stopPropagation(); renewDialog(app, p); },
      }, 'Renew') },
  ];

  return h('div.grid.g-main',
    h('div.panel', { style: { overflow: 'hidden' } },
      h('h3', h('span', 'Contracts'), h('div.grow'),
        h('span.muted.tiny', 'Shortest deals first')),
      dataTable(squad, cols, { sortKey: 'years', sortDir: 1, empty: 'No players.' })),
    h('div.grid',
      panel('Running down', h('div.panel-body',
        (() => {
          const soon = squad.filter((p) => (p.live?.contract?.years ?? 9) <= 1)
            .sort((a, b) => b.ovr - a.ovr);
          if (!soon.length) return h('p.tiny.dim', 'Nobody is in the last year of a deal.');
          return h('div',
            h('p.tiny.dim', { style: { marginBottom: '9px', lineHeight: 1.6 } },
              'A year or less to run. They can leave for nothing at the end of it, '
              + 'and other clubs know that.'),
            soon.slice(0, 8).map((p) => h('div', {
              style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '5px 0',
                       borderBottom: '1px solid var(--line-soft)', cursor: 'pointer' },
              onclick: () => renewDialog(app, p),
            },
              portrait(p, 26, g.data),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { fontSize: '12.5px' } }, p.name),
                h('div.tiny.muted', `${p.live?.contract?.years ?? 0} yr · ${wage(p.live?.contract?.wage ?? 0)}`)),
              ovrPill(p.ovr))));
        })())),
      (() => {
        const away = g.loanedOut();
        if (!away.length) return null;
        return panel(h('span', 'Out on loan ', h('span.muted.tiny', String(away.length))),
          h('div.panel-body',
            h('p.tiny.dim', { style: { marginBottom: '9px', lineHeight: 1.6 } },
              'Playing elsewhere until the summer. We still pay whatever their club '
              + 'did not take on.'),
            away.map((l) => h('div', {
              style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '6px 0',
                       borderBottom: '1px solid var(--line-soft)' },
            },
              crest(l.club, 24),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { fontSize: '12.5px' } }, l.base?.name),
                h('div.tiny.muted', `${l.club?.name} · we keep ${wage(l.retained)}`)),
              h('button.btn.sm.danger', {
                onclick: () => {
                  const r = g.recallLoan(l.id);
                  toast(r.message, r.ok ? '' : 'bad');
                  app.refresh();
                },
              }, 'Recall')))));
      })(),

      onLoan.length
        ? panel('On loan here', h('div.panel-body',
            onLoan.map((p) => h('div', {
              style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '6px 0',
                       borderBottom: '1px solid var(--line-soft)' },
            },
              portrait(p, 26, g.data),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { fontSize: '12.5px' } }, p.name),
                h('div.tiny.muted',
                  `from ${g.data.clubById.get(p.live.loan.parentClubId)?.name || '—'}`)),
              p.live.loan.buyOption
                ? h('button.btn.sm.pri', {
                    onclick: () => {
                      const r = g.buyLoan(p.id);
                      toast(r.message, r.ok ? '' : 'bad');
                      app.refresh();
                    },
                  }, `Buy ${money(p.live.loan.buyOption)}`)
                : h('span.tiny.muted', 'No option')))))
        : null));
}

function renewDialog(app, p) {
  const g = app.game;
  const info = g.renewalInfo(p.id);
  if (!info) return;

  const st = { wage: info.demand.wage, years: info.demand.years, release: 0 };
  const wageOut = h('span.num', wage(st.wage));
  const chanceTxt = h('div.num', { style: { fontSize: '17px' } }, '');
  const chanceBar = h('div.meter', { style: { height: '8px' } }, h('i'));
  const reasonsEl = h('div', { style: { marginTop: '8px' } });

  const refresh = () => {
    const read = g.previewRenew(p.id, st);
    if (!read) return;
    const pct = Math.round(read.probability * 100);
    chanceTxt.textContent = `${pct}%`;
    chanceTxt.style.color = pct > 65 ? 'var(--good)' : pct > 35 ? 'var(--amber)' : 'var(--red)';
    const bar = chanceBar.querySelector('i');
    bar.style.width = `${pct}%`;
    bar.style.background = pct > 65 ? 'var(--good)' : pct > 35 ? 'var(--amber)' : 'var(--red)';
    while (reasonsEl.firstChild) reasonsEl.removeChild(reasonsEl.firstChild);
    for (const r of (read.reasons || []).slice(0, 3)) {
      reasonsEl.appendChild(h('div.chip.warn',
        { style: { display: 'flex', marginBottom: '4px' } }, r));
    }
    for (const r of (read.mood?.reasons || []).slice(0, 2)) {
      reasonsEl.appendChild(h('div.chip.warn',
        { style: { display: 'flex', marginBottom: '4px' } }, `He ${r}`));
    }
  };

  modal({
    title: `New contract — ${p.name}`,
    size: 'narrow',
    body: h('div',
      h('p.dim', { style: { lineHeight: 1.6 } },
        `He has ${p.live?.contract?.years ?? 0} year(s) left on `
        + `${wage(p.live?.contract?.wage ?? 0)} a week. His people are asking for `
        + `${wage(info.demand.wage)} over ${info.demand.years} years.`),
      h('div.field', { style: { marginTop: '14px' } },
        h('label', { style: { display: 'flex', justifyContent: 'space-between' } },
          h('span', 'Weekly wage'), wageOut),
        h('input.input', {
          type: 'range', min: Math.round(info.demand.wage * 0.6),
          max: Math.round(info.demand.wage * 1.8), step: 500, value: st.wage,
          oninput: (e) => { st.wage = +e.target.value; wageOut.textContent = wage(st.wage); refresh(); },
        })),
      h('div.field', { style: { marginTop: '10px' } }, h('label', 'Length'),
        h('select.input', { onchange: (e) => { st.years = +e.target.value; refresh(); } },
          [1, 2, 3, 4, 5].map((y) => h('option',
            { value: y, selected: y === st.years }, `${y} year${y === 1 ? '' : 's'}`)))),
      h('div', { style: { marginTop: '14px', paddingTop: '10px',
                          borderTop: '1px solid var(--line-soft)' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between',
                            alignItems: 'center', marginBottom: '5px' } },
          h('span.tiny.muted.up', 'Chance he signs'), chanceTxt),
        chanceBar, reasonsEl)),
    actions: [
      h('button.btn', { onclick: () => closeModal() }, 'Leave it'),
      h('button.btn.pri', {
        onclick: () => {
          const res = g.renewContract(p.id, st);
          closeModal();
          toast(res.message, res.ok ? '' : 'bad');
          app.refresh();
        },
      }, 'Offer the deal'),
    ],
  });
  refresh();
}

/* ----------------------------------------------------------------- talks */

/* --------------------------------------------------- active negotiations */

/**
 * Everything in flight, split the way the games split it.
 *
 * Buying and selling were two different screens and loans were a third, which
 * made "what is actually going on right now" a question you had to go and look
 * for in four places. Each heading carries its own count, and anything waiting
 * on you is flagged, so the answer is the first thing on the screen.
 */
function talksTab(app) {
  const g = app.game;
  const view = app.negView || (app.negView = { side: 'buying' });
  const d = negotiationData(app);

  const tabs = [
    ['buying', 'Buying', d.buying.length],
    ['selling', 'Selling', d.selling.length],
    ['loansIn', 'Incoming Loans', d.loansIn.length],
    ['loansOut', 'Outgoing Loans', d.loansOut.length],
    ['renewals', 'Contract Renewal', d.renewals.length],
  ];
  const rows = d[view.side] || [];
  const needing = Object.values(d).flat().filter((r) => r.action).length;

  return h('div',
    subTabs(view.side, (id) => { view.side = id; app.refresh(); }, tabs, { small: true }),
    needing
      ? h('p.tiny', { style: { color: 'var(--hi)', margin: '10px 0 0' } },
          `${needing} ${needing === 1 ? 'deal needs' : 'deals need'} an answer from you.`)
      : null,
    h('div.panel', { style: { marginTop: '12px', overflow: 'hidden' } },
      rows.length
        ? dataTable(rows, negColumns(app), {
            sortKey: 'ovr', sortDir: -1,
            onRow: (r) => r.open?.(),
            empty: 'Nothing here.',
          })
        : h('div.empty', emptyLine(view.side))));
}

const emptyLine = (side) => ({
  buying: 'No bids of yours are live. Find somebody in Search.',
  selling: 'Nobody has come in for one of yours.',
  loansIn: 'Nobody is here on loan.',
  loansOut: 'None of yours is out on loan.',
  renewals: 'Every contract has more than a year to run.',
}[side] || 'Nothing here.');

/** Every live deal, in one shape, so one table can show all five lists. */
function negotiationData(app) {
  const g = app.game;
  const squad = g.mySquad();

  const row = (p, extra) => ({
    id: p.id, player: p, name: p.name, pos: p.pos,
    ovr: p.ovr, age: p.live?.age ?? p.age,
    value: p.live?.value ?? p.value,
    ...extra,
  });

  const buying = g.save.negotiations
    .filter((n) => n.stage !== 'done' && n.stage !== 'dead')
    .map((n) => {
      const p = g.player(n.playerId);
      if (!p) return null;
      return row(p, {
        club: g.data.clubById.get(p.live?.clubId ?? p.clubId),
        status: n.stage === 'enquiry' ? 'Awaiting permission' : n.delegated ? 'With director' : n.stage === 'club' ? 'Club talks' : 'Personal terms',
        // The ball is with you whenever they spoke last — which is every round
        // after the opening bid, and the opening message too.
        action: n.log?.[n.log.length - 1]?.who === 'them',
        note: (n.deadline != null ? 'Deadline '+fmtDate(g.startYear,n.deadline,'short')+' · ' : '') + lastSaid(n),
        open: () => openNegotiation(app, n.playerId),
      });
    }).filter(Boolean);

  const selling = (g.save.offersIn || []).map((o) => {
    const p = g.player(o.playerId);
    if (!p) return null;
    return row(p, {
      club: g.data.clubById.get(o.fromClubId),
      status: money(o.fee),
      action: true,
      note: `They have bid ${money(o.fee)}; we value him at ${money(o.ask)}.`,
      open: () => { app.marketTab = 'offers'; app.refresh(); },
    });
  }).filter(Boolean);

  const loansIn = squad.filter((p) => p.live?.loan).map((p) => row(p, {
    club: g.data.clubById.get(p.live.loan.parentClubId),
    status: 'On loan to us',
    note: 'His parent club keeps the call on him.',
    open: () => openPlayer(app, p.id),
  }));

  const loansOut = [
    ...g.loanedOut().map((l) => row(l.base, {
      club: l.club,
      status: 'Out on loan',
      note: `We are still paying ${wage(l.retained)} a week of his money.`,
      open: () => openPlayer(app, l.id),
    })),
    ...(g.save.loanOffersIn || []).map((o) => {
      const p = g.player(o.playerId);
      if (!p) return null;
      return row(p, {
        club: g.data.clubById.get(o.fromClubId),
        status: 'Loan requested',
        action: true,
        note: `${g.data.clubById.get(o.fromClubId)?.name} want him for the season.`,
        open: () => { app.marketTab = 'offers'; app.refresh(); },
      });
    }).filter(Boolean),
  ];

  const renewals = squad
    .filter((p) => (p.live?.contract?.years ?? 9) <= 1)
    .map((p) => row(p, {
      club: g.club,
      status: `${p.live.contract.years}y left`,
      action: (p.live.contract.years ?? 9) <= 1,
      note: 'Out of contract soon. Renew him or lose him for nothing.',
      open: () => { app.marketTab = 'contracts'; app.refresh(); },
    }));

  return { buying, selling, loansIn, loansOut, renewals };
}

function negColumns(app) {
  const g = app.game;
  return [
    { key: 'pos', label: 'Pos', width: '52px', value: (r) => r.pos,
      render: (r) => posPill(r.pos), defaultDir: 1 },
    { key: 'club', label: 'Team', width: '150px', value: (r) => r.club?.name || '',
      render: (r) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        crest(r.club, 20), h('span.tiny', r.club?.name || '\u2014')), defaultDir: 1 },
    { key: 'name', label: 'Name', value: (r) => r.name,
      render: (r) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(r.player, 26, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, r.name),
          r.note ? h('div.tiny.muted', r.note) : null)), defaultDir: 1 },
    { key: 'ovr', label: 'OVR', width: '56px', align: 'center',
      value: (r) => r.ovr, render: (r) => ovrPill(r.ovr) },
    { key: 'age', label: 'Age', width: '50px', align: 'center',
      value: (r) => r.age, render: (r) => h('span.num', String(r.age)) },
    { key: 'value', label: 'Value', width: '94px', align: 'right',
      value: (r) => r.value, render: (r) => h('span.num.tiny', money(r.value)) },
    { key: 'status', label: 'Status', width: '136px', sortable: false,
      render: (r) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px' } },
        r.action ? h('span.need') : null,
        h('span.tiny', r.status || '')) },
  ];
}

/* ----------------------------------------------------------- negotiation */

/**
 * Negotiating used to happen in two modals. It is a screen now — a negotiation
 * has a transcript, a stance and rival bidders, none of which fit in a box.
 */
export function openNegotiation(app, playerId) {
  if (!app.game.player(playerId)) return;
  app.negotiatingId = playerId;
  app.go('negotiate');
}

const lastSaid = (n) => (n.log && n.log.length ? n.log[n.log.length - 1].text : n.message || '');

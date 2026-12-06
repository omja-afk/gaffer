/* Transfers: search the whole database, shortlist targets, negotiate a deal, and
 * deal with the offers that come in for your own players. */

import { h, icon } from '../../core/dom.js';
import { money, wage, ordinal } from '../../core/fmt.js';
import { portrait, flag, crest, ovrPill, posPill, dataTable, panel, pageHead,
         toast } from '../components.js';
import { openPlayer } from './player.js';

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

  const btn = (id, label, count) => h(`button.btn.sm${tab === id ? '.on' : ''}`,
    { onclick: () => { app.marketTab = id; app.refresh(); } },
    label, count ? h('span.chip.tiny', String(count)) : null);

  const win = g.transferWindow();

  return h('div',
    pageHead('Transfers',
      win ? `${win.name} window open · budget ${money(g.myClubState().budget)}`
          : `Window closed · budget ${money(g.myClubState().budget)}`,
      h('div', { style: { display: 'flex', gap: '6px' } },
        btn('search', 'Search'),
        btn('shortlist', 'Shortlist', g.save.shortlist.length),
        btn('offers', 'Offers in', g.save.offersIn.length),
        btn('talks', 'Talks', g.save.negotiations.filter((n) =>
          n.stage !== 'done' && n.stage !== 'dead').length))),

    !win ? h('div.panel', { style: { marginBottom: '14px' } },
      h('div.panel-body', h('span.chip.warn',
        'The transfer window is shut — you can scout and shortlist, but not sign.'))) : null,

    tab === 'search' ? searchTab(app)
      : tab === 'shortlist' ? shortlistTab(app)
      : tab === 'offers' ? offersTab(app)
      : talksTab(app));
}

/* ---------------------------------------------------------------- search */

function searchTab(app) {
  const g = app.game;
  const f = app.marketFilter || (app.marketFilter = {
    text: '', pos: '', maxValue: 0, maxAge: 40, minOvr: 60, minPot: 0, league: '', sort: 'ovr',
  });

  const apply = () => app.refresh();

  const controls = h('div.panel', { style: { marginBottom: '14px' } },
    h('div.panel-body', h('div', {
      style: { display: 'grid', gridTemplateColumns: 'minmax(160px,1.4fr) repeat(5, minmax(0,1fr)) auto',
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
      h('div.field', h('label', `Min rating ${f.minOvr}`),
        h('input.input', { type: 'range', min: 40, max: 94, value: f.minOvr,
          oninput: (e) => { f.minOvr = +e.target.value; clearTimeout(app._t);
            app._t = setTimeout(apply, 180); } })),
      h('div.field', h('label', `Max age ${f.maxAge}`),
        h('input.input', { type: 'range', min: 16, max: 40, value: f.maxAge,
          oninput: (e) => { f.maxAge = +e.target.value; clearTimeout(app._t);
            app._t = setTimeout(apply, 180); } })),
      h('div.field', h('label', 'Max price'),
        h('select.input', { onchange: (e) => { f.maxValue = +e.target.value; apply(); } },
          [[0, 'Any'], [1e6, '€1m'], [5e6, '€5m'], [15e6, '€15m'], [40e6, '€40m'],
           [80e6, '€80m'], [200e6, '€200m']].map(([v, l]) =>
            h('option', { value: v, selected: f.maxValue === v }, l)))),
      h('button.btn', {
        onclick: () => {
          app.marketFilter = { text: '', pos: '', maxValue: 0, maxAge: 40, minOvr: 60,
                               minPot: 0, league: '', sort: 'ovr' };
          apply();
        },
      }, 'Reset'))));

  const results = searchPlayers(app, f);

  return h('div', controls,
    h('div.panel',
      h('h3', h('span', 'Results'), h('div.grow'),
        h('span.muted.tiny', `${results.length} player${results.length === 1 ? '' : 's'}`
          + (results.length >= 300 ? ' (showing the best 300)' : ''))),
      dataTable(results, targetColumns(app), {
        sortKey: 'ovr', sortDir: -1,
        onRow: (p) => openPlayer(app, p.id),
        empty: 'Nobody matches those filters.',
      })));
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
    const age = ps?.age ?? base.age;
    if (ovr < f.minOvr || age > f.maxAge) continue;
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
            flag(p.nat, g.data, 14), `${p.live?.age ?? p.age}`))) },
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
      value: (p) => p.price, render: (p) => h('span.num', money(p.price)) },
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

  if (!offers.length) {
    return h('div.panel', h('h3', 'Offers received'),
      h('div.empty', 'No clubs have bid for your players.'));
  }

  return h('div.grid', offers.map((o) => {
    const p = g.player(o.playerId);
    const from = g.data.clubById.get(o.fromClubId);
    if (!p) return null;
    const fair = o.fee >= o.ask * 0.97;

    return h('div.panel',
      h('h3', h('span', `Offer for ${p.name}`), h('div.grow'),
        h('span.tiny.muted', `Expires in ${Math.max(0, o.expiresDay - g.day)} days`)),
      h('div.panel-body', h('div', {
        style: { display: 'flex', alignItems: 'center', gap: '18px' },
      },
        portrait(p, 54, g.data),
        h('div', h('div.num', { style: { fontSize: '17px' } }, p.name),
          h('div.tiny.muted', `${p.pos} · ${p.live?.age}y · rated ${p.ovr}`)),
        h('div', { style: { paddingLeft: '18px', borderLeft: '1px solid var(--line)' } },
          h('div.tiny.muted.up', 'From'),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
            crest(from, 22), h('span.num', from?.name))),
        h('div', h('div.tiny.muted.up', 'Offer'),
          h('div.num', { style: { fontSize: '19px', color: fair ? 'var(--acc)' : 'var(--amber)' } },
            money(o.fee))),
        h('div', h('div.tiny.muted.up', 'Our valuation'), h('div.num', money(o.ask))),
        h('div.grow', { style: { flex: 1 } }),
        h('button.btn', { onclick: () => { g.rejectOffer(o.id); toast('Offer rejected'); app.refresh(); } },
          'Reject'),
        h('button.btn.pri', {
          onclick: () => {
            g.acceptOffer(o.id);
            toast(`${p.name} sold for ${money(o.fee)}`);
            app.refresh();
          },
        }, 'Accept')),
        h('p.tiny.dim', { style: { marginTop: '10px' } },
          fair ? 'That is at or above what we value him at.'
               : `That is ${Math.round((1 - o.fee / o.ask) * 100)}% below our valuation. `
                 + 'Holding out may bring a better bid — or none at all.')));
  }).filter(Boolean));
}

/* ----------------------------------------------------------------- talks */

function talksTab(app) {
  const g = app.game;
  const live = g.save.negotiations.filter((n) => n.stage !== 'done');
  if (!live.length) {
    return h('div.panel', h('h3', 'Ongoing talks'),
      h('div.empty', 'No negotiations in progress.'));
  }
  return h('div.grid', live.map((n) => {
    const p = g.player(n.playerId);
    if (!p) return null;
    const club = g.data.clubById.get(p.clubId);
    return h('div.panel',
      h('h3', h('span', p.name), h('div.grow'),
        h('span.chip', n.stage === 'club' ? 'Club talks'
          : n.stage === 'player' ? 'Personal terms' : 'Dead')),
      h('div.panel-body',
        h('div', { style: { display: 'flex', gap: '16px', alignItems: 'center' } },
          portrait(p, 44, g.data), ovrPill(p.ovr),
          h('div', h('div.num', p.name), h('div.tiny.muted', `${club?.name}`)),
          h('div.grow', { style: { flex: 1 } }),
          n.stage !== 'dead'
            ? h('button.btn.pri', { onclick: () => openNegotiation(app, n.playerId) }, 'Continue')
            : h('button.btn', {
                onclick: () => {
                  g.save.negotiations = g.save.negotiations.filter((x) => x !== n);
                  app.refresh();
                },
              }, 'Dismiss')),
        lastSaid(n) ? h('p.tiny.dim', { style: { marginTop: '10px' } }, lastSaid(n)) : null));
  }).filter(Boolean));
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

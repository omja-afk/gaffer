import { europeanTable, cupFixtures } from '../../game/europe.js';
/* League table, cup brackets, fixtures and results. */

import { h, icon } from '../../core/dom.js';
import { fmtDate, ordinal } from '../../core/fmt.js';
import { competitionBadge, crest, formRun, panel, pageHead, statStrip } from '../components.js';
import { standings, entriesOn, cupRoundName, resultFor, deciderNote } from '../../game/season.js';

/* ----------------------------------------------------------------- table */

export function renderTable(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const cups=Object.values(g.save.cups).filter(c => c.europe);
  const selected=cups.find(c => c.id===app.tableCup);
  const tabs=h('div.subtabs',...[[null,g.league.name],...cups.map(c=>[c.id,c.name])].map(([id,label]) =>
    h('button.subtab'+((selected?.id || null)===id ? '.on' : ''),{onclick:() => {app.tableCup=id; app.cupViewRound=null; app.refresh();}},competitionBadge(g.data,label,20),label)));
  if (selected) return europeanScreen(app,selected,tabs);
  const rows = standings(g.save.table);
  const size = rows.length;

  const places=cups.flatMap(c=>Array(c.berths || 0).fill(c.name));
  const earned=g.save.nextEuropeAccess?.awards;
  const zone=i=>(earned?g.save.cups[earned[rows[i].clubId]?.cup]?.name:places[i]) || (i>=size-3?'Relegation':'');
  const access=g.save.nextEuropeAccess || g.save.europeAccess;
  const accessPanel=access && panel(g.save.nextEuropeAccess?'Next season’s European places':'European places earned last season',
    h('div.panel-body',rows.filter(r=>g.save.cups[access.awards[r.clubId]?.cup]).map(r=>{
      const ticket=access.awards[r.clubId], cup=g.save.cups[ticket.cup];
      return h('p',h('strong',g.data.clubById.get(r.clubId).name), ' · '+cup.name+' · '+
        (ticket.stage===4?'Direct entry':cupRoundName(cup,-8+2*ticket.stage).split(' · ')[0])+' · '+ticket.reason);
    })));
  const zoneColour={'Champions League':'#67a2ff','Europa League':'#ffad63','Conference League':'#59e4a3',Relegation:'var(--red)','':'transparent'};
  const started=rows.some(r=>r.p);
  const table = h('table.tbl',
    h('thead', h('tr',
      h('th', { style: { width: '42px' } }, '#'),
      h('th', 'Club'),
      h('th.right', { style: { width: '42px' } }, 'P'),
      h('th.right', { style: { width: '42px' } }, 'W'),
      h('th.right', { style: { width: '42px' } }, 'D'),
      h('th.right', { style: { width: '42px' } }, 'L'),
      h('th.right', { style: { width: '48px' } }, 'GF'),
      h('th.right', { style: { width: '48px' } }, 'GA'),
      h('th.right', { style: { width: '50px' } }, 'GD'),
      h('th.right', { style: { width: '52px' } }, 'Pts'),
      h('th', { style: { width: '126px' } }, 'Form'))),
    h('tbody', rows.map((r, i) => {
      const c = g.data.clubById.get(r.clubId);
      return h(`tr${r.clubId === me ? '.me' : ''}`,
        h('td', h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px' } },
          h('span', { title:started?zone(i):'', 'aria-label':started?zone(i):'',style: { width: '3px', height: '18px', borderRadius: '2px',
                               background: started?zoneColour[zone(i)]:'transparent' } }),
          h('span.num', started?String(i + 1):'—'))),
        h('td', h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
          crest(c, 22),
          h('span', { style: { fontWeight: r.clubId === me ? 700 : 400 } }, c?.name))),
        h('td.right.num', String(r.p)), h('td.right.num', String(r.w)),
        h('td.right.num', String(r.d)), h('td.right.num', String(r.l)),
        h('td.right.num', String(r.gf)), h('td.right.num', String(r.ga)),
        h('td.right.num', (r.gf - r.ga > 0 ? '+' : '') + (r.gf - r.ga)),
        h('td.right.num', { style: { fontSize: '16px' } }, String(r.pts)),
        h('td', formRun(r.form, 6)));
    })));

  return h('div',
    pageHead(h('span.competition-label',competitionBadge(g.data,g.league.name,32),g.league.name), `${g.seasonLabel} · ${size} clubs`), tabs,

    (() => {
      const mine = g.save.table[me];
      const pos = mine?.p ? standings(g.save.table).findIndex((r) => r.clubId === me) + 1 : null;
      const top = standings(g.save.table)[0];
      const played = mine?.p ?? 0;
      return statStrip(
        ['Position', pos ? `${pos}` : '—', null, played ? `after ${played}` : 'not started'],
        ['Points', String(mine?.pts ?? 0), null,
          pos && pos > 1 ? `${(top?.pts ?? 0) - (mine?.pts ?? 0)} behind top` : 'top of the pile'],
        ['Goals', `${mine?.gf ?? 0}:${mine?.ga ?? 0}`, null,
          `${(mine?.gf ?? 0) - (mine?.ga ?? 0) >= 0 ? '+' : ''}${(mine?.gf ?? 0) - (mine?.ga ?? 0)} difference`],
        ['Record', `${mine?.w ?? 0}-${mine?.d ?? 0}-${mine?.l ?? 0}`, null, 'won, drawn, lost'],
        ['Objective', g.myClubState().objective?.text || '—', 'var(--good)']);
    })(),
    h('div.grid.g-main',
      h('div.panel', table),
      h('div.grid', accessPanel, Object.values(g.save.cups).map((cup) => cupPanel(app, cup)), legend(earned?rows.map((_,i)=>zone(i)).filter(n=>n && n!=='Relegation'):places,zoneColour))));
}

function legend(places,colours) {
  const line = (colour, text) => h('div', {
    style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '4px 0' },
  }, h('span', { style: { width: '3px', height: '14px', background: colour, borderRadius: '2px' } }),
     h('span.tiny.dim', text));
  return panel('European places and relegation', h('div.panel-body',
    [...new Set(places)].map(name=>line(colours[name],name+' · '+places.filter(v=>v===name).length+' places')),
    line('var(--red)', 'Relegation')));
}

function cupPanel(app, cup) {
  const g = app.game;

  if (!cup) return null;
  const me = g.save.manager.clubId;

  if (cup.europe) return panel(cup.name,h('div.panel-body',
    h('p',cup.winner ? 'Winners · '+g.data.clubById.get(cup.winner).name : cupRoundName(cup)),
    h('button.btn.sm',{onclick:() => {app.tableCup=cup.id;app.cupViewRound=null;app.refresh();}},'Standings & fixtures')));
  if (cup.winner) {
    const w = g.data.clubById.get(cup.winner);
    return panel(cup.name, h('div.panel-body',
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
        crest(w, 44), h('div', h('div.num', { style: { fontSize: '18px' } }, w?.name),
          h('div.tiny.muted', 'Winners')))));
  }

  const out = cup.eliminated[me] !== undefined;
  // Between rounds the next draw has not been made, so show the round just played
  // — and say so, rather than listing old results under the new round's name.
  const showing = cup.ties.length
    ? { ties: cup.ties, label: `${cupRoundName(cup)} — ties` }
    : cup.lastRound
      ? { ties: cup.lastRound.ties, label: `${cup.lastRound.name} — results` }
      : null;

  return panel(cup.name,
    h('div.panel-body',
      h('div', { style: { marginBottom: '10px' } },
        h('div.tiny.muted.up', cup.id === 'domestic' ? 'Domestic knockout · division clubs' : 'Simplified European knockout'),
        h('div.num', { style: { fontSize: '17px' } }, cupRoundName(cup)),
        out ? h('span.chip.bad', { style: { marginTop: '6px' } }, 'Eliminated')
            : h('span.chip.good', { style: { marginTop: '6px' } }, 'Still in')),
      showing
        ? h('div', { style: { display: 'grid', gap: '5px' } },
            h('div.tiny.muted.up', { style: { marginBottom: '2px' } }, showing.label),
            showing.ties.map((t) => {
              const home = g.data.clubById.get(t.home);
              const away = g.data.clubById.get(t.away);
              const mine = t.home === me || t.away === me;
              return h('div', {
                style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px',
                         padding: '5px 7px', borderRadius: '2px',
                         background: mine ? 'rgba(0,240,160,.08)' : 'transparent' },
              },
                crest(home, 18),
                h('span', { style: { flex: 1 } }, home?.name),
                h('span.num', t.played ? `${t.homeGoals}–${t.awayGoals}` : 'v'),
                h('span', { style: { flex: 1, textAlign: 'right' } }, away?.name),
                crest(away, 18));
            }))
        : h('div.muted.tiny', 'The draw has not been made yet.')));
}

function europeanScreen(app,cup,tabs) {
  const g=app.game, club=id => g.data.clubById.get(id);
  const groups=cup.classic ? [...new Set(Object.values(cup.groups))].sort((a,b)=>a-b) : [null];
  const current=Math.min(cup.round,cup.roundNames.length-1);
  const round=app.cupViewRound ?? current;
  const fixtures=cup.results.find(r=>r.round===round)?.ties || cupFixtures(cup,round);
  const draw = h('select',{ 'aria-label':'Competition round',onchange:e => {app.cupViewRound=Number(e.target.value);app.refresh();}},
    [...(cup.qualDates || []).map((_,i)=>i-8),...cup.roundNames.map((_,i)=>i)].map(i=>h('option',{value:String(i),selected:i===round},cupRoundName(cup,i))));
  const summer=cup.qualDates && (cup.round<0 || cup.awaitingMain);
  const rules=cup.classic ? 'Group winners and runners-up advance. '+(cup.id==='champions' ? 'Third place enters the Europa League.' : 'Eight Champions League third-place teams join the round of 32.') :
    '1–8 advance to the round of 16. 9–24 enter the two-leg play-offs. 25–36 are eliminated.';
  const tables=groups.map(group => panel(group ? 'Group '+String.fromCharCode(64+group) : 'League phase standings',
    h('div.euro-table-wrap',h('table.tbl',h('thead',h('tr',['#','Club','P','W','D','L','GD','Pts'].map(c => h('th',c)))),
      h('tbody',europeanTable(cup,group).map((r,i) => h('tr'+(r.clubId===g.club.id ? '.me' : ''),{},
        h('td',{class:i<(group ? 2 : 8) ? 'euro-direct' : i<(group ? (cup.id==='champions'?3:2) : 24) ? 'euro-playoff' : ''},i+1),
        h('td',h('span.euro-team',crest(club(r.clubId),20),club(r.clubId).name)),
        ...[r.p,r.w,r.d,r.l,r.gf-r.ga,r.pts].map(v=>h('td.num',String(v))))))))));
  const ties=fixtures.map(t => h('div.euro-tie'+([t.home,t.away].includes(g.club.id)?'.mine':''),
    h('small',fmtDate(g.startYear,t.day,'short')+(t.path?' · '+t.path:'')),h('span',club(t.home).name),
    h('b',t.played ? t.homeGoals+'–'+t.awayGoals : 'v'),h('span',club(t.away).name),
    t.aggregate ? h('small.euro-verdict',(t.neutral?'Final':'Agg. '+t.aggregate.join('–'))+
      (t.extraTime?' · aet':'')+(t.shootout?' · pens '+t.shootout.join('–'):'')+' · '+club(t.winner).name) : null));
  return h('div',pageHead(h('span.competition-label',competitionBadge(g.data,cup.name,32),cup.name),g.seasonLabel),tabs,
    h('p.euro-rules',summer?'Two legs decide each qualifying tie. '+(cup.classic?'Away goals apply before extra time.':'A level aggregate goes to extra time and penalties.') : rules),cup.winner ? h('h2','Winners · '+club(cup.winner).name) : null,
    h('div.euro-layout',h('div.grid',summer ? panel('Direct entrants', h('div.panel-body',h('p','The main draw follows the qualifying play-offs.'),cup.directEntries.map(id=>h('span.euro-team',crest(club(id),18),club(id).name)))) : tables),panel('Fixtures & results',h('div.panel-body',draw,
      ties.length ? ties : h('p.dim','Opponents are confirmed after the preceding round.')))));
}

/* -------------------------------------------------------------- fixtures */

export function renderFixtures(app, opts = {}) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const view = app.fixView || (app.fixView = 'mine');

  const upcoming = [];
  for (let d = g.day; d <= g.calendar.seasonEnd && upcoming.length < 40; d++) {
    for (const e of entriesOn(g.calendar, d)) {
      if (e.type === 'friendly' && g.fixtureOn(d)) upcoming.push({ ...e, comp: e.competition });
      if (e.type === 'league') {
        const list = (g.save.fixtures[e.round] || []).filter((f) => d > g.day || !g.save.results.some((r) => r.day === d && r.homeId === f.home));
        const mine = list.find((f) => f.home === me || f.away === me);
        if (view === 'mine') { if (mine) upcoming.push({ day: d, ...mine, comp: g.league.name, round: e.round }); }
        else for (const f of list) upcoming.push({ day: d, ...f, comp: g.league.name, round: e.round });
      } else if (e.type === 'cup') {
        const cup = g.save.cups[e.cup];
        if (!cup || cup.winner) continue;
        for (const t of cupFixtures(cup,e.round)) {
          if (t.played || (t.day!=null && t.day!==d)) continue;
          if (view === 'mine' && t.home !== me && t.away !== me) continue;
          upcoming.push({ day: d, home: t.home, away: t.away, comp: cup.name+' · '+cupRoundName(cup,e.round) });
        }
      }
    }
  }

  const results = g.save.results.slice()
    .filter((r) => view === 'mine' ? r.mine : true)
    .reverse().slice(0, 40);

  const toggle = (id, label) => h(`button.btn.sm${view === id ? '.on' : ''}`,
    { onclick: () => { app.fixView = id; app.refresh(); } }, label);

  return h('div',
    // The calendar screen embeds this under its own heading and tabs.
    opts.bare
      ? h('div', { style: { display: 'flex', gap: '6px', marginBottom: '12px' } },
          toggle('mine', 'My club'), toggle('all', 'Whole division'))
      : pageHead('Fixtures & results', g.seasonLabel,
          h('div', { style: { display: 'flex', gap: '6px' } },
            toggle('mine', 'My club'), toggle('all', 'Whole division'))),
    h('div.grid.g2',
      panel('Coming up', upcoming.length
        ? h('div', upcoming.slice(0, 22).map((f) => fixtureRow(app, f, me)))
        : h('div.empty', 'No fixtures remaining.')),
      panel('Results', results.length
        ? h('div', results.map((r) => resultRow(app, r, me)))
        : h('div.empty', 'No matches played yet.'))));
}

function fixtureRow(app, f, me) {
  const g = app.game;
  const home = g.data.clubById.get(f.home);
  const away = g.data.clubById.get(f.away);
  const mine = f.home === me || f.away === me;
  return h('div', {
    style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 14px',
             borderBottom: '1px solid var(--line-soft)',
             background: mine ? 'rgba(0,240,160,.055)' : 'transparent' },
  },
    h('div.tiny.muted', { style: { width: '74px' } }, fmtDate(g.startYear, f.day, 'day')),
    crest(home, 20),
    h('span', { style: { flex: 1, fontSize: '13px',
                         fontWeight: f.home === me ? 700 : 400 } }, home?.name),
    h('span.tiny.muted', 'v'),
    h('span', { style: { flex: 1, textAlign: 'right', fontSize: '13px',
                         fontWeight: f.away === me ? 700 : 400 } }, away?.name),
    crest(away, 20),
    h('span.tiny.muted', { style: { width: '86px', textAlign: 'right' } },
      f.comp === g.league.name ? `MD ${(f.round ?? 0) + 1}` : f.comp));
}

function resultRow(app, r, me) {
  const g = app.game;
  const home = g.data.clubById.get(r.homeId);
  const away = g.data.clubById.get(r.awayId);
  const mineHome = r.homeId === me;
  const mine = r.mine;
  let outcome = '';
  if (mine) outcome = resultFor(r, me).letter;
  // How a knockout tie was settled, from our side when it is our match.
  const settled = mine ? deciderNote(r, me)
    : r.shootout ? `${g.data.clubById.get(r.penWinner)?.name} won ${Math.max(...r.shootout)}–${Math.min(...r.shootout)} on penalties`
    : r.extraTime ? 'after extra time' : '';

  return h('div', {
    style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 14px',
             borderBottom: '1px solid var(--line-soft)',
             background: mine ? 'rgba(0,240,160,.055)' : 'transparent' },
  },
    h('div.tiny.muted', { style: { width: '58px' } }, fmtDate(g.startYear, r.day, 'short')),
    crest(home, 20),
    h('span', { style: { flex: 1, fontSize: '13px' } }, home?.name),
    h('span.num', { style: { minWidth: '44px', textAlign: 'center', fontSize: '15px' },
      title: settled || undefined },
      `${r.hg}–${r.ag}`, settled ? h('span.tiny.muted', { style: { display: 'block', fontSize: '10px' } },
        r.shootout ? `pens ${r.shootout[0]}–${r.shootout[1]}` : 'aet') : null),
    h('span', { style: { flex: 1, textAlign: 'right', fontSize: '13px' } }, away?.name),
    crest(away, 20),
    outcome ? h('div.form-run', { title: settled ? `${outcome === 'D' ? 'Draw' : outcome === 'W' ? 'Win' : 'Defeat'}, ${settled}` : undefined },
      h(`i.${outcome}`, outcome)) : h('span', { style: { width: '19px' } }));
}

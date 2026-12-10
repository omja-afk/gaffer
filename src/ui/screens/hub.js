import { fixtureFacts } from '../../game/matchfacts.js';
import { replyOptions, reply } from '../../game/story.js';
import { managerIdentity } from './club.js';
import { latestReportButton } from './report.js';
/* The hub: where the save opens. Next fixture, form, table snapshot, squad
 * concerns and the latest news, all in one glance. */

import { h, icon } from '../../core/dom.js';
import { money, wage, fmtDate, ordinal, ovrClass } from '../../core/fmt.js';
import { competitionBadge, toast, crest, portrait, panel, pageHead, formRun, ovrPill, meter, starRow, statStrip }
  from '../components.js';
import { standings, positionOf } from '../../game/season.js';
import { avgRating } from '../../game/progress.js';
import { openPlayer } from './player.js';

export function renderHub(app) {
  const g=app.game, me=g.club.id, next=g.save.pendingMatch || g.nextFixture();
  const rows=standings(g.save.table), myRank=rows.findIndex(r=>r.clubId===me);
  const first=Math.max(0,Math.min(myRank-2,rows.length-5));
  const labels=['P','W','D','L','GF','GA','GD','PTS'];
  const table=h('section.central-standings',h('header',h('small',g.seasonLabel+' · Standings'),h('h1',g.league.name),h('span.league-symbol',competitionBadge(g.data,g.league.name,38))),
    h('table',{ 'aria-label':g.league.name+' standings'},h('thead',h('tr',h('th',{colspan:2},'Club'),labels.map(k=>h('th',k)))),
      h('tbody',rows.slice(first,first+5).map((r,i)=>{
        const c=g.data.clubById.get(r.clubId);
        return h('tr',{class:c.id===me?'managed':''},h('td',r.p ? String(first+i+1) : '—'),h('th',{scope:'row'},h('div',crest(c,30),c.name)),
          [r.p,r.w,r.d,r.l,r.gf,r.ga,r.gf-r.ga,r.pts].map(n=>h('td',String(n))));
      }))),h('footer',latestReportButton(app)));
  let preview=h('p.dim','Season complete');
  if(next){
    const home=g.data.clubById.get(next.home),away=g.data.clubById.get(next.away),facts=fixtureFacts(g,next);
    const side=c=>h('div.fixture-side',crest(c,82),h('strong',c.name),
      next.type==='league' && h('small',String(g.save.table[c.id]?.pts ?? 0)+' pts'));
    preview=h('div.fixture-programme',h('small',fmtDate(g.startYear,next.day ?? g.day,'day')),
      h('h3.competition-label',competitionBadge(g.data,next.competition || g.league.name,24),next.competition || g.league.name),next.type==='league' && h('p','Matchday '+(next.round+1)),facts.venue?.[0] && h('p',facts.venue[0]),
      h('div.fixture-pair',side(home),h('span','VS'),side(away)));
  }
  return h('div.central-room',h('div.central-grid',table,h('aside.central-fixture',h('h2','Next Fixture'),preview)),glance(app));
}

/* What a manager checks every morning, one line each: how results are going, how
   the board and the fans feel, and who is not available for the next match. */
function glance(app) {
  const g=app.game, cs=g.myClubState(), row=g.save.table[g.club.id];
  const out=g.mySquad().filter(p=>p.available===false);
  const unread=g.save.inbox.filter(m=>!m.read).length;
  const pct=v=>Math.round((v ?? 0)*100)+'%';
  const cell=(label,value,extra,go)=>h(go?'button.glance-cell':'div.glance-cell',go?{onclick:go}:{},h('small',label),h('strong',value),extra);
  return h('section.hub-glance',{'aria-label':'Club at a glance'},
    cell('Position · form',row?.p ? ordinal(positionOf(g.save.table,g.club.id)) : '—',formRun(row?.form || [])),
    cell('Board confidence',pct(cs.boardConfidence),meter(cs.boardConfidence ?? 0),()=>app.go('board')),
    cell('Fans',pct(cs.fanConfidence),meter(cs.fanConfidence ?? 0)),
    cell('Unavailable',String(out.length),h('span.dim',out.slice(0,2).map(p=>p.name).join(', ') || 'Full squad'),()=>app.go('squad')),
    cell('Unread messages',String(unread),null,()=>app.go('inbox')));
}

export function renderBriefing(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const row = g.save.table[me];
  const cs = g.myClubState();
  const next = g.nextFixture();
  const [c1] = g.club.colours || ['#16243a'];

  const hero = h('div.hero', { style: { '--hero-a': c1 } },
    h('div.hero-in',
      crest(g.club, 74),
      h('div',
        h('h2', g.club.name),
        h('div.sub', `${g.league.name} · ${g.seasonLabel} · `
          + `${fmtDate(g.startYear, g.day)}`),
        managerIdentity(g)),
      h('div.hero-stats',
        h('div.hero-stat', h('label', 'Played'), h('b', String(row?.p ?? 0))),
        h('div.hero-stat', h('label', 'Points'), h('b', String(row?.pts ?? 0))),
        h('div.hero-stat', h('label', 'Position'),
          h('b', row?.p ? ordinal(positionOf(g.save.table, me)) : '—')),
        h('div.hero-stat', h('label', 'Form'), formRun(row?.form || [])))));

  const squad = g.mySquad();
  const wageBill = g.wageBill();
  const injured = squad.filter((p) => p.live?.injury).length;
  const daysToMatch = next ? Math.max(0, next.day - g.day) : null;

  return h('div',
    hero,
    g.save.warned ? h('section.career-moment.warning',icon('board',42), h('div',h('small','Board intervention'),h('h2','Results must improve'),h('p',g.myClubState().objective.text)),
      h('button.btn',{onclick:() => app.go('board')},'Meet the board')) : null,
    g.save.trophies.at(-1)?.season === g.seasonLabel ? h('section.career-moment',crest(g.club,52),h('div',h('small','Trophy cabinet'),h('h2',g.save.trophies.at(-1).name+' winners'))) : null,
    h('div.hub-matchlead', nextFixtureCard(app,next), h('div.hub-diary',
      h('h3','Fixture diary'), [...g.calendar.days.keys()].sort((a,b) => a-b).filter((d) => d > (next?.day ?? g.day))
        .map((d) => ({d,f:g.fixtureOn(d)})).filter((x) => x.f).slice(0,3)
        .map(({d,f}) => {const home=f.home===me, opp=g.data.clubById.get(home?f.away:f.home);
          return h('p',crest(opp,26),h('span',h('b',opp.name+' · '+(home?'H':'A')),h('small',fmtDate(g.startYear,d,'short')+' · '+f.competition)));}),
      latestReportButton(app))),
    managerFocus(app, next, injured),
    statStrip(
      ['Transfer budget', money(cs.budget), cs.budget <= 0 ? 'var(--red)' : 'var(--good)'],
      ['Wage bill', wage(wageBill), wageBill > cs.wageBudget ? 'var(--red)' : null,
        `of ${wage(cs.wageBudget)}`],
      ['Squad', String(squad.length), null,
        injured ? `${injured} injured` : 'all fit'],
      ['Board confidence', `${Math.round((cs.boardConfidence ?? 0.6) * 100)}%`,
        (cs.boardConfidence ?? 0.6) < 0.4 ? 'var(--red)'
          : (cs.boardConfidence ?? 0.6) < 0.6 ? 'var(--amber)' : 'var(--good)'],
      ['Next match', daysToMatch == null ? '—'
        : daysToMatch === 0 ? 'Today' : `${daysToMatch}d`, null,
        next ? fmtDate(g.startYear, next.day, 'short') : 'season over']),
    h('div.grid.g-main',
      h('div.grid',
        miniTable(app),
        squadWatch(app)),
      h('div.grid',
        objectiveCard(app),
        newsCard(app),
        topPerformers(app))));
}

/** The hub opens on decisions, not accounting.  Each tile is a real route into
 * the system it describes, so this is a manager's launch strip rather than a
 * second set of decorative KPIs. */
function managerFocus(app, next, injured) {
  const g = app.game;
  const unread = g.save.inbox.filter((m) => !m.read).length;
  const talks = g.save.negotiations.filter((n) => n.stage !== 'done' && n.stage !== 'dead').length
    + g.save.offersIn.length + (g.save.loanOffersIn || []).length;
  const issues = g.lineupIssues();
  const blockers = issues.filter((i) => i.kind === 'bad');
  const jump = next && next.day > g.day
    ? `${Math.max(1, next.day - g.day)} day${next.day - g.day === 1 ? '' : 's'}` : 'today';

  const item = (tone, ic, kicker, title, note, action, screen) => h(`button.focus-card.${tone}`, {
    'aria-label':action,title:note,onclick: () => {
      if (screen === 'squad') app.squadView = { ...(app.squadView || {}), tab: 'pitch' };
      app.go(screen);
    },
  }, h('span.focus-icon', icon(ic, 20)), h('span.focus-copy',
    h('i', kicker), h('b', title), h('small', note)), h('span.focus-go', icon('next', 17)));

  const requests=g.save.inbox.filter(m=>replyOptions(g,m).length);
  return h('section.manager-focus',
    h('div.focus-title', h('span', 'Manager Central'), h('button.decision-count',{onclick:()=>{app.inboxSel=requests[0]?.id;app.inboxFilter='all';app.go('inbox');}},'Next decisions ',h('b',String(requests.length)))),
    requests.slice(0,1).map(m=>h('div.urgent-decision',icon('mail'),h('strong',m.title),replyOptions(g,m).map(([id,label])=>h('button.btn.sm',{onclick:()=>{if(!reply(g,m,id))toast('The club cannot complete this decision on those terms.','warn');app.autosave();app.refresh();}},label)))),
    h('div.focus-row',
      item(blockers.length ? 'urgent' : 'ready', 'tactics', 'Match preparation',
        next ? `${next.competition} · ${jump}` : 'Season complete',
        blockers.length ? `${blockers.length} selection issue${blockers.length === 1 ? '' : 's'} to resolve`
          : issues.length ? `${issues.length} tactical note${issues.length === 1 ? '' : 's'} to review`
          : injured ? `${injured} unavailable · check your XI` : 'Your matchday squad is ready',
        'Manage team', 'squad'),
      item(talks ? 'live' : 'quiet', 'transfer', 'Recruitment',
        talks ? `${talks} active conversation${talks === 1 ? '' : 's'}` : 'Scouting centre',
        talks ? 'Offers or negotiations need a decision' : 'Review targets and squad needs',
        'Open transfers', 'market'),
      item(unread ? 'live' : 'quiet', 'inbox', 'Club communications',
        unread ? `${unread} unread message${unread === 1 ? '' : 's'}` : 'Inbox clear',
        unread ? 'Board and staff updates are waiting' : 'No new actions from club staff',
        'Read inbox', 'inbox')));
}

/* --------------------------------------------------------------- cards */

function nextFixtureCard(app, next) {
  const g = app.game;
  if (!next) {
    return panel('Next fixture', h('div.empty', 'No fixtures left this season.'));
  }
  const me = g.save.manager.clubId;
  const home = g.data.clubById.get(next.home);
  const away = g.data.clubById.get(next.away);
  const isHome = next.home === me;
  const opp = isHome ? away : home;
  const oppRow = g.save.table[opp?.id];

  const h2h = g.save.results.filter((r) =>
    (r.homeId === me && r.awayId === opp?.id) || (r.awayId === me && r.homeId === opp?.id))
    .slice(-3);

  return panel('Next fixture',
    h('div.nextfix',
      crest(home, 38), h('div.who', home?.name),
      h('div.vs', 'V'),
      h('div.who', away?.name), crest(away, 38),
      h('div.grow', { style: { flex: 1 } }),
      h('div', { style: { textAlign: 'right' } },
        h('div.num', { style: { fontSize: '17px' } }, fmtDate(g.startYear, next.day, 'day')),
        h('div.tiny.muted', next.competition))),
    h('div.panel-body', { style: { borderTop: '1px solid var(--line-soft)' } },
      h('div', { style: { display: 'flex', gap: '26px', alignItems: 'center' } },
        h('div', h('div.tiny.muted.up', 'Venue'),
          h('div.num', isHome ? 'Home' : 'Away')),
        h('div', h('div.tiny.muted.up', 'Their form'), formRun(oppRow?.form || [])),
        h('div', h('div.tiny.muted.up', 'Their position'),
          h('div.num', oppRow?.p ? ordinal(positionOf(g.save.table, opp.id)) : '—')),
        h('div', h('div.tiny.muted.up', 'Opposition base rating'),
          h('div.num', String(Math.round(opp?.ovr ?? 0)))),
        h('div.grow', { style: { flex: 1 } }),
        h('button.btn', { onclick: () => {
          app.squadView = { ...(app.squadView || {}), tab: 'pitch' };
          app.go('squad');
        } }, icon('tactics'), 'Set up the side')),
      h2h.length ? h('div.tiny.muted', { style: { marginTop: '10px' } },
        'Recent meetings: ' + h2h.map((r) =>
          `${r.hg}–${r.ag}`).join(', ')) : null));
}

function miniTable(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const all = standings(g.save.table);
  if (!all.some(r=>r.p)) {
    const ordered=all.map(r=>g.data.clubById.get(r.clubId)).sort((a,b)=>b.ovr-a.ovr || a.name.localeCompare(b.name));
    return panel('Pre-season predictions',h('div.panel-body',h('p.tiny.dim','Ranked by the edition’s base club ratings.'),
      ordered.slice(0,6).map((club,i)=>h('div.forecast-row',i+1,crest(club,22),h('b',club.name),h('span',club.ovr+' OVR')))));
  }
  const myIdx = all.findIndex((r) => r.clubId === me);
  // A window around our own position — what a manager actually looks at.
  const from = Math.max(0, Math.min(myIdx - 2, all.length - 6));
  const slice = all.slice(from, from + 6);

  return panel('Where we stand',
    h('table.tbl',
      h('thead', h('tr',
        h('th', { style: { width: '34px' } }, '#'),
        h('th', 'Club'),
        h('th.right', { style: { width: '40px' } }, 'P'),
        h('th.right', { style: { width: '46px' } }, 'GD'),
        h('th.right', { style: { width: '44px' } }, 'Pts'),
        h('th', { style: { width: '118px' } }, 'Form'))),
      h('tbody', slice.map((r, i) => {
        const c = g.data.clubById.get(r.clubId);
        return h(`tr.click${r.clubId === me ? '.me' : ''}`,
          { onclick: () => app.go('table') },
          h('td.num', String(from + i + 1)),
          h('td', h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
            crest(c, 20), c?.name)),
          h('td.right.num', String(r.p)),
          h('td.right.num', (r.gf - r.ga > 0 ? '+' : '') + (r.gf - r.ga)),
          h('td.right.num', String(r.pts)),
          h('td', formRun(r.form, 5)));
      }))));
}

function squadWatch(app) {
  const g = app.game;
  const squad = g.mySquad();
  const injured = squad.filter((p) => p.live?.injury);
  const banned = squad.filter((p) => p.live?.bannedMatches > 0);
  const tired = squad.filter((p) => !p.live?.injury && (p.live?.fitness ?? 1) < 0.75);
  const expiring = squad.filter((p) => p.live?.contract.years <= 1);

  const group = (title, list, render) => list.length ? h('div', { style: { marginBottom: '12px' } },
    h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, `${title} (${list.length})`),
    h('div', { style: { display: 'grid', gap: '4px' } },
      list.slice(0, 4).map(render))) : null;

  const line = (p, right) => h('button.watch-player', {
    style: { display: 'flex', alignItems: 'center', gap: '9px', cursor: 'pointer' },
    onclick: () => openPlayer(app, p.id),
  }, portrait(p, 26, g.data), ovrPill(p.ovr),
     h('span', { style: { flex: 1, fontSize: '13px' } }, p.name), right);

  const body = [
    group('Injured', injured, (p) =>
      line(p, h('span.chip.bad', `${p.live.injury.days}d · ${p.live.injury.name}`))),
    group('Suspended', banned, (p) =>
      line(p, h('span.chip.warn', `${p.live.bannedMatches} match${p.live.bannedMatches > 1 ? 'es' : ''}`))),
    group('Low physical condition', tired, (p) =>
      line(p, meter(p.live.fitness))),
    group('Contract running down', expiring, (p) =>
      line(p, h('span.chip.warn', `${p.live.contract.years}y left`))),
  ].filter(Boolean);

  return panel('Squad watch',
    h('div.panel-body', body.length ? body
      : h('div.muted', { style: { padding: '8px 0' } },
          'No injuries, no suspensions, everyone fit. Enjoy it while it lasts.')));
}

function objectiveCard(app) {
  const g = app.game;
  const cs = g.myClubState();
  const obj = cs.objective;
  const pos = positionOf(g.save.table, g.save.manager.clubId);
  const onTrack = g.save.table[g.save.manager.clubId]?.p ? pos <= obj.position : true;

  const bar = (label, v, colour) => h('div', { style: { marginBottom: '10px' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px',
                        marginBottom: '4px' } },
      h('span.dim', label), h('span.num', `${Math.round(v * 100)}%`)),
    h('div.meter', { style: { height: '6px' } },
      h('i', { style: { width: `${v * 100}%`, background: colour } })));

  return panel('The board',
    h('div.panel-body',
      h('div', { style: { marginBottom: '14px' } },
        h('div.tiny.muted.up', 'Season objective'),
        h('div', { style: { fontFamily: 'var(--fd)', fontSize: '18px', marginTop: '2px' } },
          obj.text[0].toUpperCase() + obj.text.slice(1)),
        h('div', { style: { marginTop: '6px' } },
          g.save.table[g.save.manager.clubId]?.p
            ? h(`span.chip.${onTrack ? 'good' : 'warn'}`,
                onTrack ? 'On track' : 'Behind target')
            : h('span.chip', 'Season not started'))),
      bar(confidenceLabel(g,'Board confidence','boardChange'), cs.boardConfidence,
          cs.boardConfidence > 0.5 ? 'var(--good)' : cs.boardConfidence > 0.25 ? 'var(--amber)' : 'var(--red)'),
      bar(confidenceLabel(g,'Fan confidence','fanChange'), cs.fanConfidence,
          cs.fanConfidence > 0.5 ? 'var(--good)' : 'var(--amber)'),
      h('div', { style: { display: 'flex', gap: '18px', marginTop: '14px' } },
        h('div', h('div.tiny.muted.up', 'Transfer budget'), h('div.num', money(cs.budget))),
        h('div', h('div.tiny.muted.up', 'Balance'), h('div.num', money(cs.balance))))));
}

function newsCard(app) {
  const g = app.game;
  const items = g.save.inbox.slice(0, 5);
  const ICONS = { board: 'board', transfer: 'transfer', injury: 'injury',
                  result: 'ball', training: 'train', development: 'train', news: 'doc' };
  return panel(h('span', 'Latest news'),
    items.length ? h('div', items.map((m) => h(`div.mail${m.read ? '' : '.unread'}`,
      { onclick: () => { m.read = true; app.go('inbox'); } },
      h(`div.mail-ic.${m.kind}`, icon(ICONS[m.kind] || 'doc')),
      h('div.mail-b', h('b', m.title),
        h('p', m.body.length > 110 ? m.body.slice(0, 110) + '…' : m.body),
        h('div.when', fmtDate(g.startYear, m.day, 'short'))))))
      : h('div.empty', 'Nothing in the inbox.'));
}

function topPerformers(app) {
  const g = app.game;
  const squad = g.mySquad()
    .filter((p) => p.live?.season.apps >= 1)
    .sort((a, b) => avgRating(b.live.season) - avgRating(a.live.season))
    .slice(0, 5);

  return panel('Form players',
    squad.length ? h('table.tbl',
      h('thead', h('tr', h('th', 'Player'), h('th.right', 'Apps'),
        h('th.right', 'G'), h('th.right', 'A'), h('th.right', 'Avg'))),
      h('tbody', squad.map((p) => h('tr.click', { onclick: () => openPlayer(app, p.id) },
        h('td', h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          portrait(p, 24, g.data), p.name)),
        h('td.right.num', String(p.live.season.apps)),
        h('td.right.num', String(p.live.season.goals)),
        h('td.right.num', String(p.live.season.assists)),
        h('td.right', h('span.ovr.' + ratingClass(avgRating(p.live.season)),
          avgRating(p.live.season).toFixed(1)))))))
      : h('div.empty', 'No matches played yet.'));
}

const ratingClass = (r) => r >= 7.6 ? 'e' : r >= 7.1 ? 'a' : r >= 6.6 ? 'b' : r >= 6.1 ? 'c' : 'd';

function confidenceLabel(g,label,key) {
  const n=g.save.lastMatchReport?.aftermath?.[key];
  return n==null?label:label+' · '+(n>0?'+':'')+n+' pp last match';
}

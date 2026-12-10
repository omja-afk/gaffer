import { venueBand } from './venue.js';
import { h, icon } from '../../core/dom.js';
import { modal, closeModal, crest } from '../components.js';

export function tacticalBreakdown(report,home,away) {
  const stats=report.stats;
  if(stats?.home.throughBalls==null || stats?.away.throughBalls==null)return null;
  const measures={throughBalls:'Through balls attempted',crosses:'Crosses attempted',
    recycled:'Attacks recycled',breaks:'Breakaways',longShots:'Shots from distance',offside:'Offsides'};
  return h('details.report-highlights',h('summary','Tactical breakdown'),
    h('table.tactical-facts',h('thead',h('tr',h('th',home.name),h('th','Match total'),h('th',away.name))),
      h('tbody',Object.entries(measures).map(([key,label])=>
        h('tr',h('td',stats.home[key]),h('th',{scope:'row'},label),h('td',stats.away[key]))))));
}

export function matchConsequences(r) {
  const a = r?.aftermath;
  if (!a) return null;
  return h('div.panel-body', h('h3','Dressing room'),
    r.decider ? h('p',(r.neutral ? 'Final' : r.decider.single ? 'Knockout tie '+r.homeGoals+'–'+r.awayGoals : 'Aggregate '+(r.homeGoals+r.decider.home)+'–'+(r.awayGoals+r.decider.away))+(r.extraTime?' · After extra time':'')+(r.shootout?' · Penalties '+r.shootout.join('–'):'')+(r.decider.awayGoals && r.homeGoals+r.decider.home===r.awayGoals+r.decider.away && !r.shootout?' · Away goals':'')+(r.qualifier?' · '+r.qualifier+(r.neutral?' win the final':' advance'):'')) : null,
    h('div.consequence-grid',[
      ['tactics','Shape',a.formation+' · '+a.mentality],
      ['board','Board impact',(a.boardChange>0?'+':'')+a.boardChange+' pp'],
      ['injury','Medical report',a.injuries.join(', ') || 'No new injuries'],
      ['squad','Below 72% physical condition',a.tired.join(', ') || 'All above threshold']
    ].map(([symbol,label,value])=>h('div',icon(symbol,20),h('small',label),h('b',value)))));

}
export function latestReportButton(app) {
  const g = app.game, r = g.save.lastMatchReport;
  if (!r) return null;
  const home = g.data.clubById.get(r.homeId), away = g.data.clubById.get(r.awayId);
  return h('button.btn', {onclick: () => modal({title:'Match report',size:'wide',
    body:h('div',h('div.venue-band',crest(home,36),h('b',`${home.name} ${r.homeGoals}–${r.awayGoals} ${away.name}`),crest(away,36)),
      h('p',r.competition+' · '+r.season), venueBand(g,r),
      h('p',`Shots ${r.stats.home.shots}–${r.stats.away.shots} · Possession ${r.stats.home.possession}%–${r.stats.away.possession}%`),
      h('p','Player of the match · '+(g.base(r.motm?.id)?.name || '—')),
      tacticalBreakdown(r,home,away), matchConsequences(r),
      r.events.filter((e) => ['goal','sub','injury','card-r','extra-time','shootout'].includes(e.type)).map((e) => h('p', `${e.minute}′ · ${e.text}`)),
      h('div.grid.g2',['home','away'].map((side) => h('div',h('h3',side === 'home' ? home.name : away.name),
        r.players[side].map((p) => h('p',`${g.base(p.id)?.name} · ${p.rating.toFixed(1)} · ${p.minutes}′`)))))),
    actions:[h('button.btn',{onclick:closeModal},'Close report')]})}, 'Last match report');
}

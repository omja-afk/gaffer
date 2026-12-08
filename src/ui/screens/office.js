import { h } from '../../core/dom.js';
import { money, wage, ordinal } from '../../core/fmt.js';
import { crest, toast, closeModal, modal } from '../components.js';
import { managerFigure, appearanceEditor } from '../manager.js';
import { momentHistory } from './splash.js';
import { finances, history } from './board.js';
import { saveGame } from '../../game/save.js';

export function officeFrame(app,body) {
  const m=app.game.save.manager;
  return h('div.office-wrap',h('div.office-desk',body),
    h('aside.office-manager',managerFigure(m,true),h('div',h('b',m.name),h('small',app.game.club.name))));
}

export function budgetOverview(app) {
  const g=app.game,s=g.save,cs=g.myClubState(),ledger=s.finance;
  const offset=ledger.seasonStart ?? (s.seasonNo===0 || !ledger.spend.length ? 0 : null);
  const spent=offset==null ? null : ledger.spend.slice(offset).reduce((sum,x)=>sum+x.amount,0);
  const total=spent==null ? null : cs.budget+spent;
  const share=total>0 ? Math.max(0,Math.min(1,cs.budget/total)) : 0;
  const figure=(label,value,small,secondary)=>h('div.budget-stat',h('small',label),h('strong',value),
    h('span',small),h('b',secondary));
  return h('div',h('section.budget-panel',h('header',h('small',s.manager.name+' · '+g.seasonLabel),h('h1','Budget Overview')),
    h('div.budget-body',figure('Current budget',money(cs.budget),'Weekly wage budget',wage(cs.wageBudget)),
      h('div.budget-ring',{style:{'--share':Math.round(share*360)+'deg'}},h('div',
        h('small',total==null?'Club balance':'Total budget'),h('b',money(total ?? cs.balance)),h('span',g.seasonLabel))),
      figure('Spent this season',spent==null?'Unrecorded':money(spent),'Weekly wage bill',wage(g.wageBill())))),
    h('details.office-books',h('summary','Club accounts and transactions'),finances(app,cs)));
}

export function managerProfile(app) {
  const g=app.game,m=g.save.manager;
  function persist(){const result=saveGame(g);if(!result.ok)toast(result.error,'bad');app.refresh();}
  return h('section.profile-office',h('small',g.club.name),h('h1','Manager Profile'),
    appearanceEditor(m,persist),h('h2',m.name),h('p.dim',[m.nation,m.philosophy,m.style].filter(Boolean).join(' · ')));
}

export function myCareer(app) {
  const g=app.game,m=g.save.manager;
  return h('section.office-career',h('h1','My Career'),h('p',m.name+' · '+g.club.name),
    (m.spells || []).map(x=>h('p.dim',x.name+' · '+x.to+' · '+x.record.w+' wins in '+x.record.p+' matches')),
    history(app),h('h2','Career moments'),momentHistory(app));
}

export function browseJobs(app) {
  const g=app.game,s=g.save;
  const openings=g.jobOpenings();
  return h('section.job-office',h('h1','Browse Jobs'),h('p.dim',s.seasonReview?'Season review · appointments for next season':'Clubs review their manager after the final league standings.'),
    openings.length ? openings.map(x=>h('div.job-row',crest(x.club,42),h('div',h('strong',x.club.name),
      h('small','Finished '+ordinal(x.position)+' · board target '+ordinal(x.target))),h('button.btn',{onclick:()=>{
        modal({title:'Accept the '+x.club.name+' job?',body:h('p','Your current spell ends at the season break. You will take charge of their squad and finances for the new season.'),actions:[
          h('button.btn',{onclick:closeModal},'Stay here'),h('button.btn.pri',{onclick:()=>{if(!g.takeJob(x.club.id))return;closeModal();app.go('hub');}},'Accept appointment')]});
      }},'View offer'))) : h('p','No vacancies announced.'),
    h('h2','Clubs in your division'),h('div.division-jobs',s.leagueClubs.filter(id=>id!==s.manager.clubId).map(id=>{
      const c=g.data.clubById.get(id);return h('div',crest(c,24),h('span',c.name),h('b',s.table[id]?.pts+' pts'));
    })));
}

export const sections = [
  ['Touchline', [['hub','Overview'],['table','Standings'],['fixtures','Fixtures & results'],['stats','Statistics'],['briefing','Briefing'],['inbox','Inbox']]],
  ['Team Room', [['squad','Team Management','pitch'],['squad','Squad Hub','hub'],['tactics','Tactics'],['squad','Training','training'],['academy','Academy']]],
  ['Recruitment', [['market','Search players','search'],['market','Free agents','free'],['market','Loan market','loans'],['market','Shortlist','shortlist'],['market','Offers in','offers'],['market','Negotiations','talks'],['market','Contracts','contracts'],['transfersHistory','Transfer history']]],
  ['Clubhouse', [['finances','Finances'],['calendar','Calendar'],['career','My Career'],['jobs','Browse Jobs'],['board','Board Objectives']]],
  ['Identity', [['manager','Manager Profile'],['club','Club Information'],['settings','Career Settings']]]
];

export function currentSection(app) {
  const route=app.screen==='prematch'?'hub':app.screen==='negotiate'?'market':app.screen;
  return sections.find(([,items])=>items.some(([id])=>id===route)) || sections[0];
}

export function sectionItem(app, item) {
  const [screen,,tab]=item;
  if(screen==='squad') app.squadView={...app.squadView,tab};
  if(screen==='market') app.marketTab=tab;
  app.go(screen);
}

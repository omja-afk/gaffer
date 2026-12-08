// Snapshots survive transfers, birthdays, retirement and season rollover.
export function recordMoment(g, type, facts = {}) {
  const s = g.save;
  const journal = s.moments ||= [];
  journal.push({ id: (journal.at(-1)?.id || 0) + 1, type, clubId: s.manager.clubId,
    season: g.seasonLabel, day: s.day, year: g.startYear,
    manager: { name: s.manager.name, face: s.manager.face ?? 0, avatar: s.manager.avatar || 'Tracksuit' }, ...facts });
}

export function creditAppearance(g, ps, line, competition) {
  if (!line.minutes) return;
  const all = ps.clubService ||= {};
  const record = all[ps.clubId] ||= {apps:0, goals:0, assists:0, seasons:[], trophies:[]};
  if(record.competitionSeason!==g.seasonLabel) {
    record.competitionSeason=g.seasonLabel;
    record.competitions=[];
  }
  if(!record.competitions.includes(competition)) record.competitions.push(competition);
  record.apps++;
  record.goals += line.goals || 0;
  record.assists += line.assists || 0;
  if (!record.seasons.includes(g.seasonLabel)) record.seasons.push(g.seasonLabel);
}

export function wonTrophy(g, name) {
  const s = g.save;
  s.trophies.push({name, season:g.seasonLabel, clubId:s.manager.clubId});
  for (const id of s.rosters[s.manager.clubId] || []) {
    const stats = s.states[id]?.clubService?.[s.manager.clubId];
    if (stats?.competitionSeason===g.seasonLabel && stats.competitions.some(c=>c===name || c?.startsWith(name+' · '))) stats.trophies.push(name+' · '+g.seasonLabel);
  }
  recordMoment(g,'trophy',{title:name});
}

// Numbers identify registrations in this career. Reserve existing numbers before allocating vacancies.
export function registerShirts(g,newcomer) {
  const s=g.save, club=s.manager.clubId, roster=s.rosters[club] || [];
  const ids=[...new Set([...s.tactics.lineup,...s.tactics.bench,...roster])].filter(id=>roster.includes(id) && id!==newcomer);
  if(newcomer && roster.includes(newcomer)) ids.push(newcomer);
  const taken=new Set(), unnumbered=[];
  for(const id of ids){
    const ps=g.state(id);
    if(!ps)continue;
    if(ps.shirtClub===club && ps.shirtNumber>0 && !taken.has(ps.shirtNumber))taken.add(ps.shirtNumber);
    else unnumbered.push(id);
  }
  const preferred={GK:1,RB:2,LB:3,CB:4,CDM:6,CM:8,CAM:10,ST:9,RW:7,LW:11};
  for(const id of unnumbered){
    const ps=g.state(id);
    let number=preferred[g.base(id)?.pos] || 12;
    while(taken.has(number))number++;
    ps.shirtClub=club;ps.shirtNumber=number;taken.add(number);
  }
}

export function transferMoment(g, id, from, to, fee, deal, years) {
  const s = g.save, p = g.player(id), incoming = to === s.manager.clubId;
  const service = p.live.clubService?.[from];
  let importance = 'Transfer complete';
  if(incoming) {
    const previous = s.recordSigning?.fee || 0;
    const firstTeam=g.mySquad().map(x=>x.ovr).sort((a,b)=>b-a)[5] ?? Infinity;
    importance = p.ovr >= firstTeam ? 'First-team signing' : 'New signing';
    if(fee > previous && deal !== 'Loan') {
      s.recordSigning = {id,fee,season:g.seasonLabel};
      if(previous > 0) importance='Career record signing';
    }
  } else if(deal !== 'Loan') {
    if(service?.apps >= 200 && service.seasons.length >= 5) importance = 'Club legend farewell';
    else if(s.tactics.captain === id) importance = 'Captain’s farewell';
    else if(service?.seasons.length >= 4) importance = 'Long-serving player farewell';
    else if(s.tactics.lineup.includes(id)) importance = 'First-team departure';
    else importance = 'Player departure';
  }
  if(deal === 'Loan') importance = incoming ? 'Loan signing' : 'Loan departure';
  if(incoming && deal!=='Loan-back')registerShirts(g,id);
  recordMoment(g,incoming?'signing':'departure',{from,to,fee,deal,years:years ?? null,importance,
    player:{id,name:p.name,fullName:p.fullName,nat:p.nat,pos:p.pos,age:p.age,ovr:p.ovr,pot:p.pot,youth:!!p.youth},
    number: incoming && deal !== 'Loan-back' ? p.live.shirtNumber : null,
    service: !incoming && service ? structuredClone(service) : null});
}

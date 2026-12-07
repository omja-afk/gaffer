// Summer access is awarded once, from the season that just ended. Keep the
// original sporting results separate from the draw, which consumes the slots.
import { makeRng, shuffle } from '../core/rng.js';
import { standings } from './season.js';

const editions = new WeakMap();
const strength = (data, club) => data.clubById.get(club)?.ovr ?? 66;
export function accessModel(data) {
  if (editions.has(data)) return editions.get(data);
  const archive=data.europe, q=archive.qualifying;
  const slots=[], nation={}, pool={};
  function enter(ref, cup, stage, path) {
    if (!archive.teams[ref]) return;
    slots.push({key:ref, cup, stage, path, nation:archive.teams[ref].nation});
  }
  for (const [cup, rounds] of Object.entries(q.rounds)) {
    rounds.forEach((round,stage)=>round.forEach(t=>{
      enter(t.home,cup,stage,t.path); enter(t.away,cup,stage,t.path);
    }));
    for (const ref of Object.values(q.main[cup])) enter(ref,cup,4,'Direct');
  }
  for (const {key,nation:association} of slots) {
    nation[key]=association;
    (pool[association] ||= []).push(key);
  }
  // Only a top domestic division supplies places by league position. A
  // cross-border cup representative keeps its actual entering association.
  const leagues={};
  for (const [association, clubs] of Object.entries(pool)) {
    if (association==='LIE') continue;
    const votes=new Map();
    for (const id of clubs) {
      const league=data.clubById.get(id)?.leagueId;
      if (league && data.leagueById.get(league)?.playable) votes.set(league,(votes.get(league)||0)+1);
    }
    const best=[...votes].sort((a,b)=>b[1]-a[1])[0]?.[0];
    if (best) leagues[association]=best;
  }
  for (const [association,league] of Object.entries(leagues)) {
    for (const id of data.leagueById.get(league).clubs) {
      if (nation[id] && nation[id]!==association) continue;
      nation[id]=association;
      if (!pool[association].includes(id)) pool[association].push(id);
    }
  }
  const order=[...q.accessOrder,...Object.keys(pool).filter(n=>!q.accessOrder.includes(n))].filter(n=>pool[n]);
  const model={slots,nation,pool,leagues,order};
  editions.set(data,model);
  return model;
}

function foreignSeason(data,clubs,rng) {
  // Background domestic competition is a score-level double round robin.
  const rows=Object.fromEntries(clubs.map(id=>[id,{id,pts:0,gd:0,gf:0}]));
  const goals=(mean)=>{let n=0, p=rng();while(p>Math.exp(-mean)){n++;p*=rng();}return n;};
  for (const home of clubs) for (const away of clubs) {
    if(home===away)continue;
    const gap=(strength(data,home)-strength(data,away))*.045;
    const h=goals(Math.max(.2,1.52+gap)),a=goals(Math.max(.2,1.17-gap));
    rows[home].pts+=h>a?3:h===a?1:0; rows[away].pts+=a>h?3:h===a?1:0;
    rows[home].gd+=h-a;rows[away].gd+=a-h;rows[home].gf+=h;rows[away].gf+=a;
  }
  let cup=shuffle(rng,clubs);
  while(cup.length>1) {
    const next=[];
    for(let i=0;i<cup.length;i+=2) {
      const a=cup[i],b=cup[i+1];
      if(!b){next.push(a);continue;}
      const x=goals(Math.max(.25,1.35+(strength(data,a)-strength(data,b))*.05)),y=goals(1.35);
      next.push((x>y || (x===y && rng()<.5))?a:b);
    }
    cup=next;
  }
  return {order:Object.values(rows).sort((a,b)=>b.pts-a.pts || b.gd-a.gd || b.gf-a.gf || a.id.localeCompare(b.id)).map(r=>r.id),cup:cup[0]};
}

const sum = values => values.reduce((s,v)=>s+v,0);
const tier = {champions:0,europa:1,conference:2};
const priority = (a,b) => tier[a.cup]-tier[b.cup] || b.stage-a.stage ||
  Number(b.path==='Champions path')-Number(a.path==='Champions path') || a.key.localeCompare(b.key);

function europeanPoints(save,model) {
  const teams={}, clubPoints={};
  for (const cup of Object.values(save.cups).filter(c=>c.europe)) {
    for (const {round,ties} of cup.results) for(const t of ties) {
      if (!t.played) continue;
      const unit=round<0?.5:1;
      for(const [club,gf,ga] of [[t.home,t.homeGoals,t.awayGoals],[t.away,t.awayGoals,t.homeGoals]]) {
        const n=model.nation[club];if (!n) continue;
        (teams[n] ||= new Set()).add(club);
        clubPoints[club]=(clubPoints[club]||0)+unit*(gf>ga?2:gf===ga?1:0);
      }
    }
    if (!cup.winner) continue;
    const phase=Object.values(cup.table);
    if(cup.classic) {
      if(cup.id==='champions') for(const r of phase) clubPoints[r.clubId]=(clubPoints[r.clubId]||0)+4;
    } else {
      const ranks=cup.finalOrder || [];
      const base=cup.id==='champions'?6:0;
      for(const [i,club] of ranks.entries()) {
        const bonus=cup.id==='conference' ? (i<8?4-i*.25:i<24?2-(i-8)*.125:0) : Math.max(0,(24-i)*.25);
        clubPoints[club]=(clubPoints[club]||0)+base+bonus;
      }
    }
    for(const {round,ties} of cup.results) {
      const name=cup.roundNames[round] || '';
      const count=name==='Final' || /^(Round of 16|Quarter-finals|Semi-finals) · First leg$/.test(name);
      if(!count || (cup.classic && cup.id==='europa' && name.startsWith('Round of 16')))continue;
      const bonus=cup.classic ? (cup.id==='champions' && name.startsWith('Round of 16')?5:1) : [1.5,1,.5][tier[cup.id]];
      for(const t of ties)for(const id of [t.home,t.away])clubPoints[id]=(clubPoints[id]||0)+bonus;
    }
  }
  const season=Object.fromEntries(Object.entries(teams).map(([n,ids])=>[n,Math.floor(1000*sum([...ids].map(id=>clubPoints[id]||0))/ids.size)/1000]));
  return {season,clubPoints};
}

export function nextAccess(game) {
  const {data,save}=game, model=accessModel(data), classic=data.id==='fifa18';
  const rng=makeRng((save.seed ^ Math.imul(save.seasonNo+1,0x45d9f3b))>>>0);
  const domestic={};
  for(const [n,clubs] of Object.entries(model.pool)) {
    domestic[n]=foreignSeason(data,clubs,rng);
    if(model.leagues[n]===save.leagueId) {
      const table=standings(save.table).map(r=>r.clubId).filter(id=>model.nation[id]===n);
      domestic[n].order=[...table,...domestic[n].order.filter(id=>!table.includes(id))];
      if(model.nation[save.cups.domestic.winner]===n)domestic[n].cup=save.cups.domestic.winner;
    }
  }
  const {season,clubPoints:currentPoints}=europeanPoints(save,model);
  const clubHistory=[...(save.europeAccess?.clubHistory || []),currentPoints].slice(-5);
  // Only the opening five-year total is available for each club. Phase that
  // baseline out as the career fills its own five-year record.
  const clubPoints={};
  for(const id of Object.keys(model.nation))clubPoints[id]=(data.europe.teams[id]?.coefficient || 0)*(5-clubHistory.length)/5+
    sum(clubHistory.map(year=>year[id] || 0));
  const previous=save.europeAccess?.history || data.europe.qualifying.associationHistory;
  const history={}, totals={};
  for(const n of model.order) {
    const last=previous[n]||[];totals[n]=sum(last);
    history[n]=[...last,season[n]||0].slice(-5);
  }
  // Access uses the five years ending one season before the next campaign.
  // Performance spots use the season that has just finished.
  const ranked=model.order.filter(n=>n!=='LIE').sort((a,b)=>totals[b]-totals[a] || model.order.indexOf(a)-model.order.indexOf(b));
  const templates=model.order.filter(n=>n!=='LIE');
  const atRank=Object.fromEntries(templates.map((n,i)=>[n,ranked[i]]));atRank.LIE='LIE';
  const performance=ranked.slice().sort((a,b)=>(season[b]||0)-(season[a]||0) || totals[b]-totals[a]);
  const eps=classic?[]:performance.slice(0,2);
  const holders=Object.fromEntries(Object.entries(save.cups).filter(([,c])=>c.europe && c.winner).map(([k,c])=>[k,c.winner]));
  const earned={},used=new Set(), awards={};
  const slots=model.slots.map(s=>({...s,target:atRank[s.nation] || s.nation})).sort(priority);
  const specials=classic ? {champions:'fcbasel-swisss',europa:'manchesterunited-englis'} :
    {champions:'shakhtardonetsk-ukrayi',europa:'sportingcp-ligapo',conference:'crystalpalace-premie'};
  if(!classic) {
    slots.find(s=>s.key==='liverpool-premie').target=eps[0];
    slots.find(s=>s.key==='realbetis-laliga').target=eps[1];
    const epsKeys=['liverpool-premie','realbetis-laliga'];
    slots.sort((a,b)=>tier[a.cup]-tier[b.cup] || b.stage-a.stage ||
      Number(epsKeys.includes(a.key))-Number(epsKeys.includes(b.key)) || priority(a,b));
  }
  function award(slot,id,reason) {
    earned[slot.key]=id;used.add(id);
    awards[id]={cup:slot.cup,stage:slot.stage,path:slot.path,reason};
  }
  // Reserve the titleholder's place before league distribution. If the holder
  // already has a stronger natural berth, the vacant title slot is rebalanced.
  for(const [comp,key] of Object.entries(specials)) {
    const id=holders[comp],slot=slots.find(s=>s.key===key);if(!id || !slot || used.has(id))continue;
    const n=model.nation[id], natural=domestic[n]?.order.indexOf(id) ?? -1;
    const higher=slots.filter(s=>s.target===n && !Object.values(specials).includes(s.key) &&
      (tier[s.cup]<tier[slot.cup] || s.cup===slot.cup && s.stage>=slot.stage)).length;
    if(natural<0 || natural>=higher)award(slot,id,'European titleholder');
  }
  // A national cup winner takes its association's best secondary cup berth.
  // In Liechtenstein the cup is the sole domestic route.
  for(const slot of slots) {
    if(earned[slot.key])continue;
    const n=slot.target, league=domestic[n];
    const cupSlot=slots.find(s=>s.target===n && s.cup!=='champions' && !Object.values(specials).includes(s.key));
    let id=slot.key===cupSlot?.key && !used.has(league.cup)?league.cup:null;
    let reason=id?'Domestic cup winner':'League position';
    if(!id) id=league.order.find(c=>!used.has(c));
    if(!id) {
      // Associations whose complete domestic league is outside the database
      // can run out of licensed entrants after climbing the access list.
      const n2=[...ranked].sort((a,b)=>Math.abs(ranked.indexOf(a)-ranked.indexOf(n))-Math.abs(ranked.indexOf(b)-ranked.indexOf(n))).find(a=>domestic[a].order.some(c=>!used.has(c)));
      id=domestic[n2].order.find(c=>!used.has(c));reason='Access-list vacancy';
    }
    if(!classic && ['liverpool-premie','realbetis-laliga'].includes(slot.key))reason='European performance spot';
    award(slot,id,reason);
  }
  return {season:save.seasonNo+1,earned,awards,history,associationPoints:season,associationOrder:ranked,eps,domestic,holders,clubHistory,clubPoints};
}

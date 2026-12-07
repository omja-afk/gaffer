// A slot in the published qualifying draw is either a direct entrant or the
// winner/loser of a particular tie. Results in the career fill those slots.
import { leaguePhaseDraw } from './eurodraw.js';
import { shuffle } from '../core/rng.js';
import { accessModel } from './euroaccess.js';
import { buildEurope, decisiveMargin } from './europe.js';

const dayOf=(date,year)=>Math.round((Date.parse(date)-Date.UTC(year,6,1))/86400000);
const assigned=(state,ref)=>state.entries[ref] || state.resolved[ref];
const isReturn=round=>round%2!==0;

function pairOpponents(home,away,nations) {
  // Preserve an eligible published pairing. When career winners have changed
  // associations, an augmenting path finds a complete legal matching.
  const assignedAway=new Map();
  function place(i,seen) {
    const candidates=[i,...away.map((_,j)=>j).filter(j=>j!==i)];
    for(const j of candidates) {
      if(seen.has(j) || nations[away[j]]===nations[home[i]])continue;
      seen.add(j);
      if(!assignedAway.has(j) || place(assignedAway.get(j),seen)) {assignedAway.set(j,i);return true;}
    }
    return false;
  }
  for(let i=0;i<home.length;i++) if(!place(i,new Set()))return null;
  const opponents=[];for(const [j,i] of assignedAway)opponents[i]=away[j];
  return opponents;
}

export function startQualifying(game,rng) {
  const {save,data}=game,model=accessModel(data),archive=data.europe.qualifying;
  const entries=save.europeAccess?.earned || Object.fromEntries(model.slots.map(s=>[s.key,s.key]));
  save.qualifiers={entries,resolved:{}};
  const shift=save.seasonNo ? (new Date(Date.UTC(data.startYear,6,1)).getUTCDay()-new Date(Date.UTC(game.startYear,6,1)).getUTCDay()+10)%7-3 : 0;
  for(const [id,rounds] of Object.entries(archive.rounds)) {
    const source=data.europe.competitions[id];
    const shell=buildEurope(data,{id,source,name:{champions:'Champions League',europa:'Europa League',conference:'Conference League'}[id],swap:new Map()},rng,save.seasonNo);
    const registrations=model.slots.filter(s=>s.cup===id);
    const direct=registrations.filter(s=>s.stage===4).map(s=>entries[s.key]);
    shell.qualDates=rounds.flatMap(rd=>[0,1].map(leg=>[...new Set(rd.map(t=>dayOf(t.dates[leg],data.startYear)+shift))].sort((a,b)=>a-b)));
    Object.assign(shell,{round:-8,table:{},groups:{},ties:[],rounds:[],alive:registrations.map(s=>entries[s.key]),directEntries:direct,qualShift:shift,
      berths:registrations.filter(s=>save.leagueClubs.includes(entries[s.key])).length});
    save.cups[id]=shell;
  }
  prepareDraws(game,rng);
}

function clubRank(game,id) {
  return game.save.europeAccess?.clubPoints[id] ?? game.data.europe.teams[id]?.coefficient ?? 0;
}
function firstLegs(game,cup,rng) {
  const {save,data}=game, stage=Math.floor((cup.round+8)/2);
  const records=data.europe.qualifying.rounds[cup.id][stage], state=save.qualifiers;
  if(records.some(t=>!assigned(state,t.home)||!assigned(state,t.away)))return [];
  const ties=[];
  const nations=accessModel(data).nation;
  for(const path of new Set(records.map(t=>t.path))) {
    const slots=records.filter(t=>t.path===path);
    let home=slots.map(t=>assigned(state,t.home)),away=slots.map(t=>assigned(state,t.away));
    if(save.seasonNo) {
      const ranked=shuffle(rng,[...home,...away]).sort((a,b)=>clubRank(game,b)-clubRank(game,a));
      home=shuffle(rng,ranked.slice(0,slots.length));away=shuffle(rng,ranked.slice(slots.length));
    }
    let opponents=pairOpponents(home,away,nations);
    // A small group can have all clubs of one association on the same
    // side of the provisional draw. Exchange sides before drawing opponents.
    if(!opponents) {
      const everyone=[...home,...away].sort((a,b)=>nations[a].localeCompare(nations[b]));
      home=everyone.filter((_,i)=>i%2===0);away=everyone.filter((_,i)=>i%2===1);
      opponents=pairOpponents(home,away,nations);
      if(!opponents) throw Error('No eligible '+cup.name+' qualifying draw');
    }
    slots.forEach((t,i)=>{
      const reverse=save.seasonNo && rng()<.5;
      ties.push({home:reverse?opponents[i]:home[i],away:reverse?home[i]:opponents[i],key:t.key,path,
        day:dayOf(t.dates[0],data.startYear)+cup.qualShift,returnDay:dayOf(t.dates[1],data.startYear)+cup.qualShift});
    });
  }
  return ties;
}

function mainMapping(game,cup,rng) {
  const {data,save}=game, source=data.europe.competitions[cup.id], slots=Object.keys(data.europe.qualifying.main[cup.id]);
  const nations=accessModel(data).nation, refs=data.europe.qualifying.main[cup.id];
  let field=slots.map(id=>assigned(save.qualifiers,refs[id]));
  if(field.some(id=>!id) || new Set(field).size!==slots.length)throw Error('Incomplete European main field');
  const index=new Map(slots.map((id,i)=>[id,i]));
  const opponents=slots.map(()=>[]);
  for(const rd of source.rounds)for(const [,h,a] of rd){opponents[index.get(h)].push(index.get(a));opponents[index.get(a)].push(index.get(h));}
  const classic=data.id==='fifa18';
  const groups=new Map();
  for(const club of field) {
    const nation=nations[club];
    if(!groups.has(nation))groups.set(nation,[]);
    groups.get(nation).push(club);
  }
  const bySize=[...groups.values()].sort((a,b)=>b.length-a.length);
  for(let attempt=0;attempt<200;attempt++) {
    const placed=Array(slots.length).fill(null);
    for(const clubs of bySize) {
      const candidates=shuffle(rng,slots.map((_,i)=>i).filter(i=>!placed[i]));
      if(!save.seasonNo && !attempt)candidates.sort((a,b)=>Number(clubs.includes(field[b]))-Number(clubs.includes(field[a])));
      const chosen=[], exposures=Array(slots.length).fill(0);
      // Only the clubs of this association can add an opponent from it.
      // Bound search in a crowded field, then retry with fresh seat order.
      let budget=12000;
      function seat(start) {
        if(chosen.length===clubs.length)return true;
        for(let j=start;j<=candidates.length-(clubs.length-chosen.length);j++) {
          if(--budget<=0)return false;
          const i=candidates[j];
          if(exposures[i] || (!classic && opponents[i].some(x=>exposures[x]>=2)))continue;
          chosen.push(i); for(const x of opponents[i])exposures[x]++;
          if(seat(j+1))return true;
          chosen.pop();for(const x of opponents[i])exposures[x]--;
        }
        return false;
      }
      if(!seat(0))break;
      const remaining=shuffle(rng,clubs);
      if(!save.seasonNo)for(const i of chosen)if(remaining.includes(field[i])) {
        placed[i]=field[i];remaining.splice(remaining.indexOf(field[i]),1);
      }
      for(const i of chosen)if(!placed[i])placed[i]=remaining.pop();
    }
    if(placed.every(Boolean))return new Map(slots.map((id,i)=>[id,placed[i]]));
  }
  if(classic)throw Error('No eligible group draw in '+cup.name);
  return null;
}

function prepareDraws(game,rng) {
  const {save,data}=game;
  const cups=Object.values(save.cups).filter(c=>c.qualDates);
  for(const cup of cups) {
    if(cup.round<0 && !isReturn(cup.round) && !cup.ties.length) {
      cup.ties=firstLegs(game,cup,rng);
      for(const t of cup.ties)for(const id of [t.home,t.away])if(!cup.alive.includes(id))cup.alive.push(id);
    }
  }
  if(!cups.every(c=>c.awaitingMain))return;
  for(const cup of cups) {
    let mapped=mainMapping(game,cup,rng);
    const fresh=!mapped;
    if(fresh)mapped=new Map(Object.entries(data.europe.qualifying.main[cup.id]).map(([key,ref])=>[key,assigned(save.qualifiers,ref)]));
    const main=buildEurope(data,{id:cup.id,name:cup.name,source:data.europe.competitions[cup.id],swap:mapped,
      berths:cup.berths,finalMapping:true,nations:accessModel(data).nation,ranking:save.europeAccess?.clubPoints},rng,save.seasonNo);
    if(fresh) {
      main.rounds=leaguePhaseDraw([...mapped.values()],main.nations,main.dates.slice(0,main.rounds.length),rng);
      main.ties=main.rounds[0];
    }
    const results=cup.results;
    Object.assign(cup,main,{results,awaitingMain:false});
  }
}
export function recordQualifier(cup,res) {
  const t=cup.ties.find(t=>!t.played && t.home===res.homeId && t.away===res.awayId);if(!t)return;
  Object.assign(t,{played:true,homeGoals:res.homeGoals,awayGoals:res.awayGoals});
  if(!t.decider)return;
  const margin=decisiveMargin(t.decider,t.homeGoals,t.awayGoals);
  t.winner=margin>0?t.home:margin<0?t.away:res.penWinner;
  if(!t.winner)throw Error('Qualifying second leg needs a winner');
  t.aggregate=[t.homeGoals+t.decider.home,t.awayGoals+t.decider.away];
  if(res.shootout)t.shootout=res.shootout;
  if(res.extraTime)t.extraTime=true;
}
export function finishQualifier(game,cup) {
  const round=cup.round, played=cup.ties;
  cup.results.push({round,ties:played});cup.round++;
  if(!isReturn(round)) {
    cup.ties=played.map(t=>({home:t.away,away:t.home,key:t.key,path:t.path,day:t.returnDay,
      decider:{home:t.awayGoals,away:t.homeGoals,awayGoals:cup.classic}}));
  } else {
    for(const t of played) {
      const loser=t.home===t.winner?t.away:t.home;
      game.save.qualifiers.resolved['W'+t.key]=t.winner;
      game.save.qualifiers.resolved['L'+t.key]=loser;
      cup.eliminated[loser]=round;cup.alive=cup.alive.filter(id=>id!==loser);
      if(t.home===game.club.id || t.away===game.club.id) {
        const won=t.winner===game.club.id, ref=(won?'W':'L')+t.key, q=game.data.europe.qualifying;
        let next;
        for(const [id,rounds] of Object.entries(q.rounds)) {
          const stage=rounds.findIndex(rows=>rows.some(x=>x.home===ref || x.away===ref));
          if(stage>=0)next=game.save.cups[id].name+' · '+['first qualifying round','second qualifying round','third qualifying round','qualifying play-offs'][stage];
          if(Object.values(q.main[id]).includes(ref))next=game.save.cups[id].name+' · '+(cup.classic?'group stage':'league phase');
        }
        game.post('result',won?'Qualifying tie won':'Qualifying tie lost',next?'Your next round is '+next+'.':'Your European campaign is over for this season.');
      }
    }
    cup.ties=[];if(cup.round===0)cup.awaitingMain=true;
    prepareDraws(game,game.rng);
  }
}

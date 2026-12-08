// Paired seeds give each XI and each tactic the same fixture distribution.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadEdition} from '../src/core/data.js';
import {makeRng} from '../src/core/rng.js';
import {Game} from '../src/game/world.js';
import {defaultTactics} from '../src/game/tactics.js';
import {makeSide,createMatch} from '../src/game/match.js';
import {GAME_PLANS,PLAN_GROUPS,readGamePlan,writeGamePlan,executionProfile} from '../src/game/gameplan.js';

globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(new URL(url),'utf8'))});
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
const edition=process.argv[2] || 'fc27', samples=Number(process.argv[3] || 128);
const data=await loadEdition(edition);
const find=name=>data.clubs.find(c=>c.name===name);
const game=Game.create(data,{clubId:find('Liverpool').id,seed:2707});
// Keep the historic paired-seed fixture stable. New-career defaults and
// overlapping runs are covered separately in overload_check.
game.save.tactics=defaultTactics('4-2-3-1');
game.autoSelect();
const source=club=>game.buildSide(find(club).id,true);
const liverpool=source('Liverpool'), city=source('Manchester City'), leicester=source('Leicester City');
const opponent=source('Arsenal');
const plain=readGamePlan(liverpool.tactics);
const options=Object.fromEntries(GAME_PLANS.map(p=>[p.id,p.values]));
function side(template,values,change) {
  const tactics={...template.tactics};
  writeGamePlan(tactics,values);
  const xi=template.onPitch.map(entry=>{
    if(!change)return entry;
    const p={...entry.player};change(p,entry.slot);return {...entry,player:p};
  });
  return makeSide(template.club,xi,[],tactics,{autoSub:false,morale:.5});
}
function batch(template,values,modifier,other=plain) {
  const sums={};
  for(let i=0;i<samples;i++){
    const home=side(template,values,modifier), away=side(opponent,other);
    const m=createMatch({home,away,rng:makeRng(3571+i),neutral:true});
    m.state.autoSubEnabled=false;
    const r=m.runToEnd(), a=r.stats.home, b=r.stats.away;
    const midfieldShots=r.players.home.filter(p=>['CM','CAM','LM','RM'].includes(p.slot)).reduce((n,p)=>n+p.shots,0);
    const measures={...a,midfieldShots,possession:a.possession,oppXg:b.xg,oppShots:b.shots,oppOffside:b.offside,
      oppBreaks:b.breaks,xgd:a.xg-b.xg,gf:r.homeGoals,ga:r.awayGoals,offside:a.offside,
      legs:home.onPitch.reduce((n,p)=>n+p.stamina,0)/11};
    for(const [key,v] of Object.entries(measures)){assert.ok(Number.isFinite(v),key);sums[key]=(sums[key] || 0)+v;}
  }
  return Object.fromEntries(Object.entries(sums).map(([key,v])=>[key,v/samples]));
}
const technical=['shortPass','vision','ballControl','composure','longPass'];
const athletic=['acceleration','sprintSpeed','stamina','positioning'];
const contrast=(tech,pace)=>(p,slot)=>{
  if(slot==='GK')return;
  for(const k of technical)p[k]=tech;
  for(const k of athletic)p[k]=pace;
};
const results={};
for(const [name,club,modifier] of [['Liverpool',liverpool],['Man City',city],['Leicester',leicester],['Technical XI',liverpool,contrast(93,56)],['Running XI',liverpool,contrast(56,93)]]) {
  results[name]={};
  for(const [id,values] of Object.entries(options)){
    const r=batch(club,values,modifier);
    results[name][id]=r;
    console.log(name.padEnd(14),id.padEnd(10),'poss',r.possession.toFixed(1),'shots',r.shots.toFixed(1),'xG',r.xg.toFixed(2),'opp xG',r.oppXg.toFixed(2),'breaks',r.breaks.toFixed(2),'xGD',r.xgd.toFixed(2));
  }
}
const tech=results['Technical XI'], run=results['Running XI'];
assert.ok(tech.control.possession>run.control.possession+4);
assert.ok(run.counter.breaks>tech.counter.breaks);
assert.ok(tech.control.xgd>tech.counter.xgd);
assert.ok(run.counter.xgd>run.control.xgd);
const openOpponent=batch(liverpool,options.counter,contrast(65,93),options.attacking);
const deepOpponent=batch(liverpool,options.counter,contrast(65,93),options.defensive);
console.log('Counter breakaways against an attacking team / low block:',openOpponent.breaks.toFixed(2),deepOpponent.breaks.toFixed(2));
assert.ok(openOpponent.breaks>deepOpponent.breaks,'Space behind the opponent must affect counterattacks');
assert.ok(tech.control.xgd-tech.counter.xgd>run.control.xgd-run.counter.xgd);
const winners=new Set(Object.values(results).map(row=>Object.keys(row).sort((a,b)=>row[b].xgd-row[a].xgd)[0]));
assert.ok(winners.size>1,'One preset dominates all five XIs');
assert.ok(results.Liverpool.attacking.shots>results.Liverpool.defensive.shots);
assert.ok(results.Liverpool.attacking.oppXg>results.Liverpool.defensive.oppXg);
assert.ok(results['Man City'].control.xgd>results.Leicester.control.xgd);
const observables={
  speed:['moves',1],range:['longPasses',1],mentality:['shots',1],support:['possession',1],
  risk:['throughBalls',1],cross:['crosses',1],shots:['longShots',1],roam:['midfieldShots',1],
  press:['legs',-1],width:['oppShots',1],tackle:['fouls',1],trap:['oppOffside',1],
};
for(const [,rows] of PLAN_GROUPS)for(const [key,,labels] of rows){
  const a=batch(liverpool,{...plain,[key]:0},contrast(92,78));
  const b=batch(liverpool,{...plain,[key]:labels.length-1},contrast(92,78));
  const [metric,sign]=observables[key];
  console.log(key,metric,a[metric].toFixed(2),'→',b[metric].toFixed(2));
  assert.ok(sign*(b[metric]-a[metric])>.015,key+' did not change '+metric);
}
const opponentLine=height=>({...liverpool,tactics:{...liverpool.tactics,lineHeight:height}});
const highLine=batch(opponentLine(90),plain,null,options.counter);
const deepLine=batch(opponentLine(10),plain,null,options.counter);
assert.ok(highLine.oppBreaks>deepLine.oppBreaks,'A high line exposes more space to counterattacks');
const fresh=executionProfile(liverpool.onPitch,liverpool.tactics);
const spent=executionProfile(liverpool.onPitch.map(e=>({...e,stamina:.45})),liverpool.tactics);
assert.ok(fresh.running>spent.running && fresh.control>spent.control);
const outfield=liverpool.onPitch.filter(e=>e.slot!=='GK');
const leaders=[...outfield].sort((a,b)=>leadership(a)-leadership(b));
function leadership(e){return ['composure','reactions','interceptions','vision'].reduce((sum,k)=>sum+e.player[k],0);}
const ledBy=e=>executionProfile(liverpool.onPitch,{...liverpool.tactics,captain:e.player.id}).organisation;
assert.ok(ledBy(leaders.at(-1))>ledBy(leaders[0]));
const takers={corner:outfield[1].player.id,'free-kick':outfield[2].player.id,penalty:outfield[3].player.id};
const seen={corner:0,'free-kick':0,penalty:0};
for(let i=0;i<100;i++){
  const h=side(liverpool,plain), a=side(opponent,plain);
  Object.assign(h.tactics,{corners:takers.corner,freeKicks:takers['free-kick'],penalties:takers.penalty});
  const m=createMatch({home:h,away:a,rng:makeRng(9381+i),neutral:true});
  m.runToEnd();
  const unavailable=new Set();
  for(const e of m.state.events.filter(e=>e.team==='home')){
    if(e.type==='card-r' || (e.type==='injury' && e.data?.player))unavailable.add(e.data.player);
    if(e.type==='sub')unavailable.add(e.data.off);
    if(Object.hasOwn(takers,e.type) && !unavailable.has(takers[e.type])){
      assert.equal(e.data.taker,takers[e.type],e.text);seen[e.type]++;
    }
    if(Object.hasOwn(takers,e.type))assert.ok(!unavailable.has(e.data.taker),'Replacement taker must still be playing');
    if(e.type==='goal' && e.data.kind==='corner' && !unavailable.has(takers.corner))assert.equal(e.data.assist,takers.corner);
  }
}
assert.ok(Object.values(seen).every(n=>n>0),'All selected set-piece takers must get opportunities');
const match=()=>createMatch({home:side(liverpool,options.control),away:side(opponent,plain),rng:makeRng(4567)});
const live=match(), copied=match();
for(let i=0;i<45;i++){live.step();copied.step();}
assert.deepEqual(live.result(),copied.result());
writeGamePlan(live.state.home.tactics,options.counter);
live.step();assert.deepEqual(live.state.home.plan,options.counter);
assert.notDeepEqual(live.runToEnd().stats,copied.runToEnd().stats);
console.log(edition+' · '+samples+' seeds per configuration · all instruction, XI and live-change checks passed');

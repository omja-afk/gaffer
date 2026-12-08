// Opening contracts, positional retraining and individual development on a saved career.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadEdition } from '../src/core/data.js';
import { wageOrigin } from '../src/core/wages.js';
import { Game } from '../src/game/world.js';
import { focusOptions, focusQuote, startSkillFocus, trainSkillFocus } from '../src/game/development.js';
import { trainingById, weeklyDevelopment } from '../src/game/progress.js';
import { cancelPlan, planTick, retrainPlan } from '../src/game/plans.js';
import { shapeOf } from '../src/game/tactics.js';
import { makeRng } from '../src/core/rng.js';
globalThis.fetch = async url=>({ok:true,json:async()=>JSON.parse(await readFile(new URL(url),'utf8'))});
globalThis.localStorage = {getItem:()=>null};
for (const edition of ['fc27','fifa18']) {
  const data=await loadEdition(edition), club=data.clubs.find(c=>c.name==='Arsenal');
  const fresh=Game.create(data,{clubId:club.id,seed:20261208});
  const old=JSON.parse(JSON.stringify(fresh.save));
  const youth=fresh.mySquad().filter(p=>p.pos!=='GK').sort((a,b)=>a.age-b.age)[0];
  const base=fresh.base(youth.id), ps=old.states[youth.id], tr=trainingById('attacking');
  assert.ok(focusOptions(base).includes('standTackle') && !focusOptions(base).includes('gkHandling'));
  for (const keys of [[],['finishing','finishing'],['finishing','shortPass','stamina','strength'],['gkHandling']])
    assert.equal(startSkillFocus(ps,base,keys,tr),false);
  const keys=['finishing','sprintSpeed','standTackle'];
  assert.ok(startSkillFocus(ps,base,keys,tr));
  assert.equal(startSkillFocus(ps,base,['crossing'],tr),false);
  const quote=focusQuote(ps,base,keys,tr), defending=trainingById('defending');
  assert.ok(quote.gains[0]>focusQuote(ps,base,keys,defending).gains[0]);
  assert.ok(quote.gains[2]<focusQuote(ps,base,keys,defending).gains[2]);
  const fit=ps.fitness;
  trainSkillFocus(ps,base,tr);
  keys.forEach((k,i)=>assert.equal(ps.attr[k],quote.gains[i]));
  assert.ok(Math.abs(ps.fitness-fit+quote.fatigue/100)<1e-8);
  ps.injury={days:2}; trainSkillFocus(ps,base,tr);assert.equal(ps.plan.weeks,1);ps.injury=null;
  old.tactics.formation='4-4-2-d';
  old.tactics.shape=shapeOf(old.tactics).map(s=>[...s]);
  const lineup=[...old.tactics.lineup],shape=structuredClone(old.tactics.shape);
  const veteran=fresh.mySquad().find(p=>p.id!==youth.id && p.pos==='CB');
  old.states[veteran.id].plan={kind:'position',target:'CAM',progress:.4};
  delete old.freeAgentPoolSeeded;
  for(const ps of Object.values(old.states)) if(ps.clubId==null) delete old.states[ps.id];
  delete old.openingWagesVersion;
  if(edition==='fc27'){
    assert.equal(fresh.player(83337).pot,85);
    fresh.adoptPlayer(83337);
    for (const [rating, potential, expected] of [[63,96,85],[88,96,88],[71,89,89]]) {
      const legacy=structuredClone(fresh.save);
      delete legacy.openingPotentialVersion;
      Object.assign(legacy.states[83337],{ovr:rating,pot:potential});
      const migrated=new Game(data,legacy);
      assert.equal(migrated.player(83337).pot,expected);
      assert.equal(new Game(data,migrated.save).player(83337).pot,expected);
    }
    assert.equal(fresh.base(232580).wage,250000);assert.equal(fresh.base(246669).wage,195000);
    old.states[232580].contract.wage=fresh.base(232580).previousWage;
    old.states[246669].contract.wage=165000;
    delete old.states[232580].contract.wageOrigin;delete old.states[246669].contract.wageOrigin;
  }
  const g=new Game(data,old);
  assert.equal(g.save.tactics.formation,'4-4-2-holding');
  assert.deepEqual(g.save.tactics.lineup,lineup);assert.deepEqual(g.save.tactics.shape,shape);
  assert.equal(g.rng.state(),old.rngState);
  assert.ok(g.freeAgents().length>0);
  if(edition==='fc27'){
    assert.equal(g.player(232580).wage,250000);assert.equal(wageOrigin(g,g.player(232580)),'Database wage');
    assert.equal(g.player(246669).wage,165000);assert.equal(wageOrigin(g,g.player(246669)),'Career contract');
  }
  assert.equal(g.player(veteran.id).live.plan.progress,.4);
  assert.ok(!retrainPlan(g.player(veteran.id),'CB').ok);
  for(let i=0;i<7;i++) trainSkillFocus(ps,base,tr);
  assert.equal(ps.plan,null); assert.deepEqual(ps.lastSkillFocus,keys);
  assert.ok(g.player(youth.id).finishing>base.finishing);
  const a=structuredClone(ps), b=structuredClone(ps);
  a.training='attacking'; b.training='defending'; a.age=b.age=19;a.pot=b.pot=95;
  const ctx={base,minutesShare:1};weeklyDevelopment(a,makeRng(15),ctx);weeklyDevelopment(b,makeRng(15),ctx);
  assert.notDeepEqual(a.attr,b.attr);
  const state=g.state(veteran.id);
  planTick(state,g.player(veteran.id));assert.ok(state.plan.progress>.4);
  cancelPlan(state); assert.equal(state.plan,null);
  for(const free of g.freeAgents()) g.state(free.id).clubId=club.id;
  assert.equal(new Game(data,structuredClone(g.save)).freeAgents().length,0);
  console.log(edition+' Arsenal · inherited formation, XI, position plan, free agents, contracts, eight training sessions and individual attributes passed');
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadEdition } from '../src/core/data.js';
import { Game } from '../src/game/world.js';
import { creditAppearance, wonTrophy } from '../src/game/moments.js';
import { saveGame, loadSave } from '../src/game/save.js';

const store=new Map();
globalThis.localStorage={getItem:k=>store.get(k) ?? null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(new URL(url),'utf8'))});

for(const edition of ['fc27','fifa18']) {
  const data=await loadEdition(edition);
  const club=data.clubs.find(c=>c.name==='Liverpool');
  const g=Game.create(data,{clubId:club.id,managerName:'Lee',face:2,avatar:'Suit',seed:840});
  const s=g.save, rival=s.leagueClubs.find(id=>id!==club.id);
  assert.deepEqual(s.moments.map(m=>m.type),['appointment']);
  assert.equal(new Set(g.mySquad().map(p=>p.live.shirtNumber)).size,g.mySquad().length);
  const legacy=structuredClone(s);delete legacy.moments;delete legacy.manager.face;
  assert.equal(new Game(data,legacy).save.moments,undefined);

  const id=s.tactics.lineup[2],ps=g.state(id);s.tactics.captain=id;
  const base=g.base(id);const startingNumber=ps.shirtNumber;
  const offer={id:'test',playerId:id,fromClubId:rival,fee:5000000};
  const buyerBudget=s.clubs[rival].budget;s.clubs[rival].budget=0;
  s.offersIn.push(offer);
  assert.equal(g.acceptOffer('test'),false);assert.equal(s.moments.length,1);
  for(let i=0;i<3;i++)creditAppearance(g,ps,{minutes:90,goals:i===1?1:0,assists:0},g.league.name);
  wonTrophy(g,g.league.name);s.clubs[rival].budget=Math.max(buyerBudget,offer.fee);
  assert.ok(g.acceptOffer('test'));assert.equal(g.acceptOffer('test'),false);
  const out=s.moments.at(-1);
  assert.equal(out.importance,'Captain’s farewell');assert.equal(out.from,club.id);assert.equal(out.to,rival);
  assert.equal(out.service.apps,3);assert.equal(out.service.goals,1);assert.equal(out.service.trophies.length,1);
  assert.equal(out.player.name,base.name);
  g.autoSelect();
  assert.notEqual(s.tactics.captain,id);
  const departures = [
    [s.tactics.lineup[1], 40, 5, 'Club legend farewell'],
    [s.tactics.lineup[3], 1, 4, 'Long-serving player farewell'],
    [s.tactics.lineup[4], 1, 1, 'First-team departure'],
    [s.tactics.bench[0], 0, 0, 'Player departure']
  ];
  const currentSeason=s.seasonNo;
  s.tactics.captain=s.tactics.lineup[0];
  for(const [player,apps,seasons,label] of departures) {
    for(let season=0;season<seasons;season++) {
      s.seasonNo=season;
      for(let appearance=0;appearance<apps;appearance++)
        creditAppearance(g,g.state(player),{minutes:90},g.league.name);
    }
    s.seasonNo=currentSeason;
    s.offersIn.push({id:'farewell',playerId:player,fromClubId:rival,fee:0});
    assert.ok(g.acceptOffer('farewell'));
    assert.equal(s.moments.at(-1).importance,label);
  }

  const ids=g.roster(rival).filter(p=>p.id!==id && !p.live?.loan).map(p=>p.id);
  const terms={wage:10000,years:3,instalments:2};
  g.completeTransfer(ids[0],1000000,terms);
  assert.notEqual(s.moments.at(-1).importance,'Career record signing');
  const n=s.moments.length;
  g.completeTransfer(ids[0],1000000,terms);assert.equal(s.moments.length,n);
  g.completeTransfer(ids[1],2000000,terms);
  assert.equal(s.moments.at(-1).importance,'Career record signing');
  assert.equal(s.moments.at(-1).number,g.state(ids[1]).shirtNumber);
  assert.equal(s.moments.at(-1).years,3);
  assert.notEqual(g.state(ids[0]).shirtNumber,g.state(ids[1]).shirtNumber);
  assert.ok(startingNumber>0);

  const agent=g.freeAgents().find(p=>g.registrationRoom(p.wage)==null);
  assert.ok(agent && g.signFreeAgent(agent.id,{wage:agent.wage,years:2}).ok);
  assert.equal(s.moments.at(-1).deal,'Free transfer');
  assert.ok(!g.signFreeAgent(agent.id).ok);
  const staged=g.state(ids[2]);
  staged.futureMove={season:s.seasonNo,day:g.day+1,reserved:0,from:rival,fee:0,terms};
  const before=s.moments.length;g.processArrivals();assert.equal(s.moments.length,before);
  s.day++;g.processArrivals();g.processArrivals();assert.equal(s.moments.length,before+1);
  assert.equal(s.moments.at(-1).from,rival);
  s.momentSeen=s.moments.at(-1).id;
  assert.ok(saveGame(g).ok);
  const restored=new Game(data,loadSave(s.id));
  assert.deepEqual(restored.save.moments,s.moments);
  assert.equal(restored.save.manager.face,2);assert.equal(restored.save.manager.avatar,'Suit');
  assert.ok(!restored.save.moments.some(m=>m.id>restored.save.momentSeen));
  assert.deepEqual(g.jobOpenings(),[]);

  const table=Object.values(s.table);
  table.sort((a,b)=>g.data.clubById.get(a.clubId).rep-g.data.clubById.get(b.clubId).rep);
  table.forEach((r,i)=>{r.p=38;r.pts=90-i*2;});
  g.endSeason();const vacancies=g.jobOpenings();
  assert.ok(vacancies.length);assert.equal(g.takeJob('invalid-club'),false);
  const next=vacancies[0].club.id;
  assert.ok(g.takeJob(next));assert.equal(s.manager.clubId,next);assert.equal(g.club.id,next);
  assert.equal(s.manager.spells.at(-1).clubId,club.id);assert.equal(s.history.at(-1).clubId,club.id);
  assert.equal(s.moments.at(-1).type,'appointment');assert.equal(s.moments.at(-1).clubId,next);
  assert.equal(s.moments.at(-1).manager.face,2);assert.notEqual(s.finance,s.offices[club.id].finance);
  assert.ok(s.tactics.lineup.filter(Boolean).every(pid=>g.state(pid).clubId===next));
  assert.equal(g.takeJob(next),false);
  assert.ok(saveGame(g).ok);assert.equal(new Game(data,loadSave(s.id)).club.id,next);
  console.log(edition+' · appointment, registrations, failed and completed deals, captain farewell, fees, shirt numbers, deferred moves, trophy credit, job change and reload passed');
}

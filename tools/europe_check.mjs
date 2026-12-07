// Exercise the actual tournament, match, data and calendar modules in both editions.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadEdition } from '../src/core/data.js';
import { makeRng } from '../src/core/rng.js';
import { buildCalendar, buildCup, buildFixtures } from '../src/game/season.js';
import { buildEurope, continentalFields, europeanTable, decisiveMargin, closeEuropeanRound, recordEuropeanResult } from '../src/game/europe.js';
import { dailyWeather, fixtureFacts } from '../src/game/matchfacts.js';
import { kits, shirtOptions } from '../src/game/kits.js';
import { Game } from '../src/game/world.js';
import { createMatch } from '../src/game/match.js';

globalThis.fetch = async url => ({ok:true,json:async () => JSON.parse(await readFile(new URL(url),'utf8'))});
globalThis.localStorage = {getItem:() => null,setItem:() => {}};
const dayOf = (year,date) => (Date.parse(date)-Date.UTC(year,6,1))/86400000;
let editions=0, fixtures=0, completed=0;

for (const edition of ['fc27','fifa18']) {
  const data=await loadEdition(edition), classic=edition==='fifa18';
  const madrid=data.clubs.find(c => /^Real Madrid( CF)?$/.test(c.name));
  const game=Game.create(data,{clubId:madrid.id,managerName:'Tournament test',seed:217});
  const fields=continentalFields(data,game.save.leagueClubs);
  const cups=Object.fromEntries(fields.map(f => [f.id,buildEurope(data,f,makeRng(217),0)]));
  assert.deepEqual(Object.keys(cups),classic ? ['champions','europa'] : ['champions','europa','conference']);
  assert.equal(new Set(fields.flatMap(f=>f.ids)).size,classic ? 80 : 108);
  assert.equal(data.europe.honours[madrid.id].uefachampionsleague.length,classic ? 12 : 15);
  const arsenal=data.clubs.find(c=>c.name==='Arsenal');
  assert.equal(data.europe.honours[arsenal.id].facup.length,classic ? 13 : 14);
  assert.equal(data.europe.honours[data.clubs.find(c=>c.name==='Celtic').id].sco.length,classic ? 48 : 56);
  for (const [id,trophies] of Object.entries(data.europe.honours)) {
    assert.ok(data.clubById.has(id));
    for (const years of Object.values(trophies)) {
      assert.deepEqual(years,[...new Set(years)].sort((a,b)=>a-b));
      assert.ok(years.every(y=>y<=data.startYear));
    }
  }
  for (const c of Object.values(cups)) {
    const size=classic ? (c.id==='champions' ? 32 : 48) : 36;
    const matches=classic || c.id==='conference' ? 6 : 8;
    assert.equal(Object.keys(c.table).length,size);
    assert.equal(c.rounds.length,matches);
    const all=c.rounds.flat();
    for (const t of all) {
      assert.equal(t.played,undefined);
      assert.ok(data.byClub.get(t.home).length>=11 && data.byClub.get(t.away).length>=11);
      const facts=fixtureFacts(game,{...t,cup:c.id});
      assert.ok(facts.exact.url.endsWith('/'+t.report+'/'));
      assert.ok(facts.venue?.[0]);
      assert.match(facts.exact.kickoff, /^(?:[01]\d|2[0-3]):[0-5]\d$/);
      for (const colour of Object.values(facts.exact.shirts || {})) assert.match(colour, /^#[0-9A-F]{6}$/i);
      fixtures++;
    }
    for (const club of Object.keys(c.table)) {
      const home=all.filter(t=>t.home===club),away=all.filter(t=>t.away===club);
      assert.equal(home.length,matches/2);assert.equal(away.length,matches/2);
      const opponents=[...home.map(t=>t.away),...away.map(t=>t.home)];
      assert.equal(new Set(opponents).size,classic ? 3 : matches);
      assert.ok(opponents.every(id=>c.nations[id]!==c.nations[club]));
      if (classic) assert.ok(opponents.every(id=>c.groups[id]===c.groups[club]));
    }
  }
  const dateSet=new Set(Object.values(cups).flatMap(c=>c.dates.flat()));
  for (const league of data.leagues.filter(l=>l.clubs.length>1)) {
    const rng=makeRng(443), roster=league.clubs;
    const continental=continentalFields(data,roster).map(f=>buildEurope(data,f,rng,0));
    const cal=buildCalendar(buildFixtures(roster,rng),[buildCup(roster,rng,{id:'domestic',name:'Domestic cup'}),...continental],rng,data.startYear);
    let last=-1;
    for (const [day,events] of [...cal.days].sort((a,b)=>a[0]-b[0])) {
      if (events.some(e=>e.type==='league')) {
        assert.equal(events.length,1);
        const round=events[0].round;
        assert.equal(round,last+1,league.name+' out-of-order league fixture');last=round;
      } else if (events.some(e=>e.cup==='domestic')) assert.equal(events.length,1);
      if (events.length>1) assert.ok(dateSet.has(day));
    }
  }
  const rng=makeRng(561);
  // Play all opening phases in date order, including the Champions League transfers.
  const playRound=c=>{
    const current=c.round, ties=[...c.ties];
    for (const t of ties) {
      const res={homeId:t.home,awayId:t.away,homeGoals:Math.floor(rng()*4),awayGoals:Math.floor(rng()*4),
        penWinner:t.home,stats:{home:{yellow:1,red:0},away:{yellow:2,red:1}},players:{home:[{yellow:1}],away:[{yellow:2,red:1}]}};
      recordEuropeanResult(c,res);
      const played=c.table[t.home]?.p;
      recordEuropeanResult(c,res);assert.equal(c.table[t.home]?.p,played);
    }
    assert.equal(closeEuropeanRound(c,cups,rng),true);assert.equal(c.round,current+1);
    return ties;
  };
  for (const c of Object.values(cups)) {
    while (c.round<c.rounds.length) playRound(c);
    assert.ok(Object.values(c.table).every(r=>r.p===c.rounds.length && r.pts===3*r.w+r.d && r.p===r.w+r.d+r.l && r.discipline===2*r.p));
    if (classic) {
      assert.equal(c.ties.length,c.id==='champions' ? 8 : 16);
      for (const t of c.ties) {assert.notEqual(c.nations[t.home],c.nations[t.away]);if(c.groups[t.home] && c.groups[t.away]) assert.notEqual(c.groups[t.home],c.groups[t.away]);}
      if (c.id==='europa') {
        assert.equal(c.dropIns.length,8);assert.ok(c.dropIns.every(id=>c.alive.includes(id) && !cups.champions.alive.includes(id)));
        assert.ok(c.dropIns.slice(0,4).every(id=>c.ties.some(t=>t.away===id)));
      }
    } else {
      const ranked=europeanTable(c).map(r=>r.clubId);
      assert.deepEqual([...c.direct].sort(),ranked.slice(0,8).sort());
      for (const t of c.ties) {
        const high=ranked.indexOf(t.away),low=ranked.indexOf(t.home);
        assert.ok(high>=8 && high<16);assert.equal(Math.floor((23-low)/2),Math.floor((high-8)/2));
      }
    }
  }
  for (const c of Object.values(cups)) {
    while (!c.winner) {
      const phase=c.roundNames[c.round], ties=playRound(c);
      if (phase.endsWith('First leg')) {
        assert.equal(c.ties.length,ties.length);
        for (let i=0;i<ties.length;i++) assert.deepEqual([c.ties[i].home,c.ties[i].away,c.ties[i].decider],
          [ties[i].away,ties[i].home,{home:ties[i].awayGoals,away:ties[i].homeGoals,awayGoals:classic}]);
      } else if (phase==='Final') {assert.equal(ties.length,1);assert.equal(ties[0].neutral,true);assert.equal(c.winner,ties[0].winner);}
    }
    completed++;
    assert.equal(c.results.length,c.roundNames.length);
    assert.equal(closeEuropeanRound(c,cups,rng),false);
  }
  const dates=data.europe.premierLeague.fixtures, [date,home,away,id,,attendance]=dates[0];
  const fact=fixtureFacts(game,{type:'league',day:dayOf(data.startYear,date),home,away});
  assert.equal(fact.exact.attendance,attendance);assert.ok(fact.exact.url.endsWith('/'+id));
  const subsequent=fixtureFacts(game,{type:'friendly',day:dayOf(data.startYear,date)+1,home,away});
  assert.match(fact.exact.kickoff, /^\d{2}:\d{2}$/);
  assert.equal(subsequent.exact,undefined);assert.equal(subsequent.reference.attendance,attendance);
  assert.ok(subsequent.daily || subsequent.coords);
  const neutral=fixtureFacts(game,{cup:'champions',neutral:true,home,away,day:330});
  assert.equal(neutral.exact,null);assert.equal(neutral.reference,undefined);
  const nextFields=continentalFields(data,game.save.leagueClubs,[...game.save.leagueClubs].reverse());
  const allNext=nextFields.flatMap(f=>f.ids);assert.equal(new Set(allNext).size,allNext.length);
  assert.equal(buildEurope(data,nextFields[0],rng,1).rounds[0][0].report,undefined);
  const restored=new Game(data,JSON.parse(JSON.stringify(Game.create(data,{clubId:madrid.id,seed:807}).save)));
  assert.deepEqual(restored.save.cups.champions.ties,game.save.cups.champions.ties);
  assert.deepEqual(restored.save.qualifiers,game.save.qualifiers);
  editions++;
}

assert.equal(decisiveMargin({home:1,away:2,awayGoals:true},1,0),1);
assert.equal(decisiveMargin({home:1,away:2,awayGoals:false},1,0),0);
const modern=await loadEdition('fc27');
const game=Game.create(modern,{clubId:'realmadrid-laliga',seed:78});
const madridInter=buildEurope(modern,continentalFields(modern,game.save.leagueClubs)[0],makeRng(78),0).rounds[0].find(t=>t.report==='2049553');
const observed=fixtureFacts(game,{...madridInter,cup:'champions'}).exact;
assert.deepEqual([observed.attendance,observed.temperature],[74858,30]);
const nextYear=fixtureFacts(game,{...madridInter,cup:'champions',season:'2027/28'});
assert.equal(nextYear.exact,undefined);
const tie=createMatch({home:game.buildSide(madridInter.home,true),away:game.buildSide(madridInter.away,false),
  rng:makeRng(8913),neutral:true,decider:{home:0,away:0,awayGoals:false}});
assert.equal(tie.state.home.homeAdv,0);
for (let minute=0;minute<120;minute++) {
  if (minute===89 || minute===119) tie.state.home.goals=tie.state.away.goals=0;
  tie.step();
  if (minute===89) assert.equal(tie.state.extraTime,true);
}
const res=tie.result();
assert.equal(tie.state.finished,true);assert.ok(res.shootout);
assert.equal(res.penWinner,res.shootout[0]>res.shootout[1] ? res.homeId : res.awayId);
assert.ok(res.players.home.some(p=>p.minutes===120));
const unknown = { colours: ['hsl(250 50% 40%)', 'hsl(40 50% 80%)'] };
assert.equal(shirtOptions(unknown)[0].name, 'Simulation strip');
const side = { shirts: { home: ['#bb1616'], away: ['#e4e4e4'] } };
assert.equal(kits(side, side, {away:'home'}).away.kit, '#bb1616');
assert.equal(kits(side, side, {away:'home'}).home.kit, '#e4e4e4');
const recorded = kits(side, side, {}, {home:'#225189',away:'#e4e4e4'});
assert.equal(recorded.home.kit, '#225189');
assert.equal(recorded.away.kit, '#e4e4e4');
let calls=0;
globalThis.fetch=async url => {calls++; const date=new URL(url).searchParams.get('start_date');
  return {ok:true,json:async()=>({daily:{time:[date],weather_code:[2],temperature_2m_min:[1],temperature_2m_max:[8]}})};};
const now=Date.parse('2026-12-07'),coords=[51.5,-0.1];
assert.equal((await dailyWeather('2026-12-08',coords,now)).label,'Forecast');
assert.equal((await dailyWeather('2026-12-08',coords,now)).values[2],8);assert.equal(calls,1);
assert.equal((await dailyWeather('2017-08-01',coords,now)).label,'Weather reanalysis');
assert.equal(await dailyWeather('2027-05-01',coords,now),null);
globalThis.fetch=async()=>({ok:true,json:async()=>({daily:{time:['wrong date']}})});
assert.equal(await dailyWeather('2026-12-09',coords,now),null);
globalThis.fetch=async()=>{throw Error('offline');};
assert.equal(await dailyWeather('2026-12-10',coords,now),null);
console.log('European checks passed · '+editions+' editions · '+fixtures+' opening fixtures · '+completed+' complete tournaments · archives, observations and weather fallback');

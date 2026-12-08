import { continentalFields } from '../src/game/europe.js';
// Seeded checks for the decisions that span the calendar, match, market and save.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadEdition } from '../src/core/data.js';
import { Game } from '../src/game/world.js';
import { getSettings, setSetting, saveGame, loadSave } from '../src/game/save.js';
import { answerPress, assessPromises, promiseMinutes, pressQuestion, reply } from '../src/game/story.js';
import { enquire, negotiationDay } from '../src/game/negotiation.js';
import { buildFixtures, buildCalendar, buildCup, standings } from '../src/game/season.js';
import { clubProfile } from '../src/game/clubdata.js';
import { makeRng } from '../src/core/rng.js';
import { pressingOf, shapeOf } from '../src/game/tactics.js';

const store = new Map();
globalThis.localStorage = {getItem:k => store.get(k) ?? null, setItem:(k,v) => store.set(k,v), removeItem:k => store.delete(k)};
globalThis.fetch = async url => ({ ok:true, json:async () => JSON.parse(await readFile(new URL(url),'utf8')) });

const data = await loadEdition('fc27');
const liverpool = data.clubs.find(c => c.name === 'Liverpool');
const fresh = () => Game.create(data,{clubId:liverpool.id,managerName:'Morgan Vale',seed:2707});
{
  const side=fresh(), t=side.save.tactics;
  t.formation='5-4-1';t.shape=null;side.autoSelect();
  const roles=shapeOf(t).map(([slot],i)=>[slot,side.player(t.lineup[i])]);
  assert.ok(roles.filter(([pos])=>pos==='CB').every(([,player])=>player.pos==='CB'));
  assert.ok(['RB','RWB'].includes(roles.find(([pos])=>pos==='RWB')[1].pos));
  assert.ok(['LB','LWB'].includes(roles.find(([pos])=>pos==='LWB')[1].pos));
  while(side.save.pendingMatch?.type!=='league') {
    if(side.save.pendingMatch)side.instantSimPendingMatch();
    side.advance();
  }
  assert.ok(Object.values(side.save.table).every(row=>row.p===0));
  const pm=side.save.pendingMatch, loaded=new Game(data,structuredClone(side.save));
  loaded.instantSimPendingMatch();
  assert.equal(loaded.save.results.filter(r=>r.type==='league' && r.day===pm.day).length,side.save.fixtures[pm.round].length);
  assert.ok(Object.values(loaded.save.table).every(row=>row.p===1));
  // Earlier saves already settled all other games before presenting the user's fixture.
  delete side.save.pendingMatch.simultaneousRound;
  for(const f of side.save.fixtures[pm.round].filter(f=>f.home!==liverpool.id && f.away!==liverpool.id))
    side.commitResult(side.simulate(f.home,f.away,side.league.name),{type:'league'});
  side.instantSimPendingMatch();
  assert.ok(Object.values(side.save.table).every(row=>row.p===1));
}
const g = fresh();
for (const id of g.save.leagueClubs) {
  const ground = clubProfile(g, data.clubById.get(id));
  assert.ok(ground?.[0] && ground[2] > 10000);
}
assert.equal(clubProfile(g, data.clubs.find(c => c.name === 'Everton'))[0], 'Hill Dickinson Stadium');
assert.deepEqual(g.save.friendlies,fresh().save.friendlies);
assert.equal(g.save.tactics.lineup.length,11);
assert.equal(g.save.manager.name,'Morgan Vale');
const oldInbox = structuredClone(g.save);
oldInbox.inbox = [
  { id:'1', season:0, day:2, kind:'transfer', title:'Smith on the move', body:'Club A have signed Smith from Club B', read:true },
  { id:'2', season:0, day:2, kind:'transfer', title:'Lee on the move', body:'Club C have signed Lee from Club D', read:false },
  { id:'3', season:0, day:2, kind:'transfer', title:'Transfer offer', body:'An offer for your player', action:'offer' }
];
const mail = new Game(g.data, oldInbox).save.inbox;
assert.deepEqual(mail.map(m => m.id), ['1','3']);
assert.ok(mail[0].digest && !mail[0].read && mail[0].body.includes('Lee'));
assert.deepEqual(new Game(g.data, oldInbox).save.inbox, mail);
const damaged = g.save.tactics.lineup.slice(1,3);
g.state(damaged[0]).injury = {days:6};
g.state(damaged[1]).bannedMatches = 2;
assert.ok(g.lineupIssues().some(i => i.kind === 'bad'));
g.autoSelect();
for (const id of damaged) assert.ok(![...g.save.tactics.lineup,...g.save.tactics.bench].includes(id));
assert.equal(new Set(g.save.tactics.lineup).size,11);
assert.equal(g.lineupIssues().filter(i => i.kind === 'bad').length,0);
const board = g.save.inbox.find(m => m.action?.kind === 'board');
assert.ok(reply(g,board,'results'));
assert.equal(g.save.boardPledge.target,5);
assert.equal(reply(g,board,'youth'),false);
const who = g.save.tactics.lineup[0], reserve = g.save.tactics.bench.at(-1);
assert.ok(promiseMinutes(g,who));
assert.ok(promiseMinutes(g,reserve));
const next = g.nextFixture();
for (let i=0;i<next.day;i++) g.advance();
assert.equal(g.save.results.filter(r => r.mine).length,0);
assert.equal(g.advance().match,g.save.pendingMatch);
const p = pressQuestion(g,'pre',g.save.pendingMatch), morale = g.state(who).morale;
assert.ok(answerPress(g,p,'protect'));
assert.ok(g.state(who).morale > morale);
assert.equal(pressQuestion(g,'pre',g.save.pendingMatch),null);
const m = g.createUserMatch();
m.state.keyMoments = false;
while (m.state.minute < 45) m.step();
assert.equal(m.state.events.filter(e => e.type === 'halftime').length,1);
assert.equal(m.state.events.at(-1).minute,45);
const side = m.state.home.isUser ? m.state.home : m.state.away;
const off = side.onPitch.find(e => e.slot !== 'GK' && !e.off), on = side.bench[0];
assert.ok(m.substitute(side,off.player.id,on.player.id,off.slot));
side.tactics.mentality = 'attacking';
assert.notEqual(pressingOf({lineHeight:90}).turnover,pressingOf({lineHeight:10}).turnover);
const result = m.runToEnd();
g.finishUserMatch(result); g.finishUserMatch(result);
assert.equal(g.save.results.filter(r => r.mine).length,1);
assert.equal(g.save.table[g.club.id].p,0);
assert.equal(g.save.lastMatchReport.homeGoals,result.homeGoals);
const interviewFixture=g.save.results.find(r=>r.mine);
const fullReport=g.save.lastMatchReport;
const mySide=fullReport.homeId===g.club.id?'home':'away', subject=fullReport.players[mySide][0].id;
for(const [type,eventData,words] of [
  ['goal',{side:mySide,scorer:subject},'scored in minute 37'],
  ['sub',{on:subject},'on in minute 37'],
  ['save',{missedPenalty:subject},'penalty saved in minute 37']
]) {
  g.save.lastMatchReport={...fullReport,events:[{type,minute:37,data:eventData}],motm:null};
  const question=pressQuestion(g,'post',interviewFixture);
  assert.equal(question.playerId,subject);assert.ok(question.question.includes(words));
}
g.save.lastMatchReport={...fullReport,events:[],motm:{side:mySide,id:subject,rating:8.4}};
assert.match(pressQuestion(g,'post',interviewFixture).question,/8\.4 rating/);
g.save.lastMatchReport.day--;
assert.equal(pressQuestion(g,'post',interviewFixture).playerId,undefined);
g.save.lastMatchReport=fullReport;
assert.equal(g.fixtureOn(g.day),null);
assert.ok(g.mySquad().some(p => p.live.season.apps === 1));
assert.equal(g.save.promises.find(p => p.id === who).status,'kept');
g.save.day = 21;
assessPromises(g,[],true);
assert.equal(g.save.promises.find(p => p.id === reserve).status,'broken');
setSetting('muted',false); setSetting('masterVolume',32);
assert.equal(getSettings().masterVolume,32);
assert.equal(getSettings().muted,false);
assert.ok(saveGame(g).ok);
const restored = new Game(data,loadSave(g.save.id));
assert.deepEqual(restored.save.lastMatchReport,g.save.lastMatchReport);
assert.deepEqual(restored.nextFixture(),g.nextFixture());
assert.equal(restored.rng(),g.rng());

for (const edition of [data,await loadEdition('fifa18')]) {
  for (const league of edition.leagues.filter(l => l.clubs.length > 1)) {
    const rng = makeRng(2707);
    const fields = continentalFields(edition,league.clubs);
    const cups = [buildCup(league.clubs,rng,{id:'domestic',name:'Cup'}),...fields.map(f => buildCup(f.ids,rng,f))];
    const cal = buildCalendar(buildFixtures(league.clubs,rng),cups,rng,edition.id === 'fc27'?2026:2017);
    for (const cup of cups) {
      const dates = [...cal.days].filter(([,events]) => events.some(e => e.cup === cup.id)).sort((a,b) => a[0]-b[0]);
      assert.deepEqual(dates.map(([,es]) => es.find(e => e.cup === cup.id).round),cup.roundNames.map((_,i) => i),league.name+' '+cup.name);
      assert.ok(dates.every(([d,es]) => es.length === 1 && d < cal.seasonEnd),league.name+' overlapping fixtures');
    }
  }
}
assert.ok(g.save.cups.champions.alive.includes(g.club.id));
assert.ok(!g.save.cups.europa.alive.includes(g.club.id));
const market = fresh();
const target = market.roster(market.save.leagueClubs.find(id => id !== market.club.id))
  .filter(p => !market.notForSale(p.id)).sort((a,b) => a.value-b.value)[2];
const neg = enquire(market,target.id);
market.advance(); assert.equal(neg.stage,'enquiry');
market.advance(); assert.equal(neg.stage,'club');
neg.delegated = true; negotiationDay(market);
assert.equal(neg.stage,'player');
const seller = market.state(target.id).clubId, fee = neg.agreedFee;
const budget = market.myClubState().budget, sellerBudget = market.save.clubs[seller].budget;
const terms = {wage:neg.demand.wage*2,years:4,role:'important',signOn:1000,agentFee:2000,arrival:'next'};
assert.equal(market.offerTerms(target.id,{...terms,signOn:-1}).ok,false);
assert.equal(neg.attempts,0);
for (let i=0;i<3 && neg.stage === 'player';i++) market.offerTerms(target.id,terms);
assert.equal(neg.stage,'done','seeded personal terms');
assert.equal(market.state(target.id).clubId,seller);
assert.equal(market.myClubState().budget,budget-fee-3000);
const wageLimit = market.myClubState().wageBudget;
market.myClubState().wageBudget = (market.wageBill() + terms.wage + 1000) / 1.25;
assert.ok(market.registrationRoom(1500));
assert.equal(market.registrationRoom(500), null);
market.myClubState().wageBudget = wageLimit;
market.save.day = market.state(target.id).futureMove.day;
market.processArrivals(); market.processArrivals();
assert.equal(market.state(target.id).clubId,market.club.id);
assert.equal(market.myClubState().budget,budget-fee-3000);
assert.equal(market.save.clubs[seller].budget,sellerBudget+fee);
assert.equal(market.state(target.id).contract.wage,terms.wage);
assert.equal(market.save.recordSigning.fee,fee);
assert.equal(market.save.boardPledge,undefined);
// A completed sale, rival offer and dated medical recommendation all settle once.
const outgoing = market.mySquad().find(p => p.id !== target.id && !p.live.loan);
const sale = {id:'seeded-sale',playerId:outgoing.id,fromClubId:seller,fee:100000,expiresDay:market.day+5};
market.save.offersIn.push(sale);
const saleMail = {action:{kind:'sale',offer:sale.id}};
const beforeSale = market.myClubState().budget;
assert.ok(reply(market,saleMail,'accept'));
assert.equal(market.state(outgoing.id).clubId,seller);
assert.equal(market.myClubState().budget,beforeSale+sale.fee);
assert.equal(reply(market,saleMail,'accept'),false);
const scoutGame = fresh();
while (scoutGame.day < 8) scoutGame.advance();
const report = scoutGame.save.inbox.find(m => m.action?.kind === 'scout');
assert.ok(report && reply(scoutGame,report,'track'));
assert.ok(scoutGame.save.shortlist.includes(report.action.player));
const patient = g.state(who);
patient.injury = {days:4};
const medical = {action:{kind:'recovery',player:who}};
assert.ok(reply(g,medical,'fitness'));
assert.equal(patient.training,'fitness');
g.save.table[g.club.id].pts = 200;
const review = g.endSeason();
assert.equal(review.seasonEnd.position,1);
assert.equal(g.endSeason().seasonEnd,review.seasonEnd);
assert.equal(g.save.history.length,1);
assert.equal(g.save.trophies.filter(t => t.name === g.league.name).length,1);
const ranked = standings(g.save.table);
g.startNextSeason();
assert.ok(g.save.cups.champions.alive.includes(ranked[0].clubId));
assert.equal(g.save.seasonNo,1);
assert.equal(g.save.history.length,1);
console.log('Career checks passed: seeded selection, decisions, match accounting, all division calendars, transfers, qualification, cabinet and persistence.');

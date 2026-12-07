// Exercise a managed qualifier, every summer feeder and a save between legs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadEdition} from '../src/core/data.js';
import {Game} from '../src/game/world.js';
import {accessModel,nextAccess} from '../src/game/euroaccess.js';
import {fixtureFacts} from '../src/game/matchfacts.js';

globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(new URL(url),'utf8'))});
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
for(const edition of ['fc27','fifa18']) {
  const data=await loadEdition(edition), classic=edition==='fifa18', model=accessModel(data);
  const archive=data.europe.qualifying;
  const candidate=model.slots.find(s=>s.stage<4 && data.leagueById.get(data.clubById.get(s.key).leagueId)?.playable);
  let game=Game.create(data,{clubId:candidate.key,seed:9127});
  const club=game.club.id, names=Object.keys(archive.rounds);
  assert.equal(Object.values(archive.fixtures).flat().length,classic?362:428);
  let returned=false, first=false;
  const resume=()=>{const snapshot=JSON.stringify(game.save);game=new Game(data,JSON.parse(snapshot));assert.equal(game.club.id,club);};
  while(game.day<70 && names.some(id=>!Object.keys(game.save.cups[id].table).length)) {
    game.advance();
    const pm=game.save.pendingMatch;
    if(!pm)continue;
    if(names.includes(pm.cup) && game.save.cups[pm.cup].round<0) {
      if(pm.decider){resume();returned=true;}else {resume();first=true;}
    }
    game.autoSelect();game.instantSimPendingMatch();
  }
  assert.ok(first && returned,edition+' user played both legs');
  const fields=names.flatMap(id=>Object.keys(game.save.cups[id].table));
  assert.equal(new Set(fields).size,classic?80:108);
  let played=0;
  for(const id of names) {
    const cup=game.save.cups[id], history=cup.results.filter(r=>r.round<0);
    assert.equal(history.length,8);
    for(let i=0;i<4;i++) {
      const first=history[2*i].ties, back=history[2*i+1].ties;
      assert.equal(first.length,archive.rounds[id][i].length);
      for(const t of first) {
        const b=back.find(b=>b.key===t.key);
        assert.equal(b.home,t.away);assert.equal(b.away,t.home);
        assert.deepEqual(b.decider,{home:t.awayGoals,away:t.homeGoals,awayGoals:classic});
        assert.notEqual(model.nation[t.home],model.nation[t.away]);
        assert.equal(game.save.qualifiers.resolved['W'+t.key],b.winner);
        assert.equal(game.save.qualifiers.resolved['L'+t.key],b.home===b.winner?b.away:b.home);
      }
      const raw=archive.rounds[id][i], assigned=ref=>game.save.qualifiers.entries[ref] || game.save.qualifiers.resolved[ref];
      assert.deepEqual(first.flatMap(t=>[t.home,t.away]).sort(),raw.flatMap(t=>[assigned(t.home),assigned(t.away)]).sort());
      played+=2*first.length;
    }
    for(const t of archive.fixtures[id]) {
      const day=(Date.parse(t[0])-Date.UTC(data.startYear,6,1))/86400000;
      assert.ok(fixtureFacts(game,{cup:id,day,home:t[1],away:t[2]}).exact.url.endsWith('/'+t[3]+'/'));
    }
    const n=classic?(id==='champions'?32:48):36;
    assert.equal(Object.keys(cup.table).length,n);
    assert.deepEqual(Object.keys(cup.table).sort(),Object.values(archive.main[id]).map(ref=>game.save.qualifiers.entries[ref] || game.save.qualifiers.resolved[ref]).sort());
  }
  assert.equal(played,classic?362:428);
  // Move last season's domestic champion and cup winner outside the original
  // entry list. Award a titleholder's place to a different association as well.
  const country=model.nation[club], league=game.save.leagueClubs.filter(c=>model.nation[c]===country);
  const table=game.save.table;
  const eligible=league.filter(id=>!model.slots.some(s=>s.key===id));
  const top=eligible[0] || league[0], cupWinner=eligible[1] || league.at(-1);
  for(const row of Object.values(table)){row.pts=0;row.w=0;}
  table[top].pts=100;table[cupWinner].pts=-1;
  game.save.cups.domestic.winner=cupWinner;
  const titleholder=model.slots.find(s=>s.nation!==country && s.cup!=='champions').key;
  game.save.cups.champions.winner=titleholder;
  const next=nextAccess(game);
  assert.equal(next.domestic[country].order[0],top);
  assert.equal(next.awards[top].cup,'champions');
  assert.equal(next.domestic[country].cup,cupWinner);
  assert.equal(next.awards[cupWinner].reason,'Domestic cup winner');
  assert.equal(next.awards[titleholder].cup,'champions');
  assert.equal(next.awards[titleholder].stage,4);
  assert.equal(next.eps.length,classic?0:2);
  assert.ok(Object.values(next.history).every(a=>a.length<=5));
  assert.equal(new Set(Object.values(next.earned)).size,model.slots.length);
  assert.deepEqual(next, nextAccess(game));
  console.log(edition+' · '+played+' completed qualifying legs, both legs playable and reloadable, all transfers and earned places verified');
}

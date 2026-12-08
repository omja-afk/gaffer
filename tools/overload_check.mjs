import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadEdition} from '../src/core/data.js';
import {makeRng} from '../src/core/rng.js';
import {createMatch} from '../src/game/match.js';
import {applyPreset, shapeOf} from '../src/game/tactics.js';
import {Game} from '../src/game/world.js';

globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(new URL(url),'utf8'))});
for (const edition of ['fc27','fifa18']) {
  const db=await loadEdition(edition);
  const club=db.clubs.find(c=>c.name==='Arsenal'), rival=db.clubs.find(c=>c.name==='Liverpool');
  const game=Game.create(db,{clubId:club.id,seed:73023});
  assert.equal(game.save.tactics.preset,'doublePivot');
  assert.equal(shapeOf(game.save.tactics).filter(([p])=>p==='CDM').length,2);
  const old=structuredClone(game.save); delete old.tactics.overload;
  assert.equal(new Game(db,old).save.tactics.overload,undefined);
  for (const preset of ['doublePivot','twinForwards']) {
    applyPreset(game.save.tactics,preset);game.autoSelect();
    function batch(mode, options={}) {
      const final={strong:0,weak:0,crosses:0,layoffs:0,goals:0,xg:0,events:0};
      for(let seed=0;seed<64;seed++){
        const home=game.buildSide(club.id,true),away=game.buildSide(rival.id,false);
        home.tactics.overload=mode;
        away.tactics.width=options.width || 'normal';
        if(options.poor)for(const e of home.onPitch){
          e.player={...e.player,shortPass:40,longPass:40,vision:40,composure:40,positioning:40,acceleration:40};
        }
        const match=createMatch({home,away,rng:makeRng(7140+seed),neutral:true});
        const r=match.runToEnd(), s=r.stats.home;
        for(const e of r.events.filter(e=>e.team==='home' && e.type==='build-up')){
          assert.ok(e.data.provider!==e.data.receiver);
          assert.ok(game.save.tactics.lineup.includes(e.data.provider) || game.save.tactics.bench.includes(e.data.provider));
          final.events++;
        }
        final.strong+=s.strongOverloads;final.weak+=s.weakOverloads;final.layoffs+=s.layoffs;
        final.crosses+=s.overlapCrosses;final.goals+=r.homeGoals;final.xg+=s.xg;
      }
      return final;
    }
    const off=batch('off'), weak=batch('weak'), strong=batch('strong'), read=batch('read');
    const narrow=batch('read',{width:'narrow'}),wide=batch('read',{width:'wide'}),poor=batch('read',{poor:true});
    assert.equal(off.strong+off.weak,0);
    assert.ok(weak.weak && !weak.strong && strong.strong && !strong.weak);
    assert.ok(read.strong && read.weak && read.events && read.crosses && read.layoffs);
    assert.ok(narrow.crosses/(narrow.layoffs+narrow.crosses)>wide.crosses/(wide.layoffs+wide.crosses));
    assert.ok(read.xg>poor.xg && read.layoffs+read.crosses>poor.layoffs+poor.crosses);
    assert.notEqual(read.xg,off.xg);
    assert.deepEqual(batch('read'),read);
    console.log(edition,preset,'64 matches per setup',JSON.stringify(read));
  }
}

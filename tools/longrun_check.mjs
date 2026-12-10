/* Plays a long career headlessly and reports how the world holds up: squad
 * sizes, squad strength by club, and whether the strong clubs stay strong.
 *   node tools/longrun_check.mjs [edition] [club] [seasons]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const store = new Map();
globalThis.localStorage = { getItem:k=>store.has(k)?store.get(k):null, setItem:(k,v)=>store.set(k,String(v)), removeItem:k=>store.delete(k), clear:()=>store.clear() };
globalThis.fetch = async (url) => {
  const raw = String(url).split('?')[0];
  const file = raw.startsWith('file://') ? fileURLToPath(raw) : path.join(ROOT, raw);
  if (!fs.existsSync(file)) return { ok:false, status:404 };
  const text = fs.readFileSync(file,'utf8');
  return { ok:true, status:200, json:async()=>JSON.parse(text), text:async()=>text };
};
const imp = p => import(pathToFileURL(path.join(ROOT,p)).href);
const { loadEdition } = await imp('src/core/data.js');
const { Game } = await imp('src/game/world.js');
const { standings, positionOf } = await imp('src/game/season.js');
const edition = process.argv[2] || 'fc27';
const q = (process.argv[3] || 'liverpool').toLowerCase();
const SEASONS = Number(process.argv[4] || 10);
const data = await loadEdition(edition);
const club = data.clubs.find(c=>c.id.toLowerCase().includes(q)) || data.clubs.find(c=>c.name.toLowerCase().includes(q));
const game = Game.create(data,{clubId:club.id,managerName:'T',nationality:'—',difficulty:'normal',seed:Number(process.argv[5]||2707)});
const strength = cid => { const r = game.roster(cid).map(p=>p.ovr).sort((a,b)=>b-a); return r.slice(0,14).reduce((a,b)=>a+b,0)/Math.max(1,Math.min(14,r.length)); };
const report = () => {
  const clubs = game.save.leagueClubs;
  const rows = clubs.map(c=>({c, n:game.roster(c).length, s:strength(c), y:game.roster(c).filter(p=>p.live.age<=21).length, age:game.roster(c).reduce((a,p)=>a+p.live.age,0)/Math.max(1,game.roster(c).length)}));
  rows.sort((a,b)=>b.s-a.s);
  const sizes = rows.map(r=>r.n);
  const avg = a=>a.reduce((x,y)=>x+y,0)/a.length;
  console.log(`  league squads: min ${Math.min(...sizes)} avg ${avg(sizes).toFixed(1)} max ${Math.max(...sizes)} · strength top ${rows[0].s.toFixed(1)} median ${rows[rows.length>>1].s.toFixed(1)} bottom ${rows.at(-1).s.toFixed(1)} · u21 avg ${avg(rows.map(r=>r.y)).toFixed(1)} · age avg ${avg(rows.map(r=>r.age)).toFixed(1)}`);
  console.log('  strongest: '+rows.slice(0,5).map(r=>`${data.clubById.get(r.c).name} ${r.s.toFixed(1)}`).join(', '));
  const mine = rows.find(r=>r.c===game.club.id); console.log(`  mine: n ${mine?.n} s ${mine?.s.toFixed(1)} rank ${rows.indexOf(mine)+1}`);
  const all = Object.values(game.save.states); console.log(`  world players with club: ${all.filter(s=>s.clubId).length} free: ${all.filter(s=>!s.clubId).length}`);
};
console.log(`${club.name} start`); report();
for (let s=0;s<SEASONS;s++){
  let ended=null, g=0; const t0=Date.now();
  while(g++<3000){ const out=game.advance(); if(out.seasonEnd){ended=out.seasonEnd;break;} if(out.match){ game.autoSelect(); game.instantSimPendingMatch(); } if(game.save.sacked){ const jobs=game.rescueJobs(); if(!jobs.length) throw Error('sacked with no rescue job'); const from=game.club.name; if(!game.takeRescueJob(jobs[0].club.id)) throw Error('rescue job refused'); console.log(`  sacked at ${from}, now at ${game.club.name}`); } }
  const t=standings(game.save.table);
  console.log(`Season ${game.seasonLabel} (${((Date.now()-t0)/1000).toFixed(1)}s) me ${game.club.name} ${positionOf(game.save.table,game.club.id)}th · champs ${data.clubById.get(t[0].clubId).name} ${t[0].pts}pts · board ${(game.myClubState().boardConfidence*100).toFixed(0)}% · save ${(JSON.stringify(game.save).length/1024|0)}KB`);
  report();
  if(!ended) { console.log('  season did not end'); break; }
  game.startNextSeason();
}

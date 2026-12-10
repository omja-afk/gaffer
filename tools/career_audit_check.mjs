/* A long hands-off career, audited every summer.
 *
 * Plays Man Utd for several seasons (sacked managers take the first job
 * offered) and checks the world stays sound: rosters and states agree, no
 * non-finite numbers, ratings within ceilings, squads a sensible size, league
 * rounds at least three days apart, no first-team-quality free agents left
 * unsigned after the summer, and players at their ceiling who play well do
 * see it rise during the season.
 *
 *   node tools/career_audit_check.mjs [seed] [seasons]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const store = new Map();
globalThis.localStorage = { getItem:k=>store.has(k)?store.get(k):null, setItem:(k,v)=>store.set(k,String(v)), removeItem:k=>store.delete(k), clear:()=>store.clear() };
globalThis.fetch = async (url) => { const raw = String(url).split('?')[0]; const file = raw.startsWith('file://') ? fileURLToPath(raw) : path.join(ROOT, raw);
  if (!fs.existsSync(file)) return { ok:false, status:404 }; const text = fs.readFileSync(file,'utf8'); return { ok:true, status:200, json:async()=>JSON.parse(text), text:async()=>text }; };
const imp = p => import(pathToFileURL(path.join(ROOT,p)).href);
const { loadEdition } = await imp('src/core/data.js');
const { Game } = await imp('src/game/world.js');
const { standings, positionOf } = await imp('src/game/season.js');
const data = await loadEdition('fc27');
const club = data.clubs.find(c=>c.id==='manutd-premie');
const game = Game.create(data,{clubId:club.id,managerName:'T',nationality:'—',difficulty:'normal',seed:Number(process.argv[2]||4242)});
const SEASONS = Number(process.argv[3]||4);
const issues = new Map(); const bug = (k, d) => { const e = issues.get(k) || {n:0, ex:[]}; e.n++; if (e.ex.length<4) e.ex.push(d); issues.set(k,e); };
const nameOf = id => game.base(+id)?.name || id;
function audit(tag) {
  const s = game.save; const seen = new Map();
  for (const cid in s.rosters) for (const id of s.rosters[cid]) {
    if (seen.has(id)) bug('player on two rosters', `${tag} ${nameOf(id)} ${seen.get(id)} & ${cid}`); seen.set(id, cid);
    const ps = s.states[id]; if (!ps) { bug('roster id without state', `${tag} ${id} @${cid}`); continue; }
    if (ps.clubId !== cid) bug('state club != roster club', `${tag} ${nameOf(id)} state ${ps.clubId} roster ${cid}`);
    if (new Set(s.rosters[cid]).size !== s.rosters[cid].length) bug('duplicate in roster', `${tag} ${cid}`);
  }
  for (const id in s.states) { const ps = s.states[id];
    for (const k of ['ovr','pot','age','value','fitness','morale','form','sharpness']) if (!Number.isFinite(ps[k])) bug('non-finite '+k, `${tag} ${nameOf(id)} ${ps[k]}`);
    if (ps.ovr > ps.pot) bug('ovr > pot', `${tag} ${nameOf(id)} ${ps.ovr}/${ps.pot}`);
    if (ps.clubId && !seen.has(+id)) bug('state at club but on no roster', `${tag} ${nameOf(id)} ${ps.clubId}`);
    if (ps.contract && (!Number.isFinite(ps.contract.wage) || ps.contract.years < 0)) bug('bad contract', `${tag} ${nameOf(id)} ${JSON.stringify(ps.contract)}`);
    if (ps.loan && !s.rosters[ps.loan.parentClubId] && !game.data.clubById.has(ps.loan.parentClubId)) bug('loan to unknown parent', `${tag} ${nameOf(id)}`);
    if (ps.age > 45) bug('ancient player', `${tag} ${nameOf(id)} ${ps.age}`);
    if (ps.clubId && ps.retired) bug('retired but at club', nameOf(id));
  }
  for (const r of s.retired||[]) if (s.states[r]?.clubId) bug('retired still has club', `${tag} ${nameOf(r)}`);
  for (const cid in s.clubs) { const c = s.clubs[cid]; if (!Number.isFinite(c.budget)) bug('non-finite budget', `${tag} ${cid} ${c.budget}`); }
  const t = s.tactics; const mine = new Set(game.mySquad().map(p=>p.id));
  if (t.lineup.some(id=>id && !mine.has(id))) bug('lineup has non-squad player', tag);
  if (new Set(t.lineup.filter(Boolean)).size !== t.lineup.filter(Boolean).length) bug('lineup duplicate', tag);
  if ((t.bench||[]).some(id=>t.lineup.includes(id))) bug('bench overlaps XI', tag);
  const n = game.mySquad().length; if (n < 18 || n > 40) bug('my squad size odd', `${tag} ${n}`);
  for (const cid of s.leagueClubs) { const n = s.rosters[cid].length; if (n < 18 || n > 38) bug('AI squad size odd', `${tag} ${cid} ${n}`);
    const gk = game.roster(cid).filter(p=>p.pos==='GK').length; if (gk < 2) bug('club with <2 GKs', `${tag} ${cid} ${gk}`); }
}
const devRows = [];
let errors = 0;
for (let season=0; season<SEASONS; season++) {
  const start = {}; for (const id in game.save.states) { const ps = game.save.states[id]; start[id] = {ovr:ps.ovr, pot:ps.pot, age:ps.age, club:ps.clubId}; }
  let ended=null, g=0;
  try {
    while (g++ < 3000) {
      const out = game.advance(); if (out.seasonEnd) { ended = out.seasonEnd; break; }
      delete game.save.talksReady;
      if (game.save.pendingMatch) { game.coverForMatch(); game.instantSimPendingMatch(); }
      if (game.save.sacked) { const jobs=game.rescueJobs(); game.takeRescueJob(jobs[0].club.id); console.log('  sacked → '+game.club.name); }
    }
  } catch (e) { errors++; console.log('EXCEPTION', e.stack.split('\n').slice(0,4).join(' | ')); break; }
  const lbl = game.seasonLabel;
  audit(lbl+' end');
  // in-season dev snapshot (before the review in startNextSeason)
  const pre = {}; for (const id in game.save.states) { const ps=game.save.states[id]; pre[id] = {ovr:ps.ovr, pot:ps.pot, season:ps.season}; }
  const t=standings(game.save.table);
  console.log(`${lbl}: ${game.club.name} ${positionOf(game.save.table,game.club.id)}th · champs ${data.clubById.get(t[0].clubId).name} · budget ${(game.myClubState().budget/1e6).toFixed(0)}m · save ${(JSON.stringify(game.save).length/1024|0)}KB`);
  const clubBefore = {}; for (const id in game.save.states) clubBefore[id] = game.save.states[id].clubId;
  try { game.startNextSeason(); } catch (e) { errors++; console.log('EXCEPTION next season', e.stack.split('\n').slice(0,4).join(' | ')); break; }
  for (const id in pre) { const ps = game.save.states[id]; const a = start[id]; if (!a || !ps || !ps.clubId || !game.save.rosters[ps.clubId]) continue;
    const se = pre[id].season || {}; if (!(se.apps >= 1)) continue;
    devRows.push({ id, season: lbl, age: a.age, ovr0: a.ovr, pot0: a.pot, ovr1: pre[id].ovr, potEnd: ps.pot, potInSeason: pre[id].pot, apps: se.apps, mins: se.minutes||0, avg: se.ratingSum/se.apps, mine: a.club===club.id });
  }
  audit(lbl+' new');
  { const fa = game.freeAgents(); const good = fa.filter(p=>p.ovr>=80);
    const fresh = good.filter(p=>clubBefore[p.id]); const fromTracked = fresh.filter(p=>game.save.rosters[clubBefore[p.id]]).length;
    const L = game.calendar.leagueDays; for (let k=1;k<L.length;k++) if (L[k]-L[k-1] < 3) bug('league rounds under three days apart', `${lbl} days ${L[k-1]}→${L[k]}`);
    for (const p of good) if (p.live.age <= 33) bug('first-team free agent left unsigned', `${lbl} ${p.name} ${p.ovr}/${p.live.age}`);
    console.log(`  free agents ${fa.length} · 80+ ${good.length} (${fresh.length} released this summer, ${fromTracked} from simulated clubs) · top ${good.slice(0,5).map(p=>p.name+' '+p.ovr+'/'+p.live.age).join(', ')}`); }
}
console.log('\nISSUES'); for (const [k,v] of issues) console.log(`  ${k}: ${v.n}  e.g. ${v.ex.join(' ; ')}`);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(devRows));
const inForm = devRows.filter(x=>x.mins>=1500 && x.pot0-x.ovr0<=1 && x.age<=27 && x.avg>=6.9);
const rose = inForm.filter(x=>x.potEnd>x.pot0).length;
let fails = 0; const ok = (label, cond, detail='') => { if (!cond) fails++; console.log(`  ${cond?'ok  ':'FAIL'} ${label}${detail?'  '+detail:''}`); };
console.log('\nchecks');
ok('no exceptions across the career', errors === 0);
ok('world invariants hold every summer', issues.size === 0, [...issues.keys()].join(', '));
ok('in-form players at their ceiling see it rise', inForm.length >= 5 && rose / inForm.length >= 0.5, `${rose}/${inForm.length}`);
console.log(`\n${fails ? 'FAILED' : 'PASSED'}`);
process.exit(fails ? 1 : 0);

import {fmtDate} from '../src/core/fmt.js';
import {GAME_PLANS,PLAN_GROUPS,readGamePlan} from '../src/game/gameplan.js';
import { renderSetup } from '../src/ui/screens/setup.js';
import { closeModal } from '../src/ui/components.js';
import { openPlayer } from '../src/ui/screens/player.js';
// A real DOM, the production screens, an isolated save store and a controllable match clock.
import { audioGesture, crowd } from '../src/core/audio.js';
import { App } from '../src/ui/app.js';
import { Game } from '../src/game/world.js';
import { loadEdition } from '../src/core/data.js';
import { setSetting, getSettings } from '../src/game/save.js';

import { hostedProject, pullSave, listCloudSaves } from '../src/core/cloud.js';
import { saveNow, flushCareer } from '../src/game/cloudsync.js';

const output = document.querySelector('#check');
const root = document.querySelector('#app');
const log = [];
const check = (ok, message) => { if (!ok) throw Error(message); log.push(message); };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, timeout = 5000) {
  const until = performance.now() + timeout;
  while (!check() && performance.now() < until) await pause(25);
}
const button = (label, parent = document) => [...parent.querySelectorAll('button')].find(b => label.test(b.textContent.trim()) || label.test(b.getAttribute('aria-label') || ''));
const press = (label, parent) => {
  const el = button(label,parent);
  if (!el || el.disabled) throw Error('Missing enabled control ' + label);
  el.click();
};
if (!['localhost','127.0.0.1','[::1]'].includes(location.hostname)) throw Error('Run the career harness on localhost.');
const rows = new Map();
const actualFetch = window.fetch.bind(window);
Object.defineProperty(window, 'sessionStorage', { value: {
  getItem: key => key === 'gaffer.cloud.session' ? JSON.stringify({ accessToken:'test', refreshToken:'test',
    userId:'test', expiresAt: Date.now()+3600000 }) : null,
} });
window.fetch = async (url, opts = {}) => {
  if (new URL(url, location.href).origin !== hostedProject.url) return actualFetch(url, opts);
  const endpoint = new URL(url);
  if (!endpoint.pathname.endsWith('/gaffer_saves')) throw Error('Unexpected test endpoint');
  if (opts.body) {
    if (rejectWrites) { rejectedWrites++; return new Response('{}', {status:503}); }
    const row = JSON.parse(opts.body);
    rows.set(row.id, row);
    return Response.json([{updated_at:row.updated_at}]);
  }
  const id = endpoint.searchParams.get('id')?.slice(3);
  return Response.json(id ? [rows.get(id)].filter(Boolean) : [...rows.values()]);
};
let rejectWrites = false, rejectedWrites = 0;
Object.defineProperty(window, 'localStorage', { value: { getItem: () => null, setItem: () => { throw Error('Unexpected local write'); } } });
let copies = 0;
Object.defineProperty(navigator,'clipboard',{value:{writeText:async () => { copies++; },write:async () => { copies++; }}});
const intervals = new Map();
let nextId = 1;
const nativeInterval = window.setInterval, nativeClear = window.clearInterval;
window.setInterval = (fn,ms) => { const id = nextId++; intervals.set(id,{fn,ms}); return id; };
window.clearInterval = id => intervals.delete(id);
// A gallery view pauses the test on a real career screen, using the isolated store above.
const gallery=new URLSearchParams(location.search).get('view');
async function scene(name) {
  if (name!==gallery) return;
  output.hidden=true;
  await document.fonts.ready;
  // Let transient notifications finish before recording a still.
  await pause(['fulltime','halftime','match','transfers','academy','anfield'].includes(name) ? 3800 : 420);
  if(name==='press-room' || name==='mixed-zone')await Promise.all([...document.querySelectorAll('.broadcast-interview img')].map(img=>img.decode().catch(()=>{})));
  document.body.dataset.scene=name;
  await new Promise(()=>{});
}
const close = () => document.querySelector('.modal .x')?.click();
const box = selector => root.querySelector(selector)?.getBoundingClientRect();
async function arsenalRegression(data) {
  const club = data.clubs.find(c=>c.name==='Arsenal');
  const original = Game.create(data,{clubId:club.id,managerName:'Audit Manager',seed:3704});
  const legacy = JSON.parse(JSON.stringify(original.save));
  legacy.tactics.formation='4-4-2-d';delete legacy.openingWagesVersion;
  const g=new Game(data,legacy), desk=new App(root,g,data);
  g.save.momentSeen=1;
  desk.go('tactics');
  check(root.querySelector('.plan-formation b').textContent==='4-4-2 Holding','A retired formation opens with its current display name');
  desk.go('squad');
  check(root.querySelector('select[aria-label="Formation"]')?.selectedOptions[0]?.textContent==='4-4-2 Holding','Team sheet agrees with the saved Tactics formation');
  g.save.tactics.formation='4-3-1-2';g.save.tactics.shape=null;g.autoSelect();desk.go('tactics');
  await document.fonts.ready;
  const boxes=[...root.querySelectorAll('.plan-token small')].map(el=>el.getBoundingClientRect());
  check(boxes.length===11 && boxes.every((a,i)=>a.width>0 && boxes.slice(i+1).every(b=>a.right<=b.left+.5 || b.right<=a.left+.5 || a.bottom<=b.top+.5 || b.bottom<=a.top+.5)),
    'All eleven tactical labels occupy separate rectangles at '+innerWidth+' × '+innerHeight);
  await scene('arsenal-tactics');
  const p=g.mySquad().find(p=>p.id===232580) || g.mySquad().find(p=>p.pos==='CB');
  desk.squadView={tab:'hub',hub:'attributes',sel:p.id};desk.go('squad');
  const choose=(selector,value,scope=root)=>{
    const el=scope.querySelector(selector);
    el.value=value;el.dispatchEvent(new Event('change'));
  };
  for(const [i,key] of ['sprintSpeed','finishing','standTackle'].entries()) choose('[aria-label="Focus attribute '+(i+1)+'"]',key);
  check(root.querySelector('.development-editor').textContent.includes('physical condition points per week'),'Three chosen skills show their weekly rate and physical condition cost');
  press(/^Start skill focus$/);
  check(g.state(p.id).plan.keys.length===3 && root.querySelector('.development-editor progress').value===0,'Starting a focus immediately shows its saved progress');
  await scene('arsenal-development');
  press(/^Set a plan$/,root.querySelector('.hub-list'));check(!!document.querySelector('.profile-content .development-editor'),'Set a plan opens the Development tab');close();
  press(/^Cancel plan$/,root.querySelector('.development-editor'));
  check(!g.state(p.id).plan,'Squad Hub cancels the selected player’s plan');
  desk.marketTab='talks';desk.go('market');
  check(root.textContent.includes('No bids of yours') && !root.textContent.includes('an answer from you'),'Empty Buying lane excludes renewal actions');
  g.post('transfer','Everton complete signing','Everton have signed Sels.');desk.inboxSel=g.save.inbox[0].id;desk.go('inbox');
  check(!root.querySelector('.mail-detail button'),'Third-party transfer news has no unrelated action');
  desk.marketTab='search';desk.go('market');
  const expensive=[...root.querySelectorAll('.recruit-results tbody tr')].find(tr=>tr.querySelector('.over-budget'));
  check(expensive?.querySelector('td:last-child .pri')?.disabled,'Over-budget players have a disabled cash Buy button');
  expensive.click();
  if (!button(/^Negotiate instalments$/,root)?.disabled) {
    press(/^Negotiate instalments$/);check(desk.negDraft.instalments>1,'Financed approach sets a funded first payment');
  }
  const target=original.nextFixture().day;
  await desk.runTo(target,{playMatch:true});
  // An enquiry opened above can be answered on the way, which stops the run to offer talks.
  while (g.day < target && button(/^Later$/)) { press(/^Later$/); await desk.runTo(target,{playMatch:true}); }
  check(g.day===target && !!g.save.pendingMatch,'Manual next-match action leaves this fixture playable');
  desk.calView={tab:'month',month:null};desk.go('calendar');
  let next=g.nextFixture(g.day+1);
  const date=next.day;
  const endMonth=root.querySelector('[data-sim-day="'+date+'"]');
  if (!endMonth) press(/^›$/);
  const dayButton=root.querySelector('[data-sim-day="'+date+'"]');
  check(!!dayButton && dayButton.getAttribute('aria-label').includes(fmtDate(g.startYear,date,'day')),'A future fixture date is keyboard-accessible on the calendar');
  dayButton.click();dayButton.click();
  while(desk.advancing) await pause(15);
  const results=g.save.results.filter(r=>r.mine);
  check(g.day===date && !g.save.pendingMatch && desk.screen==='calendar' && [target,date].every(d=>results.filter(r=>r.day===d).length===1),'Clicking a future fixture from a pending match simulates both dates exactly once');
  await flushCareer(g);
  check(g.save.lastMatchReport.day===date && g.mySquad().some(p=>p.live.season.minutes>0) && (await pullSave(g.save.id)).day===date,'Calendar simulation records match reports, player minutes and the selected save date');
  await scene('arsenal-calendar');
  const liveFixture=g.nextFixture(g.day+1);
  await desk.runTo(liveFixture.day+14);
  check(g.day===liveFixture.day+14 && !g.save.pendingMatch && g.save.table[g.club.id].p>0 &&
    g.save.results.some(r=>r.mine && r.type==='league'),'Longer date jumps cross the league opener and update the standings');
}
// Exercise a multi-month jump through the calendar button on a separate saved slot.
async function longCalendarJump(data) {
  const club=data.clubs.find(c=>c.name==='Arsenal');
  const source=Game.create(data,{clubId:club.id,managerName:'Calendar test',seed:3704});
  while(source.save.pendingMatch?.type!=='league') {
    if(source.save.pendingMatch) source.instantSimPendingMatch();
    source.advance();
  }
  source.save.momentSeen=source.save.moments?.at(-1)?.id || 0;
  await saveNow(source);
  const original=await pullSave(source.save.id), frozen=JSON.stringify(original);
  const saved=structuredClone(original);saved.id+='-jump';
  const g=new Game(data,saved), desk=new App(root,g,data);
  const prospect=g.mySquad().filter(p=>p.pos!=='GK' && !p.live.injury && !p.live.plan)
    .sort((a,b)=>a.age-b.age || b.pot-a.pot)[0];
  const name=prospect.name, before=prospect.ovr, skill=prospect.finishing;
  const {startSkillFocus}=await import('../src/game/development.js');
  const {trainingById}=await import('../src/game/progress.js');
  check(startSkillFocus(prospect.live,g.base(prospect.id),['finishing'],trainingById(prospect.live.training)),'Set individual development on the isolated copy');
  const row=g.save.table[club.id], previous={...row};
  const start=g.day, target=start+100;
  const endDate=new Date(Date.UTC(g.startYear,6,1+target));
  desk.calView={tab:'month',month:endDate.getUTCFullYear()*12+endDate.getUTCMonth()};desk.go('calendar');
  const button=root.querySelector('[data-sim-day="'+target+'"]');
  check(!!g.save.pendingMatch && !!button,'Calendar destination available with the league opener pending');
  button.click();
  while(desk.advancing) await pause(20);
  // The opener is on the starting date and is still awaiting its result.
  const priorResults=new Set(original.results.map(resultKey));
  function resultKey(r){return [r.day,r.competition,r.homeId,r.awayId].join('|');}
  const matches=g.save.results.filter(r=>r.mine && !priorResults.has(resultKey(r)));
  const league=matches.filter(r=>r.type==='league'),cup=matches.filter(r=>r.type==='cup');
  const summary={w:0,d:0,l:0,gf:0,ga:0};
  for(const m of league) {
    const home=m.homeId===club.id,gf=home?m.hg:m.ag,ga=home?m.ag:m.hg;
    summary.gf+=gf;summary.ga+=ga;summary[gf>ga?'w':gf<ga?'l':'d']++;
  }
  await flushCareer(g);
  check(g.day===target && !g.save.pendingMatch && desk.screen==='calendar' && (await pullSave(saved.id)).day===target,'Calendar reaches and saves the exact 100-day destination');
  check(matches.length===new Set(matches.map(resultKey)).size && matches.every(m=>m.day>=start && m.day<=target) && league.length>=10 && cup.length>=2,'League and cup results are settled once within the requested interval');
  for(const [k,n] of Object.entries({...summary,p:league.length,pts:summary.w*3+summary.d})) check(row[k]-previous[k]===n,'Standings reconcile to recorded fixtures · '+k);
  const player=g.player(prospect.id);
  check(player.live.lastSkillFocus?.includes('finishing') && player.finishing>skill && player.ovr>=before,'Individual focus completed and finishing increased during simulation');
  check(JSON.stringify(await pullSave(original.id))===frozen,'Original test save remains byte-for-byte unchanged');
  const detail={from:fmtDate(g.startYear,start),to:fmtDate(g.startYear,target),fixtures:matches.length,league:league.length,
    cups:Object.fromEntries([...new Set(cup.map(r=>r.competition.split(' · ')[0]))].map(c=>[c,cup.filter(r=>r.competition.split(' · ')[0]===c).length])),
    record:summary,pointsBefore:previous.pts,pointsAfter:row.pts,player:name,ovr:[before,player.ovr],finishing:[skill,player.finishing]};
  output.dataset.jump=JSON.stringify(detail);
  console.info('Calendar check',JSON.stringify(detail));
}
async function mediaScreens(data) {
  const edition=data.meta.id, contemporary=edition==='fc27';
  const club=data.clubs.find(c=>c.name===(contemporary?'Juventus':'Leicester City'));
  const g=Game.create(data,{clubId:club.id,managerName:'Media check',seed:1504});
  g.save.momentSeen=g.save.moments?.at(-1)?.id || 0;
  const app=new App(root,g,data);
  setSetting('portraits',true);
  app.go('hub');closeModal();
  const hubBadge=root.querySelector('.league-symbol img.archive-badge');
  await hubBadge.decode();
  check(hubBadge.naturalWidth>0 && hubBadge.title===g.league.name,'Touchline displays the managed league logo');
  app.go('table');
  const cupTab=[...root.querySelectorAll('.subtabs button')].find(b=>b.textContent==='Champions League');
  cupTab.click();
  const cupLogo=root.querySelector('h1 img.archive-badge');await cupLogo.decode();
  check(cupLogo.title==='Champions League','European standings display the selected competition logo');
  cupLogo.dispatchEvent(new Event('error'));
  check(root.querySelector('h1').textContent==='Champions League' && !!root.querySelector('h1 svg'),
    'The competition title stays readable when its logo fails to load');
  app.go('squad');
  const squadPhotos=[...root.querySelectorAll('.sq-slot .fc img.portrait')];
  check(squadPhotos.length>0,'Squad displays archived player photos');
  await Promise.all(squadPhotos.map(img=>{img.loading='eager';return img.decode();}));
  if (contemporary) check(squadPhotos.some(img=>img.alt.includes('Yıldız')),'Yıldız photo loads on his Juventus squad card');
  app.go('market');
  const apply=(el,value,event)=>{el.value=value;el.dispatchEvent(new Event(event));};
  const flags=[
    ['#scout-league',contemporary?'Premier League':'English Premier League'],
    ['#scout-nation','England']
  ];
  for (const [selector,value] of flags) {
    apply(root.querySelector(selector),value,'change');
    const label=root.querySelector('label[for="'+selector.slice(1)+'"]');
    const mark=label.querySelector('img.archive-badge');await mark.decode();
    check(mark.title===(selector==='#scout-league'?value:value+' national team') && mark.naturalWidth>0,'Recruitment displays the selected emblem for '+selector);
    const img=label.querySelector('img.local-flag');
    await img.decode();
    check(img.src.endsWith('/gb-eng.webp') && img.naturalWidth>0,'England flag loads for '+selector);
    if (selector==='#scout-nation') {
      mark.dispatchEvent(new Event('error'));
      check(!label.querySelector('img.archive-badge') && img.naturalWidth>0 && root.querySelector(selector).value==='England',
        'The selected country stays identifiable when its team emblem fails to load');
    }
    apply(root.querySelector(selector),'','change');
  }
  const signingName=contemporary?'Calvin Ramsay':'Jonathan Spector';
  apply(root.querySelector('[placeholder="Search players…"]'),signingName,'input');
  await pause(350);
  const signing=data.players.find(player=>player.fullName===signingName);
  const signingPhoto=root.querySelector('.recruit-art img.portrait');
  await signingPhoto.decode();
  check(signingPhoto.dataset.art===data.photos[signing.id] && signingPhoto.naturalWidth>0,
    'Recruitment loads the credited photograph of '+signingName);
  if (contemporary) {
    // Recruitment excludes the managed club's own players.
    const arsenal=data.clubs.find(c=>c.name==='Arsenal');
    const scoutingGame=Game.create(data,{clubId:arsenal.id,seed:1505});
    scoutingGame.save.momentSeen=scoutingGame.save.moments?.at(-1)?.id || 0;
    const scout=new App(root,scoutingGame,data);
    scout.go('hub');closeModal();scout.go('market');
    apply(root.querySelector('[placeholder="Search players…"]'),'kenan yildiz','input');
    await pause(350);
    const img=root.querySelector('.recruit-art img.portrait');
    await img.decode();
    check(img.dataset.art===data.photos[277954] && img.naturalWidth>0,'ASCII name search loads the credited Yıldız photo in Recruitment');
  }
}
async function run() {
  const params=new URLSearchParams(location.search);
  const edition=(gallery?.startsWith('career-') || ['calendar-distance','media-archive'].includes(gallery)) && params.get('edition')==='fifa18' ? 'fifa18' : 'fc27';
  const data = await loadEdition(edition);
  if (gallery==='media-archive') {await mediaScreens(data);return;}
  if (gallery==='calendar-distance') {await longCalendarJump(data);return;}
  const club = data.clubs.find(c => c.name === 'Liverpool');
  const game = Game.create(data,{clubId:club.id,managerName:'Regression Manager',seed:2707});
  const app = new App(root,game,data);
  setSetting('watchOnly',true); setSetting('portraits',!!gallery); setSetting('tacticalView',false);
  if(gallery?.startsWith('arsenal-')) {await arsenalRegression(data);return;}
  if(gallery?.startsWith('career-')) {
    const clubName=new URLSearchParams(location.search).get('club');
    const chosen=data.clubs.find(x=>x.name===clubName) || club;
    const game=Game.create(data,{clubId:chosen.id,managerName:'Alex Morgan',face:1,avatar:'Suit',seed:2707});
    const app=new App(root,game,data), view=gallery.slice(7);
    app.go('hub');await pause(20);
    if(view!=='appointment') {
      closeModal();
      if(view==='signing') {
        const p=game.freeAgents().filter(x=>x.pos!=='GK').find(x=>game.registrationRoom(x.wage)==null);
        game.signFreeAgent(p.id,{years:3,wage:p.wage});app.go('market');
      } else if(view==='departure') {
        const player=game.mySquad().find(x=>x.id===262621) || game.mySquad()[0];
        const buyer=game.save.leagueClubs.find(id=>id!==chosen.id && game.save.clubs[id].budget>=player.value);
        game.save.offersIn.push({id:'gallery',playerId:player.id,fee:player.value,fromClubId:buyer,ask:player.value,expiresDay:14});
        app.marketTab='offers';app.go('market');press(/^Accept €/);
      } else if(view==='trophy'){
        game.save.table[chosen.id].pts=90;
        game.save.day=game.calendar.seasonEnd;
        game.endSeason();app.go('career');
      } else if(view==='finances' && clubName){
        game.upgradeAcademy('facility');
        app.go('finances');
      } else if(view==='squad'){app.go('squad');root.querySelectorAll('.sq-slot .fc')[3].click();}
      else app.go(view);
    }
    await scene(gallery);
  }
  if (gallery === 'leicester') {
    const foxes = data.clubs.find(c => c.name === 'Leicester City');
    const demo = Game.create(data,{clubId:foxes.id,managerName:'Leicester',seed:804});
    const sheet = new App(root,demo,data);
    sheet.squadView={tab:'pitch',hub:'status',filter:'all'}; demo.save.momentSeen=1;sheet.go('squad');
    await scene('leicester');
  }
  await saveNow(game);
  renderSetup(root,{saves:(await listCloudSaves()).filter(row=>row.id===game.save.id),onStart:()=>{},onLoad:()=>{}});
  await pause(60);
  check(root.querySelectorAll('h1').length===1 && root.querySelector('.save-open')?.textContent.includes(game.club.name) && !!root.querySelector('.save-open .crest'),'Entry shows club, crest and season from the account slot');
  const entryTitles = [...root.querySelectorAll('.entry-action-copy b')];
  check(entryTitles.length === 2 && entryTitles.every(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1), 'Continue and new career titles fit their buttons');
  await scene('entry');
  press(/New career/i); await pause(40);
  check(root.querySelectorAll('.league-picks .pick').length===data.leagues.filter(l=>l.playable).length,'League groups contain every playable division');
  const englandPicker=root.querySelector('.league-picks img[alt="England"]');
  await englandPicker.decode();check(englandPicker.naturalWidth>0,'England flag loads in the division picker');
  root.querySelector('.league-picks button').click();
  root.querySelector('button.pick, .pick').click();
  const nation=root.querySelector('[list="manager-nations"]');
  check(!!nation && !!document.getElementById('manager-nations') && !!root.querySelector('.appearance-editor .coach-art'),'Manager setup provides searchable countries and an outfit preview');
  rejectWrites=true;
  app.render();
  await until(() => rejectedWrites > 0 && !app.savingMoment);
  check(!document.querySelector('.career-film') && !game.save.momentSeen,'A failed save holds back the presentation and preserves its place');
  rejectWrites=false;
  app.refresh();await until(() => document.querySelector('.career-film[data-kind=appointment]'));
  check(document.querySelector('.career-film[data-kind=appointment]') && (await pullSave(game.save.id)).momentSeen===1,'Appointment is durably recorded before presentation');
  press(/^Skip presentation$/);
  app.refresh();await pause(10);
  check(!document.querySelector('.career-film') && root.querySelectorAll('.primary-sections .tab').length===5,'Five primary destinations and no repeated appointment');
  for (const name of ['Touchline','Team Room','Recruitment','Clubhouse','Identity']) {
    press(new RegExp('^'+name+'$'),root.querySelector('.primary-sections'));
    check(root.querySelectorAll('.context-sections').length===1 && !root.querySelector('.career-tiles,.career-legend') &&
      root.querySelector('.context-sections').getAttribute('aria-label')===name+' destinations',
      name+' has a single consistent subsection menu');
  }
  app.go('hub');
  check(root.querySelector('.central-standings tr.managed') && root.querySelectorAll('.fixture-side').length===2,'Central opens on live standings and two opposing clubs');
  const fixturePanel=box('.central-fixture');
  check([...root.querySelectorAll('.fixture-side')].every(el=>el.getBoundingClientRect().right<=fixturePanel.right),'Both clubs fit inside the fixture panel');
  await scene('hub');
  app.squadView={tab:'pitch',hub:'status',filter:'all'};app.go('squad');await pause(90);
  const allCards=[...root.querySelectorAll('.sq-slot')].map(el=>el.getBoundingClientRect());
  const field=box('.sq-pitch');
  if(innerWidth>=1000){
    check(allCards.length===11 && allCards.every(b=>b.top>=field.top-1 && b.bottom<=field.bottom+1 && b.left>=field.left-1 && b.right<=field.right+1) && box('.bench-strip').bottom<=innerHeight,'All eleven cards and the complete bench fit inside the desktop viewport');
    const pitchAndBench = [...root.querySelectorAll('.sq-slot .fc, .bench-strip .fc')].filter(card => card.querySelector('.fc-pic'));
    check(pitchAndBench.length >= 18 && pitchAndBench.every(card => {
      const rect = selector => card.querySelector(selector).getBoundingClientRect();
      const face = rect('.fc-pic'), name = rect('.fc-name'), fitness = rect('.fc-cond');
      return card.querySelector('.meter i')?.getBoundingClientRect().width > 0 && face.height >= 46 && face.bottom <= name.top + 1 && name.bottom <= fitness.top + 1;
    }), 'Starting and bench cards show full portraits above separate names and fitness bars');
    check(!allCards.some((a,i)=>allCards.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>2 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)),'No formation cards overlap');
  }
  await scene('team');
  const formation=game.save.tactics.formation;
  if(innerWidth>=1000){
    const choices=[...root.querySelector('[aria-label=Formation]').options].map(o=>o.value);
    for(const value of choices){
      const menu=root.querySelector('[aria-label=Formation]');menu.value=value;menu.dispatchEvent(new Event('change'));await pause(7);
      const boxes=[...root.querySelectorAll('.sq-slot')].map(el=>el.getBoundingClientRect());
      if(boxes.length!==11 || boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>2 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2))) throw Error('Overlapping slots in '+value);
    }
    const menu=root.querySelector('[aria-label=Formation]');menu.value=formation;menu.dispatchEvent(new Event('change'));
    check(true,'Every supported formation keeps eleven distinct desktop slots');
  }
  const dragSource=root.querySelector('.bench-strip [draggable=true]');
  const dragTarget=root.querySelector('.sq-slot[data-index="3"]');
  const entrant=+dragSource.dataset.id, dataTransfer=new DataTransfer();
  dragSource.dispatchEvent(new DragEvent('dragstart',{dataTransfer,bubbles:true}));
  check(dragTarget.classList.contains('valid-drop'),'Dragging a substitute marks valid targets');
  dragTarget.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
  check(game.save.tactics.lineup[3]===entrant,'Dropping a player updates the selected slot');
  dragSource.dispatchEvent(new DragEvent('dragend',{dataTransfer,bubbles:true}));
  game.state(entrant).bannedMatches=1;app.refresh();press(/selection issues?/i);press(/^Choose replacement$/);check(document.querySelector('.modal select').value===String(entrant),'Issue action targets the unavailable player');
  close();game.state(entrant).bannedMatches=0;game.autoSelect();app.refresh();
  root.querySelector('.sheet-drawer summary').click();check(root.querySelector('.sheet-drawer').open,'Reserves drawer opens');
  press(/^Swap players$/);const original=game.save.tactics.lineup[0],backup=game.save.tactics.bench[0];press(/^Swap$/,document.querySelector('.modal'));
  check(game.save.tactics.lineup[0]===backup && game.save.tactics.bench.includes(original),'Keyboard swap exchanges an XI player and a substitute in the save');
  game.autoSelect();app.go('squad');root.querySelector('.sq-slot .fc').click();
  check(root.querySelector('.sheet-detail h2').textContent===game.player(game.save.tactics.lineup[0]).name && !document.querySelector('.modal'),'Squad selection updates the adjacent player panel');
  press(/^Full profile$/);
  const radar=document.querySelector('.player-radar polygon.pr-shape');
  check(radar?.getAttribute('points').split(' ').length===6 && !radar.getAttribute('points').includes('NaN') && document.querySelector('.player-book').firstChild.classList.contains('pcard'),'Player identity and six measured attributes open together');
  await scene('profile');
  for(const tab of ['Attributes','Season','Contract','Development']) {press(new RegExp('^'+tab+'$'),document.querySelector('.profile-nav'));check(!!document.querySelector('.profile-content').firstElementChild,'Player tab opens · '+tab);}
  close();
  press(/^Squad Hub$/);
  for (const dir of [1,-1]) {
    const menu=root.querySelector('[aria-label="Squad order"]');menu.value=String(dir);menu.dispatchEvent(new Event('change'));
    const head=root.querySelector('.hub-list th[aria-sort]'), col=head.cellIndex;
    const ages=[...root.querySelectorAll('.hub-list tbody tr')].map(row=>Number(row.cells[col].textContent));
    check(head.textContent.includes('Age') && ages.length===game.mySquad().length &&
      ages.every((a,i)=>a>0 && (!i || dir*(a-ages[i-1])>=0)),'Squad ages sort '+(dir===1?'youngest':'oldest')+' first');
    if(dir===1)await scene('squad-age');
  }
  app.go('tactics');check(!!root.querySelector('.coaching-grid') && root.textContent.includes('Set pieces'),'Coaching, shape and set pieces open in Tactics');
  const previousTactics=structuredClone(game.save.tactics);
  const desk=root.querySelector('.plan-desk');
  const action=(panel,key)=>panel.querySelector('[data-action="'+key+'"]').click();
  for(const {id} of GAME_PLANS){
    action(desk,'preset-'+id);
    check(desk.querySelector('[data-action="preset-'+id+'"]').getAttribute('aria-pressed')==='true','Select '+id+' as a tactical draft');
  }
  press(/^Reset$/,desk);
  for(const [i,[section,rows]] of PLAN_GROUPS.entries()){
    action(desk,'group-'+i);
    for(const [key] of rows){
      const before=desk.querySelector('[data-instruction="'+key+'"] .plan-level b').textContent;
      desk.querySelector('[data-instruction="'+key+'"] button:not(:disabled)').click();
      check(desk.querySelector('[data-instruction="'+key+'"] .plan-level b').textContent!==before,section+' '+key+' updates through its control');
    }
  }
  check(JSON.stringify(game.save.tactics)===JSON.stringify(previousTactics),'Draft controls leave saved tactics intact until applied');
  const preset=gallery==='tactics-offence'?'control':'counter';
  action(desk,'preset-'+preset);action(desk,'group-'+(gallery==='tactics-offence'?1:0));
  desk.querySelector('.plan-apply').click();
  const chosen=GAME_PLANS.find(p=>p.id===preset).values;
  check(Object.entries(chosen).every(([k,v])=>readGamePlan(game.save.tactics)[k]===v),'Apply persists all twelve instructions to the career');
  check(desk.querySelectorAll('.plan-token').length===11,'Tactical preview shows the selected XI');
  if(innerWidth>=1366){
    const bounds=desk.getBoundingClientRect();
    check(bounds.left>=0 && bounds.right<=innerWidth && bounds.bottom<=innerHeight,'Presets, instructions, pitch and Apply all fit the desktop viewport');
  }
  await scene('tactics');await scene('tactics-offence');
  app.go('tactics');
  check(root.querySelector('[data-action="preset-counter"]').getAttribute('aria-pressed')==='true','Applied preset survives leaving and reopening Tactics');
  game.save.tactics=previousTactics;app.autosave();
  app.go('hub');
  check(root.textContent.includes('Regression Manager'),'Fresh career opens on its manager and club');
  const first = root.querySelector('.btn-advance');
  first.click(); first.click(); await pause(60);
  check(game.day === 1 && !game.save.pendingMatch,'Double click advances one day');
  check(copies === 0,'Advance leaves the clipboard untouched');
  await app.runTo(10);
  const bad = game.save.tactics.lineup[1];
  game.state(bad).bannedMatches = 2;
  app.advanceAfter = 0; app.advance();
  press(/^Advance anyway$/); await pause(70);
  check(!game.save.tactics.lineup.includes(bad) && game.day === 11,'Assistant action repairs selection before advancing');
  await Promise.all([app.runTo(12,{playMatch:true}),app.runTo(12,{playMatch:true})]);
  check(game.day === 12 && app.screen === 'prematch' && !game.save.results.some(r=>r.mine),'Choosing the next match opens pre-match');
  check(root.textContent.includes('Team sheets and previous meetings'),'Both team sheets render in pre-match');
  await scene('prematch');
  if(innerWidth>=1000) check([...root.querySelector('.brief-columns').children].every(el=>el.getBoundingClientRect().bottom<=innerHeight),'All three pre-match panels fit the desktop viewport');
  const kitSelect=root.querySelector('.strip-choice select'),opt=[...kitSelect.options].find(o=>o.value==='home');
  kitSelect.value=opt.value;kitSelect.dispatchEvent(new Event('change'));
  check(game.save.pendingMatch.kitSelection.home==='home','Pre-match saves the selected home shirt');
  check(root.querySelectorAll('.brief-columns>.panel').length===3 && !!root.querySelector('.mini-xi') && !!root.querySelector('.btn-jump'),'Matchday shows three preparation areas and allows simulating onward');
  check([...root.querySelectorAll('.talk')].every(b=>b.scrollHeight<=b.clientHeight+2),'Team-talk quotes fit their buttons');
  press(/^Meet the press$/);
  const pre=document.querySelector('.press-room');
  const onScreen=room=>{
    const box=room.closest('.modal').getBoundingClientRect();
    return box.left>=0 && box.right<=innerWidth+1 && room.scrollWidth<=room.clientWidth+1;
  };
  check(onScreen(pre),'Press conference stays inside the viewport');
  await Promise.all([...pre.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
  await until(() => pre.querySelectorAll('[data-media=ready]').length === 2);
  check(pre.querySelectorAll('.interview-answer').length===4 && pre.querySelectorAll('[data-media=ready]').length===2,'Press scene shows the manager, correspondent and four replies');
  check(!!button(getSettings().muted ? /^Unmute sound$/ : /^Mute sound$/,pre),'Interview sound control matches the saved sound setting');
  await scene('press-room');
  setSetting('mediaMotion',false);close();press(/^Meet the press$/);
  check(!document.querySelector('.interview-stage').classList.contains('moving'),'Interview honours saved motion preference on reopening');
  setSetting('mediaMotion',true); for(const img of document.querySelectorAll('.interview-stage img'))img.dispatchEvent(new Event('error'));
  check(document.querySelectorAll('.interview-stage [data-media=unavailable]').length===2 && !document.querySelector('.interview-stage img'),'Failed photographs switch to both fallbacks');
  press(/^Back the players$/);
  check(document.querySelector('.press-outcome').textContent.includes('Board confidence'),'Press scene displays the applied response after media failure');
  document.querySelector('.modal .x').click();
  check(game.save.manager.style === 'Player advocate','Pre-match press response changes manager identity');
  press(/^Kick off/);
  const match = app.liveMatch, ui = app.matchUI;
  press(/^Tactical View$|^Commentary Only$/); // enable the previously disabled tactical pitch
  check(match.colours.home.kit===game.data.clubById.get(game.save.pendingMatch.home).shirts.home[0],'The live engine view wears the shirt selected before kick-off');
  const pitchBefore=box('.md-stage').height;

  press(/^Lineups$/);check(!!root.querySelector('.md-sheet'),'Lineups expose live performance');
  press(/^Momentum$/);check(root.querySelectorAll('.momentum-row').length===6,'Momentum bins span 90 minutes');
  press(/^Stats$/);
  check(intervals.get(ui.timer)?.ms === 1150,'Normal match pace is 1,150 ms per minute');
  // Exercise the embedded browser's alternative to native fullscreen deterministically.
  const nativeFullscreen = document.documentElement.requestFullscreen;
  document.documentElement.requestFullscreen = async () => { throw Error('Unavailable in embed'); };
  press(/^Full screen$/); await pause(0);
  check(!!root.querySelector('.match-theatre'), 'Embedded fullscreen expands the tactical pitch');
  press(/^Exit full screen$/); document.documentElement.requestFullscreen = nativeFullscreen;
  intervals.get(ui.timer).fn();
  check(root.querySelector('.md-sb-clock').textContent === '01:00','Event minute and scoreboard agree');
  press(/^Fast$/);
  check(intervals.get(ui.timer)?.ms === 470,'Fast match pace is 470 ms per minute');
  if (gallery==='match') {while(ui.playing && match.state.minute<17) intervals.get(ui.timer).fn();await scene('match');}
  while (ui.playing && match.state.minute < 55) intervals.get(ui.timer).fn();
  check(match.state.minute === 45 && !ui.playing && !ui.timer,'Watch-only stops at half-time');
  check(Math.abs(pitchBefore-box('.md-stage').height)<2 && !root.querySelector('.md-moment.on') && root.querySelectorAll('.interval-ratings>div').length>0,'Interval preserves pitch dimensions and displays first-half ratings');
  await scene('halftime');
  const side = match.state.home.isUser ? match.state.home : match.state.away;
  const subsBefore = side.subsLeft;
  press(/^Encourage$/);
  press(/^Substitutions/);
  const lists = document.querySelectorAll('.sub-col');
  lists[0].querySelectorAll('.sub-row')[1].click();
  lists[1].querySelector('.sub-row').click();
  press(/^Make the change$/);
  check(app.matchSim.men.some(p=>p.id===side.subsMade.at(-1).on) && !app.matchSim.men.some(p=>p.id===side.subsMade.at(-1).off),'Tactical pitch swaps the same players as the match engine');
  check(side.subsLeft === subsBefore - 1,'Half-time substitution changes the live team');
  press(/^Back to Match$/);
  press(/^Touchline/);
  const touchline=document.querySelector('.modal .plan-desk');
  action(touchline,'preset-attacking');touchline.querySelector('.plan-apply').click();
  press(/^Back to Match$/);
  check(side.tactics.gamePlan === 'attacking' && side.tactics.mentality === game.save.tactics.mentality && match.state.minute === 45,'Tactical change reaches engine during interval');
  press(/^Start second half$/); intervals.get(ui.timer).fn();
  check(side.plan.mentality===2 && side.plan.trap===1,'Second half consumes the applied attacking game plan');
  while (ui.playing && match.state.minute < 102) intervals.get(ui.timer).fn();
  await pause(550);
  const result = game.save.results.find(r=>r.mine);
  check(game.save.pendingMatch === null && match.state.finished && result.hg === match.state.home.goals && result.ag === match.state.away.goals,'Full-time recorded once and agrees with scoreboard');
  check(document.querySelectorAll('.ft-stat .fact-track').length===6 && document.querySelectorAll('.consequence-grid>div').length===4,'Full-time facts and career consequences render');
  check(document.querySelectorAll('.final-score .goal-list').length===2 && [...document.querySelectorAll('.final-score .goal-list')].map(el=>el.textContent).join(' ').split('′').length-1===result.hg+result.ag,'Final scorer rows have one minute for every goal');
  const tacticalFacts=document.querySelector('.modal .tactical-facts');
  check(tacticalFacts?.tBodies[0]?.rows.length===6 && Number(tacticalFacts.tBodies[0].rows[0].cells[0].textContent)===match.state.home.stats.throughBalls,'Full-time tactical breakdown matches the recorded actions');
  await scene('fulltime');
  press(/^Post-match interview$/);
  const mixed=document.querySelector('.modal .press-room'), focal=mixed.querySelector('.interview-player');
  check(onScreen(mixed),'Mixed zone stays inside the viewport');
  await Promise.all([...mixed.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
  await until(() => mixed.querySelectorAll('[data-media=ready]').length === 2);
  check(mixed.querySelectorAll('[data-media=ready]').length===2 && mixed.querySelector('.interview-score b').textContent===result.hg+' – '+result.ag && mixed.textContent.includes(result.competition),'Mixed zone shows its own camera, manager, final score and competition');
  check(!!focal && mixed.querySelector('blockquote').textContent.includes(focal.querySelector('small').textContent),'Post-match portrait belongs to the named player in the match question');
  await scene('mixed-zone');
  press(/^Challenge the squad$/);check(mixed.querySelector('.press-outcome').textContent.includes('Average squad morale') && game.save.manager.style==='Demanding','Post-match choice applies and displays the recorded consequences');press(/^Return to report$/);
  await flushCareer(game);
  check((await pullSave(game.save.id)).lastMatchReport.homeGoals === result.hg,'Saved report matches score');
  press(/^Continue$/,document.querySelector('.modal'));
  check(root.textContent.includes('Last match report') && !root.textContent.includes('No matches played yet'),'Hub displays form and report after one appearance');
  app.calView = {tab:'month',month:null}; app.go('calendar');
  const total = [...root.querySelectorAll('*')].find(e=>e.childElementCount === 0 && e.textContent === 'Matches scheduled');
  check(Number(total.parentElement.lastElementChild.textContent) === root.querySelectorAll('.cal-cell.has').length,'Calendar count equals rendered fixture cells after a result');
  for (const id of ['squad','stats','market','academy','inbox','club','board','settings']) {
    app.go(id); check(!root.textContent.includes('Something went wrong drawing'),'Renders '+id);
  }
  app.go('settings'); root.querySelector('summary').click(); press(/^Keyboard shortcuts/);check(!!document.querySelector('.shortcuts'),'Options lists keyboard controls');close();
  const size=root.querySelector('label select.input');size.value='large';size.dispatchEvent(new Event('change'));check(getSettings().textSize==='large' && document.documentElement.classList.contains('large-text'),'Text preference persists and applies');size.value='standard';setSetting('textSize','standard');app.render();
  const previousPortraits=getSettings().portraits;
  setSetting('portraits',true);
  app.go('market'); check(root.querySelectorAll('.range-ends').length===3 && !!root.querySelector('.fit-report'),'Recruitment exposes slider endpoints and tactical fit');
  const crestSrc=root.querySelector('.cb-identity img.crest');
  await crestSrc.decode();
  check(new URL(crestSrc.src).origin===location.origin && crestSrc.naturalWidth>0,'The same locally archived Liverpool crest loads in Recruitment');
  const dossierPhoto=root.querySelector('.recruit-art img.portrait');
  await dossierPhoto.decode();
  const tablePhoto=[...root.querySelectorAll('tr img.portrait')].find(img=>img.alt===dossierPhoto.alt);
  check(dossierPhoto.naturalWidth>0 && dossierPhoto.src===tablePhoto?.src &&
    dossierPhoto.alt===root.querySelector('.recruit-name h2').textContent,'Recruitment loads the selected player’s local photograph in the results and scout report');
  const likeness=dossierPhoto.parentElement;
  dossierPhoto.dispatchEvent(new Event('error'));
  const shirtBadge=likeness.querySelector('.kit-monogram img.shirt-badge');
  await shirtBadge.decode();
  check(!likeness.querySelector('img.portrait') && !likeness.classList.contains('has-photo') && shirtBadge.naturalWidth>0,
    'A failed player photograph reveals the shirt and a locally archived team crest');
  setSetting('portraits',previousPortraits);
  app.refresh();
  check(![...root.querySelectorAll('img')].some(img=>/\.ea\.com\//.test(img.src)),'Recruitment uses local media');
  const resultsPanel=root.querySelector('.recruit-results'),buy=resultsPanel.querySelector('tbody tr td:last-child button:last-child');
  check(buy.textContent==='Buy' && buy.getBoundingClientRect().right<=resultsPanel.getBoundingClientRect().right+1 &&
    resultsPanel.querySelector('.tbl').getBoundingClientRect().width<=resultsPanel.clientWidth+1,'The full Buy action fits inside the scouting results');
  check([...root.querySelectorAll('.scout-filters select')].filter(s=>['All leagues','Any nation'].includes(s.selectedOptions[0].text)).every(s=>s.offsetWidth>=110),
    'League and nationality controls have room for their labels');
  if(innerWidth>=1000) check(box('.recruit-actions').bottom<=innerHeight && box('.recruit-actions').top>=0,'Recruitment actions are visible on arrival');
  check(!!root.querySelector('.over-budget'),'Unaffordable fees are identified in search results');
  await scene('transfers');
  press(/^(Approach to Buy|Negotiate instalments)$/);check(app.screen==='negotiate' && !!root.querySelector('.neg-log'),'Transfer approach opens a dated negotiation transcript');
  app.marketTab='talks';app.go('market');
  check(root.textContent.includes('Deadline ') && root.textContent.includes('Awaiting permission'),'Negotiations renders a live dated enquiry');
  app.go('academy');check(!!root.querySelector('.scout-brief') && !!root.querySelector('.growth-bars'),'Academy shows scout assignments, intake and observed growth');
  await scene('academy');
  for(const id of ['hub','inbox','calendar','table','stats','club','board','settings']){
    app.go(id);
    check(root.scrollWidth<=innerWidth+2 && !root.textContent.includes('Something went wrong drawing'),'Viewport and route · '+id);
  }
  app.go('inbox'); game.marketNews('First transfer');game.marketNews('Second transfer');app.inboxSel=game.save.inbox[0].id;app.refresh();
  check(game.save.inbox.filter(m=>m.digest && m.day===game.day).length===1 && root.querySelector('.mail-detail').textContent.includes('Second transfer'),'Two market bulletins share one daily digest');
  app.go('board');check(!!root.querySelector('.confidence-chart span'),'Board history uses recorded match confidence');
  const context = new OfflineAudioContext(1,44100,44100);
  const nativeAudio = window.AudioContext;
  window.AudioContext = function(){ return context; };
  // Offline contexts start suspended until rendering. Schedule the crowd graph,
  // then use its output samples to check the optional mix independently of speakers.
  setSetting('muted',false);
  audioGesture(); crowd(0.6);
  const samples = (await context.startRendering()).getChannelData(0);
  check(samples.some(sample => Math.abs(sample) > .0001),'Web Audio produces a non-silent crowd signal');
  crowd(0); window.AudioContext = nativeAudio;
  await app.runTo(28);
  // The enquiry above may be answered on the way: the run stops and offers talks.
  if (game.day < 28) {
    const box = document.querySelector('.modal');
    check(!!box && box.textContent.includes('Permission to talk') && !!game.save.negotiations.find(n => n.stage === 'club'),
      'A run of days stops to offer talks when a club agrees to negotiate');
    while (game.day < 28 && button(/^Later$/)) { press(/^Later$/); await app.runTo(28); }
  }
  check(game.day === 28 && !game.save.pendingMatch && game.save.results.filter(r=>r.mine).length === 2 && copies === 0,'A date jump simulates the intervening friendly and reaches its destination');
  app.go('club');
  const honour = [...root.querySelectorAll('.club-honour')].find(el=>el.querySelector('summary').textContent.includes('European Cup'));
  honour.querySelector('summary').click();
  check(honour.open && honour.textContent.includes('2019') && honour.querySelector('a').hostname==='www.uefa.com','Club cabinet expands into sourced winning years');
  app.go('table'); press(/^Champions League$/);
  check(root.textContent.includes('Direct entrants') && root.querySelectorAll('.euro-tie').length>0,'Summer European screen lists qualifiers and direct entrants');
  await scene('qualifying');
  while (game.save.pendingMatch?.cup!=='champions' && game.day<95) {
    if (game.save.pendingMatch) {game.autoSelect();game.instantSimPendingMatch();}
    game.advance();
  }
  check(game.save.pendingMatch?.cup==='champions' && game.save.cups.champions.round>=0,'Career stops for the first earned Champions League fixture');
  app.go('table'); press(/^Champions League$/);
  check(root.querySelectorAll('.euro-table-wrap tbody tr').length===36 && root.querySelectorAll('.euro-tie').length===18,'Champions League lists the complete drawn main field');
  press(/^Conference League$/);
  const select=root.querySelector('[aria-label="Competition round"]');
  check([...select.options].filter(o=>o.textContent.startsWith('League phase')).length===6,'Conference League offers six matchdays');
  select.value='5';select.dispatchEvent(new Event('change'));
  check(root.querySelectorAll('.euro-tie').length===18 && root.querySelector('select').value==='5','Round selection shows all December fixtures');
  // Exercise source matching even when career qualifying has changed Liverpool’s opening opponent.
  const historic=data.europe.competitions.champions.rounds.flat().find(t=>t[3]==='2049560');
  const archived=Game.create(data,{clubId:club.id,managerName:'Archive replay',seed:2707});
  archived.save.day=(Date.parse(historic[0])-Date.UTC(data.startYear,6,1))/86400000;
  archived.save.pendingMatch={type:'cup',cup:'champions',home:historic[1],away:historic[2],report:historic[3],venue:historic[4],day:archived.day,competition:'Champions League · League phase'};
  archived.save.momentSeen=1;app.game=archived;
  app.go('prematch');
  check(root.textContent.includes('Kick-off · '+data.europe.kickoffs['2049560']+' UTC'),'Exact UEFA match carries its published UTC kick-off');
  await scene('anfield');
  const attendance=data.europe.reports['2049560'][0].toLocaleString('en-GB');
  check(root.textContent.includes('Reported attendance · '+attendance) && root.textContent.includes('Reported weather') && !!root.querySelector('a[href*="2049560"]'),'Pre-match shows the sourced Anfield crowd and weather');
  game.autoSelect(); press(/^Kick off/); press(/^Sim to End$/); press(/^Simulate to full time$/); await pause(550);
  check(document.querySelector('.modal').textContent.includes('Reported attendance · '+attendance),'European full-time screen includes the reported crowd');
  press(/^Continue$/,document.querySelector('.modal')); press(/^Last match report$/);
  check(document.querySelector('.modal').textContent.includes('Reported attendance · '+attendance),'Saved European match report retains its fixture evidence');
  check(document.querySelector('.modal .tactical-facts')?.tBodies[0].rows.length===6,'Saved report reopens the recorded tactical breakdown');
  press(/^Close report$/);
  const practice=Game.create(data,{clubId:club.id,managerName:'Touchline check',seed:476});
  practice.save.momentSeen=1;const lab=new App(root,practice,data);setSetting('watchOnly',false);
  while(!practice.save.pendingMatch)practice.advance();
  practice.autoSelect();lab.go('prematch');press(/^Kick off/);
  const live=lab.liveMatch,touch=lab.matchUI;
  while(!live.pending() && !live.state.finished){
    if(live.state.minute===45 && !touch.halfReleased)press(/^Start second half$/);
    intervals.get(touch.timer)?.fn();
  }
  check(!!live.pending() && root.querySelector('.chance-count') && [...root.querySelectorAll('.md-call i')].every(el=>el.textContent.includes('%')) && button(/^Fast$/).disabled,'Key chance shows its clock, model probabilities and speed lock');
  document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'2',bubbles:true}));
  check(!live.pending() && !!lab.matchSim.state.decisionPath && !root.querySelector('.md-chance.on'),'Keyboard decision resolves the actual chance');
  press(/^Sim to End$/);document.querySelector('.modal input[type=checkbox]').click();press(/^Simulate to full time$/);await pause(550);
  check(!getSettings().confirmQuickSim && practice.save.lastMatchReport.events.filter(e=>e.type==='goal').length===live.state.home.goals+live.state.away.goals,'Sim to End remembers preference and records every scorer');
  closeModal();setSetting('watchOnly',true);lab.go('settings');
  root.querySelector('[aria-label="Confirm Sim to End"]').click();
  check(getSettings().confirmQuickSim,'Options restores the Sim to End confirmation');
  const oldData=await loadEdition('fifa18'), madrid=oldData.clubs.find(c=>c.name.includes('Real Madrid') && !c.name.includes('Castilla'));
  const old=new App(root,Game.create(oldData,{clubId:madrid.id,managerName:'Classic Manager',seed:1817}),oldData);
  old.game.save.momentSeen=1;old.go('table');press(/^Champions League$/);
  check(old.game.day<0 && root.querySelectorAll('.euro-tie').length===5,'Classic career opens with the June first qualifying round');
  while((old.game.save.cups.champions.round<0 || old.game.save.cups.champions.awaitingMain) && old.game.day<77) {if(old.game.save.pendingMatch)old.game.instantSimPendingMatch();old.game.advance();}
  old.refresh();
  check(root.querySelectorAll('.euro-table-wrap').length===8 && root.querySelectorAll('.euro-table-wrap tbody tr').length===32,'2017 Champions League displays eight groups of four');
  press(/^Europa League$/);
  check(root.querySelectorAll('.euro-table-wrap').length===12 && root.textContent.includes('Round of 32'),'2017 Europa League displays twelve groups and its round of 32');
  old.go('club');
  const titles=[...root.querySelectorAll('.club-honour')].find(el=>el.querySelector('summary').textContent.includes('European Cup'));
  check(titles.querySelector('strong').textContent==='12' && !titles.textContent.includes('2018'),'Classic trophy cabinet stops at the career start');
  const seller = Game.create(data,{clubId:club.id,managerName:'Offers test',seed:3141});
  const buyer = seller.save.leagueClubs.find(id=>id!==club.id);
  seller.save.clubs[buyer].budget=15_000_000;
  const [outgoing,teammate]=seller.mySquad();
  for(const player of [outgoing,teammate]) {
    seller.save.offersIn.push({id:'sale-'+player.id,playerId:player.id,fromClubId:buyer,fee:10_000_000,ask:12_000_000,expiresDay:8});
    seller.post('transfer','Offer for '+player.name,'Opening bid of €10m.',{kind:'sale',offer:'sale-'+player.id});
  }
  const restored=new Game(data,structuredClone(seller.save)), saleApp=new App(root,restored,data);
  restored.save.momentSeen=1;
  saleApp.go('inbox');
  check(root.textContent.includes('Revised, funded offer · €5,000,000'),'Inbox identifies a revised saved bid before you accept');
  press(/^Accept offer$/);
  check(restored.state(teammate.id).clubId===buyer,'Accepting a revised bid directly from the Inbox completes the sale');
  await pause(10);closeModal();
  saleApp.inboxSel=restored.save.inbox.find(m=>m.action?.offer==='sale-'+outgoing.id).id;
  saleApp.go('inbox');press(/^Review offer$/);
  check(!!button(/^Accept €10,000,000$/),'Review offer opens the active funded sale in Offers in');
  press(/^Ask for more$/);
  const amount=document.querySelector('.modal input[type=range]');
  amount.value='10500000';amount.dispatchEvent(new Event('input'));
  press(/^Put it to them$/);
  press(/^Accept €10,000,000$/);
  check(restored.state(outgoing.id).clubId===buyer && restored.save.offersIn.length===0,'A buyer at its limit holds its bid and completes the negotiated sale');
  await pause(10);closeModal();
  await arsenalRegression(data);
  app.go('hub');press(/^Last match report$/);

}
try {
  await run(); output.dataset.result = 'pass'; output.textContent = 'PASS · '+log.length+' browser checks';
} catch (e) { output.dataset.result='fail'; output.textContent='FAIL after '+log.length+' checks · '+e.message; console.error(e); }
finally { window.setInterval=nativeInterval; window.clearInterval=nativeClear; }

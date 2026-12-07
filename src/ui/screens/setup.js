import { audioGesture, crowd, mix } from '../../core/audio.js';
import { setSetting } from '../../game/save.js';
/* The front end: continue a career, or start one — edition, league, club, manager. */

import { h, icon, mount } from '../../core/dom.js';
import { money,fmtDate,ordinal } from '../../core/fmt.js';
import { crest, flag, portrait, starRow, toast, modal, closeModal } from '../components.js';
import { EDITIONS, loadEdition } from '../../core/data.js';
import { editionId as pageEdition, edition, otherEdition } from '../../core/edition.js';
import { listSaves, loadSave, deleteSave, importSave } from '../../game/save.js';
import { positionOf } from "../../game/season.js";
import { Game, DIFFICULTIES } from '../../game/world.js';
import { cloudMenuPanel } from './cloud.js';
import * as cloud from '../../core/cloud.js';

/**
 * Renders the setup flow into `root`.
 * `onStart({editionId, clubId, managerName, nationality, difficulty})` begins a career;
 * `onLoad(saveId)` resumes one.
 */
export function renderSetup(root, { onStart, onLoad }) {

  const state = {
    // A save opens on the game-style front door. A first-time player can go
    // straight to club selection without having to dismiss an empty menu.
    step: 0,
    editionId: pageEdition(),
    data: null,
    leagueId: null,
    clubId: null,
    managerName: '',
    nationality: 'England', philosophy: 'Balanced', avatar: 'Tracksuit',
    difficulty: 'normal',
    loading: false,
  };

  function leave(fn,value) {crowd(0);fn(value);}
  const draw = () => {
    if (state.step && state.ambience) {crowd(0);state.ambience=false;}
    mount(root,screen(state,draw,{onStart:v=>leave(onStart,v),onLoad:v=>leave(onLoad,v)}));
  };
  draw();
  // Resolve legacy save summaries against their own edition while the menu is open.
  loadEdition(state.editionId).then(data=>{
    state.data=data;state.previews=new Map();
    for(const row of listSaves().filter(r=>r.edition===data.id).slice(0,5)){
      const saved=loadSave(row.id); if(!saved?.manager) continue;
      const game=new Game(data,saved), pos=saved.table?.[game.club.id], next=game.nextFixture();
      const last=[...saved.results].reverse().find(r=>r.mine);
      const rival=f=>data.clubById.get((f.home ?? f.homeId)===game.club.id?(f.away ?? f.awayId):(f.home ?? f.homeId))?.name;
      state.previews.set(row.id,{club:game.club,position:pos?.p?ordinal(positionOf(saved.table,game.club.id)):'Pre-season',
        last:last?'Last · '+rival(last)+' '+last.hg+'–'+last.ag:'First match ahead',
        next:next?'Next · '+rival(next)+' · '+fmtDate(game.startYear,next.day,'short'):'Season complete'});
    }
    if(root.querySelector('.setup') && state.step===0)draw();
  }).catch(()=>{});
}

function screen(s, draw, cb) {
  const saves = listSaves();

  const ed = edition();
  const other = otherEdition();

  const footer = h('p.setup-legal',
    'An unofficial fan project. Squad data from EA\'s public FC 27 ratings database '
    + 'and a 2017 FIFA 18 dataset. Not affiliated with EA Sports or FIFA.');

  if (s.step === 0) {
    return h('div.setup.menu', h('div.setup-in',
      h('div.setup-brand',
        h('div', h('div.setup-mark', 'GAFFER'), h('div.setup-tag', ed.label)),
        h('div.setup-season', h('b', ed.season))),
      careerEntry(saves, cb, s, draw, ed, other),
      cloud.isConfigured() ? cloudMenuPanel({ onLoad: cb.onLoad, redraw: draw }) : null,
      footer));
  }

  return h('div.setup.flow', h('div.setup-in',
    h('div.setup-brand.compact',
      h('button.setup-back', {
        onclick: () => {
          if (s.step > 1) s.step--;
          else s.step = 0;
          draw();
        },
        title: s.step > 1 ? 'Previous step' : 'Career menu',
      }, icon('next'), s.step > 1 ? 'Back' : 'Career menu'),
      h('div', h('div.setup-mark', 'GAFFER'), h('div.setup-tag', ed.label)),
      h('div.setup-season', h('span', 'New Career'), h('b', ed.season))),
    h('div.steps',
      step('League', 1, s), step('Club', 2, s), step('Manager', 3, s)),
    h('div.setup-flow-body',
      s.step === 1 ? leagueStep(s, draw)
        : s.step === 2 ? clubStep(s, draw)
        : managerStep(s, draw, cb)),
    h('div.ed-switch',
      h('span.tiny.muted', `Playing ${ed.season}.`),
      h('a.btn.sm', { href: other.href }, `Open ${other.label} →`)),
    footer));
}

const step = (label, n, s) =>
  h(`div.step${s.step === n ? '.on' : s.step > n ? '.done' : ''}`, label);

/* ---------------------------------------------------------- career entry */

function careerEntry(saves, cb, s, draw, ed, other) {
  const latest = saves[0];
  const stamp = (sv) => new Date(sv.updatedAt).toLocaleString('en-GB', {
    dateStyle: 'medium', timeStyle: 'short',
  });

  const importButton = h('label.entry-utility',
    icon('down'), h('span', h('b', 'Import career'), h('i', 'Load a GAFFER save file')),
    h('input', {
      type: 'file', accept: '.json', style: { display: 'none' },
      onchange: async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try { await importSave(f); toast('Save imported'); draw(); }
        catch (err) { toast(String(err.message || err), 'bad'); }
      },
    }));

  return h('div.entry',
    h('div.entry-hero',

      h('h1', 'Manager Career'),
      h('div.entry-actions',
        latest ? h('button.entry-primary', { onclick: () => cb.onLoad(latest.id) },

          h('span.entry-action-copy',
            h('i', 'Continue career'),
            h('b', latest.club),
            h('small', `${latest.manager} · ${latest.season} · ${stamp(latest)}`)),
          icon('play', 25)) : null,
        h('button.entry-primary.new', { onclick: () => { s.step = 1; draw(); } },

          h('span.entry-action-copy',
            h('i', 'Start'), h('b', 'New career'),
            h('small', `${ed.label} · ${ed.season}`)),
          icon('next', 25))),
      h('button.btn.sm.entry-sound',{'aria-pressed':String(!!s.ambience),onclick:()=>{
        s.ambience=!s.ambience;if(s.ambience){setSetting('muted',false);audioGesture();mix();}crowd(s.ambience ? .15 : 0);draw();
      }},s.ambience?'Mute tunnel ambience':'Play tunnel ambience'),
      h('div.entry-footnote',
        s.data && h('span',s.data.meta.playerCount.toLocaleString()+' players'), s.data && h('span',s.data.leagues.filter(l=>l.playable).length+' playable divisions'),
        h('span', 'Full season simulation'))),

    h('div.entry-side',
      h('div.entry-side-head',
        h('div', h('span', 'Career slots'), h('b', `${saves.length} local`)),
        h('a', { href: other.href }, `${other.label} →`)),
      h('div.save-slots',
        saves.length ? saves.slice(0, 5).map(sv => h('div.save-slot',
          h('button.save-open',{onclick:()=>cb.onLoad(sv.id)},
          crest(s.previews?.get(sv.id)?.club || {name:sv.club},44),
          h('div.save-copy', h('b', sv.club),
            h('span', [sv.manager,sv.season,s.previews?.get(sv.id)?.position].filter(Boolean).join(' · ')),
            h('small',s.previews?.get(sv.id)?.last || stamp(sv)),h('small',s.previews?.get(sv.id)?.next || ''))),
          h('button.save-delete', {
            title: 'Delete career',
            onclick: (e) => { e.stopPropagation(); modal({title:'Delete this career?', body:h('p', sv.manager + ' · ' + sv.club + '. This removes the local save.'), actions:[h('button.btn',{onclick:closeModal},'Keep career'), h('button.btn.bad',{onclick:() => { deleteSave(sv.id); closeModal(); draw(); }},'Delete career')]}); },
          }, icon('close', 15)),
          ))
          : h('div.entry-empty',h('b',ed.season+' · Champions League qualifying'),s.data?.europe.qualifying.fixtures.champions.slice().sort(([a],[b])=>a.localeCompare(b)).slice(0,3).map(([date,a,b])=>h('p',crest(s.data.clubById.get(a),20),' ',s.data.clubById.get(a).name+' v '+s.data.clubById.get(b).name,h('small',date))))),
      h('div.entry-utilities', importButton,
        h('a.entry-utility', { href: other.href },
          icon('swap'), h('span', h('b', `Open ${other.label}`),
            h('i', `Play the ${other.season} database`))))));
}

const editionLabel = (id) => EDITIONS.find((e) => e.id === id)?.label || id;

/* --------------------------------------------------------------- steps */

function leagueStep(s, draw) {
  // The edition step used to be what loaded the squads. With it gone, the first
  // screen loads them itself.
  if (s.loadError) return h('button.btn', {onclick: () => { s.loadError = false; draw(); }}, 'Squads could not load · Retry');
  if (!s.data && !s.loading) {
    s.loading = true;
    loadEdition(s.editionId).then((d) => {
      s.data = d; s.loading = false; draw();
    }).catch(() => { s.loadError = true; s.loading = false; draw(); });
  }
  if (!s.data) {
    return h('div.squad-loading',{role:'status'},h('progress',{'aria-label':'Reading edition data'}),h('p','Reading player ratings and club records…'));
  }
  const leagues = (s.data?.leagues || []).filter((l) => l.playable);
  return h('div',
    h('h2', { style: { textAlign: 'center', fontSize: '22px', marginBottom: '16px' } },
      'Choose a division'),
    h('div.league-groups', ...['Top five','Europe','Americas','Asia and Oceania'].map(region=>{
      const group=leagues.filter(l=>divisionRegion(l)===region);
      return group.length>0 && h('section',h('h3',region),h('div.league-picks',group.map(l=>h('button.pick',{onclick:()=>{s.leagueId=l.id;s.clubId=null;s.step=2;draw();}},
        divisionCountries[l.id] ? flag(divisionCountries[l.id],s.data,24) : icon('shield',23),
        h('span',h('b',l.name),h('small',l.size+' clubs · '+l.avgOvr+' average')),starRow(Math.min(99,l.avgOvr*1.15))))));
    })));
}

const divisionCountries={};
for(const [nation,ids] of Object.entries({
 England:'premierleague eflchampionship eflleagueone eflleaguetwo englishpremierleague englishchampionship englishleagueone englishleaguetwo',
 Spain:'laligaeasports laligahypermotion spanishprimeradivision spanishsegundadivision', Italy:'serieaenilive seriebkt italianseriea italianserieb',
 Germany:'bundesliga bundesliga2 3liga germanbundesliga german2bundesliga german3liga',France:'ligue1mcdonalds ligue2bkt frenchligue1 frenchligue2',
 Portugal:'ligaportugal portugueseprimeiraliga',Holland:'eredivisie hollanderedivisie',Türkiye:'trendyolsuperlig turkishsuperlig',Belgium:'1aproleague belgianfirstdivisiona',
 Switzerland:'bracksuperleague',Denmark:'metropolitandivision danishsuperliga',Romania:'superliga',Poland:'ekstraklasa polishekstraklasa',Austria:'obundesliga',
 Scotland:'scottishpremiership',Sweden:'allsvenskan swedishallsvenskan',Norway:'eliteserien norwegianeliteserien',Russia:'russianpremierleague','Republic of Ireland':'repirelandpremierdivision',
 'United States':'mls usamajorleaguesoccer',Argentina:'lpf argentiniansuperliga',Mexico:'ligabbvamx mexicanligamx',Brazil:'campeonatobrasileiroseriea',Colombia:'colombianprimeraa',Chile:'chilianprimeradivision',
 'Saudi Arabia':'roshnsaudileague saudiprofessionalleague','Korea Republic':'kleague1 koreankleagueclassic','China PR':'csl',Australia:'isuzuutealeague',Japan:'japanesej1league'
})) for(const id of ids.split(' ')) divisionCountries[id]=nation;
function divisionRegion(l){
  if(['premierleague','laligaeasports','serieaenilive','bundesliga','ligue1mcdonalds','englishpremierleague','spanishprimeradivision','germanbundesliga','italianseriea','frenchligue1'].includes(l.id))return 'Top five';
  const nation=divisionCountries[l.id];
  if(!nation || ['United States','Argentina','Mexico','Brazil','Colombia','Chile'].includes(nation))return 'Americas';
  return ['Saudi Arabia','Korea Republic','China PR','Australia','Japan'].includes(nation)?'Asia and Oceania':'Europe';
}

function clubStep(s, draw) {
  const league = s.data.leagues.find((l) => l.id === s.leagueId);
  const clubs = league.clubs
    .map((id) => s.data.clubById.get(id))
    .sort((a, b) => b.rep - a.rep);

  return h('div',
    h('h2', { style: { textAlign: 'center', fontSize: '22px', marginBottom: '6px' } },
      league.name),
    h('p.tiny.muted', { style: { textAlign: 'center', marginBottom: '16px' } },
      'A lower-rated club is the harder, slower job — and usually the better story.'),
    h('div.pick-list', { style: { maxWidth: '760px', margin: '0 auto', maxHeight: '440px' } },
      clubs.map((c,i) => h(`button.pick${s.clubId === c.id ? '.on' : ''}`, {
        onclick: () => { s.clubId = c.id; s.step = 3; draw(); },
      },
        crest(c, 34),
        h('div', { style: { flex: 1 } },
          h('b', c.name),h('small',i<Math.max(1,clubs.length*.15)?'Title contender':i>=clubs.length*.7?'Rebuild job':'Push up the table'),
          h('div.sub', `Squad ${Math.round(c.ovr)} · ${c.squadSize} players · `
            + `budget ${money(c.budget)}`)),
        starRow(c.rep),
        h('div.num', { style: { width: '40px', textAlign: 'right' } },
          String(Math.round(c.ovr)))))));
}

function managerStep(s, draw, cb) {
  const club = s.data.clubById.get(s.clubId);
  const squad = (s.data.byClub.get(s.clubId) || []).slice(0, 5);

  const preview=h('span.manager-avatar',{class:s.avatar.toLowerCase().replaceAll(' ','-'),'aria-label':s.avatar});
  const nations=[...new Set([...Object.keys(s.data.nations),...s.data.players.map(p=>p.nat).filter(Boolean)])].sort();
  const natFlag=h('span',flag(s.nationality,s.data,24));
  const nameInput = h('input.input', {
    'aria-label':'Manager name',placeholder: 'Your name', value: s.managerName,
    oninput: (e) => { s.managerName = e.target.value; },
  });

  return h('div', { style: { maxWidth: '820px', margin: '0 auto' } },
    h('div.panel',
      h('div.panel-body', { style: { display: 'flex', gap: '22px', alignItems: 'center' } },
        crest(club, 76),
        h('div', { style: { flex: 1 } },
          h('h2', { style: { fontSize: '26px', textTransform: 'uppercase' } }, club.name),
          h('div.sub.muted', `${club.league} · squad rating ${Math.round(club.ovr)} · `
            + `${club.squadSize} players`),
          h('div', { style: { marginTop: '8px' } }, starRow(club.rep))),
        h('div', { style: { textAlign: 'right' } },
          h('div.tiny.muted.up', 'Transfer budget'),
          h('div.num', { style: { fontSize: '22px' } }, money(club.budget)),
          h('div.tiny.muted.up', { style: { marginTop: '8px' } }, 'Wage bill'),
          h('div.num', money(club.wageBill) + '/wk'))),
      h('div.panel-body', { style: { borderTop: '1px solid var(--line-soft)' } },
        h('div.tiny.muted.up', { style: { marginBottom: '8px' } }, 'Key players'),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          squad.map((p) => h('span.chip',portrait(p,27,s.data),
            h('b', String(p.ovr)), ` ${p.name} (${p.pos})`))))),

    h('div.grid.g2', { style: { marginTop: '16px' } },
      h('div.panel', h('h3', 'Your details'),
        h('div.panel-body',
          preview,h('label.field','Manager name',nameInput),
          h('label.field','Nationality',h('span.nation-picker',natFlag,h('input.input',{list:'manager-nations',value:s.nationality,oninput:e=>{s.nationality=e.target.value;natFlag.replaceChildren(flag(s.nationality,s.data,24));}})),h('datalist#manager-nations',nations.map(n=>h('option',{value:n})))),
          ...[['Outfit','avatar',['Tracksuit','Suit','Touchline coat']],['Coaching philosophy','philosophy',['Balanced','Counter','Possession']]].map(([label,key,values]) =>
            h('label.field', label, h('select.input',{onchange:e => {s[key]=e.target.value;if(key==='avatar'){preview.className='manager-avatar '+s.avatar.toLowerCase().replaceAll(' ','-');preview.setAttribute('aria-label',s.avatar);}}},
              values.map((v) => h('option',{selected:s[key] === v},v))))))),
      h('div.panel', h('h3', 'Difficulty'),
        h('div.panel-body',
          h('div', { style: { display: 'grid', gap: '5px' } },
            DIFFICULTIES.map((d) => h(`button.btn${s.difficulty === d.id ? '.on' : ''}`, {
              style: { justifyContent: 'space-between', width: '100%' },
              onclick: (e) => {
                s.difficulty = d.id;
                for (const b of e.currentTarget.parentNode.children) b.classList.remove('on');
                e.currentTarget.classList.add('on');
              },
            }, d.name,
               h('span.tiny.muted', `budget ×${d.budget} · board ×${d.board}`)))))) ),

    h('div', { style: { display: 'flex', justifyContent: 'center', marginTop: '22px' } },
      h('button.btn.pri', {
        style: { height: '44px', padding: '0 34px', fontSize: '16px' },
        onclick: () => {if(!nations.includes(s.nationality))return toast('Select a nationality from the list.','warn');cb.onStart({
          editionId: s.editionId, clubId: s.clubId,
          managerName: s.managerName.trim() || 'The Gaffer',
          nationality: s.nationality, avatar:s.avatar, philosophy:s.philosophy, difficulty: s.difficulty,
        });},
      }, icon('play'), 'Take the job')));
}

import { divisionCountries } from '../../core/flags.js';
import { appearanceEditor } from '../manager.js';
import { audioGesture, crowd, mix } from '../../core/audio.js';
import { setSetting } from '../../game/save.js';
/* The front end: continue a career, or start one — edition, league, club, manager. */

import { h, icon, mount } from '../../core/dom.js';
import { money } from '../../core/fmt.js';
import { competitionBadge, associationBadge, crest, flag, portrait, starRow, toast, modal, closeModal } from '../components.js';
import { loadEdition } from '../../core/data.js';
import { editionId as pageEdition, edition, otherEdition } from '../../core/edition.js';
import { DIFFICULTIES } from '../../game/world.js';
import { legacyCleanup } from './cloud.js';
import * as cloud from '../../core/cloud.js';

/**
 * Renders the setup flow into `root`.
 * `onStart({editionId, clubId, managerName, nationality, difficulty})` begins a career;
 * `onLoad(saveId)` resumes one.
 */
export function renderSetup(root, { onStart, onLoad, saves = [], newCareer = false }) {

  const state = {
    // A save opens on the game-style front door. A first-time player can go
    // straight to club selection without having to dismiss an empty menu.
    step: newCareer ? 1 : 0, saves,
    editionId: pageEdition(),
    data: null,
    leagueId: null,
    clubId: null,
    managerName: '',
    nationality: 'England', philosophy: 'Balanced', avatar: 'Tracksuit',
    difficulty: 'normal',
    loading: false,
  };
  let special = false;
  try { special = sessionStorage.getItem('gaffer.special') === '1'; sessionStorage.removeItem('gaffer.special'); } catch {}
  if (special) beSpecial(state);

  function leave(fn,value) {crowd(0);fn(value);}
  const draw = () => {
    if (state.step && state.ambience) {crowd(0);state.ambience=false;}
    mount(root,screen(state,draw,{onStart:v=>leave(onStart,v),onLoad:v=>leave(onLoad,v)}));
  };
  draw();
  loadEdition(state.editionId).then(data => {
    state.data = data;
    if (root.querySelector('.setup') && state.step === 0) draw();
  }).catch(() => {});

}

function screen(s, draw, cb) {
  const saves = s.saves;

  const ed = edition();
  const other = otherEdition();

  const footer = h('p.setup-legal', 'Independent football management simulation. ',
    h('a', { href: new URL('../../../privacy.html', import.meta.url).href }, 'Privacy policy'));

  if (s.step === 0) {
    return h('div.setup.menu', h('div.setup-in',
      h('div.setup-brand',
        h('div', h('div.setup-mark', 'The Special One'), h('div.setup-tag', 'Football manager career · ' + ed.label)),
        h('div.setup-season', h('b', ed.season))),
      careerEntry(saves, cb, s, draw, ed, other),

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
      h('div', h('div.setup-mark', 'The Special One'), h('div.setup-tag', 'Football manager career · ' + ed.label)),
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
        h('div', h('span', 'Career slots'), h('b', `${saves.length} saved`)),
        h('a', { href: other.href }, `${other.label} →`)),
      h('div.account-tools', h('span.dim', cloud.accountEmail()),
        h('button.btn.sm', { onclick: async () => { await cloud.signOut(); location.reload(); } }, 'Sign out'), legacyCleanup()),
      h('div.save-slots',
        saves.length ? saves.map(sv => h('div.save-slot',
          h('button.save-open',{onclick:()=>cb.onLoad(sv.id)},
          crest(s.data?.clubs.find(c => c.name === sv.club) || {name:sv.club},44),
          h('div.save-copy', h('b', sv.club),
            h('span', [sv.manager,sv.season].filter(Boolean).join(' · ')),
            h('small',stamp(sv)))),
          h('button.save-delete', {
            title: 'Delete career',
            onclick: (e) => { e.stopPropagation(); modal({title:'Delete this career?', body:h('p', sv.manager + ' · ' + sv.club + '. This permanently deletes the career from your account.'), actions:[h('button.btn',{onclick:closeModal},'Keep career'), h('button.btn.bad',{onclick:async e => { e.currentTarget.disabled=true; try { await cloud.deleteCloudSave(sv.id); s.saves=s.saves.filter(row=>row.id!==sv.id); closeModal(); draw(); } catch (err) { closeModal(); toast(err.message,'bad'); } }},'Delete career')]}); },
          }, icon('close', 15)),
          ))
          : h('div.entry-empty',h('b',ed.season+' · Champions League qualifying'),s.data?.europe.qualifying.fixtures.champions.slice().sort(([a],[b])=>a.localeCompare(b)).slice(0,3).map(([date,a,b])=>h('p',crest(s.data.clubById.get(a),20),' ',s.data.clubById.get(a).name+' v '+s.data.clubById.get(b).name,h('small',date))))),
      h('div.entry-utilities',
        h('a.entry-utility', { href: other.href },
          icon('swap'), h('span', h('b', `Open ${other.label}`),
            h('i', `Play the ${other.season} database`))))));
}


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
        competitionBadge(s.data,l.name,34),
        h('span',h('b',l.name),h('small',divisionCountries[l.id] && flag(divisionCountries[l.id],s.data,14),l.size+' clubs · '+l.avgOvr+' average')),starRow(Math.min(99,l.avgOvr*1.15))))));
    })));
}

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
          h('b', c.name),h('small',{style:{marginLeft:'8px'}},i<Math.max(1,clubs.length*.15)?'Title contender':i>=clubs.length*.7?'Rebuild job':'Push up the table'),
          h('div.sub', `Squad ${Math.round(c.ovr)} · ${c.squadSize} players · `
            + `budget ${money(c.budget)}`)),
        starRow(c.rep),
        h('div.num', { style: { width: '40px', textAlign: 'right' } },
          String(Math.round(c.ovr)))))));
}

/** Manage as José Mourinho: his look, name and nationality, all still editable. */
function beSpecial(s) {
  Object.assign(s, { face: 3, avatar: s.avatar === 'Tracksuit' ? 'Suit' : s.avatar,
    managerName: 'José Mourinho', autoName: 'José Mourinho', nationality: 'Portugal' });
}

function managerStep(s, draw, cb) {
  const club = s.data.clubById.get(s.clubId);
  const squad = (s.data.byClub.get(s.clubId) || []).slice(0, 5);

  const nations=[...new Set(s.data.players.map(p=>p.nat).filter(Boolean))].sort();
  const natFlag=h('span.nation-identity',associationBadge(s.data,s.nationality,28),flag(s.nationality,s.data,16));
  const natInput = h('input.input',{list:'manager-nations',value:s.nationality,oninput:e=>{s.nationality=e.target.value;natFlag.replaceChildren(associationBadge(s.data,s.nationality,28),flag(s.nationality,s.data,16));}});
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
          h('button.special-one.compact',{type:'button','aria-pressed':String(s.face===3),onclick:()=>{
            if (s.face===3) Object.assign(s,{face:0,managerName:s.managerName===s.autoName?'':s.managerName,autoName:null,nationality:'England'});
            else beSpecial(s);
            draw();
          }},h('strong',s.face===3?'You are the Special One':'Be the Special One'),h('small',s.face===3?'Tap to manage as yourself instead':'Manage as José Mourinho')),
          appearanceEditor(s,()=>{
            // Picking the Mourinho look is picking the man: fill in his name and
            // nationality rather than asking for one. Anything typed is kept.
            const auto=s.face===3;
            if(auto && (!s.managerName.trim() || s.managerName===s.autoName)) {
              s.managerName=s.autoName='José Mourinho'; nameInput.value=s.managerName;
              s.nationality='Portugal'; natInput.value='Portugal';
              natFlag.replaceChildren(associationBadge(s.data,s.nationality,28),flag(s.nationality,s.data,16));
            } else if(!auto && s.autoName && s.managerName===s.autoName) {
              s.managerName=''; s.autoName=null; nameInput.value='';
            }
          }),h('label.field','Manager name',nameInput),
          h('label.field','Nationality',h('span.nation-picker',natFlag,natInput),h('datalist#manager-nations',nations.map(n=>h('option',{value:n})))),
          h('label.field','Coaching philosophy',h('select.input',{onchange:e=>{s.philosophy=e.target.value;}},
            ['Balanced','Counter','Possession'].map(v=>h('option',{selected:s.philosophy===v},v)))))),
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
          nationality: s.nationality, face:s.face || 0, avatar:s.avatar, philosophy:s.philosophy, difficulty: s.difficulty,
        });},
      }, icon('play'), 'Take the job')));
}

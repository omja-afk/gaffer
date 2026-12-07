/* The front end: continue a career, or start one — edition, league, club, manager. */

import { h, icon, mount } from '../../core/dom.js';
import { money } from '../../core/fmt.js';
import { crest, starRow, toast, modal, closeModal } from '../components.js';
import { EDITIONS, loadEdition } from '../../core/data.js';
import { editionId as pageEdition, edition, otherEdition } from '../../core/edition.js';
import { listSaves, deleteSave, importSave } from '../../game/save.js';
import { DIFFICULTIES } from '../../game/world.js';
import { cloudMenuPanel } from './cloud.js';
import * as cloud from '../../core/cloud.js';

/**
 * Renders the setup flow into `root`.
 * `onStart({editionId, clubId, managerName, nationality, difficulty})` begins a career;
 * `onLoad(saveId)` resumes one.
 */
export function renderSetup(root, { onStart, onLoad }) {
  const hasCareer = listSaves().length > 0;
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

  const draw = () => mount(root, screen(state, draw, { onStart, onLoad }));
  draw();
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
        h('div.setup-season', h('span', 'Manager Career'), h('b', ed.season))),
      careerEntry(saves, cb, s, draw, ed, other),
      cloud.isConfigured() ? cloudMenuPanel({ onLoad: cb.onLoad, redraw: draw }) : null,
      footer));
  }

  return h('div.setup.flow', h('div.setup-in',
    h('div.setup-brand.compact',
      h('button.setup-back', {
        onclick: () => {
          if (s.step > 1) s.step--;
          else if (saves.length) s.step = 0;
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
      h('div.entry-kicker', ed.season),
      h('h1', 'Manager Career'),
      h('div.entry-actions',
        latest ? h('button.entry-primary', { onclick: () => cb.onLoad(latest.id) },
          h('span.entry-num', '01'),
          h('span.entry-action-copy',
            h('i', 'Continue career'),
            h('b', latest.club),
            h('small', `${latest.manager} · ${latest.season} · ${stamp(latest)}`)),
          icon('play', 25)) : null,
        h('button.entry-primary.new', { onclick: () => { s.step = 1; draw(); } },
          h('span.entry-num', latest ? '02' : '01'),
          h('span.entry-action-copy',
            h('i', 'Start'), h('b', 'New manager career'),
            h('small', `${ed.label} · ${ed.season}`)),
          icon('next', 25))),
      h('div.entry-footnote',
        h('span', '17,849 players'), h('span', '34 playable divisions'),
        h('span', 'Full season simulation'))),

    h('div.entry-side',
      h('div.entry-side-head',
        h('div', h('span', 'Career slots'), h('b', `${saves.length} local`)),
        h('a', { href: other.href }, `${other.label} →`)),
      h('div.save-slots',
        saves.length ? saves.slice(0, 5).map((sv, i) => h('div.save-slot', {
          onclick: () => cb.onLoad(sv.id),
        },
          h('span.save-index', String(i + 1).padStart(2, '0')),
          h('div.save-copy', h('b', sv.club),
            h('span', `${sv.manager} · ${sv.season}`), h('small', stamp(sv))),
          h('button.save-delete', {
            title: 'Delete career',
            onclick: (e) => { e.stopPropagation(); modal({title:'Delete this career?', body:h('p', sv.manager + ' · ' + sv.club + '. This removes the local save.'), actions:[h('button.btn',{onclick:closeModal},'Keep career'), h('button.btn.bad',{onclick:() => { deleteSave(sv.id); closeModal(); draw(); }},'Delete career')]}); },
          }, icon('close', 15)),
          icon('next', 17)))
          : h('div.entry-empty', h('b', 'No career saves yet'),
              h('span', 'Take a job and your autosave will appear here.'))),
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
    return h('div.empty', h('p', 'Loading squads…'));
  }
  const leagues = (s.data?.leagues || []).filter((l) => l.playable);
  return h('div',
    h('h2', { style: { textAlign: 'center', fontSize: '22px', marginBottom: '16px' } },
      'Choose a division'),
    h('div.pick-list', { style: { maxWidth: '680px', margin: '0 auto' } },
      leagues.map((l) => h(`button.pick${s.leagueId === l.id ? '.on' : ''}`, {
        onclick: () => { s.leagueId = l.id; s.clubId = null; s.step = 2; draw(); },
      },
        h('span.league-monogram', {'aria-hidden':'true'},l.name.split(/\s+/).slice(0,3).map(w=>w[0]).join('').toUpperCase()),
        h('div', { style: { flex: 1 } },
          h('b', l.name),
          h('div.sub', `${l.size} clubs · average squad rating ${l.avgOvr}`)),
        starRow(Math.min(99, l.avgOvr * 1.15)),
        icon('next')))));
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
      clubs.map((c) => h(`button.pick${s.clubId === c.id ? '.on' : ''}`, {
        onclick: () => { s.clubId = c.id; s.step = 3; draw(); },
      },
        crest(c, 34),
        h('div', { style: { flex: 1 } },
          h('b', c.name),
          h('div.sub', `Squad ${Math.round(c.ovr)} · ${c.squadSize} players · `
            + `budget ${money(c.budget)}`)),
        starRow(c.rep),
        h('div.num', { style: { width: '40px', textAlign: 'right' } },
          String(Math.round(c.ovr)))))));
}

function managerStep(s, draw, cb) {
  const club = s.data.clubById.get(s.clubId);
  const squad = (s.data.byClub.get(s.clubId) || []).slice(0, 5);

  const nameInput = h('input.input', {
    placeholder: 'Your name', value: s.managerName,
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
          squad.map((p) => h('span.chip',
            h('b', String(p.ovr)), ` ${p.name} (${p.pos})`))))),

    h('div.grid.g2', { style: { marginTop: '16px' } },
      h('div.panel', h('h3', 'Your details'),
        h('div.panel-body',
          h('div.field', h('label', 'Manager name'), nameInput),
          h('label.field', 'Nationality', h('input.input', {value:s.nationality, maxlength:50, oninput:e => {s.nationality=e.target.value;}})),
          ...[['Outfit','avatar',['Tracksuit','Suit','Touchline coat']],['Coaching philosophy','philosophy',['Balanced','Counter','Possession']]].map(([label,key,values]) =>
            h('label.field', label, h('select.input',{onchange:e => {s[key]=e.target.value;}},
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
        onclick: () => cb.onStart({
          editionId: s.editionId, clubId: s.clubId,
          managerName: s.managerName.trim() || 'The Gaffer',
          nationality: s.nationality, avatar:s.avatar, philosophy:s.philosophy, difficulty: s.difficulty,
        }),
      }, icon('play'), 'Take the job')));
}

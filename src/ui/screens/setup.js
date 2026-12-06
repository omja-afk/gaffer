/* The front end: continue a career, or start one — edition, league, club, manager. */

import { h, icon, mount, clear } from '../../core/dom.js';
import { money, ordinal } from '../../core/fmt.js';
import { crest, starRow, toast } from '../components.js';
import { EDITIONS, loadEdition } from '../../core/data.js';
import { listSaves, loadSave, deleteSave, importSave } from '../../game/save.js';
import { DIFFICULTIES } from '../../game/world.js';
import { cloudMenuPanel } from './cloud.js';
import * as cloud from '../../core/cloud.js';

/**
 * Renders the setup flow into `root`.
 * `onStart({editionId, clubId, managerName, nationality, difficulty})` begins a career;
 * `onLoad(saveId)` resumes one.
 */
export function renderSetup(root, { onStart, onLoad }) {
  const state = {
    step: 0,
    editionId: 'fc27',
    data: null,
    leagueId: null,
    clubId: null,
    managerName: '',
    nationality: 'England',
    difficulty: 'normal',
    loading: false,
  };

  const draw = () => mount(root, screen(state, draw, { onStart, onLoad }));
  draw();
}

function screen(s, draw, cb) {
  const saves = listSaves();

  return h('div.setup', h('div.setup-in',
    h('div.setup-mark', 'GAFFER'),
    h('div.setup-tag', 'Manager Mode'),

    s.step === 0 && saves.length ? continuePanel(saves, cb, s, draw) : null,

    // Worth showing even with no local careers — a machine you have never played
    // on is exactly the case cloud saves exist for.
    s.step === 0 && cloud.isConfigured()
      ? cloudMenuPanel({ onLoad: cb.onLoad, redraw: draw }) : null,

    h('div.steps',
      step('Edition', 0, s), step('League', 1, s), step('Club', 2, s), step('Manager', 3, s)),

    s.step === 0 ? editionStep(s, draw)
      : s.step === 1 ? leagueStep(s, draw)
      : s.step === 2 ? clubStep(s, draw)
      : managerStep(s, draw, cb),

    h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center',
                        marginTop: '26px' } },
      s.step > 0 ? h('button.btn', {
        onclick: () => { s.step--; draw(); },
      }, 'Back') : null),

    h('p.tiny.muted', { style: { textAlign: 'center', marginTop: '40px', lineHeight: 1.7 } },
      'An unofficial fan project. Squad data from EA\'s public FC 27 ratings database '
      + 'and a 2017 FIFA 18 dataset. Not affiliated with EA Sports or FIFA. '
      + 'Careers are saved in this browser, and in your own Supabase project if you '
      + 'connect one in Options.')));
}

const step = (label, n, s) =>
  h(`div.step${s.step === n ? '.on' : s.step > n ? '.done' : ''}`, label);

/* ------------------------------------------------------------- continue */

function continuePanel(saves, cb, s, draw) {
  return h('div.panel', { style: { marginBottom: '22px' } },
    h('h3', 'Continue a career'),
    h('div', saves.slice(0, 4).map((sv) => h('div', {
      style: { display: 'flex', alignItems: 'center', gap: '14px', padding: '11px 16px',
               borderBottom: '1px solid var(--line-soft)' },
    },
      h('div', { style: { flex: 1 } },
        h('div', { style: { fontFamily: 'var(--fd)', fontSize: '17px' } },
          `${sv.club} — ${sv.manager}`),
        h('div.tiny.muted', `${editionLabel(sv.edition)} · ${sv.season} · saved `
          + new Date(sv.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium',
                                                             timeStyle: 'short' }))),
      h('button.btn.sm.danger', {
        onclick: () => { deleteSave(sv.id); toast('Save deleted'); draw(); },
      }, '✕'),
      h('button.btn.pri', { onclick: () => cb.onLoad(sv.id) }, 'Continue', icon('play'))))),
    h('div.panel-body',
      h('label.btn.sm', { style: { cursor: 'pointer' } },
        'Import a save file',
        h('input', {
          type: 'file', accept: '.json', style: { display: 'none' },
          onchange: async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { await importSave(f); toast('Save imported'); draw(); }
            catch (err) { toast(String(err.message || err), 'bad'); }
          },
        }))));
}

const editionLabel = (id) => EDITIONS.find((e) => e.id === id)?.label || id;

/* --------------------------------------------------------------- steps */

function editionStep(s, draw) {
  return h('div',
    h('div.edition-grid', EDITIONS.map((e) => h(
      `div.edition${s.editionId === e.id ? '.on' : ''}`,
      { onclick: () => { s.editionId = e.id; s.data = null; draw(); } },
      h('div.yr', e.season),
      h('h3', e.label),
      h('p', e.blurb),
      h('div.facts',
        h('div', h('label', 'Players'), h('b', e.id === 'fc27' ? '17,849' : '17,741')),
        h('div', h('label', 'Clubs'), h('b', e.id === 'fc27' ? '670' : '647')),
        h('div', h('label', 'Leagues'), h('b', e.id === 'fc27' ? '34' : '33')),
        h('div', h('label', 'Values'),
          h('b', e.id === 'fc27' ? 'Modelled' : 'Original')))))),

    h('p.tiny.muted', { style: { textAlign: 'center', marginTop: '14px' } },
      s.editionId === 'fc27'
        ? 'EA publishes ratings but not potential, value or wage — those three are modelled '
          + 'from how rating, age and price relate in the FIFA 18 data.'
        : 'FIFA 18 ships its own potential, values and wages, so this edition uses the '
          + 'real numbers throughout.'),

    h('div', { style: { display: 'flex', justifyContent: 'center', marginTop: '22px' } },
      h('button.btn.pri', {
        onclick: async () => {
          s.loading = true; draw();
          s.data = await loadEdition(s.editionId);
          s.leagueId = null; s.clubId = null;
          s.step = 1; s.loading = false; draw();
        },
      }, s.loading ? 'Loading squads…' : 'Continue', icon('next'))));
}

function leagueStep(s, draw) {
  const leagues = (s.data?.leagues || []).filter((l) => l.playable);
  return h('div',
    h('h2', { style: { textAlign: 'center', fontSize: '22px', marginBottom: '16px' } },
      'Choose a division'),
    h('div.pick-list', { style: { maxWidth: '680px', margin: '0 auto' } },
      leagues.map((l) => h(`div.pick${s.leagueId === l.id ? '.on' : ''}`, {
        onclick: () => { s.leagueId = l.id; s.clubId = null; s.step = 2; draw(); },
      },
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
      clubs.map((c) => h(`div.pick${s.clubId === c.id ? '.on' : ''}`, {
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
          h('div.field', h('label', 'Manager name'), nameInput))),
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
          nationality: s.nationality, difficulty: s.difficulty,
        }),
      }, icon('play'), 'Take the job')));
}

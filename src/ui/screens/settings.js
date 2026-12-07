import { audioGesture, mix } from '../../core/audio.js';
/* Options: save management, presentation toggles, and where the data comes from. */

import { h, icon } from '../../core/dom.js';
import { fmtDate } from '../../core/fmt.js';
import { panel, pageHead, toast, modal, closeModal } from '../components.js';
import { getSettings, setSetting, saveGame, exportSave, listSaves, deleteSave,
         forgetLastSave } from '../../game/save.js';
import { cloudPanel } from './cloud.js';

export function renderSettings(app) {
  const g = app.game;
  const s = getSettings();

  const toggle = (key, label, help) => h('div', {
    style: { display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '10px 0',
             borderBottom: '1px solid var(--line-soft)' },
  },
    h('button', {
      style: {
        width: '42px', height: '24px', borderRadius: '12px', flex: 'none', position: 'relative',
        background: s[key] ? 'var(--acc)' : 'var(--panel-3)', transition: 'background .15s',
      },
      onclick: () => { setSetting(key, !s[key]); if (key === 'muted') { audioGesture(); mix(); }
        if (key === 'reducedMotion') document.documentElement.classList.toggle('reduce-motion', !s[key]);
        app.refresh(); },
      'aria-pressed': String(!!s[key]), 'aria-label': label,
    }, h('span', {
      style: {
        position: 'absolute', top: '3px', left: s[key] ? '21px' : '3px',
        width: '18px', height: '18px', borderRadius: '50%',
        background: s[key] ? 'var(--acc-ink)' : 'var(--ink-3)', transition: 'left .15s',
      },
    })),
    h('div', h('div', { style: { fontSize: '13.5px', fontWeight: 600 } }, label),
      h('div.tiny.muted', { style: { marginTop: '2px', lineHeight: 1.5 } }, help)));

  const speedSel = h('select.input', {
    onchange: (e) => { setSetting('commentarySpeed', e.target.value); app.refresh(); },
  }, [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]
    .map(([v, l]) => h('option', { value: v, selected: s.commentarySpeed === v }, l)));

  const volume = (key,label) => h('label.volume-row', label,
    h('input', {type:'range',min:0,max:100,value:s[key],oninput:e => {setSetting(key,+e.target.value); mix();}}));
  const frequency = (key,label) => h('label.field',label,h('select.input',{onchange:e => {
    g.save[key] = e.target.value; app.autosave();
  }}, ['off','normal','frequent'].map((v) => h('option',{value:v,selected:v === (g.save[key] || 'normal')},v))));
  return h('div',
    pageHead('Options', `${g.data.edition.label} · ${g.seasonLabel}`),
    h('div.grid.g2',
      h('div.grid',
        panel('Sound', h('div.panel-body', toggle('muted','Mute sound','Stadium ambience, whistles and menu sounds.'),
          volume('masterVolume','Master volume'), volume('matchVolume','Match volume'), volume('uiVolume','Menu volume'))),
        panel('Presentation', h('div.panel-body',
          h('label.field','Text size',h('select.input',{onchange:e=>{setSetting('textSize',e.target.value);app.render();}},['standard','large'].map(v=>h('option',{value:v,selected:s.textSize===v},v)))),
          toggle('confirmQuickSim','Confirm Sim to End','Ask before the assistant finishes a match.'),
          toggle('watchOnly','Watch-only match default','Let the assistant resolve key chances. Half-time still stops.'),
          toggle('tacticalView','Show tactical pitch','Use the pitch alongside commentary.'),
          toggle('reducedMotion','Reduce motion','Reduce transitions and camera movement.'),
          toggle('portraits', 'Official player photos',
            'Pulls real player portraits from EA\'s public ratings images. Players '
            + 'without one (academy youngsters, and most of the FIFA 18 squads whose '
            + 'careers have since ended) fall back to a generated portrait.'),
          toggle('crests', 'Official club crests',
            'Uses real club artwork where it exists; otherwise a badge in the club\'s colours.'),
          h('div.field', { style: { marginTop: '14px' } },
            h('label', 'Match commentary speed'), speedSel))),

        panel('Gameplay', h('div.panel-body',
          frequency('pressFrequency','Press conferences'),frequency('eventFrequency','Dressing-room events'),
          h('button.btn',{onclick:()=>app.shortcutHelp()},'Keyboard shortcuts · ?'),
          toggle('autoSave', 'Save automatically',
            'Writes the career to this browser after every match and every day advanced.'),
          toggle('confirmAdvance', 'Warn about an illegal XI',
            'Stops you advancing into a match with fewer than eleven available players.')))),

      h('div.grid',
        panel('This career', h('div.panel-body',
          row('Manager', g.save.manager.name),
          row('Club', g.club.name),
          row('Edition', g.data.edition.label),
          row('Season', g.seasonLabel),
          row('Date', fmtDate(g.startYear, g.day)),
          row('Difficulty', g.save.difficulty),
          h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px' } },
            h('button.btn.pri', {
              onclick: () => {
                const r = saveGame(g);
                toast(r.ok ? 'Career saved' : r.error, r.ok ? '' : 'bad');
              },
            }, icon('doc'), 'Save now'),
            h('button.btn', { onclick: () => exportSave(g) }, 'Export to file'),
            h('button.btn.danger', { onclick: () => confirmNew(app) }, 'New career')))),

        panel('Saved careers', savesList(app)),

        cloudPanel(app),

        panel('Where the data comes from', h('div.panel-body',
          h('p.tiny.dim', { style: { lineHeight: 1.7 } },
            'FC 27 squads and ratings come from a snapshot of EA\'s public player '
            + 'ratings database (September 2026). FIFA 18 squads, ratings, values and '
            + 'wages come from a 2017 scrape of sofifa. Potential, values and wages for '
            + 'FC 27 are not published by EA and are modelled here from the relationship '
            + 'between rating, age and price in the FIFA 18 data.'),
          h('p.tiny.dim', { style: { lineHeight: 1.7, marginTop: '8px' } },
            'This is an unofficial fan project, not affiliated with or endorsed by '
            + 'EA Sports or FIFA. Careers are saved in this browser; they only leave it '
            + 'if you connect a Supabase project of your own above.'))))));
}

function savesList(app) {
  const saves = listSaves();
  if (!saves.length) return h('div.empty', 'No saved careers.');
  return h('div', saves.map((s) => h('div', {
    style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 14px',
             borderBottom: '1px solid var(--line-soft)' },
  },
    h('div', { style: { flex: 1 } },
      h('div', { style: { fontSize: '13px', fontWeight: 600 } }, `${s.club} — ${s.manager}`),
      h('div.tiny.muted', `${s.edition} · ${s.season} · `
        + new Date(s.updatedAt).toLocaleDateString('en-GB'))),
    s.id === app.game.save.id ? h('span.chip.good', 'Current')
      : h('button.btn.sm', { onclick: () => { location.assign(location.pathname + '?resume=' + encodeURIComponent(s.id)); } }, 'Load'),
    h('button.btn.sm.danger', {
      onclick: () => {
        if (s.id === app.game.save.id) { toast('That is the career you are playing.', 'warn'); return; }
        modal({ title:'Delete this career?', body:h('p',`${s.manager} · ${s.club} · ${s.season}. This removes the local save.`),
          actions:[h('button.btn',{onclick:closeModal},'Keep career'),h('button.btn.danger',{onclick:() => {
            deleteSave(s.id); closeModal(); app.refresh();
          }},'Delete career')] });
      },
    }, '✕'))));
}

function confirmNew(app) {
  modal({
    title: 'Start a new career?',
    size: 'narrow',
    body: h('p', 'Your current career stays saved in this browser — you can load it '
      + 'again from the main menu.'),
    actions: [
      h('button.btn', { onclick: () => closeModal() }, 'Cancel'),
      h('button.btn.pri', {
        onclick: () => { saveGame(app.game); forgetLastSave(); location.reload(); },
      }, 'New career'),
    ],
  });
}

const row = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '5px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', String(value)));

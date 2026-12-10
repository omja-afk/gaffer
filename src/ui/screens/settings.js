import { h } from '../../core/dom.js';
import { audioGesture, mix } from '../../core/audio.js';
import { signOut } from '../../core/cloud.js';
import { getSettings, setSetting, flushPreferences } from '../../game/save.js';
import { saveNow, saveStatus } from '../../game/cloudsync.js';
import { toast } from '../components.js';

export function renderSettings(app) {
  const game = app.game;
  const s = getSettings();
  const status = h('span.dim', { role: 'status' }, saveStatus(game));
  const toggle = (key, label) => h('label.setting-line', label, h('input', {
    type: 'checkbox', 'aria-label': label, checked: s[key], onchange: e => {
      setSetting(key, e.target.checked);
      if (key === 'muted') { audioGesture(); mix(); }
      if (key === 'reducedMotion') document.documentElement.classList.toggle('reduce-motion', e.target.checked);
    },
  }));
  const select = (label, value, choices, change) => h('label.setting-line', label,
    h('select.input', { onchange: e => change(e.target.value) }, choices.map(v =>
      h('option', { value: v, selected: value === v }, v[0].toUpperCase() + v.slice(1)))));
  const volume = (key, label) => h('label.setting-line', label, h('input', {
    type: 'range', min: 0, max: 100, value: s[key], onchange: e => { setSetting(key, +e.target.value); mix(); },
  }));
  const action = (label, after) => h('button.btn', { onclick: async e => {
    const button = e.currentTarget;
    button.disabled = true; status.textContent = 'Saving…';
    try {
      await Promise.all([saveNow(game), flushPreferences()]);
      status.textContent = 'Saved';
      if (after) await after();
    } catch (err) { status.textContent = err.message; toast(err.message, 'bad'); }
    finally { button.disabled = false; }
  } }, label);
  return h('section.career-options', h('h1', 'Career Settings'),
    h('section.panel.options-card', h('h2', 'Preferences'),
      toggle('muted', 'Mute sound'), toggle('reducedMotion', 'Reduce motion'),
      select('Text size', s.textSize, ['standard', 'large'], value => {
        setSetting('textSize', value); document.documentElement.classList.toggle('large-text', value === 'large');
      }),
      h('details', h('summary', 'Match & presentation options'),
        select('Commentary speed', s.commentarySpeed, ['slow','normal','fast'], v => setSetting('commentarySpeed',v)),
        toggle('confirmQuickSim','Confirm Sim to End'), toggle('watchOnly','Watch-only matches'),
        toggle('tacticalView','Show tactical pitch'), toggle('confirmAdvance','Check starting XI before advancing'),
        toggle('portraits','Player photos'), toggle('crests','Club crests'),
        volume('masterVolume','Master volume'), volume('matchVolume','Match volume'), volume('uiVolume','Menu volume'), volume('musicVolume','Music volume'),
        ...[['pressFrequency','Press conferences'],['eventFrequency','Dressing-room events']].map(([key,label]) =>
          select(label, game.save[key] || 'normal', ['off','normal','frequent'], v => { game.save[key]=v; app.autosave(); })),
        h('button.btn.sm', { onclick: () => app.shortcutHelp() }, 'Keyboard shortcuts'))),
    h('section.panel.options-card', h('div.settings-heading', h('h2', 'Career'), status),
      h('p.dim', game.club.name + ' · ' + game.seasonLabel),
      h('div.account-tools', action('Save now'), action('Career menu', () => location.assign('?play=enter')),
        action('Sign out', async () => { await signOut(); location.reload(); }))));
}

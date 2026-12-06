/* The cloud-saves UI, shared by the Options screen and the main menu.
 *
 * Both panels redraw themselves rather than going through app.refresh(): these
 * are forms, and a full screen rebuild would throw away whatever is half-typed.
 */

import { h, icon } from '../../core/dom.js';
import { toast, modal, closeModal } from '../components.js';
import { writeSave, saveMeta, getSettings, setSetting, listSaves } from '../../game/save.js';
import { EDITIONS } from '../../core/data.js';
import * as cloud from '../../core/cloud.js';
import { pushNow, syncState, syncLabel, agoText, cloudReady } from '../../game/cloudsync.js';

const editionLabel = (id) => EDITIONS.find((e) => e.id === id)?.label || id;

/* ------------------------------------------------------- the Options panel */

export function cloudPanel(app) {
  const ui = { email: '', password: '', url: '', key: '', busy: '', rows: null, loaded: false };
  const host = h('div.panel');

  const draw = () => {
    while (host.firstChild) host.removeChild(host.firstChild);
    host.append(h('h3', 'Cloud saves',
      h('span.grow'), chip(syncLabel())));
    host.append(body(app, ui, draw));
  };

  draw();
  return host;
}

const chip = ({ text, kind }) => h(`span.chip${kind ? '.' + kind : ''}`,
  { style: { marginLeft: 'auto', fontWeight: 600 } }, text);

function body(app, ui, draw) {
  if (!cloud.isConfigured()) return connectForm(ui, draw);
  if (!cloud.signedIn()) return authForm(ui, draw);
  return account(app, ui, draw);
}

/* ------------------------------------------------------------ 1. connect */

function connectForm(ui, draw) {
  const urlInput = h('input.input', {
    placeholder: 'https://xxxxxxxxxxxx.supabase.co', value: ui.url,
    oninput: (e) => { ui.url = e.target.value; },
  });
  const keyInput = h('input.input', {
    placeholder: 'anon public key', value: ui.key, spellcheck: 'false',
    oninput: (e) => { ui.key = e.target.value; },
  });

  return h('div.panel-body',
    h('p.tiny.dim', { style: { lineHeight: 1.7, marginBottom: '12px' } },
      'Careers are saved in this browser by default. Connect a free Supabase '
      + 'project and they are mirrored to your account as well, so you can pick '
      + 'a save up on another machine. Both keys below are on the project\'s '
      + 'Settings → API page.'),

    h('div.field', h('label', 'Project URL'), urlInput),
    h('div.field', { style: { marginTop: '10px' } },
      h('label', 'Anon public key'), keyInput),

    h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px' } },
      h('button.btn.pri', {
        onclick: () => {
          try {
            cloud.setCloudConfig(ui.url, ui.key);
            ui.url = ui.key = '';
            toast('Project connected — now sign in.');
            draw();
          } catch (err) {
            toast(String(err.message || err), 'bad');
          }
        },
      }, icon('cloud'), 'Connect'),
      h('button.btn', { onclick: () => showSetupHelp() }, 'How do I set this up?')),

    h('p.tiny.muted', { style: { marginTop: '14px', lineHeight: 1.6 } },
      'The anon key is meant to be public — it is what every Supabase browser app '
      + 'ships. What keeps a career private is the row-level security policy in '
      + 'the setup SQL, which only ever lets an account read its own rows.'));
}

/** The one-off project setup, with the SQL read straight from the repo file. */
function showSetupHelp() {
  const sqlBox = h('pre.tiny', {
    style: { maxHeight: '220px', overflow: 'auto', background: 'var(--panel-3)',
             padding: '10px', borderRadius: '4px', whiteSpace: 'pre', marginTop: '6px' },
  }, 'Loading supabase/schema.sql…');

  fetch(new URL('../../../supabase/schema.sql', import.meta.url))
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((t) => { sqlBox.textContent = t; })
    .catch(() => { sqlBox.textContent = 'Could not read supabase/schema.sql — it is in the repo.'; });

  modal({
    title: 'Connecting a Supabase project',
    body: h('div',
      h('ol', { style: { lineHeight: 1.9, paddingLeft: '18px', fontSize: '13px' } },
        h('li', 'Create a free project at supabase.com. Any region is fine.'),
        h('li', 'Open the SQL editor and run the script below. It makes one table '
              + 'and the policy that keeps each account\'s careers to itself.'),
        h('li', 'Go to Settings → API and copy the Project URL and the anon public key '
              + 'into the two fields here.'),
        h('li', 'Create an account in the game with any email and password. If the '
              + 'project has email confirmation switched on — it is on by default — '
              + 'confirm the mail before signing in.')),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' } },
        h('b.tiny', 'supabase/schema.sql'),
        h('button.btn.sm', {
          onclick: () => {
            navigator.clipboard?.writeText(sqlBox.textContent)
              .then(() => toast('SQL copied'), () => toast('Could not copy', 'bad'));
          },
        }, 'Copy')),
      sqlBox),
    actions: [h('button.btn.pri', { onclick: () => closeModal() }, 'Got it')],
  });
}

/* --------------------------------------------------------------- 2. auth */

function authForm(ui, draw) {
  const emailInput = h('input.input', {
    type: 'email', placeholder: 'you@example.com', value: ui.email, autocomplete: 'username',
    oninput: (e) => { ui.email = e.target.value; },
  });
  const pwInput = h('input.input', {
    type: 'password', placeholder: 'password', value: ui.password,
    autocomplete: 'current-password',
    oninput: (e) => { ui.password = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') go(false); },
  });

  const setBusy = (what) => { ui.busy = what; draw(); };

  async function go(creating) {
    if (!ui.email.trim() || !ui.password) {
      toast('Enter an email and a password.', 'warn');
      return;
    }
    setBusy(creating ? 'create' : 'signin');
    try {
      if (creating) {
        const r = await cloud.signUp(ui.email, ui.password);
        if (!r.confirmed) {
          ui.busy = '';
          toast('Account created — confirm the email, then sign in.', 'warn');
          draw();
          return;
        }
      } else {
        await cloud.signIn(ui.email, ui.password);
      }
      // Prove the table and policy are actually there before the player trusts
      // this with a career; a missing table otherwise only shows up on upload.
      await cloud.testConnection();
      ui.password = '';
      ui.busy = '';
      toast(`Signed in as ${cloud.accountEmail()}`);
      draw();
    } catch (err) {
      ui.busy = '';
      toast(String(err.message || err), 'bad');
      draw();
    }
  }

  return h('div.panel-body',
    h('p.tiny.dim', { style: { marginBottom: '12px' } },
      `Connected to ${short(cloud.cloudConfig().url)}. Sign in to sync careers.`),
    h('div.field', h('label', 'Email'), emailInput),
    h('div.field', { style: { marginTop: '10px' } }, h('label', 'Password'), pwInput),
    h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' } },
      h('button.btn.pri', { onclick: () => go(false), disabled: !!ui.busy },
        ui.busy === 'signin' ? 'Signing in…' : 'Sign in'),
      h('button.btn', { onclick: () => go(true), disabled: !!ui.busy },
        ui.busy === 'create' ? 'Creating…' : 'Create account'),
      h('button.btn.sm', {
        onclick: async () => {
          if (!ui.email.trim()) { toast('Enter your email first.', 'warn'); return; }
          try {
            await cloud.sendPasswordReset(ui.email);
            toast('Password reset email sent.');
          } catch (err) { toast(String(err.message || err), 'bad'); }
        },
      }, 'Reset password'),
      h('span.grow'),
      h('button.btn.sm.danger', {
        onclick: () => { cloud.clearCloudConfig(); toast('Project disconnected'); draw(); },
      }, 'Use another project')));
}

const short = (url) => String(url).replace(/^https?:\/\//, '');

/* ------------------------------------------------------------ 3. account */

function account(app, ui, draw) {
  const s = getSettings();

  if (!ui.loaded) {
    ui.loaded = true;
    refreshRows(ui, draw);
  }

  return h('div.panel-body',
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px',
                        paddingBottom: '10px', borderBottom: '1px solid var(--line-soft)' } },
      icon('cloud'),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { style: { fontSize: '13px', fontWeight: 600 } }, cloud.accountEmail()),
        h('div.tiny.muted', short(cloud.cloudConfig().url))),
      h('button.btn.sm', {
        onclick: async () => { await cloud.signOut(); ui.rows = null; ui.loaded = false; toast('Signed out'); draw(); },
      }, 'Sign out')),

    h('div', { style: { display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' } },
      h('button.btn.pri', {
        disabled: syncState.busy,
        onclick: async () => {
          const r = await pushNow(app.game);
          toast(r.ok ? `Career uploaded (${kb(r.bytes)})` : r.error, r.ok ? '' : 'bad');
          refreshRows(ui, draw);
        },
      }, icon('cloud'), syncState.busy ? 'Uploading…' : 'Upload this career'),
      h('button.btn', { onclick: () => refreshRows(ui, draw, true) }, 'Refresh list')),

    syncState.lastError
      ? h('p.tiny', { style: { color: 'var(--red)', marginTop: '10px' } }, syncState.lastError)
      : null,

    h('div', { style: { marginTop: '14px', paddingTop: '10px',
                        borderTop: '1px solid var(--line-soft)' } },
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '9px',
                            fontSize: '13px', cursor: 'pointer' } },
        h('input', {
          type: 'checkbox', checked: s.cloudSync,
          onchange: (e) => { setSetting('cloudSync', e.target.checked); draw(); },
        }),
        'Sync automatically while I play'),
      h('p.tiny.muted', { style: { marginTop: '4px', lineHeight: 1.6 } },
        'Uploads at most once every couple of minutes, and once more when you '
        + 'leave the tab. A career is a few hundred kilobytes compressed.')),

    h('div', { style: { marginTop: '14px' } },
      h('div.tiny.dim', { style: { marginBottom: '6px' } }, 'In the cloud'),
      rowsView(ui, draw, app)));
}

const kb = (b) => `${Math.max(1, Math.round(b / 1024))} KB`;

async function refreshRows(ui, draw, loud = false) {
  ui.rows = 'loading';
  draw();
  try {
    ui.rows = await cloud.listCloudSaves();
    if (loud) toast(`${ui.rows.length} career${ui.rows.length === 1 ? '' : 's'} in the cloud`);
  } catch (err) {
    ui.rows = { error: String(err.message || err) };
  }
  draw();
}

function rowsView(ui, draw, app) {
  if (ui.rows === 'loading') return h('div.empty.tiny', 'Reading your cloud saves…');
  if (!ui.rows) return h('div.empty.tiny', '—');
  if (ui.rows.error) return h('div.empty.tiny', { style: { color: 'var(--red)' } }, ui.rows.error);
  if (!ui.rows.length) return h('div.empty.tiny', 'Nothing uploaded yet.');

  return h('div', ui.rows.map((r) => cloudRow(r, {
    current: app?.game?.save?.id === r.id,
    onDownload: () => downloadInto(r, () => refreshRows(ui, draw)),
    onDelete: async () => {
      try {
        await cloud.deleteCloudSave(r.id);
        toast('Removed from the cloud');
      } catch (err) { toast(String(err.message || err), 'bad'); }
      refreshRows(ui, draw);
    },
  })));
}

function cloudRow(r, { current, onDownload, onDelete, loadLabel = 'Download' }) {
  return h('div', {
    style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 0',
             borderBottom: '1px solid var(--line-soft)' },
  },
    h('div', { style: { flex: 1, minWidth: 0 } },
      h('div', { style: { fontSize: '13px', fontWeight: 600 } }, `${r.club} — ${r.manager}`),
      h('div.tiny.muted', `${editionLabel(r.edition)} · ${r.season} · `
        + `${agoText(r.updatedAt)}${r.bytes ? ` · ${kb(r.bytes)}` : ''}`)),
    current ? h('span.chip.good', 'Playing')
      : h('button.btn.sm', { onclick: onDownload }, loadLabel),
    h('button.btn.sm.danger', { onclick: onDelete, title: 'Delete from the cloud' }, '✕'));
}

/**
 * Pull a career down into the local slots. If this browser already has a newer
 * copy of the same career, say so — silently overwriting it is how a weekend of
 * play disappears.
 */
function downloadInto(row, after, onReady) {
  const local = saveMeta(row.id);
  const run = async () => {
    try {
      const save = await cloud.pullSave(row.id);
      writeSave(save, { club: row.club, season: row.season });
      toast(`${row.club} downloaded`);
      after?.();
      onReady?.(row.id);
    } catch (err) {
      toast(String(err.message || err), 'bad');
      after?.();
    }
  };

  if (local && local.updatedAt > row.updatedAt + 60_000) {
    modal({
      title: 'This browser has a newer copy',
      size: 'narrow',
      body: h('div',
        h('p', `The copy saved here was last played ${agoText(local.updatedAt)}; `
          + `the cloud copy is from ${agoText(row.updatedAt)}.`),
        h('p.dim', 'Downloading replaces the one saved in this browser.')),
      actions: [
        h('button.btn', { onclick: () => { closeModal(); after?.(); } }, 'Keep the local one'),
        h('button.btn.pri', { onclick: () => { closeModal(); run(); } }, 'Download anyway'),
      ],
    });
    return;
  }
  run();
}

/* ------------------------------------------------------- the menu panel */

/**
 * The main-menu version: the point of cloud saves is sitting down at a machine
 * with no local careers on it, so they have to be reachable before a game loads.
 */
export function cloudMenuPanel({ onLoad, redraw }) {
  const host = h('div.panel', { style: { marginBottom: '22px' } });
  const ui = { rows: null, loaded: false, email: '', password: '', url: '', key: '', busy: '' };

  const draw = () => {
    while (host.firstChild) host.removeChild(host.firstChild);
    host.append(h('h3', 'Cloud saves', h('span.grow'),
      cloud.signedIn() ? chip({ text: cloud.accountEmail(), kind: 'good' })
        : cloud.isConfigured() ? chip({ text: 'Signed out', kind: 'warn' }) : null));

    if (!cloud.isConfigured()) { host.append(connectForm(ui, draw)); return; }
    if (!cloud.signedIn()) { host.append(authForm(ui, draw)); return; }

    if (!ui.loaded) { ui.loaded = true; refreshRows(ui, draw); }

    host.append(h('div.panel-body',
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px',
                          marginBottom: '8px' } },
        h('span.tiny.dim', { style: { flex: 1 } },
          'Careers on your account. Downloading one adds it to this browser.'),
        h('button.btn.sm', { onclick: () => refreshRows(ui, draw, true) }, 'Refresh'),
        h('button.btn.sm', {
          onclick: async () => { await cloud.signOut(); ui.loaded = false; ui.rows = null; draw(); },
        }, 'Sign out')),
      menuRows(ui, draw, onLoad, redraw)));
  };

  draw();
  return host;
}

function menuRows(ui, draw, onLoad, redraw) {
  if (ui.rows === 'loading') return h('div.empty.tiny', 'Reading your cloud saves…');
  if (!ui.rows) return h('div.empty.tiny', '—');
  if (ui.rows.error) return h('div.empty.tiny', { style: { color: 'var(--red)' } }, ui.rows.error);
  if (!ui.rows.length) return h('div.empty.tiny', 'No careers uploaded from any machine yet.');

  const localIds = new Set(listSaves().map((s) => s.id));
  return h('div', ui.rows.map((r) => cloudRow(r, {
    current: false,
    loadLabel: localIds.has(r.id) ? 'Download' : 'Download & play',
    onDownload: () => downloadInto(r, () => { refreshRows(ui, draw); redraw?.(); },
      (id) => onLoad?.(id)),
    onDelete: async () => {
      try { await cloud.deleteCloudSave(r.id); toast('Removed from the cloud'); }
      catch (err) { toast(String(err.message || err), 'bad'); }
      refreshRows(ui, draw);
    },
  })));
}

export { cloudReady };

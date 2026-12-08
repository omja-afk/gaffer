import { audioGesture, sound } from './core/audio.js';
import { $, h, mount } from './core/dom.js';
import { loadEdition } from './core/data.js';
import { editionId } from './core/edition.js';
import { finishGoogleSignIn, signedIn, listCloudSaves, pullSave, signOut } from './core/cloud.js';
import { Game } from './game/world.js';
import { loadPreferences, getSettings } from './game/save.js';
import { saveNow, watchForExit } from './game/cloudsync.js';
import { App } from './ui/app.js';
import { handleAccountLink, renderLogin } from './ui/screens/cloud.js';
import { renderSetup } from './ui/screens/setup.js';
import { toast } from './ui/components.js';

document.addEventListener('click', e => {
  if (e.isTrusted) { audioGesture(); if (e.target.closest('button')) sound('click'); }
}, true);
window.addEventListener('gaffer-preference-error', () => toast('Preferences could not be saved. Retry from Career Settings.', 'bad'));
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
const root = $('#app');
const boot = $('#boot');
const message = $('.boot-msg');
const setBoot = text => { message.textContent = text; };
const hideBoot = () => boot.remove();
let opening = false;
let resume = new URLSearchParams(location.search).get('resume');

async function openCareer(text, build) {
  if (opening || !signedIn()) return;
  opening = true;
  document.body.append(boot);
  setBoot(text);
  try {
    const game = await build();
    const app = new App(root, game, game.data);
    app.render();
    watchForExit(game, err => toast(err.message, 'bad'));
  } catch (err) { toast(err.message || 'Could not open this career.', 'bad'); }
  finally { opening = false; hideBoot(); }
}

async function enter() {
  if (!signedIn()) { renderLogin(root, enter); hideBoot(); return; }
  try {
    const [saves] = await Promise.all([listCloudSaves(editionId()), loadPreferences()]);
    document.documentElement.classList.toggle('reduce-motion', getSettings().reducedMotion);
    const onLoad = id => openCareer('Opening your career…', async () => {
      const [save, data] = await Promise.all([pullSave(id, editionId()), loadEdition(editionId(), setBoot)]);
      return new Game(data, save);
    });
    renderSetup(root, { saves, onLoad, onStart: options => openCareer('Building your career…', async () => {
      const game = Game.create(await loadEdition(editionId(), setBoot), options);
      await saveNow(game);
      return game;
    }) });
    hideBoot();
    if (resume) {
      const id = resume; resume = null;
      history.replaceState(null, '', location.pathname);
      if (saves.some(slot => slot.id === id)) await onLoad(id);
    }
  } catch (err) {
    hideBoot();
    if (!signedIn()) { renderLogin(root, enter); return; }
    mount(root, h('main.setup.account-gate', h('section.login-card', h('h1', 'Could not open your careers'),
      h('p', err.message), h('button.btn.pri', { onclick: enter }, 'Retry'),
      h('button.btn', { onclick: async () => { await signOut(); await enter(); } }, 'Sign out'))));
  }
}

async function start() {
  try { const google = await finishGoogleSignIn(); resume = google?.careerId || resume; }
  catch (err) { toast(err.message, 'bad'); }
  await enter();
  handleAccountLink();
}
start();

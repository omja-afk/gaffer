import { audioGesture, sound } from './core/audio.js';
import { getSettings } from './game/save.js';
/* Entry point: boot the front end, then hand off to the game shell. */

import { $ } from './core/dom.js';
import { loadEdition } from './core/data.js';
import { accountEmail, finishGoogleSignIn } from './core/cloud.js';
import { Game } from './game/world.js';
import { loadSave, saveGame } from './game/save.js';
import { watchForExit } from './game/cloudsync.js';
import { App } from './ui/app.js';
import { handleAccountLink } from './ui/screens/cloud.js';
import { renderSetup } from './ui/screens/setup.js';
import { toast } from './ui/components.js';

document.documentElement.classList.toggle('reduce-motion', getSettings().reducedMotion);
document.addEventListener('click', (e) => { if (e.isTrusted) { audioGesture(); if (e.target.closest('button')) sound('click'); } }, true);
const root = $('#app');
const boot = $('#boot');
const bootMsg = $('.boot-msg');

const setBoot = (msg) => { if (bootMsg) bootMsg.textContent = msg; };
const hideBoot = () => {
  if (!boot) return;
  boot.classList.add('gone');
  setTimeout(() => { if (boot.classList.contains('gone')) boot.remove(); }, 420);
};

let opening = false;
async function openCareer(message, build) {
  if (opening) return;
  opening = true;
  try {
    if (!boot.isConnected) document.body.append(boot);
    boot.classList.remove('gone');
    setBoot(message);
    await frame();
    const game = await build();
    launch(game, game.data);
  } catch (error) {
    console.error(error);
    hideBoot();
    renderSetup(root, callbacks);
    toast('Could not open the career. Check the connection and try again.', 'bad');
  } finally {
    opening = false;
  }
}

const callbacks = {
  onStart: (options) => openCareer('Building the world…', async () => {
    const data = await loadEdition(options.editionId, setBoot);
    const game = Game.create(data, options);
    if (!saveGame(game).ok) toast('Local storage is full or unavailable. Export your career in Options.', 'bad');
    return game;
  }),
  onLoad: (id) => {
    const save = loadSave(id);
    if (!save) { toast('That save could not be read.', 'bad'); return; }
    return openCareer('Loading your career…', async () => new Game(await loadEdition(save.edition, setBoot), save));
  },
};

async function start() {
  let google;
  try {
    google = await finishGoogleSignIn();
  } catch (error) {
    toast(error.message, 'bad');
  }
  if (google) {
    toast('Signed in with Google as ' + accountEmail());
    if (google.careerId && loadSave(google.careerId)) {
      callbacks.onLoad(google.careerId);
      return;
    }
  }
  const query = new URLSearchParams(location.search);
  if (query.has('resume')) {
    const id = query.get('resume');
    history.replaceState(null, '', location.pathname);
    if (loadSave(id)) { callbacks.onLoad(id); return; }
  }
  renderSetup(root, callbacks);
  hideBoot();
  handleAccountLink();
}

function launch(game, data) {
  const app = new App(root, game, data);
  window.__gaffer = { app, game, data };   // handy in the console, harmless in play
  app.render();
  hideBoot();

  // Save on the way out so a refresh never loses a session.
  window.addEventListener('beforeunload', () => {
    try { saveGame(game); } catch {}
  });
  watchForExit(game);
}

const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));

start();

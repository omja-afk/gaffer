import { audioGesture, sound } from './core/audio.js';
import { getSettings } from './game/save.js';
/* Entry point: boot the front end, then hand off to the game shell. */

import { $ } from './core/dom.js';
import { loadEdition } from './core/data.js';
import { Game } from './game/world.js';
import { loadSave, saveGame } from './game/save.js';
import { watchForExit } from './game/cloudsync.js';
import { App } from './ui/app.js';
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

async function start() {
  try {
    const callbacks = {
      onStart: async ({ editionId, clubId, managerName, nationality, difficulty, philosophy, avatar }) => {
        if (!boot.isConnected) document.body.append(boot);
        boot.classList.remove('gone');
        boot.style.display = '';
        setBoot('Building the world…');
        await frame();
        const data = await loadEdition(editionId, setBoot);
        const game = Game.create(data, { clubId, managerName, nationality, difficulty, philosophy, avatar });
        saveGame(game);
        launch(game, data);
      },
      onLoad: async (saveId) => {
        const save = loadSave(saveId);
        if (!save) { toast('That save could not be read.', 'bad'); return; }
        if (!boot.isConnected) document.body.append(boot);
        boot.classList.remove('gone');
        boot.style.display = '';
        setBoot('Loading your career…');
        await frame();
        const data = await loadEdition(save.edition, setBoot);
        const game = new Game(data, save);
        launch(game, data);
      },
    };
    if (new URLSearchParams(location.search).has('resume')) {
      const id = new URLSearchParams(location.search).get('resume');
      history.replaceState(null, '', location.pathname);
      if (loadSave(id)) await callbacks.onLoad(id); else renderSetup(root, callbacks);
    } else renderSetup(root, callbacks);
    hideBoot();
  } catch (err) {
    console.error(err);
    setBoot('Could not load the game data.');
    boot.querySelector('.boot-bar')?.remove();
  }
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

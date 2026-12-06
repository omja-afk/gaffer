/* Entry point: boot the front end, then hand off to the game shell. */

import { $ } from './core/dom.js';
import { loadEdition } from './core/data.js';
import { Game } from './game/world.js';
import { loadSave, saveGame } from './game/save.js';
import { watchForExit } from './game/cloudsync.js';
import { App } from './ui/app.js';
import { renderSetup } from './ui/screens/setup.js';
import { toast } from './ui/components.js';

const root = $('#app');
const boot = $('#boot');
const bootMsg = $('.boot-msg');

const setBoot = (msg) => { if (bootMsg) bootMsg.textContent = msg; };
const hideBoot = () => {
  if (!boot) return;
  boot.classList.add('gone');
  setTimeout(() => boot.remove(), 420);
};

async function start() {
  try {
    renderSetup(root, {
      onStart: async ({ editionId, clubId, managerName, nationality, difficulty }) => {
        boot.classList.remove('gone');
        boot.style.display = '';
        setBoot('Building the world…');
        await frame();
        const data = await loadEdition(editionId, setBoot);
        const game = Game.create(data, { clubId, managerName, nationality, difficulty });
        saveGame(game);
        launch(game, data);
      },
      onLoad: async (saveId) => {
        const save = loadSave(saveId);
        if (!save) { toast('That save could not be read.', 'bad'); return; }
        boot.classList.remove('gone');
        boot.style.display = '';
        setBoot('Loading your career…');
        await frame();
        const data = await loadEdition(save.edition, setBoot);
        const game = new Game(data, save);
        launch(game, data);
      },
    });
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

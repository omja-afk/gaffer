// A real DOM, the production screens, an isolated save store and a controllable match clock.
import { App } from '../src/ui/app.js';
import { Game } from '../src/game/world.js';
import { loadEdition } from '../src/core/data.js';
import { setSetting, loadSave } from '../src/game/save.js';

const output = document.querySelector('#check');
const root = document.querySelector('#app');
const log = [];
const check = (ok, message) => { if (!ok) throw Error(message); log.push(message); };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const button = (label, parent = document) => [...parent.querySelectorAll('button')].find(b => label.test(b.textContent.trim()));
const press = (label, parent) => {
  const el = button(label,parent);
  if (!el || el.disabled) throw Error('Missing enabled control ' + label);
  el.click();
};
const store = new Map();
Object.defineProperty(window,'localStorage',{value:{getItem:k=>store.get(k) ?? null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}});
let copies = 0;
Object.defineProperty(navigator,'clipboard',{value:{writeText:async () => { copies++; },write:async () => { copies++; }}});
const intervals = new Map();
let nextId = 1;
const nativeInterval = window.setInterval, nativeClear = window.clearInterval;
window.setInterval = (fn,ms) => { const id = nextId++; intervals.set(id,{fn,ms}); return id; };
window.clearInterval = id => intervals.delete(id);
async function run() {
  const data = await loadEdition('fc27');
  const club = data.clubs.find(c => c.name === 'Liverpool');
  const game = Game.create(data,{clubId:club.id,managerName:'Regression Manager',seed:2707});
  const app = new App(root,game,data);
  setSetting('watchOnly',true); setSetting('photos',false); setSetting('tacticalView',false);
  app.render();
  check(root.textContent.includes('Regression Manager'),'Fresh career opens on its manager and club');
  const first = root.querySelector('.btn-advance');
  first.click(); first.click(); await pause(60);
  check(game.day === 1 && !game.save.pendingMatch,'Double click advances one day');
  check(copies === 0,'Advance leaves the clipboard untouched');
  await app.runTo(10);
  const bad = game.save.tactics.lineup[1];
  game.state(bad).bannedMatches = 2;
  app.advanceAfter = 0; app.advance();
  press(/^Advance anyway$/); await pause(70);
  check(!game.save.tactics.lineup.includes(bad) && game.day === 11,'Assistant action repairs selection before advancing');
  await Promise.all([app.runTo(100),app.runTo(100)]);
  check(game.day === 12 && app.screen === 'prematch' && !game.save.results.some(r=>r.mine),'A long jump stops at pre-match');
  check(root.textContent.includes('Team sheets and previous meetings'),'Both team sheets render in pre-match');
  press(/^Back the players$/);
  check(game.save.manager.style === 'Player advocate','Pre-match press response changes manager identity');
  press(/^Kick off/);
  const match = app.liveMatch, ui = app.matchUI;
  check(intervals.get(ui.timer)?.ms === 1150,'Normal match pace is 1,150 ms per minute');
  intervals.get(ui.timer).fn();
  check(root.querySelector('.md-sb-clock').textContent === '01:00','Event minute and scoreboard agree');
  press(/^Fast$/);
  check(intervals.get(ui.timer)?.ms === 470,'Fast match pace is 470 ms per minute');
  while (ui.playing && match.state.minute < 55) intervals.get(ui.timer).fn();
  check(match.state.minute === 45 && !ui.playing && !ui.timer,'Watch-only stops at half-time');
  const side = match.state.home.isUser ? match.state.home : match.state.away;
  const subsBefore = side.subsLeft;
  press(/^Encourage$/);
  press(/^Substitutions/);
  const lists = document.querySelectorAll('.sub-col');
  lists[0].querySelectorAll('.sub-row')[1].click();
  lists[1].querySelector('.sub-row').click();
  press(/^Make the change$/);
  check(side.subsLeft === subsBefore - 1,'Half-time substitution changes the live team');
  press(/^Back to Match$/);
  press(/^Touchline/);
  press(/^Attacking$/); press(/^Back to Match$/);
  check(side.tactics.mentality === game.save.tactics.mentality && match.state.minute === 45,'Tactical change reaches engine during interval');
  press(/^Start second half$/);
  while (ui.playing && match.state.minute < 102) intervals.get(ui.timer).fn();
  await pause(550);
  const result = game.save.results.find(r=>r.mine);
  check(game.save.pendingMatch === null && match.state.finished && result.hg === match.state.home.goals && result.ag === match.state.away.goals,'Full-time recorded once and agrees with scoreboard');
  check(loadSave(game.save.id).lastMatchReport.homeGoals === result.hg,'Saved report matches score');
  press(/^Continue$/,document.querySelector('.modal'));
  check(root.textContent.includes('Last match report') && !root.textContent.includes('No matches played yet'),'Hub displays form and report after one appearance');
  app.calView = {tab:'month',month:null}; app.go('calendar');
  const total = [...root.querySelectorAll('*')].find(e=>e.childElementCount === 0 && e.textContent === 'Matches scheduled');
  check(Number(total.parentElement.lastElementChild.textContent) === root.querySelectorAll('.cal-cell.has').length,'Calendar count equals rendered fixture cells after a result');
  for (const id of ['squad','stats','market','academy','inbox','club','board','settings']) {
    app.go(id); check(!root.textContent.includes('Something went wrong drawing'),'Renders '+id);
  }
  await app.runTo(28);
  check(game.day === 26 && game.save.results.filter(r=>r.mine).length === 1 && copies === 0,'Following weeks stop for the second friendly');
}
try {
  await run(); output.dataset.result = 'pass'; output.textContent = 'PASS · '+log.length+' browser checks';
} catch (e) { output.dataset.result='fail'; output.textContent='FAIL after '+log.length+' checks · '+e.message; console.error(e); }
finally { window.setInterval=nativeInterval; window.clearInterval=nativeClear; }

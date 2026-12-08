// Coalesce rapid gameplay changes and serialize writes per open career.
import { pushSave } from '../core/cloud.js';
const queues = new WeakMap();

function queue(game) {
  if (!queues.has(game)) queues.set(game, { revision: 0, saved: 0, active: null, timer: null, error: '' });
  return queues.get(game);
}

export function saveStatus(game) {
  const q = queue(game);
  return q.error || (q.saved < q.revision ? 'Saving…' : 'Saved');
}

export function flushCareer(game) {
  const q = queue(game);
  clearTimeout(q.timer);
  q.timer = null;
  if (q.active) return q.active;
  q.active = (async () => {
    while (q.saved < q.revision) {
      const version = q.revision;
      await pushSave(game.save, { club: game.club?.name, season: game.seasonLabel });
      q.saved = version;
    }
    q.error = '';
  })().catch(err => {
    q.error = err.message || 'Save failed. Try again.';
    throw err;
  }).finally(() => { q.active = null; });
  return q.active;
}

export function saveNow(game) {
  queue(game).revision++;
  return flushCareer(game);
}

export function scheduleSave(game, onError) {
  const q = queue(game);
  q.revision++;
  if (q.timer) return;
  q.timer = setTimeout(() => {
    q.timer = null;
    flushCareer(game).catch(onError);
  }, 350);
}

export function watchForExit(game, onError) {
  const flush = () => {
    if (queue(game).saved < queue(game).revision) flushCareer(game).catch(onError);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('online', flush);
  window.addEventListener('beforeunload', event => {
    if (queue(game).saved < queue(game).revision) {
      flush();
      event.preventDefault();
      event.returnValue = '';
    }
  });
}

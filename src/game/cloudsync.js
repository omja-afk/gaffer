/* Keeps the career the player is in mirrored to their Supabase project.
 *
 * The local slot stays the source of truth — this only ever copies it upward.
 * Uploads are throttled because a career is a few hundred kilobytes even
 * compressed, and the autosave fires on every advanced day; pushing each one
 * would spend the player's bandwidth and their project's quota to no purpose.
 */

import * as cloud from '../core/cloud.js';
import { getSettings } from './save.js';

/** How long play has to pass between background uploads. */
const MIN_GAP_MS = 120_000;

export const syncState = {
  busy: false,
  dirty: false,
  lastAt: 0,
  lastBytes: 0,
  lastError: null,
};

const listeners = new Set();
export function onSyncChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const announce = () => { for (const fn of listeners) { try { fn(syncState); } catch { /* a dead screen must not break syncing */ } } };

/** True when there is a project connected and somebody signed in to it. */
export const cloudReady = () => cloud.isConfigured() && cloud.signedIn();

/** The career has moved on since the last upload. */
export function markDirty() {
  if (!cloudReady()) return;
  syncState.dirty = true;
}

/**
 * Upload now, whatever the throttle says. Resolves to {ok, bytes} or {ok:false,
 * error} — it never throws, because every caller is a UI button or a timer.
 */
export async function pushNow(game) {
  if (!cloudReady()) return { ok: false, error: 'No cloud account is connected.' };
  if (syncState.busy) return { ok: false, error: 'A sync is already running.' };

  syncState.busy = true;
  syncState.dirty = false;
  syncState.lastError = null;
  announce();
  try {
    const r = await cloud.pushSave(game.save, {
      club: game.club?.name ?? null,
      season: game.seasonLabel ?? null,
    });
    syncState.lastAt = Date.now();
    syncState.lastBytes = r.bytes;
    return { ok: true, bytes: r.bytes, raw: r.raw };
  } catch (err) {
    syncState.dirty = true;
    syncState.lastError = String(err?.message || err);
    return { ok: false, error: syncState.lastError };
  } finally {
    syncState.busy = false;
    announce();
  }
}

/** Called from the autosave path: upload only if enough play has passed. */
export function maybeSync(game) {
  markDirty();
  if (!syncState.dirty || syncState.busy) return;
  if (!getSettings().cloudSync) return;
  if (Date.now() - syncState.lastAt < MIN_GAP_MS) return;
  pushNow(game);
}

/**
 * Flush on the way out of the tab. `beforeunload` is no good here — a save is
 * far past the 64 KB a keepalive request may carry — but `visibilitychange`
 * fires while the page is still alive and the request still completes.
 */
export function watchForExit(game) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    if (!syncState.dirty || syncState.busy) return;
    if (!getSettings().cloudSync || !cloudReady()) return;
    pushNow(game);
  });
}

/** Human wording for the sync chip, so the two screens that show it agree. */
export function syncLabel() {
  if (!cloud.isConfigured()) return { text: 'Not connected', kind: '' };
  if (!cloud.signedIn()) return { text: 'Signed out', kind: 'warn' };
  if (syncState.busy) return { text: 'Syncing…', kind: '' };
  if (syncState.lastError) return { text: 'Sync failed', kind: 'bad' };
  if (!syncState.lastAt) return { text: 'Not synced yet', kind: 'warn' };
  if (syncState.dirty) return { text: 'Changes not synced', kind: 'warn' };
  return { text: `Synced ${agoText(syncState.lastAt)}`, kind: 'good' };
}

export function agoText(ts) {
  const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (secs < 45) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.round(hrs / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

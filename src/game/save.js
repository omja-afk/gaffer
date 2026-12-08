/* Save slots in local storage, plus export/import so a career can move machines.
 *
 * This is the only store the game itself reads: cloud saves (src/core/cloud.js)
 * are a mirror of it, and downloading one writes it here first so that loading a
 * cloud career and loading a local one are the same code path. */

import { editionId } from '../core/edition.js';
import LZString from '../vendor/lz-string/index.js';

/* Keyed per edition. The two editions are separate sites sharing an origin, so
   one slot list would put FIFA 18 careers in FC 27's "continue" panel and let
   either overwrite the other. Settings stay shared — they are preferences, not
   careers. */
const KEY = `gaffer.saves.v3.${editionId()}`;
const LAST = `gaffer.last.${editionId()}`;
const SETTINGS = 'gaffer.settings';

/**
 * Careers saved before the two editions became separate sites live under one
 * un-suffixed key. Move each one into its own edition's list the first time it
 * is looked for, so splitting the sites does not lose anybody's save.
 */
function migrateShared() {
  const OLD = 'gaffer.saves.v3';
  let old;
  try {
    old = JSON.parse(localStorage.getItem(OLD) || 'null');
  } catch {
    old = null;
  }
  if (!old) return;

  const mine = {};
  let left = 0;
  for (const id in old) {
    const entry = old[id];
    if (entry?.edition === editionId()) mine[id] = entry;
    else left++;
  }
  if (Object.keys(mine).length) {
    const current = JSON.parse(localStorage.getItem(KEY) || '{}');
    localStorage.setItem(KEY, JSON.stringify({ ...mine, ...current }));
  }
  // Only clear the shared key once the other edition has had its turn too.
  if (!left) localStorage.removeItem(OLD);

  const lastId = localStorage.getItem('gaffer.last');
  if (lastId && mine[lastId] && !localStorage.getItem(LAST)) {
    localStorage.setItem(LAST, lastId);
  }
}

let migrated = false;

function readIndex() {
  if (!migrated) { migrated = true; try { migrateShared(); } catch { /* never block a load */ } }
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

function writeIndex(ix) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ix));
    return;
  } catch (err) {
    if (err.name !== 'QuotaExceededError') throw err;
  }

  // Both editions share the browser's quota. Preserve slot metadata for the menu.
  const packed = compactIndex(ix);
  try {
    localStorage.setItem(KEY, packed);
  } catch (err) {
    if (err.name !== 'QuotaExceededError') throw err;
    const otherKey = 'gaffer.saves.v3.' + (editionId() === 'fc27' ? 'fifa18' : 'fc27');
    const other = localStorage.getItem(otherKey);
    if (!other) throw err;
    const compacted = compactIndex(JSON.parse(other));
    if (compacted.length >= other.length) throw err;
    localStorage.setItem(otherKey, compacted);
    localStorage.setItem(KEY, packed);
  }
}

function compactIndex(index) {
  const compacted = { ...index };
  for (const [id, slot] of Object.entries(index)) {
    if (!slot?.data || typeof slot.data !== 'object') continue;
    const raw = JSON.stringify(slot.data);
    const encoded = LZString.compressToUTF16(raw);
    if (encoded.length < raw.length && LZString.decompressFromUTF16(encoded) === raw) {
      compacted[id] = { ...slot, data: 'lz1:' + encoded };
    }
  }
  return JSON.stringify(compacted);
}

export function listSaves() {
  const ix = readIndex();
  return Object.values(ix)
    .map((s) => ({
      id: s.id, edition: s.edition, club: s.club, manager: s.manager,
      season: s.season, day: s.day, updatedAt: s.updatedAt, summary: s.summary,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveGame(game, meta = {}) {
  const ix = readIndex();
  const s = game.save;
  s.updatedAt = Date.now();
  ix[s.id] = {
    id: s.id,
    edition: s.edition,
    club: game.club?.name ?? '—',
    manager: s.manager.name,
    season: game.seasonLabel,
    day: s.day,
    updatedAt: s.updatedAt,
    summary: meta.summary || '',
    data: s,
  };
  try {
    writeIndex(ix);
    localStorage.setItem(LAST, s.id);
    return { ok: true };
  } catch (err) {
    // Quota is the realistic failure here, and it matters: the player would
    // otherwise think the career was saved.
    return { ok: false, error: String(err && err.name === 'QuotaExceededError'
      ? 'Local storage is full. Delete an old save or export this one to a file.'
      : err) };
  }
}

export function loadSave(id) {
  const ix = readIndex();
  const data = ix[id]?.data;
  if (typeof data !== 'string') return data ?? null;
  if (!data.startsWith('lz1:')) return null;
  try { return JSON.parse(LZString.decompressFromUTF16(data.slice(4))); }
  catch { return null; }
}

export function deleteSave(id) {
  const ix = readIndex();
  delete ix[id];
  writeIndex(ix);
  if (localStorage.getItem(LAST) === id) localStorage.removeItem(LAST);
}

export const lastSaveId = () => localStorage.getItem(LAST);
export const forgetLastSave = () => localStorage.removeItem(LAST);

export function exportSave(game) {
  const blob = new Blob([JSON.stringify(game.save)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gaffer-${game.club?.name?.replace(/\W+/g, '-').toLowerCase()}`
             + `-${game.seasonLabel.replace('/', '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function importSave(file) {
  const text = await file.text();
  const data = JSON.parse(text);
  return writeSave(data);
}

/**
 * Put a save object straight into the local slots — used by file import and by
 * cloud downloads. `meta` fills in the list labels the save itself doesn't carry.
 */
export function writeSave(data, meta = {}) {
  if (!data || !data.manager || !data.edition) throw new Error('That is not a GAFFER save file.');
  data.id = data.id || `sv_${Date.now().toString(36)}`;
  const ix = readIndex();
  ix[data.id] = {
    id: data.id,
    edition: data.edition,
    club: meta.club || ix[data.id]?.club || '—',
    manager: data.manager.name,
    season: meta.season || ix[data.id]?.season || '—',
    day: data.day,
    updatedAt: Date.now(),
    summary: meta.summary || '',
    data,
  };
  writeIndex(ix);
  return data.id;
}

/** The list-row metadata for one local save, without expanding the career itself. */
export function saveMeta(id) {
  const e = readIndex()[id];
  if (!e) return null;
  const { data, ...meta } = e;
  return meta;
}

/* ---------------------------------------------------------------- settings */

const DEFAULTS = {
  portraits: true,       // show the named player's archived photograph
  crests: true,
  muted: true, masterVolume: 65, matchVolume: 75, uiVolume: 45, reducedMotion: false,
  commentarySpeed: 'normal',
  tacticalView: true,    // the 2D pitch alongside the commentary on matchday
  keyMoments: true,      // stop on your side's clear chances and ask for a call
  watchOnly: false,      // watch it played out instead, with nothing asked of you
  autoSave: true,
  confirmAdvance: true,
  confirmQuickSim: true,
  textSize: 'standard',
  cloudSync: true,       // mirror the career to Supabase, if one is connected
};

export function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSetting(key, value) {
  const s = getSettings();
  s[key] = value;
  localStorage.setItem(SETTINGS, JSON.stringify(s));
  return s;
}

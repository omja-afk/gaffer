/* Save slots in local storage, plus export/import so a career can move machines.
 *
 * This is the only store the game itself reads: cloud saves (src/core/cloud.js)
 * are a mirror of it, and downloading one writes it here first so that loading a
 * cloud career and loading a local one are the same code path. */

const KEY = 'gaffer.saves.v3';
const LAST = 'gaffer.last';
const SETTINGS = 'gaffer.settings';

function readIndex() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

function writeIndex(ix) {
  localStorage.setItem(KEY, JSON.stringify(ix));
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
  return ix[id]?.data ?? null;
}

export function deleteSave(id) {
  const ix = readIndex();
  delete ix[id];
  writeIndex(ix);
  if (localStorage.getItem(LAST) === id) localStorage.removeItem(LAST);
}

export const lastSaveId = () => localStorage.getItem(LAST);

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
  portraits: true,       // pull official player photos from EA's ratings CDN
  crests: true,
  commentarySpeed: 'normal',
  autoSave: true,
  confirmAdvance: true,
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

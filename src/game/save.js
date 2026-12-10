// Preferences live on the account. Only the working values live in this page.
import { accountPreferences, session } from '../core/cloud.js';

const defaults = {
  portraits: true, crests: true, muted: false, masterVolume: 65, matchVolume: 75,
  uiVolume: 45, musicVolume: 40, reducedMotion: false, mediaMotion: true, commentarySpeed: 'normal',
  tacticalView: true, keyMoments: true, watchOnly: false, confirmAdvance: true,
  confirmQuickSim: true, textSize: 'standard',
};
let settings = { ...defaults };
let pending = {};
let writing;
let owner;

export function getSettings() { return { ...settings }; }

export async function loadPreferences() {
  const user = session()?.userId;
  const data = await accountPreferences();
  if (!user || session()?.userId !== user) throw new Error('Sign in again.');
  settings = { ...defaults };
  owner = user;
  pending = {};
  for (const key of Object.keys(defaults)) {
    const value = data['gaffer_' + key];
    if (typeof value === typeof defaults[key]) settings[key] = value;
  }
}

export function setSetting(key, value) {
  if (!Object.hasOwn(defaults, key) || typeof value !== typeof defaults[key]) return;
  settings[key] = value;
  if (!owner || owner !== session()?.userId) return;
  pending['gaffer_' + key] = value;
  flushPreferences().catch(() => window.dispatchEvent(new Event('gaffer-preference-error')));
}

export function flushPreferences() {
  if (writing) return writing;
  writing = (async () => {
    while (Object.keys(pending).length) {
      if (owner !== session()?.userId) throw new Error('Sign in again to save your preferences.');
      const batch = pending;
      pending = {};
      try { await accountPreferences(batch); }
      catch (err) { pending = { ...batch, ...pending }; throw err; }
    }
  })().finally(() => { writing = null; });
  return writing;
}

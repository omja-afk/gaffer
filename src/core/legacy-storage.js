// Previous releases saved on this origin. Only a confirmed cleanup may remove
// these keys. Other applications on the same GitHub Pages origin keep their data.
const keys = ['gaffer.settings', 'gaffer.cloud.config', 'gaffer.cloud.session',
  ...['', '.fc27', '.fifa18'].flatMap(suffix => ['gaffer.saves.v3' + suffix, 'gaffer.last' + suffix])];

export function legacyData() {
  try {
    const present = keys.filter(key => localStorage.getItem(key) !== null);
    if (!present.length) return null;
    const ids = new Set();
    for (const key of present.filter(k => k.startsWith('gaffer.saves.v3'))) {
      for (const id of Object.keys(JSON.parse(localStorage.getItem(key)) || {})) ids.add(id);
    }
    return { count: ids.size };
  } catch { return null; }
}

export function discardLegacyData() {
  for (const key of keys) localStorage.removeItem(key);
  if (keys.some(key => localStorage.getItem(key) !== null)) throw new Error('Browser data could not be cleared.');
}

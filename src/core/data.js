/* Loads an edition's static data and builds the lookups the game reads constantly.
 *
 * Static data never changes during a save — everything mutable lives in the save
 * file and refers back to these records by id. That split is what keeps a save
 * under a megabyte while ~18,000 players stay available to the transfer market.
 */

export const EDITIONS = [
  {
    id: 'fc27',
    label: 'EA SPORTS FC 27',
    season: '2026/27',
    startYear: 2026,
    blurb: 'The current game. Every senior squad as rated in the FC 27 ratings '
         + 'database — Haaland, Yamal, Bellingham, Pedri and 17,000 more.',
  },
  {
    id: 'fifa18',
    label: 'FIFA 18',
    season: '2017/18',
    startYear: 2017,
    blurb: 'The classic save. Ronaldo at the Bernabéu, Messi and Suárez at the Camp '
         + 'Nou, Neymar freshly at PSG — with FIFA 18\'s own values and wages.',
  },
];

export const ATTR_LABELS = {
  crossing: 'Crossing', finishing: 'Finishing', heading: 'Heading', shortPass: 'Short Passing',
  volleys: 'Volleys', dribbling: 'Dribbling', curve: 'Curve', fkAccuracy: 'FK Accuracy',
  longPass: 'Long Passing', ballControl: 'Ball Control', acceleration: 'Acceleration',
  sprintSpeed: 'Sprint Speed', agility: 'Agility', reactions: 'Reactions', balance: 'Balance',
  shotPower: 'Shot Power', jumping: 'Jumping', stamina: 'Stamina', strength: 'Strength',
  longShots: 'Long Shots', aggression: 'Aggression', interceptions: 'Interceptions',
  positioning: 'Positioning', vision: 'Vision', penalties: 'Penalties', composure: 'Composure',
  marking: 'Marking', standTackle: 'Standing Tackle', slideTackle: 'Sliding Tackle',
  gkDiving: 'GK Diving', gkHandling: 'GK Handling', gkKicking: 'GK Kicking',
  gkPositioning: 'GK Positioning', gkReflexes: 'GK Reflexes',
};

export const ATTR_GROUPS = [
  ['Attacking', ['crossing', 'finishing', 'heading', 'shortPass', 'volleys']],
  ['Skill', ['dribbling', 'curve', 'fkAccuracy', 'longPass', 'ballControl']],
  ['Movement', ['acceleration', 'sprintSpeed', 'agility', 'reactions', 'balance']],
  ['Power', ['shotPower', 'jumping', 'stamina', 'strength', 'longShots']],
  ['Mentality', ['aggression', 'interceptions', 'positioning', 'vision', 'penalties', 'composure']],
  ['Defending', ['marking', 'standTackle', 'slideTackle']],
  ['Goalkeeping', ['gkDiving', 'gkHandling', 'gkKicking', 'gkPositioning', 'gkReflexes']],
];

/* Bumped whenever tools/build_data.py changes what it writes. Without it a browser
 * that has the old data files cached keeps using them after a redeploy. */
export const DATA_VERSION = '14';

const cache = new Map();

/* Resolved against this module rather than the page. The FIFA 18 edition is
   served from its own folder, and a page-relative "data/..." would look for it
   inside that folder instead of at the root. */
const DATA_BASE = new URL('../../data/', import.meta.url).href;

async function getJSON(url) {
  const res = await fetch(`${url}?v=${DATA_VERSION}`);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res.json();
}

/**
 * Load one edition. Returns {meta, clubs, players, byId, byClub, leagues, ...}.
 * Results are cached so switching back to an edition is instant.
 */
export async function loadEdition(editionId, onProgress) {
  if (cache.has(editionId)) return cache.get(editionId);

  const base = `${DATA_BASE}${editionId}`;
  onProgress?.('Reading squads…');
  const [meta, clubsRaw, playersRaw] = await Promise.all([
    getJSON(`${base}/meta.json`),
    getJSON(`${base}/clubs.json`),
    getJSON(`${base}/players.json`),
  ]);

  onProgress?.('Building the world…');

  // Expand the column-oriented player table into objects once, up front.
  const fields = playersRaw.fields;
  const players = new Array(playersRaw.rows.length);
  for (let i = 0; i < playersRaw.rows.length; i++) {
    const row = playersRaw.rows[i];
    const p = {};
    for (let f = 0; f < fields.length; f++) p[fields[f]] = row[f];
    p.foot = p.foot === 'L' ? 'Left' : 'Right';
    p.workAtt = expandRate(p.workAtt);
    p.workDef = expandRate(p.workDef);
    players[i] = p;
  }

  const byId = new Map();
  for (const p of players) byId.set(p.id, p);

  const clubs = clubsRaw.clubs;
  const clubById = new Map();
  for (const c of clubs) clubById.set(c.id, c);

  const byClub = new Map();
  for (const p of players) {
    let arr = byClub.get(p.clubId);
    if (!arr) byClub.set(p.clubId, (arr = []));
    arr.push(p);
  }
  for (const arr of byClub.values()) arr.sort((a, b) => b.ovr - a.ovr);

  const leagueById = new Map();
  for (const l of meta.leagues) leagueById.set(l.id, l);
  for (const c of clubs) {
    c.leagueId = [...leagueById.values()].find((l) => l.name === c.league)?.id || null;
  }

  const ed = EDITIONS.find((e) => e.id === editionId);
  const data = {
    id: editionId,
    meta,
    edition: ed,
    startYear: ed.startYear,
    players, byId,
    clubs, clubById, byClub,
    leagues: meta.leagues, leagueById,
    nations: meta.nations || {},
    portraitBase: meta.portraitBase,
  };
  cache.set(editionId, data);
  return data;
}

const expandRate = (c) => (c === 'H' ? 'High' : c === 'L' ? 'Low' : 'Medium');

/** URL for a player's official portrait, or null if the edition has none. */
export function portraitUrl(data, playerId) {
  return data.portraitBase ? data.portraitBase.replace('{id}', playerId) : null;
}

export const flagUrl = (data, nation) => data.nations[nation] || null;

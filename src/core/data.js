import { applyStartingWages } from './wages.js';
/* Loads an edition's static data and builds the lookups the game reads constantly.
 *
 * Static data never changes during a save — everything mutable lives in the save
 * file and refers back to these records by id. Saves can retain full competition
 * results without duplicating the transfer market or archived match reports.
 */

export const EDITIONS = [
  {
    id: 'fc27',
    label: 'Contemporary',
    season: '2026/27',
    startYear: 2026,
    blurb: 'Manage the squads of the 2026/27 season.',
  },
  {
    id: 'fifa18',
    label: 'Classic',
    season: '2017/18',
    startYear: 2017,
    blurb: 'Take charge in 2017/18, with historical squads, fees and wages.',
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
export const DATA_VERSION = '21';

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
  const [meta, clubsRaw, playersRaw, europe, media] = await Promise.all([
    getJSON(`${base}/meta.json`),
    getJSON(`${base}/clubs.json`),
    getJSON(`${base}/players.json`),
    getJSON(`${base}/europe.json`),
    getJSON(`${base}/media.json`).catch(()=>({players:{},clubs:{}})),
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
  if (editionId === 'fc27') applyStartingWages(players,clubs.find(c => c.id === 'arsenal-premie'));
  const clubById = new Map();
  for (const c of clubs) {
    clubById.set(c.id, c);
  }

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

  const competitionArt = new Map();
  const competitionKeys = media.competitions || {};
  for (const league of meta.leagues) {
    if (competitionKeys[league.id]) competitionArt.set(league.name, competitionKeys[league.id]);
  }
  for (const [id, name] of Object.entries({ucl:'Champions League', uel:'Europa League', uecl:'Conference League'})) {
    if (competitionKeys[id]) competitionArt.set(name, competitionKeys[id]);
  }

  const ed = EDITIONS.find((e) => e.id === editionId);
  const data = {
    id: editionId,
    meta, europe,
    edition: ed,
    startYear: ed.startYear,
    players, byId,
    clubs, clubById, byClub,
    leagues: meta.leagues, leagueById,
    photos:media.players, competitionArt, associations:media.associations || {},
  };
  addEuropeanVisitors(data);
  for (const club of clubById.values()) {
    const badge=media.clubs[club.id];
    club.crest=badge ? archiveImage(badge) : null;
    club.shirts={...europe.shirts?.[club.id],...europe.premierLeague?.kits?.[club.id]};
  }
  cache.set(editionId, data);
  return data;
}

const expandRate = (c) => (c === 'H' ? 'High' : c === 'L' ? 'Low' : 'Medium');

export const archiveImage = key => new URL('../../assets/media/archive/'+key+'.webp',import.meta.url).href;

export function photoCredits(key) {
  const url=new URL('../../assets/media/credits.html',import.meta.url);
  url.searchParams.set('art',key);
  return url.href;
}

// UEFA-only visitors stay outside the transfer market. Their names and positions
// come from actual match sheets. The engine uses a common model rating for them.
function addEuropeanVisitors(data) {
  const roles = {GOALKEEPER:'GK', CENTRE_BACK:'CB', DEFENDER:'CB', DEFENSIVE_MIDFIELDER:'CDM',
    CENTRAL_MIDFIELDER:'CM', MIDFIELDER:'CM', ATTACKING_MIDFIELDER:'CAM', STRIKER:'ST', FORWARD:'ST'};
  let clubIndex=0;
  for (const [id, team] of Object.entries(data.europe.teams)) {
    clubIndex++;
    if (data.clubById.has(id)) continue;
    const club = {id, name:team.name, league:'European competition', ovr:66, rep:66,
      colours:['#314657','#f2e7bd'], visitor:true};
    data.clubById.set(id,club);
    const squad = team.squad.map(([uefaId,name,role], index) => {
      const pos = roles[role] || (role === 'FULL_BACK' ? ['LB','RB'][index % 2] :
        role === 'WINGER' ? ['LW','RW'][index % 2] : 'CM');
      const p = {id:data.byId.has(-Number(uefaId)) ? -(Number(uefaId)*1000000 + clubIndex) : -Number(uefaId), name, fullName:name, clubId:id, pos, alt:[], ovr:66, pot:66,
        traits:[], workAtt:'Medium',workDef:'Medium',sm:3,wf:3};
      for (const fields of ATTR_GROUPS) for (const attr of fields[1]) p[attr] = 66;
      data.byId.set(p.id,p);
      return p;
    });
    data.byClub.set(id,squad);
  }
}

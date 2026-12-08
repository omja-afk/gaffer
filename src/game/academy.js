/* The youth academy: an intake you did not pick, scouts you send out, and a
 * judgement call on every one of them.
 *
 * What makes this a decision rather than a list is that you do not know what you
 * have. A prospect's potential is shown as a range, not a number, and the range
 * only narrows as he is watched — by your coaches week to week, and faster if he
 * is actually playing. Promoting a seventeen-year-old on a wide range is a bet;
 * waiting a season to be sure costs you a season of his development.
 *
 * Academy players live in their own roster rather than the senior squad. They do
 * not take a senior squad place, are not pickable, and are not on the wage bill
 * until they are promoted — the academy's cost is its running cost instead.
 */

import { stableUnit } from '../core/rng.js';
import { generateYouth } from './transfers.js';
import { initPlayerState } from './progress.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

/** The roster key the academy keeps its players under. */
export const ACADEMY = 'academy';

/** How old a prospect can get before he has to go up or go. */
export const LEAVING_AGE = 20;

export const REGIONS = [
  { id: 'home', name: 'Home nation', weeks: 5,
    note: 'Quick to search and cheap, but the pool is thin.', depth: 0.85 },
  { id: 'europe', name: 'Western Europe', weeks: 7,
    note: 'Well-trodden ground. Reliable rather than spectacular.', depth: 1.0,
    nations: ['France', 'Spain', 'Germany', 'Italy', 'Portugal', 'Netherlands', 'Belgium'] },
  { id: 'southam', name: 'South America', weeks: 10,
    note: 'The best raw talent anywhere, and the longest trip.', depth: 1.18,
    nations: ['Brazil', 'Argentina', 'Uruguay', 'Colombia', 'Chile', 'Paraguay'] },
  { id: 'africa', name: 'Africa', weeks: 9,
    note: 'Under-scouted. High ceilings, rougher edges.', depth: 1.1,
    nations: ['Nigeria', 'Senegal', 'Ghana', 'Ivory Coast', 'Morocco', 'Egypt', 'Cameroon'] },
  { id: 'eastern', name: 'Eastern Europe', weeks: 8,
    note: 'Cheap to run, and the odd outstanding technician.', depth: 0.95,
    nations: ['Poland', 'Serbia', 'Croatia', 'Ukraine', 'Czech Republic', 'Romania'] },
];

export const regionById = (id) => REGIONS.find((r) => r.id === id) || REGIONS[0];

/* ------------------------------------------------------------- the state */

export function initAcademy() {
  return {
    facility: 2,          // 1–5: how good the intake is
    coaching: 2,          // 1–5: how fast they develop here
    scouts: [],           // { id, region, until }
    slots: 2,
    lastIntakeSeason: -1,
  };
}

/** Upgrades get steadily more expensive, so a five costs real money. */
export const upgradeCost = (level) => Math.round([0, 4, 9, 18, 34][level] || 50) * 1_000_000;

export function academy(game) {
  const s = game.save;
  if (!s.academy) s.academy = initAcademy();
  return s.academy;
}

/** Every player currently in the academy, best prospect first. */
export function academySquad(game) {
  const ids = game.save.rosters[ACADEMY] || [];
  return ids.map((id) => game.player(id)).filter(Boolean)
    .sort((a, b) => potentialMid(b.live) - potentialMid(a.live));
}

/* -------------------------------------------------------- what you know */

/**
 * The range his potential is shown as.
 *
 * A player you have barely seen could be anything; the longer he is here, and
 * the more football he plays, the tighter it gets. The midpoint is deliberately
 * offset by a value fixed to his id, so a wide range is not simply his true
 * potential with noise you can average away by looking twice.
 */
export function potentialRange(ps) {
  const seen = clamp(ps?.scouted ?? 0, 0, 1);
  const spread = Math.round(14 * (1 - seen));
  if (spread <= 0) return { low: ps.pot, high: ps.pot, known: true, seen };
  const skew = (stableUnit(ps.id, 88) - 0.5) * spread;
  const mid = ps.pot + skew;
  return {
    low: Math.max(ps.ovr, Math.round(mid - spread / 2)),
    high: Math.min(96, Math.round(mid + spread / 2)),
    known: false,
    seen,
  };
}

const potentialMid = (ps) => {
  if (!ps) return 0;
  const r = potentialRange(ps);
  return (r.low + r.high) / 2;
};

/** Stars, the way the games show a prospect: current ability and ceiling. */
export const starsFor = (v) => clamp(Math.round(((v - 40) / 56) * 10) / 2, 0.5, 5);

/* ---------------------------------------------------------------- intake */

/** The yearly crop. Quality tracks the academy's facilities, not the first team. */
export function runIntake(game, rng) {
  const s = game.save;
  const a = academy(game);
  if (a.lastIntakeSeason === s.seasonNo) return [];
  a.lastIntakeSeason = s.seasonNo;

  const count = randInt(rng, 2, 3) + (a.facility >= 4 ? 1 : 0);
  const kids = makeProspects(game, rng, count, {
    // Better facilities attract better boys, independently of the first team's
    // standing — which is what makes investing in the academy worth anything.
    quality: 0.55 + a.facility * 0.12,
  });
  for (const k of kids) addToAcademy(game, k, rng);

  if (kids.length) {
    const best = kids.slice().sort((x, y) => y.pot - x.pot)[0];
    game.post('training', 'Academy intake',
      `${kids.length} boys have come up from the academy. The coaches are keenest `
      + `on ${best.name}, a ${best.age}-year-old ${best.pos}. Nobody is sure how `
      + 'good any of them will be yet — that takes watching.');
  }
  return kids;
}

function makeProspects(game, rng, count, { quality = 0.7, nations = null } = {}) {
  const s = game.save;
  // generateYouth reads `rep` off the club it is given, so this hands it a stand-in
  // whose standing is the academy's rather than the first team's.
  const stand = {
    ...game.club,
    rep: clamp(30 + quality * 70, 20, 99),
    nation: nations ? nations[Math.floor(rng() * nations.length)] : game.club.nation,
  };
  const kids = generateYouth(stand, rng, s.nextYouthId, count);
  s.nextYouthId += kids.length + 1;

  // generateYouth is tuned for topping a senior squad up, and hands out ceilings
  // in the high eighties as a matter of course. Left alone, every intake was
  // three future internationals and the whole decision went away. Most of an
  // academy's boys top out as squad players; the facilities decide how far the
  // rest get, and roughly one in twelve is the real thing regardless.
  const damp = clamp(0.42 + (academy(game).facility - 1) * 0.085, 0.4, 0.78);
  for (const k of kids) {
    const gem = stableUnit(k.id, 66) < 0.085;
    const reach = gem ? 0.92 : damp;
    k.pot = Math.round(clamp(k.ovr + (k.pot - k.ovr) * reach, k.ovr + 3, 94));
    if (nations) k.nat = nations[Math.floor(rng() * nations.length)];
  }
  return kids;
}

function addToAcademy(game, player, rng) {
  const s = game.save;
  s.youthPlayers = [...(s.youthPlayers || []), player];
  const ps = initPlayerState(player, rng);
  ps.clubId = ACADEMY;
  ps.academyGrowth=[[s.seasonNo,s.day,ps.ovr]];
  ps.scouted = 0.12 + stableUnit(player.id, 12) * 0.12;
  ps.contract = { wage: Math.round(player.wage * 0.4 / 100) * 100, years: 3, release: 0 };
  s.states[player.id] = ps;
  if (!s.rosters[ACADEMY]) s.rosters[ACADEMY] = [];
  s.rosters[ACADEMY].push(player.id);
  game.rebuildIndexes();
}

/* -------------------------------------------------------------- scouting */

export function sendScout(game, regionId) {
  const a = academy(game);
  const region = regionById(regionId);
  if (a.scouts.length >= a.slots) {
    return { ok: false, message: 'Every scout is already out. Wait for one to report.' };
  }
  if (a.scouts.some((sc) => sc.region === regionId)) {
    return { ok: false, message: 'A scout is already working that region.' };
  }
  a.scouts.push({
    region: regionId,
    sent: game.save.day,
    until: game.save.day + region.weeks * 7,
  });
  return { ok: true, message: `A scout is on his way to ${region.name}. `
    + `He will report back in about ${region.weeks} weeks.` };
}

export function recallScout(game, regionId) {
  const a = academy(game);
  a.scouts = a.scouts.filter((sc) => sc.region !== regionId);
}

/**
 * Weekly: scouts who have finished report back, and the coaches get to know the
 * boys already here a little better.
 */
export function academyTick(game, rng) {
  const s = game.save;
  const a = academy(game);

  // Scouts coming home.
  const done = a.scouts.filter((sc) => s.day >= sc.until);
  a.scouts = a.scouts.filter((sc) => s.day < sc.until);
  for (const sc of done) {
    const region = regionById(sc.region);
    const found = makeProspects(game, rng, randInt(rng, 1, 2), {
      quality: (0.5 + a.facility * 0.1) * region.depth,
      nations: region.nations || null,
    });
    for (const k of found) addToAcademy(game, k, rng);
    const names = found.map((k) => `${k.name} (${k.pos}, ${k.age})`).join(' and ');
    game.post('training', `Scout returns from ${region.name}`,
      found.length
        ? `He has brought back ${names}. Both are in the academy now; what they `
          + 'turn into is anyone\'s guess until the coaches have seen more of them.'
        : 'He found nobody worth the trip.');
  }

  // Getting to know the ones already here. Playing tells you most.
  for (const id of s.rosters[ACADEMY] || []) {
    const ps = s.states[id];
    if (!ps) continue;
    const observed=ps.academyGrowth ||= [];
    if (observed.at(-1)?.[0]!==s.seasonNo || observed.at(-1)?.[1]!==s.day) observed.push([s.seasonNo,s.day,ps.ovr]);
    if (observed.length>104) observed.shift();
    ps.scouted = clamp((ps.scouted ?? 0) + 0.018 + a.coaching * 0.004, 0, 1);
  }
  for (const p of game.mySquad()) {
    const ps = s.states[p.id];
    if (!ps || (ps.scouted ?? 1) >= 1) continue;
    const playing = (ps.season?.minutes ?? 0) > 0;
    ps.scouted = clamp(ps.scouted + (playing ? 0.05 : 0.02), 0, 1);
  }
}

/* ------------------------------------------------------ up, out, or away */

export function promote(game, playerId) {
  const s = game.save;
  const ps = s.states[playerId];
  const base = game.base(playerId);
  if (!ps || ps.clubId !== ACADEMY) return { ok: false, message: 'He is not in the academy.' };

  const wage = Math.round(Math.max(ps.contract.wage * 2.2, 1500) / 500) * 500;
  const room = game.registrationRoom(wage);
  if (room) return {ok:false,message:room};

  game.movePlayer(playerId, s.manager.clubId);
  ps.contract = { wage, years: 3, release: 0 };
  ps.morale = clamp(ps.morale + 0.2, 0, 1);
  game.post('training', `${base?.name} promoted`,
    `${base?.name} has been promoted to the first-team squad on `
    + `€${Math.round(wage / 1000)}k a week. He is available for selection.`);
  return { ok: true, message: `${base?.name} is in the first-team squad.` };
}

export function release(game, playerId) {
  const s = game.save;
  const ps = s.states[playerId];
  const base = game.base(playerId);
  if (!ps || ps.clubId !== ACADEMY) return { ok: false, message: 'He is not in the academy.' };
  game.movePlayer(playerId, null);
  game.post('training', `${base?.name} released`,
    `${base?.name} has been let go. He is free to find a club.`);
  return { ok: true, message: `${base?.name} has been released.` };
}

/**
 * Prospects who have aged out. A boy you never promoted leaves at twenty — which
 * is the cost of sitting on a wide potential range rather than backing a judgement.
 */
export function ageOutAcademy(game) {
  const s = game.save;
  const left = [];
  for (const id of [...(s.rosters[ACADEMY] || [])]) {
    const ps = s.states[id];
    if (!ps || ps.age < LEAVING_AGE) continue;
    left.push(game.base(id)?.name);
    game.movePlayer(id, null);
  }
  if (left.length) {
    game.post('training', 'Academy players move on',
      `${left.join(', ')} ${left.length === 1 ? 'has' : 'have'} turned ${LEAVING_AGE} `
      + 'without being promoted and left the academy.');
  }
  return left;
}

/* ------------------------------------------------------------- upgrades */

export function upgrade(game, which) {
  const a = academy(game);
  const s = game.save;
  const level = a[which] ?? 1;
  if (level >= 5) return { ok: false, message: 'That is as good as it gets.' };
  const cost = upgradeCost(level);
  const cs = s.clubs[s.manager.clubId];
  if (!cs || cs.budget < cost) {
    return { ok: false, message: 'The budget will not cover that.' };
  }
  cs.budget -= cost;
  s.finance.spend.push({ season: s.seasonNo, day: s.day, kind: 'academy', amount: cost });
  a[which] = level + 1;
  const label = which === 'facility' ? 'facilities' : 'youth coaching';
  game.post('board', `Academy ${label} improved`,
    `The board have signed off €${(cost / 1e6).toFixed(0)}m on the academy's ${label}, `
    + `taking them to ${a[which]} of 5.`);
  return { ok: true, message: `Academy ${label} are now ${a[which]} of 5.` };
}

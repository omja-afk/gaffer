// An organised attack starts on one flank. The pivot can play through the
// striker or release the overlapping full-back if the marker follows inside.
import { clamp } from '../core/rng.js';
import { shapeOf, fitRating } from './tactics.js';

export const overloadChoices = [
  ['off','Standard attack'], ['read','Read either flank'], ['weak','Weak side'], ['strong','Strong side'],
];

const skill = (entry, ...keys) => {
  const p = entry.player;
  const technical = keys.reduce((total, key) => total + (p[key] ?? p.ovr), 0) / keys.length;
  return technical * (.65 + .35 * entry.stamina) * clamp(fitRating(p, entry.slot) / Math.max(1,p.ovr), .6, 1);
};
const duel = (att, def) => clamp(att / Math.max(1,att + def), .08, .92);

export function overloadMove(side, opp, rng) {
  const mode = side.tactics.overload;
  if (!mode || mode === 'off') return null;
  const active = side.onPitch.filter(e => !e.off);
  const slots = shapeOf(side.tactics);
  const x = e => slots[e.index ?? side.onPitch.indexOf(e)]?.[1] ?? 50;
  const central = active.filter(e => ['CM','CDM'].includes(e.slot));
  const strikers = active.filter(e => ['ST','CF'].includes(e.slot));
  if (central.length < 2 || !strikers.length) return null;
  const startLeft = rng() < .5;
  const byFlank = (list, left) => list.reduce((best, e) => !best || (left ? x(e)<x(best) : x(e)>x(best)) ? e : best, null);
  const pivot = byFlank(central,startLeft), cover = central.find(e => e !== pivot);
  const time = skill(pivot,'vision','composure','ballControl');
  if (rng() > duel(time, opp.execution.organisation * (.75 + .35 * opp.plan.press))) return null;
  function flank(left) {
    const wing = active.find(e => (left ? ['LW','LM'] : ['RW','RM']).includes(e.slot)
      || (e.slot === 'CAM' && (left ? x(e)<40 : x(e)>60)));
    const back = active.find(e => (left ? ['LB','LWB'] : ['RB','RWB']).includes(e.slot));
    const marker = opp.onPitch.find(e => !e.off && (left ? ['RB','RWB'] : ['LB','LWB']).includes(e.slot));
    return wing && { wing, back, marker, left, striker:byFlank(strikers,left) };
  }
  const strong = flank(startLeft), weak = flank(!startLeft);
  let lane = mode === 'strong' ? strong : weak;
  if (mode === 'read') {
    // Two forwards can pin both centre-backs. Compare both runs when the pivot looks up.
    const space = l => !l ? -Infinity : skill(l.wing,'acceleration','positioning')
      + skill(l.striker,'positioning') / 2 - (l.marker ? skill(l.marker,'marking','reactions') : 0) + rng()*16;
    lane = space(strong) > space(weak) ? strong : weak;
  }
  if (!lane) return null;
  const {wing,back,marker,striker} = lane;
  const near = lane.left === startLeft;
  const resistance = opp.execution.cover;
  const follows = marker && rng() < duel(skill(marker,'marking','reactions'),skill(wing,'acceleration','dribbling'))
    * (1.25 - .25*opp.plan.width);
  const overlaps = follows && back;
  const passer = overlaps ? (near ? striker : pivot) : striker;
  const receiver = overlaps ? back : wing;
  const pass = skill(pivot,near ? 'shortPass' : 'longPass','vision');
  const touch = skill(passer,'shortPass','ballControl','composure');
  const run = skill(receiver,'acceleration','positioning');
  const execution = (pass + touch + run) / 3;
  const tracked = follows && !back;
  const difficulty = resistance * (tracked ? 1.3 : near ? 1.04 : 1);
  const type = near ? 'strong' : 'weak';
  side.stats[near ? 'strongOverloads' : 'weakOverloads']++;
  if (rng() > Math.sqrt(duel(execution,difficulty))) {
    opp.stats.interceptions++;
    if (overlaps && rng() > duel(skill(cover,'interceptions','reactions'),opp.execution.running)) opp.outlet = true;
    return { lost:true };
  }
  if (overlaps) {
    side.stats.overlapCrosses++;
    return { type, cross:true, shooter:strikers.find(e=>e!==striker) || striker, provider:back,
      quality:(execution + skill(back,'crossing','vision'))/2 };
  }
  side.stats.layoffs++;
  const partner = strikers.find(e=>e!==striker) || active.find(e=>e!==wing && e.slot==='CAM' && x(e)===50)
    || (near ? weak : strong)?.wing;
  const playsThrough = partner && rng() < duel(skill(wing,'vision','shortPass'),skill(wing,'finishing','longShots'));
  return { type, through:!!playsThrough, shooter:playsThrough ? partner : wing, provider:playsThrough ? wing : striker,
    quality:(execution + skill(wing,playsThrough?'shortPass':'ballControl','positioning'))/2 };
}

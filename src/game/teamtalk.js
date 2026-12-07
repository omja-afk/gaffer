/* The team talk before kick-off.
 *
 * Morale already feeds the match engine — a side's collective morale scales its
 * quality by about ±8% — so this is a real decision rather than flavour. What
 * makes it a decision is that no tone is simply the best one: each reads well in
 * some situations and badly in others, and the situation is on screen before you
 * choose. Pitching it right is worth roughly as much as a good substitution.
 */

import { stableUnit } from '../core/rng.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const TALKS = [
  {
    id: 'calm',
    name: 'Keep it simple',
    line: 'Play your football. Nothing clever, nothing rushed.',
    // Reads well when the side is settled and nothing unusual is being asked.
    wants: { pressure: -0.2, confidence: 0.1 },
    spread: 0.55,
  },
  {
    id: 'encourage',
    name: 'Back them',
    line: 'I picked you because you are good enough. Go and show it.',
    wants: { pressure: 0.1, confidence: -0.35 },
    spread: 0.7,
  },
  {
    id: 'demand',
    name: 'Demand more',
    line: 'That last performance was not good enough. Put it right.',
    wants: { pressure: 0.25, confidence: 0.55 },
    spread: 0.85,
  },
  {
    id: 'rally',
    name: 'Rally them',
    line: 'Nobody outside this room fancies us. Good. Use it.',
    wants: { pressure: 0.6, confidence: -0.5 },
    spread: 0.8,
  },
  {
    id: 'respect',
    name: 'Warn them',
    line: 'They are a good side. Concentrate for ninety minutes.',
    wants: { pressure: -0.45, confidence: 0.6 },
    spread: 0.6,
  },
];

export const talkById = (id) => TALKS.find((t) => t.id === id) || TALKS[0];

/**
 * Describe the match as the dressing room sees it.
 *
 * `confidence` runs -1 (clear underdogs) to +1 (expected to stroll it).
 * `pressure` runs -1 (a free hit) to +1 (must not slip up).
 */
export function talkContext(game) {
  const s = game.save;
  const pm = s.pendingMatch;
  if (!pm) return null;

  const me = s.manager.clubId;
  const home = pm.home === me;
  const oppId = home ? pm.away : pm.home;

  const myRep = game.data.clubById.get(me)?.rep ?? 60;
  const oppRep = game.data.clubById.get(oppId)?.rep ?? 60;
  const gap = (myRep - oppRep) / 40;                       // ≈ -1 … +1

  const myRow = s.table[me];
  const oppRow = s.table[oppId];
  const myForm = formScore(s.results, me, game);
  const oppForm = formScore(s.results, oppId, game);

  const confidence = clamp(gap * 0.7 + (home ? 0.18 : -0.12)
    + (myForm - oppForm) * 0.3, -1, 1);

  // Pressure comes from expectation: a big club at a small one, a bad run, or a
  // board that has started watching.
  const conf = game.myClubState()?.boardConfidence ?? 0.6;
  const pressure = clamp(gap * 0.4 + (0.6 - conf) * 1.1 - myForm * 0.45
    + (pm.competition !== game.league.name ? -0.15 : 0), -1, 1);

  return {
    home,
    oppId,
    confidence,
    pressure,
    myForm,
    oppForm,
    myPosition: myRow?.p ? myRow : null,
    oppPosition: oppRow?.p ? oppRow : null,
    favourites: confidence > 0.22,
    underdogs: confidence < -0.22,
  };
}

/** -1 … +1 from the club's last five results. */
function formScore(results, clubId, game) {
  const last = results.filter((r) => r.homeId === clubId || r.awayId === clubId).slice(-5);
  if (!last.length) return 0;
  let pts = 0;
  for (const r of last) {
    const mine = r.homeId === clubId ? r.hg : r.ag;
    const theirs = r.homeId === clubId ? r.ag : r.hg;
    pts += mine > theirs ? 3 : mine === theirs ? 1 : 0;
  }
  return clamp((pts / (last.length * 3)) * 2 - 1, -1, 1);
}

/**
 * How a tone lands. Returns the morale change applied to every player in the XI
 * and bench, plus the line the squad reacts with.
 *
 * The roll is drawn from the match day and the tone, so the same talk on the
 * same day always lands the same way — reloading to fish for a better reaction
 * is not a strategy.
 */
export function deliverTalk(game, talkId) {
  const talk = talkById(talkId);
  const ctx = talkContext(game);
  if (!ctx) return null;

  // Distance between what the tone suits and what the room actually is.
  const miss = Math.hypot(talk.wants.pressure - ctx.pressure,
                          talk.wants.confidence - ctx.confidence);
  // 0 is a perfect read, ~2.8 is the worst possible misjudgement. The divisor
  // sets how forgiving that is: at 1.9 every tone scored positively in almost
  // every situation, which is not a decision. At 1.15 each scenario has a clear
  // best tone and at least one that actively hurts — checked across five
  // scenarios from cruising-at-home to a relegation six-pointer.
  const fit = clamp(1 - miss / 1.15, -1, 1);

  const roll = stableUnit(game.save.day * 31 + talk.id.length, 77) - 0.5;
  const landed = clamp(fit + roll * talk.spread * 0.6, -1, 1);

  const delta = landed * 0.085;
  const reaction = landed > 0.45 ? 'fired up'
    : landed > 0.12 ? 'responsive'
    : landed > -0.15 ? 'unmoved'
    : landed > -0.5 ? 'uneasy'
    : 'rattled';

  return { talk, ctx, landed, delta, reaction };
}

/** Apply a delivered talk to the squad that is about to play. */
export function applyTalk(game, outcome) {
  if (!outcome) return;
  const s = game.save;
  const t = s.tactics;
  const ids = [...(t.lineup || []).filter(Boolean), ...(t.bench || [])];
  const states=ids.map(id=>s.states[id]).filter(Boolean);
  const before=states.reduce((v,p)=>v+p.morale,0);
  for (const p of states) p.morale=clamp(p.morale+outcome.delta,0.05,1);
  const change=Math.round((states.reduce((v,p)=>v+p.morale,0)-before)*100/(states.length || 1));
  s.lastTalk = { day: s.day, id: outcome.talk.id, landed: outcome.landed,change,
    moraleBefore:Math.round(100*before/(states.length || 1)),
    moraleAfter:Math.round(100*states.reduce((v,p)=>v+p.morale,0)/(states.length || 1)) };
}

export const REACTION_TEXT = {
  'fired up': 'They are up for this. You could hear it in the room.',
  responsive: 'Heads nodding. That was about right.',
  unmoved: 'Polite enough, but it did not move anybody.',
  uneasy: 'That did not land. A few of them exchanged looks.',
  rattled: 'Wrong room, wrong words. They look tight now.',
};

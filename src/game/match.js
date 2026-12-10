/* The match engine.
 *
 * A possession-chain model stepped one minute at a time, so the matchday screen can
 * play it live and a background fixture can run the identical simulation instantly.
 *
 * Calibration targets (checked by tools/sim_check.js over 2,000 league matches):
 *   goals/match ≈ 2.7   shots/team ≈ 12.5   on target ≈ 4.6
 *   home win ≈ 45%  draw ≈ 25%  away win ≈ 30%   yellows/match ≈ 3.6
 */

import { executionProfile, readGamePlan, possessionEdge } from './gameplan.js';
import { overloadMove } from './overload.js';
import { decisiveMargin } from './europe.js';
import { clamp, weighted } from '../core/rng.js';
import { teamStrength, fitRating, tempoOf, pressingOf, widthOf } from './tactics.js';

const HOME_ADVANTAGE = 3.6;        // rating points added to every home phase
const BASE_SEQUENCES = 0.285;      // attacking moves per team per minute
const BASE_SHOT_RATE = 0.455;      // share of moves that end in a shot
const BASE_CONVERSION = 0.104;     // expected goals per shot at reference quality
/* How hard the gap between two sides' ratings bites. At 1.0 a title favourite
 * finished fourth as often as first and a ten-point gap in quality barely showed
 * across a season; real leagues sort by quality far more reliably than that. */
const STRENGTH_GAIN = Number(globalThis.__GAFFER_GAIN || 1.9);

/* How often one of your side's chances is handed to you to call, and how many
 * minutes must pass before the next one. Every clear chance would turn a match
 * into a quiz; one every quarter of an hour or so is a decision you feel. */
const KEY_MOMENT_RATE = 0.34;
const KEY_MOMENT_GAP = 11;

/**
 * The calls available when the game stops on one of your chances.
 *
 * Each is resolved against the player's own attributes, so "take him on" is a
 * real option for a dribbler and a bad one for a centre-half, and squaring it
 * is worth more the better the vision of the man with the ball.
 */
/**
 * How likely a call is to come off, read straight off the player.
 *
 * The screen shows this number and the engine rolls against it, from here, so
 * the odds you were given are the odds you got.
 */
export function callOdds(id, p) {
  if (id === 'square') {
    return clamp(0.48 + (p.vision * 0.6 + p.shortPass * 0.4 - 64) / 150, 0.30, 0.88);
  }
  if (id === 'dribble') {
    return clamp(0.36 + (p.dribbling * 0.5 + p.agility * 0.3 + p.balance * 0.2 - 64) / 140,
                 0.18, 0.80);
  }
  return 1;
}

export const CHANCE_CALLS = [
  { id: 'shoot', name: 'Hit it', note: 'Take the shot on from here. No risk of losing it.' },
  { id: 'square', name: 'Square it', note: 'Lay it off for a better-placed team-mate — if the pass finds him.' },
  { id: 'dribble', name: 'Take him on', note: 'Beat the defender for a clear sight of goal, or lose it trying.' },
];

/* How likely each slot is to be the one taking the shot.
 *
 * Tuned so a lone striker ends up with roughly a fifth to a quarter of his team's
 * shots, which is where real centre-forwards sit. An earlier, steeper table gave
 * him 44% and produced 40-goal seasons. */
const SHOT_SHARE = {
  GK: 0.000, CB: 0.025, LB: 0.035, RB: 0.035, LWB: 0.040, RWB: 0.040,
  CDM: 0.055, CM: 0.085, CAM: 0.130, LM: 0.100, RM: 0.100,
  LW: 0.125, RW: 0.125, CF: 0.175, ST: 0.190,
};
/* How much of the game each position is involved in — scales the rating drift. */
const INVOLVEMENT = {
  GK: 0.40, CB: 0.70, LB: 0.80, RB: 0.80, LWB: 0.85, RWB: 0.85,
  CDM: 0.95, CM: 1.00, CAM: 1.00, LM: 0.90, RM: 0.90,
  LW: 0.90, RW: 0.90, CF: 0.85, ST: 0.85,
};

const ASSIST_SHARE = {
  GK: 0.004, CB: 0.020, LB: 0.070, RB: 0.070, LWB: 0.085, RWB: 0.085,
  CDM: 0.055, CM: 0.125, CAM: 0.185, LM: 0.130, RM: 0.130,
  LW: 0.155, RW: 0.155, CF: 0.110, ST: 0.090,
};

/**
 * Build one side for the engine.
 * `squad` is [{player, slot, condition}] for the XI, plus bench entries.
 */
export function makeSide(club, xi, bench, tactics, opts = {}) {
  const strength = teamStrength(xi, tactics);
  return {
    club,
    tactics,
    strength,
    onPitch: xi.map((e) => ({
      ...e,
      rating: 6.0,
      goals: 0, assists: 0, shots: 0, saves: 0, tackles: 0, passes: 0,
      yellow: 0, red: 0, minutes: 0, stamina: clamp(e.condition, 0.25, 1.05),
      off: false, injured: false,
    })),
    bench: bench.map((e) => ({ ...e, used: false })),
    subsLeft: opts.subsLeft ?? 5,
    subsMade: [],
    morale: opts.morale ?? 0.5,
    isUser: !!opts.isUser,
    autoSub: opts.autoSub !== false,
    stats: { shots: 0, onTarget: 0, possession: 0, corners: 0, fouls: 0,
             yellow: 0, red: 0, offside: 0, saves: 0, xg: 0, strongOverloads:0, weakOverloads:0, overlapCrosses:0, layoffs:0, moves:0, recycled:0, longPasses:0, throughBalls:0, crosses:0, longShots:0, counters:0, breaks:0, interceptions:0 },
    goals: 0,
  };
}

/** A new live match. Call step() until state.finished. */
export function createMatch({ home, away, rng, competition = 'League', neutral = false, decider,
                              keyMoments = false }) {
  home.homeAdv = neutral ? 0 : HOME_ADVANTAGE;
  away.homeAdv = 0;

  const state = {
    minute: 0,
    added: 0,
    half: 1,
    finished: false,
    events: [],
    home, away,
    competition,
    neutral, decider,
    possessionTicks: { home: 0, away: 0 },
    lastPossession: null,
    keyMoments,
    pendingChance: null,
    lastKeyMoment: -99,
  };

  const m = {
    state,
    step: () => stepMinute(state, rng),
    runToEnd() {
      let guard = 0;
      while (!state.finished && guard++ < 400) {
        // Simming past a chance you were asked to call takes the safe option
        // rather than leaving the shot unresolved. Anything still pending when
        // the match ends is played out inside finish(), while the ratings can
        // still take it.
        if (state.pendingChance) { resolveChance(state, 'shoot', rng); markInterval(state); }
        stepMinute(state, rng);
      }
      return result(state);
    },
    result: () => result(state),
    substitute: (side, offId, onId, slot) => doSub(state, side, offId, onId, slot, rng),
    /** The chance waiting on your call, if there is one. */
    pending: () => state.pendingChance,
    /** Answer it. Returns the events the decision produced. */
    decide(choice) {
      const before = state.events.length;
      resolveChance(state, choice, rng);
      markInterval(state);
      return state.events.slice(before);
    },
  };

  push(state, 0, 'kickoff', 'big',
       `${neutral ? 'Kick-off at the neutral venue' : 'Kick-off at '+home.club.name}. ${home.club.name} get us under way against ${away.club.name}.`);
  return m;
}

/* ------------------------------------------------------------------ engine */

function phase(side, key) {
  return side.strength[key] + (key === 'def' ? side.homeAdv : side.homeAdv * 0.8);
}

function stepMinute(state, rng) {
  if (state.finished) return [];
  const before = state.events.length;
  state.minute++;
  const mi = state.minute;

  if (mi === 46) state.half = 2;

  for (const side of [state.home, state.away]) {
    for (const p of side.onPitch) {
      if (p.off) continue;
      p.minutes++;
      p.stamina -= staminaDrain(p, side) / 90;
      p.stamina = clamp(p.stamina, 0.12, 1.1);
    }
  }

  // Continuous, small performance swings. Without these, anyone who neither scores
  // nor concedes finishes on exactly the same rating as every team-mate, which is
  // the one thing that makes a match report look computed rather than watched.
  if (mi % 6 === 0) {
    for (const side of [state.home, state.away]) {
      for (const p of side.onPitch) {
        if (p.off) continue;
        const involvement = INVOLVEMENT[p.slot] ?? 0.55;
        // Better players drift upward more often than they drift down.
        const bias = 0.47 - (p.player.ovr - 72) * 0.004;
        p.rating += (rng() - bias) * 0.3 * involvement;
      }
    }
  }

  /* What each side is worth is read again every minute, for two reasons.
   *
   * A change made on the touchline has to reach the simulation. Mentality and
   * width only enter through teamStrength, and with the strength computed once
   * at kick-off they did not: you could switch to Ultra Attacking a goal down
   * and the engine would play the rest of the game exactly as before. Tempo
   * and pressing happened to be read live, which made it worse — some of the
   * instructions worked and some did nothing, with nothing on screen to say
   * which.
   *
   * And legs go. Condition feeds teamStrength, so a side that has emptied
   * itself pressing for an hour is genuinely weaker for the last half-hour
   * rather than only producing tireder individual rolls. */
  for (const side of [state.home,state.away]) {
    recomputeStrength(side);
    side.plan=readGamePlan(side.tactics);
    if(!side.execution || mi%6===1)side.execution=executionProfile(side.onPitch,side.tactics);
  }

  const hMid = phase(state.home, 'mid') + possessionEdge(state.home,state.away);
  const aMid = phase(state.away, 'mid') + possessionEdge(state.away,state.home);
  const hShare = clamp(0.5 + (hMid - aMid) / 110, 0.26, 0.74);
  const owner=rng()<hShare?'home':'away';
  state.possessionTicks[owner]++;
  const regained=state.lastPossession && state.lastPossession!==owner ? state[owner] : null;
  state.lastPossession=owner;

  // Each side gets an independent shot at building a move this minute.
  tryAttack(state, state.home, state.away, hShare, rng, regained===state.home);
  tryAttack(state, state.away, state.home, 1 - hShare, rng, regained===state.away);

  const homeContact=0.10+state.home.plan.tackle*.0225, awayContact=0.10+state.away.plan.tackle*.0225;
  if (rng()<homeContact+awayContact)foul(state,rng,rng() < homeContact/(homeContact+awayContact) ? state.home : state.away);
  if (rng() < 0.0075) injuryEvent(state, rng);

  if (state.autoSubEnabled !== false) considerSubs(state, rng);

  markInterval(state);
  if (state.decider && (mi === 90 || mi === 120)) {
    if (state.pendingChance) resolveChance(state,'shoot',rng);
    if (decisiveMargin(state.decider,state.home.goals,state.away.goals)) finish(state,rng);
    else if (mi === 90) {
      state.extraTime = true;
      push(state,mi,'extra-time','big','Level after 90 minutes. Extra time begins.');
    } else {
      state.shootout = penaltyShootout(rng);
      state.penWinner = state.shootout[0] > state.shootout[1] ? state.home.club.id : state.away.club.id;
      const winners = state.penWinner === state.home.club.id ? state.home : state.away;
      push(state,mi,'shootout','big',winners.club.name+' win on penalties ('+state.shootout.join('–')+').');
      finish(state,rng);
    }
  } else if (!state.decider && mi >= 90) {
    if (state.added === 0) {
      state.added = 2 + Math.floor(rng() * 4);
      push(state, 90, 'added', 'info', `${state.added} minutes added on.`);
    }
    if (mi >= 90 + state.added) finish(state, rng);
  }
  return state.events.slice(before);
}

function markInterval(state) {
  if (state.minute !== 45 || state.pendingChance || state.intervalAnnounced) return;
  state.intervalAnnounced = true;
  push(state, 45, 'halftime', 'big',
    `Half-time: ${state.home.club.name} ${state.home.goals}–${state.away.goals} ${state.away.club.name}.`);
}

function staminaDrain(p, side) {
  // A 78-stamina player is the reference; below that the legs go sooner.
  const base = 0.30 + (78 - (p.player.stamina ?? 70)) * 0.0022;
  return clamp(base, 0.16, 0.5) * side.strength.staminaDrain;
}

function tryAttack(state, side, opp, possessionShare, rng, regained) {
  const plan=side.plan, block=opp.plan, skills=side.execution, defence=opp.execution;
  const edge=(STRENGTH_GAIN*(side.strength.att-opp.strength.def)+side.homeAdv*.8-opp.homeAdv)/100;
  const tempo=1+(plan.speed-1)*.17;
  const space=clamp(.22+.15*block.mentality+.09*block.press+.10*block.roam+
    ((opp.tactics.lineHeight ?? 50)-50)/250, .12,.92);
  const direct=(plan.speed+plan.range+plan.risk)/6;
  const looseBall=side.outlet;
  side.outlet=false;
  const counter=(regained || looseBall) && rng()<direct;
  const runEdge=(skills.running*.7+skills.release*.3-defence.cover)/40;
  const rate=BASE_SEQUENCES*(.55+possessionShare*.9)*(1+edge*.85)*tempo*
    (1+widthOf(side.tactics).chance*.5)*(.92+side.morale*.16);
  // A direct outlet can start a move before the opposing midfield recovers.
  if(rng()>clamp(rate+(counter?space*direct*clamp(.13+runEdge*.32,0,.62):0),.03,.85))return;
  side.stats.moves++;
  if(counter)side.stats.counters++;
  const pattern=counter ? null : overloadMove(side,opp,rng);
  if(pattern?.lost)return;
  const long=!pattern && rng()<[.12,.40,.74][plan.range];
  if(long)side.stats.longPasses++;
  const cross=pattern ? !!pattern.cross : rng()<[.09,.22,.44][plan.cross];
  const through=pattern ? !!pattern.through : !cross && rng()<[.15,.36,.66][plan.risk];
  if(cross)side.stats.crosses++;
  if(through)side.stats.throughBalls++;

  // An early step by a coordinated line can catch the runner or leave a clear run.
  let freeRun=false;
  if(through && (block.trap || rng()<.20)) {
    const offside=clamp(.12+block.trap*.24+(defence.organisation-skills.running)/140,.04,.74);
    if(rng()<offside){
      side.stats.offside++;
      const runner=pickPlayer(side,SHOT_SHARE,rng);
      if(runner)push(state,state.minute,'offside','info',name(runner)+' runs beyond the last defender. Offside.',null,side);
      return;
    }
    freeRun=!!block.trap;
  }
  const quality=pattern ? pattern.quality : cross ? (skills.delivery+skills.aerial)/2 : through || long ?
    (skills.release+skills.running)/2 : skills.control;
  const resistance=cross ? defence.cover+(block.width-1)*6 : defence.organisation-(block.width-1)*5;
  const freedom=plan.roam?(skills.running+skills.control-2*defence.cover)/200:0;
  const compact=(2-block.press)*(2-block.mentality)*(2-block.tackle)/8;
  const screen=cross?0:compact*defence.organisation/320;
  const shotProb=clamp(BASE_SHOT_RATE+edge*.27+(quality-resistance)/105+
    (counter?space*runEdge*.45:0)+(plan.shots-1)*.10+freedom+
    (freeRun?.13:0)-screen-(block.tackle-1)*clamp((defence.cover-35)/450,.02,.13),.09,.91);
  if(rng()>shotProb) {
    // A supporting player can give a patient attack a second pass through the
    // block. A rushed vertical ball leaves an immediate outlet for the opponent.
    const support=(2-plan.range)*(2-plan.speed)/4;
    const recycle=support*clamp(.35+(skills.control-defence.cover)/35,0,.88);
    if(!cross && !through && rng()<recycle) {
      side.stats.recycled++;
      if(rng()>clamp(.50+(skills.control-defence.organisation)/80,.18,.86))return;
    } else {
      if(rng()<.30){
        awardCorner(state,side,opp,rng);
      }else{
        opp.stats.interceptions++;
        if(long || through)opp.outlet=true;
      }
      return;
    }
  }
  if(counter && (through || long))side.stats.breaks++;
  const distant=!cross && !freeRun && rng()<[.09,.23,.48][plan.shots];
  const route=cross?'cross':distant?'distance':counter?'break':'open';
  const opening=edge+(freeRun?.45:0)+(counter?space*runEdge:0)+(quality-resistance)/100;
  if(pattern)push(state,state.minute,'build-up','info',pattern.cross
    ? name(pattern.provider)+' overlaps into the open channel and crosses for '+name(pattern.shooter)+'.'
    : 'A '+pattern.type+'-side run opens the middle. '+name(pattern.provider)+' finds '+name(pattern.shooter)+'.',
    {pattern:pattern.type,provider:pattern.provider.player.id,receiver:pattern.shooter.player.id},side);
  shoot(state,side,opp,opening,rng,route,pattern);
}

function shoot(state, side, opp, edge, rng, route='open', pattern=null) {
  const shooter=pattern?.shooter || pickPlayer(side,SHOT_SHARE,rng,p=>{
    const skill=route==='cross'?p.player.heading:route==='distance'?p.player.longShots:
      route==='break'?p.player.positioning:p.player.finishing;
    const lateRun=side.plan.roam && ['CM','CAM','LM','RM'].includes(p.slot);
    return (.5+(skill ?? p.player.ovr)/100)*(lateRun?1.8:1);
  });
  if (!shooter) return;

  /* A chance the manager gets to call.
   *
   * The engine stops here with nothing recorded, hands the decision out, and
   * resolves the same shot once an answer comes back. The call moves the odds
   * — and can lose the ball altogether — but it never writes the outcome, so a
   * live match and the identical fixture simulated in the background still
   * come from one model rather than two. */
  if (state.keyMoments && side.isUser && !state.pendingChance
      && state.minute - state.lastKeyMoment >= KEY_MOMENT_GAP
      && edge > -0.16 && rng() < KEY_MOMENT_RATE) {
    state.pendingChance = { side, opp, edge, shooter, route, provider:pattern?.provider, minute: state.minute };
    return;
  }

  shootFrom(state, side, opp, edge, rng, shooter,route,pattern?.provider);
}

/** The shot itself, once it is known who is taking it and from how good a spot. */
function shootFrom(state, side, opp, edge, rng, shooter, route='open', provider=null) {
  side.stats.shots++;
  if(route==='distance')side.stats.longShots++;
  shooter.shots++;
  shooter.rating += 0.045;

  const keeper = opp.onPitch.find((p) => !p.off && p.slot === 'GK');
  const gkQuality = keeper
    ? (keeper.player.gkReflexes * 0.4 + keeper.player.gkDiving * 0.3
       + keeper.player.gkPositioning * 0.2 + keeper.player.gkHandling * 0.1)
      * clamp(keeper.stamina, .6, 1.05)
    : 48;

  const t = tempoOf(side.tactics);
  // ~0.80 for a good top-flight forward, well under 0.5 for a centre-half.
  const quality = clamp(
    (shooter.player.finishing * 0.45 + shooter.player.composure * 0.2
     + shooter.player.shotPower * 0.15 + shooter.player.positioning * 0.2) / 100
    + edge * 0.16 + t.quality * 0.05, 0.22, 1.15);

  // A good keeper suppresses the chance before it is split into on-target/goal, so
  // that the shot's xG and its actual scoring probability stay the same number.
  const gkFactor = 1 - clamp((gkQuality - 70) / 260, -0.14, 0.14);
  const finishing=shooter.player;
  const shotValue=route==='open' && side.plan.shots===0 ? clamp(1.27+(side.execution.control-opp.execution.cover)/100,.88,1.58) : route==='distance'?.58+(finishing.longShots ?? finishing.ovr)/420:
    route==='cross' || route==='corner'?.61+(finishing.heading ?? finishing.ovr)/195:
    route==='freeKick'?.30+(finishing.fkAccuracy ?? finishing.ovr)/185:
    route==='break'?1.22:1;
  const xg = clamp(shotValue * BASE_CONVERSION * (0.45 + quality * 0.70) * (1 + edge * 0.22) * gkFactor,
                   0.010, 0.46);
  side.stats.xg += xg;

  const onTargetP = clamp(0.21 + quality * 0.20, 0.17, 0.52);
  if (rng() >= onTargetP) {
    push(state, state.minute, 'shot-off', 'shot', offTargetLine(shooter, rng), {shooter:shooter.player.id,route}, side);
    return;
  }
  side.stats.onTarget++;

  // P(goal) = P(on target) × P(goal | on target) = xg, by construction.
  const goalChance = clamp(xg / onTargetP, 0.02, 0.88);

  if (rng() < goalChance) {
    scoreGoal(state, side, opp, shooter, rng,route,provider);
  } else {
    if (keeper) { keeper.saves++; keeper.rating += 0.16; opp.stats.saves++; }
    push(state, state.minute, 'save', 'save', saveLine(shooter, keeper, rng), {shooter:shooter.player.id,route}, side);
    if (rng() < 0.33 && route!=='corner')awardCorner(state,side,opp,rng);
  }
}

/**
 * Play out the chance the manager was asked about.
 *
 * Squaring it and running at the defender can both end the move with nothing,
 * which is the point: a call that only ever helped would not be a call.
 */
function resolveChance(state, choice, rng) {
  const pc = state.pendingChance;
  if (!pc) return;
  state.pendingChance = null;
  state.lastKeyMoment = state.minute;

  const { side, opp, edge, shooter } = pc;
  const sp = shooter.player;

  if (choice === 'square') {
    const mate = pickPlayer(side, SHOT_SHARE, rng, (p) => clamp(
      0.7 + (p.player.positioning - 62) / 110, 0.6, 1.4), shooter);
    if (mate && rng() < callOdds('square', sp)) {
      shooter.rating += 0.12;
      shootFrom(state, side, opp, edge + 0.26, rng, mate,'open',shooter);
    } else {
      shooter.rating -= 0.18;
      push(state, state.minute, 'blocked', 'info',
           `${name(shooter)} looks for the square ball and a defender reads it. `
           + 'The chance goes.', null, side);
    }
    return;
  }

  if (choice === 'dribble') {
    if (rng() < callOdds('dribble', sp)) {
      shooter.rating += 0.22;
      shootFrom(state, side, opp, edge + 0.34, rng, shooter);
    } else {
      shooter.rating -= 0.22;
      push(state, state.minute, 'blocked', 'info',
           `${name(shooter)} tries to go round his man and is crowded out.`, null, side);
    }
    return;
  }

  // Hit it: a shade better than the engine would have managed unprompted,
  // because the decision was made early, and nothing to lose.
  shootFrom(state, side, opp, edge + 0.07, rng, shooter,pc.route,pc.provider);
}

function scoreGoal(state, side, opp, shooter, rng, kind = 'open',provider=null) {
  side.goals++;
  shooter.goals++;
  shooter.rating += 1.05;

  // Assist: someone else on the pitch, weighted by creativity.
  let assist = provider;
  if (!assist && !['penalty','freeKick'].includes(kind) && rng() < 0.74) {
    assist = pickPlayer(side, ASSIST_SHARE, rng,
      (p) => clamp(0.72 + ((p.player.vision * 0.4 + p.player.crossing * 0.25
                            + p.player.shortPass * 0.35) - 62) / 110, 0.6, 1.3),
      shooter);
  }
  if (assist) { assist.assists++; assist.rating += 0.62; }

  for (const p of side.onPitch) p.rating += 0.07;
  for (const p of opp.onPitch) p.rating -= 0.09;
  const keeper = opp.onPitch.find((p) => !p.off && p.slot === 'GK');
  if (keeper) keeper.rating -= 0.14;

  push(state, state.minute, 'goal', 'goal',
       goalLine(shooter, assist, side, state, kind, rng),
       { side: side === state.home ? 'home' : 'away', scorer: shooter.player.id,
         assist: assist?.player.id ?? null, kind }, side);
}

function deadBallTaker(side,key,attribute) {
  const players=side.onPitch.filter(p=>!p.off);
  const named=players.find(p=>p.player.id===side.tactics[key]);
  if(named)return named;
  return players.filter(p=>p.slot!=='GK').sort((a,b)=>b.player[attribute]-a.player[attribute])[0];
}

function awardCorner(state,side,opp,rng) {
  side.stats.corners++;
  const taker=deadBallTaker(side,'corners','crossing');
  if(!taker)return;
  const target=pickPlayer(side,SHOT_SHARE,rng,p=>(p.player.heading ?? p.player.ovr)/80,taker);
  if(!target)return;
  const accuracy=((taker.player.crossing ?? taker.player.ovr)+(target.player.heading ?? target.player.ovr))/2;
  if(rng()<clamp(.14+(accuracy-opp.execution.cover)/160,.035,.34)){
    push(state,state.minute,'corner','info',name(taker)+' swings the corner towards '+name(target)+'.',{taker:taker.player.id},side);
    shootFrom(state,side,opp,(accuracy-opp.execution.cover)/100,rng,target,'corner',taker);
  }
}

function foul(state, rng, side) {
  const opp = side === state.home ? state.away : state.home;
  const culprit = pickPlayer(side, null, rng,
    (p) => (p.player.aggression * 0.5 + (100 - p.player.standTackle) * 0.2 + 30) / 100);
  if (!culprit) return;

  side.stats.fouls++;
  const press = pressingOf(side.tactics);
  let yellowProb = 0.148 * (1 + press.turnover * 0.5)
                 * (1 + (culprit.player.aggression - 60) / 260);
  // A booked player treads carefully for the rest of the match, which is why second
  // yellows are far rarer than "two independent bookings" would suggest.
  if (culprit.yellow >= 1) yellowProb *= 0.3;

  if (rng() < yellowProb) {
    if (culprit.yellow >= 1) {
      culprit.red = 1; culprit.yellow = 2;
      side.stats.red++; side.stats.yellow++;
      culprit.rating -= 1.5;
      sendOff(state, side, culprit);
      push(state, state.minute, 'card-r', 'card-r',
           `Second yellow — and ${name(culprit)} is off. ${side.club.name} down to ten.`,
           {player:culprit.player.id}, side);
    } else {
      culprit.yellow = 1;
      side.stats.yellow++;
      culprit.rating -= 0.28;
      push(state, state.minute, 'card-y', 'card-y',
           `${name(culprit)} goes into the book for a cynical one.`, {player:culprit.player.id}, side);
    }
  } else if (rng() < 0.0022) {
    culprit.red = 1;
    side.stats.red++;
    culprit.rating -= 2.0;
    sendOff(state, side, culprit);
    push(state, state.minute, 'card-r', 'card-r',
         `Straight red! ${name(culprit)} is dismissed and ${side.club.name} are down to ten men.`,
         {player:culprit.player.id}, side);
  } else if (rng() < 0.0125) {
    // A foul in the box. Roughly one penalty every four matches.
    const taker = penaltyTaker(opp);
    if (!taker) return;
    push(state, state.minute, 'penalty', 'info',
         `Penalty to ${opp.club.name}! ${name(taker)} steps up…`, {taker:taker.player.id}, opp);
    const keeper = side.onPitch.find((p) => !p.off && p.slot === 'GK');
    const p = clamp(0.76 + (taker.player.penalties - 70) / 420
                    - (keeper ? (keeper.player.gkReflexes - 70) / 700 : 0), 0.52, 0.93);
    opp.stats.shots++; opp.stats.onTarget++; opp.stats.xg += p;
    taker.shots++;
    if (rng() < p) {
      scoreGoal(state, opp, side, taker, rng, 'penalty');
    } else {
      if (keeper) { side.stats.saves++; keeper.saves++; keeper.rating += 0.5; }
      taker.rating -= 0.75;
      push(state, state.minute, 'save', 'save',
           `Saved! ${keeper ? name(keeper) : 'The keeper'} guesses right and keeps it out.`,
           {missedPenalty:taker.player.id}, opp);
    }
  } else if(rng()<.035) {
    const taker=deadBallTaker(opp,'freeKicks','fkAccuracy');
    if(taker){
      push(state,state.minute,'free-kick','info',name(taker)+' stands over the direct free kick.',{taker:taker.player.id},opp);
      shootFrom(state,opp,side,0,rng,taker,'freeKick');
    }
  }
}

function injuryEvent(state, rng) {
  const side = rng() < 0.5 ? state.home : state.away;
  const victim = pickPlayer(side, null, rng, (p) => (1.3 - p.stamina) + 0.2);
  if (!victim || victim.off) return;
  victim.injured = true;
  const days = 3 + Math.floor(Math.pow(rng(), 2.4) * 110);
  victim.injuryDays = days;
  push(state, state.minute, 'injury', 'injury',
       `${name(victim)} goes down and signals to the bench. That looks like a problem.`,
       {player:victim.player.id}, side);
  forceSub(state, side, victim, rng);
}

/* --------------------------------------------------------- substitutions */

function considerSubs(state, rng) {
  for (const side of [state.home, state.away]) {
    if (side.isUser && !side.autoSub) continue;
    if (side.subsLeft <= 0) continue;
    if (state.minute < 55) continue;
    if (rng() > 0.09) continue;

    const tired = side.onPitch
      .filter((p) => !p.off && p.slot !== 'GK' && p.stamina < 0.62)
      .sort((a, b) => a.stamina - b.stamina)[0];
    if (!tired) continue;
    const repl = bestReplacement(side, tired.slot);
    if (!repl) continue;
    doSub(state, side, tired.player.id, repl.player.id, tired.slot, rng);
  }
}

function forceSub(state, side, victim, rng) {
  const repl = bestReplacement(side, victim.slot);
  if (side.subsLeft > 0 && repl) {
    doSub(state, side, victim.player.id, repl.player.id, victim.slot, rng, true);
  } else {
    sendOff(state, side, victim);
    push(state, state.minute, 'injury', 'injury',
         `No substitutes left — ${side.club.name} must carry on a man short.`, null, side);
  }
}

function bestReplacement(side, slot) {
  const avail = side.bench.filter((b) => !b.used);
  if (!avail.length) return null;
  if (slot === 'GK') return avail.find((b) => b.player.pos === 'GK') || null;
  let best = null, score = -Infinity;
  for (const b of avail) {
    if (b.player.pos === 'GK') continue;
    const s = fitRating(b.player, slot);
    if (s > score) { best = b; score = s; }
  }
  return best;
}

function doSub(state, side, offId, onId, slot, rng, forced = false) {
  const off = side.onPitch.find((p) => p.player.id === offId && !p.off);
  const on = side.bench.find((b) => b.player.id === onId && !b.used);
  if (!off || !on || side.subsLeft <= 0) return false;

  off.off = true;
  on.used = true;
  side.subsLeft--;
  side.subsMade.push({ off: offId, on: onId, minute: state.minute });

  const entry = {
    player: on.player, slot: slot || off.slot,
    // He takes the shirt, which means he takes the role that goes with it.
    index: off.index,
    rating: 6.0, goals: 0, assists: 0, shots: 0, saves: 0, tackles: 0, passes: 0,
    yellow: 0, red: 0, minutes: 0, stamina: clamp(on.condition ?? 1, 0.4, 1.05),
    off: false, injured: false, cameOn: state.minute,
  };
  side.onPitch.push(entry);
  recomputeStrength(side);
  side.execution=executionProfile(side.onPitch,side.tactics);

  push(state, state.minute, 'sub', 'sub',
       forced ? `Forced change — ${name(on)} replaces the stricken ${name(off)}.`
              : `${side.club.name} make a change: ${name(on)} on for ${name(off)}.`,
       {off:offId,on:onId}, side);
  return true;
}

function sendOff(state, side, p) {
  p.off = true;
  p.sentOff = true;
  recomputeStrength(side);
  side.execution=executionProfile(side.onPitch,side.tactics);
}

/**
 * Re-read what the side is worth right now.
 *
 * `index` has to travel with the entry. A role belongs to a shirt in the
 * formation, and after a substitution — or a sending-off — a player's place in
 * the onPitch array is no longer his place in the shape, so dropping the index
 * here handed every role to the wrong man for the rest of the match.
 */
function recomputeStrength(side) {
  const live = side.onPitch.filter((p) => !p.off);
  const s = teamStrength(
    live.map((p) => ({ player: p.player, slot: p.slot, index: p.index,
                       condition: p.stamina })),
    side.tactics);
  // Playing short is a real handicap beyond simply losing one player's rating.
  const shortfall = Math.max(0, 11 - live.length);
  const penalty = 1 - shortfall * 0.085;
  side.strength = {
    att: s.att * penalty, mid: s.mid * penalty, def: s.def * (1 - shortfall * 0.055),
    gk: s.gk, overall: s.overall * penalty, staminaDrain: s.staminaDrain,
  };
}

/* ------------------------------------------------------------- selection */

function pickPlayer(side, shareTable, rng, bonus, exclude) {
  const live = side.onPitch.filter((p) => !p.off && p !== exclude);
  if (!live.length) return null;
  return weighted(rng, live, (p) => {
    const base = shareTable ? (shareTable[p.slot] ?? 0.05) : 0.09;
    const b = bonus ? bonus(p) : 1;
    return base * Math.max(0.12, b) * clamp(p.stamina + 0.25, 0.3, 1.3);
  });
}

function penaltyTaker(side) {
  const live = side.onPitch.filter((p) => !p.off && p.slot !== 'GK');
  if (!live.length) return null;
  if (side.tactics.penalties) {
    const chosen = live.find((p) => p.player.id === side.tactics.penalties);
    if (chosen) return chosen;
  }
  return live.reduce((a, b) =>
    (b.player.penalties + b.player.composure) > (a.player.penalties + a.player.composure) ? b : a);
}

/* -------------------------------------------------------------- finishing */

function penaltyShootout(rng) {
  const goals=[0,0], kicks=[0,0];
  for (let round=0; ;round++) {
    for (const team of [0,1]) {
      kicks[team]++;
      if (rng()<0.76) goals[team]++;
      if (round<5 && (goals[0]>goals[1]+5-kicks[1] || goals[1]>goals[0]+5-kicks[0])) return goals;
    }
    if (round>=4 && goals[0]!==goals[1]) return goals;
  }
}

function finish(state, rng) {
  /* A chance can still be waiting when the whistle goes: the shot that raised
   * it was built in this very minute. It has to be played out BEFORE the
   * ratings are sealed below — resolving it afterwards credited a goal to a
   * rating that had already been clamped and rounded, and produced a 10.045.
   * The default call is the safe one; nobody is being asked at full time. */
  if (state.pendingChance && rng) resolveChance(state, 'shoot', rng);

  state.finished = true;
  const h = state.home, a = state.away;
  const total = state.possessionTicks.home + state.possessionTicks.away || 1;
  h.stats.possession = Math.round((state.possessionTicks.home / total) * 100);
  a.stats.possession = 100 - h.stats.possession;

  // Settle ratings: the result itself colours how everyone played.
  const margin = h.goals - a.goals;
  for (const [side, swing] of [[h, margin], [a, -margin]]) {
    const bump = clamp(swing * 0.14, -0.55, 0.55);
    const conceded = side === h ? a.goals : h.goals;
    for (const p of side.onPitch) {
      p.rating += bump;
      // A back line that keeps a clean sheet has done its job, whatever else happened.
      if (['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB'].includes(p.slot)) {
        if (conceded === 0 && p.minutes >= 60) p.rating += 0.45;
        else if (conceded >= 3) p.rating -= 0.3;
      }
      if (p.slot === 'GK' && swing >= 0) p.rating += 0.18;
      // A cameo shouldn't swing a rating as far as a full 90 does.
      if (p.minutes < 25) p.rating = 6.0 + (p.rating - 6.0) * 0.55;
      p.rating = Math.round(clamp(p.rating, 3.2, 10) * 10) / 10;
    }
  }

  // A knockout settled after 90 minutes says how: the score alone reads as a draw.
  const settled = state.shootout
    ? ` after extra time. ${(state.penWinner === h.club.id ? h : a).club.name} win ${Math.max(...state.shootout)}–${Math.min(...state.shootout)} on penalties`
    : state.extraTime ? ' after extra time' : '';
  push(state, state.minute, 'fulltime', 'big',
       `Full time: ${h.club.name} ${h.goals}–${a.goals} ${a.club.name}${settled}.`);
}

function result(state) {
  const h = state.home, a = state.away;
  const all = (side) => side.onPitch.map((p) => ({
    id: p.player.id, slot: p.slot, rating: p.rating, goals: p.goals, assists: p.assists,
    minutes: p.minutes, yellow: p.yellow, red: p.red, saves: p.saves, shots: p.shots,
    injured: p.injured, injuryDays: p.injuryDays || 0,
    stamina: p.stamina, cameOn: p.cameOn ?? 0,
  }));

  const everyone = [...h.onPitch, ...a.onPitch];
  const motm = everyone.reduce((best, p) =>
    (!best || p.rating > best.rating) ? p : best, null);

  return {
    homeId: h.club.id, awayId: a.club.id,
    homeGoals: h.goals, awayGoals: a.goals,
    competition: state.competition, ...(state.extraTime ? {extraTime:true} : {}), ...(state.shootout ? {penWinner:state.penWinner,shootout:state.shootout} : {}),
    stats: { home: h.stats, away: a.stats },
    events: state.events,
    players: { home: all(h), away: all(a) },
    // Who went off for whom. The player lines alone cannot say it: a man who was
    // substituted is still in onPitch, just with off set.
    subs: { home: h.subsMade.slice(), away: a.subsMade.slice() },
    motm: motm ? { id: motm.player.id, rating: motm.rating,
                   side: h.onPitch.includes(motm) ? 'home' : 'away' } : null,
    scorers: state.events.filter((e) => e.type === 'goal')
      .map((e) => ({ minute: e.minute, ...e.data })),
  };
}

function push(state, minute, type, kind, text, data, side) {
  // `team` lets the matchday feed colour each line by the side it concerns.
  const team = side ? (side === state.home ? 'home' : 'away') : null;
  state.events.push({ minute, type, kind, text, team, data: data || null });
}

/* ----------------------------------------------------------- commentary */

const name = (p) => p.player.name;

function goalLine(shooter, assist, side, state, kind, rng) {
  const score = `${state.home.goals}–${state.away.goals}`;
  if (kind === 'penalty') {
    return pickLine(rng, [
      `GOAL! ${name(shooter)} sends the keeper the wrong way from the spot. ${score}.`,
      `GOAL! Ice cold from twelve yards — ${name(shooter)} makes it ${score}.`,
      `GOAL! ${name(shooter)} buries the penalty straight down the middle. ${score}.`,
    ]);
  }
  if(kind==='freeKick')return name(shooter)+' scores directly from the free kick! '+score+'.';
  if(kind==='corner' && assist)return name(shooter)+' turns in the corner from '+name(assist)+'! '+score+'.';
  const with_ = assist ? ` ${name(assist)} with the pass.` : '';
  return pickLine(rng, [
    `GOAL! ${name(shooter)} finds the bottom corner for ${side.club.name}.${with_} ${score}.`,
    `GOAL! A lovely finish from ${name(shooter)} — he made that look easy.${with_} ${score}.`,
    `GOAL! ${name(shooter)} gets there first and stabs it home.${with_} ${score}.`,
    `GOAL! ${name(shooter)} rifles it past the keeper from the edge of the box.${with_} ${score}.`,
    `GOAL! ${side.club.name} are in front through ${name(shooter)}.${with_} ${score}.`,
    `GOAL! ${name(shooter)} rises highest and heads it in.${with_} ${score}.`,
  ]);
}

function saveLine(shooter, keeper, rng) {
  const gk = keeper ? name(keeper) : 'The goalkeeper';
  return pickLine(rng, [
    `${gk} gets down well to push away ${name(shooter)}'s effort.`,
    `Good save! ${name(shooter)} struck it cleanly but ${gk} was equal to it.`,
    `${name(shooter)} forces a smart stop out of ${gk}.`,
    `Strong hands from ${gk} to deny ${name(shooter)}.`,
  ]);
}

function offTargetLine(shooter, rng) {
  return pickLine(rng, [
    `${name(shooter)} drags it wide of the far post.`,
    `Over the bar from ${name(shooter)} — he'll be disappointed with that.`,
    `${name(shooter)} snatches at the chance and skews it high.`,
    `Blocked! ${name(shooter)} couldn't get the shot away cleanly.`,
    `${name(shooter)} tries his luck from distance but it's never troubling the keeper.`,
  ]);
}

const pickLine = (rng, lines) => lines[Math.floor(rng() * lines.length)];

/* ----------------------------------------------- fast path for AI fixtures */

/**
 * Simulate a fixture without building live commentary. Used for the rest of the
 * division on every matchday — identical maths, just no event text retained.
 */
export function quickResult(home, away, rng, competition = 'League', {neutral=false,decider} = {}) {
  const m = createMatch({ home, away, rng, competition, neutral, decider });
  m.state.autoSubEnabled = true;
  const res = m.runToEnd();
  res.events = res.events.filter((e) => e.type === 'goal');
  return res;
}

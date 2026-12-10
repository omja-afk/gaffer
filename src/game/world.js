import { recordMoment, transferMoment, registerShirts, creditAppearance, wonTrophy } from './moments.js';
import { startQualifying, recordQualifier, finishQualifier } from './qualifying.js';
import { nextAccess } from './euroaccess.js';
import { recordEuropeanResult, closeEuropeanRound, cupFixtures } from './europe.js';
import { negotiationDay } from './negotiation.js';
import { storyTick, assessPromises, assessBoard } from './story.js';
import { rivalry } from './clubdata.js';
/* The save: creating a career, advancing time, and everything that happens on the
 * way. The UI reads this object and nothing else.
 *
 * Scope note: the division you manage is simulated player by player — every match,
 * every injury, every rating change. The rest of the world exists as a transfer
 * market and a set of static squads. That is what keeps a save small enough for
 * local storage and a season quick enough to play through in an evening.
 */

import { makeRng, clamp, randInt, shuffle, stableUnit } from '../core/rng.js';
import {
  formationId, formationOf, defaultTactics, applyPreset, autoPickXI, autoPickBench, bestFormationFor, fitRating,
  shapeOf,
} from './tactics.js';
import { makeSide, createMatch, quickResult } from './match.js';
import { getSettings } from './save.js';
import { attrValue } from './development.js';
import { planTick } from './plans.js';
import {
  buildFixtures, buildCalendar, buildCup, drawCupRound, recordCupResult, closeCupRound, ensureCupDeciders, singleLegDecider,
  cupRoundName, emptyRow, applyResult, standings, positionOf, entriesOn, windowOpen,
  prizeMoney, leagueOutcome, resultFor, theName,
} from './season.js';
import {
  initPlayerState, dailyTick, applyMatchToPlayer, weeklyDevelopment, revalue, seasonPotentialReview,
  conditionOf, isAvailable, blankSeason, avgRating, trainingById, happiness, credit,
  contractExpiring, renewalDemand,
} from './progress.js';
import {
  askingPrice, evaluateBid, contractDemand, persuasion, projectedRole, squadNeeds,
  aiTransferPass, generateIncomingOffers, roundFee, generateYouth, isUntouchable,
} from './transfers.js';
import { depthCounts, depthShortfall, canRelease, depthGroup } from './transfers.js';
import { rivalInterestTick, makeOffer, readTerms, openTalks, findNegotiation }
  from './negotiation.js';
import { evaluateLoan, takeLoan, buyLoanee, returnLoans, renewalTerms,
         offerRenewal, previewRenewal, counterIncoming, setListed,
         generateLoanOffers, acceptLoanOut, rejectLoanOut, loanedOut, recallLoan }
  from './deals.js';
import { ACADEMY, academy, initAcademy, academySquad, runIntake, academyTick,
         ageOutAcademy, promote as promoteYouth, release as releaseYouth,
         sendScout, recallScout, upgrade as upgradeAcademy, potentialRange }
  from './academy.js';

export const SAVE_VERSION = 3;

export const DIFFICULTIES = [
  { id: 'relaxed', name: 'Relaxed', budget: 1.4, board: 0.75, market: 0.9 },
  { id: 'normal', name: 'Professional', budget: 1.0, board: 1.0, market: 1.0 },
  { id: 'hard', name: 'World Class', budget: 0.72, board: 1.3, market: 1.12 },
  { id: 'brutal', name: 'Legendary', budget: 0.5, board: 1.65, market: 1.28 },
];

/* generateYouth hands out ceilings in the high eighties as a matter of course.
 * The user's academy already scales that down; AI clubs take one or two boys a
 * summer, and left alone every division filled with future internationals
 * within a decade. Most academy graduates top out as squad players; about one
 * in twelve is the real thing. */
function realisticIntake(kids) {
  for (const k of kids) {
    const reach = stableUnit(k.id, 67) < 0.08 ? 0.9 : 0.5;
    k.pot = Math.round(clamp(k.ovr + (k.pot - k.ovr) * reach, k.ovr + 3, 94));
  }
  return kids;
}

export class Game {
  constructor(data, save) {
    this.data = data;
    this.save = save;
    // Older saves posted each AI signing as its own headline. Keep personal
    // offers intact and group only messages from the original market template.
    const digests = new Map();
    save.inbox = (save.inbox || []).filter(mail => {
      const legacy = mail.kind === 'transfer' && !mail.action && mail.title?.endsWith(' on the move') &&
        mail.body?.includes(' have signed ') && Number.isInteger(mail.season);
      if (!legacy && !mail.digest) return true;
      const key = mail.season + '/' + mail.day;
      const digest = digests.get(key);
      if (digest) {
        digest.body += '\n' + mail.body;
        digest.read = digest.read && mail.read;
        return false;
      }
      digests.set(key, mail);
      mail.digest = true;
      mail.title = 'Daily transfer digest';
      return true;
    });
    this.rng = makeRng(save.rngState ?? save.seed);
    this.rebuildIndexes();
    for (const tactics of [save.tactics, ...Object.values(save.offices || {}).map(o => o.tactics), ...Object.values(save.clubs)]) {
      if (tactics?.formation) tactics.formation = formationId(tactics.formation);
    }
    this.restoreSaleOffers();
    if (!save.freeAgentPoolSeeded && save.fixtures?.length) {
      if (!Object.values(save.states).some(ps => ps.clubId == null)) this.seedFreeAgents(makeRng(save.seed));
      save.freeAgentPoolSeeded = true;
    }
    if (!save.openingPotentialVersion) {
      for (const [id, source] of Object.entries(data.meta.potentialSources || {})) {
        const state = save.states[id];
        if (state?.pot === source.previous) state.pot = Math.max(state.ovr, source.value);
      }
      save.openingPotentialVersion = 1;
    }
    if (!save.openingWagesVersion) {
      for (const ps of Object.values(save.states)) {
        const base = this.base(ps.id);
        if (!base || ps.clubId !== base.clubId || ps.loan || ps.futureMove) continue;
        const original = initPlayerState(base).contract;
        const isOpening = ps.contract.wage === (base.previousWage ?? base.wage) &&
          ps.contract.years === original.years - save.seasonNo && ps.contract.release === original.release;
        if (isOpening) {
          ps.contract.wage = base.wage;
          ps.contract.wageOrigin = 'opening';
        }
      }
      const club = data.clubById.get('arsenal-premie'), cs = club && save.clubs[club.id];
      if (cs && !save.seasonNo && cs.wageBudget === Math.round(club.previousWageBill * 1.18)) cs.wageBudget = Math.round(club.wageBill * 1.18);
      save.openingWagesVersion = 1;
    }
  }

  /* ------------------------------------------------------------ creation */

  static create(data, { clubId, managerName, nationality, difficulty = 'normal', philosophy = 'Balanced', avatar = 'Tracksuit', face = 0, seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0 }) {
    const rng = makeRng(seed);

    const club = data.clubById.get(clubId);
    const league = data.leagues.find((l) => l.name === club.league);
    const leagueClubs = league.clubs.slice();
    const diff = DIFFICULTIES.find((d) => d.id === difficulty) || DIFFICULTIES[1];

    const save = {
      v: SAVE_VERSION,
      id: `sv_${seed.toString(36)}`,
      edition: data.id,
      seed,
      rngState: seed,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      difficulty,
      day: 0,
      seasonNo: 0,
      manager: {
        name: managerName || 'The Gaffer',
        philosophy, avatar, face, nation: nationality || '—',
        clubId,
        rep: Math.round(club.rep * 0.55),
        joinedDay: 0,
        record: { p: 0, w: 0, d: 0, l: 0 },
      },
      leagueId: league.id,
      leagueClubs,
      nextYouthId: 900000,
      academy: initAcademy(),
      states: {},
      rosters: {},
      clubs: {},
      table: {},
      fixtures: [],
      cups: {},
      results: [],
      inbox: [],
      freeAgentPoolSeeded: true, openingWagesVersion: 1,
      offersIn: [],
      offersOut: [],
      loanOffersIn: [],
      negotiations: [],
      shortlist: [],
      scouting: [],
      tactics: applyPreset(defaultTactics(), 'balanced'),
      trophies: [],
      history: [],
      finance: { income: [], spend: [] },
      seen: { welcome: false },
    };

    // Player state and squad lists for every club in the division.
    for (const cid of leagueClubs) {
      const squad = (data.byClub.get(cid) || []).slice(0, 30);
      save.rosters[cid] = squad.map((p) => p.id);
      for (const p of squad) save.states[p.id] = initPlayerState(p, rng);

      const c = data.clubById.get(cid);
      const isUser = cid === clubId;
      save.clubs[cid] = {
        budget: Math.round(c.budget * (isUser ? diff.budget : 1)),
        wageBudget: Math.round(c.wageBill * 1.18),
        balance: Math.round(c.budget * 0.4),
        boardConfidence: 0.65,
        fanConfidence: 0.6,
        formation: bestFormationFor(squad.map((p) => ({ ...p, condition: 1 }))),
        objective: null,
      };
    }

    // The board's demand for the season, set against the squad's standing.
    const ranked = leagueClubs
      .map((cid) => ({ cid, rep: data.clubById.get(cid).rep }))
      .sort((a, b) => b.rep - a.rep);
    const myRank = ranked.findIndex((r) => r.cid === clubId) + 1;
    save.clubs[clubId].objective = boardObjective(myRank, leagueClubs.length, diff);

    // Fixtures and competitions.
    save.fixtures = buildFixtures(leagueClubs, rng);
    for (const cid of leagueClubs) {
      save.table[cid] = emptyRow(cid, data.clubById.get(cid)?.rep ?? 0);
    }
    const cup = buildCup(leagueClubs, rng, { id: 'domestic', name: domesticCupName(club.league) });
    save.cups.domestic = cup;

    const g = new Game(data, save);
    // A few edition squads arrive without proper cover: one natural keeper, or
    // none. Plug those gaps before a ball is kicked, on a stream of its own so a
    // division that needs nothing plays out exactly as it did before.
    const depthRng = makeRng((seed ^ 0x5d3f7) >>> 0);
    for (const cid of leagueClubs) g.fillDepth(cid, depthRng);
    g.setupSeason(rng);
    g.rng = rng;

    // A career should not open with an empty academy: this is the group that came
    // through the year before you arrived.
    runIntake(g, rng);
    g.save.academy.lastIntakeSeason = -1;

    // Nor with an empty free-agent list. A season starting in July follows a
    // June in which contracts ran out, so the players nobody renewed are
    // already out there waiting.
    g.seedFreeAgents();

    // Pick a starting side for the user.
    if (philosophy !== 'Balanced') save.tactics.tempo = philosophy === 'Counter' ? 'counter' : 'short';
    g.autoSelect();
    registerShirts(g);
    recordMoment(g,'appointment');
    g.post('board', 'Welcome to the club',
      `The board have handed you the ${club.name} job. Your brief for the season: `
      + `${save.clubs[clubId].objective.text}. Pre-season starts now — get a look at the `
      + `squad and set your side up before the opening fixture.`, { kind: 'board', expires: 28 });
    g.save.rngState = g.rng.state();
    return g;
  }

  /* ------------------------------------------------------------- indexes */

  setupSeason(rng) {
    const s = this.save, me = s.manager.clubId;
    s.calendarVersion = 4;
    const opponents = s.leagueClubs.filter((id) => id !== me);
    const first = Math.floor(rng() * opponents.length);
    s.friendlies = [12, 26].map((day, i) => {
      const opp = opponents[(first + i) % opponents.length];
      return { day, type: 'friendly', competition: 'Pre-season friendly', home: i ? opp : me, away: i ? me : opp };
    });
    startQualifying(this,rng);
    const busy = new Set(Object.values(s.cups).flatMap(c=>(c.qualDates || []).flat()));
    for (const friendly of s.friendlies) while (busy.has(friendly.day)) friendly.day++;
    // The classic first qualifying legs begin in June.
    s.day=Math.min(0,...[...busy].map(day=>day-1));
    drawCupRound(s.cups.domestic, rng);
    this.rebuildIndexes();
  }

  rebuildIndexes() {
    const s = this.save;
    this.club = this.data.clubById.get(s.manager.clubId);
    this.league = this.data.leagueById.get(s.leagueId)
      || this.data.leagues.find((l) => l.id === s.leagueId);
    for (const cup of Object.values(s.cups)) if (cup.europe && cup.round >= 0 && cup.round < cup.rounds.length) cup.rounds[cup.round] = cup.ties;
    this.calendar = buildCalendar(s.fixtures, Object.values(s.cups), makeRng(s.seed),
      s.calendarVersion ? this.startYear : null, s.friendlies);
    this.youthById = new Map((s.youthPlayers || []).map((p) => [p.id, p]));
  }

  /** Static record for a player id — from the edition data or a generated youngster. */
  base(id) {
    return this.data.byId.get(id) || this.youthById.get(id) || null;
  }

  state(id) { return this.save.states[id] || null; }

  /** Player as the UI wants him: static fields merged with live state. */
  player(id) {
    const b = this.base(id);
    if (!b) return null;
    const ps = this.save.states[id];
    if (!ps) return { ...b, live: null };
    const developed = {};
    for (const key of Object.keys(ps.attr || {})) if (b[key] != null) developed[key] = attrValue(ps,b,key);
    return {
      ...b, ...developed,
      ovr: ps.ovr, pot: ps.pot, age: ps.age, value: ps.value,
      wage: ps.contract.wage, clubId: ps.clubId,
      // A position he has been retrained into is a position he plays, so it
      // has to be here: this is the object fitRating and the lineup picker see.
      alt: ps.altLearned?.length ? [...(b.alt || []), ...ps.altLearned] : b.alt,
      live: ps,
      condition: conditionOf(ps),
      available: isAvailable(ps),
    };
  }

  roster(clubId) {
    const ids = this.save.rosters[clubId];
    if (this.save.clubs[clubId]) return (ids || []).map((id) => this.player(id)).filter(Boolean);
    const pool = new Set([...(this.data.byClub.get(clubId) || []).map((p) => p.id), ...(ids || [])]);
    return [...pool].map((id) => this.player(id)).filter((p) => p?.clubId === clubId);

  }

  mySquad() { return this.roster(this.save.manager.clubId); }
  myClubState() { return this.save.clubs[this.save.manager.clubId]; }

  isTracked(clubId) { return !!this.save.clubs[clubId]; }

  /* ------------------------------------------------------- free agents */

  /**
   * Everyone without a club, best first.
   *
   * A player whose contract ran out already has clubId null — the season
   * rollover has done that since the beginning — and nothing in the game ever
   * showed them to you. They were simply gone.
   */
  freeAgents() {
    const out = [];
    for (const id in this.save.states) {
      if (this.save.states[id].clubId != null) continue;
      const p = this.player(+id);
      if (p) out.push(p);
    }
    return out.sort((a, b) => b.ovr - a.ovr);
  }

  /**
   * The players last June left unattached.
   *
   * They come from outside your division. Those clubs are a transfer market
   * rather than a simulation and carry no player state at all until somebody
   * is signed, so a free agent is *given* a state here with no club attached —
   * taking players out of the division you manage would quietly change every
   * side you play, and the first version of this released nobody at all for
   * exactly that reason.
   *
   * Deterministic, so reloading cannot re-roll the list.
   */
  seedFreeAgents(rng = this.rng) {
    const s = this.save;
    let released = 0;
    for (const p of this.data.players) {
      if (s.states[p.id]) continue;              // already in a tracked squad
      if (this.isTracked(p.clubId)) continue;
      // The ones a club lets go: older, or never good enough to keep.
      const old = p.age >= 31;
      const veteran = p.age >= 34;
      const fringe = p.ovr <= 70;
      if (!old && !fringe) continue;
      const chance = (veteran ? 0.09 : old ? 0.022 : 0) + (fringe ? 0.004 : 0);
      if (stableUnit(p.id, 73) > chance) continue;

      const ps = initPlayerState(p, rng);
      ps.clubId = null;
      ps.contract.years = 0;
      delete ps.contract.wageOrigin;
      // A player nobody renewed will take less than he was on.
      ps.contract.wage = Math.max(1000, Math.round(ps.contract.wage * 0.72 / 500) * 500);
      s.states[p.id] = ps;
      released++;
    }
    s.freeAgentPoolSeeded = true;
    return released;
  }

  /**
   * Sign a free agent. No fee, and no window: that is the whole point of them.
   *
   * The wage still has to fit, because signing four of them on big money is a
   * way of wrecking a club that the game should let you see coming.
   */
  signFreeAgent(playerId, terms = {}) {
    const s = this.save;
    const me = s.manager.clubId;
    const ps = this.state(playerId);
    const b = this.base(playerId);
    if (!ps || !b) return { ok: false, message: 'No such player.' };
    if (ps.clubId != null) return { ok: false, message: `${b.name} is not a free agent.` };

    const roster = s.rosters[me] || (s.rosters[me] = []);
    if (roster.length >= 32) {
      return { ok: false, message: 'The squad is full — 32 players is the limit.' };
    }
    const wage = Math.max(1000, Math.round((terms.wage ?? ps.contract.wage) / 500) * 500);
    const years = Math.max(1, Math.min(4, Math.round(terms.years ?? 2)));
    const room = this.registrationRoom(wage);
    if (room) return {ok:false,message:room};

    ps.clubId = me;
    ps.contract = { wage, years, release: 0 };
    ps.listed = false;
    ps.loanListed = false;
    roster.push(+playerId);

    transferMoment(this, +playerId, null, me, 0, 'Free transfer', years);
    this.post('transfer', `Signed on a free: ${b.name}`,
      `${b.name} (${ps.ovr} rated, ${ps.age}) has joined on a free transfer, `
      + `on €${Math.round(wage / 1000)}k a week for ${years} `
      + `${years === 1 ? 'year' : 'years'}.`);
    return { ok: true, message: `${b.name} signs on a free.` };
  }

  /* -------------------------------------------------------------- dates */

  get day() { return this.save.day; }
  get startYear() { return this.data.startYear + this.save.seasonNo; }
  get seasonLabel() {
    const y = this.data.startYear + this.save.seasonNo;
    return `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
  }
  transferWindow() { return windowOpen(this.calendar, this.save.day); }

  /** The user's next fixture, if any. */
  nextFixture(from = this.save.day) {
    for (let d = from; d <= this.calendar.seasonEnd; d++) {
      const f = this.fixtureOn(d);
      if (f) return { ...f, day: d };
    }
    return null;
  }

  fixtureOn(day) {
    const me = this.save.manager.clubId;
    for (const e of entriesOn(this.calendar, day)) {
      if (e.type === 'friendly' && !this.save.results.some((r) => r.mine && r.day === day)) return e;
      if (e.type === 'league') {
        const f = this.save.fixtures[e.round]?.find((x) => x.home === me || x.away === me);
        // Once today's match has been committed it is no longer "next".  A
        // date jump can finish it without leaving the screen, and without this
        // guard the hub kept advertising that completed fixture until midnight.
        const done = f && this.save.results.some((r) => r.day === day
          && r.homeId === f.home && r.awayId === f.away);
        if (f && !done) {
          return { ...f, type: 'league', round: e.round, competition: this.league.name };
        }
      } else if (e.type === 'cup') {
        const cup = this.save.cups[e.cup];
        if (!cup || cup.winner) continue;
        const tie = cupFixtures(cup,e.round).find((t) => (t.day == null || t.day === day) && !t.played && (t.home === me || t.away === me));
        if (tie) return { ...tie, type: 'cup', cup: e.cup,
                          competition: `${cup.name} · ${cupRoundName(cup,e.round)}` };
      }
    }
    return null;
  }

  /* ------------------------------------------------------------ advance */

  /**
   * Move the clock on by a day.
   * Returns {match} when the user's side has a game to play (the caller must
   * resolve it before advancing again), or {seasonEnd} when the season is over.
   */
  advance() {
    const s = this.save;
    if (s.pendingMatch) return { match: s.pendingMatch };
    if (s.day > this.calendar.seasonEnd) return this.endSeason();

    s.day++;
    const day = s.day;
    const out = { day, news: [] };

    this.processArrivals();
    this.tickPlayers();
    if (day % 7 === 0) this.weeklyTick();

    // Competitions scheduled today.
    for (const entry of entriesOn(this.calendar, day)) {
      if (entry.type === 'friendly') s.pendingMatch = { ...entry };
      else if (entry.type === 'league') this.runLeagueRound(entry.round);
      else if (entry.type === 'cup') this.runCupRound(entry.cup, entry.round);
    }

    this.expireOffers();
    negotiationDay(this);
    if (this.transferWindow()) {
      // Talks you leave open are talks somebody else can gatecrash.
      rivalInterestTick(this);
      this.marketTick();
    }
    else if (day % 11 === 0) this.ambientNews();

    storyTick(this);
    if (!s.pendingMatch) assessBoard(this);
    s.rngState = this.rng.state();
    s.updatedAt = Date.now();

    if (s.pendingMatch) return { match: s.pendingMatch, day };
    if (day > this.calendar.seasonEnd) return this.endSeason();
    return out;
  }

  tickPlayers() {
    const trainedToday = this.save.day % 7 !== 0;
    for (const id in this.save.states) {
      const ps = this.save.states[id];
      const ev = dailyTick(ps, this.rng, { trainedToday });
      if (ev?.injured && ps.clubId === this.save.manager.clubId) {
        const b = this.base(+id);
        this.post('injury', `${b?.name || 'A player'} injured in training`,
          `${b?.name} has picked up a ${ev.injured.name.toLowerCase()} and is expected to be `
          + `out for around ${ev.injured.days} days.`, {kind:'recovery',player:+id,expires:this.save.seasonNo*500+this.day+7});
      }
      if (ev?.recovered && ps.clubId === this.save.manager.clubId) {
        const b = this.base(+id);
        this.post('injury', `${b?.name || 'A player'} is fit again`,
          `${b?.name} has come through his rehabilitation and is available for selection.`);
      }
    }
  }

  weeklyTick() {
    const s = this.save;
    // Minutes share drives development, so work it out per club.
    for (const cid in s.rosters) {
      const ids = s.rosters[cid];
      const played = ids.map((id) => s.states[id]?.season.minutes || 0);
      const maxMin = Math.max(1, ...played);
      ids.forEach((id, i) => {
        const ps = s.states[id];
        if (!ps) return;
        const share = clamp(played[i] / maxMin, 0, 1);
        const b = this.base(+id);
        const potBefore = ps.pot;
        const change = weeklyDevelopment(ps, this.rng, {
          // Academy boys are not playing league football, so minutes cannot drive
          // them; the youth coaching level does instead, which is what makes
          // investing in it worth anything.
          minutesShare: cid === ACADEMY ? 0.55 : share,
          facility: cid === ACADEMY
            ? 0.85 + (s.academy?.coaching ?? 2) * 0.11
            : 0.9 + (s.clubs[cid]?.boardConfidence ?? 0.6) * 0.2,
          // Development happens attribute by attribute, so it needs the player's
          // own numbers and the position he is being developed as.
          base: b,
          pos: b?.pos,
        });
        if (b) revalue(ps, b);
        if (ps.pot > potBefore && cid === s.manager.clubId && b) {
          this.post('development', `${b.name}'s ceiling rises`,
            `${b.name} has been in outstanding form and the scouts now rate his potential at ${ps.pot}. `
            + 'Keep playing him and his rating can keep climbing.');
        }

        // A week's work on his development plan. Playing him in the new
        // position is worth half as much again as training at it.
        if (ps.plan?.kind === 'position' && b) {
          const slots = shapeOf(s.tactics);
          const idx = (s.tactics.lineup || []).indexOf(ps.id);
          const playedThere = cid === s.manager.clubId && idx >= 0
            && slots[idx]?.[0] === ps.plan.target;
          const learned = planTick(ps, b, { playedThere });
          if (learned && cid === s.manager.clubId) {
            this.post('development', `${b.name} can play at ${learned}`,
              `${b.name} has finished his development plan and is comfortable at `
              + `${learned} now. He will be picked there without the usual penalty.`);
          }
        }
        if (change !== 0 && cid === s.manager.clubId && Math.abs(change) >= 1 && b) {
          this.post('development', `${b.name} ${change > 0 ? 'has improved' : 'has dipped'}`,
            `${b.name} is now rated ${ps.ovr}${change > 0 ? '' : ''} `
            + `(${change > 0 ? '+' : ''}${change}). Ceiling ${ps.pot}.`);
        }
      });
    }
    academyTick(this, this.rng);
    this.payWages();
  }

  payWages() {
    const s = this.save;
    for (const cid in s.clubs) {
      const ids = s.rosters[cid] || [];
      let bill = 0;
      for (const id of ids) {
        const ps = s.states[id];
        if (!ps) continue;
        // A loanee costs the borrower only the agreed share; the parent club
        // pays the rest, so the two always add up to the contracted wage.
        const { borrower, parent } = loanWageSplit(ps);
        bill += borrower;
        if (parent && ps.loan.parentClubId !== cid && s.clubs[ps.loan.parentClubId]) {
          s.clubs[ps.loan.parentClubId].balance -= parent;
        }
      }
      s.clubs[cid].balance -= bill;
      // Gate receipts and commercial income, roughly in line with reputation.
      const c = this.data.clubById.get(cid);
      s.clubs[cid].balance += Math.round(c.capacity * 34 + c.rep * 9000);
    }
  }

  /* ------------------------------------------------------------- matches */

  runLeagueRound(round) {
    const fixtures = this.save.fixtures[round];
    if (!fixtures) return;
    const me = this.save.manager.clubId;

    const mine = fixtures.find(f => f.home === me || f.away === me);
    if (mine) {
      this.save.pendingMatch = {...mine,type:'league',round,competition:this.league.name,
        day:this.save.day,simultaneousRound:true};
    } else this.finishLeagueRound(round);
  }

  finishLeagueRound(round) {
    const s = this.save;
    const played = new Set(s.results.filter(r => r.type==='league' && r.day===s.day).map(r => r.homeId));
    for (const fixture of s.fixtures[round] || []) {
      if (played.has(fixture.home)) continue;
      const res = this.simulate(fixture.home,fixture.away,this.league.name);
      this.commitResult(res,{type:'league',round});
    }
  }

  runCupRound(cupId, round) {
    const cup = this.save.cups[cupId];
    if (!cup || cup.winner) return;
    if (cup.round !== round) return;
    if (!cup.ties.length && !cup.europe) drawCupRound(cup, this.rng);
    if (!cup.europe) ensureCupDeciders(cup); // ties drawn by older saves

    const me = this.save.manager.clubId;
    for (const tie of cup.ties) {
      if (tie.played || (tie.day != null && tie.day !== this.day)) continue;
      if (tie.home === me || tie.away === me) {
        this.save.pendingMatch = {
          ...tie, type: 'cup', cup: cupId,
          competition: `${cup.name} · ${cupRoundName(cup)}`, day: this.save.day,
        };
        continue;
      }
      const res = this.simulate(tie.home, tie.away, cup.name, tie);
      this.commitResult(res, { type: 'cup', cup: cupId });
    }
    this.finishCupRound(cupId);
  }

  finishCupRound(cupId) {
    const cup = this.save.cups[cupId];
    if (!cup || cup.winner || !cup.ties.length || cup.ties.some((t) => !t.played)) return;
    const wasAlive = cup.alive.includes(this.save.manager.clubId);
    if (cup.round<0) { finishQualifier(this,cup); return; }
    if (cup.europe) closeEuropeanRound(cup,this.save.cups,this.rng);
    else closeCupRound(cup);
    if (!cup.europe && !cup.winner && cup.alive.length > 1) drawCupRound(cup, this.rng);
    const stillAlive = cup.alive.includes(this.save.manager.clubId);

    if (cup.winner) {
      const w = this.data.clubById.get(cup.winner);
      if (cup.winner === this.save.manager.clubId) {
        wonTrophy(this, cup.name);
        this.post('board', `${cup.name} winners!`,
          `You have won ${theName(cup.name)}. The board are delighted and the city is celebrating.`);
        this.save.clubs[cup.winner].boardConfidence = clamp(
          this.save.clubs[cup.winner].boardConfidence + 0.2, 0, 1);
      } else {
        this.post('result', `${w?.name} win ${theName(cup.name)}`,
          `${w?.name} have lifted ${theName(cup.name)} this season.`);
      }
    } else if (wasAlive && !stillAlive) {
      this.post('result', `Knocked out of ${theName(cup.name)}`,
        `Your ${cup.name.replace(/^the\s+/i, '')} run is over. The league is where the season is won now.`);
      this.save.clubs[this.save.manager.clubId].boardConfidence = clamp(
        this.save.clubs[this.save.manager.clubId].boardConfidence - 0.05, 0, 1);
    }
  }

  /** Build both sides and run the engine. Used for every AI fixture. */
  simulate(homeId, awayId, competition, tie = {}) {
    const home = this.buildSide(homeId, true);
    const away = this.buildSide(awayId, false);
    return quickResult(home, away, this.rng, competition, tie);
  }

  /** The side the engine plays with, for the user or an AI club. */
  buildSide(clubId, isHome, opts = {}) {
    const club = this.data.clubById.get(clubId);
    const isUser = clubId === this.save.manager.clubId;
    const full = this.roster(clubId);
    let squad = full.filter((p) => p.available !== false);

    // Last resort: a club short of eleven fit players still has to put out a side.
    // Suspended players come back in before injured ones.
    if (!isUser && squad.length < 11) {
      const extras = full
        .filter((p) => !squad.includes(p))
        .sort((a, b) => (a.live?.injury ? 1 : 0) - (b.live?.injury ? 1 : 0)
                     || b.ovr - a.ovr);
      squad = squad.concat(extras.slice(0, 11 - squad.length));
    }
    const cs = this.save.clubs[clubId] || { formation: '4-2-3-1', boardConfidence: 0.6 };

    let tactics;
    if (isUser) {
      tactics = { ...this.save.tactics };
    } else {
      tactics = defaultTactics(cs.formation || '4-2-3-1');
      tactics.lineup = autoPickXI(squad, tactics.formation);
      tactics.bench = autoPickBench(squad, tactics.lineup);
    }

    const slots = shapeOf(tactics);
    const find = (id) => squad.find((p) => p.id === id);

    // `index` is the shirt's place in the shape, which is where its role lives.
    // Carrying it on the entry matters because the list is compacted below when
    // somebody is missing, and after that an entry's position in the array is
    // no longer its position in the formation.
    let xi = tactics.lineup.map((id, i) => {
      const p = find(id);
      return p ? { player: p, slot: slots[i][0], index: i, condition: p.condition ?? 1 } : null;
    });

    // Anyone missing (injured, suspended, sold) gets replaced automatically.
    if (xi.some((e) => !e)) {
      const used = new Set(xi.filter(Boolean).map((e) => e.player.id));
      const spare = squad.filter((p) => !used.has(p.id));
      xi = xi.map((e, i) => {
        if (e) return e;
        const slot = slots[i][0];
        let best = null, score = -Infinity;
        for (const p of spare) {
          const v = fitRating(p, slot) * (p.condition ?? 1);
          if (v > score) { best = p; score = v; }
        }
        if (!best) return null;
        spare.splice(spare.indexOf(best), 1);
        return { player: best, slot, index: i, condition: best.condition ?? 1 };
      }).filter(Boolean);
    }

    const chosen = new Set(xi.map((e) => e.player.id));
    const benchIds = (tactics.bench || []).filter((id) => find(id) && !chosen.has(id));
    const bench = (benchIds.length ? benchIds
      : autoPickBench(squad, [...chosen])).slice(0, 7)
      .map((id) => find(id)).filter(Boolean)
      .map((p) => ({ player: p, slot: p.pos, condition: p.condition ?? 1 }));

    const morale = clamp(
      (this.save.rosters[clubId] || []).reduce((a, id) =>
        a + (this.save.states[id]?.morale ?? 0.6), 0)
      / Math.max(1, (this.save.rosters[clubId] || []).length), 0.1, 1);

    return makeSide(club, xi, bench, tactics, {
      morale, isUser, autoSub: isUser ? (opts.autoSub ?? false) : true,
    });
  }

  /** A live match for the matchday screen. */
  createUserMatch(options = {}) {
    const pm = this.save.pendingMatch;
    if (!pm) return null;
    if (pm.type === 'cup' && pm.cup === 'domestic' && !pm.decider) pm.decider = singleLegDecider();
    const home = this.buildSide(pm.home, true, options);
    const away = this.buildSide(pm.away, false, options);
    return createMatch({
      home, away, rng: this.rng, competition: pm.competition, decider:pm.decider, neutral:!!pm.neutral,
      keyMoments: getSettings().keyMoments !== false,
    });
  }

  /**
   * Resolve the user's pending fixture without opening Matchday.
   *
   * This deliberately runs the very same minute-by-minute engine as Tactical
   * View and Sim to End. Date jumps can therefore cross fixtures without
   * replacing them with a cheaper score generator or losing player minutes,
   * form, injuries, suspensions and development credit.
   */
  instantSimPendingMatch() {
    if (!this.save.pendingMatch) return null;
    const match = this.createUserMatch({autoSub:true});
    if (!match) return null;
    const result = match.runToEnd();
    this.finishUserMatch(result);
    return result;
  }

  /** Record a finished match: table, player stats, finances, news. */
  commitResult(res, meta = {}) {
    const s = this.save;
    const me = s.manager.clubId;
    const isMine = res.homeId === me || res.awayId === me;

    if (meta.type === 'league' || res.competition === this.league.name) {
      applyResult(s.table, res);
    }
    if (meta.type === 'cup' && meta.cup) {
      const cup=s.cups[meta.cup];
      if (cup.round<0) recordQualifier(cup,res);
      else if (cup.europe) recordEuropeanResult(cup,res); else recordCupResult(cup,res);
    }

    // Man of the match: the engine picks one every game and nothing used to
    // record it, so the number sat at zero for every player forever.
    if (res.motm && s.states[res.motm.id]) {
      credit(s.states[res.motm.id].season, res.competition, 'motm');
    }

    // Player state, but only for squads we actually track.
    for (const side of ['home', 'away']) {
      const clubId = side === 'home' ? res.homeId : res.awayId;
      if (!this.isTracked(clubId)) continue;
      // A clean sheet belongs to the people who kept it, not to everyone who
      // happened to be on the pitch.
      const conceded = side === 'home' ? res.awayGoals : res.homeGoals;
      for (const line of res.players[side]) {
        const ps = s.states[line.id];
        if (!ps) continue;
        applyMatchToPlayer(ps, line, this.rng, res.competition);
        if (clubId === me && meta.type !== 'friendly') creditAppearance(this,ps,line,res.competition);
        if (ps.appearanceClause && clubId === (ps.appearanceClause.payer ?? me) && line.minutes && meta.type !== 'friendly') {
          const clause = ps.appearanceClause;
          if (--clause.remaining <= 0) {
            s.clubs[clubId].budget -= clause.amount;
            if (s.clubs[clause.club]) s.clubs[clause.club].budget += clause.amount;
            const ledger = clubId === me ? s.finance : s.offices?.[clubId]?.finance;
            ledger?.spend.push({season:s.seasonNo, day:s.day, kind:'appearance bonus', amount:clause.amount, playerId:ps.id});
            delete ps.appearanceClause;
            if(clubId===me) this.post('transfer','Appearance clause triggered',this.base(ps.id).name+' reached ten competitive appearances since signing.');
          }
        }
        if (conceded === 0 && line.minutes >= 60) {
          const pos = line.slot || this.base(line.id)?.pos;
          if (pos && (pos === 'GK' || /^(CB|LB|RB|LWB|RWB)$/.test(pos))) {
            credit(ps.season, res.competition, 'cleanSheets');
          }
        }
        if (line.injured && line.injuryDays > 0 && clubId === me) {
          const b = this.base(line.id);
          this.post('injury', `${b?.name} forced off`,
            `${b?.name} limped out of the game and faces around ${line.injuryDays} days out.`);
        }
      }
      // Anyone not involved loses a touch of sharpness.
      for (const id of s.rosters[clubId] || []) {
        if (!res.players[side].some((l) => l.id === id)) {
          const ps = s.states[id];
          if (ps && !ps.injury) ps.sharpness = clamp(ps.sharpness - 0.012, 0.1, 1);
        }
      }
      // Suspensions are served by not being picked, so tick them on matchdays.
      for (const id of s.rosters[clubId] || []) {
        const ps = s.states[id];
        if (ps && ps.bannedMatches > 0 && !res.players[side].some((l) => l.id === id)) {
          ps.bannedMatches--;
        }
      }
    }

    s.results.push({
      type: meta.type, day: s.day, homeId: res.homeId, awayId: res.awayId,
      hg: res.homeGoals, ag: res.awayGoals,
      competition: res.competition,
      scorers: res.scorers,
      mine: isMine,
      motm: res.motm,
      stats: isMine ? res.stats : undefined,
      // A knockout tie level after 90 goes to extra time and then penalties.
      // The score stays the score; these say how the tie was settled.
      ...(res.extraTime ? { extraTime: true } : {}),
      ...(res.shootout ? { shootout: res.shootout, penWinner: res.penWinner } : {}),
    });


    if (isMine) {
      const mineHome = res.homeId === me;
      const my = mineHome ? res.homeGoals : res.awayGoals;
      const theirs = mineHome ? res.awayGoals : res.homeGoals;
      const opp = this.data.clubById.get(mineHome ? res.awayId : res.homeId);
      const rec = s.manager.record;
      if (meta.type !== 'friendly') {
        const derby = rivalry(this.club.name,opp?.name);
        const records = s.clubRecords ||= {};
        const summary = {season:this.seasonLabel,day:s.day,opponent:opp?.name,scored:my,conceded:theirs};
        if (my > theirs && (!records.biggestWin || my-theirs > records.biggestWin.scored-records.biggestWin.conceded)) records.biggestWin = summary;
        if (derby) (records.derbies ||= []).push({...summary,derby});
      }
      rec.p++;
      if (my > theirs) rec.w++; else if (my === theirs) rec.d++; else rec.l++;

      const cs = s.clubs[me];
      const swing = meta.type === 'friendly' ? 0 : my > theirs ? 0.035 : my === theirs ? -0.004 : -0.03;
      cs.boardConfidence = clamp(cs.boardConfidence + swing, 0, 1);
      cs.fanConfidence = clamp(cs.fanConfidence + swing * 1.5, 0, 1);
      cs.balance += Math.round(this.club.capacity * (mineHome && !meta.neutral ? 42 : 0));

      // A shootout is a draw in the score but settles the tie, so the message
      // leads with who went through rather than calling it a draw.
      const f = resultFor(s.results.at(-1), me);
      const where = `${meta.neutral ? 'against' : mineHome ? 'at home to' : 'away at'} ${opp?.name}`;
      const aet = f.aet ? ' after extra time' : '';
      const verb = my > theirs ? 'beat' : my === theirs ? 'drew with' : 'lost to';
      const headline = f.pens
        ? `${my}–${theirs}, ${f.pens} ${f.shootout[0]}–${f.shootout[1]} on penalties ${where}`
        : `${my}–${theirs} ${my > theirs ? 'win' : my === theirs ? 'draw' : 'defeat'}${aet} ${where}`;
      const settled = f.pens
        ? ` and ${f.pens === 'won' ? 'went through' : 'went out'} ${f.shootout[0]}–${f.shootout[1]} on penalties`
        : '';
      this.post('result', headline,
        `${this.club.name} ${verb} ${opp?.name} ${my}–${theirs}${aet} in ${theName(res.competition)}${settled}.`
        + (res.motm ? ` ${this.base(res.motm.id)?.name} was the standout with a `
            + `${res.motm.rating.toFixed(1)} rating.` : ''));
    }
  }

  /** Called by the matchday screen once the user's game has finished. */
  finishUserMatch(res) {
    const pm = this.save.pendingMatch;
    if (!pm || pm.home !== res.homeId || pm.away !== res.awayId) return;
    this.save.pendingMatch = null;
    // Stand-ins were for this match only: the manager's own side comes back.
    this.restoreSelection();
    const side = pm.home === this.club.id ? 'home' : 'away';
    const confidence = this.myClubState().boardConfidence, fans=this.myClubState().fanConfidence;
    this.save.lastMatchReport = { season:this.seasonLabel, day:this.day, type:pm.type, ...(pm.cup ? {cup:pm.cup} : {}), ...(pm.report ? {report:pm.report,venue:pm.venue} : {}), ...(pm.neutral ? {neutral:true,finalGround:this.save.cups[pm.cup]?.finalGround} : {}), ...(pm.decider ? {decider:pm.decider} : {}), ...res };
    this.commitResult(res, pm);
    if (pm.simultaneousRound) this.finishLeagueRound(pm.round);
    if (pm.decider) {
      const tie = this.save.cups[pm.cup].ties.find(t => t.home===pm.home && t.away===pm.away);
      this.save.lastMatchReport.qualifier = this.data.clubById.get(tie.winner).name;
    }
    const lines = res.players[pm.home === this.club.id ? 'home' : 'away'];
    assessPromises(this, lines, true);
    assessBoard(this, res, pm.type);
    if (pm?.type === 'cup') this.finishCupRound(pm.cup);
    this.checkBoard();
    const history=(this.save.confidenceHistory || []).filter(row=>row.season===this.seasonLabel);
    history.push({season:this.seasonLabel,day:this.day,board:Math.round(this.myClubState().boardConfidence*100),fans:Math.round(this.myClubState().fanConfidence*100)});
    this.save.confidenceHistory=history;
    this.save.lastMatchReport.aftermath = {
      fanChange:Math.round((this.myClubState().fanConfidence-fans)*100),
      formation:this.save.tactics.formation, mentality:this.save.tactics.mentality,
      boardChange:Math.round((this.myClubState().boardConfidence-confidence)*100),
      injuries:res.players[side].filter((p) => p.injuryDays > 0).map((p) => this.base(p.id)?.name+' · '+p.injuryDays+' days'),
      tired:this.mySquad().filter((p) => p.live.fitness < .72).map((p) => p.name),
    };
    this.save.rngState = this.rng.state();
  }

  /* ---------------------------------------------------------- the board */

  checkBoard() {
    const s = this.save;
    const cs = s.clubs[s.manager.clubId];
    const played = s.table[s.manager.clubId]?.p ?? 0;
    if (played < 6) return;

    if (cs.boardConfidence < 0.12 && !s.sacked) {
      s.sacked = true;
      this.post('board', 'The board have lost patience',
        'After a run of results the board have decided to terminate your contract. '
        + 'Smaller clubs in the division are already asking about you.');
    } else if (cs.boardConfidence < 0.28 && !s.warned) {
      s.warned = true;
      s.boardWarningDay = {season:s.seasonNo,day:s.day};
      this.post('board', 'The board want improvement',
        'Results are not where the board expected. They have asked for a significant '
        + 'upturn over the coming weeks.');
    } else if (cs.boardConfidence > 0.5) {
      s.warned = false;
    }
  }

  /* ----------------------------------------------------------- transfers */

  /**
   * Live state for a player, inventing it if he is outside the tracked division.
   *
   * initPlayerState is deterministic (everything comes from the player's id), so
   * the provisional state is identical to the one adoptPlayer would store. That is
   * what keeps the price the scouting screen quotes and the price a bid is judged
   * against the same number.
   */
  effectiveState(playerId) {
    const existing = this.state(playerId);
    if (existing) return existing;
    const b = this.base(playerId);
    return b ? initPlayerState(b, this.rng) : null;
  }

  /** The context a selling club prices a player in. */
  sellContext(playerId, buyerClubId) {
    const ps = this.effectiveState(playerId);
    if (!ps || !ps.clubId) return null;
    const sellerSquad = this.roster(ps.clubId);
    const idx = sellerSquad.findIndex((p) => p.id === playerId);
    const rank = sellerSquad.length && idx >= 0
      ? 1 - idx / sellerSquad.length : 0.5;
    const seller = this.data.clubById.get(ps.clubId);
    const buyer = this.data.clubById.get(buyerClubId);
    return {
      squadRank: clamp(rank, 0, 1),
      sameLeague: seller?.league === buyer?.league,
      sellerRep: seller?.rep ?? 50,
      sellerName: seller?.name,
    };
  }

  /** Price the AI club would want for one of its players, in context. */
  priceFor(playerId, buyerClubId) {
    const b = this.base(playerId);
    const ps = this.effectiveState(playerId);
    if (!b || !ps) return 0;
    return askingPrice(ps, b, this.sellContext(playerId, buyerClubId) || {});
  }

  /** True when the selling club would rather keep him at almost any price. */
  notForSale(playerId) {
    const ps = this.effectiveState(playerId);
    if (!ps) return false;
    return isUntouchable(ps, this.sellContext(playerId, this.save.manager.clubId) || {});
  }

  /** Open a negotiation for a target. */
  /* ------------------------------------------------------------- loans */

  loanVerdict(playerId, offer) { return evaluateLoan(this, playerId, offer); }
  loanIn(playerId, offer) { return takeLoan(this, playerId, offer); }
  buyLoan(playerId) { return buyLoanee(this, playerId); }
  loanedOut() { return loanedOut(this); }

  /* ----------------------------------------------------------- academy */

  academy() { return academy(this); }
  academySquad() { return academySquad(this); }
  promoteYouth(id) { return promoteYouth(this, id); }
  releaseYouth(id) { return releaseYouth(this, id); }
  sendScout(region) { return sendScout(this, region); }
  recallScout(region) { recallScout(this, region); }
  upgradeAcademy(which) { return upgradeAcademy(this, which); }
  potentialRange(ps) { return potentialRange(ps); }
  acceptLoanOut(offerId) { return acceptLoanOut(this, offerId); }
  rejectLoanOut(offerId) { rejectLoanOut(this, offerId); }
  recallLoan(playerId) { return recallLoan(this, playerId); }

  /* --------------------------------------------------------- contracts */

  renewalInfo(playerId) { return renewalTerms(this, playerId); }
  previewRenew(playerId, terms) { return previewRenewal(this, playerId, terms); }
  renewContract(playerId, terms) { return offerRenewal(this, playerId, terms); }

  /* ------------------------------------------------- bids for your own */

  counterBid(offerId, askFee) { return counterIncoming(this, offerId, askFee); }
  listPlayer(playerId, listed, forLoan = false) {
    setListed(this, playerId, listed, forLoan);
  }

  /**
   * What a player costs your wage bill this week.
   *
   * A loanee here costs only the share you agreed to cover. A player of yours
   * out on loan still costs you whatever the borrowing club did not take on —
   * which is the point of negotiating the share, and why he has to stay in the
   * bill rather than vanish from it when he leaves.
   */
  weeklyWage(playerId) {
    const ps = this.state(playerId);
    if (!ps) return 0;
    if (!ps.loan) return ps.contract.wage;
    const { borrower, parent } = loanWageSplit(ps);
    return ps.loan.parentClubId === this.save.manager.clubId
      ? parent      // we kept the rest
      : borrower;   // we pay our share
  }

  registrationRoom(wage, extraPlayers = 1) {
    const future = Object.values(this.save.states).filter((p) => p.futureMove);
    if (extraPlayers > 0 && this.mySquad().length + future.length + extraPlayers > 32) return 'The squad is full, including booked arrivals.';
    const reserved = future.reduce((sum,p) => sum + p.futureMove.terms.wage, 0);
    if (this.wageBill() + reserved + wage > this.myClubState().wageBudget * 1.25) return 'There is insufficient wage budget, including booked arrivals.';
    return null;
  }

  /** Squad wages plus what we still pay for players out on loan. */
  wageBill() {
    const own = this.mySquad().reduce((a, p) => a + this.weeklyWage(p.id), 0);
    return own + this.loanedOut().reduce((a, l) => a + l.retained, 0);
  }

  /** Open or resume talks and put a structured offer to the selling club. */
  negotiate(playerId, offer) {
    openTalks(this, playerId);
    return makeOffer(this, playerId, offer);
  }

  /** What his representatives would make of a contract, without committing. */
  previewTerms(playerId, terms) {
    return readTerms(this, playerId, terms);
  }

  negotiationFor(playerId) {
    return findNegotiation(this, playerId);
  }

  bidFor(playerId, { fee, addOns = 0, instalments = 1 }) {
    const b = this.base(playerId);
    const ps = this.state(playerId) || this.adoptPlayer(playerId);
    const seller = this.data.clubById.get(ps.clubId);

    const ctx = this.sellContext(playerId, this.save.manager.clubId) || {};
    const ask = this.priceFor(playerId, this.save.manager.clubId);
    const verdict = evaluateBid({ fee, addOns }, ps, b, { ...ctx, ask });

    let neg = this.save.negotiations.find((n) => n.playerId === playerId);
    if (!neg) {
      neg = { playerId, stage: 'club', rounds: 0, fee, addOns, instalments };
      this.save.negotiations.push(neg);
    }
    neg.rounds++;
    neg.fee = fee;
    neg.addOns = addOns;
    neg.lastAsk = verdict.fee;
    neg.message = verdict.message;

    if (verdict.verdict === 'accept') {
      neg.stage = 'player';
      neg.agreedFee = fee;
      neg.demand = contractDemand(ps, b, this.club, { sellerRep: seller?.rep ?? 50 });
    } else if (verdict.verdict === 'reject' && neg.rounds >= 3) {
      neg.stage = 'dead';
    }
    return { ...verdict, negotiation: neg };
  }

  /** Offer personal terms once the clubs have agreed. */
  offerTerms(playerId, terms) {
    const neg = this.save.negotiations.find((n) => n.playerId === playerId);
    if (!neg || neg.stage !== 'player') return { ok: false, message: 'No agreement is in place.' };

    const b = this.base(playerId);
    const ps = this.state(playerId);
    if (!ps || !Number.isFinite(terms.wage) || terms.wage <= 0 || !Number.isInteger(terms.years) || terms.years < 1 || terms.years > 8 ||
        [terms.signOn, terms.agentFee].some((n) => n != null && (!Number.isFinite(n) || n < 0))) {
      return {ok:false, message:'Enter valid wages, fees and contract length.'};
    }
    const initial = Math.round(neg.agreedFee / (neg.agreed?.instalments || 1)) + (terms.signOn || 0) + (terms.agentFee || 0);
    if (ps.loan || ps.futureMove || ps.clubId === this.club.id || (neg.owner && ps.clubId !== neg.owner) || !this.transferWindow()) {
      return {ok:false,message:'The player or window is no longer available.'};
    }
    const room = this.registrationRoom(terms.wage);
    if (room || initial > this.myClubState().budget) return {ok:false,message:room || 'Insufficient transfer budget.'};
    const res = readTerms(this,playerId,terms);

    neg.attempts = (neg.attempts || 0) + 1;
    // The roll is fixed per attempt so the answer can't be re-rolled by retrying.
    const roll = this.rng();
    neg.log = neg.log || [];
    neg.log.push({ day: this.save.day, who: 'you',
      text: `You offered ${Math.round(terms.wage / 1000)}k a week over ${terms.years} years.` });

    if (roll < res.probability) {
      // The agreed structure travels with the contract: instalments and any
      // sell-on were part of what the selling club said yes to.
      const contract = { ...neg.agreed, ...terms };
      if (contract.arrival === 'next') {
        ps.futureMove = {from:ps.clubId, fee:neg.agreedFee, terms:contract, ...safeArrival(this)};
        this.myClubState().budget -= initial;
        ps.futureMove.reserved = initial;
      } else this.completeTransfer(playerId, neg.agreedFee, contract);
      neg.stage = 'done';
      const msg = `${b.name} has agreed terms and will join ${this.club.name}.`;
      neg.log.push({ day: this.save.day, who: 'them', text: msg });
      return { ok: true, message: msg };
    }
    if (neg.attempts >= 3) neg.stage = 'dead';
    const why = res.reasons[0] || 'he is not convinced by the move';
    neg.log.push({ day: this.save.day, who: 'them',
      text: neg.stage === 'dead'
        ? `${b.name} has ended the discussions.`
        : `Turned down — ${why}.` });
    return {
      ok: false,
      message: `${b.name} has turned the offer down — ${why}.`,
      reasons: res.reasons,
      demand: neg.demand,
    };
  }

  /** Move a player in, settle the money, update both squads. */
  completeTransfer(playerId, fee, terms) {
    const s = this.save;
    const ps = this.state(playerId) || this.adoptPlayer(playerId);
    const fromId = ps.clubId;
    const toId = s.manager.clubId;

    if (fromId === toId) return;

    this.movePlayer(playerId, toId);
    ps.contract = { wage: terms.wage, years: terms.years, release: terms.release || 0 };
    ps.listed = false;
    ps.unhappy = null;
    ps.morale = clamp(ps.morale + 0.12, 0, 1);
    ps.squadRole = ({star:'crucial', prospect:'sporadic'})[terms.role] || terms.role || 'rotation';
    if (terms.addOns) ps.appearanceClause = {club:fromId, payer:toId, amount:terms.addOns, remaining:10};
    if (terms.buyBack) ps.buyBack = {club:fromId, fee:Math.round(fee * 1.5), until:s.seasonNo + 2};

    // Paying over several years only charges this season's instalment now; the
    // rest is booked against future budgets, which is the whole point of
    // agreeing to it and the reason it is not free money.
    const parts = Math.max(1, Math.round(terms.instalments || 1));
    const now = Math.round(fee / parts);
    const extras = (terms.signOn || 0) + (terms.agentFee || 0);
    s.clubs[toId].budget -= now + extras;
    if (s.clubs[fromId]) s.clubs[fromId].budget += now;
    if (extras) s.finance.spend.push({ season: s.seasonNo, day: s.day,kind:'signing fees',amount:extras,playerId});
    s.finance.spend.push({ season: s.seasonNo, day: s.day, kind: 'transfer', amount: now, playerId });
    if (parts > 1) {
      s.finance.obligations = s.finance.obligations || [];
      for (let i = 1; i < parts; i++) {
        s.finance.obligations.push({
          season: s.seasonNo + i, amount: i === parts - 1 ? fee - now * i : now, creditor:fromId, playerId,
          note: `${this.base(playerId)?.name || 'Transfer'} instalment ${i + 1} of ${parts}`,
        });
      }
    }
    if (terms.sellOn) {
      ps.sellOn = { pct: terms.sellOn, clubId: fromId };
    }

    if (terms.loanBack) {
      this.movePlayer(playerId,fromId);
      ps.loan = {parentClubId:toId,wageShare:1,untilSeason:s.seasonNo,buyOption:0};
      ps.loanWage = ps.contract.wage;
    }
    transferMoment(this,+playerId,fromId,toId,fee,terms.loanBack ? 'Loan-back' : 'Permanent transfer',terms.years);
    const b = this.base(playerId);
    this.post('transfer', `Signed: ${b?.name}`,
      `${b?.name} (${ps.ovr} rated, ${ps.age}) joins from `
      + `${this.data.clubById.get(fromId)?.name || 'his club'} for `
      + `${fee === 0 ? 'nothing' : '€' + (fee / 1e6).toFixed(1) + 'm'}, on `
      + `€${Math.round(terms.wage / 1000)}k a week for ${terms.years} years.`);
  }

  processArrivals() {
    for (const ps of Object.values(this.save.states)) {
      const move = ps.futureMove;
      if (!move || move.season !== this.save.seasonNo || move.day > this.day) continue;
      this.myClubState().budget += move.reserved;
      delete ps.futureMove;
      if (ps.clubId === move.from) this.completeTransfer(ps.id,move.fee,move.terms);
    }
  }

  saleBidLimit(off) {
    return (off.reservedFee || 0) + Math.max(0, Math.floor(this.save.clubs[off.fromClubId]?.budget || 0));
  }

  /** Reserve only the extra money needed when a club improves its bid. */
  fundSaleBid(off, fee) {
    const buyer = this.save.clubs[off.fromClubId];
    if (!buyer || !Number.isSafeInteger(fee) || fee < 0 || fee > this.saleBidLimit(off)) return false;
    buyer.budget -= fee - (off.reservedFee || 0);
    off.reservedFee = off.fee = fee;
    return true;
  }

  restoreSaleOffers() {
    const s = this.save;
    s.offersIn ||= [];
    for (const off of s.offersIn) {
      const player = this.state(off.playerId);
      if (off.expiresDay < s.day || !player || player.clubId !== s.manager.clubId || player.loan || player.futureMove) {
        this.rejectOffer(off.id);
        continue;
      }
      if (off.reservedFee === off.fee && off.fee >= 0) continue;
      // Older saves recorded prices without reserving funds. Confirm what the buyer can
      // actually pay before showing the offer in Recruitment or the Inbox.
      const previous = off.fee;
      const funded = Math.min(previous, this.saleBidLimit(off));
      if ((funded > 0 || previous === 0) && this.fundSaleBid(off, funded)) {
        if (off.fee !== previous) off.previousFee = previous;
      } else {
        this.rejectOffer(off.id);
        const note = 'The buyer withdrew because it could not fund the bid.';
        const mail = s.inbox.find(m => m.action?.kind === 'sale' && m.action.offer === off.id);
        if (mail) { mail.body += ' ' + note; mail.read = false; }
        else this.post('transfer', 'Offer withdrawn for ' + this.base(off.playerId)?.name, note);
      }
    }
  }

  /** Sell one of yours in response to an offer. */
  acceptOffer(offerId) {
    const s = this.save;
    const off = s.offersIn.find((o) => o.id === offerId);
    if (!off || off.expiresDay < s.day) return false;
    const ps = this.state(off.playerId);
    const b = this.base(off.playerId);
    if (!ps || ps.clubId !== this.club.id || ps.loan || ps.futureMove) return false;
    if (!this.fundSaleBid(off, off.fee)) return false;
    // Consume this deposit. Moving the player releases any competing deposits.
    s.offersIn = s.offersIn.filter(o => o !== off);
    const cut = Math.round(off.fee * (ps.sellOn?.pct || 0) / 100);
    if (cut && s.clubs[ps.sellOn.clubId]) s.clubs[ps.sellOn.clubId].budget += cut;
    if (cut) s.finance.spend.push({ season: s.seasonNo, day: s.day,kind:'sell-on',amount:cut,playerId:off.playerId});
    ps.sellOn = null; ps.appearanceClause = null; ps.buyBack = null;
    s.clubs[s.manager.clubId].budget += off.fee - cut;
    s.finance.income.push({ season: s.seasonNo, day: s.day, kind: 'transfer', amount: off.fee, playerId: off.playerId });

    this.movePlayer(off.playerId, off.fromClubId);
    transferMoment(this,off.playerId,s.manager.clubId,off.fromClubId,off.fee,'Permanent transfer');

    this.post('transfer', `Sold: ${b?.name}`,
      `${b?.name} has joined ${this.data.clubById.get(off.fromClubId)?.name} for `
      + `€${(off.fee / 1e6).toFixed(1)}m.`);
    return true;
  }

  rejectOffer(offerId) {
    const s = this.save;
    const off = s.offersIn.find(o => o.id === offerId);
    if (!off) return;
    if (off.reservedFee && s.clubs[off.fromClubId]) s.clubs[off.fromClubId].budget += off.reservedFee;
    s.offersIn = s.offersIn.filter(o => o !== off);
  }

  /**
   * The single way a player changes club.
   *
   * It removes him from every roster before adding him to the new one. Doing it
   * any other way is how a player ends up on two squad lists at once — which is
   * silent until he is developed, paid and picked twice.
   */
  movePlayer(playerId, toClubId) {
    const s = this.save;
    const id = +playerId;
    for (const off of s.offersIn) if (off.playerId === id) this.rejectOffer(off.id);
    s.loanOffersIn = (s.loanOffersIn || []).filter(off => off.playerId !== id);
    for (const cid in s.rosters) {
      const roster = s.rosters[cid];
      const at = roster.indexOf(id);
      if (at >= 0) roster.splice(at, 1);
    }
    const ps = s.states[id];
    if (ps) ps.clubId = toClubId;
    if (toClubId) {
      if (!s.rosters[toClubId]) s.rosters[toClubId] = [];
      if (!s.rosters[toClubId].includes(id)) s.rosters[toClubId].push(id);
    }
  }

  /** Create live state for a player from outside the tracked division. */
  adoptPlayer(playerId) {
    const b = this.base(playerId);
    const ps = initPlayerState(b, this.rng);
    this.save.states[playerId] = ps;
    return ps;
  }

  expireOffers() {
    const d = this.save.day;
    for (const off of this.save.offersIn) if (off.expiresDay < d) this.rejectOffer(off.id);
    this.save.loanOffersIn = (this.save.loanOffersIn || []).filter((o) => o.expiresDay >= d);
  }

  marketTick() {
    const s = this.save;
    if (s.day % 3 !== 0) return;

    // Offers for the user's players.
    const rivals = s.leagueClubs
      .filter((c) => c !== s.manager.clubId)
      .map((c) => this.data.clubById.get(c))
      .filter(Boolean);
    for (const p of this.mySquad()) {
      const right = p.live.buyBack, buyer = right && s.clubs[right.club];
      if (!right || right.until < s.seasonNo || p.live.loan || !buyer || buyer.budget < right.fee || p.value < right.fee * 1.15) continue;
      buyer.budget -= right.fee; this.myClubState().budget += right.fee;
      s.finance.income.push({ season: s.seasonNo, day: s.day,kind:'buy-back',amount:right.fee,playerId:p.id});
      this.movePlayer(p.id,right.club); delete p.live.buyBack; delete p.live.appearanceClause;
      transferMoment(this,p.id,s.manager.clubId,right.club,right.fee,'Buy-back clause');
      this.post('transfer','Buy-back clause exercised',p.name+' has returned to '+this.data.clubById.get(right.club).name+'.');
    }
    const pending = new Set(s.offersIn.map(o => o.playerId));
    const offers = generateIncomingOffers({
      mySquad: this.mySquad().filter(p => !pending.has(p.id)), states: s.states, rivals,
      clubs: s.clubs, day: s.day,
    }, this.rng);
    for (const o of offers) {
      if (!this.fundSaleBid(o, o.fee)) continue;
      s.offersIn.push(o);
      const b = this.base(o.playerId);
      this.post('transfer', `Offer received for ${b?.name}`,
        `${this.data.clubById.get(o.fromClubId)?.name} have bid `
        + `€${(o.fee / 1e6).toFixed(1)}m for ${b?.name}. Their valuation is some way `
        + `${o.fee >= o.ask ? 'above' : 'below'} ours.`, {kind:'sale', offer:o.id});
    }

    // Clubs coming in for players of ours who are not getting a game.
    for (const o of generateLoanOffers(this, this.rng)) {
      s.loanOffersIn.push(o);
      const b = this.base(o.playerId);
      this.post('transfer', `Loan enquiry for ${b?.name}`,
        `${this.data.clubById.get(o.fromClubId)?.name} would take ${b?.name} on loan `
        + `for the rest of the season, covering ${Math.round(o.wageShare * 100)}% `
        + 'of his wages.', {kind:'loan', offer:o.id});
    }

    // AI clubs trade among themselves.
    if (s.day % 9 === 0) this.aiMarketRound();
  }

  aiMarketRound() {
    const s = this.save;
    const movedThisRound = new Set();
    const pool = [];
    for (const cid of s.leagueClubs) {
      if (cid === s.manager.clubId) continue;
      pool.push(...this.roster(cid));
    }

    for (const cid of shuffle(this.rng, s.leagueClubs)) {
      if (cid === s.manager.clubId) continue;
      const cs = s.clubs[cid];
      const club = this.data.clubById.get(cid);
      const squad = this.roster(cid);
      if (squad.length >= 30) continue;
      // A club already in the red does not add to its wage bill. Fees come out
      // of the transfer budget, but every signing's wages come out of cash.
      if (cs.balance < 0) continue;

      const slots = formationOf(cs.formation).slots.map((x) => x[0]);
      const moves = aiTransferPass({
        club, squad, states: s.states, candidates: pool, budget: cs.budget,
        needs: squadNeeds(squad, slots),
      }, this.rng);

      for (const mv of moves) {
        const ps = s.states[mv.playerId];
        if (!ps || ps.clubId === s.manager.clubId) continue;   // never take ours silently
        if (ps.futureMove || ps.loan || movedThisRound.has(mv.playerId)) continue;

        // The candidate pool is built once per round, so mv.from can already be
        // stale by the time this move is applied. The live state is the truth.
        const fromId = ps.clubId;
        if (!fromId || fromId === mv.to) continue;
        const fromRoster = s.rosters[fromId];
        if (!fromRoster || fromRoster.length <= 18) continue;

        this.movePlayer(mv.playerId, mv.to);
        movedThisRound.add(mv.playerId);
        // A move earns a rise, but only up to what the buying club pays its top
        // earners (15% of its wage bill) or the wage he is already on. A flat
        // 20% rise per move compounded: a keeper passed around the AI market
        // reached €45m a week and sank a club €740m into debt in five seasons.
        ps.contract.wage = Math.min(mv.wage,
          Math.max(ps.contract.wage, Math.round((club?.wageBill || 0) * 0.15 / 500) * 500));
        delete ps.contract.wageOrigin;
        cs.budget -= mv.fee;
        if (s.clubs[fromId]) s.clubs[fromId].budget += mv.fee;

        const b = this.base(mv.playerId);
        if (b && ps.ovr >= 76) {
          this.marketNews(
            `${this.data.clubById.get(mv.to)?.name} have signed ${b.name} from `
            + `${this.data.clubById.get(fromId)?.name} for €${(mv.fee / 1e6).toFixed(1)}m.`);
        }
      }
    }
  }

  /* ---------------------------------------------------------- selection */

  /**
   * Make the saved selection legal while changing as little as possible: every
   * starter who can play keeps his place, and only an empty, unavailable,
   * departed or duplicated slot is refilled, from the bench first and then the
   * reserves, by who fits that slot best. The bench keeps its order; players
   * who cannot play leave it, and it is topped up from the reserves.
   * Returns the number of starting places that changed.
   */
  repairSelection() {
    const t = this.save.tactics, me = this.save.manager.clubId;
    const squad = this.mySquad();
    const byId = new Map(squad.map((p) => [p.id, p]));
    const ok = (id) => { const p = byId.get(id); return p && p.clubId === me && p.available !== false; };
    if (!t.formation || !t.lineup?.length) { this.autoSelect(); return 11; }
    const slots = shapeOf(t), seen = new Set();
    const lineup = slots.map((_, i) => {
      const id = t.lineup[i];
      if (id == null || !ok(id) || seen.has(id)) return null;
      seen.add(id); return id;
    });
    const bench = (t.bench || []).filter((id) => ok(id) && !seen.has(id));
    const reserves = squad.filter((p) => ok(p.id) && !seen.has(p.id) && !bench.includes(p.id)).map((p) => p.id);
    let changed = 0;
    lineup.forEach((id, i) => {
      if (id != null) return;
      const slot = slots[i][0];
      const best = (pool) => pool.reduce((a, x) => {
        const p = byId.get(x), v = fitRating(p, slot) * (p.condition ?? 1);
        return !a || v > a.v ? { x, v } : a;
      }, null);
      const pick = best(bench) || best(reserves);
      if (!pick) return;
      lineup[i] = pick.x; changed++;
      const from = bench.includes(pick.x) ? bench : reserves;
      from.splice(from.indexOf(pick.x), 1);
    });
    t.lineup = lineup;
    // Top the bench back up from the reserves: a keeper first if there is none.
    const size = 7;
    while (bench.length < size && reserves.length) {
      const needKeeper = !bench.some((id) => byId.get(id).pos === 'GK');
      const keeper = needKeeper && reserves.find((id) => byId.get(id).pos === 'GK');
      const next = keeper || reserves.slice().sort((a, b) => byId.get(b).ovr - byId.get(a).ovr)[0];
      bench.push(next); reserves.splice(reserves.indexOf(next), 1);
    }
    t.bench = bench.slice(0, size);
    return changed;
  }

  /**
   * Cover unavailable starters for the coming match only. The manager's own
   * selection is kept aside and put back when the match is over, so an injured
   * first-choice player walks back into the side the moment he is fit, and the
   * stand-in never quietly becomes the new first choice.
   */
  coverForMatch() {
    if (!this.lineupIssues().some((i) => i.kind === 'bad')) return 0;
    const t = this.save.tactics;
    if (!this.save.selectionRestore) this.save.selectionRestore = { lineup: [...t.lineup], bench: [...(t.bench || [])] };
    return this.repairSelection();
  }

  /** Put back the selection coverForMatch set aside. */
  restoreSelection() {
    const keep = this.save.selectionRestore;
    if (!keep) return;
    const t = this.save.tactics;
    if (keep.lineup.length === shapeOf(t).length) { t.lineup = keep.lineup; t.bench = keep.bench; }
    delete this.save.selectionRestore;
  }

  autoSelect() {
    delete this.save.selectionRestore;
    const squad = this.mySquad().filter((p) => p.available !== false);
    const t = this.save.tactics;
    if (!t.formation) t.formation = bestFormationFor(squad);
    t.lineup = autoPickXI(squad, t.formation, shapeOf(t));
    t.bench = autoPickBench(squad, t.lineup);
    if (!this.save.rosters[this.club.id].includes(t.captain)) {
      const cap = squad.slice().sort((a, b) =>
        (b.ovr + (b.live?.age ?? b.age)) - (a.ovr + (a.live?.age ?? a.age)))[0];
      t.captain = cap?.id ?? null;
    }
    if (!t.penalties) {
      const pk = squad.filter((p) => p.pos !== 'GK')
        .sort((a, b) => (b.penalties + b.composure) - (a.penalties + a.composure))[0];
      t.penalties = pk?.id ?? null;
    }
  }

  /** Is the selected XI legal and sensible? Drives the warnings on the tactics screen. */
  lineupIssues() {
    const t = this.save.tactics;
    const slots = shapeOf(t);
    const issues = [];
    const picked = t.lineup.filter(Boolean);
    if (picked.length < 11) issues.push({ kind: 'bad', text: `Only ${picked.length} players selected.` });

    const seen = new Set();
    for (const id of picked) {
      if (seen.has(id)) issues.push({ kind: 'bad', text: 'A player is selected twice.' });
      seen.add(id);
    }
    t.lineup.forEach((id, i) => {
      if (!id) return;
      const p = this.player(id);
      if (!p || p.clubId !== this.save.manager.clubId) { issues.push({ kind: 'bad', text: 'A selected player has left the club.' }); return; }
      if (!p.available) issues.push({ playerId:id,kind: 'bad', text: `${p.name} is unavailable.` });
      const slot = slots[i][0];
      const d = fitRating(p, slot) - p.ovr;
      if (d < -3) issues.push({ playerId:id,kind: 'warn', text: `${p.name} has a ${Math.abs(d)}-point position penalty at ${slot}.` });
      if (p.live.fitness < 0.72) issues.push({ playerId:id,kind: 'warn', text: `${p.name} is at ${Math.round(p.live.fitness*100)}% fitness.` });
    });
    return issues;
  }

  /* --------------------------------------------------------- season end */

  endSeason() {
    const s = this.save;
    const me = s.manager.clubId;
    if (s.seasonReview) return { seasonEnd: s.seasonReview };
    const pos = positionOf(s.table, me);
    const size = s.leagueClubs.length;
    let outcome = leagueOutcome(pos, size);
    s.nextEuropeAccess=nextAccess(this);
    const ticket=s.nextEuropeAccess.awards[me];
    const qualified=ticket && s.cups[ticket.cup];
    if (pos > 1 && qualified) outcome = {kind:'continental', label:qualified.name + (ticket.stage===4 ? ' direct entry' : ' qualifying')};
    else if (!qualified && ['continental','secondary'].includes(outcome.kind)) outcome = {kind:'midtable', label:'Top-half finish'};
    const prize = prizeMoney(pos, size, this.league.tier ?? 0.5);
    const obj = s.clubs[me].objective;
    const met = pos <= obj.position;

    // As in a FIFA-style career, prize money boosts the transfer budget. The
    // board resets that budget when the new season starts, so the prize is
    // held here and added on top of the new kitty then (see startNextSeason).
    s.clubs[me].prizeMoney = (s.clubs[me].prizeMoney || 0) + prize;
    s.clubs[me].boardConfidence = clamp(
      s.clubs[me].boardConfidence + (met ? 0.25 : -0.2), 0, 1);

    if (pos === 1) wonTrophy(this,this.league.name);
    if (qualified) recordMoment(this,'qualification',{title:qualified.name, detail:ticket.stage===4 ? 'League / group stage place secured' : 'Qualifying place secured'});

    s.history.push({
      clubId:me, season: this.seasonLabel, position: pos, size,
      pts: s.table[me].pts, w: s.table[me].w, d: s.table[me].d, l: s.table[me].l,
      gf: s.table[me].gf, ga: s.table[me].ga,
      cups: Object.values(s.cups).map((c) => ({
        name: c.name, won: c.winner === me,
      })),
    });

    this.post('board', `Season review — ${pos}${ordinalSuffix(pos)} place`,
      `${this.club.name} finished ${pos}${ordinalSuffix(pos)} in ${theName(this.league.name)} `
      + `on ${s.table[me].pts} points. ${outcome.label}. `
      + `${met ? 'The board are satisfied — you met the brief.'
              : 'The board expected better and have said so.'} `
      + `Prize money of €${(prize / 1e6).toFixed(1)}m will be added to next season's transfer budget.`);

    s.seasonReview = { position: pos, size, outcome, prize, met, history: s.history.at(-1) };
    return { seasonEnd: s.seasonReview };
  }

  jobOpenings() {
    const s=this.save;
    if (!s.seasonReview) return [];
    const ranked=[...s.leagueClubs].sort((a,b)=>this.data.clubById.get(b).rep-this.data.clubById.get(a).rep);
    const diff=DIFFICULTIES.find(d=>d.id===s.difficulty) || DIFFICULTIES[1];
    return standings(s.table).map((row,i)=>{
      const club=this.data.clubById.get(row.clubId);
      const target=boardObjective(ranked.indexOf(club.id)+1,ranked.length,diff).position;
      return {club,position:i+1,target};
    }).filter(x=>x.club.id!==s.manager.clubId && x.position>x.target);
  }

  /**
   * Clubs that would take a dismissed manager mid-season: the ones below his old
   * club's standing that are themselves short of their brief. A sacking used to
   * end the save outright, which is why long careers rarely survived a bad run.
   */
  rescueJobs() {
    const s=this.save;
    if (!s.sacked) return [];
    const mine=this.data.clubById.get(s.manager.clubId);
    const ranked=[...s.leagueClubs].sort((a,b)=>this.data.clubById.get(b).rep-this.data.clubById.get(a).rep);
    const diff=DIFFICULTIES.find(d=>d.id===s.difficulty) || DIFFICULTIES[1];
    const table=standings(s.table);
    const smaller=ranked.filter(id=>id!==mine.id && this.data.clubById.get(id).rep<mine.rep);
    return (smaller.length>=2 ? smaller : ranked.filter(id=>id!==mine.id))
      .map(id=>{
        const club=this.data.clubById.get(id), position=table.findIndex(r=>r.clubId===id)+1;
        const target=boardObjective(ranked.indexOf(id)+1,ranked.length,diff).position;
        return {club,position,target,gap:position-target};
      })
      .sort((a,b)=>b.gap-a.gap || b.club.rep-a.club.rep).slice(0,3);
  }

  takeRescueJob(id) {
    const s=this.save;
    if (!this.rescueJobs().some(x=>x.club.id===id)) return false;
    const from=this.club.name;
    this.changeOffice(id);
    const ranked=[...s.leagueClubs].sort((a,b)=>this.data.clubById.get(b).rep-this.data.clubById.get(a).rep);
    const diff=DIFFICULTIES.find(d=>d.id===s.difficulty) || DIFFICULTIES[1];
    const cs=s.clubs[id];
    cs.boardConfidence=0.6; s.warned=false; s.sacked=false;
    cs.objective=boardObjective(ranked.indexOf(id)+1,ranked.length,diff);
    this.autoSelect();
    registerShirts(this);
    recordMoment(this,'appointment');
    this.post('board',`Welcome to ${this.club.name}`,
      `After leaving ${from}, you take over with the season under way. The board's expectation: `
      + `${cs.objective.text}.`);
    return true;
  }

  takeJob(id) {
    if (!this.jobOpenings().some(x=>x.club.id===id)) return false;
    this.startNextSeason(id);
    return true;
  }

  changeOffice(id) {
    const s=this.save, m=s.manager, offices=s.offices ||= {};
    for (const off of s.offersIn) this.rejectOffer(off.id);
    for(const ps of Object.values(s.states)) {
      if(ps.appearanceClause) ps.appearanceClause.payer ??= m.clubId;
    }
    (m.spells ||= []).push({clubId:m.clubId,name:this.club.name,to:s.history.at(-1)?.season,record:{...m.record}});
    for(const entry of [...s.trophies,...s.history]) entry.clubId ??= m.clubId;
    offices[m.clubId]={academy:s.academy,finance:s.finance,tactics:s.tactics,clubRecords:s.clubRecords,recordSigning:s.recordSigning};
    const next=offices[id];
    s.academy=next?.academy || initAcademy();
    s.finance=next?.finance || {spend:[],income:[]};
    s.finance.seasonStart ??= s.finance.spend.length;
    s.tactics=next?.tactics || defaultTactics('4-2-3-1');
    s.clubRecords=next?.clubRecords; s.recordSigning=next?.recordSigning;
    delete offices[id];
    Object.assign(s,{offersIn:[],loanOffersIn:[],shortlist:[],scouting:[],promises:[],lastMatchReport:null,
      boardPledge:null,boardWarningDay:null,confidenceHistory:[],media:{},sacked:false,inbox:[]});
    m.clubId=id; m.joinedDay=s.day; m.record={p:0,w:0,d:0,l:0};
    this.rebuildIndexes();
    if(!next) runIntake(this,this.rng);
  }

  /** Roll into the next season: age everyone, reset stats, new fixtures. */
  startNextSeason(newClub = null) {
    const s = this.save;
    const rng = this.rng;
    s.europeAccess=s.nextEuropeAccess || nextAccess(this);
    delete s.nextEuropeAccess;
    s.seasonReview = null;
    s.lastTalk = null;
    s.negotiations = [];
    s.seasonNo++;
    s.finance.seasonStart = s.finance.spend.length;
    s.day = 0;
    s.warned = false;

    // Scouts revise every ceiling from the season just played, before it is wiped.
    const leagueMinutes = (s.leagueClubs.length - 1) * 2 * 90;
    const revised = [];
    for (const id in s.states) {
      const ps = s.states[id];
      if (!ps.clubId || !s.rosters[ps.clubId] || !ps.season) continue;
      const change = seasonPotentialReview(ps, leagueMinutes);
      if (change && ps.clubId === s.manager.clubId) revised.push([this.base(+id)?.name, change, ps.pot]);
    }
    if (revised.length) {
      revised.sort((a, b) => b[1] - a[1]);
      this.post('development', 'Scouts revise potential',
        revised.map(([n, c, p]) => `${n}: ${c > 0 ? '+' : ''}${c} → ceiling ${p}`).join('\n')
        + '\n\nCeilings follow minutes and form: young players who play well grow, '
        + 'senior players left on the bench fade.');
    }

    // The natural-position cover each AI club goes into the summer with. Renewals
    // and retirements below both read it, so a club cannot let its last
    // goalkeepers walk out of the door in the same June.
    const cover = this.squadCover();

    for (const id in s.states) {
      const ps = s.states[id];
      const counts = ps.loan ? null : cover.get(ps.clubId);
      const pos = this.base(+id)?.pos;
      ps.age++;
      ps.season = blankSeason();
      ps.contract.years = Math.max(0, ps.contract.years - 1);
      ps.yellowsRunning = 0;
      ps.bannedMatches = 0;
      ps.fitness = 0.95;
      ps.sharpness = 0.5;
      ps.recent = [];
      ps.form = 6.4;
      // Contracts that ran out. An AI club keeps the players it still wants,
      // as real clubs do; releasing every one of them emptied the league of its
      // best players within a few summers and left the free-agent pool to age.
      if (ps.contract.years <= 0 && !ps.futureMove && !ps.loan && ps.clubId
          && ps.clubId !== s.manager.clubId && s.rosters[ps.clubId]
          && ((counts && ps.age <= 35 && !canRelease(counts, pos)) || this.aiKeeps(ps, rng))) {
        ps.contract.years = ps.age >= 31 ? 1 : randInt(rng, 2, 4);
        ps.contract.wage = Math.round(ps.contract.wage * 1.05 / 500) * 500;
      }
      // Contracts that ran out: the player leaves on a free.
      if (ps.contract.years <= 0 && !ps.futureMove && !ps.loan && ps.clubId) {
        if (ps.clubId === s.manager.clubId) this.post('transfer', this.base(+id).name + ' leaves on a free', 'His contract has expired.');
        const roster = s.rosters[ps.clubId];
        if (roster) s.rosters[ps.clubId] = roster.filter((x) => +x !== +id);
        if (counts && depthGroup(pos)) counts[depthGroup(pos).id]--;
        ps.clubId = null;
      }
      // Retirement. A veteran who is still one of the last men in his position
      // at an AI club gives it one more year rather than leave it short.
      const retiring = !ps.futureMove && ps.age >= 35 && rng() < (ps.age - 33) * 0.22;
      const needed = ps.clubId && counts && ps.age < 38 && !canRelease(counts, pos);
      if (retiring && !needed) {
        if (ps.clubId && counts && depthGroup(pos)) counts[depthGroup(pos).id]--;
        // Remembered, so the scouting screens do not bring him back from the
        // edition data once his live state is gone.
        (s.retired ||= []).push(+id);
        const roster = s.rosters[ps.clubId];
        if (roster) s.rosters[ps.clubId] = roster.filter((x) => +x !== +id);
        if (ps.clubId === s.manager.clubId) {
          this.post('board', `${this.base(+id)?.name} retires`,
            `${this.base(+id)?.name} has announced his retirement at ${ps.age}.`);
        }
        delete s.states[id];
      }
    }

    returnLoans(this);
    this.replenishSquads(rng);
    this.freeAgentMarket(rng);
    // AI managers set up for the squad they now have, not the one they started with.
    for (const cid of s.leagueClubs) {
      if (cid === s.manager.clubId || !s.clubs[cid]) continue;
      const squad = this.roster(cid);
      if (squad.length >= 11) s.clubs[cid].formation = bestFormationFor(squad.map((p) => ({ ...p, condition: 1 })));
    }

    // Academy: last year's group ages out, then this year's comes in. They go to
    // the academy rather than straight into the first team — promoting them is a
    // decision you make, not one the calendar makes for you.
    ageOutAcademy(this);
    runIntake(this, rng);

    // Fresh competitions.
    s.fixtures = buildFixtures(s.leagueClubs, rng);
    s.table = {};
    for (const cid of s.leagueClubs) {
      s.table[cid] = emptyRow(cid, this.data.clubById.get(cid)?.rep ?? 0);
    }
    s.cups = { domestic: buildCup(s.leagueClubs, rng, {
      id: 'domestic', name: domesticCupName(this.club.league) }) };
    s.results = [];
    for (const off of s.offersIn) this.rejectOffer(off.id);
    s.negotiations = [];

    // The board sets a fresh transfer kitty: the club's baseline, moved by how the
    // last campaign went and by what is actually in the bank.
    for (const cid of s.leagueClubs) {
      const cs = s.clubs[cid];
      const c = this.data.clubById.get(cid);
      if (!cs || !c) continue;
      const finishBonus = cid === s.manager.clubId
        ? 0.55 + cs.boardConfidence * 0.6 : 1;
      // Debt counts against the kitty as surely as savings add to it; a club
      // deep in the red used to be handed its full baseline budget regardless.
      const fromBank = cs.balance * 0.2;
      cs.budget = Math.max(0, Math.round((c.budget * finishBonus + fromBank) / 100_000) * 100_000);
      // Last season's league prize money goes into this season's transfer
      // budget, after the board has set the baseline it would otherwise replace.
      if (cs.prizeMoney) {
        cs.budget += cs.prizeMoney;
        if (cid === s.manager.clubId) {
          s.finance.income.push({ season: s.seasonNo, day: 0, kind: 'prize money', amount: cs.prizeMoney });
        }
        delete cs.prizeMoney;
      }
      cs.balance = Math.round(cs.balance * 0.65);
      cs.wageBudget = Math.round(c.wageBill * 1.18 * (0.95 + cs.boardConfidence * 0.2));
    }

    // Instalments agreed in earlier windows come out of this season's budget
    // before anything is spent on new players.
    const due = (s.finance.obligations || []).filter((o) => o.season === s.seasonNo);
    if (due.length) {
      const total = due.reduce((a, o) => a + o.amount, 0);
      const cs = s.clubs[s.manager.clubId];
      if (cs) cs.budget -= total;
      for (const o of due) if (s.clubs[o.creditor]) s.clubs[o.creditor].budget += o.amount;
      s.finance.obligations = s.finance.obligations.filter((o) => o.season !== s.seasonNo);
      s.finance.spend.push({ season: s.seasonNo, day: 0, kind: 'instalment', amount: total });
      this.post('board', 'Transfer instalments due',
        `${due.length} instalment${due.length === 1 ? '' : 's'} from earlier deals `
        + `(${due.map((o) => o.note).join('; ')}) have been taken from this season's budget: `
        + `€${(total / 1e6).toFixed(1)}m.`);
    }

    this.processArrivals();
    for(const [clubId,office] of Object.entries(s.offices || {})) {
      const ledger=office.finance;
      ledger.seasonStart=ledger.spend.length;
      for(const o of (ledger.obligations || []).filter(o=>o.season===s.seasonNo)) {
        s.clubs[clubId].budget-=o.amount;
        if(s.clubs[o.creditor]) s.clubs[o.creditor].budget+=o.amount;
        ledger.spend.push({season:s.seasonNo,day:0,kind:'instalment',amount:o.amount});
      }
      ledger.obligations=(ledger.obligations || []).filter(o=>o.season!==s.seasonNo);
    }
    if(newClub) this.changeOffice(newClub);
    const ranked = s.leagueClubs
      .map((cid) => ({ cid, rep: this.data.clubById.get(cid).rep }))
      .sort((a, b) => b.rep - a.rep);
    const diff = DIFFICULTIES.find((d) => d.id === s.difficulty) || DIFFICULTIES[1];
    s.clubs[s.manager.clubId].objective = boardObjective(
      ranked.findIndex((r) => r.cid === s.manager.clubId) + 1, s.leagueClubs.length, diff,
      newClub ? null : s.history.at(-1)?.position);

    this.setupSeason(rng);
    // A new job starts from the assistant's pick; at your own club, keep your
    // side and only fill the places departures left.
    if (newClub) this.autoSelect(); else this.repairSelection();
    registerShirts(this);
    if(newClub) recordMoment(this,'appointment');
    s.rngState = rng.state();
    this.post('board', `${this.seasonLabel} — the brief`,
      `A new season. The board's expectation: `
      + `${s.clubs[s.manager.clubId].objective.text}.`, {kind:'board',expires:s.seasonNo*500+28});
  }

  /**
   * Keep every club able to field a side.
   *
   * Retirements and expiring contracts drain squads every summer. AI clubs do not
   * shop for themselves out of season, so without this they shrink year on year
   * until a team turns up with nine players.
   */
  /**
   * Natural-position counts for every AI club in the division, leaving out
   * players already promised elsewhere and loanees who are about to go home.
   * Keyed by club id.
   */
  squadCover() {
    const s = this.save;
    const out = new Map();
    for (const cid of s.leagueClubs) {
      if (cid === s.manager.clubId) continue;
      out.set(cid, depthCounts((s.rosters[cid] || [])
        .filter((id) => !s.states[id]?.futureMove && !(s.states[id]?.loan && s.states[id].loan.parentClubId !== cid))
        .map((id) => this.base(id)?.pos)));
    }
    return out;
  }

  /**
   * Bring a club up to its minimum natural cover in every position (see
   * DEPTH_GROUPS): goalkeepers first, from the free agents a club of its
   * standing could attract, and failing that a youngster of the right position
   * promoted from its academy. Returns how many players were added.
   */
  fillDepth(cid, rng, freeAgents = []) {
    const s = this.save;
    const roster = s.rosters[cid] || (s.rosters[cid] = []);
    const club = this.data.clubById.get(cid);
    if (!club) return 0;
    const leaving = (id) => s.states[id]?.futureMove;
    const short = depthShortfall(roster.filter((id) => !leaving(id)).map((id) => this.base(id)?.pos));
    let added = 0;
    for (const [group, missing] of short) {
      let need = missing;
      while (need > 0) {
        const idx = freeAgents.findIndex((id) => {
          const ps = s.states[id];
          return ps && !ps.clubId && group.positions.includes(this.base(id)?.pos)
            && ps.age <= 33 && ps.ovr <= club.rep * 0.9 + 12;
        });
        if (idx < 0) break;
        const id = freeAgents.splice(idx, 1)[0];
        const ps = s.states[id];
        this.movePlayer(id, cid);
        ps.contract = {
          wage: Math.round(ps.contract.wage * 0.95 / 500) * 500,
          years: randInt(rng, 1, 3),
          release: 0,
        };
        ps.season = blankSeason();
        need--; added++;
      }
      if (need > 0) {
        const positions = Array.from({ length: need }, (_, i) => group.fill[i % group.fill.length]);
        const kids = realisticIntake(generateYouth(club, rng, s.nextYouthId, need, positions));
        s.nextYouthId += kids.length + 1;
        s.youthPlayers = [...(s.youthPlayers || []), ...kids];
        for (const k of kids) {
          const ps = initPlayerState(k, rng);
          ps.clubId = cid;
          s.states[k.id] = ps;
          roster.push(k.id);
        }
        added += kids.length;
      }
    }
    return added;
  }

  /** Whether an AI club offers an expiring player a new deal. */
  aiKeeps(ps, rng) {
    const roster = this.save.rosters[ps.clubId] || [];
    const ovrs = roster.map((id) => this.save.states[id]?.ovr ?? 0).sort((a, b) => b - a);
    // A veteran still in the first eleven is offered another year.
    if (ps.age >= 34) return ps.age <= 37 && ps.ovr >= (ovrs[Math.min(ovrs.length - 1, 10)] ?? 99) && rng() < 0.8;
    const cut = ovrs[Math.min(ovrs.length - 1, 17)] ?? 0;     // roughly the 18th man
    const core = ovrs[Math.min(ovrs.length - 1, 13)] ?? 0;    // the first-choice group
    // A club does not let its first-choice players, or a young player with a
    // real ceiling, run down their contracts and walk away for nothing.
    if ((ps.ovr >= core && ps.age <= 30) || (ps.age <= 24 && ps.pot >= core)) return rng() < 0.98;
    const wanted = ps.ovr >= cut || ps.age <= 23;
    const chance = wanted ? (ps.age >= 31 ? 0.6 : 0.85) : 0.25;
    return rng() < chance;
  }

  /**
   * The summer free-agent market. A good player out of contract does not sit
   * unemployed for a season: clubs that he would improve sign him, the biggest
   * first, and the good ones nobody in the division takes go abroad. Without
   * this the pool filled up with 85-rated internationals nobody ever signed.
   */
  freeAgentMarket(rng) {
    const s = this.save, me = s.manager.clubId;
    const pool = () => Object.keys(s.states).map(Number)
      .filter((id) => !s.states[id].clubId && this.base(id))
      .sort((a, b) => s.states[b].ovr - s.states[a].ovr);
    const sign = (id, cid, years) => {
      const ps = s.states[id];
      this.movePlayer(id, cid);
      ps.contract = { wage: Math.round(ps.contract.wage / 500) * 500, years, release: 0 };
      ps.season = blankSeason();
    };
    const clubs = s.leagueClubs.filter((c) => c !== me && s.clubs[c])
      .map((c) => ({ c, rep: (this.data.clubById.get(c)?.rep ?? 50) + rng() * 6 }))
      .sort((a, b) => b.rep - a.rep);
    let moved = 0;
    for (const { c } of clubs) {
      const roster = s.rosters[c] || [];
      if (roster.length >= 30) continue;
      const club = this.data.clubById.get(c);
      const ovrs = roster.map((id) => s.states[id]?.ovr ?? 0).sort((a, b) => b - a);
      const bar = ovrs[Math.min(ovrs.length - 1, 10)] ?? 0;       // his 11th best
      let taken = 0;
      for (const id of pool()) {
        if (taken >= 2) break;
        const ps = s.states[id];
        if (ps.ovr <= bar) break;                                   // sorted: nobody better follows
        if (ps.age > 36 || (ps.age > 33 && ps.ovr < 80) || ps.ovr > club.rep * 0.9 + 14) continue;
        sign(id, c, ps.age >= 31 ? 1 : randInt(rng, 2, 4));
        taken++; moved++;
      }
    }
    // Abroad: anyone still good enough for a first team elsewhere finds one.
    const elsewhere = this.data.clubs.filter((c) => !s.clubs[c.id] && c.id !== me);
    for (const id of pool()) {
      const ps = s.states[id];
      if (ps.ovr < 74 || ps.age > 36) continue;
      const fits = elsewhere.filter((c) => Math.abs((c.ovr ?? c.rep ?? 70) - ps.ovr) <= 4);
      const dest = fits.length ? fits[Math.floor(rng() * fits.length)] : null;
      if (!dest) continue;
      sign(id, dest.id, randInt(rng, 1, 3));
      moved++;
    }
    return moved;
  }

  replenishSquads(rng) {
    const s = this.save;
    const MIN_SQUAD = 22;
    const YOUTH_CAP = 28;

    /* Every AI club brings a couple of its own teenagers through each summer.
       Without a flow of young players the world only ages: by the tenth season
       the league was all thirty-somethings and nobody had anyone to sell. */
    for (const cid of s.leagueClubs) {
      if (cid === s.manager.clubId) continue;
      const roster = s.rosters[cid] || (s.rosters[cid] = []);
      const club = this.data.clubById.get(cid);
      if (!club || roster.length >= YOUTH_CAP) continue;
      const count = Math.min(YOUTH_CAP - roster.length, 1 + (rng() < 0.6 ? 1 : 0));
      const kids = realisticIntake(generateYouth(club, rng, s.nextYouthId, count));
      s.nextYouthId += kids.length + 1;
      s.youthPlayers = [...(s.youthPlayers || []), ...kids];
      for (const k of kids) {
        const ps = initPlayerState(k, rng);
        ps.clubId = cid;
        s.states[k.id] = ps;
        roster.push(k.id);
      }
    }

    // Everyone out of contract is available to everyone.
    const freeAgents = Object.keys(s.states)
      .map(Number)
      .filter((id) => !s.states[id].clubId)
      .sort((a, b) => s.states[b].ovr - s.states[a].ovr);

    for (const cid of s.leagueClubs) {
      const roster = s.rosters[cid] || (s.rosters[cid] = []);
      const isUser = cid === s.manager.clubId;
      // Positions before numbers: a full squad with no goalkeeper still cannot
      // play. This is a safety net for your squad too, never a replacement for
      // signing your own cover.
      let signed = this.fillDepth(cid, rng, freeAgents);
      // Your own squad is only topped up as a safety net; its size is your call.
      const min = isUser ? 20 : MIN_SQUAD;
      if (roster.length >= min) {
        if (isUser && signed) this.post('transfer', 'Squad topped up',
          `The squad was short of natural cover in at least one position, so ${signed} player`
          + `${signed === 1 ? ' has' : 's have'} been brought in to fill the gap. `
          + `You will want better than that before the season starts.`);
        continue;
      }
      const club = this.data.clubById.get(cid);

      // Sign free agents a club of this standing could plausibly attract.
      while (roster.length < min && freeAgents.length) {
        const idx = freeAgents.findIndex((id) => {
          const ps = s.states[id];
          return ps && !ps.clubId && ps.age <= 32 && ps.ovr <= club.rep * 0.9 + 12;
        });
        if (idx < 0) break;
        const id = freeAgents.splice(idx, 1)[0];
        const ps = s.states[id];
        this.movePlayer(id, cid);
        ps.contract = {
          wage: Math.round(ps.contract.wage * 0.95 / 500) * 500,
          years: randInt(rng, 1, 3),
          release: 0,
        };
        ps.season = blankSeason();
        signed++;
      }

      // Still short: promote from the academy rather than leave a club unable to play.
      if (roster.length < min) {
        const need = min - roster.length;
        const kids = realisticIntake(generateYouth(club, rng, s.nextYouthId, need));
        s.nextYouthId += kids.length + 1;
        s.youthPlayers = [...(s.youthPlayers || []), ...kids];
        for (const k of kids) {
          s.states[k.id] = initPlayerState(k, rng);
          roster.push(k.id);
        }
        signed += kids.length;
      }

      if (isUser && signed) {
        this.post('transfer', 'Squad topped up',
          `The squad had fallen below the minimum, so ${signed} player`
          + `${signed === 1 ? ' has' : 's have'} been brought in to make up the numbers. `
          + `You will want better than that before the season starts.`);
      }
    }
    this.rebuildIndexes();
  }

  /* -------------------------------------------------------------- inbox */

  marketNews(body) {
    const digest=this.save.inbox.find(m=>m.digest && m.season===this.save.seasonNo && m.day===this.day);
    if (digest) {digest.body+='\n'+body; digest.read=false; return;}
    this.post('transfer','Daily transfer digest',body);
    this.save.inbox[0].digest=true;
  }

  post(kind, title, body, action) {
    this.save.mailSerial = (this.save.mailSerial || 0) + 1;
    this.save.inbox.unshift({
      id: `mail-${this.save.mailSerial}`, season: this.save.seasonNo, action,
      kind, title, body, day: this.save.day, read: false,
    });
    if (this.save.inbox.length > 120) this.save.inbox.length = 120;
  }

  unread() { return this.save.inbox.filter((m) => !m.read).length; }

  ambientNews() {
    const s = this.save;
    const table = standings(s.table);
    if (!table.length || table[0].p === 0) return;
    const leader = this.data.clubById.get(table[0].clubId);
    const me = positionOf(s.table, s.manager.clubId);
    if (this.rng() < 0.5) {
      this.post('news', `${leader?.name} set the pace`,
        `${leader?.name} lead ${theName(this.league.name)} on ${table[0].pts} points. `
        + `${this.club.name} sit ${me}${ordinalSuffix(me)}.`);
    }
  }
}

/* ------------------------------------------------------------- helpers */

/**
 * Who pays a player's wage this week. Without a loan it is all his club's. On
 * loan, the borrower pays the agreed share (ps.loanWage, or the wage share if an
 * older save never stored it) and the parent club pays whatever is left, so the
 * two parts always add up to the contracted wage.
 */
export function loanWageSplit(ps) {
  const wage = ps?.contract?.wage || 0;
  if (!ps?.loan) return { borrower: wage, parent: 0 };
  const share = ps.loanWage ?? Math.round(wage * (ps.loan.wageShare ?? 1));
  const borrower = Math.min(wage, Math.max(0, share));
  return { borrower, parent: wage - borrower };
}

function boardObjective(rank, size, diff, lastPosition) {
  // What the board wants is anchored on where the squad sits in the division.
  let target = Math.max(1, Math.round(rank * (1 / diff.board)));
  if (lastPosition) target = Math.max(1, Math.round((target + lastPosition - 1) / 2));
  target = clamp(target, 1, size);

  let text;
  if (target === 1) text = 'win the league';
  else if (target <= 4) text = `finish in the top ${target}`;
  else if (target <= size / 2) text = `finish in the top half, ${target}th or better`;
  else if (target >= size - 2) text = 'avoid relegation';
  else text = `finish ${target}th or better`;

  return { position: target, text };
}

function domesticCupName(leagueName) {
  const n = (leagueName || '').toLowerCase();
  if (n.includes('premier league') || n.includes('efl')) return 'The National Cup';
  if (n.includes('laliga')) return 'Copa del Campeonato';
  if (n.includes('serie')) return 'Coppa Nazionale';
  if (n.includes('bundesliga')) return 'Nationalpokal';
  if (n.includes('ligue')) return 'Coupe Nationale';
  return 'Domestic Cup';
}

const ordinalSuffix = (n) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
};

export { standings, positionOf, avgRating, happiness, contractExpiring, renewalDemand,
         trainingById, cupRoundName, leagueOutcome };

function safeArrival(g) {
  const next = g.calendar.transferWindows.find((w) => w.from > g.day);
  return next ? {season:g.save.seasonNo,day:next.from} : {season:g.save.seasonNo+1,day:0};
}

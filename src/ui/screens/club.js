import { shirtOptions } from '../../game/kits.js';
import { venueImage } from './venue.js';
import { honourSources } from '../../game/matchfacts.js';
import { clubProfile } from '../../game/clubdata.js';
/* The club itself: who you are managing, what they are worth, and what the
 * place is actually like to work at.
 *
 * Everything on here is read off the save — the squad's value, the trophies in
 * the cabinet, the academy's facilities, the balance against the wage bill. A
 * rating on this screen that was decorative would be worse than no rating, so
 * each of the three standings says in a line what it was read from.
 */

import { h, icon } from '../../core/dom.js';
import { money, wage } from '../../core/fmt.js';
import { crest, panel, pageHead, starRow, statStrip } from '../components.js';
import { academy } from '../../game/academy.js';

/* The five bands the games grade a club's standing in. */
const BANDS = ['Very Low', 'Low', 'Medium', 'High', 'Very High'];
const bandOf = (v) => BANDS[Math.max(0, Math.min(4, Math.floor(v * 5 - 1e-9)))];
const BAND_COLOUR = ['var(--r-poor)', 'var(--r-ok)', 'var(--r-good)',
                     'var(--r-great)', 'var(--r-elite)'];

/** The one-line description of where the club sits, as the club screens put it. */
function stature(club, rep) {
  if (rep >= 88) return 'One of the handful of clubs the rest of the game measures itself against.';
  if (rep >= 78) return 'An established force at home and a name abroad.';
  if (rep >= 68) return 'A well-run club that expects to be in the conversation.';
  if (rep >= 55) return 'A solid professional club with ambitions above its means.';
  if (rep >= 42) return 'A club laying the foundations for a brighter future.';
  return 'A small club where every signing has to count.';
}

export function renderClub(app) {
  const g = app.game;
  const club = g.club;
  const profile = clubProfile(g, club);
  const continentalGround = g.data.europe.venues[g.data.europe.teams[club.id]?.venue];
  const domestic = g.data.europe.premierLeague;
  const homeFixture = domestic?.fixtures.find(f => f[1]===club.id);
  const domesticGround = profile || (homeFixture && domestic.venues[homeFixture[4]]);
  const ground = domesticGround || continentalGround;
  const cs = g.myClubState();
  const squad = g.mySquad();
  const a = academy(g);

  const squadValue = squad.reduce((s, p) => s + (p.live?.value || 0), 0);
  const wageBill = g.wageBill();

  const leagues = g.save.trophies.filter((t) => t.name === g.league.name).length;
  const cups = g.save.trophies.length - leagues;

  /* --- the three standings, each from something real ------------------- */

  // Fans: how big the ground is, and how convinced the people in it are.
  const fanbase = clamp01(((club.capacity || 20000) / 80000) * 0.6
                        + (cs.fanConfidence ?? 0.5) * 0.4);
  // The academy's own two levels, which are the thing being rated.
  const youth = clamp01(((a.facility + a.coaching) / 2 - 0.5) / 4.5);
  // Money in the bank measured against what the club spends every week, plus
  // whether the wage bill is inside the budget at all.
  const weeks = wageBill > 0 ? (cs.balance || 0) / wageBill : 20;
  const finance = clamp01(Math.min(1, weeks / 26) * 0.65
                        + (wageBill <= cs.wageBudget ? 0.35 : 0.05));

  const standing = (label, v, note) => h('div.cl-stand',
    h('label', label),
    h('b', { style: { color: BAND_COLOUR[band(v)] } }, bandOf(v).toUpperCase()),
    h('div.cl-bar', h('i', { style: { width: `${Math.round(v * 100)}%`,
                                      background: BAND_COLOUR[band(v)] } })),
    h('p.tiny.muted', note));

  const fact = (label, value, tone) => h('div.cl-fact',
    h('label', label),
    h('b', tone ? { style: { color: tone } } : {}, value));

  return h('div',
    pageHead('Club profile', g.data.edition.label),

    statStrip(
      ['Transfer budget', money(cs.budget), cs.budget <= 0 ? 'var(--red)' : 'var(--good)'],
      ['Balance', money(cs.balance || 0), (cs.balance || 0) < 0 ? 'var(--red)' : null],
      ['Squad value', money(squadValue), null, `${squad.length} players`],
      ['Wage bill', wage(wageBill), wageBill > cs.wageBudget ? 'var(--red)' : null,
        `of ${wage(cs.wageBudget)}`],
      [domesticGround || !continentalGround ? 'Ground' : 'European home venue', ground?.[0] || 'Uncatalogued', null, ground?.[1] || 'Venue archive']),

    h('div.cl-grid',
      /* --- the club card ------------------------------------------- */
      h('div.cl-card',
        h('div.cl-nation', g.league.name),
        h('div.cl-crest', crest(club, 120)),
        h('h2', club.name),
        h('div.cl-stars', starRow(club.rep || 60)),
        h('div.cl-league', club.league),
        h('div.club-strip',h('span',{style:{background:'repeating-linear-gradient(90deg,'+club.colours[0]+' 0 24px,'+club.colours[1]+' 24px 36px)'}}),h('small',club.visitor || club.colours[0].startsWith('hsl') ? 'Simulation colours' : 'Club colours'),h('div.shirt-samples',shirtOptions(club).map(o=>h('span',{style:{borderLeft:'12px solid '+o.colour}},o.name))))),

      /* --- the facts ------------------------------------------------ */
      h('div.cl-facts',
        h('h3','Trophies in this career'),
        !g.save.trophies.length ? h('div.empty-shelf',icon('star',30),h('p','Win your first trophy to fill this shelf.')) : h('div.cl-trophies',
          h('div.cl-trophy',
            h('b', String(leagues)),
            h('span', 'League titles')),
          h('div.cl-trophy',
            h('b', String(cups)),
            h('span', 'Cup trophies'))),
        h('div.cl-factgrid',
          fact('Squad rating', String(Math.round(club.ovr))),
          fact('Reputation', String(club.rep)),
          fact('Club worth', money(squadValue)),
          fact('Transfer budget', money(cs.budget),
            cs.budget <= 0 ? 'var(--red)' : null),
          fact('Wage budget', wage(cs.wageBudget)),
          fact('Ground capacity', profile ? profile[2].toLocaleString() : 'Unverified')),
        h('div.cl-stature',
          h('label', 'Club stature'),
          h('p', stature(club, club.rep || 60)))),

      /* --- the standings ------------------------------------------- */
      h('div.cl-rail',
        standing('Fanbase devotion', fanbase,
          'Modelled fanbase, '
          + `fans ${Math.round((cs.fanConfidence ?? 0.5) * 100)}% convinced.`),
        standing('Youth facilities', youth,
          `Facilities ${a.facility}/5, youth coaching ${a.coaching}/5.`),
        standing('Financial stability', finance,
          wageBill > 0
            ? `${Math.round(weeks)} weeks of wages in the bank`
              + (wageBill > cs.wageBudget ? ', and over the wage budget.' : '.')
            : 'No wage bill to speak of.'))),

    venueImage(ground?.[0],g.data.id),
    h('div.grid.g2', panel('Club honours archive', h('div.panel-body',
      ...clubHonours(g,club,profile))),
      panel('Manager career', h('div.panel-body', managerIdentity(g),
        g.save.history.map((y) => h('p', `${y.season} · ${y.position}/${y.size} · ${y.pts} pts`)),
        g.save.trophies.map((t) => h('p', `★ ${t.season} · ${t.name}`))))),
    g.save.clubRecords ? panel('Career records', h('div.panel-body',
      g.save.clubRecords.biggestWin ? h('p','Biggest competitive win · ' + g.save.clubRecords.biggestWin.scored + '–' + g.save.clubRecords.biggestWin.conceded + ' against ' + g.save.clubRecords.biggestWin.opponent) : null,
      g.save.recordSigning ? h('p','Record fee · ' + g.base(g.save.recordSigning.id)?.name + ' · ' + money(g.save.recordSigning.fee)) : null,
      (g.save.clubRecords.derbies || []).slice(-5).map((r) => h('p', r.season + ' · ' + r.derby + ' · '+r.scored+'–'+r.conceded)))) : null,
    panel('The board',
      h('div.panel-body',
        h('div.grid.g2',
          h('div',
            h('div.tiny.muted.up', { style: { marginBottom: '5px' } }, 'Board confidence'),
            h('div.cl-bar', h('i', {
              style: { width: `${Math.round((cs.boardConfidence ?? 0.5) * 100)}%`,
                       background: 'var(--acc)' } }))),
          h('div',
            h('div.tiny.muted.up', { style: { marginBottom: '5px' } }, 'Fan confidence'),
            h('div.cl-bar', h('i', {
              style: { width: `${Math.round((cs.fanConfidence ?? 0.5) * 100)}%`,
                       background: 'var(--hi)' } })))),
        h('p.tiny.dim', { style: { marginTop: '12px', lineHeight: 1.6 } },
          `${g.save.manager.name} has taken charge of `
          + `${g.save.manager.record.p} match${g.save.manager.record.p === 1 ? '' : 'es'}: `
          + `${g.save.manager.record.w}W ${g.save.manager.record.d}D `
          + `${g.save.manager.record.l}L.`))));
}

const clamp01 = (v) => Math.max(0.02, Math.min(1, v));
const band = (v) => Math.max(0, Math.min(4, Math.floor(v * 5 - 1e-9)));


export function managerIdentity(g) {
  const m = g.save.manager;
  return h('div.manager-id', h('span.manager-avatar', {class: (m.avatar || 'Tracksuit').toLowerCase().replaceAll(' ','-'), title:m.avatar || 'Tracksuit'}),
    h('div',h('b',m.name), h('small', [m.nation,m.philosophy || 'Balanced',m.style].filter(Boolean).join(' · '))));
}

function clubHonours(g,club,profile) {
  const entries=Object.entries(g.data.europe.honours[club.id] || {});
  const rows=entries.map(([id,years]) => h('details.club-honour',
    h('summary',h('strong',String(years.length)), ' '+honourSources[id][0]),
    h('p',years.join(' · ')),
    h('a.tiny',{href:honourSources[id][1],target:'_blank',rel:'noopener noreferrer'},'Source archive')));
  const extra=profile?.[3]?.split(' · ').filter(x => /FA Cup/.test(x));
  if (extra?.length && !entries.some(([id])=>id==='facup')) rows.push(h('p',extra.join(' · ')));
  return rows.length ? [h('p.tiny.dim','Selected honours through '+g.data.startYear+' · expand a competition for winning years'),...rows,h('details',h('summary','Notable seasons'),Object.entries(entries.flatMap(([id,years])=>years.map(year=>({year,id}))).reduce((acc,r)=>{(acc[r.year] ||= []).push(r);return acc;},{})).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,8).map(([year,rows])=>h('p',h('b',year+' · '),rows.map(r=>honourSources[r.id][0]).join(' / '))))] :
    [h('p','Historical honours have yet to be catalogued for this club and edition.')];
}

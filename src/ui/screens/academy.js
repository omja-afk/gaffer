/* The academy: the boys you have, the scouts you send, and what you spend on it.
 *
 * The screen's job is to be honest about uncertainty. A prospect's ceiling is
 * shown as the range your coaches will actually commit to, with how much of him
 * they have seen — not as a number dressed up as fact. Promoting on a wide range
 * is the bet; waiting for it to tighten costs you a season of his growth, and he
 * leaves at twenty either way.
 */

import { h, icon } from '../../core/dom.js';
import { money, wage, fmtDate } from '../../core/fmt.js';
import { crest, portrait, panel, pageHead, meter, toast, ovrPill, posPill,
         statStrip, subTabs, fcCard, modal, closeModal } from '../components.js';
import { REGIONS, regionById, upgradeCost, starsFor, LEAVING_AGE } from '../../game/academy.js';
import { openPlayer } from './player.js';

export function renderAcademy(app) {
  const g = app.game;
  const a = g.academy();
  const squad = g.academySquad();
  const tab = app.academyTab || (app.academyTab = 'prospects');

  const best = squad[0];
  const bestRange = best ? g.potentialRange(best.live) : null;

  return h('div',
    pageHead('Academy', `${g.club.name} · under-${LEAVING_AGE}s`),

    statStrip(
      ['In the academy', String(squad.length), squad.length ? null : 'var(--amber)',
        `leave at ${LEAVING_AGE}`],
      ['Facilities', `${a.facility} of 5`, levelColour(a.facility), 'quality of the intake'],
      ['Youth coaching', `${a.coaching} of 5`, levelColour(a.coaching), 'how fast they grow'],
      ['Scouts out', `${a.scouts.length} of ${a.slots}`,
        a.scouts.length ? 'var(--good)' : 'var(--ink-3)',
        a.scouts.length ? 'searching' : 'idle'],
      ['Best prospect', bestRange
        ? (bestRange.known ? String(best.live.pot) : `${bestRange.low}–${bestRange.high}`)
        : '—', 'var(--gold)', best ? best.name : 'nobody yet']),

    h('div.scout-brief',h('b','Next summer intake'),h('span','At season rollover · '+Math.max(0,g.calendar.seasonEnd-g.day+1)+' career days to season end'),
      h('span',a.scouts.length ? a.scouts.map(sc=>regionById(sc.region).name+' · due '+fmtDate(g.startYear,sc.until,'short')).join(' / ') : 'Scouts available for assignment'),
      h('button.btn.sm',{onclick:()=>{app.academyTab='scouting';app.refresh();}},'Manage scouts')),
    subTabs(tab, (id) => { app.academyTab = id; app.refresh(); },
      [['prospects', 'Prospects', squad.length],
       ['scouting', 'Scouting', a.scouts.length],
       ['investment', 'Investment']]),

    tab === 'prospects' ? prospects(app, squad)
      : tab === 'scouting' ? scouting(app, a)
      : investment(app, a));
}

const levelColour = (n) => (n >= 4 ? 'var(--good)' : n <= 1 ? 'var(--red)' : 'var(--amber)');

/* ------------------------------------------------------------ prospects */

function prospects(app, squad) {
  const g = app.game;
  if (!squad.length) {
    return h('div.panel', h('h3', 'Prospects'),
      h('div.empty',
        h('p', 'Nobody in the academy.'),
        h('p.tiny.muted', 'A new group comes through each summer. Scouts bring '
          + 'more back in the meantime.')));
  }

  return h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                                  gap: '14px', alignItems: 'start' } },
    squad.map((p) => prospectCard(app, p)));
}

function prospectCard(app, p) {
  const g = app.game;
  const ps = p.live;
  const range = g.potentialRange(ps);
  const yearsLeft = LEAVING_AGE - ps.age;

  const stars = (v) => {
    const n = starsFor(v);
    return h('span.starbar', { title: `${n} stars` },
      Array.from({ length: 5 }, (_, i) =>
        h(`i.${n >= i + 1 ? 's-on' : n >= i + 0.5 ? 's-half' : 's-off'}`)));
  };

  return h('div.panel',
    h('h3', h('span', p.name), h('div.grow'),
      h('span.chip' + (yearsLeft <= 1 ? '.warn' : ''),
        yearsLeft <= 0 ? 'Leaving' : `${yearsLeft} yr left`)),
    h('div', { style: { display: 'flex', gap: '14px', padding: '14px' } },
      fcCard(p, g.data, { width: '96px', onClick: () => openPlayer(app, p.id) }),
      h('div', { style: { flex: 1, minWidth: 0 } },
        row('Position', p.pos),
        row('Age', String(ps.age)),
        h('div', { style: { padding: '6px 0', borderBottom: '1px solid var(--line-soft)' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
            h('span.dim.tiny', 'Now'), stars(ps.ovr)),
          h('div', { style: { display: 'flex', justifyContent: 'space-between',
                              marginTop: '5px' } },
            h('span.dim.tiny', 'Could reach'), stars((range.low + range.high) / 2))),

        h('div', { style: { padding: '8px 0' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between',
                              marginBottom: '4px' } },
            h('span.dim.tiny', 'Ceiling'),
            h('span.num', { style: { color: 'var(--good)' } },
              range.known ? String(ps.pot) : `${range.low}–${range.high}`)),
          h('div', { style: { display: 'flex', justifyContent: 'space-between',
                              marginBottom: '3px' } },
            h('span.dim.tiny', 'How much we have seen'),
            h('span.tiny.num', `${Math.round(range.seen * 100)}%`)),
          meter(range.seen, 1, 0.5, 0.25),
          h('p.tiny.muted', { style: { marginTop: '6px', lineHeight: 1.5 } },
            range.seen > 0.85
              ? 'The coaches are sure about him now.'
              : range.seen > 0.5
                ? 'A clearer picture, but not a settled one.'
                : 'Too early to say what he is. Another few months will tell.')))),

    h('details.growth',{open:true},h('summary','Observed development · '+ps.ovr+' OVR'),
      h('div.growth-bars',(ps.academyGrowth || [[g.save.seasonNo,g.day,ps.ovr]]).slice(-20).map(([season,day,n])=>
        h('span',{title:fmtDate(g.data.startYear+season,day,'short')+' · '+n+' OVR',style:{height:n+'%'}},h('small',n))))),
    h('div', { style: { display: 'flex', gap: '7px', padding: '0 14px 14px' } },
      h('button.btn.pri', { style: { flex: 1 },
        onclick: () => {
          const r = g.promoteYouth(p.id);
          toast(r.message, r.ok ? '' : 'bad');
          app.refresh();
        },
      }, icon('up'), 'Promote'),
      h('button.btn.danger', {
        onclick: () => confirmRelease(app, p),
      }, 'Release')));
}

function confirmRelease(app, p) {
  modal({
    title: `Release ${p.name}?`,
    size: 'narrow',
    body: h('div',
      h('p', `He is ${p.live.age} and the coaches have seen `
        + `${Math.round(app.game.potentialRange(p.live).seen * 100)}% of what he is.`),
      h('p.dim', 'Once he goes he is free to join anybody, and you will not get '
        + 'him back.')),
    actions: [
      h('button.btn', { onclick: () => closeModal() }, 'Keep him' ),
      h('button.btn.danger', {
        onclick: () => {
          const r = app.game.releaseYouth(p.id);
          closeModal();
          toast(r.message, r.ok ? '' : 'bad');
          app.refresh();
        },
      }, 'Release'),
    ],
  });
}

/* ------------------------------------------------------------- scouting */

function scouting(app, a) {
  const g = app.game;

  return h('div.grid.g-main',
    h('div.grid', { style: { gap: '12px' } },
      REGIONS.map((r) => {
        const out = a.scouts.find((sc) => sc.region === r.id);
        const total = r.weeks * 7;
        const done = out ? clamp01((g.day - out.sent) / total) : 0;
        const daysLeft = out ? Math.max(0, out.until - g.day) : 0;

        return h('div.panel',
          h('h3', h('span', r.name), h('div.grow'),
            out ? h('span.chip.good', `${daysLeft} days`) : null),
          h('div.panel-body',
            h('p.tiny.dim', { style: { lineHeight: 1.6, marginBottom: '10px' } }, r.note),
            out
              ? h('div',
                  h('div', { style: { display: 'flex', justifyContent: 'space-between',
                                      marginBottom: '4px' } },
                    h('span.tiny.muted.up', 'Searching'),
                    h('span.tiny.num', `${Math.round(done * 100)}%`)),
                  meter(done, 1, 0.01, 0),
                  h('button.btn.sm.danger', { style: { marginTop: '10px' },
                    onclick: () => { g.recallScout(r.id); toast('Scout recalled'); app.refresh(); },
                  }, 'Call him back'))
              : h('button.btn.pri', {
                  onclick: () => {
                    const res = g.sendScout(r.id);
                    toast(res.message, res.ok ? '' : 'warn');
                    app.refresh();
                  },
                }, icon('search'), `Send a scout · ${r.weeks} weeks`)));
      })),

    h('div.grid',
      panel('How scouting works', h('div.panel-body',
        h('p.tiny.dim', { style: { lineHeight: 1.7 } },
          `You have ${a.slots} scouts. Send one to a region and he is gone for `
          + 'weeks; when he comes back he brings one or two boys with him, straight '
          + 'into the academy.'),
        h('p.tiny.dim', { style: { lineHeight: 1.7, marginTop: '8px' } },
          'Further afield means a longer wait and a better class of prospect. '
          + 'What they turn into still depends on your facilities, and on nobody '
          + 'knowing yet — including the scout.'),
        h('p.tiny.dim', { style: { lineHeight: 1.7, marginTop: '8px' } },
          'Calling a scout back early loses the trip entirely.')))));
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* ----------------------------------------------------------- investment */

function investment(app, a) {
  const g = app.game;
  const budget = g.myClubState().budget;

  const card = (which, title, note, effect) => {
    const level = a[which];
    const cost = upgradeCost(level);
    const maxed = level >= 5;
    const afford = budget >= cost;

    return h('div.panel',
      h('h3', h('span', title), h('div.grow'),
        h('span.chip' + (level >= 4 ? '.good' : level <= 1 ? '.bad' : '.warn'),
          `${level} of 5`)),
      h('div.panel-body',
        h('div.lvl-bar', Array.from({ length: 5 }, (_, i) =>
          h(`i${i < level ? '.on' : ''}`))),
        h('p.tiny.dim', { style: { lineHeight: 1.7, margin: '10px 0' } }, note),
        h('p.tiny', { style: { color: 'var(--good)', marginBottom: '12px' } }, effect(level)),
        maxed
          ? h('span.chip.good', 'Fully developed')
          : h('button.btn.pri', {
              disabled: !afford,
              onclick: () => {
                const r = g.upgradeAcademy(which);
                toast(r.message, r.ok ? '' : 'bad');
                app.refresh();
              },
            }, afford ? `Upgrade for ${money(cost)}` : `Needs ${money(cost)}`)));
  };

  return h('div.grid.g2',
    card('facility', 'Facilities',
      'Better pitches, better coaches, better boys walking through the door. '
      + 'This decides the class of player the academy produces at all.',
      (l) => `About ${[9, 9, 28, 28, 53, 53][l] ?? 50}% of each intake reaches 80 or better.`),
    card('coaching', 'Youth coaching',
      'How quickly the ones you already have improve. Academy players get no '
      + 'league football, so coaching is the only thing developing them.',
      (l) => `Development runs at about ${Math.round((0.85 + l * 0.11) * 100)}% of normal.`));
}

const row = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '5px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

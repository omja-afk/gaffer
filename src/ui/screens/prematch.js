import { lineupMap } from './lineup.js';
import { kits,shirtOptions } from '../../game/kits.js';
import { fixtureFacts } from '../../game/matchfacts.js';
import { venueBand } from './venue.js';
import { pressRoom } from './press.js';
import { rivalry } from '../../game/clubdata.js';
/* The hour before kick-off: who you are playing, what they are, who you have
 * picked, and what you say to them. Nothing here is a formality — the XI is
 * still editable, and the team talk moves the squad's morale, which the match
 * engine reads directly. */

import { h, icon } from '../../core/dom.js';
import { fmtDate } from '../../core/fmt.js';
import { crest, panel, portrait, ovrPill, posPill, toast, modal, formRun, fcCard }
  from '../components.js';
import { FORMATIONS, fitRating, teamStrength, shapeOf, isCustomShape }
  from '../../game/tactics.js';
import { TALKS, talkContext, deliverTalk, applyTalk, REACTION_TEXT } from '../../game/teamtalk.js';
import { openPlayer } from './player.js';

export function renderPreMatch(app) {
  const g = app.game;
  const pm = g.save.pendingMatch;
  if (!pm) { app.go('hub'); return h('div'); }

  const me = g.save.manager.clubId;
  const home = g.data.clubById.get(pm.home);
  const away = g.data.clubById.get(pm.away);
  const oppId = pm.home === me ? pm.away : pm.home;
  const opp = g.data.clubById.get(oppId);
  const ctx = talkContext(g);

  // One talk per match: once it is given it stays given.
  const derby = rivalry(home.name, away.name);
  const given = g.save.lastTalk && g.save.lastTalk.day === g.save.day;

  const conference=pressRoom(app,'pre',pm);
  const recorded=fixtureFacts(g,pm).exact?.shirts;
  const colours=kits(home,away,pm.kitSelection,recorded);
  return h('div.match-brief',
    h('div.pm-banner',
      h('div.pm-side',
        crest(home, 72),
        h('div',
          h('div.pm-club', home?.name),
          h('div.tiny.muted', pm.home === me ? 'You' : tableLine(g, pm.home)))),
      h('div.pm-mid',
        h('div.pm-comp', derby || pm.competition || g.league.name),
        h('div.pm-v', 'v'),
        h('div.tiny.muted', fmtDate(g.startYear, g.save.day, 'day'))),
      h('div.pm-side.right',
        h('div', { style: { textAlign: 'right' } },
          h('div.pm-club', away?.name),
          h('div.tiny.muted', pm.away === me ? 'You' : tableLine(g, pm.away))),
        crest(away, 72))),

    venueBand(g,pm),
    h('div.brief-actions',
      h('button.btn-advance.match',{onclick:()=>app.kickoff()},given?'Kick off':'Kick off without a word',icon('play')),
      conference ? h('button.btn',{onclick:()=>{modal({title:'Press conference',size:'wide',body:conference});conference.activateMedia();}},'Meet the press') : null,
      ['home','away'].map((side,i)=>h('label.strip-choice',h('i',{style:{background:colours[side].kit}}),
        h('span',(i?away:home).name),h('select',{'aria-label':(i?away:home).name+' strip',onchange:e=>{
          (pm.kitSelection ||= {})[side]=e.target.value;app.autosave();app.refresh();
        }},[{id:'auto',name:recorded?.[side]?'Recorded match shirt':'Automatic'},...shirtOptions(i?away:home)].map(o=>h('option',{value:o.id,selected:o.id===(pm.kitSelection?.[side] || 'auto')},o.name))))),
      colours.changed ? h('small', (colours.changed === 'home' ? home : away).name+' uses a change strip for contrast') : null),
    h('div.brief-columns',
      oppositionReport(app, opp, ctx),
      yourSide(app),
      teamTalkPanel(app, ctx, given)),

    h('details.panel', h('summary.panel-body','Team sheets and previous meetings'),
      h('div.panel-body.grid.g2', [home,away].map((club) => {
        const side = g.buildSide(club.id,club.id === home.id);
        const absent = g.roster(club.id).filter((p) => !p.available && p.live);
        return h('section',h('h3',crest(club,24), ' ' + club.name), h('p.tiny.dim', side.tactics.formation + ' · ' + (side.tactics.mentality || 'balanced')), h('p',side.onPitch.map((p) => p.player.name).join(' · ')),
          absent.length ? h('p.tiny.dim','Unavailable · ' + absent.map((p) => p.name).join(', ')) : null);
      })), h('div.panel-body', (() => {
        const previous = g.save.results.filter((r) => [home.id,away.id].includes(r.homeId) && [home.id,away.id].includes(r.awayId));
        return previous.length ? previous.slice(-3).map((r) => h('p',g.data.clubById.get(r.homeId).name + ' ' + r.hg + '–' + r.ag + ' ' + g.data.clubById.get(r.awayId).name)) : 'First meeting this season.';
      })())));
}

const tableLine = (g, clubId) => {
  const row = g.save.table[clubId];
  if (!row || !row.p) return g.data.clubById.get(clubId)?.league || '';
  return `${row.pts} pts from ${row.p}`;
};

/* --------------------------------------------------------- the opposition */

function oppositionReport(app, opp, ctx) {
  const g = app.game;
  const squad = g.roster(opp.id) || [];
  const danger = squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 4);

  // Their scorers this season, from results we have actually seen played.
  const scorers = new Map();
  for (const r of g.save.results) {
    for (const sc of r.scorers || []) {
      if (sc.clubId !== opp.id) continue;
      scorers.set(sc.id, (scorers.get(sc.id) || 0) + 1);
    }
  }
  const topScorer = [...scorers.entries()].sort((a, b) => b[1] - a[1])[0];
  const topName = topScorer ? g.player(topScorer[0])?.name : null;

  const likely=g.buildSide(opp.id,false);
  const form = recentForm(g, opp.id);

  return panel('Opposition report',
    h('div.panel-body',
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px',
                          marginBottom: '10px' } },
        crest(opp, 34),
        h('div', { style: { flex: 1 } },
          h('div', { style: { fontSize: '13.5px', fontWeight: 600 } }, opp?.name),
          h('div.tiny.muted', opp?.league || ''))),

      row('Form', form.length ? formRun(form) : h('span.tiny.muted', 'No matches yet')),
      row(opp.visitor ? 'Modelled base rating' : 'Base club rating', String(Math.round(opp.ovr))),
      h('details',h('summary','Likely XI · '+likely.tactics.formation),lineupMap(likely.tactics,likely.onPitch.map(e=>e.player))),
      topName ? row('Top scorer', `${topName} (${topScorer[1]})`) : null,

      h('div.tiny.muted.up', { style: { marginTop: '12px', marginBottom: '5px' } },
        'Watch out for'),
      h('div', danger.map((p) => h('div', {
        style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '5px 0',
                 cursor: 'pointer', borderBottom: '1px solid var(--line-soft)' },
        onclick: () => openPlayer(app, p.id),
      },
        portrait(p, 26, g.data),
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('div', { style: { fontSize: '12.5px' } }, p.name),
          h('div.tiny.muted', `${p.pos} · ${p.live?.age ?? p.age}`)),
        ovrPill(p.ovr)))),

      ctx ? h('p.tiny.dim', { style: { marginTop: '11px', lineHeight: 1.6 } },
        ctx.favourites ? 'You are expected to win this one.'
          : ctx.underdogs ? 'Nobody expects anything from you here.'
          : 'This one looks close.') : null));
}

function recentForm(g, clubId) {
  return g.save.results
    .filter((r) => r.homeId === clubId || r.awayId === clubId)
    .slice(-5)
    .map((r) => {
      const mine = r.homeId === clubId ? r.hg : r.ag;
      const th = r.homeId === clubId ? r.ag : r.hg;
      return mine > th ? 'W' : mine === th ? 'D' : 'L';
    });
}

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/* ------------------------------------------------------------- your side */

function yourSide(app) {
  const g = app.game;
  const t = g.save.tactics;
  const squad = g.mySquad();
  const byId = new Map(squad.map((p) => [p.id, p]));
  const slots = shapeOf(t);

  const entries = t.lineup.map((id, i) => {
    const p = byId.get(id);
    return p ? { player: p, slot: slots[i][0], condition: p.condition ?? 1 } : null;
  }).filter(Boolean);
  const strength = entries.length ? teamStrength(entries, t) : null;

  const issues = g.lineupIssues();
  const tired = entries.filter((e) => (e.player.live?.fitness ?? 1) < 0.72);

  return panel('Your XI',
    lineupMap(t,t.lineup.map(id=>byId.get(id))),
    strength
      ? h('div.lines3',
          h('div', h('label', 'Att'), h('b', String(Math.round(strength.att)))),
          h('div', h('label', 'Mid'), h('b', String(Math.round(strength.mid)))),
          h('div', h('label', 'Def'), h('b', String(Math.round(strength.def)))))
      : null,
    h('div.panel-body',
      row('Formation', FORMATIONS[t.formation]?.name || t.formation),
      row('Mentality', String(t.mentality || 'balanced').replace(/^\w/, (c) => c.toUpperCase())),
      row('On the bench', String((t.bench || []).length)),

      issues.length
        ? h('div', { style: { marginTop: '10px' } },
            issues.slice(0, 3).map((i) => h(`div.chip.${i.kind === 'bad' ? 'bad' : 'warn'}`,
              { style: { marginBottom: '4px', display: 'flex' } }, i.text)))
        : null,

      tired.length
        ? h('p.tiny', { style: { color: 'var(--amber)', marginTop: '9px', lineHeight: 1.6 } },
            `${tired.length} starter${tired.length === 1 ? ' is' : 's are'} under 72% fit: `
            + tired.slice(0, 3).map((e) => e.player.name).join(', ') + '.')
        : null,

      h('div', { style: { display: 'flex', gap: '7px', marginTop: '12px' } },
        h('button.btn.pri', { style: { flex: 1 }, onclick: () => app.go('squad') },
          icon('squad'), 'Change the side'),
        h('button.btn', {
          onclick: () => { g.autoSelect(); toast('Assistant picked the side'); app.refresh(); },
        }, 'Auto'))));
}

/* ------------------------------------------------------------ team talk */

function teamTalkPanel(app, ctx, given) {
  const g = app.game;

  if (given) {
    const last = g.save.lastTalk;
    const talk = TALKS.find((t) => t.id === last.id);
    const reaction = last.landed > 0.45 ? 'fired up'
      : last.landed > 0.12 ? 'responsive'
      : last.landed > -0.15 ? 'unmoved'
      : last.landed > -0.5 ? 'uneasy' : 'rattled';
    const good = last.landed > 0.12;

    return panel('Team talk',
      h('div.panel-body',
        h('p', { style: { fontStyle: 'italic', color: 'var(--ink-2)', lineHeight: 1.6 } },
          `“${talk?.line || ''}”`),
        h('div', { style: { marginTop: '12px', padding: '10px 12px',
                            background: 'var(--panel-3)', borderRadius: '3px',
                            borderLeft: `3px solid var(--${good ? 'acc' : last.landed < -0.15 ? 'red' : 'amber'})` } },
          h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, `The room: ${reaction}`),
          h('div', { style: { fontSize: '12.5px', lineHeight: 1.6 } },
            REACTION_TEXT[reaction])),
        Number.isFinite(last.moraleAfter)?h('div.morale-response',{title:'Matchday squad morale before and after your talk'},
          h('small','Squad morale · '+last.moraleBefore+'% → '+last.moraleAfter+'%'),
          h('div',h('i',{style:{width:last.moraleAfter+'%','--before':last.moraleBefore+'%'}}))):null,
        h('p.tiny.muted', { style: { marginTop: '10px' } },
          last.change==null?'Kick off when you are ready.':'Average matchday morale '+(last.change>0?'+':'')+last.change+' percentage points.')));
  }

  const meter = (label, v, lo, hi) => h('div', { style: { marginBottom: '9px' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '11px' } },
      h('span.muted', lo), h('span.muted', hi)),
    h('div', { style: { height: '5px', background: 'var(--panel-3)', borderRadius: '3px',
                        position: 'relative', margin: '4px 0 3px' } },
      h('i', { style: { position: 'absolute', left: `${((v + 1) / 2) * 100}%`,
                        top: '-3px', width: '3px', height: '11px',
                        background: 'var(--good)', transform: 'translateX(-50%)' } })),
    h('div.tiny.dim', { style: { textAlign: 'center' } }, label));

  return panel('Team talk',
    h('div.panel-body',
      ctx ? h('div', { style: { marginBottom: '12px' } },
        meter('How the room sees the tie', ctx.confidence, 'Underdogs', 'Favourites'),
        meter('How much is riding on it', ctx.pressure, 'A free hit', 'Must not slip')) : null,



      h('div', { style: { display: 'grid', gap: '6px' } },
        TALKS.map((t) => h('button.btn.talk', {
          onclick: () => {
            const out = deliverTalk(g, t.id);
            applyTalk(g, out); app.autosave();
            toast(REACTION_TEXT[out.reaction],
              out.landed > 0.12 ? '' : out.landed < -0.15 ? 'bad' : 'warn');
            app.refresh();
          },
        },
          h('div', { style: { fontWeight: 700, fontSize: '13px' } }, t.name),
          h('div.tiny.muted', { style: { lineHeight: 1.5 } }, `“${t.line}”`))))));
}

const row = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center',
           padding: '5px 0', borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label),
   typeof value === 'string' ? h('span.num', value) : value);

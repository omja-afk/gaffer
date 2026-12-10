/* The board room: whether you are safe, what they expect, what you have spent,
 * and what you have won. Three tabs so each question gets a straight answer
 * rather than one long column of panels. */

import { h, icon } from '../../core/dom.js';
import { money, wage, ordinal, fmtDate } from '../../core/fmt.js';
import { panel, pageHead, crest, meter, usageMeter, statStrip, formRun }
  from '../components.js';
import { positionOf, standings } from '../../game/season.js';

export function renderBoard(app) {
  const g = app.game;
  const cs = g.myClubState();
  const me = g.save.manager.clubId;
  const row = g.save.table[me];
  const rec = g.save.manager.record;
  const winPct = rec.p ? rec.w / rec.p : 0;

  const pos = row?.p ? positionOf(g.save.table, me) : null;
  const target = cs.objective.position;
  const onTrack = pos != null && pos <= target;

  return h('div',
    pageHead('The board', `${g.club.name} · ${g.save.manager.name}`),

    g.save.boardPledge ? panel('Board commitment',h('div.panel-body',
      `${g.save.boardPledge.kind === 'youth' ? 'Under-22 minutes' : 'League points'} · ${g.save.boardPledge.progress}/${g.save.boardPledge.target} · ${g.save.boardPledge.status || 'due '+fmtDate(g.startYear,g.save.boardPledge.due % 500,'short')}`)) : null,
    statStrip(
      ['Board confidence', `${Math.round(cs.boardConfidence * 100)}%`,
        confColour(cs.boardConfidence), confWord(cs.boardConfidence)],
      ['Fan confidence', `${Math.round(cs.fanConfidence * 100)}%`,
        confColour(cs.fanConfidence), confWord(cs.fanConfidence)],
      ['Objective', ordinal(target), onTrack ? 'var(--good)' : 'var(--amber)',
        pos ? `currently ${ordinal(pos)}` : 'season not started'],
      ['Record', `${rec.w}-${rec.d}-${rec.l}`, null,
        rec.p ? `${Math.round(winPct * 100)}% won` : 'no games yet'],
      ['Transfer budget', money(cs.budget),
        cs.budget <= 0 ? 'var(--red)' : 'var(--good)',
        `${wage(cs.wageBudget)} wage room`]),

    standing(app, cs, rec, winPct, pos, target));
}

const confColour = (v) => (v > 0.65 ? 'var(--good)' : v > 0.4 ? 'var(--amber)' : 'var(--red)');
const confWord = (v) => (v > 0.75 ? 'delighted' : v > 0.55 ? 'content'
  : v > 0.4 ? 'watching' : v > 0.25 ? 'concerned' : 'close to acting');

/* ------------------------------------------------------------- standing */

function standing(app, cs, rec, winPct, pos, target) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const row = g.save.table[me];

  const confidence = (g.save.confidenceHistory || []).filter(row => row.season === g.seasonLabel);
  const gauge = (label, value, note) => h('div', { style: { marginBottom: '16px' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between',
                        alignItems: 'baseline', marginBottom: '5px' } },
      h('span.tiny.muted.up', label),
      h('span.num', { style: { fontSize: '21px', fontFamily: 'var(--fd)',
                               color: confColour(value) } },
        `${Math.round(value * 100)}%`)),
    h('div.gauge',
      h('i', { style: { width: `${Math.round(value * 100)}%`,
                        background: confColour(value) } }),
      // Where the board starts thinking about a change.
      h('b.gauge-mark', { style: { left: '30%' }, title: 'Danger below here' })),
    note ? h('div.tiny.muted', { style: { marginTop: '4px' } }, note) : null);

  return h('div.grid.g-main',
    h('div.grid',
      panel('Season confidence',h('div.panel-body',
        confidence.length ? h('div.confidence-chart',confidence.map(r=>
          h('span',{title:fmtDate(g.startYear,r.day,'short')+' · Board '+r.board+'% · Fans '+r.fans+'%'},
            h('i',{style:{height:r.board+'%'}}),h('i',{style:{height:r.fans+'%'}})))) : 'The first match will establish the trend.',
        confidence.length ? h('small','Board / Fans · after each match') : null)),
      panel('How they see you', h('div.panel-body',
        gauge('Board confidence', cs.boardConfidence,
          cs.boardConfidence > 0.7
            ? 'They are delighted with the direction of the club.'
            : cs.boardConfidence > 0.45
              ? 'Satisfied, without being thrilled.'
              : cs.boardConfidence > 0.25
                ? 'Concerns have been raised. Results need to improve.'
                : 'Your position is under serious threat.'),
        gauge('Fan confidence', cs.fanConfidence,
          cs.fanConfidence > 0.6 ? 'The stands are with you.'
            : cs.fanConfidence > 0.35 ? 'Patience, but not much of it.'
            : 'The mood on the terraces has turned.'))),

      panel('Your record here', h('div.panel-body',
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)',
                            gap: '14px', marginBottom: '16px' } },
          stat('Played', rec.p), stat('Won', rec.w),
          stat('Drawn', rec.d), stat('Lost', rec.l)),
        h('div.tiny.muted.up', { style: { marginBottom: '4px' } },
          `Win rate ${Math.round(winPct * 100)}%`),
        meter(winPct, 1, 0.45, 0.3),
        row?.form?.length
          ? h('div', { style: { marginTop: '14px' } },
              h('div.tiny.muted.up', { style: { marginBottom: '5px' } }, 'Recent form'),
              formRun(row.form))
          : null))),

    h('div.grid',
      panel('This season\'s brief', h('div.panel-body',
        h('div', { style: { fontFamily: 'var(--fd)', fontSize: '22px', lineHeight: 1.2 } },
          cs.objective.text[0].toUpperCase() + cs.objective.text.slice(1)),
        h('p.tiny.dim', { style: { marginTop: '8px', lineHeight: 1.6 } },
          `They want ${ordinal(target)} or better. You are `
          + `${pos ? ordinal(pos) : 'unplaced'}.`),
        pos != null
          ? h('div', { style: { marginTop: '12px' } },
              h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Against the target'),
              h('span.chip' + (pos <= target ? '.good' : '.bad'),
                pos <= target ? 'On track' : `${pos - target} place`
                  + `${pos - target === 1 ? '' : 's'} short`))
          : null)),

      panel('The division', miniTable(app))));
}

function miniTable(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const rows = standings(g.save.table);
  const idx = rows.findIndex((r) => r.clubId === me);
  const from = Math.max(0, Math.min(idx - 2, rows.length - 6));
  const slice = rows.slice(from, from + 6);
  if (!slice.length) return h('div.empty.tiny', 'Season not started.');

  return h('div', slice.map((r, i) => {
    const c = g.data.clubById.get(r.clubId);
    const mine = r.clubId === me;
    return h('div', {
      style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '6px 14px',
               borderBottom: '1px solid var(--line-soft)',
               background: mine ? 'rgba(0,240,160,.07)' : 'transparent' },
    },
      h('span.num.tiny', { style: { width: '20px', color: 'var(--ink-3)' } },
        String(from + i + 1)),
      crest(c, 20),
      h('span', { style: { flex: 1, fontSize: '12.5px', fontWeight: mine ? 700 : 400 } },
        c?.name),
      h('span.num', String(r.pts)));
  }));
}

/* ------------------------------------------------------------- finances */

export function finances(app, cs) {
  const g = app.game;
  const squad = g.mySquad();
  const wageBill = g.wageBill();
  const owed = (g.save.finance.obligations || []).reduce((a, o) => a + o.amount, 0);

  return h('div.grid.g-main',
    h('div.grid',
      panel('The books', h('div.panel-body',
        line('Transfer budget', money(cs.budget)),
        line('Club balance', money(cs.balance)),
        line('Owed on past deals', owed ? money(owed) : '—'),
        line('Weekly wage bill', wage(wageBill)),
        line('Wage budget', wage(cs.wageBudget)),
        line('Squad value', money(squad.reduce((a, p) => a + (p.live?.value || 0), 0))),
        line('Stadium capacity', g.club.capacity.toLocaleString('en-GB')),
        h('div', { style: { marginTop: '12px' } },
          h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Wage budget used'),
          usageMeter(wageBill, cs.wageBudget)),
        wageBill > cs.wageBudget
          ? h('p.tiny', { style: { color: 'var(--red)', marginTop: '8px', lineHeight: 1.6 } },
              'Over the wage budget. The board have noticed, and it will cost you '
              + 'confidence if it stays that way.')
          : null)),
      panel('Recent business', spending(app))),

    h('div.grid',
      panel('Academy', h('div.panel-body',
        line('Facilities', `${g.academy().facility} of 5`),
        line('Youth coaching', `${g.academy().coaching} of 5`),
        line('In the academy', String(g.academySquad().length)),
        h('p.tiny.dim', { style: { marginTop: '10px', lineHeight: 1.6 } },
          'Upgrades come out of the transfer budget, on the Academy screen.'))),

      owed
        ? panel('Instalments still to pay', h('div.panel-body',
            (g.save.finance.obligations || []).map((o) => h('div', {
              style: { display: 'flex', justifyContent: 'space-between', padding: '5px 0',
                       borderBottom: '1px solid var(--line-soft)' },
            },
              h('span.tiny', o.note || 'Transfer instalment'),
              h('span.num.tiny', money(o.amount)))),
            h('p.tiny.muted', { style: { marginTop: '8px', lineHeight: 1.6 } },
              'Taken off the budget at the start of the season they fall due.')))
        : null));
}

/* -------------------------------------------------------------- history */

export function history(app) {
  const g = app.game;
  const teamName = id => g.data.clubById.get(id ?? g.club.id)?.name || '—';
  return h('div.grid.g2',
    panel('Trophy cabinet',
      g.save.trophies.length
        ? h('div', { style: { padding: '6px 0' } }, g.save.trophies.map((t) =>
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px',
                                padding: '9px 14px',
                                borderBottom: '1px solid var(--line-soft)' } },
              h('span', { style: { color: 'var(--gold)' } }, icon('trophy', 20)),
              h('span', { style: { flex: 1, fontSize: '13.5px' } }, t.name, h('small.dim', ' · '+teamName(t.clubId))),
              h('span.num.muted', t.season))))
        : h('div.empty',
            h('p', 'Empty. For now.'),
            h('p.tiny.muted', 'Win something and it will live here.'))),

    panel('Season by season',
      g.save.history.length
        ? h('table.tbl',
            h('thead', h('tr', h('th', 'Season'), h('th','Club'), h('th.right', 'Pos'),
              h('th.right', 'Pts'), h('th.right', 'W-D-L'))),
            h('tbody', g.save.history.slice().reverse().map((s) =>
              h('tr', h('td.num', s.season), h('td',teamName(s.clubId)),
                h('td.right.num', ordinal(s.position)),
                h('td.right.num', String(s.pts)),
                h('td.right.num.tiny', `${s.w}-${s.d}-${s.l}`)))))
        : h('div.empty', 'Your first season is still in progress.')));
}

function spending(app) {
  const g = app.game;
  const ledger = g.save.finance;
  const current = g.save.seasonNo;
  const dated = (x, i, out) => ({
    ...x, out, season: x.season ?? (current === 0 || (out && i >= (ledger.seasonStart ?? Infinity)) ? current : null)
  });
  const items = [
    ...ledger.spend.map((x, i) => dated(x, i, true)),
    ...ledger.income.map((x, i) => dated(x, i, false)),
  ].sort((a, b) => (b.season ?? -1) - (a.season ?? -1) || b.day - a.day).slice(0, 12);

  if (!items.length) return h('div.empty', 'No transfer business yet.');
  return h('div', items.map((x) => {
    const p = x.playerId ? g.base(x.playerId) : null;
    const label = p?.name
      || (x.kind === 'academy' ? 'Academy investment'
        : x.kind === 'instalment' ? 'Instalments on past deals'
        : x.kind === 'prize money' ? 'League prize money' : 'Club business');
    return h('div', {
      style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '7px 14px',
               borderBottom: '1px solid var(--line-soft)' },
    },
      h('span.tiny.muted', { style: { width: '90px' } },
        x.season == null ? 'Season unrecorded' : fmtDate(g.data.startYear + x.season, x.day).slice(4)),
      h('span', { style: { flex: 1, fontSize: '13px' } }, label),
      h('span.num', { style: { color: x.out ? 'var(--red)' : 'var(--good)' } },
        (x.out ? '−' : '+') + money(x.amount)));
  }));
}

const stat = (label, v) => h('div', { style: { textAlign: 'center' } },
  h('div.tiny.muted.up', label),
  h('div.num', { style: { fontSize: '24px', fontFamily: 'var(--fd)' } }, String(v)));

const line = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '5px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

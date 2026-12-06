/* The board room: objectives, confidence, finances, trophies and career history. */

import { h } from '../../core/dom.js';
import { money, wage, ordinal, fmtDate } from '../../core/fmt.js';
import { panel, pageHead, crest, meter, usageMeter, starRow } from '../components.js';
import { positionOf } from '../../game/season.js';

export function renderBoard(app) {
  const g = app.game;
  const cs = g.myClubState();
  const me = g.save.manager.clubId;
  const row = g.save.table[me];
  const squad = g.mySquad();
  const wageBill = squad.reduce((a, p) => a + (p.live?.contract.wage || 0), 0);
  const rec = g.save.manager.record;
  const winPct = rec.p ? rec.w / rec.p : 0;

  return h('div',
    pageHead('The board', `${g.club.name} · ${g.save.manager.name}`),
    h('div.grid.g-main',
      h('div.grid',
        panel('Your standing',
          h('div.panel-body',
            h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)',
                                gap: '14px', marginBottom: '16px' } },
              stat('Played', rec.p), stat('Won', rec.w),
              stat('Drawn', rec.d), stat('Lost', rec.l)),
            h('div.tiny.muted.up', { style: { marginBottom: '4px' } },
              `Win rate ${Math.round(winPct * 100)}%`),
            meter(winPct, 1, 0.45, 0.3),
            h('div', { style: { marginTop: '16px' } },
              h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Board confidence'),
              meter(cs.boardConfidence, 1, 0.45, 0.25),
              h('div.tiny.muted.up', { style: { margin: '10px 0 4px' } }, 'Fan confidence'),
              meter(cs.fanConfidence, 1, 0.45, 0.25)),
            h('p.tiny.dim', { style: { marginTop: '14px' } },
              cs.boardConfidence > 0.7
                ? 'The board are delighted with the direction of the club.'
                : cs.boardConfidence > 0.45
                  ? 'The board are satisfied, without being thrilled.'
                  : cs.boardConfidence > 0.25
                    ? 'The board have concerns. Results need to improve.'
                    : 'Your position is under serious threat.'))),

        panel('Finances',
          h('div.panel-body',
            line('Transfer budget', money(cs.budget)),
            line('Club balance', money(cs.balance)),
            line('Weekly wage bill', wage(wageBill)),
            line('Wage budget', wage(cs.wageBudget)),
            line('Squad value', money(squad.reduce((a, p) => a + (p.live?.value || 0), 0))),
            line('Stadium capacity', g.club.capacity.toLocaleString('en-GB')),
            h('div', { style: { marginTop: '12px' } },
              h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Wage budget used'),
              usageMeter(wageBill, cs.wageBudget)))),

        panel('Recent business', spending(app))),

      h('div.grid',
        panel('Season objective',
          h('div.panel-body',
            h('div', { style: { fontFamily: 'var(--fd)', fontSize: '20px' } },
              cs.objective.text[0].toUpperCase() + cs.objective.text.slice(1)),
            h('p.tiny.dim', { style: { marginTop: '8px' } },
              `Target: ${ordinal(cs.objective.position)} or better. Currently `
              + `${row?.p ? ordinal(positionOf(g.save.table, me)) : 'unplaced'}.`))),

        panel('Trophy cabinet',
          g.save.trophies.length
            ? h('div', { style: { padding: '6px 0' } }, g.save.trophies.map((t) =>
                h('div', { style: { display: 'flex', justifyContent: 'space-between',
                                    padding: '7px 14px' } },
                  h('span', t.name), h('span.num.muted', t.season))))
            : h('div.empty', 'Empty. For now.')),

        panel('Career history',
          g.save.history.length
            ? h('table.tbl',
                h('thead', h('tr', h('th', 'Season'), h('th.right', 'Pos'),
                  h('th.right', 'Pts'), h('th.right', 'W-D-L'))),
                h('tbody', g.save.history.slice().reverse().map((s) =>
                  h('tr', h('td.num', s.season),
                    h('td.right.num', ordinal(s.position)),
                    h('td.right.num', String(s.pts)),
                    h('td.right.num.tiny', `${s.w}-${s.d}-${s.l}`)))))
            : h('div.empty', 'Your first season is still in progress.')))));
}

function spending(app) {
  const g = app.game;
  const items = [
    ...g.save.finance.spend.map((x) => ({ ...x, out: true })),
    ...g.save.finance.income.map((x) => ({ ...x, out: false })),
  ].sort((a, b) => b.day - a.day).slice(0, 10);

  if (!items.length) return h('div.empty', 'No transfer business yet.');
  return h('div', items.map((x) => {
    const p = g.base(x.playerId);
    return h('div', {
      style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '7px 14px',
               borderBottom: '1px solid var(--line-soft)' },
    },
      h('span.tiny.muted', { style: { width: '54px' } }, fmtDate(g.startYear, x.day, 'short')),
      h('span', { style: { flex: 1, fontSize: '13px' } }, p?.name || '—'),
      h('span.num', { class: x.out ? 'neg' : 'pos' },
        (x.out ? '−' : '+') + money(x.amount)));
  }));
}

const stat = (label, v) => h('div', { style: { textAlign: 'center' } },
  h('div.tiny.muted.up', label),
  h('div.num', { style: { fontSize: '22px' } }, String(v)));

const line = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '5px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

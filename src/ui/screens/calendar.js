/* The season as a month grid, the way you actually think about a fixture list:
 * what is coming this month, how tight the week after the derby looks, and when
 * the window shuts. The flat list is still here on a tab, because scanning every
 * remaining fixture is a different question from planning a month. */

import { h } from '../../core/dom.js';
import { fmtDate, dayToDate } from '../../core/fmt.js';
import { crest, panel, pageHead, subTabs } from '../components.js';
import { renderFixtures } from './competition.js';
import { resultFor, deciderNote } from '../../game/season.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
                'August', 'September', 'October', 'November', 'December'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function renderCalendar(app) {
  const g = app.game;
  const view = app.calView || (app.calView = { tab: window.matchMedia('(max-width:700px)').matches ? 'list' : 'month', month: null });

  // Open on the month you are in, not on July.
  if (!seasonMonths(g).includes(view.month)) view.month = monthKey(g.startYear, g.day);

  const tabs = subTabs(view.tab, (id) => { view.tab = id; app.refresh(); },
    [['month', 'Month'], ['list', 'Fixtures & results']]);

  if (view.tab === 'list') {
    return h('div',
      pageHead('Calendar', g.seasonLabel, tabs),
      renderFixtures(app, { bare: true }));
  }

  return h('div',
    pageHead('Calendar', g.seasonLabel, tabs),
    h('div.grid.calendar-month',
      monthPanel(app, view),
      h('div.grid', { style: { gap: '12px' } },
        windowPanel(app),
        nextUpPanel(app),
        monthSummary(app, view),
        keyPanel())));
}

/* ------------------------------------------------------------ the grid */

const monthKey = (startYear, day) => {
  const { y, m } = dayToDate(startYear, day);
  return y * 12 + m;
};

/** Every day of the season, bucketed by calendar month. */
function seasonMonths(g) {
  const first = monthKey(g.startYear, 0);
  const last = monthKey(g.startYear, g.calendar.seasonEnd);
  const out = [];
  for (let k = first; k <= last; k++) out.push(k);
  return out;
}

function monthPanel(app, view) {
  const g = app.game;
  const months = seasonMonths(g);
  const idx = Math.max(0, months.indexOf(view.month));

  const step = (by) => {
    const next = months[idx + by];
    if (next == null) return;
    view.month = next;
    app.refresh();
  };

  const y = Math.floor(view.month / 12);
  const m = view.month % 12;

  // Day 0 is 1 July of the starting year, so the whole grid is addressed by
  // offset from it rather than by juggling Date objects per cell.
  const firstOfMonth = Math.round((Date.UTC(y, m, 1) - Date.UTC(g.startYear, 6, 1)) / 86400000);
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  // Monday-first grid.
  const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;

  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('div.cal-cell.blank'));
  for (let d = 1; d <= daysInMonth; d++) cells.push(dayCell(app, firstOfMonth + d - 1, d));
  while (cells.length % 7) cells.push(h('div.cal-cell.blank'));

  return h('div.panel',
    h('h3',
      h('button.btn.sm', { onclick: () => step(-1), disabled: idx <= 0 }, '‹'),
      h('span', { style: { minWidth: '160px', textAlign: 'center' } }, `${MONTHS[m]} ${y}`),
      h('button.btn.sm', { onclick: () => step(1), disabled: idx >= months.length - 1 }, '›'),
      h('div.grow'),
      h('button.btn.sm', {
        onclick: () => { view.month = monthKey(g.startYear, g.day); app.refresh(); },
      }, 'Today')),
    h('div', { style: { padding: '10px 12px 12px' } },
      h('p.calendar-hint','Select a future date to simulate all fixtures through that day.'),
      h('div.cal-dow', DOW.map((d) => h('div', d))),
      h('div.cal-grid', cells)));
}

function dayCell(app, day, dayNum) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const today = day === g.day;
  const past = day < g.day;
  const inWindow = (g.calendar.transferWindows || [])
    .some((w) => day >= w.from && day <= w.to);

  const match = matchOn(g, day, me);
  const result = g.save.results.find((r) => r.day === day && r.mine);

  const classes = ['cal-cell'];
  if (today) classes.push('today');
  if (past) classes.push('past');
  if (inWindow) classes.push('window');
  if (match || result) classes.push('has');

  const canJump = day > g.day && day <= g.calendar.seasonEnd && !g.save.sacked;
  const label = 'Simulate through ' + fmtDate(g.startYear, day, 'day');
  const cell = h(`${canJump ? 'button' : 'div'}.${classes.join('.')}`, canJump ? {
    type:'button', 'aria-label':label, title:label, 'data-sim-day':day,
    onclick:() => app.runTo(day),
  } : {},
    h('div.cal-num', String(dayNum)));

  if (result) {
    const mineHome = result.homeId === me;
    const { my, th, letter: r, pens } = resultFor(result, me);
    const settled = deciderNote(result, me);
    const opp = g.data.clubById.get(mineHome ? result.awayId : result.homeId);
    // A shootout is a D on the score, with who went through marked beside it.
    cell.append(h(`div.cal-match.res.${r}`, settled ? { title: settled } : {},
      crest(opp, 16),
      h('span.cal-opp', opp?.name || ''),
      h('span.cal-score', r+' '+my+'–'+th+(pens ? (pens === 'won' ? ' (p W)' : ' (p L)') : result.extraTime ? ' aet' : ''))));
  } else if (match) {
    const opp = g.data.clubById.get(match.home === me ? match.away : match.home);
    cell.append(h('div.cal-match',
      crest(opp, 16),
      h('span.cal-opp', opp?.name || ''),
      h('span.cal-ha', match.home === me ? 'H' : 'A')));
    if (match.comp && match.comp !== g.league.name) {
      cell.append(h('div.cal-comp', match.comp));
    }
  }

  return cell;
}

/** My club's match on a given day, league or cup, if there is one. */
function matchOn(g, day, me) {
  const f = g.fixtureOn(day);
  return f && { ...f, comp: f.competition };
}

/* ----------------------------------------------------------- side panels */

/**
 * The window, and how long you have.
 *
 * It is the clock every transfer decision is made against — "do I go back in
 * for him" is a different question with four days left than with forty — and it
 * was only ever a tinted block on the grid.
 */
function windowPanel(app) {
  const g = app.game;
  const cal = g.calendar;
  const now = g.day;
  const open = g.transferWindow();

  // Either how long this window has left, or how long until the next one opens.
  const next = (cal.transferWindows || [])
    .filter((w) => w.from > now)
    .sort((a, b) => a.from - b.from)[0];

  const days = open ? (open.to - now) + 1 : next ? next.from - now : null;
  const label = open ? 'Until the window shuts'
    : next ? `Until the ${next.name.toLowerCase()} window opens`
    : 'No window left this season';

  return h('div.panel.winpanel',
    h('h3', h('span', open ? `${open.name} window open` : 'Transfer window closed'),
      h('div.grow'),
      h(`span.chip.tiny${open ? '.good' : ''}`, open ? 'OPEN' : 'SHUT')),
    h('div.panel-body', { style: { textAlign: 'center' } },
      days == null
        ? h('p.tiny.dim', label)
        : h('div',
            h('div.winpanel-n', String(days)),
            h('div.tiny.muted.up', { style: { marginTop: '2px' } },
              days === 1 ? 'Day' : 'Days'),
            h('p.tiny.dim', { style: { marginTop: '8px' } }, label))));
}

function nextUpPanel(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const next = g.nextFixture();
  if (!next) return panel('Next up', h('div.empty.tiny', 'Season over.'));

  const opp = g.data.clubById.get(next.home === me ? next.away : next.home);
  const row = g.save.table[opp?.id];
  const away = next.away === me;

  return panel('Next up',
    h('div.panel-body',
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
        crest(opp, 44),
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('div', { style: { fontFamily: 'var(--fd)', fontSize: '18px',
                              textTransform: 'uppercase' } }, opp?.name || '—'),
          h('div.tiny.muted', `${away ? 'Away' : 'Home'} · `
            + fmtDate(g.startYear, next.day, 'day')))),
      row
        ? h('div.tiny.dim', { style: { marginTop: '10px' } },
            `${row.p} played · ${row.pts} pts · ${row.gf}:${row.ga}`)
        : null,
      h('div.tiny.muted', { style: { marginTop: '8px' } },
        `${Math.max(0, next.day - g.day)} day${next.day - g.day === 1 ? '' : 's'} away`)));
}

function monthSummary(app, view) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const y = Math.floor(view.month / 12), m = view.month % 12;
  const first = Math.round((Date.UTC(y, m, 1) - Date.UTC(g.startYear, 6, 1)) / 86400000);
  const len = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

  let games = 0, cups = 0;
  for (let d = first; d < first + len; d++) {
    const mt = matchOn(g, d, me);
    if (!mt) continue;
    games++;
    if (mt.type === 'cup') cups++;
  }
  const played = g.save.results.filter((r) => r.mine && r.day >= first && r.day < first + len);
  const w = played.filter((r) => resultFor(r, me).letter === 'W').length;
  const d = played.filter((r) => resultFor(r, me).letter === 'D').length;
  const pensWon = played.filter((r) => resultFor(r, me).pens === 'won').length;
  const pensLost = played.filter((r) => resultFor(r, me).pens === 'lost').length;

  return panel(`${MONTHS[m]} at a glance`,
    h('div.panel-body',
      line('Matches scheduled', String(games + played.length)),
      line('Cup ties', String(cups + played.filter((r) => r.type === 'cup' || (!r.type && r.competition !== g.league.name)).length)),
      line('Played', `${played.length}`),
      played.length ? line('Record', `${w}W ${d}D ${played.length - w - d}L`
        + (pensWon || pensLost ? ` (pens ${pensWon}W ${pensLost}L)` : '')) : null,
      games >= 7
        ? h('p.tiny', { style: { color: 'var(--amber)', marginTop: '8px', lineHeight: 1.6 } },
            'A heavy month. Recovery sessions and a rotated side will matter.')
        : null));
}

function keyPanel() {
  const swatch = (cls, label) => h('div',
    { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0' } },
    h(`div.cal-key.${cls}`), h('span.tiny.dim', label));

  return panel('Key', h('div.panel-body',
    swatch('k-today', 'Today'),
    swatch('k-window', 'Transfer window open'),
    swatch('k-win', 'Won'), swatch('k-draw', 'Drawn'), swatch('k-loss', 'Lost')));
}

const line = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '4px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

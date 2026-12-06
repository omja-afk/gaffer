/* Inbox: board messages, transfer news, injuries, results. */

import { h, icon } from '../../core/dom.js';
import { fmtDate } from '../../core/fmt.js';
import { panel, pageHead } from '../components.js';

const ICONS = { board: 'board', transfer: 'transfer', injury: 'injury',
                result: 'ball', training: 'train', news: 'doc' };

export function renderInbox(app) {
  const g = app.game;
  const filter = app.inboxFilter || (app.inboxFilter = 'all');
  const all = g.save.inbox;
  const items = filter === 'all' ? all
    : filter === 'unread' ? all.filter((m) => !m.read)
    : all.filter((m) => m.kind === filter);

  const selectedId = app.inboxSel ?? items[0]?.id;
  const selected = all.find((m) => m.id === selectedId) || items[0];
  if (selected) selected.read = true;

  const btn = (id, label) => h(`button.btn.sm${filter === id ? '.on' : ''}`,
    { onclick: () => { app.inboxFilter = id; app.refresh(); } }, label);

  return h('div',
    pageHead('Inbox', `${all.filter((m) => !m.read).length} unread`,
      h('div', { style: { display: 'flex', gap: '5px' } },
        btn('all', 'All'), btn('unread', 'Unread'), btn('board', 'Board'),
        btn('transfer', 'Transfers'), btn('injury', 'Injuries'), btn('result', 'Results')),
      h('button.btn.sm', {
        onclick: () => { all.forEach((m) => { m.read = true; }); app.refresh(); },
      }, 'Mark all read')),

    h('div.grid.g-side',
      h('div.panel', { style: { maxHeight: '72vh', overflowY: 'auto' } },
        items.length ? items.map((m) => h(
          `div.mail${m.read ? '' : '.unread'}`,
          { style: m.id === selected?.id ? { background: 'rgba(0,240,160,.1)' } : {},
            onclick: () => { app.inboxSel = m.id; app.refresh(); } },
          h(`div.mail-ic.${m.kind}`, icon(ICONS[m.kind] || 'doc')),
          h('div.mail-b', h('b', m.title),
            h('p', m.body.length > 90 ? m.body.slice(0, 90) + '…' : m.body),
            h('div.when', fmtDate(g.startYear, m.day, 'short')))))
          : h('div.empty', 'Nothing here.')),

      selected
        ? h('div.panel',
            h('h3', h('span', selected.title), h('div.grow'),
              h('span.tiny.muted', fmtDate(g.startYear, selected.day))),
            h('div.panel-body',
              h('p', { style: { lineHeight: 1.75, fontSize: '14px' } }, selected.body)))
        : h('div.panel', h('div.empty', 'Select a message.'))));
}

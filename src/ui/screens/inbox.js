import { replyOptions, reply } from '../../game/story.js';
/* The inbox: board messages, transfer business, injuries, results and the
 * academy, with the list on the left and the message beside it.
 *
 * The filters are the screen's sub-tabs rather than a row of small buttons,
 * because on a busy save the only way to find anything is to narrow by kind. */

import { h, icon } from '../../core/dom.js';
import { fmtDate, moneyFull } from '../../core/fmt.js';
import { crest, portrait, panel, pageHead, statStrip, subTabs, toast } from '../components.js';

const ICONS = { board: 'board', transfer: 'transfer', injury: 'injury',
                result: 'ball', training: 'train', development: 'train', news: 'doc' };

const KINDS = [
  ['board', 'Board'], ['transfer', 'Transfers'], ['injury', 'Injuries'],
  ['result', 'Results'], ['development', 'Development'], ['training', 'Academy'],
];

export function renderInbox(app) {
  const g = app.game;
  const filter = app.inboxFilter || (app.inboxFilter = 'all');
  const all = g.save.inbox;
  // Older saves filed first-team development under the academy.
  for (const m of all) if (m.kind === 'training' && /has improved|has dipped| can play at |revise potential/.test(m.title)) m.kind = 'development';
  const unread = all.filter((m) => !m.read).length;

  const items = filter === 'all' ? all
    : filter === 'decisions' ? all.filter(m=>replyOptions(g,m).length)
    : filter === 'unread' ? all.filter((m) => !m.read)
    : all.filter((m) => m.kind === filter);

  const selectedId = app.inboxSel ?? items[0]?.id;
  const selected = items.find((m) => m.id === selectedId) || items[0];
  if (selected) selected.read = true;
  const choices = replyOptions(g, selected);
  const sale = selected?.action?.kind === 'sale' && g.save.offersIn.find(o => o.id === selected.action.offer);

  const loan = selected?.action?.kind === 'loan' && g.save.loanOffersIn?.some(o => o.id === selected.action.offer);
  const talk = selected?.action?.kind === 'negotiation' && g.save.negotiations.find(n =>
    n.playerId===selected.action.player && n.deadline===selected.action.deadline && !['dead','done'].includes(n.stage));
  const countOf = (kind) => all.filter((m) => m.kind === kind && !m.read).length;
  const latest = all[0];

  return h('div',
    pageHead('Inbox', `${all.length} message${all.length === 1 ? '' : 's'}`,
      h('button.btn.sm', {
        disabled: !unread,
        onclick: () => { all.forEach((m) => { m.read = true; }); app.refresh(); },
      }, 'Mark all read')),

    statStrip(
      ['Unread', String(unread), unread ? 'var(--acc)' : 'var(--ink-3)',
        unread ? 'waiting on you' : 'all caught up'],
      ['From the board', String(countOf('board')),
        countOf('board') ? 'var(--amber)' : null, 'unread'],
      ['Transfers', String(countOf('transfer')), null, 'unread'],
      ['Injuries', String(countOf('injury')),
        countOf('injury') ? 'var(--red)' : null, 'unread'],
      ['Latest', latest ? fmtDate(g.startYear, latest.day, 'short') : '—', null,
        latest ? latest.title.slice(0, 26) : 'nothing yet']),

    subTabs(filter, (id) => { app.inboxFilter = id; app.inboxSel = null; app.refresh(); },
      [['all', 'All', all.length], ['unread', 'Unread', unread], ['decisions','Chat',all.filter(m=>replyOptions(g,m).length).length],
       ...KINDS.map(([id, label]) => [id, label, countOf(id)])]),

    h('div.grid.g-side', { style: { alignItems: 'start' } },
      h('div.panel', { style: { maxHeight: '68vh', overflowY: 'auto' } },
        items.length
          ? items.map((m) => h(
              `button.mail${m.read ? '' : '.unread'}${m.id === selected?.id ? '.on' : ''}`,
              { onclick: () => { app.inboxSel = m.id; app.refresh(); } },
              h(`div.mail-ic.${m.kind}`, icon(ICONS[m.kind] || 'doc')),
              h('div.mail-b',
                h('b', m.title),
                h('p', m.body.length > 92 ? m.body.slice(0, 92) + '…' : m.body),
                h('div.when', fmtDate(g.data.startYear + (m.season ?? g.save.seasonNo), m.day, 'short')))))
          : h('div.empty', 'Nothing of that kind.')),

      selected
        ? h('div.panel',
            h('h3',
              h('span', { style: { color: 'var(--acc)' } },
                icon(ICONS[selected.kind] || 'doc', 16)),
              h('span', selected.title), h('div.grow'),
              h('span.tiny.muted', fmtDate(g.data.startYear + (selected.season ?? g.save.seasonNo), selected.day))),
            h('div.panel-body.mail-detail',
              h('div.mail-sender',selected.action?.player && g.base(selected.action.player)
                ? portrait(g.base(selected.action.player),48,g.data):crest(g.club,44),
                h('div',h('small','From'),h('strong',({board:'Board office',transfer:'Recruitment desk',training:'Academy staff',development:'Coaching staff',injury:'Medical team',result:'Match analyst'})[selected.kind] || 'Club communications'))),
              h('p', { style: { lineHeight: 1.8, fontSize: '14px' } }, selected.body),
              sale && h('p', sale.previousFee ? 'Revised, funded offer · ' : 'Current funded offer · ', h('strong', moneyFull(sale.fee))),
              selected.reply ? h('p.chip.good', selected.reply) : null,
              choices.map(([id,label]) => h('button.btn', {onclick: () => {
                if (!reply(g,selected,id)) toast('The deal could not be completed on these terms.','warn'); app.autosave(); app.refresh();
              }},label)),
              !choices.length && !selected.reply && selected.action && !talk ? h('p.tiny.muted','This request has closed.') : null,
              (sale || loan || talk || selected.digest || ['training','development','injury','board'].includes(selected.kind)) ? h('button.btn.sm', {onclick: () => {
                if (talk) { app.negotiatingId=talk.playerId; app.go('negotiate'); return; }
                if (selected.kind === 'transfer') app.marketTab = sale || loan ? 'offers' : 'search';
                if (selected.kind === 'development') app.squadView = { ...app.squadView, tab: 'training' };
                app.go(({transfer:'market',training:'academy',development:'squad',injury:'squad',board:'board'})[selected.kind]);
              }}, ({transfer:talk ? 'Resume negotiations' : sale || loan ? 'Review offer' : 'Open scouting',training:'Open academy',development:'Open training',injury:'Review squad',board:'Review objectives'})[selected.kind]) : null))
        : h('div.panel', h('div.empty', 'Select a message.'))));
}

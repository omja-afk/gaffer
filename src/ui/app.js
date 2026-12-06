/* The shell: nav rail, top bar, routing, and the advance-the-day loop. */

import { h, icon, mount, clear } from '../core/dom.js';
import { money, fmtDate, ordinal } from '../core/fmt.js';
import { crest, toast, modal, closeModal } from './components.js';
import { saveGame, getSettings } from '../game/save.js';
import { maybeSync } from '../game/cloudsync.js';
import { positionOf } from '../game/season.js';

import { renderHub } from './screens/hub.js';
import { renderSquad } from './screens/squad.js';
import { renderTable } from './screens/competition.js';
import { renderCalendar } from './screens/calendar.js';
import { renderStats } from './screens/stats.js';
import { renderAcademy } from './screens/academy.js';
import { renderMarket } from './screens/market.js';
import { renderInbox } from './screens/inbox.js';
import { renderBoard } from './screens/board.js';
import { renderSettings } from './screens/settings.js';
import { renderMatchday } from './screens/matchday.js';
import { renderPreMatch } from './screens/prematch.js';
import { renderNegotiate } from './screens/negotiate.js';

const NAV = [
  { id: 'hub', label: 'Hub', icon: 'home', render: renderHub },
  { id: 'squad', label: 'Squad', icon: 'squad', render: renderSquad },
  { id: 'table', label: 'Table', icon: 'table', render: renderTable },
  { id: 'calendar', label: 'Calendar', icon: 'calendar', render: renderCalendar },
  { id: 'stats', label: 'Stats', icon: 'chart', render: renderStats },
  { id: 'market', label: 'Transfers', icon: 'transfer', render: renderMarket },
  { id: 'academy', label: 'Academy', icon: 'train', render: renderAcademy },
  { id: 'inbox', label: 'Inbox', icon: 'mail', render: renderInbox, badge: (g) => g.unread() },
  { id: 'board', label: 'Board', icon: 'board', render: renderBoard },
  { id: 'settings', label: 'Options', icon: 'cog', render: renderSettings },
];

/* Reachable screens that are not on the rail: you get to them from the flow of
   the game, not by clicking a nav button. */
const OFF_RAIL = {
  prematch: { id: 'prematch', label: 'Matchday', render: renderPreMatch },
  negotiate: { id: 'negotiate', label: 'Negotiation', render: renderNegotiate },
};

export class App {
  constructor(root, game, data) {
    this.root = root;
    this.game = game;
    this.data = data;
    this.screen = 'hub';
    this.scrollMemory = {};
  }

  /* --------------------------------------------------------- rendering */

  render() {
    const g = this.game;

    if (g.save.pendingMatch && this.screen === 'matchday') {
      mount(this.root, renderMatchday(this));
      return;
    }

    this.contentEl = h('div.content');
    mount(this.root, h('div.shell', this.clubBar(), this.tabBar(), this.contentEl));
    this.renderScreen();
  }

  /* The band across the top: who you are, what you have, and the one button
     that moves the game forward. */
  clubBar() {
    const g = this.game;
    const cs = g.myClubState();
    const pos = positionOf(g.save.table, g.save.manager.clubId);
    const next = g.nextFixture();
    const hasMatch = !!g.save.pendingMatch;

    const label = hasMatch
      ? (this.screen === 'prematch' ? 'Kick Off' : 'Matchday')
      : next && next.day === g.day + 1 ? 'To Matchday'
      : 'Advance';

    const stat = (cap, value, accent) => h('div.cb-stat',
      h('label', cap), h('b', { style: accent ? { color: accent } : {} }, value));

    return h('header.clubbar',
      h('div.cb-mark', 'GAFFER'),
      h('div.cb-club', crest(g.club, 40),
        h('div.cb-names',
          h('b', g.club.name),
          h('i', `${g.save.manager.name} · ${g.league.name}`))),
      h('div.cb-stats',
        stat('Position', g.save.table[g.save.manager.clubId]?.p ? ordinal(pos) : '—'),
        stat('Budget', money(cs.budget), cs.budget <= 0 ? 'var(--red)' : null),
        stat('Date', fmtDate(g.startYear, g.day, 'short')),
        stat('Season', g.seasonLabel)),
      h('div.grow'),
      g.transferWindow()
        ? h('span.chip.good', `${g.transferWindow().name} window`) : null,
      h(`button.btn-advance${hasMatch ? '.match' : ''}`,
        { onclick: () => this.advance(), disabled: !!g.save.sacked },
        label, icon(hasMatch ? 'play' : 'next')));
  }

  /* FC's shape: one horizontal row of tabs under the club band, not a rail. */
  tabBar() {
    return h('nav.tabbar', NAV.map((n) => {
      const count = n.badge ? n.badge(this.game) : 0;
      return h(`button.tab${this.screen === n.id ? '.on' : ''}`,
        { onclick: () => this.go(n.id) },
        icon(n.icon, 16), h('span', n.label),
        count ? h('span.pip', count > 9 ? '9+' : String(count)) : null);
    }));
  }

  renderScreen() {
    const nav = OFF_RAIL[this.screen] || NAV.find((n) => n.id === this.screen) || NAV[0];
    clear(this.contentEl);
    try {
      this.contentEl.appendChild(nav.render(this));
    } catch (err) {
      console.error(err);
      this.contentEl.appendChild(h('div.empty',
        h('p', 'Something went wrong drawing this screen.'),
        h('pre.tiny.muted', String(err && err.stack || err))));
    }
    this.contentEl.scrollTop = this.scrollMemory[this.screen] || 0;
    this.contentEl.onscroll = () => { this.scrollMemory[this.screen] = this.contentEl.scrollTop; };
  }

  go(screen) {
    this.screen = screen;
    this.render();
  }

  /** Re-draw the current screen, and the chrome that reflects its state. */
  refresh() {
    if (this.screen === 'matchday') return;
    const bar = this.root.querySelector('.clubbar');
    if (bar) bar.replaceWith(this.clubBar());
    const tabs = this.root.querySelector('.tabbar');
    if (tabs) tabs.replaceWith(this.tabBar());
    this.renderScreen();
  }

  /* ----------------------------------------------------------- advance */

  advance() {
    const g = this.game;
    if (g.save.sacked) return;

    if (g.save.pendingMatch) {
      // The build-up first: the XI is still editable there and the team talk is
      // worth real morale, so dropping straight into kick-off would skip both.
      this.screen = this.screen === 'prematch' ? 'matchday' : 'prematch';
      this.render();
      return;
    }

    const issues = g.lineupIssues().filter((i) => i.kind === 'bad');
    const next = g.nextFixture();
    if (issues.length && next && next.day <= g.day + 2 && getSettings().confirmAdvance) {
      modal({
        title: 'Your side has a problem',
        size: 'narrow',
        body: h('div',
          h('p.dim', 'There is a match coming up and the selected XI is not legal:'),
          h('ul', issues.slice(0, 5).map((i) => h('li', i.text))),
          h('p.dim.tiny', 'Advance anyway and the assistant will pick for you.')),
        actions: [
          h('button.btn', { onclick: () => { closeModal(); this.go('tactics'); } }, 'Fix selection'),
          h('button.btn.pri', { onclick: () => { closeModal(); this.doAdvance(); } }, 'Advance anyway'),
        ],
      });
      return;
    }
    this.doAdvance();
  }

  doAdvance() {
    const g = this.game;
    const out = g.advance();

    if (out.seasonEnd) {
      this.showSeasonEnd(out.seasonEnd);
      return;
    }
    if (out.match) {
      this.screen = 'prematch';
      this.render();
      this.autosave();
      return;
    }
    if (g.save.sacked) {
      this.render();
      this.showSacked();
      return;
    }
    this.refresh();
    this.autosave();
  }

  autosave() {
    if (!getSettings().autoSave) return;
    const r = saveGame(this.game);
    if (!r.ok) toast(r.error, 'bad');
    // Throttled inside; a career is too big to push on every advanced day.
    maybeSync(this.game);
  }

  /* -------------------------------------------------------- end states */

  showSeasonEnd(info) {
    const g = this.game;
    this.render();
    modal({
      title: `${g.seasonLabel} — season over`,
      size: 'narrow',
      body: h('div',
        h('div.hero-stats', { style: { marginBottom: '16px', justifyContent: 'space-between' } },
          h('div.hero-stat', { style: { textAlign: 'left' } },
            h('label', 'Final position'), h('b', ordinal(info.position))),
          h('div.hero-stat', h('label', 'Points'),
            h('b', String(g.save.table[g.save.manager.clubId].pts))),
          h('div.hero-stat', h('label', 'Prize money'), h('b', money(info.prize)))),
        h('p', info.met
          ? `You met the board's target. ${info.outcome.label}.`
          : `The board wanted ${g.myClubState().objective.text}. ${info.outcome.label}.`),
        g.save.trophies.length
          ? h('p.dim', `Trophies in the cabinet: `
              + g.save.trophies.map((t) => `${t.name} (${t.season})`).join(', '))
          : null,
      ),
      actions: [
        h('button.btn.pri', {
          onclick: () => {
            closeModal();
            g.startNextSeason();
            this.screen = 'hub';
            this.render();
            this.autosave();
          },
        }, 'Start next season'),
      ],
    });
  }

  showSacked() {
    modal({
      title: 'You have been dismissed',
      size: 'narrow',
      body: h('div',
        h('p', `Your spell at ${this.game.club.name} is over. `
          + `Final record: ${this.game.save.manager.record.w}W `
          + `${this.game.save.manager.record.d}D ${this.game.save.manager.record.l}L.`),
        h('p.dim', 'Start a fresh career from the main menu.')),
      actions: [h('button.btn.pri', { onclick: () => location.reload() }, 'Back to the menu')],
    });
  }
}

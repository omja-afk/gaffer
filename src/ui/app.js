/* The shell: nav rail, top bar, routing, and the advance-the-day loop. */

import { h, icon, mount, clear } from '../core/dom.js';
import { money, fmtDate, ordinal } from '../core/fmt.js';
import { crest, toast, modal, closeModal } from './components.js';
import { saveGame, getSettings } from '../game/save.js';
import { maybeSync } from '../game/cloudsync.js';
import { positionOf } from '../game/season.js';

import { renderHub } from './screens/hub.js';
import { renderSquad } from './screens/squad.js';
import { renderTactics } from './screens/tactics.js';
import { renderTable, renderFixtures } from './screens/competition.js';
import { renderMarket } from './screens/market.js';
import { renderInbox } from './screens/inbox.js';
import { renderBoard } from './screens/board.js';
import { renderSettings } from './screens/settings.js';
import { renderMatchday } from './screens/matchday.js';

const NAV = [
  { id: 'hub', label: 'Hub', icon: 'home', render: renderHub },
  { id: 'squad', label: 'Squad', icon: 'squad', render: renderSquad },
  { id: 'tactics', label: 'Tactics', icon: 'tactics', render: renderTactics },
  { id: 'table', label: 'Table', icon: 'table', render: renderTable },
  { id: 'fixtures', label: 'Fixtures', icon: 'calendar', render: renderFixtures },
  { id: 'market', label: 'Transfers', icon: 'transfer', render: renderMarket },
  { id: 'inbox', label: 'Inbox', icon: 'mail', render: renderInbox, badge: (g) => g.unread() },
  { id: 'board', label: 'Board', icon: 'board', render: renderBoard },
  { id: 'settings', label: 'Options', icon: 'cog', render: renderSettings },
];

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

    this.railEl = h('nav.rail',
      h('div.rail-logo', 'GF'),
      NAV.slice(0, 6).map((n) => this.railBtn(n)),
      h('div.rail-sep'),
      NAV.slice(6).map((n) => this.railBtn(n)),
    );

    this.contentEl = h('div.content');
    const shell = h('div.shell',
      this.railEl,
      h('div.main', this.topbar(), this.contentEl));

    mount(this.root, shell);
    this.renderScreen();
  }

  railBtn(n) {
    const count = n.badge ? n.badge(this.game) : 0;
    return h(`button.rail-btn${this.screen === n.id ? '.on' : ''}`,
      { onclick: () => this.go(n.id), title: n.label },
      icon(n.icon), h('span', n.label),
      count ? h('span.pip', count > 9 ? '9+' : String(count)) : null);
  }

  topbar() {
    const g = this.game;
    const cs = g.myClubState();
    const pos = positionOf(g.save.table, g.save.manager.clubId);
    const next = g.nextFixture();
    const hasMatch = !!g.save.pendingMatch;

    const label = hasMatch ? 'Play Match'
      : next && next.day === g.day + 1 ? 'To Matchday'
      : 'Advance';

    return h('header.topbar',
      h('div.tb-club', crest(g.club, 34),
        h('div.tb-names', h('b', g.club.name),
          h('i', `${g.save.manager.name} · ${g.league.name}`))),
      h('div.tb-stat', h('label', 'Position'),
        h('b', g.save.table[g.save.manager.clubId]?.p ? ordinal(pos) : '—')),
      h('div.tb-stat', h('label', 'Transfer budget'), h('b', money(cs.budget))),
      h('div.tb-stat', h('label', 'Date'),
        h('b', fmtDate(g.startYear, g.day, 'short'))),
      h('div.tb-stat', h('label', 'Season'), h('b', g.seasonLabel)),
      h('div.tb-spacer'),
      g.transferWindow()
        ? h('span.chip.good', `${g.transferWindow().name} window open`) : null,
      h(`button.btn-advance${hasMatch ? '.match' : ''}`,
        { onclick: () => this.advance(), disabled: !!g.save.sacked },
        label, icon(hasMatch ? 'play' : 'next')),
    );
  }

  renderScreen() {
    const nav = NAV.find((n) => n.id === this.screen) || NAV[0];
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

  /** Re-draw the current screen without rebuilding the shell. */
  refresh() {
    if (this.screen === 'matchday') return;
    const bar = this.root.querySelector('.topbar');
    if (bar) bar.replaceWith(this.topbar());
    const rail = this.root.querySelector('.rail');
    if (rail) {
      clear(rail);
      rail.append(h('div.rail-logo', 'GF'),
        ...NAV.slice(0, 6).map((n) => this.railBtn(n)),
        h('div.rail-sep'),
        ...NAV.slice(6).map((n) => this.railBtn(n)));
    }
    this.renderScreen();
  }

  /* ----------------------------------------------------------- advance */

  advance() {
    const g = this.game;
    if (g.save.sacked) return;

    if (g.save.pendingMatch) {
      this.screen = 'matchday';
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
      this.screen = 'matchday';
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

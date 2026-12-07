import { sound } from '../core/audio.js';
/* The shell: nav rail, top bar, routing, and the advance-the-day loop. */

import { h, icon, mount, clear } from '../core/dom.js';
import { money, fmtDate, ordinal } from '../core/fmt.js';
import { crest, toast, modal, closeModal } from './components.js';
import { saveGame, getSettings } from '../game/save.js';
import { maybeSync } from '../game/cloudsync.js';
import { positionOf } from '../game/season.js';

import { renderHub } from './screens/hub.js';
import { renderTactics } from './screens/tactics.js';
import { renderSquad } from './screens/squad.js';
import { renderClub } from './screens/club.js';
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
  { id: 'tactics',label:'Tactics',icon:'tactics',render:renderTactics },
  { id: 'table', label: 'Table', icon: 'table', render: renderTable },
  { id: 'calendar', label: 'Calendar', icon: 'calendar', render: renderCalendar },
  { id: 'stats', label: 'Stats', icon: 'chart', render: renderStats },
  { id: 'market', label: 'Transfers', icon: 'transfer', render: renderMarket },
  { id: 'academy', label: 'Academy', icon: 'train', render: renderAcademy },
  { id: 'inbox', label: 'Inbox', icon: 'mail', render: renderInbox, badge: (g) => g.unread() },
  { id: 'club', label: 'Club', icon: 'shield', render: renderClub },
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
    this.keys=e=>{
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input,textarea,select,[contenteditable=true]') || document.querySelector('.modal')) return;
      if(e.key==='?') { e.preventDefault(); this.shortcutHelp(); return; }
      if(this.screen==='matchday') {
        if (/^[1-3]$/.test(e.key)) this.root.querySelectorAll('.md-chance.on .md-call')[Number(e.key)-1]?.click();
        if(e.key.toLowerCase()==='s' && !this.liveMatch?.state.finished) this.root.querySelector('.md-foot .btn:last-child:not(:disabled)')?.click();
      } else if(e.key==='Escape' && this.screen!=='hub') this.go(this.screen==='negotiate'?'market':'hub');
      else if(e.code==='Space' && !e.target.closest?.('button,a,summary') && !this.game.save.pendingMatch) {e.preventDefault();this.advance();}
    };
  }

  /* --------------------------------------------------------- rendering */

  shortcutHelp() {
    const wasPlaying=this.screen==='matchday' && this.matchUI?.playing;
    if (wasPlaying) this.matchUI.stop();
    modal({title:'Keyboard shortcuts',size:'narrow',body:h('dl.shortcuts',
      [['Space','Advance one day'],['1 / 2 / 3','Choose a key-moment action'],['S','Open substitutions during a match'],['Esc','Close dialog or go back'],['?','Show shortcuts']].map(([k,v])=>h('div',h('dt',k),h('dd',v)))),
      onClose:()=>{if(wasPlaying)this.matchUI.play();}});
  }

  render() {
    if(this.root.activeKeys!==this.keys) {
      document.removeEventListener('keydown',this.root.activeKeys);
      document.addEventListener('keydown',this.keys); this.root.activeKeys=this.keys;
    }
    document.documentElement.classList.toggle('large-text',getSettings().textSize==='large');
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
      ? (this.screen === 'prematch' ? 'Play match' : 'Matchday')
      : next && next.day === g.day + 1 ? 'To Matchday'
      : 'Advance · ' + fmtDate(g.startYear, g.day + 1, 'short');

    const stat = (cap, value, accent) => h('div.cb-stat',
      h('label', cap), h('b', { style: accent ? { color: accent } : {} }, value));

    return h('header.clubbar',
      h('div.cb-mark', 'GAFFER'),
      h('div.cb-club', crest(g.club, 40), h('span.manager-avatar',{class:(g.save.manager.avatar || 'Tracksuit').toLowerCase().replaceAll(' ','-'),title:g.save.manager.avatar || 'Tracksuit'}),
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
        label, icon(hasMatch ? 'play' : 'next')),
      // Advancing a day at a time through a quiet fortnight is the sort of
      // clicking the games let you skip.
      !hasMatch && h('button.btn-jump', {
        onclick: () => this.askJump(), disabled: !!g.save.sacked || hasMatch,
        title: 'Advance to a date',
      }, icon('calendar'), 'Advance options'));
  }

  /** Run the days forward to a chosen point. */
  askJump() {
    const g = this.game;
    const next = g.nextFixture();
    const win = g.transferWindow();

    const choice = (label, note, toDay) => h('button.btn.talk', {
      disabled: toDay == null || toDay <= g.day,
      onclick: () => { closeModal(); this.runTo(toDay); },
    },
      h('div', { style: { fontWeight: 700, fontSize: '13px' } }, label),
      h('div.tiny.muted', note));

    const endOfWeek = g.day + (7 - (g.day % 7) || 7);

    modal({
      title: 'Advance to',
      size: 'narrow',
      body: h('div',
        h('p.tiny.dim', { style: { marginBottom: '12px', lineHeight: 1.6 } },
          'Training and transfer business continue each day. The calendar stops before every one of your matches.'),
        h('div', { style: { display: 'grid', gap: '6px' } },
          choice('The next day', fmtDate(g.startYear, g.day + 1, 'day'), g.day + 1),
          choice('End of the week', fmtDate(g.startYear, endOfWeek, 'day'), endOfWeek),
          next
            ? choice('The next match',
                `${fmtDate(g.startYear, next.day, 'day')} — `
                + `${g.data.clubById.get(next.home === g.save.manager.clubId
                    ? next.away : next.home)?.name}`,
                next.day)
            : null,
          win
            ? choice('The window shutting',
                `${fmtDate(g.startYear, win.to, 'day')} — last day of the `
                + `${win.name.toLowerCase()} window`, win.to)
            : choice('The window opening',
                (() => {
                  const nextWin = (g.calendar.transferWindows || [])
                    .find((w) => w.from > g.day);
                  return nextWin ? fmtDate(g.startYear, nextWin.from, 'day') : 'none left';
                })(),
                (g.calendar.transferWindows || []).find((w) => w.from > g.day)?.from),
          choice('End of the season', fmtDate(g.startYear, g.calendar.seasonEnd, 'day'),
            g.calendar.seasonEnd))),
      actions: [h('button.btn', { onclick: () => closeModal() }, 'Cancel')],
    });
  }

  async runTo(targetDay) {
    const g = this.game;
    if (this.advancing || g.save.sacked || this.screen === 'matchday') return;
    this.advancing = true;
    const start = g.day;
    const mail = g.save.inbox[0]?.id;
    const button = this.root.querySelector('.btn-advance');
    if (button) { button.disabled = true; button.textContent = 'Advancing…'; }
    try {
      await new Promise((resolve) => setTimeout(resolve, 25));
      let out = {};
      while (!g.save.pendingMatch && g.day < targetDay && !g.save.sacked) {
        out = g.advance();
        if (out.seasonEnd) break;
        if ((g.day - start) % 7 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (out.seasonEnd) this.showSeasonEnd(out.seasonEnd);
      else if (g.save.sacked) { this.render(); this.showSacked(); }
      else if (g.save.pendingMatch) this.go('prematch');
      else this.refresh();
      this.autosave();
      if (g.day > start) {
        const index = g.save.inbox.findIndex((m) => m.id === mail);
        const count = index < 0 ? g.save.inbox.length : index;
        sound(count ? 'inbox' : 'day');
        toast(`${fmtDate(g.startYear, g.day, 'day')} · ${count} new messages${g.save.pendingMatch ? ' · Matchday' : ''}`);
      }
    } finally { this.advancing = false; }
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
    if (g.save.sacked || this.advancing || performance.now() < (this.advanceAfter || 0)) return;
    this.advanceAfter = performance.now() + 400;

    if (g.save.pendingMatch) {
      // The build-up first: the XI is still editable there and the team talk is
      // worth real morale, so dropping straight into kick-off would skip both.
      if (this.screen === 'prematch') return this.kickoff();
      this.screen = 'prematch';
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
          h('button.btn', { onclick: () => { closeModal(); this.squadView = { tab: 'pitch' }; this.go('squad'); } }, 'Fix selection'),
          h('button.btn.pri', { onclick: () => { closeModal(); g.autoSelect(); this.doAdvance(); } }, 'Advance anyway'),
        ],
      });
      return;
    }
    this.doAdvance();
  }

  doAdvance() {
    return this.runTo(this.game.day + 1);
  }

  kickoff() {
    if (this.screen !== 'prematch' || !this.game.save.pendingMatch) return;
    const g = this.game;
    if (g.lineupIssues().some((i) => i.kind === 'bad')) {
      g.autoSelect();
      if (g.lineupIssues().some((i) => i.kind === 'bad')) {
        toast('Fewer than eleven eligible players. Promote or sign cover before kickoff.', 'warn');
        this.refresh(); return;
      }
      toast('Assistant replaced unavailable starters.');
    }
    this.go('matchday');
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
      size: 'wide', className:'season-review',
      body: h('div', h('div.career-moment', crest(g.club,64), h('div',h('small',g.seasonLabel),h('h2',info.outcome.label))),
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

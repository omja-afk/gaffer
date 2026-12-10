import { sections, currentSection, sectionItem } from './sections.js';
import { managerFigure } from './manager.js';
import { replyOptions } from '../game/story.js';
import { resultFor } from '../game/season.js';
import { renderFixtures } from './screens/competition.js';
import { renderBriefing } from './screens/hub.js';
import { showMoment, momentHistory } from './screens/splash.js';
import { budgetOverview, myCareer, browseJobs, managerProfile, officeFrame } from './screens/office.js';
import { sound, audioGesture, mix } from '../core/audio.js';
import { setMood, setIntensity, stinger, simTick, duckMusic, musicGesture, releaseHold } from '../core/music.js';
/* The shell: nav rail, top bar, routing, and the advance-the-day loop. */

import { h, icon, mount, clear } from '../core/dom.js';
import { money, fmtDate, ordinal } from '../core/fmt.js';
import { crest, toast, modal, closeModal } from './components.js';
import { getSettings, setSetting } from '../game/save.js';
import { scheduleSave, saveNow } from '../game/cloudsync.js';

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

const screens = {
  hub:renderHub, briefing:renderBriefing, table:renderTable, fixtures:renderFixtures, stats:renderStats,
  inbox:renderInbox, squad:renderSquad, tactics:renderTactics, academy:renderAcademy, market:renderMarket,
  transfersHistory:app=>h('section.office-career',h('h1','Transfer History'),momentHistory(app,true)),
  finances:budgetOverview, calendar:renderCalendar, career:myCareer, jobs:browseJobs, board:renderBoard,
  manager:managerProfile, club:renderClub, settings:renderSettings, prematch:renderPreMatch, negotiate:renderNegotiate
};

function rememberControl(root) {
  const el=document.activeElement;
  if(!root.contains(el) || !el.matches('button,select,input,[role=button],summary'))return ()=>{};
  const name=node=>node.getAttribute('aria-label') || node.getAttribute('name') || node.textContent.trim();
  const label=name(el);
  return ()=>{
    if(el.isConnected || document.querySelector('.modal') || !label)return;
    const replacement=[...root.querySelectorAll(el.tagName)].find(n=>name(n)===label && !n.disabled);
    replacement?.focus({preventScroll:true});
  };
}

export class App {
  constructor(root, game, data) {
    this.root = root;
    this.game = game;
    this.data = data;
    this.screen = 'hub';
    this.scrollMemory = {};
    this.onModalClosed=()=>queueMicrotask(()=>this.presentNext());
    this.keys=e=>{
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input,textarea,select,[contenteditable=true]') || document.querySelector('.modal')) return;
      const nav=e.target.closest?.('nav');
      if(nav && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        const items=[...nav.querySelectorAll('button:not(:disabled)')];
        const i=items.indexOf(e.target.closest('button'));
        if(i>=0){e.preventDefault();items[(i+(e.key==='ArrowRight'?1:-1)+items.length)%items.length].focus();return;}
      }
      if(this.screen!=='matchday' && ['[',']'].includes(e.key)) {e.preventDefault();this.cycleSection(e.key===']'?1:-1);return;}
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
      [['[ / ]','Previous / next career section'],['Space','Advance one day'],['1 / 2 / 3','Choose a key-moment action'],['S','Open substitutions during a match'],['Esc','Close dialog or go back'],['?','Show shortcuts']].map(([k,v])=>h('div',h('dt',k),h('dd',v)))),
      onClose:()=>{if(wasPlaying)this.matchUI.play();}});
  }

  render() {
    if(this.root.activeKeys!==this.keys) {
      document.removeEventListener('career-dialog-closed',this.root.activeMomentListener);
      this.root.activeMomentListener=this.onModalClosed;
      document.addEventListener('career-dialog-closed',this.onModalClosed);
      document.removeEventListener('keydown',this.root.activeKeys);
      document.addEventListener('keydown',this.keys); this.root.activeKeys=this.keys;
    }
    document.documentElement.classList.toggle('large-text',getSettings().textSize==='large');
    const g = this.game;

    if (g.save.pendingMatch && this.screen === 'matchday') {
      mount(this.root, renderMatchday(this));
      this.scoreMood();
      return;
    }

    this.contentEl = h('div.content');
    mount(this.root, h('div.shell.career-shell',{style:{'--club-accent':g.club.colours?.[0] || '#39897d'}},
      this.clubBar(), this.tabBar(), this.contentEl));
    this.renderScreen();
    // A dismissal can land after a live match as well as on a calendar jump; in
    // both cases the next step is choosing where to go, not a greyed-out button.
    if (g.save.sacked && !document.querySelector('.scrim')) queueMicrotask(() => this.showSacked());
    this.scoreMood();
  }

  /* The score follows the career: calm menus that brighten or darken with
     form, tension before a match and in the window, drive while simulating. */
  scoreMood() {
    const g = this.game;
    if (this.screen === 'matchday') { duckMusic(true); return; }
    duckMusic(false);
    if (this.advancing) return setMood('sim');
    if (g.save.sacked) return setMood('gloom');
    if (this.screen === 'prematch') return setMood('matchday');
    if (this.screen === 'market' && g.transferWindow()) return setMood('transfer');
    const pts = this.recentPoints();
    const avg = pts.length ? pts.reduce((a, b) => a + b, 0) / pts.length : 1.5;
    setMood(avg >= 2.2 ? 'menuHigh' : avg <= 0.9 ? 'menuLow' : 'menu', { intensity: 0.3 + avg / 6 });
  }
  recentPoints(n = 5) {
    const g = this.game, me = g.club.id;
    return g.save.results.filter((r) => r.mine).slice(-n).map((r) => resultFor(r, me).points);
  }

  /* The band across the top: who you are, what you have, and the one button
     that moves the game forward. */
  clubBar() {
    const g = this.game;
    const s=g.save,m=s.manager,hasMatch=!!s.pendingMatch;
    const chats=s.inbox.filter(x=>replyOptions(g,x).length);
    const inbox=(mode)=>{
      this.inboxFilter=mode==='chat'?'decisions':'all'; this.inboxSel=null; this.go('inbox');
    };
    return h('header.clubbar',h('b.career-wordmark',h('span',h('small','The'),'Special One')),h('div.cb-identity',crest(g.club,37),h('div',h('strong',g.club.name),h('small',g.seasonLabel+' · '+g.league.name)),
      h('button.club-favourite',{'aria-label':'Favourite club','aria-pressed':String(!!m.favourite),title:'Favourite club',onclick:e=>{
        m.favourite=!m.favourite;e.currentTarget.textContent=m.favourite?'★':'☆';e.currentTarget.setAttribute('aria-pressed',String(m.favourite));this.autosave();
      }},m.favourite?'★':'☆')),
      h('div.cb-manager',managerFigure(m),h('span',m.name)),
      h('div.cb-actions',h('time',fmtDate(g.startYear,g.day,'day')),
        h('button',{onclick:()=>inbox('all')},icon('mail',15),'Inbox',h('b',String(g.unread()))),
        h('button',{onclick:()=>inbox('chat')},icon('doc',15),'Chat',h('b',String(chats.length))),
        h('button.btn-sound', {'aria-pressed': String(!getSettings().muted), 'aria-label': getSettings().muted ? 'Turn sound on' : 'Turn sound off',
          title: getSettings().muted ? 'Sound off' : 'Sound on', onclick: (e) => {
            setSetting('muted', !getSettings().muted); audioGesture(); mix(); musicGesture();
            const on = !getSettings().muted;
            e.currentTarget.setAttribute('aria-pressed', String(on));
            e.currentTarget.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
            e.currentTarget.replaceChildren(icon(on ? 'sound' : 'mute', 17));
          }}, icon(getSettings().muted ? 'mute' : 'sound', 17)),
        h('button.btn-advance',{onclick:()=>this.advance(),disabled:!!s.sacked},hasMatch?(this.screen==='prematch'?'Play match':'Matchday'):'Next day',icon('next',17)),
        this.screen !== 'matchday' && h('button.btn-jump',{onclick:()=>this.askJump(),disabled:!!s.sacked,'aria-label':'Advance options',title:'Choose a date'},icon('calendar',17))));
  }

  /** Run the days forward to a chosen point. */
  askJump() {
    if (this.advancing) return;
    const g = this.game;
    const next = g.nextFixture();
    const win = g.transferWindow();

    const choice = (label, note, toDay, playMatch = false) => h('button.btn.talk', {
      disabled: toDay == null || (toDay <= g.day && !(playMatch && g.save.pendingMatch)),
      onclick: () => { closeModal(); this.runTo(toDay, { playMatch }); },
    },
      h('div', { style: { fontWeight: 700, fontSize: '13px' } }, label),
      h('div.tiny.muted', note));

    const endOfWeek = g.day + (7 - (g.day % 7) || 7);

    modal({
      title: 'Advance to',
      size: 'narrow',
      body: h('div',
        h('p.tiny.dim', { style: { marginBottom: '12px', lineHeight: 1.6 } },
          'Date jumps simulate fixtures, training and transfers through the selected date. Choose the next match to manage it yourself.'),
        h('div', { style: { display: 'grid', gap: '6px' } },
          h('button.btn.talk',{onclick:()=>{
            closeModal();this.calView={tab:'month',month:null};this.go('calendar');
          }},icon('calendar',16),'Choose a calendar date'),
          choice('The next day', fmtDate(g.startYear, g.day + 1, 'day'), g.day + 1),
          choice('End of the week', fmtDate(g.startYear, endOfWeek, 'day'), endOfWeek),
          next
            ? choice('The next match',
                `${fmtDate(g.startYear, next.day, 'day')} — `
                + `${g.data.clubById.get(next.home === g.save.manager.clubId
                    ? next.away : next.home)?.name}`,
                next.day, true)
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

  async runTo(targetDay, { playMatch = false } = {}) {
    const g = this.game;
    if (this.advancing || g.save.sacked || this.screen === 'matchday' || !Number.isInteger(targetDay) || targetDay < g.day) return;
    this.advancing = true;
    const start = g.day;
    const mail = g.save.inbox[0]?.id;
    const button = this.root.querySelector('.btn-advance');
    if (button) { button.disabled = true; button.textContent = 'Advancing…'; }
    releaseHold(); setMood('sim', { now: true, intensity: 0.35 });
    const points = []; this.simBeats = 0;
    try {
      await new Promise((resolve) => setTimeout(resolve, 25));
      let out = {};
      let played = 0;
      while (!g.save.sacked) {
        if (g.save.pendingMatch) {
          if (playMatch) break;
          g.instantSimPendingMatch();
          played++;
          const r = g.save.results.at(-1);
          if (r?.mine) {
            const p = this.recentPoints(1)[0];
            points.push(p); simTick(p === 3 ? 'W' : p === 1 ? 'D' : 'L');
          }
        }
        setIntensity(0.35 + 0.65 * Math.min(1, (g.day - start) / Math.max(1, targetDay - start)));
        if (g.day >= targetDay || g.save.sacked) break;
        out = g.advance();
        if (out.seasonEnd) break;
        // A club has agreed to talk: stop here so the window to bid is not lost.
        if (g.save.talksReady) break;
        // Breathe once a week and after each of your matches, so the button and
        // the score keep moving. (Hidden tabs throttle timers, so not every day.)
        if ((g.day - start) % 7 === 0 || points.length !== this.simBeats) {
          this.simBeats = points.length;
          if (button) button.textContent = fmtDate(g.startYear,g.day,'short')+' / '+fmtDate(g.startYear,targetDay,'short');
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
      if (out.seasonEnd) this.showSeasonEnd(out.seasonEnd);
      else if (g.save.sacked) { this.render(); this.showSacked(); }
      else if (g.save.pendingMatch) this.go('prematch');
      else if (this.screen === 'prematch') this.go('calendar');
      else this.refresh();
      if (g.save.talksReady && !out.seasonEnd && !g.save.sacked) this.showTalksReady();
      this.autosave();
      if (g.day > start) {
        const index = g.save.inbox.findIndex((m) => m.id === mail);
        const count = index < 0 ? g.save.inbox.length : index;
        sound(count ? 'inbox' : 'day');
        // Sum the run up: a good spell lands on a lift, a bad one on a drop.
        if (points.length && !out.seasonEnd && !g.save.sacked) {
          const ppg = points.reduce((a, b) => a + b, 0) / points.length;
          setTimeout(() => stinger(ppg >= 2 ? 'win' : ppg < 1 ? 'loss' : 'draw'), 250 + points.length * 220);
        }
        toast(`${fmtDate(g.startYear, g.day, 'day')} · ${count} new messages${played ? ' · '+played+' played' : ''}${g.save.pendingMatch ? ' · Matchday' : ''}`);
      }
    } finally { this.advancing = false; this.scoreMood(); }
  }

  /** A selling club has agreed to talk: say so, and offer the way in. */
  showTalksReady() {
    const g = this.game, ready = g.save.talksReady;
    delete g.save.talksReady;
    const p = ready && g.player(ready.playerId);
    const live = p && g.save.negotiations.some((n) => n.playerId === p.id && !['dead', 'done'].includes(n.stage));
    if (!live) return;
    const club = g.data.clubById.get(p.clubId)?.name || 'His club';
    sound('inbox');
    modal({
      title: 'Permission to talk',
      body: h('div', h('p', `${club} will hear an offer for ${p.name}.`),
        h('p.dim', `Make your bid by ${fmtDate(g.startYear, ready.deadline, 'day')}, or the talks lapse.`)),
      actions: [
        h('button.btn', { onclick: () => closeModal() }, 'Later'),
        h('button.btn.pri', { onclick: () => { closeModal(); this.negotiatingId = p.id; this.go('negotiate'); } }, 'Open talks'),
      ],
    });
  }

  /* Cycle the persistent career destinations. */
  cycleSection(direction) {
    const index=sections.indexOf(currentSection(this));
    sectionItem(this,sections[(index+direction+sections.length)%sections.length][1][0]);
  }

  tabBar() {
    const [label,items]=currentSection(this);
    const sub=this.screen==='market' ? this.marketTab || 'search' : this.squadView?.tab || 'pitch';
    return h('div.tabbar.career-navigation',
      h('nav.primary-sections',{'aria-label':'Career sections'},
        sections.map(([name,children])=>h('button.tab',{class:label===name?'on':'',
          'aria-current':label===name?'page':null,onclick:()=>sectionItem(this,children[0])},name))),
      h('nav.context-sections',{'aria-label':label+' destinations'},items.map(item=>{
        const [id,name,tab]=item,active=this.screen===id && (!tab || tab===sub);
        return h('button',{class:active?'on':'','aria-current':active?'page':null,onclick:()=>sectionItem(this,item)},name);
      })));
  }

  async presentNext() {
    if (this.savingMoment) return;
    if(this.root.activeKeys!==this.keys || this.screen==='matchday' || document.querySelector('.modal'))return;
    const s=this.game.save;
    const moment=s.moments?.find(m=>m.id>(s.momentSeen || 0));
    if(!moment)return;
    const previous=s.momentSeen;
    s.momentSeen=moment.id;
    this.savingMoment = true;
    try {
      await saveNow(this.game);
      if (this.root.activeKeys === this.keys && this.screen !== 'matchday' && !document.querySelector('.modal')) showMoment(this, moment);
      else { s.momentSeen = previous; this.autosave(); }
    } catch (err) { s.momentSeen = previous; toast(err.message, 'bad'); }
    finally { this.savingMoment = false; }
  }

  renderScreen() {
    const render = screens[this.screen] || renderHub;
    clear(this.contentEl);
    try {
      const screen=render(this);
      this.contentEl.append(currentSection(this)[0]==='Clubhouse' ? officeFrame(this,screen) : screen);
      queueMicrotask(()=>this.presentNext());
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
    const focus=rememberControl(this.root);
    this.screen = screen;
    this.render();
    focus();
  }

  /** Re-draw the current screen, and the chrome that reflects its state. */
  refresh() {
    if (this.screen === 'matchday') return;
    const focus=rememberControl(this.root);
    const bar = this.root.querySelector('.clubbar');
    if (bar) bar.replaceWith(this.clubBar());
    const tabs = this.root.querySelector('.tabbar');
    if (tabs) tabs.replaceWith(this.tabBar());
    this.renderScreen();
    this.scoreMood();
    focus();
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
          h('p.dim.tiny', 'Advance anyway and the assistant fills only those places, from your bench first, for this match only. Your own selection comes back after it.')),
        actions: [
          h('button.btn', { onclick: () => { closeModal(); this.squadView = { tab: 'pitch' }; this.go('squad'); } }, 'Fix selection'),
          h('button.btn.pri', { onclick: () => { closeModal(); g.coverForMatch(); this.doAdvance(); } }, 'Advance anyway'),
        ],
      });
      return;
    }
    this.doAdvance();
  }

  doAdvance() {
    return this.runTo(this.game.day + 1, { playMatch: true });
  }

  kickoff() {
    if (this.screen !== 'prematch' || !this.game.save.pendingMatch) return;
    const g = this.game;
    if (g.lineupIssues().some((i) => i.kind === 'bad')) {
      const n = g.coverForMatch();
      if (g.lineupIssues().some((i) => i.kind === 'bad')) {
        g.restoreSelection();
        toast('Fewer than eleven eligible players. Promote or sign cover before kickoff.', 'warn');
        this.refresh(); return;
      }
      toast(`Assistant covered ${n} unavailable starter${n === 1 ? '' : 's'} for this match only.`);
    }
    this.go('matchday');
  }

  autosave() {
    scheduleSave(this.game, err => toast(err.message, 'bad'));
  }

  /* -------------------------------------------------------- end states */

  showSeasonEnd(info) {
    const g = this.game;
    const won = g.save.trophies.some((t) => t.season === g.seasonLabel);
    stinger(won ? 'trophy' : info.met ? 'season' : 'loss');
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
          h('div.hero-stat', { title: 'Added to next season\'s transfer budget' },
            h('label', 'Prize money · transfer budget'), h('b', money(info.prize)))),
        h('p', info.met
          ? `You met the board's target. ${info.outcome.label}.`
          : `The board wanted ${g.myClubState().objective.text}. ${info.outcome.label}.`),
        g.save.trophies.length
          ? h('p.dim', `Trophies in the cabinet: `
              + g.save.trophies.map((t) => `${t.name} (${t.season})`).join(', '))
          : null,
      ),
      actions: [
        h('button.btn',{onclick:()=>{closeModal();this.go('jobs');}},'Browse jobs'),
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
    const g = this.game, jobs = g.rescueJobs();
    if (this.sungSack !== g.save.day) { this.sungSack = g.save.day; stinger('sacked'); }
    const take = id => {
      if (!g.takeRescueJob(id)) return;
      closeModal();
      this.autosave();
      this.go('hub');
      toast(`Appointed manager of ${g.club.name}`, 'good');
    };
    modal({
      title: 'You have been dismissed',
      size: 'narrow',
      body: h('div',
        h('p', `Your spell at ${g.club.name} is over. `
          + `Final record: ${g.save.manager.record.w}W `
          + `${g.save.manager.record.d}D ${g.save.manager.record.l}L.`),
        jobs.length
          ? h('div.rescue-jobs', h('p', 'These clubs want you to take over now. Your career continues with them.'),
              jobs.map(x => h('div.job-row', crest(x.club, 36), h('div', h('strong', x.club.name),
                h('small', `${ordinal(x.position)} in the table · board target ${ordinal(x.target)}`)),
                h('button.btn.pri', { onclick: () => take(x.club.id) }, 'Take the job'))))
          : h('p.dim', 'No club in the division has a vacancy. Start a fresh career from the main menu.')),
      actions: [h('button.btn', { onclick: async () => { try { await saveNow(g); location.assign('?play=enter'); } catch (err) { toast(err.message, 'bad'); } } }, 'Back to the menu')],
    });
  }
}

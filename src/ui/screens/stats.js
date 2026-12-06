/* Season statistics: your squad, the division's leaders, and how the team is
 * actually playing.
 *
 * The managed division is simulated player by player, so these are real counts
 * from matches that happened rather than a table of invented numbers — which is
 * also why the leaderboards stop at the division you manage. Saying so on the
 * screen is better than quietly showing a half-filled list.
 */

import { h } from '../../core/dom.js';
import { money, ordinal } from '../../core/fmt.js';
import { crest, portrait, panel, pageHead, ovrPill, posPill, dataTable,
         statStrip, subTabs, formRun } from '../components.js';
import { avgRating } from '../../game/progress.js';
import { standings, positionOf } from '../../game/season.js';
import { openPlayer } from './player.js';

export function renderStats(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const tab = app.statsTab || (app.statsTab = 'squad');
  const row = g.save.table[me];

  const mine = g.save.results.filter((r) => r.mine);
  const scored = mine.reduce((a, r) => a + (r.homeId === me ? r.hg : r.ag), 0);
  const conceded = mine.reduce((a, r) => a + (r.homeId === me ? r.ag : r.hg), 0);
  const cleanSheets = mine.filter((r) => (r.homeId === me ? r.ag : r.hg) === 0).length;

  const squad = g.mySquad();
  const topScorer = squad.slice().sort((a, b) =>
    (b.live?.season.goals ?? 0) - (a.live?.season.goals ?? 0))[0];

  return h('div',
    pageHead('Statistics', `${g.seasonLabel} · ${g.club.name}`),

    statStrip(
      ['Played', String(mine.length), null, 'all competitions'],
      ['Scored', String(scored), 'var(--good)',
        mine.length ? `${(scored / mine.length).toFixed(2)} a game` : null],
      ['Conceded', String(conceded), conceded > scored ? 'var(--red)' : null,
        mine.length ? `${(conceded / mine.length).toFixed(2)} a game` : null],
      ['Clean sheets', String(cleanSheets), null,
        mine.length ? `${Math.round((cleanSheets / mine.length) * 100)}% of games` : null],
      ['Top scorer', topScorer?.live?.season.goals
        ? `${topScorer.live.season.goals}` : '—', 'var(--gold)',
        topScorer?.live?.season.goals ? topScorer.name : 'nobody yet']),

    subTabs(tab, (id) => { app.statsTab = id; app.refresh(); },
      [['squad', 'My squad'], ['leaders', 'League leaders'], ['team', 'Team']]),

    tab === 'squad' ? squadStats(app, squad)
      : tab === 'leaders' ? leaderBoards(app)
      : teamStats(app, mine, row));
}

/* ------------------------------------------------------------ my squad */

function squadStats(app, squad) {
  const g = app.game;
  const played = squad.filter((p) => (p.live?.season.apps ?? 0) > 0);

  const cols = [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Player', value: (p) => p.name, defaultDir: 1,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 28, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', `${p.live?.age ?? p.age} · ${p.ovr} ovr`))) },
    { key: 'apps', label: 'Apps', width: '60px', align: 'right',
      value: (p) => p.live?.season.apps ?? 0,
      render: (p) => h('span.num', `${p.live?.season.apps ?? 0}`
        + (p.live?.season.starts != null
            ? ` (${p.live.season.starts})` : '')) },
    { key: 'mins', label: 'Mins', width: '62px', align: 'right',
      value: (p) => p.live?.season.minutes ?? 0,
      render: (p) => h('span.num', String(p.live?.season.minutes ?? 0)) },
    { key: 'goals', label: 'Goals', width: '58px', align: 'right',
      value: (p) => p.live?.season.goals ?? 0,
      render: (p) => h('span.num', { style: { color: (p.live?.season.goals ?? 0) > 0
        ? 'var(--good)' : 'var(--ink-3)' } }, String(p.live?.season.goals ?? 0)) },
    { key: 'assists', label: 'Assists', width: '66px', align: 'right',
      value: (p) => p.live?.season.assists ?? 0,
      render: (p) => h('span.num', String(p.live?.season.assists ?? 0)) },
    { key: 'rating', label: 'Rating', width: '66px', align: 'right',
      value: (p) => (p.live?.season.apps ? avgRating(p.live.season) : 0),
      render: (p) => {
        const r = p.live?.season.apps ? avgRating(p.live.season) : 0;
        return h('span.num', {
          style: { color: r >= 7.2 ? 'var(--good)' : r >= 6.7 ? 'var(--r-good)'
                   : r > 0 ? 'var(--ink-2)' : 'var(--ink-3)' },
        }, r ? r.toFixed(2) : '—');
      } },
    { key: 'motm', label: 'MOTM', width: '60px', align: 'right',
      value: (p) => p.live?.season.motm ?? 0,
      render: (p) => h('span.num', String(p.live?.season.motm ?? 0)) },
    { key: 'cards', label: 'Cards', width: '72px', align: 'right',
      value: (p) => (p.live?.season.yellows ?? 0) + (p.live?.season.reds ?? 0) * 10,
      render: (p) => h('div', { style: { display: 'flex', gap: '4px',
                                         justifyContent: 'flex-end' } },
        (p.live?.season.yellows ?? 0)
          ? h('span.card-pip.y', String(p.live.season.yellows)) : null,
        (p.live?.season.reds ?? 0)
          ? h('span.card-pip.r', String(p.live.season.reds)) : null,
        !(p.live?.season.yellows || p.live?.season.reds)
          ? h('span.num', { style: { color: 'var(--ink-3)' } }, '—') : null) },
  ];

  return h('div.panel',
    h('h3', h('span', 'Season so far'), h('div.grow'),
      h('span.muted.tiny', `${played.length} of ${squad.length} have featured`)),
    dataTable(squad, cols, {
      sortKey: 'mins', sortDir: -1,
      onRow: (p) => openPlayer(app, p.id),
      empty: 'Nobody has played yet.',
    }));
}

/* ------------------------------------------------------ league leaders */

function leaderBoards(app) {
  const g = app.game;
  const me = g.save.manager.clubId;

  // Everyone in the division, which is the scope that is actually simulated
  // player by player.
  const pool = [];
  for (const cid of g.save.leagueClubs) {
    for (const p of g.roster(cid)) {
      if (!p.live?.season.apps) continue;
      pool.push({ ...p, clubId: cid });
    }
  }

  const board = (title, pick, fmt, minApps = 1) => {
    const rows = pool
      .filter((p) => p.live.season.apps >= minApps && pick(p) > 0)
      .sort((a, b) => pick(b) - pick(a))
      .slice(0, 10);
    return panel(title, rows.length
      ? h('div', rows.map((p, i) => h('div', {
          style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '7px 14px',
                   borderBottom: '1px solid var(--line-soft)', cursor: 'pointer',
                   background: p.clubId === me ? 'rgba(0,240,160,.055)' : 'transparent' },
          onclick: () => openPlayer(app, p.id),
        },
          h('span.num.tiny', { style: { width: '18px', color: 'var(--ink-3)' } }, String(i + 1)),
          portrait(p, 26, g.data),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { fontSize: '12.5px',
                                fontWeight: p.clubId === me ? 700 : 400 } }, p.name),
            h('div.tiny.muted', g.data.clubById.get(p.clubId)?.name || '')),
          crest(g.data.clubById.get(p.clubId), 18),
          h('b.num', { style: { width: '42px', textAlign: 'right' } }, fmt(pick(p))))))
      : h('div.empty.tiny', 'Nothing to show yet.'));
  };

  return h('div',
    h('div.grid.g2',
      board('Top scorers', (p) => p.live.season.goals, (v) => String(v)),
      board('Most assists', (p) => p.live.season.assists, (v) => String(v))),
    h('div.grid.g2', { style: { marginTop: '14px' } },
      board('Best average rating', (p) => avgRating(p.live.season),
        (v) => v.toFixed(2), 5),
      board('Man of the match', (p) => p.live.season.motm, (v) => String(v))),
    h('div.grid.g2', { style: { marginTop: '14px' } },
      board('Clean sheets', (p) => p.live.season.cleanSheets, (v) => String(v)),
      board('Most booked', (p) => p.live.season.yellows, (v) => String(v))),
    h('p.tiny.muted', { style: { marginTop: '14px', lineHeight: 1.6 } },
      `These cover ${g.league.name} only. The rest of the world is simulated as a `
      + 'transfer market rather than match by match, so there are no per-player '
      + 'numbers to rank outside the division you manage.'));
}

/* ---------------------------------------------------------------- team */

function teamStats(app, mine, row) {
  const g = app.game;
  const me = g.save.manager.clubId;

  const home = mine.filter((r) => r.homeId === me);
  const away = mine.filter((r) => r.awayId === me);
  const recOf = (list) => {
    let w = 0, d = 0, l = 0, gf = 0, ga = 0;
    for (const r of list) {
      const atHome = r.homeId === me;
      const f = atHome ? r.hg : r.ag;
      const a = atHome ? r.ag : r.hg;
      gf += f; ga += a;
      if (f > a) w++; else if (f === a) d++; else l++;
    }
    return { w, d, l, gf, ga, p: list.length };
  };
  const H = recOf(home), A = recOf(away);

  const biggestWin = mine.slice().sort((a, b) => {
    const m = (r) => (r.homeId === me ? r.hg - r.ag : r.ag - r.hg);
    return m(b) - m(a);
  })[0];
  const worstLoss = mine.slice().sort((a, b) => {
    const m = (r) => (r.homeId === me ? r.hg - r.ag : r.ag - r.hg);
    return m(a) - m(b);
  })[0];

  const scoreLine = (r) => {
    if (!r) return '—';
    const atHome = r.homeId === me;
    const opp = g.data.clubById.get(atHome ? r.awayId : r.homeId);
    return `${atHome ? r.hg : r.ag}–${atHome ? r.ag : r.hg} `
         + `${atHome ? 'v' : 'at'} ${opp?.name || ''}`;
  };

  const split = (label, rec) => h('div', { style: { marginBottom: '12px' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between',
                        marginBottom: '4px' } },
      h('span.tiny.muted.up', label),
      h('span.num.tiny', `${rec.w}W ${rec.d}D ${rec.l}L`)),
    h('div', { style: { display: 'flex', height: '8px', borderRadius: '2px',
                        overflow: 'hidden', background: 'var(--panel-3)' } },
      rec.p ? h('i', { style: { width: `${(rec.w / rec.p) * 100}%`,
                                background: 'var(--good)' } }) : null,
      rec.p ? h('i', { style: { width: `${(rec.d / rec.p) * 100}%`,
                                background: 'var(--amber)' } }) : null,
      rec.p ? h('i', { style: { width: `${(rec.l / rec.p) * 100}%`,
                                background: 'var(--red)' } }) : null),
    h('div.tiny.muted', { style: { marginTop: '3px' } },
      `${rec.gf} scored, ${rec.ga} conceded in ${rec.p}`));

  return h('div.grid.g2',
    panel('Home and away', h('div.panel-body',
      split('At home', H),
      split('Away', A),
      h('p.tiny.dim', { style: { lineHeight: 1.6 } },
        H.p && A.p
          ? (H.w / Math.max(1, H.p) > A.w / Math.max(1, A.p)
              ? 'Noticeably stronger at home.'
              : 'Travelling as well as you play at home.')
          : 'Not enough games to tell yet.'))),

    panel('The season', h('div.panel-body',
      line('League position', row?.p ? ordinal(positionOf(g.save.table, me)) : '—'),
      line('Points', String(row?.pts ?? 0)),
      line('Goal difference',
        `${(row?.gf ?? 0) - (row?.ga ?? 0) >= 0 ? '+' : ''}${(row?.gf ?? 0) - (row?.ga ?? 0)}`),
      line('Form', ''),
      h('div', { style: { marginTop: '-6px', marginBottom: '8px' } },
        formRun(row?.form || [])),
      line('Best result', scoreLine(biggestWin)),
      line('Worst result', scoreLine(worstLoss)),
      line('Trophies', g.save.trophies.length
        ? g.save.trophies.map((t) => t.name).join(', ') : 'none yet'))));
}

const line = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', gap: '12px',
           padding: '5px 0', borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label),
   h('span.num', { style: { textAlign: 'right' } }, value));

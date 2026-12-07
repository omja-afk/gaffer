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
import { avgRating, lineFor, competitionKey } from '../../game/progress.js';
import { standings, positionOf } from '../../game/season.js';
import { openPlayer } from './player.js';

export function renderStats(app) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const tab = app.statsTab || (app.statsTab = 'squad');
  const comp = app.statsComp || (app.statsComp = 'all');
  const row = g.save.table[me];

  const all = g.save.results.filter((r) => r.mine);
  const mine = comp === 'all' ? all
    : all.filter((r) => competitionKey(r.competition) === comp);
  const scored = mine.reduce((a, r) => a + (r.homeId === me ? r.hg : r.ag), 0);
  const conceded = mine.reduce((a, r) => a + (r.homeId === me ? r.ag : r.hg), 0);
  const cleanSheets = mine.filter((r) => (r.homeId === me ? r.ag : r.hg) === 0).length;

  const squad = g.mySquad();
  const L = (p) => lineFor(p.live?.season, comp);
  const topScorer = squad.slice().sort((a, b) => L(b).goals - L(a).goals)[0];
  const topGoals = topScorer ? L(topScorer).goals : 0;
  const scope = comp === 'all' ? 'all competitions' : comp;

  return h('div',
    pageHead('Statistics', `${g.seasonLabel} · ${g.club.name}`,
      subTabs(tab, (id) => { app.statsTab = id; app.refresh(); },
        [['squad', 'My squad'], ['leaders', 'League leaders'], ['team', 'Team']])),

    statStrip(
      ['Played', String(mine.length), null, scope],
      ['Scored', String(scored), 'var(--good)',
        mine.length ? `${(scored / mine.length).toFixed(2)} a game` : null],
      ['Conceded', String(conceded), conceded > scored ? 'var(--red)' : null,
        mine.length ? `${(conceded / mine.length).toFixed(2)} a game` : null],
      ['Clean sheets', String(cleanSheets), null,
        mine.length ? `${Math.round((cleanSheets / mine.length) * 100)}% of games` : null],
      ['Top scorer', topGoals ? String(topGoals) : '—', 'var(--gold)',
        topGoals ? topScorer.name : 'nobody yet']),

    tab === 'team' ? null : compPicker(app, comp),

    tab === 'squad' ? squadStats(app, squad, comp)
      : tab === 'leaders' ? leaderBoards(app, comp)
      : teamStats(app, mine, row));
}

/* -------------------------------------------------------- competitions */

/**
 * Which competition the numbers below are about.
 *
 * A striker on fifteen goals is a different player depending on where they
 * came from, and every board on this screen used to pool the lot while the
 * footnote claimed they were league only.
 */
function compPicker(app, comp) {
  const g = app.game;
  const names = ['all', g.league.name,
    ...Object.values(g.save.cups || {}).map((c) => c.name)];
  // Anything the save has results for that is not already listed — a cup from
  // an older season, say — rather than silently dropping those appearances.
  for (const r of g.save.results) {
    const k = competitionKey(r.competition);
    if (k && !names.includes(k)) names.push(k);
  }
  if (names.length <= 2) return null;

  return h('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap',
                             margin: '12px 0 2px' } },
    names.map((n) => h(`button.btn.sm${comp === n ? '.on' : ''}`, {
      onclick: () => { app.statsComp = n; app.refresh(); },
    }, n === 'all' ? 'All competitions' : n)));
}

/* ------------------------------------------------------------ my squad */

function squadStats(app, squad, comp) {
  const g = app.game;
  // One reader for the whole table: the season total, or just this
  // competition's slice of it.
  const L = (p) => lineFor(p.live?.season, comp);
  const played = squad.filter((p) => L(p).apps > 0);

  const cols = [
    { key: 'pos', label: 'Pos', width: '52px', value: (p) => p.pos,
      render: (p) => posPill(p.pos), defaultDir: 1 },
    { key: 'name', label: 'Player', value: (p) => p.name, defaultDir: 1,
      render: (p) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px' } },
        portrait(p, 28, g.data),
        h('div', h('div', { style: { fontWeight: 600 } }, p.name),
          h('div.tiny.muted', `${p.live?.age ?? p.age} · ${p.ovr} ovr`))) },
    { key: 'apps', label: 'Starts / Subs', width: '86px', align: 'right',
      value: (p) => L(p).apps,
      render: (p) => h('span.num',{title:'Starts / substitute appearances'},L(p).starts+' / '+(L(p).apps-L(p).starts)) },
    { key: 'mins', label: 'Mins', width: '62px', align: 'right',
      value: (p) => L(p).minutes,
      render: (p) => h('span.num', String(L(p).minutes)) },
    { key: 'goals', label: 'Goals', width: '58px', align: 'right',
      value: (p) => L(p).goals,
      render: (p) => h('span.num', { style: { color: L(p).goals > 0
        ? 'var(--good)' : 'var(--ink-3)' } }, String(L(p).goals)) },
    { key: 'assists', label: 'Assists', width: '66px', align: 'right',
      value: (p) => L(p).assists,
      render: (p) => h('span.num', String(L(p).assists)) },
    { key: 'rating', label: 'Rating', width: '66px', align: 'right',
      value: (p) => avgRating(L(p)),
      render: (p) => {
        const r = avgRating(L(p));
        return h('span.num', {
          style: { color: r >= 7.2 ? 'var(--good)' : r >= 6.7 ? 'var(--r-good)'
                   : r > 0 ? 'var(--ink-2)' : 'var(--ink-3)' },
        }, r ? r.toFixed(2) : '—');
      } },
    { key: 'motm', label: 'MOTM', width: '60px', align: 'right',
      value: (p) => L(p).motm,
      render: (p) => h('span.num', String(L(p).motm)) },
    { key: 'cards', label: 'Cards', width: '72px', align: 'right',
      value: (p) => L(p).yellows + L(p).reds * 10,
      render: (p) => h('div', { style: { display: 'flex', gap: '4px',
                                         justifyContent: 'flex-end' } },
        L(p).yellows ? h('span.card-pip.y', String(L(p).yellows)) : null,
        L(p).reds ? h('span.card-pip.r', String(L(p).reds)) : null,
        !(L(p).yellows || L(p).reds)
          ? h('span.num', { style: { color: 'var(--ink-3)' } }, '—') : null) },
  ];

  return h('div.panel',
    h('h3', h('span', comp === 'all' ? 'Season so far' : comp), h('div.grow'),
      h('span.muted.tiny', `${played.length} of ${squad.length} have featured`)),
    dataTable(squad, cols, {
      sortKey: 'mins', sortDir: -1,
      onRow: (p) => openPlayer(app, p.id),
      empty: 'Nobody has played yet.',
    }));
}

/* ------------------------------------------------------ league leaders */

function leaderBoards(app, comp) {
  const g = app.game;
  const me = g.save.manager.clubId;
  const L = (p) => lineFor(p.live?.season, comp);

  // Everyone in the division, which is the scope that is actually simulated
  // player by player.
  const pool = [];
  for (const cid of g.save.leagueClubs) {
    for (const p of g.roster(cid)) {
      if (!L(p).apps) continue;
      pool.push({ ...p, clubId: cid });
    }
  }

  const board = (title, pick, fmt, minApps = 1) => {
    const rows = pool
      .filter((p) => L(p).apps >= minApps && pick(p) > 0)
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
      board('Top scorers', (p) => L(p).goals, (v) => String(v)),
      board('Most assists', (p) => L(p).assists, (v) => String(v))),
    h('div.grid.g2', { style: { marginTop: '14px' } },
      board('Best average rating', (p) => avgRating(L(p)), (v) => v.toFixed(2), 5),
      board('Man of the match', (p) => L(p).motm, (v) => String(v))),
    h('div.grid.g2', { style: { marginTop: '14px' } },
      board('Clean sheets', (p) => L(p).cleanSheets, (v) => String(v)),
      board('Most booked', (p) => L(p).yellows, (v) => String(v))),
    /* The old version of this line said these boards covered the league only.
       They never did — they pooled every competition — which is exactly the
       sort of quiet disagreement between a number and its caption that makes a
       whole screen untrustworthy. They are scoped properly now, and the
       caption says what is actually in them. */
    h('p.tiny.muted', { style: { marginTop: '14px', lineHeight: 1.6 } },
      (comp === 'all'
        ? 'Every competition your division has played, pooled. '
        : `${comp} only. `)
      + `These rank players from ${g.league.name}: the rest of the world is `
      + 'simulated as a transfer market rather than match by match, so there '
      + 'are no per-player numbers to rank outside the division you manage.'));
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

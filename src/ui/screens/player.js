import { assignmentAt, roleById } from '../../game/roles.js';
import { shapeOf } from '../../game/tactics.js';
import { promiseMinutes, activePromise } from '../../game/story.js';
/* The player profile: the card, the six headline stats, every attribute,
 * season numbers, contract, and the actions you can take on him. */

import { h, icon, clear } from '../../core/dom.js';
import { money, wage, ovrClass, pct, posGroup } from '../../core/fmt.js';
import { ATTR_GROUPS, ATTR_LABELS, photoCredits } from '../../core/data.js';
import { attrValue } from '../../game/development.js';
import { portrait, flag, crest, ovrPill, posPill, meter, modal, closeModal, toast, subTabs, sixValues, ratingWord, matchRatingColour }
  from '../components.js';
import { avgRating, happiness, renewalDemand, TRAINING, contractExpiring,
         ovrBreakdown, formLabel, moraleLabel, sharpnessLabel, conditionLabel,
         squadRoleOf, SQUAD_ROLES, competitionRows, unattributedApps }
  from '../../game/progress.js';
import { fitRating, fitLabel, FORMATIONS, placementOf, assignTo }
  from '../../game/tactics.js';
import { RETRAIN_SLOTS, retrainPlan, startRetrain, cancelPlan, positionsOf }
  from '../../game/plans.js';

export function openPlayer(app, playerId) {
  const g = app.game;
  const p = g.player(playerId);
  if (!p) return;
  const ps = p.live;
  const isMine = ps?.clubId === g.save.manager.clubId;
  const club = g.data.clubById.get(ps?.clubId ?? p.clubId);

  const tabs=['Overview','Attributes','Season','Contract','Development'];
  const content=h('div.profile-content'),nav=h('div.profile-nav');
  const body=h('div.player-book',card(app,p,club),nav,content);
  const draw=tab=>{
    nav.replaceChildren(subTabs(tab,draw,tabs.map(label=>[label,label])));
    const promise=isMine && activePromise(g,p.id);
    function conversation(){
      return h('section.panel',h('h3','Player conversation'),h('div.panel-body',
        promise ? h('p','Playing-time promise · '+promise.minutes+'/90 minutes · '+(promise.due-(g.save.seasonNo*500+g.day))+' days left')
        : h('button.btn',{disabled:g.calendar.seasonEnd-g.day<21,onclick:()=>{if(promiseMinutes(g,p.id)){app.autosave();draw('Contract');}}},'Promise 90 minutes in the next 21 days')));
    }
    const panels=tab==='Overview' ? [sixStats(p),h('div.grid.g2',playerRadarPanel(p),ps?modifiers(p,ps):positionsPanel(app,p)),isMine?selectionPanel(app,p):interestPanel(app,p)] :
      tab==='Attributes' ? [attributes(p,app),similarPlayersPanel(app,p)] :
      tab==='Season' ? [seasonPanel(app,p) || h('p.dim','No appearances recorded in this career.')] :
      tab==='Contract' ? [contractPanel(app,p,isMine),isMine?moodPanel(app,p):interestPanel(app,p),isMine?conversation():null] :
      [positionsPanel(app,p),isMine?planPanel(app,p):h('p.dim','Development plans are available for your squad.')];
    content.replaceChildren(...panels.filter(Boolean));
  };
  draw('Overview');
  const actions = [];
  if (isMine) {
    actions.push(h('button.btn', {
      onclick: () => { toggleList(app, p); closeModal(); },
    }, ps.listed ? 'Remove from list' : 'List for transfer'));
    // Availability for loan is a separate decision from availability for sale:
    // a young player you want developed elsewhere is not one you want sold.
    actions.push(h(`button.btn${ps.loanListed ? '.on' : ''}`, {
      onclick: () => {
        app.game.listPlayer(p.id, ps.listed, !ps.loanListed);
        toast(ps.loanListed
          ? `${p.name} is no longer available on loan.`
          : `Clubs will be told ${p.name} is available on loan.`);
        closeModal();
        app.refresh();
      },
    }, ps.loanListed ? 'Withdraw from loan list' : 'List for loan'));
    if (ps.loan && ps.loan.parentClubId === g.save.manager.clubId) {
      actions.push(h('button.btn.danger', {
        onclick: () => {
          const r = app.game.recallLoan(p.id);
          toast(r.message, r.ok ? '' : 'bad');
          closeModal();
          app.refresh();
        },
      }, 'Recall from loan'));
    }
    if (contractExpiring(ps)) {
      actions.push(h('button.btn', { onclick: () => offerRenewal(app, p) }, 'Offer new contract'));
    }
  } else {
    actions.push(h('button.btn', {
      onclick: () => { toggleShortlist(app, p); closeModal(); },
    }, g.save.shortlist.includes(p.id) ? 'Remove from shortlist' : 'Add to shortlist'));
    actions.push(h('button.btn.pri', {
      onclick: () => { closeModal(); app.go('market'); app.pendingTarget = p.id; app.refresh(); },
    }, icon('transfer'), 'Make an approach'));
  }
  actions.push(h('button.btn', { onclick: () => closeModal() }, 'Close'));

  modal({ title: p.fullName || p.name, body, actions, size: 'wide' });
}

/* ------------------------------------------------------------------ card */

function card(app, p, club) {
  const g = app.game;
  const [c1, c2] = club?.colours || ['#1b2b44', '#0d1626'];
  const ps = p.live;

  const slot=g.save.tactics.lineup.indexOf(p.id);
  const role=slot>=0?roleById(assignmentAt(g.save.tactics,slot,shapeOf(g.save.tactics)[slot][0]).role):null;
  return h('div.pcard', { style: { '--c1': c1, '--c2': c2 } },
    h('div.pcard-in',
      portrait(p, 104, g.data),
      h('div', { style: { minWidth: 0 } },
        h('h2', p.fullName || p.name),
        h('div.meta',
          posPill(p.pos),role?h('span.chip',role.name):null,
          ...(p.alt || []).map((a) => h('span.chip.tiny', a)),
          h('span.chip', flag(p.nat, g.data, 16), p.nat),
          h('span.chip', `${ps?.age ?? p.age} years`),
          !p.youth && g.data.photos[p.id] ? h('a.chip', {
            href:photoCredits(g.data.photos[p.id]), target:'_blank', rel:'noopener',
          },'Photo credit') : null,
          p.foot ? h('span.chip', p.foot + ' footed') : null,
          p.height ? h('span.chip', `${p.height}cm`) : null,
          club ? h('span.chip', crest(club, 26), club.name) : null),
        h('div.meta',
          h('span.chip', `Skill ${'★'.repeat(p.sm)}`),
          h('span.chip', `Weak foot ${'★'.repeat(p.wf)}`),
          h('span.chip', `${p.workAtt} / ${p.workDef} work rate`),
          ...(p.traits || []).slice(0, 4).map((t) => h('span.chip.good', t))),
        h('div.meta', { style: { marginTop: '10px' } },
          h('span.chip', 'Value ', h('b', money(ps?.value ?? p.value))),
          h('span.chip', 'Wage ', h('b', wage(ps?.contract.wage ?? p.wage))),
          ps?.contract.release
            ? h('span.chip.warn', 'Release clause ', h('b', money(ps.contract.release))) : null)),
      h('div.pcard-ovr',
        h('div.big', { style: { color: `var(--r-${ratingWord(p.ovr)})` } }, String(p.ovr)),
        h('div.cap', 'Overall'),
        h('div', { style: { marginTop: '10px' } },
          h('div.big', { style: { fontSize: '30px', color: 'var(--ink-2)' } }, String(ps?.pot ?? p.pot)),
          h('div.cap', 'Potential')))));
}


/**
 * Why he is not his rating today.
 *
 * Form, morale, match fitness and condition are four separate things in a
 * footballer and were one opaque number here. Each delta is read off the very
 * multiplier the engine applies, so the card cannot flatter a player the
 * simulation is quietly punishing — if it says −3 for morale, he is playing
 * three points below himself for exactly that reason.
 */
function modifiers(p, ps) {
  const b = ovrBreakdown(ps, p.ovr);
  const cell = (label, read, v) => h('div',
    h('label', label), h('b', read), v == null ? null : delta(v));

  return h('div.ovrline',
    h('div.head',
      h('label', 'Overall today'),
      h('b', { style: { color: `var(--r-${ratingWord(b.effective)})` } }, String(b.effective)),
      h('span.num.tiny', { style: { marginLeft: '7px', color: 'var(--ink-3)' } },
        `base ${b.base}`)),
    cell('Form', formLabel(ps), b.form),
    cell('Morale', moraleLabel(ps), b.morale),
    cell('Match Fitness', sharpnessLabel(ps), b.sharpness),
    cell('Condition', conditionLabel(ps), b.fitness));
}

const delta = (v) => h('span.num', {
  style: { color: v > 0 ? 'var(--good)' : v < 0 ? 'var(--r-poor)' : 'var(--ink-3)' },
}, v > 0 ? `+${v}` : v < 0 ? String(v) : '\u00b10');

function sixStats(p) {
  return h('div.six', sixValues(p).map(([label, v]) => h('div',
    h('label', label),
    h('b', { style: { color: `var(--r-${ratingWord(v)})` } }, String(v)))));
}

/* ---------------------------------------------------- scouting analysis */

/**
 * Six-axis player radar. These are GAFFER's familiar headline groups, derived
 * from the detailed source attributes; they are not an extra official rating.
 */
export function playerRadarPanel(p, compare = null) {
  const a = sixValues(p);
  const b = compare ? sixValues(compare) : null;
  const point = (value, i, radius = 68) => {
    const angle = -Math.PI / 2 + i * Math.PI / 3;
    const r = radius * Math.max(0, Math.min(1, value / 100));
    return `${(90 + Math.cos(angle) * r).toFixed(1)},${(90 + Math.sin(angle) * r).toFixed(1)}`;
  };
  const ring = (ratio) => a.map((_, i) => point(ratio * 100, i)).join(' ');
  const shape = (vals) => vals.map(([, v], i) => point(v, i)).join(' ');
  const labels = a.map(([label], i) => {
    const angle = -Math.PI / 2 + i * Math.PI / 3;
    const x = 90 + Math.cos(angle) * 82;
    const y = 90 + Math.sin(angle) * 82 + 3;
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${label}</text>`;
  }).join('');
  const svg = `<svg viewBox="0 0 180 180" role="img" aria-label="Player attribute radar">
    <polygon class="pr-grid" points="${ring(.33)}"/><polygon class="pr-grid" points="${ring(.66)}"/>
    <polygon class="pr-grid" points="${ring(1)}"/>
    ${b ? `<polygon class="pr-shape compare" points="${shape(b)}"/>` : ''}
    <polygon class="pr-shape" points="${shape(a)}"/>${labels}</svg>`;

  const values = h('div.radar-values',
    a.map(([label, value], i) => h('div',
      h('span', label),
      h('b', { style: { color: `var(--r-${ratingWord(value)})` } }, String(value)),
      b ? h('i', { style: { color: b[i][1] > value ? 'var(--cyan)'
        : b[i][1] < value ? 'var(--hi)' : 'var(--ink-3)' } }, String(b[i][1])) : null)),
    compare ? h('div.radar-legend',
      h('span', h('i.mine'), p.name),
      h('span', h('i.other'), compare.name)) : null);

  return h('div.panel',
    h('h3', compare ? 'Attribute comparison' : 'Player DNA'),
    h('div.panel-body.player-radar-wrap',
      h('div.player-radar', { html: svg }), values));
}

/** Attribute-nearest players in the same broad position family. */
function similarPlayers(app, p, limit = 6) {
  const source = sixValues(p).map((x) => x[1]);
  const group = posGroup(p.pos);
  return app.game.data.players
    .filter((q) => q.id !== p.id && (app.game.state(q.id)?.clubId ?? q.clubId)!==app.game.club.id && posGroup(q.pos) === group)
    .map((base) => {
      // Compute against the immutable record so opening a profile does not
      // allocate ~18,000 merged UI players. Only the six winners are hydrated.
      const values = sixValues(base).map((x) => x[1]);
      const distance = Math.sqrt(values.reduce((sum, v, i) => sum + (v - source[i]) ** 2, 0) / 6);
      const positionPenalty = base.pos === p.pos || (p.alt || []).includes(base.pos) ? 0 : 2.5;
      return { id: base.id, ovr: base.ovr, distance: distance + positionPenalty };
    })
    .sort((x, y) => x.distance - y.distance || y.ovr - x.ovr)
    .slice(0, limit)
    .map((x) => ({
      player: app.game.player(x.id) || app.game.base(x.id),
      distance: x.distance,
      similarity: Math.max(0, Math.round(100 - x.distance * 2.25)),
    }));
}

function similarPlayersPanel(app, p) {
  const rows = similarPlayers(app, p);
  return h('div.panel', h('h3', h('span', 'Similar players'), h('div.grow'),
      h('span.tiny.muted', 'GAFFER attribute match')),
    h('div.similar-list', rows.map(({ player: q, similarity }) =>
      h('div.similar-candidate',h('button.similar-row', { onclick: () => comparePlayers(app, p, q) },
        portrait(q, 34, app.game.data),
        h('span.similar-name', h('b', q.name),
          h('i', `${q.pos} · ${q.live?.age ?? q.age} years`)),
        ovrPill(q.ovr),
        h('span.similar-score', `${similarity}%`, h('i', 'match'))), h('small',money(q.live?.value ?? q.value)+' · '+wage(q.live?.contract?.wage ?? q.wage)),
        h('button.btn.sm',{onclick:()=>{closeModal();app.marketTab='search';app.marketFilter={text:q.name,pos:'',maxValue:0,maxAge:99,minOvr:0,minPot:0,league:'',nation:''};app.recruitmentView={selected:q.id};app.go('market');}},'Scout report')))));
}

function comparePlayers(app, a, b) {
  const valuesA = sixValues(a), valuesB = sixValues(b);
  const body = h('div.compare-player',
    h('div.compare-head', compareIdentity(app, a), h('div.compare-vs', 'VS'), compareIdentity(app, b)),
    playerRadarPanel(a, b),
    h('div.compare-lines', valuesA.map(([label, av], i) => {
      const bv = valuesB[i][1];
      return h('div.compare-line',
        h('b', { className: av >= bv ? 'winner' : '' }, String(av)),
        h('span', label),
        h('b', { className: bv >= av ? 'winner' : '' }, String(bv)));
    })),
    h('p.tiny.muted',
      'Similarity and the radar are GAFFER calculations from the underlying attributes, '
      + 'based on the player’s attributes.'));

  modal({ title: 'Compare players', size: 'wide', body, actions: [
    h('button.btn', { onclick: () => openPlayer(app, a.id) }, `Back to ${a.name}`),
    h('button.btn', { onclick: () => openPlayer(app, b.id) }, `Open ${b.name}`),
    h('button.btn.pri', { onclick: () => closeModal() }, 'Done'),
  ] });
}

function compareIdentity(app, p) {
  return h('div.compare-id', portrait(p, 62, app.game.data),
    h('div', h('b', p.name), h('span', `${p.pos} · ${p.live?.age ?? p.age} years`)),
    ovrPill(p.ovr));
}

function attributes(p, app) {
  const ps = p.live;
  const base = app?.game?.base?.(p.id) || p;

  const peers=app.game.mySquad().filter(q=>q.id!==p.id && (q.pos==='GK')===(p.pos==='GK'));
  return h('div.attrgrid', ATTR_GROUPS
    .filter(([name]) => name !== 'Goalkeeping' || p.pos === 'GK')
    .map(([name, keys]) => h('div',
      h('div.tiny.muted.up', { style: { margin: '8px 0 4px' } }, name),
      keys.map((k) => {
        if (base[k] == null) return null;
        const now = ps ? attrValue(ps, base, k) : base[k];
        const moved = now - base[k];
        return h('div.attrrow',
          h('span', ATTR_LABELS[k]),
          meter(now, 99, 0.7, 0.5),
          moved
            ? h('i.attr-delta', {
                style: { color: moved > 0 ? 'var(--good)' : 'var(--red)' },
                title: `Started at ${base[k]}`,
              }, `${moved > 0 ? '+' : ''}${moved}`)
            : h('i.attr-delta'),
          h('b', {title:peers.length?'Squad average '+Math.round(peers.reduce((sum,q)=>sum+attrValue(q.live,q,k),0)/peers.length):'', style: { color: `var(--r-${ratingWord(now)})` } }, String(now)),peers.length?h('small',{title:'Squad average'},'Ø '+Math.round(peers.reduce((sum,q)=>sum+attrValue(q.live,q,k),0)/peers.length)):null);
      }).filter(Boolean))));
}

/* ---------------------------------------------------------------- panels */

function seasonPanel(app, p) {
  const s = p.live?.season;
  if (!s) return h('div.panel', h('h3', 'This season'), h('div.empty', 'No data.'));
  const cell = (label, v) => h('div', { style: { textAlign: 'center' } },
    h('div.tiny.muted.up', label), h('div.num', { style: { fontSize: '19px' } }, String(v)));

  return h('div.panel', h('h3', 'This season'),
    h('div.panel-body',
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: '8px' } },
        cell('Apps', s.apps), cell('Goals', s.goals), cell('Assists', s.assists),
        cell('Cards', `${s.yellows}/${s.reds}`),
        cell('Avg', s.apps ? avgRating(s).toFixed(2) : '—')),
      competitionTable(s),
      h('div', { style: { marginTop: '12px' } },
        h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Match fitness'),
        meter(p.live.fitness),
        h('div.tiny.muted.up', { style: { margin: '8px 0 4px' } }, 'Match sharpness'),
        meter(p.live.sharpness),
        h('div.tiny.muted.up', { style: { margin: '8px 0 4px' } }, 'Morale'),
        meter(p.live.morale))));
}

/**
 * The season split by competition.
 *
 * A striker on fifteen goals is a different player depending on whether four
 * of them came in the Champions League or all fifteen came against the bottom
 * six, and the single season line could not tell you which.
 */
function competitionTable(season) {
  const rows = competitionRows(season);
  if (!rows.length) return null;
  const missing = unattributedApps(season);

  const head = h('div.comprow.comphead',
    h('span', 'Competition'),
    h('b', 'APP'), h('b', 'GLS'), h('b', 'AST'), h('b', 'CS'), h('b', 'AVG'));

  return h('div.comps', { style: { marginTop: '14px' } },
    h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, 'By competition'),
    head,
    rows.map((r) => h('div.comprow',
      h('span', { title: r.name }, r.name),
      h('b', String(r.apps)), h('b', String(r.goals)), h('b', String(r.assists)),
      h('b', String(r.cleanSheets)),
      h('b', { style: { color: matchRatingColour(r.avg) } },
        r.apps ? r.avg.toFixed(2) : '—'))),
    missing
      ? h('p.tiny.muted', { style: { marginTop: '7px', lineHeight: 1.5 } },
          missing === 1
            ? '1 earlier appearance is counted in the season above but not '
              + 'broken down — it was played before this career kept stats by '
              + 'competition.'
            : `${missing} earlier appearances are counted in the season above `
              + 'but not broken down — they were played before this career kept '
              + 'stats by competition.')
      : null);
}

function contractPanel(app, p, isMine) {
  const ps = p.live;
  if (!ps) return null;
  const g = app.game;

  return h('div.panel', h('h3', 'Contract'),
    h('div.panel-body',
      row('Wage', wage(ps.contract.wage)),
      row('Years remaining', `${ps.contract.years}`),
      row('Release clause', ps.contract.release ? money(ps.contract.release) : 'None'),
      row('Market value', money(ps.value)),
      row('Asking price', money(g.priceFor(p.id, g.save.manager.clubId))),
      isMine && ps.listed ? h('div.chip.warn', { style: { marginTop: '8px' } },
        'Listed for transfer') : null));
}

function moodPanel(app, p) {
  const g = app.game;
  const ps = p.live;
  const squad = g.mySquad();
  const maxMin = Math.max(1, ...squad.map((q) => q.live?.season.minutes || 0));
  const mood = happiness(ps, {
    minutesShare: (ps.season.minutes || 0) / maxMin,
    squadAvg: squad.reduce((a, q) => a + q.ovr, 0) / squad.length,
    leaguePosition: 0, leagueSize: g.save.leagueClubs.length,
  });

  const trainSel = h('select.input', {
    onchange: (e) => { ps.training = e.target.value; app.refresh(); toast('Training updated'); },
  }, TRAINING.map((t) => h('option',
    { value: t.id, selected: ps.training === t.id }, t.name)));

  return h('div.panel', h('h3', 'Mood & training'),
    h('div.panel-body',
      h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Happiness'),
      meter(mood.score),
      mood.reasons.length
        ? h('p.tiny.dim', { style: { marginTop: '8px' } },
            `He ${mood.reasons.join(', and ')}.`)
        : h('p.tiny.dim', { style: { marginTop: '8px' } }, 'He is content at the club.'),
      h('div.field', { style: { marginTop: '12px' } },
        h('label', 'Individual training'), trainSel)));
}

function interestPanel(app, p) {
  const g = app.game;
  const price = g.priceFor(p.id, g.save.manager.clubId);
  const budget = g.myClubState().budget;
  const locked = g.notForSale(p.id);

  return h('div.panel', h('h3', 'Scouting report'),
    h('div.panel-body',
      row('Asking price', money(price)),
      row('Your budget', money(budget)),
      row('Affordable', price <= budget ? 'Yes' : 'Not at that price'),
      locked ? h('div.chip.warn', { style: { marginTop: '10px' } },
        'Not for sale') : null,
      h('p.tiny.dim', { style: { marginTop: '10px' } },
        locked
          ? 'His club have no intention of selling. The price quoted is the one that '
            + 'would make them think about it — nothing less will be entertained.'
          : price <= budget * 0.5
            ? 'Comfortably within reach. A bid should get a hearing.'
            : price <= budget
              ? 'It would take most of the budget, but it can be done.'
              : 'Out of range unless you sell first or the price comes down.')));
}

function positionsPanel(app, p) {
  const g = app.game;
  const slots = ['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST'];
  return h('div.panel', h('h3', 'Where he can play'),
    h('div.panel-body',
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
        slots.map((s) => {
          const r = Math.round(fitRating(p, s));
          const label = fitLabel(p, s);
          if (label === 'out of position') return null;
          return h(`span.chip${label === 'natural' ? '.good' : label === 'accomplished' ? '' : '.warn'}`,
            { title: label }, `${s} ${r}`);
        }).filter(Boolean))));
}

const row = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '4px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

/**
 * Where he is in the matchday squad, and how to change it without dragging.
 *
 * The pitch is the quick way round this and should stay the quick way, but it
 * cannot be the only way: a drop that lands between two cards used to do
 * nothing at all, and nothing on the screen said why.
 */
function selectionPanel(app, p) {
  const t = app.game.save.tactics;
  const squad = app.game.mySquad();
  const byId = new Map(squad.map((q) => [q.id, q]));
  const at = placementOf(t, p.id);
  const slots = FORMATIONS[t.formation]?.slots || [];
  const idx = (t.lineup || []).indexOf(p.id);
  const where = at === 'xi'
    ? `Starting at ${(t.shape || slots)[idx]?.[0] || '—'}`
    : at === 'bench' ? 'Named among the substitutes' : 'Not in the matchday squad';

  const move = (to) => () => {
    const r = assignTo(t, p, to, byId);
    toast(r.message, r.ok ? '' : 'warn');
    if (r.ok) { closeModal(); app.refresh(); }
  };

  const btn = (to, label, on) => h(`button.btn.sm${on ? '.on' : ''}`,
    { onclick: move(to), disabled: on }, label);

  return h('div.panel', h('h3', 'Team selection'),
    h('div.panel-body',
      h('p.tiny.dim', { style: { marginBottom: '10px' } }, where),
      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        btn('xi', 'Put in the XI', at === 'xi'),
        btn('bench', 'Name on the bench', at === 'bench'),
        btn('reserve', 'Leave out', at === 'reserve')),
      roleRow(app, p)));
}

/* What he has been told his place in the side is — and therefore how much
   football he will be unhappy not to get. */
function roleRow(app, p) {
  const ps = p.live;
  if (!ps) return null;
  const squad = app.game.mySquad();
  const avg = squad.reduce((a, q) => a + q.ovr, 0) / Math.max(1, squad.length);
  const cur = squadRoleOf(ps, avg);
  return h('div.field', { style: { marginTop: '12px' } },
    h('label', 'Squad role'),
    h('select.input', {
      onchange: (e) => {
        ps.squadRole = e.target.value;
        toast(SQUAD_ROLES.find((r) => r.id === e.target.value).note);
        app.refresh();
      },
    }, SQUAD_ROLES.map((r) => h('option',
      { value: r.id, selected: cur.id === r.id }, r.name))),
    h('p.tiny.dim', { style: { marginTop: '6px' } }, cur.note));
}

/**
 * Teaching him a new position.
 *
 * The best answer to a hole at right-back is often a winger who can be taught
 * to defend, and until now there was no way to make that call: a player was
 * whatever position the ratings database said he was, for ever. Every option
 * prints how long it would take him specifically, so a plan that is not worth
 * starting says so before it is started.
 */
function planPanel(app, p) {
  const ps = p.live;
  if (!ps) return null;

  const body = h('div.panel-body');
  const draw = () => {
    clear(body);

    if (ps.plan?.kind === 'position') {
      const pct = Math.round(ps.plan.progress * 100);
      body.append(
        h('div.plan-live',
          h('div',
            h('div.tiny.muted.up', { style: { marginBottom: '4px' } }, 'Learning'),
            h('b', ps.plan.target),h('small',' · about '+Math.ceil((1-ps.plan.progress)*(ps.plan.weeks || retrainPlan(p,ps.plan.target).weeks || 1))+' weeks at current plan pace')),
          h('div.plan-pct.progress-dial', {style:{'--progress':pct+'%'}}, `${pct}%`)),
        h('div.cl-bar', { style: { marginTop: '8px' } },
          h('i', { style: { width: `${pct}%`, background: 'var(--acc)' } })),
        h('p.tiny.dim', { style: { marginTop: '9px', lineHeight: 1.55 } },
          'He works at it every week, and faster still when he is actually '
          + 'picked there.'),
        h('button.btn.sm.danger', { style: { marginTop: '10px' },
          onclick: () => { cancelPlan(ps); toast('Plan cancelled.'); draw(); app.refresh(); } },
          'Cancel the plan'));
      return;
    }

    const already = positionsOf(p);
    const options = RETRAIN_SLOTS
      .map((slot) => ({ slot, ...retrainPlan(p, slot) }))
      .filter((o) => o.ok)
      .sort((a, b) => a.weeks - b.weeks)
      .slice(0, 6);

    body.append(h('p.tiny.dim', { style: { marginBottom: '10px', lineHeight: 1.55 } },
      `Plays ${already.join(', ')}. Pick a position to teach him; the quickest `
      + 'are listed first.'));

    if (!options.length) {
      body.appendChild(h('div.empty.tiny', 'Nothing useful to teach him.'));
      return;
    }

    body.appendChild(h('div.plan-opts', options.map((o) => h(
      `button.plan-opt${o.hard ? '.hard' : ''}`,
      {
        onclick: () => {
          startRetrain(ps, o.slot);
          toast(`${p.name} will learn to play at ${o.slot}.`);
          draw();
          app.refresh();
        },
      },
      h('b', o.slot),
      h('span', `${o.weeks} wk`),
      h('i', o.note)))));
  };
  draw();

  return h('div.panel', h('h3', 'Development plan'), body);
}

/* --------------------------------------------------------------- actions */

function toggleList(app, p) {
  p.live.listed = !p.live.listed;
  toast(p.live.listed ? `${p.name} listed for transfer` : `${p.name} taken off the list`);
  app.refresh();
}

function toggleShortlist(app, p) {
  const sl = app.game.save.shortlist;
  const i = sl.indexOf(p.id);
  if (i >= 0) { sl.splice(i, 1); toast(`${p.name} removed from shortlist`); }
  else { sl.push(p.id); toast(`${p.name} added to shortlist`); }
  app.refresh();
}

function offerRenewal(app, p) {
  const g = app.game;
  const ps = p.live;
  const demand = renewalDemand(ps, p, g.club.rep);

  let wageOffer = demand.wage;
  let years = demand.years;

  const wageInput = h('input.input', {
    type: 'number', value: wageOffer, step: 500, min: 500,
    oninput: (e) => { wageOffer = +e.target.value; },
  });
  const yearsInput = h('select.input', {
    onchange: (e) => { years = +e.target.value; },
  }, [1, 2, 3, 4, 5].map((y) => h('option', { value: y, selected: y === years }, `${y} years`)));

  modal({
    title: `New contract — ${p.name}`,
    size: 'narrow',
    body: h('div',
      h('p.dim', `${p.name} has ${ps.contract.years} year(s) left on `
        + `${wage(ps.contract.wage)}. His representatives are asking for `
        + `${wage(demand.wage)} over ${demand.years} years.`),
      h('div.grid.g2', { style: { marginTop: '14px' } },
        h('div.field', h('label', 'Weekly wage'), wageInput),
        h('div.field', h('label', 'Length'), yearsInput))),
    actions: [
      h('button.btn', { onclick: () => closeModal() }, 'Cancel'),
      h('button.btn.pri', {
        onclick: () => {
          const ok = wageOffer >= demand.wage * 0.95 && years >= demand.years - 1;
          if (ok) {
            ps.contract = { wage: wageOffer, years, release: ps.contract.release };
            ps.morale = Math.min(1, ps.morale + 0.15);
            toast(`${p.name} has signed a new deal`);
            closeModal();
            app.refresh();
          } else {
            toast(`${p.name} has rejected the terms`, 'bad');
          }
        },
      }, 'Offer contract'),
    ],
  });
}

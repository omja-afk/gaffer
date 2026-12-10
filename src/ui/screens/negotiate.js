import { stinger } from '../../core/music.js';
/* The negotiating table. A screen rather than a modal because a negotiation has
 * a history worth reading: what you offered, what they said back, who else has
 * come in for him, and how much patience is left. */

import { h, icon } from '../../core/dom.js';
import { money, wage, fmtDate } from '../../core/fmt.js';
import { crest, portrait, ovrPill, posPill, panel, pageHead, meter, toast, fcCard }
  from '../components.js';
import { sellerStance, offerValue, cashThisSeason, enquire,
         abandonTalks, ROLES } from '../../game/negotiation.js';
import { openPlayer } from './player.js';

export function renderNegotiate(app) {
  const g = app.game;
  const playerId = app.negotiatingId;
  const p = playerId ? g.player(playerId) : null;
  if (!p) { app.go('market'); return h('div'); }

  const neg = enquire(g, playerId);
  const seller = g.data.clubById.get(p.live?.clubId ?? p.clubId);
  if (neg.closed) {
    return h('div',
      pageHead('Negotiation', `${p.name} · ${seller?.name || 'Free agent'}`,
        h('button.btn', { onclick: () => app.go('market') }, 'Back to transfers')),
      panel('Transfer window closed', h('div.panel-body',
        h('p', `Clubs only discuss transfers while a window is open, and a reply takes two days.`),
        h('p.dim', neg.opens != null
          ? `The next window opens ${fmtDate(g.startYear, neg.opens, 'day')}. Shortlist ${p.name} and come back then.`
          : 'No window opens again this season. Shortlist him for the summer.'))));
  }
  const stance = sellerStance(g, playerId);

  return h('div',
    pageHead('Negotiation', `${p.name} · ${seller?.name || 'Free agent'}`,
      h('button.btn', { onclick: () => app.go('market') }, 'Back to transfers')),

    h('div.grid', { style: { gridTemplateColumns: '300px minmax(0,1fr) 330px',
                             gap: '14px', alignItems: 'start' } },
      targetPanel(app, p, stance, neg),
      h('div.grid', { style: { gap: '12px' } },
        transcript(app, neg),
        neg.stage === 'enquiry' ? panel('Enquiry sent',h('div.panel-body',
          `Reply expected ${fmtDate(g.startYear,neg.replyDay,'short')}. Advance the calendar to hear from the seller; you will be asked to open talks when they answer. Bid by ${fmtDate(g.startYear,neg.deadline,'short')}.`)) :
        neg.stage === 'club' ? feeDesk(app, p, neg, stance)
          : neg.stage === 'player' ? termsDesk(app, p, neg)
          : closedPanel(app, neg)),
      sidePanel(app, p, neg, stance)));
}

/* ------------------------------------------------------------- the target */

function targetPanel(app, p, stance, neg) {
  const g = app.game;
  return h('div.grid', { style: { gap: '12px' } },
    h('div.panel', { style: { padding: '14px', display: 'grid', justifyItems: 'center' } },
      fcCard(p, g.data, { width: '150px', onClick: () => openPlayer(app, p.id) })),
    panel('The player', h('div.panel-body',
      line('Position', p.pos),
      line('Age', String(p.live?.age ?? p.age)),
      line('Rating', String(p.ovr)),
      line('Potential', String(p.live?.pot ?? p.pot)),
      line('Valued at', money(p.live?.value ?? p.value)),
      line('Current wage', wage(p.live?.contract?.wage ?? p.wage)),
      line('Contract left', `${p.live?.contract?.years ?? '—'} yr`),
      p.live?.contract?.release
        ? line('Release clause', money(p.live.contract.release)) : null)));
}

/* -------------------------------------------------------------- the room */

function transcript(app, neg) {
  const g = app.game;
  const log = neg.log || [];
  return h('div.panel',
    h('h3', 'The conversation', h('div.grow'),
      h('span.muted.tiny', `${neg.rounds} offer${neg.rounds === 1 ? '' : 's'} made`)),
    h('div.neg-log',
      log.length
        ? log.map((e) => h(`div.neg-msg.${e.who}`,
            h('div.neg-when', (e.who==='you'?'Your office':'Their representative')+' · '+fmtDate(g.startYear, e.day, 'short')),
            h('div.neg-text', e.text)))
        : h('div.empty.tiny', 'Nothing said yet.')));
}

/* ----------------------------------------------------------- the fee desk */

function feeDesk(app, p, neg, stance) {
  const g = app.game;
  const budget = g.myClubState().budget;
  const value = p.live?.value ?? p.value;
  const ask = neg.ask;

  const st = app.negDraft && app.negDraft.id === p.id
    ? app.negDraft
    : (app.negDraft = { id: p.id, fee: Math.round(ask * 0.9), addOns: 0, sellOn: 0, instalments: 1 });

  const heardOut = h('div.num', { style: { fontSize: '17px' } }, '');
  const cashOut = h('div.num', { style: { fontSize: '17px' } }, '');
  const verdictOut = h('div.tiny', { style: { minHeight: '32px', lineHeight: 1.5 } });

  const refresh = () => {
    const heard = offerValue(st, p);
    const cash = cashThisSeason(st);
    heardOut.textContent = money(heard);
    el.querySelector('[data-submit-fee]').disabled = cash > budget || !g.transferWindow();
    cashOut.textContent = money(cash);
    cashOut.style.color = cash > budget ? 'var(--red)' : '';

    if (cash > budget) {
      verdictOut.textContent = 'That first payment is more than the budget holds. '
        + 'Spreading it over more years would bring it inside.';
      verdictOut.style.color = 'var(--red)';
    } else if (heard >= ask * 0.985) {
      verdictOut.textContent = 'That meets what they are asking.';
      verdictOut.style.color = 'var(--good)';
    } else if (heard >= ask * 0.85) {
      verdictOut.textContent = 'Short, but close enough that they will keep talking.';
      verdictOut.style.color = 'var(--amber)';
    } else {
      verdictOut.textContent = 'Well short. Offers like this burn their patience.';
      verdictOut.style.color = 'var(--red)';
    }
  };

  const slider = (label, key, min, max, step, fmt) => {
    const out = h('span.num', fmt(st[key]));
    return h('div.field', { style: { marginBottom: '12px' } },
      h('label', { style: { display: 'flex', justifyContent: 'space-between' } },
        h('span', label), out),
      h('input.input', {
        type: 'range','aria-label':label,min, max, step, value: st[key],
        oninput: (e) => { st[key] = +e.target.value; out.textContent = fmt(st[key]); refresh(); },
      }),h('div.range-ends',h('small',fmt(min)),h('small',fmt(max))));
  };

  const instalmentBtns = h('div', { style: { display: 'flex', gap: '5px' } },
    [1, 2, 3, 4].map((n) => {
      const b = h(`button.btn.sm${st.instalments === n ? '.on' : ''}`, {
        onclick: () => {
          st.instalments = n;
          app.refresh();
        },
      }, n === 1 ? 'Up front' : `${n} years`);
      return b;
    }));

  const el = h('div.panel',
    h('h3', 'Your offer', h('div.grow'),
      h('span.muted.tiny', `They want ${money(ask)}`)),
    h('div.panel-body',
      slider('Transfer fee', 'fee', Math.round(value * 0.2),
        Math.round(Math.max(ask * 1.5, value * 1.6)), 100000, money),
      slider('Bonus after 10 competitive appearances', 'addOns', 0,
        Math.round(ask * 0.45), 100000, money),
      slider('Sell-on share', 'sellOn', 0, 30, 1, (v) => `${v}%`),

      h('div.field', { style: { marginBottom: '12px' } },
        h('label', 'Payment'), instalmentBtns),

      h('div.grid.g2', { style: { gap: '10px', padding: '10px 0',
                                  borderTop: '1px solid var(--line-soft)',
                                  borderBottom: '1px solid var(--line-soft)' } },
        h('div', h('div.tiny.muted.up', 'What they hear'), heardOut),
        h('div', h('div.tiny.muted.up', 'Cash this season'), cashOut)),

      h('label.field','Arrival', h('select.input',{onchange:e => {st.arrival=e.target.value;}},
        h('option',{value:'now',selected:st.arrival !== 'next'},'This window'),h('option',{value:'next',selected:st.arrival === 'next'},'Next window · reserve payment now'))),
      h('label.field', h('input',{type:'checkbox',checked:st.loanBack,onchange:e => {st.loanBack=e.target.checked;}}),' Loan back until season end · seller covers wages'),
      g.save.clubs[p.clubId] ? h('label.field',h('input',{type:'checkbox',checked:st.buyBack,onchange:e => {st.buyBack=e.target.checked;}}),' Seller buy-back right · 150% of fee for two seasons') : null,
      verdictOut,
      h('button.btn',{disabled:neg.delegated,onclick:() => {neg.delegated=true; app.autosave(); app.refresh();}},neg.delegated ? 'Director instructed' : 'Delegate fee talks · up to asking price'),

      h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
        h('button.btn.pri', {
          style: { flex: 1 },
          'data-submit-fee':'true', disabled: !g.transferWindow(),
          onclick: () => {
            if (cashThisSeason(st) > g.myClubState().budget) {
              toast('That first payment is beyond the budget.', 'bad');
              return;
            }
            const res = g.negotiate(p.id, { ...st });
            toast(res.message,
              res.verdict === 'accept' ? '' : res.verdict === 'counter' ? 'warn' : 'bad');
            app.refresh();
          },
        }, icon('transfer'), g.transferWindow() ? 'Put the offer to them' : 'Window closed'),
        h('button.btn.sm', {
          onclick: () => { st.fee = neg.ask; st.instalments = 1; app.refresh(); },
        }, 'Meet their price'),
        h('button.btn.sm.danger', {
          onclick: () => { abandonTalks(g, p.id); toast('You walked away.'); app.go('market'); },
        }, 'Walk away'))));

  refresh();
  return el;
}

/* -------------------------------------------------------- the terms desk */

function termsDesk(app, p, neg) {
  const g = app.game;
  const demand = neg.demand;

  const st = app.termsDraft && app.termsDraft.id === p.id
    ? app.termsDraft
    : (app.termsDraft = {
        id: p.id, wage: demand.wage, years: demand.years,
        role: 'rotation', release: 0, bonus: demand.signingBonus || 0,
      });

  const chanceBar = h('div.meter', { style: { height: '8px' } }, h('i'));
  const chanceTxt = h('div.num', { style: { fontSize: '17px' } }, '');
  const reasonsEl = h('div', { style: { marginTop: '8px' } });

  const refresh = () => {
    const read = g.previewTerms(p.id, {
      wage: st.wage, years: st.years, release: releaseFor(st, p), role: st.role,
    });
    if (!read) return;
    const pct = Math.round(read.probability * 100);
    chanceTxt.textContent = `${pct}%`;
    chanceTxt.style.color = pct > 65 ? 'var(--good)' : pct > 35 ? 'var(--amber)' : 'var(--red)';
    const bar = chanceBar.querySelector('i');
    bar.style.width = `${pct}%`;
    bar.style.background = pct > 65 ? 'var(--good)' : pct > 35 ? 'var(--amber)' : 'var(--red)';

    while (reasonsEl.firstChild) reasonsEl.removeChild(reasonsEl.firstChild);
    for (const r of (read.reasons || []).slice(0, 3)) {
      reasonsEl.appendChild(h('div.chip.warn',
        { style: { display: 'flex', marginBottom: '4px' } }, r));
    }
    if (read.overPromise > 0.3) {
      reasonsEl.appendChild(h('div.chip.bad', { style: { display: 'flex' } },
        'You are promising more football than the squad supports.'));
    }
  };

  const wageOut = h('span.num', wage(st.wage));

  return (() => {
    const el = h('div.panel',
      h('h3', 'Personal terms', h('div.grow'),
        h('span.muted.tiny', `Fee agreed at ${money(neg.agreedFee)}`)),
      h('div.panel-body',
        h('p.tiny.dim', { style: { marginBottom: '12px', lineHeight: 1.6 } },
          `His representatives opened at ${wage(demand.wage)} a week over `
          + `${demand.years} years, with ${money(demand.signingBonus || 0)} to sign.`),

        h('div.field', { style: { marginBottom: '12px' } },
          h('label', { style: { display: 'flex', justifyContent: 'space-between' } },
            h('span', 'Weekly wage'), wageOut),
          h('input.input', {
            type: 'range','aria-label':'Weekly wage', min: Math.round(demand.wage * 0.5),
            max: Math.round(demand.wage * 1.9), step: 500, value: st.wage,
            oninput: (e) => { st.wage = +e.target.value; wageOut.textContent = wage(st.wage); refresh(); },
          }),h('div.range-ends',h('small',wage(Math.round(demand.wage*.5))),h('small',wage(Math.round(demand.wage*1.9))))),

        h('div.grid.g2', { style: { gap: '10px' } },
          h('div.field', h('label', 'Length'),
            h('select.input', { onchange: (e) => { st.years = +e.target.value; refresh(); } },
              [1, 2, 3, 4, 5].map((y) => h('option',
                { value: y, selected: y === st.years }, `${y} year${y === 1 ? '' : 's'}`)))),
          h('div.field', h('label', 'Release clause'),
            h('select.input', { onchange: (e) => { st.release = +e.target.value; refresh(); } },
              [[0, 'None'], [1, '1.5× value'], [2, '2.5× value']].map(([v, l]) =>
                h('option', { value: v, selected: v === st.release }, l))))),

        h('label.field','Signing bonus (€)',h('input.input',{type:'number',min:0,value:st.bonus,onchange:e => {st.bonus=Math.max(0,Math.round(+e.target.value)||0);}})),
        line('Agent fee', money(Math.round(demand.wage * 2))),
        h('div.field', { style: { marginTop: '12px' } },
          h('label', 'The role you are promising him'),
          h('div', { style: { display: 'grid', gap: '5px' } },
            ROLES.map((r) => h(`button.btn.talk${st.role === r.id ? '.on' : ''}`, {
              onclick: () => { st.role = r.id; app.refresh(); },
            },
              h('div', { style: { fontWeight: 700, fontSize: '12.5px' } }, r.label),
              h('div.tiny.muted', r.note))))),

        h('div', { style: { marginTop: '14px', paddingTop: '10px',
                            borderTop: '1px solid var(--line-soft)' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between',
                              alignItems: 'center', marginBottom: '5px' } },
            h('span.tiny.muted.up', 'Chance he signs'), chanceTxt),
          chanceBar,
          reasonsEl),

        h('div', { style: { display: 'flex', gap: '8px', marginTop: '12px' } },
          h('button.btn.pri', {
            style: { flex: 1 },
            onclick: () => {
              const res = g.offerTerms(p.id, {
                signOn:st.bonus, agentFee:Math.round(demand.wage*2),
                wage: st.wage, years: st.years, release: releaseFor(st, p), role: st.role,
              });
              if (!res.ok) { toast(res.message, 'bad'); app.refresh(); return; }
              stinger('signing');
              app.autosave();
              if (g.state(p.id).futureMove || g.state(p.id).loan) {
                toast(g.state(p.id).futureMove ? 'Agreement signed. Arrival booked for the next window.' : 'Signed and loaned back until season end.');
                app.go('market'); return;
              }
              app.negotiatingId = null;
              app.go('squad');
            },
          }, 'Offer the contract'),
          h('button.btn.sm.danger', {
            onclick: () => { abandonTalks(g, p.id); toast('You walked away.'); app.go('market'); },
          }, 'Walk away'))));
    refresh();
    return el;
  })();
}

const releaseFor = (st, p) => (st.release === 1 ? Math.round((p.live?.value ?? p.value) * 1.5)
  : st.release === 2 ? Math.round((p.live?.value ?? p.value) * 2.5) : 0);

function closedPanel(app, neg) {
  const done = neg.stage === 'done', g = app.game, ps = g.state(neg.playerId);
  // Say where he actually is: a next-window deal and a loan-back both leave
  // him at the selling club for now.
  const signed = ps?.futureMove
    ? `He has agreed to join. He arrives ${fmtDate(g.startYear, ps.futureMove.day, 'day')}${ps.futureMove.season > g.save.seasonNo ? ' next season' : ''}; the fee is reserved from your budget.`
    : ps?.loan?.parentClubId === g.save.manager.clubId
      ? `He is your player, loaned back to ${g.data.clubById.get(ps.clubId)?.name || 'his old club'} until the end of the season.`
      : 'He is your player. He will be in the squad from today.';
  return panel(done ? 'Signed' : 'Talks over',
    h('div.panel-body',
      h('p', done
        ? signed
        : 'This one is not happening. You can try again next window, '
          + 'though they will remember how it went.'),
      h('button.btn', { style: { marginTop: '12px' }, onclick: () => app.go('market') },
        'Back to transfers')));
}

/* --------------------------------------------------------------- the side */

function sidePanel(app, p, neg, stance) {
  const g = app.game;
  const cs = g.myClubState();
  const patience = neg.patience ?? 1;

  return h('div.grid', { style: { gap: '12px' } },
    panel('Where they stand', h('div.panel-body',
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px',
                          marginBottom: '9px' } },
        crest(g.data.clubById.get(stance.sellerId), 30),
        h('div', h('div', { style: { fontSize: '13px', fontWeight: 600 } },
          stance.sellerName),
          h(`div.chip.${stance.mood === 'keen' || stance.mood === 'willing' ? 'good'
             : stance.mood === 'hostile' ? 'bad' : 'warn'}`,
            { style: { display: 'inline-flex', marginTop: '3px' } }, moodLabel(stance.mood)))),
      h('p.tiny.dim', { style: { lineHeight: 1.6 } }, stance.note),

      h('div', { style: { marginTop: '12px' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
          h('span.tiny.muted.up', 'Their patience'),
          h('span.tiny.num', `${Math.round(patience * 100)}%`)),
        h('div', { style: { marginTop: '4px' } }, meter(patience, 1, 0.5, 0.25)),
        patience < 0.35
          ? h('p.tiny', { style: { color: 'var(--red)', marginTop: '6px', lineHeight: 1.5 } },
              'One more lowball and they end it.')
          : null))),

    (neg.rivals || []).length
      ? panel('Competition', h('div.panel-body',
          neg.rivals.map((r) => h('div', {
            style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '5px 0',
                     borderBottom: '1px solid var(--line-soft)' },
          },
            crest(g.data.clubById.get(r.clubId), 22),
            h('span', { style: { flex: 1, fontSize: '12.5px' } },
              g.data.clubById.get(r.clubId)?.name || '—'),
            h('span.num.tiny', money(r.fee)))),
          h('p.tiny.dim', { style: { marginTop: '8px', lineHeight: 1.6 } },
            'You will have to beat what is on the table.')))
      : null,

    panel('Your finances', h('div.panel-body',
      line('Transfer budget', money(cs.budget)),
      line('Weekly wage room',
        wage(Math.max(0, cs.wageBudget - g.mySquad()
          .reduce((a, q) => a + (q.live?.contract.wage || 0), 0)))),
      (g.save.finance.obligations || []).length
        ? line('Owed on past deals',
            money(g.save.finance.obligations.reduce((a, o) => a + o.amount, 0)))
        : null,
      h('p.tiny.muted', { style: { marginTop: '8px', lineHeight: 1.6 } },
        g.transferWindow()
          ? `${g.transferWindow().name} window is open.`
          : 'The window is shut — you can talk, but nothing can be signed.'))));
}

const moodLabel = (m) => ({
  keen: 'Want him gone', willing: 'Open to it', open: 'Would listen',
  firm: 'Full value only', hostile: 'Not for sale',
}[m] || m);

const line = (label, value) => h('div', {
  style: { display: 'flex', justifyContent: 'space-between', padding: '4px 0',
           borderBottom: '1px solid var(--line-soft)' },
}, h('span.dim.tiny', label), h('span.num', value));

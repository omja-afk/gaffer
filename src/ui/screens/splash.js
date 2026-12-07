/* The transfer splash.
 *
 * A signing that announces itself with a toast is a line of text; the games
 * stop everything and put the two crests on the screen with the fee under them,
 * because signing somebody is the most interesting thing that happens in a
 * transfer window and it should feel like it.
 *
 * The pundits are the only invented part, and they are reading the same numbers
 * the deal was made on — the fee against the valuation, his age against his
 * ceiling — so they can be sceptical of a bad deal rather than politely
 * enthusiastic about every one.
 */

import { h } from '../../core/dom.js';
import { money } from '../../core/fmt.js';
import { crest, portrait, modal, closeModal } from '../components.js';
import { stableUnit } from '../../core/rng.js';

const PUNDITS = ['Lina Pasquini', 'Elmo Blumberg', 'Kuno Lindwurm', 'Sophia Byrne',
                 'Urbano Suarez', 'Gunner Asper', 'Anastasie Poulin', 'Steven Burns',
                 'Zachariah Schultz'];

/* Each line is picked by what the deal actually is, not at random. */
const LINES = {
  bargain: ['That fee will look cheap in no time.',
            'Somebody has been asleep at the wheel letting that one go.',
            'For that money? Take it and run.'],
  steep: ['That is a lot of money for a footballer.',
          'He will have to be very good indeed to be worth that.',
          'The price is the risk here, not the player.'],
  young: ['There is a vision here. Just trust it.',
          'Buy the ceiling, not the player. This is the ceiling.',
          'Give him two years and nobody will remember the fee.'],
  old: ['Depends how quickly he finds his feet.',
        'Two good seasons left in him, maybe three.',
        'A short-term answer to a long-term question.'],
  neutral: ['That fee is looking tidy already.',
            'Hard to argue with the business.',
            'Talk is done — time to deliver.'],
  out: ['A big hole to fill, and not much time to fill it.',
        'The money is good. The replacement had better be too.',
        'Somebody has got themselves a player there.'],
};

/* Three different pundits saying three different things. Picking each one
 * independently gave two of them the same sentence, which reads less like a
 * panel and more like a glitch: pick one starting point and walk from it. */
function quotes(player, kind, n = 3) {
  const pool = LINES[kind] || LINES.neutral;
  const l0 = Math.floor(stableUnit(player.id, 40) * pool.length);
  const p0 = Math.floor(stableUnit(player.id, 30) * PUNDITS.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      who: PUNDITS[(p0 + i * 3) % PUNDITS.length],
      text: pool[(l0 + i) % pool.length],
    });
  }
  return out;
}

/**
 * Announce a completed transfer.
 *
 * `direction` is 'in' or 'out' and decides which way the crests read and what
 * happens to the budget line in the corner.
 */
export function transferSplash(app, { player, from, to, fee, direction, budget, delta }) {
  const ps = player.live;
  const value = ps?.value ?? player.value;
  const age = ps?.age ?? player.age;
  const pot = ps?.pot ?? player.pot;

  const kind = direction === 'out' ? 'out'
    : fee <= value * 0.78 ? 'bargain'
    : fee >= value * 1.45 ? 'steep'
    : age <= 23 && pot - (ps?.ovr ?? player.ovr) >= 5 ? 'young'
    : age >= 31 ? 'old' : 'neutral';

  const body = h('div.splash',
    h('div.splash-bud',
      h('label', 'Budget'),
      h('b', money(budget)),
      delta ? h('span', { class: delta > 0 ? 'up' : 'down' },
        `${delta > 0 ? '+' : '−'}${money(Math.abs(delta))}`) : null),

    h('div.splash-shot', portrait(player, 190, app.game.data)),

    h('div.splash-quotes',
      quotes(player, kind).map((q) => h('div.splash-q',
        h('b', q.who), h('p', q.text)))),

    h('div.splash-deal',
      h('div.splash-crests',
        crest(from, 54),
        h('span.splash-arrow', '▶'),
        crest(to, 54)),
      h('div.splash-kind', direction === 'out' ? 'TRANSFER OUT' : app.game.save.recordSigning?.id === player.id ? 'CLUB RECORD SIGNING' : 'TRANSFER IN'),
      h('div.splash-name', h('span', firstName(player)), h('b', lastName(player))),
      h('div.splash-fee', fee > 0 ? money(fee) : 'Free transfer')));

  modal({
    title: '',
    size: 'wide',
    className: 'splash-modal',
    body,
    actions: [h('button.btn.pri', { onclick: () => closeModal() }, 'Advance')],
  });
}

const firstName = (p) => {
  const n = (p.fullName || p.name || '').trim().split(/\s+/);
  return n.length > 1 ? n.slice(0, -1).join(' ') : '';
};
const lastName = (p) => {
  const n = (p.fullName || p.name || '').trim().split(/\s+/);
  return n[n.length - 1] || p.name;
};

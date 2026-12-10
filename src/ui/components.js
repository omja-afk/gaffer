/* Shared UI pieces: crests, portraits, rating pills, player rows, modals, toasts. */

import { h, icon, clear } from '../core/dom.js';
import { ovrClass, posGroup, money, initials, shortName } from '../core/fmt.js';
import { countryCode, flagImage } from '../core/flags.js';
import { archiveImage } from '../core/data.js';
import { getSettings } from '../game/save.js';

/* ----------------------------------------------------------------- crest */

/**
 * Club crest. Uses the official artwork where the edition data has a URL for it
 * and falls back to a generated badge in the club's colours — so a club without
 * licensed artwork still looks like itself rather than a broken image.
 */
export function crest(club, size = 32) {
  const s = getSettings();
  const [c1, c2] = club?.colours || ['#24354f', '#8aa0bd'];

  const badge = () => h('div.crest.ph.club-monogram', {
    role:'img','aria-label':club?.name || 'Club', title:club?.name,
    style: {
      width: size + 'px', height: size + 'px',
      fontSize: Math.round(size * 0.40) + 'px',
      background: `linear-gradient(150deg, ${c1}, ${c2})`,
      textShadow: '0 1px 2px rgba(0,0,0,.5)',
    },
  }, (club?.name || '?').split(/\s+/).length === 1 ? (club?.name || '?').slice(0,3).toUpperCase() : initials(club.name));

  if (!s.crests || !club?.crest) return badge();

  const wrap = h('div', { style: { position:'relative', width: size + 'px', height: size + 'px', flex: 'none' } }, badge());
  const img = h('img.crest', {
    src: club.crest, width: size, height: size, alt: club.name, loading: size>=32 ? 'eager' : 'lazy',
    referrerPolicy: 'no-referrer',
    style: { position:'absolute', inset:0, width: size + 'px', height: size + 'px', opacity:0 },
  });
  img.addEventListener('load', () => { img.style.opacity = '1'; wrap.firstChild.style.visibility = 'hidden'; });
  img.addEventListener('error', () => img.remove(), {once:true});
  wrap.appendChild(img);
  return wrap;
}

function badgeImage(src, title, size, fallback) {
  if (!src || !getSettings().crests) return fallback();
  return h('img.archive-badge', {src, alt:'', title, width:size, height:size,
    decoding:'async', onerror:e=>e.currentTarget.replaceWith(fallback())});
}

const domesticCups = new Set(['The National Cup','Copa del Campeonato','Coppa Nazionale','Nationalpokal','Coupe Nationale','Domestic Cup']);
const cupArtwork = new URL('../../assets/brand/domestic-cup.svg',import.meta.url).href;
const preseasonArtwork = new URL('../../assets/brand/preseason.svg',import.meta.url).href;

export function competitionBadge(data, competition, size = 24) {
  const name=(competition || '').split(' · ')[0];
  const fallback=()=>icon(name.toLowerCase().includes('friendly') ? 'ball' : 'trophy',size);
  const key=data.competitionArt?.get(name);
  const src=key ? archiveImage(key) : domesticCups.has(name) ? cupArtwork :
    name==='Pre-season friendly' ? preseasonArtwork : null;
  return badgeImage(src,name,size,fallback);
}

export function associationBadge(data, nation, size = 24) {
  const key=data.associations?.[countryCode(nation)];
  return badgeImage(key && archiveImage(key),nation+' national team',size,
    ()=>document.createDocumentFragment());
}

/* -------------------------------------------------------------- portrait */

/** Photographs are bundled and keyed by player identity. A kit and monogram
 * also identify a player offline or when no photograph is archived. */
export function portrait(player, size = 44, data = null) {
  const fill = size === 'fill';
  const clubId = player?.live && 'clubId' in player.live ? player.live.clubId : player?.clubId;
  const club = data?.clubById.get(clubId);
  const shirt = h('span.kit-monogram', initials(player?.name || '–'));
  const box = h('div.portrait.player-likeness', {
    title:player?.name, style:{width:fill?'100%':size+'px',height:fill?'100%':size+'px',
      '--jersey':club?.colours?.[0] || '#345966'}
  },shirt);
  const showShirt = () => {
    if (!getSettings().crests) return;
    const association = data?.associations?.[countryCode(player?.nat)];
    const src = club?.crest || (association && archiveImage(association));
    if (src) shirt.append(h('img.shirt-badge', {src,alt:'',title:club?.name || player.nat,
      loading:'lazy',decoding:'async',onerror:e=>e.currentTarget.remove()}));
  };
  if(!getSettings().portraits || player?.youth || !data?.photos?.[player.id]) {
    showShirt();
    return box;
  }
  const photo = data.photos[player.id];
  if(photo.startsWith('action/')) box.classList.add('match-photo');
  const img=h('img.portrait',{alt:player.name,loading:'lazy',decoding:'async',
    dataset:{art:photo},
    onload:e=>{ if(box.contains(e.currentTarget)) box.classList.add('has-photo'); },onerror:e=>{
      box.classList.remove('has-photo');
      e.currentTarget.remove();
      showShirt();
    }});
  img.src=archiveImage(photo);
  box.append(img);
  return box;
}

export function flag(nation, data, size = 18) {
  const src = flagImage(nation);
  const fallback = () => h('abbr.local-flag',{title:nation},nation || '—');
  if (!src) return fallback();
  return h('img.local-flag',{src,alt:nation,title:nation,width:size,height:Math.round(size*.75),
    decoding:'async',onerror:e=>e.currentTarget.replaceWith(fallback())});
}

/* ------------------------------------------------------------- data bits */

export const ovrPill = (v, extra = '') =>
  h(`div.ovr.${ovrClass(v)}${extra}`, String(Math.round(v)));

export const posPill = (pos) => h(`div.poschip.${posGroup(pos)}`, pos);

/** The five rating bands the palette is built around. */
export const ratingWord = (v) =>
  (v >= 85 ? 'elite' : v >= 79 ? 'great' : v >= 72 ? 'good' : v >= 64 ? 'ok' : 'poor');

export function potPill(ovr, pot) {
  const gap = pot - ovr;
  if (gap <= 0) return h('span.muted.tiny', '—');
  return h('span.tiny', { style: { color: gap >= 8 ? 'var(--good)' : 'var(--ink-2)' } },
    `+${gap}`);
}

/** A bar where a full bar is good — fitness, morale, confidence. */
export function meter(value, max = 1, warnBelow = 0.6, badBelow = 0.4) {
  const r = Math.max(0, Math.min(1, value / max));
  const cls = r < badBelow ? 'bad' : r < warnBelow ? 'warn' : '';
  return h('div.meter', h('i', { class:cls, style: { width: `${r * 100}%` } }));
}

/** A bar where a full bar is bad — budget consumed, wage bill against the cap. */
export function usageMeter(value, max = 1, warnAbove = 0.85, badAbove = 1) {
  const raw = max > 0 ? value / max : 0;
  const r = Math.max(0, Math.min(1, raw));
  const cls = raw >= badAbove ? 'bad' : raw >= warnAbove ? 'warn' : '';
  return h('div.meter', h('i', { class:cls, style: { width: `${r * 100}%` } }));
}

export const starRow = (v) => {
  const n=Math.max(.5,Math.min(5,Math.round(v/10)/2));
  return h('span.starbar',{role:'img','aria-label':n+' out of five stars',title:Math.round(v)+'/100'},Array.from({length:5},(_,i)=>h('i.'+(n>=i+1?'s-on':n>i?'s-half':'s-off'))));
};

export function formRun(form, len = 5) {
  const cells = [];
  const recent = (form || []).slice(-len);
  for (let i = 0; i < len - recent.length; i++) cells.push(h('i.x', '–'));
  for (const r of recent) cells.push(h(`i.${r}`, r));
  return h('div.form-run', cells);
}

/** Red/green delta — used for budgets, value changes and confidence swings. */
export const delta = (v, fmt = money) =>
  h('span', { class: v >= 0 ? 'pos' : 'neg' }, (v >= 0 ? '+' : '') + fmt(v));

export function statusChip(player) {
  const ps = player.live;
  if (!ps) return null;
  if (ps.injury) {
    return h('span.chip.bad', { title: ps.injury.name },
      icon('injury'), `${ps.injury.days}d`);
  }
  if (ps.bannedMatches > 0) return h('span.chip.warn', icon('card'), `Ban ${ps.bannedMatches}`);
  if (ps.listed) return h('span.chip.warn', 'Listed');
  // Physical condition is the honest number here — the composite "condition" also folds
  // in sharpness and morale, which is not what "tired" means to a manager.
  if (ps.fitness < 0.75) return h('span.chip.warn', 'Recovering');
  if (ps.sharpness < 0.4) return h('span.chip', 'Short of match sharpness');
  return null;
}

/* ---------------------------------------------------------------- modal */

let openModal = null;

export function modal({ title, body, actions, size = '', onClose, className = '' }) {
  document.querySelector('.md')?.dispatchEvent(new Event('clear-match-overlays'));
  closeModal();
  const scrim = h('div.scrim', {
    onclick: (e) => { if (e.target === scrim) closeModal(); },
  });
  const el = h(`div.modal${size ? '.' + size : ''}${className ? '.' + className : ''}`,
    {role:'dialog','aria-modal':'true','aria-label':typeof title === 'string' && title || 'Career decision'},
    h('div.modal-head',
      h('h2', title),
      h('button.x', { onclick: () => closeModal(), title: 'Close' }, icon('close'))),
    h('div.modal-body', body),
    actions && actions.length ? h('div.modal-foot', actions) : null,
  );
  scrim.appendChild(el);
  document.body.appendChild(scrim);
  openModal = { scrim, onClose, prior:document.activeElement };
  el.querySelector('button')?.focus({preventScroll:true});

  const esc = (e) => {
    if (e.key === 'Escape') { closeModal(); return; }
    if (e.key !== 'Tab') return;
    const focusable = [...el.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],summary,[tabindex="0"]')].filter(n=>n.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  document.addEventListener('keydown', esc);
  openModal.esc = esc;
  return { el, close: closeModal };
}

export function closeModal() {
  if (!openModal) return;
  const closing = openModal;
  openModal = null;
  document.removeEventListener('keydown', closing.esc);
  closing.scrim.remove();
  if (closing.prior?.isConnected) closing.prior.focus({preventScroll:true});
  closing.onClose?.();
  document.dispatchEvent(new Event('career-dialog-closed'));
}

/* --------------------------------------------------------------- toast */

/* The host is a persistent live region: it exists before the first toast, so
 * screen readers announce each toast as it is added. Warnings and failures are
 * alerts; everything else is a polite status. */
function toastHost() {
  let host = document.getElementById('toasts');
  if (!host) {
    host = h('div#toasts', { 'aria-live': 'polite', 'aria-relevant': 'additions' });
    document.body.appendChild(host);
  }
  return host;
}
if (typeof document !== 'undefined' && document.body) toastHost();

export function toast(text, kind = '') {
  const host = toastHost();
  const t = h(`div.toast${kind ? '.' + kind : ''}`,
    { role: kind === 'warn' || kind === 'bad' ? 'alert' : 'status' }, text);
  host.appendChild(t);
  setTimeout(() => {
    t.style.transition = 'opacity .3s, transform .3s';
    t.style.opacity = '0';
    t.style.transform = 'translateX(16px)';
    setTimeout(() => t.remove(), 320);
  }, 3200);
}

/* --------------------------------------------------------------- tables */

/**
 * A sortable table. `columns` is [{key, label, width, align, value, render, sort}].
 * `value` supplies the sort key; `render` the cell contents.
 */
export function dataTable(rows, columns, opts = {}) {
  let sortKey = opts.sortKey ?? columns[0].key;
  let dir = opts.sortDir ?? -1;

  const wrap = h('div.tbl-wrap');
  const table = h('table.tbl');
  const thead = h('thead');
  const tbody = h('tbody');
  table.append(thead, tbody);
  wrap.appendChild(table);

  const header = () => {
    clear(thead);
    thead.appendChild(h('tr', columns.map((c) => h(
      `th${c.sortable === false ? '' : '.s'}${c.key === sortKey ? '.sorted' : ''}`,
      {
        style: { width: c.width || 'auto', textAlign: c.align || 'left' },
        title: c.title || null,
        tabIndex:c.sortable===false?null:0,'aria-sort':c.key===sortKey?(dir===1?'ascending':'descending'):null,
        onkeydown:e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.currentTarget.click();}},
        onclick: c.sortable === false ? null : () => {
          if (sortKey === c.key) dir = -dir;
          else { sortKey = c.key; dir = c.defaultDir ?? -1; }
          opts.onSort?.(sortKey,dir);
          render();
        },
      },
      c.label,
      c.key === sortKey ? (dir < 0 ? ' ▾' : ' ▴') : '',
    ))));
  };

  const render = () => {
    header();
    const col = columns.find((c) => c.key === sortKey) || columns[0];
    const sorted = rows.slice().sort((a, b) => {
      const va = col.value ? col.value(a) : a[col.key];
      const vb = col.value ? col.value(b) : b[col.key];
      if (typeof va === 'string' || typeof vb === 'string') {
        return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
      }
      return ((vb ?? 0) - (va ?? 0)) * (dir < 0 ? 1 : -1);
    });
    clear(tbody);
    if (!sorted.length) {
      tbody.appendChild(h('tr', h('td', { colSpan: columns.length }, h('div.empty', opts.empty || 'Nothing here.'))));
      return;
    }
    for (const r of sorted) {
      const selected = opts.selected != null && opts.rowId && opts.rowId(r) === opts.selected;
      const cls = [opts.onRow ? 'click' : '', opts.rowClass?.(r) || '', selected ? 'sel' : '']
        .filter(Boolean).map((c) => '.' + c).join('');
      const tr = h(`tr${cls}`,
        columns.map((c) => h(`td${c.key === sortKey ? '.sorted' : ''}`,
          { style: { textAlign: c.align || 'left' } },
          c.render ? c.render(r) : String(c.value ? c.value(r) : r[c.key] ?? ''))));
      if (opts.onRow) tr.addEventListener('click', () => opts.onRow(r));
      tbody.appendChild(tr);
    }
  };

  render();
  return wrap;
}

/**
 * The header bar: where you are, what this screen is, and its own tabs.
 *
 * A `.subtabs` element passed in here is placed on the title's line behind a
 * hairline rule, which is where the games put it; anything else is pushed to
 * the right-hand end as before.
 */
export const pageHead = (title, sub, ...right) => {
  const isTabs = (n) => n && n.classList && n.classList.contains('subtabs');
  const tabs = right.filter(isTabs);
  const rest = right.filter((n) => n && !isTabs(n));
  return h('div.page-head',
    sub ? h('div.sub', sub) : null,
    h('h1', title),
    tabs.length ? h('div.ph-rule') : null,
    ...tabs,
    h('div.grow'),
    ...rest);
};

export const panel = (title, ...body) =>
  h('div.panel', title ? h('h3', title) : null, ...body);

/* ------------------------------------------------------------- FC card */

/** Card metal, read off the rating the way the games do it. */
export const cardTier = (ovr) => (ovr >= 84 ? 'elite' : ovr >= 75 ? 'gold'
                                 : ovr >= 65 ? 'silver' : 'bronze');

/**
 * The big player card: rating and position up the left, portrait filling the
 * right, name across a band, nation and club beneath it. `opts.slot` shows the
 * rating he would actually play at in that position rather than his own, and
 * marks the card when he is out of position.
 */
export function fcCard(player, data, opts = {}) {
  const { slot = null, fit = null, offPosition = false, width = null,
          onClick = null, condition = null } = opts;

  const shown = Math.round(opts.rating ?? player.ovr);
  const card = h(`div.fc.${cardTier(shown)}${offPosition ? '.off' : ''}`, {
    style: width ? { '--fcw': width } : {},
    title: slot ? `${player.name} — ${fit || 'natural'} at ${slot}` : player.name,
  });
  if (onClick) {
    card.dataset.player=player.id;
    card.tabIndex = 0; card.setAttribute('role','button');
    card.setAttribute('aria-label', `${opts.selectable ? 'Select':'Open'} ${player.name}, ${slot || player.pos}, rated ${shown}`);
    card.addEventListener('keydown', (e) => { if (['Enter',' '].includes(e.key)) { e.preventDefault(); card.click(); } });
  }
  if (width) card.style.setProperty('--fcw', width);

  const club = data?.clubById?.get(player.live?.clubId ?? player.clubId);

  // Element.append() turns a null into the literal text "null"; h()'s own child
  // handling drops them, so filter before handing them over.
  const parts = [
    h('div.fc-top',
      h('div.fc-ovr', String(shown)),
      h('div.fc-pos', slot || player.pos)),
    h('div.fc-pic', portrait(player, 'fill', data)),
    h('div.fc-name', shortName(player.name)),
    h('div.fc-foot', flag(player.nat, data, 14), club ? crest(club, 14) : null),
    offPosition ? h('div.fc-fit', { title: `Out of position at ${slot}` }) : null,
    condition != null ? h('div.fc-cond', meter(condition)) : null,
  ].filter(Boolean);
  card.append(...parts);

  if (onClick) card.addEventListener('click', onClick);
  return card;
}

/** An empty position on the pitch or the bench. */
export function fcEmpty(slot, width = null) {
  const card = h('div.fc.bronze', { style: { display: 'grid', placeItems: 'center' } });
  if (width) card.style.setProperty('--fcw', width);
  card.style.background = 'rgba(8,14,24,.55)';
  card.style.border = '1px dashed var(--ink-3)';
  card.append(h('div.fc-pos', { style: { fontSize: '13px', opacity: .8 } }, slot || '+'));
  return card;
}

/* -------------------------------------------------------- stat strip */

/**
 * The band of headline numbers that sits under a screen's title. One
 * implementation so that every screen's strip is the same object, rather than
 * each one growing its own slightly different version.
 *
 * Cells are [label, value, colour?, note?]; falsy entries are dropped.
 */
export function statStrip(...cells) {
  return h('div.statstrip', cells.filter(Boolean).map(([label, value, colour, note]) =>
    h('div.strip-cell',
      h('label', label),
      h('b', { style: colour ? { color: colour } : {} }, String(value)),
      note ? h('i', note) : null)));
}

/** The row of sub-tabs a screen uses to switch between its own views. */
export function subTabs(current, onPick, tabs, opts = {}) {
  return h(`div.subtabs${opts.small ? '.sm' : ''}`, tabs.filter(Boolean).map(([id, label, count]) =>
    h(`button.subtab${current === id ? '.on' : ''}`,
      { onclick: () => onPick(id) },
      label, count ? h('span.subtab-n', String(count)) : null)));
}

/* --------------------------------------------------- performance list */

/** The colour a match rating is shown in: mint, peach, magenta. */
export const matchRatingColour = (r) =>
  (r >= 8 ? 'var(--r-elite)' : r >= 7 ? 'var(--r-great)'
   : r >= 6.2 ? 'var(--r-good)' : 'var(--r-poor)');

/**
 * The in-match squad list: position, name, rating, goals, assists, with a
 * highlighted row and the arrows that say who went off for whom.
 *
 * `rows` are {id, pos, name, rating, goals, assists, onBench, cameOn, wentOff,
 * yellow, red, captain}. `opts.selectedId` highlights one, `opts.onSelect` is
 * called with a row when it is clicked.
 */
export function performanceList(rows, opts = {}) {
  const { selectedId = null, onSelect = null, showAssists = true } = opts;

  const head = h('div.perf-head',
    h('span.perf-pos', 'Pos'),
    h('span.perf-name', 'Name'),
    h('span.perf-sub'),
    h('span.perf-mr', 'MR'),
    h('span.perf-g', 'G'),
    showAssists ? h('span.perf-ast', 'Ast') : null);

  const body = rows.map((r) => {
    const sel = selectedId != null && r.id === selectedId;
    const row = h(`div.perf-row${sel ? '.on' : ''}${r.onBench ? '.bench' : ''}`,
      h('span.perf-pos', r.pos || '—'),
      h('span.perf-name',
        r.captain ? h('i.perf-cap', { title: 'Captain' }) : null,
        r.name,
        r.yellow ? h('i.perf-booking.y', { title: 'Booked' }) : null,
        r.red ? h('i.perf-booking.r', { title: 'Sent off' }) : null),
      // Both arrows together is how the games mark a change: one player out,
      // one in, on the row of each.
      h('span.perf-sub',
        r.wentOff ? h('i.perf-arr.off', '◀') : null,
        r.cameOn ? h('i.perf-arr.on', '▶') : null),
      h('span.perf-mr', { style: { color: matchRatingColour(r.rating ?? 0) } },
        r.rating == null ? '—' : r.rating.toFixed(1)),
      h('span.perf-g', String(r.goals ?? 0)),
      showAssists ? h('span.perf-ast', String(r.assists ?? 0)) : null);
    if (onSelect) {
      row.style.cursor = 'pointer';
      row.addEventListener('click', () => onSelect(r));
    }
    return row;
  });

  return h('div.perf', head, h('div.perf-body', body));
}

/**
 * The card above that list: who is selected, his rating as a ring.
 * `data` is the edition, for the portrait and crest.
 */
export function performanceHeader(player, row, data) {
  if (!player) return h('div.perf-card.empty-card', h('span.tiny.muted', 'Select a player'));
  const r = row?.rating ?? 0;
  const pct = Math.max(0, Math.min(1, r / 10));
  const C = 2 * Math.PI * 26;
  const colour = matchRatingColour(r);

  const ring = h('div.perf-ring');
  ring.innerHTML = `
    <svg viewBox="0 0 60 60" width="60" height="60">
      <circle cx="30" cy="30" r="26" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="4"/>
      <circle cx="30" cy="30" r="26" fill="none" stroke="${colour}" stroke-width="4"
              stroke-linecap="round" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"
              transform="rotate(-90 30 30)"/>
    </svg>`;
  ring.appendChild(h('b', { style: { color: colour } }, r ? r.toFixed(1) : '—'));

  return h('div.perf-card',
    h('div.perf-ovr', h('b', String(player.ovr ?? '—')), h('span', 'OVR')),
    portrait(player, 62, data),
    h('div.perf-who',
      h('div.perf-first', player.name.split(' ').slice(0, -1).join(' ') || ' '),
      h('div.perf-last', player.name.split(' ').slice(-1)[0]),
      h('div.tiny.muted', `${row?.pos || player.pos}`
        + (row?.minutes != null ? ` · ${row.minutes}'` : ''))),
    ring);
}

/* The six headline numbers every card in the games shows. Shared, because the
   profile and the squad hub must agree about what a player's pace is. */
export function sixValues(p) {
  if (p.pos === 'GK') {
    return [['DIV', p.gkDiving], ['HAN', p.gkHandling], ['KIC', p.gkKicking],
            ['REF', p.gkReflexes],
            ['SPD', Math.round((p.acceleration + p.sprintSpeed) / 2)],
            ['POS', p.gkPositioning]];
  }
  return [
    ['PAC', Math.round(p.acceleration * 0.45 + p.sprintSpeed * 0.55)],
    ['SHO', Math.round(p.finishing * 0.45 + p.shotPower * 0.2
                     + p.longShots * 0.2 + p.positioning * 0.15)],
    ['PAS', Math.round(p.shortPass * 0.45 + p.vision * 0.3 + p.crossing * 0.25)],
    ['DRI', Math.round(p.dribbling * 0.5 + p.ballControl * 0.35 + p.agility * 0.15)],
    ['DEF', Math.round(p.marking * 0.35 + p.standTackle * 0.35 + p.interceptions * 0.3)],
    ['PHY', Math.round(p.strength * 0.5 + p.stamina * 0.3 + p.aggression * 0.2)],
  ];
}

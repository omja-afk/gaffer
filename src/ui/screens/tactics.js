/* Tactics: the pitch, the XI, the bench, and the instructions. Drag a player onto
 * a position to swap him in; drag between pitch and bench to substitute. */

import { h, icon } from '../../core/dom.js';
import { ovrClass } from '../../core/fmt.js';
import { portrait, ovrPill, posPill, meter, panel, pageHead, toast, statusChip }
  from '../components.js';
import {
  FORMATIONS, FORMATION_IDS, MENTALITIES, PRESSING, TEMPO, WIDTH,
  fitRating, fitLabel, teamStrength, autoPickXI, autoPickBench,
} from '../../game/tactics.js';
import { openPlayer } from './player.js';

export function renderTactics(app) {
  const g = app.game;
  const t = g.save.tactics;
  const squad = g.mySquad();
  const slots = (FORMATIONS[t.formation] || FORMATIONS['4-2-3-1']).slots;
  const byId = new Map(squad.map((p) => [p.id, p]));

  const entries = t.lineup.map((id, i) => {
    const p = byId.get(id);
    return p ? { player: p, slot: slots[i][0], condition: p.condition ?? 1 } : null;
  }).filter(Boolean);
  const strength = entries.length ? teamStrength(entries, t) : null;

  const formationSel = h('select.input', {
    onchange: (e) => {
      t.formation = e.target.value;
      const avail = squad.filter((p) => p.available !== false);
      t.lineup = autoPickXI(avail, t.formation);
      t.bench = autoPickBench(avail, t.lineup);
      app.refresh();
    },
  }, FORMATION_IDS.map((id) => h('option',
    { value: id, selected: t.formation === id }, FORMATIONS[id].name)));

  const issues = g.lineupIssues();

  return h('div',
    pageHead('Tactics', `${g.club.name} · ${FORMATIONS[t.formation]?.name}`,
      h('button.btn', {
        onclick: () => { g.autoSelect(); toast('Assistant picked the side'); app.refresh(); },
      }, icon('squad'), 'Auto pick'),
      h('div.field', { style: { width: '180px' } }, formationSel)),

    h('div.grid', { style: { gridTemplateColumns: 'minmax(0,460px) minmax(0,1fr) 300px' } },
      pitch(app, slots, byId),
      h('div.grid',
        strengthPanel(strength, issues),
        instructions(app),
        setPieces(app, squad)),
      benchPanel(app, squad, byId)));
}

/* ----------------------------------------------------------------- pitch */

function pitch(app, slots, byId) {
  const g = app.game;
  const t = g.save.tactics;

  const lines = h('div.lines');
  lines.innerHTML = `
    <svg viewBox="0 0 68 105" preserveAspectRatio="none" width="100%" height="100%">
      <rect x="1" y="1" width="66" height="103"/>
      <line x1="1" y1="52.5" x2="67" y2="52.5"/>
      <circle cx="34" cy="52.5" r="9.15"/>
      <rect x="13.85" y="1" width="40.3" height="16.5"/>
      <rect x="24.85" y="1" width="18.3" height="5.5"/>
      <rect x="13.85" y="87.5" width="40.3" height="16.5"/>
      <rect x="24.85" y="98.5" width="18.3" height="5.5"/>
    </svg>`;

  const el = h('div.pitch', lines);

  slots.forEach(([slot, x, y], i) => {
    const id = t.lineup[i];
    const p = id ? byId.get(id) : null;
    const node = slotNode(app, { index: i, slot, player: p });
    node.style.left = `${x}%`;
    node.style.bottom = `${y}%`;
    node.style.top = 'auto';
    node.style.transform = 'translate(-50%, 50%)';
    el.appendChild(node);
  });

  return h('div.panel', { style: { padding: '14px' } }, el,
    h('p.tiny.muted', { style: { marginTop: '10px', textAlign: 'center' } },
      'Drag a player onto another position to swap, or onto the bench to take him out.'));
}

function slotNode(app, { index, slot, player }) {
  const g = app.game;
  const fit = player ? fitLabel(player, slot) : null;
  const off = fit && fit !== 'natural' && fit !== 'accomplished';

  const node = h(`div.slot${player ? '' : '.empty-slot'}${off ? '.off' : ''}`,
    { draggable: !!player, dataset: { index: String(index), kind: 'slot' } },
    h('div.slot-card', {
      style: player ? {
        borderColor: off ? 'var(--amber)' : `var(--r-${word(player.ovr)})`,
      } : {},
      title: player ? `${player.name} — ${fit} at ${slot}` : `Empty ${slot}`,
    },
      player
        ? h('div.n', { style: { color: `var(--r-${word(player.ovr)})` } },
            String(Math.round(fitRating(player, slot))))
        : h('div.n.muted', '+'),
      player ? h('div.badge', player.pos) : null),
    h('div.slot-name', player ? player.name : '—'),
    h('div.slot-pos', slot),
    player && player.condition < 0.75
      ? h('div', { style: { width: '42px' } }, meter(player.condition)) : null);

  if (player) {
    node.addEventListener('dblclick', () => openPlayer(app, player.id));
  }
  wireDrag(app, node);
  return node;
}

const word = (v) => v >= 85 ? 'elite' : v >= 79 ? 'great' : v >= 72 ? 'good' : v >= 64 ? 'ok' : 'poor';

/* ----------------------------------------------------------------- bench */

function benchPanel(app, squad, byId) {
  const g = app.game;
  const t = g.save.tactics;
  const inXI = new Set(t.lineup.filter(Boolean));
  const benchIds = (t.bench || []).filter((id) => byId.has(id) && !inXI.has(id));
  const rest = squad.filter((p) => !inXI.has(p.id) && !benchIds.includes(p.id));

  const row = (p, kind, index) => {
    const node = h(`div.subrow`, {
      draggable: true, dataset: { id: String(p.id), kind, index: String(index ?? 0) },
      ondblclick: () => openPlayer(app, p.id),
    },
      portrait(p, 26, g.data),
      posPill(p.pos),
      h('span', { style: { flex: 1, fontSize: '12.5px', overflow: 'hidden',
                           textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, p.name),
      statusChip(p) || meter(p.condition ?? 1),
      ovrPill(p.ovr));
    wireDrag(app, node);
    return node;
  };

  return h('div.grid',
    panel(h('span', 'Substitutes ', h('span.muted.tiny', `${benchIds.length}/7`)),
      h('div.panel-body',
        h('div.subs', { dataset: { dropzone: 'bench' } },
          benchIds.length
            ? benchIds.map((id, i) => row(byId.get(id), 'bench', i))
            : h('div.empty.tiny', 'Drag players here')))),
    panel(h('span', 'Reserves ', h('span.muted.tiny', String(rest.length))),
      h('div.panel-body', { style: { maxHeight: '420px', overflowY: 'auto' } },
        h('div.subs', rest.length
          ? rest.map((p) => row(p, 'reserve'))
          : h('div.empty.tiny', 'Everyone is involved')))));
}

/* ------------------------------------------------------------ drag & drop */

let dragSrc = null;

function wireDrag(app, node) {
  node.addEventListener('dragstart', (e) => {
    dragSrc = { ...node.dataset };
    node.classList.add('drag');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', node.dataset.id || node.dataset.index); } catch {}
  });
  node.addEventListener('dragend', () => { node.classList.remove('drag'); dragSrc = null; });
  node.addEventListener('dragover', (e) => { e.preventDefault(); node.classList.add('over'); });
  node.addEventListener('dragleave', () => node.classList.remove('over'));
  node.addEventListener('drop', (e) => {
    e.preventDefault();
    node.classList.remove('over');
    if (!dragSrc) return;
    applyDrop(app, dragSrc, { ...node.dataset });
  });
}

/** Swap two shirts. Every combination of pitch / bench / reserves is handled here. */
function applyDrop(app, from, to) {
  const t = app.game.save.tactics;
  const squad = app.game.mySquad();
  const idAt = (d) => d.kind === 'slot' ? t.lineup[+d.index] : +d.id;

  const a = idAt(from);
  const b = idAt(to);
  if (a == null || (a === b && from.kind === to.kind)) return;

  const removeFromBench = (id) => { t.bench = (t.bench || []).filter((x) => x !== id); };

  if (from.kind === 'slot' && to.kind === 'slot') {
    const i = +from.index, j = +to.index;
    [t.lineup[i], t.lineup[j]] = [t.lineup[j], t.lineup[i]];
  } else if (to.kind === 'slot') {
    // Bench or reserve player into the XI; whoever was there goes to the bench.
    const j = +to.index;
    const displaced = t.lineup[j];
    t.lineup[j] = a;
    removeFromBench(a);
    if (displaced) {
      t.bench = [...(t.bench || []).filter((x) => x !== displaced), displaced].slice(0, 7);
    }
  } else if (from.kind === 'slot' && to.kind === 'bench') {
    const i = +from.index;
    t.lineup[i] = b || null;
    removeFromBench(b);
    t.bench = [...(t.bench || []).filter((x) => x !== a), a].slice(0, 7);
  } else {
    // Bench <-> reserves.
    if (to.kind === 'bench') {
      removeFromBench(a);
      const idx = (t.bench || []).indexOf(b);
      const next = (t.bench || []).slice();
      if (idx >= 0) next.splice(idx, 0, a); else next.push(a);
      t.bench = next.slice(0, 7);
    } else {
      removeFromBench(a);
    }
  }
  app.refresh();
}

/* ---------------------------------------------------------- instructions */

function instructions(app) {
  const t = app.game.save.tactics;
  const group = (label, list, key) => h('div', { style: { marginBottom: '12px' } },
    h('div.tiny.muted.up', { style: { marginBottom: '5px' } }, label),
    h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
      list.map((o) => h(`button.btn.sm${t[key] === o.id ? '.on' : ''}`,
        { onclick: () => { t[key] = o.id; app.refresh(); } }, o.name))));

  return panel('Team instructions',
    h('div.panel-body',
      group('Mentality', MENTALITIES, 'mentality'),
      group('Defensive line', PRESSING, 'pressing'),
      group('Tempo', TEMPO, 'tempo'),
      group('Width', WIDTH, 'width')));
}

function strengthPanel(strength, issues) {
  if (!strength) {
    return panel('Team strength', h('div.empty', 'Pick a side to see its ratings.'));
  }
  const bar = (label, v) => h('div', { style: { marginBottom: '9px' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px',
                        marginBottom: '3px' } },
      h('span.dim', label), h('span.num', String(Math.round(v)))),
    h('div.meter', { style: { height: '6px' } },
      h('i', { style: { width: `${Math.min(100, (v / 95) * 100)}%` } })));

  return panel('Team strength',
    h('div.panel-body',
      bar('Attack', strength.att),
      bar('Midfield', strength.mid),
      bar('Defence', strength.def),
      h('div', { style: { display: 'flex', justifyContent: 'space-between',
                          marginTop: '10px', paddingTop: '10px',
                          borderTop: '1px solid var(--line-soft)' } },
        h('span.dim.tiny.up', 'Overall'),
        h('span.num', { style: { fontSize: '20px', color: 'var(--acc)' } },
          String(Math.round(strength.overall)))),
      issues.length ? h('div', { style: { marginTop: '12px' } },
        issues.slice(0, 4).map((i) =>
          h(`div.chip.${i.kind === 'bad' ? 'bad' : 'warn'}`,
            { style: { marginBottom: '4px', display: 'flex' } }, i.text))) : null));
}

function setPieces(app, squad) {
  const t = app.game.save.tactics;
  const outfield = squad.filter((p) => p.pos !== 'GK');
  const sel = (key, label, rank) => {
    const sorted = outfield.slice().sort(rank);
    return h('div.field', { style: { marginBottom: '8px' } },
      h('label', label),
      h('select.input', {
        onchange: (e) => { t[key] = +e.target.value; app.refresh(); },
      }, sorted.slice(0, 12).map((p) => h('option',
        { value: p.id, selected: t[key] === p.id },
        `${p.name} (${p.pos})`))));
  };

  return panel('Set pieces & captain',
    h('div.panel-body',
      sel('penalties', 'Penalties', (a, b) =>
        (b.penalties + b.composure) - (a.penalties + a.composure)),
      sel('freeKicks', 'Free kicks', (a, b) => b.fkAccuracy - a.fkAccuracy),
      sel('corners', 'Corners', (a, b) => b.crossing - a.crossing),
      sel('captain', 'Captain', (a, b) =>
        (b.ovr + (b.live?.age ?? 0)) - (a.ovr + (a.live?.age ?? 0)))));
}

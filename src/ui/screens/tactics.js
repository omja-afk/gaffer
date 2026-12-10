/* The pitch half of the Squad screen: the XI laid out in the formation, the bench
 * under it, and the instructions beside it. Drag a card onto another position to
 * swap, or onto the bench to take him out.
 *
 * This renders a body, not a whole screen — squad.js owns the heading and the
 * Pitch / List tabs, so that picking a side and reading the squad are one place
 * rather than two screens that each know half of it. */

import { gamePlanDesk } from './gameplan.js';
import { h, icon, clear } from '../../core/dom.js';
import { sixValues, portrait, panel, toast, fcCard, fcEmpty, modal, closeModal } from '../components.js';
import {
  FORMATIONS, FORMATION_IDS,
  fitRating, fitLabel, teamStrength, autoPickXI, autoPickBench, shapeOf, slotNameAt,
  isCustomShape, BENCH_SIZE as BENCH_MAX,
  resetRoles, PRESETS, applyPreset,
  mentalityOf, pressingOf, buildUpOf,
} from '../../game/tactics.js';
import {
  assignmentAt, setAssignment, rolesFor, roleById, roleBonus, FOCUSES, RADAR_AXES, radar,
} from '../../game/roles.js';
import { openPlayer, playerRadarPanel } from './player.js';


export function pitchView(app) {
  const g = app.game;
  const t = g.save.tactics;
  const squad = g.mySquad();
  const slots = shapeOf(t);
  const byId = new Map(squad.map((p) => [p.id, p]));

  const entries = t.lineup.map((id, i) => {
    const p = byId.get(id);
    return p ? { player: p, slot: slots[i][0], condition: p.condition ?? 1 } : null;
  }).filter(Boolean);
  const strength = entries.length ? teamStrength(entries, t) : null;

  const issues = g.lineupIssues();
  const selected = byId.get(app.sheetPlayer) || byId.get(t.lineup.find(id=>byId.has(id))) || squad[0];
  app.sheetPlayer=selected?.id;
  function details(p) {
    if(!p)return h('p','Select a registered player.');
    const ps=p.live, index=t.lineup.indexOf(p.id);
    const compare=byId.get(app.sheetComparison);
    const usable=compare && compare.id!==p.id && (compare.pos==='GK')===(p.pos==='GK') ? compare : null;
    const fact=(label,value)=>h('div',h('span',label),h('strong',String(value)));
    const assignment=index<0?null:assignmentAt(t,index,slots[index][0]);
    const radar=playerRadarPanel(p,usable).querySelector('.player-radar');
    const other=usable && sixValues(usable);
    const labels={PAC:'Pace',SHO:'Shooting',PAS:'Passing',DRI:'Dribbling',DEF:'Defending',PHY:'Physical',DIV:'Diving',HAN:'Handling',KIC:'Kicking',REF:'Reflexes',SPD:'Speed',POS:'Positioning'};
    return h('div.detail-inner',h('header',portrait(p,90,g.data),h('div',h('small',(p.live?.shirtClub===g.club.id?'#'+p.live.shirtNumber+' · ':'')+p.pos+' · '+p.age+' years'),h('h2',p.name)),h('b',String(p.ovr)),radar),
      h('div.selection-facts',fact('Physical condition',Math.round((ps?.fitness ?? 1)*100)+'%'),
        fact('Match sharpness',Math.round((ps?.sharpness ?? 0)*100)+'%'),fact('Morale',Math.round((ps?.morale ?? 0)*100)+'%')),
      h('section.sheet-attributes',h('h3',usable?'Comparison · '+usable.name:'Player attributes'),sixValues(p).map(([key,n],i)=>
        h('div.attribute-line',h('span',labels[key] || key),h('div',h('i',{style:{width:n+'%',background:n>=80?'#91df87':n>=65?'#e7d079':'#df8c70'}})),
          h('b',String(n)),other && h('em',String(other[i][1]))))),
      h('label.compare-player','Compare with',h('select.input',{'aria-label':'Compare with',onchange:e=>{
        app.sheetComparison=+e.target.value; aside.replaceChildren(details(p));
      }},h('option',{value:'',selected:!usable},'Choose a teammate'),squad.filter(x=>x.id!==p.id && (x.pos==='GK')===(p.pos==='GK')).map(x=>
        h('option',{value:x.id,selected:usable?.id===x.id},x.name+' · '+x.pos+' · '+x.ovr)))),
      h('div.detail-actions',h('button.btn.sm',{onclick:()=>openPlayer(app,p.id)},'Full profile'),
        h('button.btn.sm',{onclick:()=>swapDialog(app,p.id)},'Swap player'),assignment && h('button.btn.sm',{onclick:()=>openRole(app,index,slots[index][0],p)},roleById(assignment.role).name+' · Instructions')));
  }
  const aside=h('aside.sheet-detail',details(selected));
  function selectCard(id, initial=false) {
    const p=byId.get(id);
    if(!p)return;
    // A card the manager clicked, as opposed to the one shown by default: an
    // empty bench slot clicked next takes that player.
    if(!initial) app.pickedPlayer=id;
    app.sheetPlayer=id; aside.replaceChildren(details(p));
    for(const card of desk.querySelectorAll('.fc[data-player]'))card.setAttribute('aria-pressed',String(+card.dataset.player===id));
  }
  const desk=h('section.sheet-desk',
    h('div.sheet-tools', h('label','Formation ',formationSelector(app,squad)),
      h('strong','Starting XI · '+(strength ? Math.round(strength.overall) : '—')+' OVR'),
      h('button.btn.sm',{onclick:()=>{g.autoSelect();app.autosave();app.refresh();}},'Auto pick'),
      issues.length ? h('button.btn.sm',{onclick:()=>issueList(app,issues)},issues.length+(issues.length===1?' selection issue':' selection issues')) : h('span.ready-status',{role:'status'},'✓ XI ready · all players available'),
      h('button.btn.sm',{onclick:()=>swapDialog(app)},'Swap players')),
    h('div.team-workspace',h('div.sheet-left',pitch(app,slots,byId,false,selectCard),benchStrip(app,squad,byId,selectCard),
      h('details.panel.sheet-drawer',h('summary','Reserves · '+squad.filter(p=>!t.lineup.includes(p.id)&&!liveBench(app).includes(p.id)).length),reservesPanel(app,squad,byId,selectCard))),aside));
  if(selected) selectCard(selected.id, true);
  return desk;
}

export function renderTactics(app) {
  const g=app.game, squad=g.mySquad(), t=g.save.tactics, slots=shapeOf(t);
  const byId=new Map(squad.map(p=>[p.id,p]));
  const entries=t.lineup.map((id,i)=>({player:byId.get(id),slot:slots[i][0],condition:byId.get(id)?.condition ?? 1})).filter(e=>e.player);
  const coordinates=slots.map(([label,x,y],i)=>h('div.slot-coordinates',label,
    ...[[x,'Width'],[y,'Depth']].map(([v,axis])=>h('label',axis,h('input',{type:'number',min:0,max:100,value:v,disabled:i===0,onchange:e=>{
      const current=shapeOf(t)[i]; moveSlot(app,i,axis==='Width'?Number(e.target.value):current[1],axis==='Depth'?Number(e.target.value):current[2]);}})))));
  const detailBody=()=>h('div.coaching-grid',
    h('div.grid',shapePanel(app,squad,entries.length && teamStrength(entries,t),g.lineupIssues()),formationTemplates(app),planPanel(app)),
    h('div.grid',analysisPanel(app,slots),setPieces(app,squad)),
    h('div.grid',h('label.field','Defensive line · '+(t.lineHeight ?? 50),
      h('input',{type:'range',min:10,max:90,step:5,value:t.lineHeight ?? 50,onchange:e=>{t.lineHeight=Number(e.target.value);app.autosave();app.refresh();}})),
      h('details.panel',h('summary','Edit custom positions and player roles'),pitch(app,slots,byId),coordinates)));
  const detail=h('details.coaching-tools',{open:!!app.coachingToolsOpen,ontoggle:e=>{if(e.target.isConnected)app.coachingToolsOpen=e.target.open;}},
    h('summary','Formation, roles & set pieces'),detailBody());
  return h('div.tactics-room',gamePlanDesk(app,null,()=>detail.lastChild.replaceWith(detailBody())),detail);
}

function formationTemplates(app) {
  const t=app.game.save.tactics;
  const picker=h('select.input',{'aria-label':'Formation template'},PRESETS.map(p=>
    h('option',{value:p.id,selected:t.preset===p.id},p.name+' · '+FORMATIONS[p.formation].name)));
  return h('details.panel',h('summary','Formation templates'),h('div.panel-body',picker,
    h('button.btn.sm',{onclick:()=>{
      applyPreset(t,picker.value);
      const eligible=app.game.mySquad().filter(p=>p.available!==false);
      t.lineup=autoPickXI(eligible,t.formation);t.bench=autoPickBench(eligible,t.lineup);
      app.autosave();app.refresh();
    }},'Apply template and pick XI')));

}

function swapDialog(app,preferred) {
  const g=app.game, t=g.save.tactics, squad=g.mySquad();
  const pos=p=>{
    const i=t.lineup.indexOf(p.id);
    return i>=0 ? {kind:'slot',index:i} : {kind:t.bench.includes(p.id)?'bench':'reserve',id:p.id};
  };
  const pick=(label,selected)=>h('label.field',label,h('select.input',squad.map(p=>h('option',{value:p.id,selected:p.id===selected},p.name+' · '+(pos(p).kind==='slot'?shapeOf(t)[pos(p).index][0]:pos(p).kind)))));
  const first=pick('Player',preferred || t.lineup[0]),second=pick('Swap with',t.bench.find(id=>id!==preferred));
  const destinations={reserve:{kind:'reserve'},bench:{kind:'bench'}};
  second.lastChild.append(h('option',{value:'reserve'},'Move to reserves'));
  if(liveBench(app).length<BENCH_MAX) second.lastChild.append(h('option',{value:'bench'},'Empty bench place'));
  t.lineup.forEach((id,index)=>{
    if(!id){const key='vacant-'+index;destinations[key]={kind:'slot',index};
      second.lastChild.append(h('option',{value:key},'Vacant '+shapeOf(t)[index][0]));}
  });
  modal({title:'Swap players',body:h('div',first,second),actions:[h('button.btn.pri',{onclick:()=>{
    const a=g.player(+first.lastChild.value),selected=second.lastChild.value;
    const source=pos(a),dest=destinations[selected] || pos(g.player(+selected));
    const error=dropError(app,source,dest);
    if(error) return toast(error,'warn');
    closeModal();applyDrop(app,source,dest);
  }},'Swap')]});
}

function issueList(app,issues) {
  modal({title:'Selection issues',body:h('div',issues.map(i=>h('div.issue-row',h('span',i.text),
    h('button.btn.sm',{onclick:()=>{ closeModal(); if(i.playerId) swapDialog(app,i.playerId);else{app.game.autoSelect();app.autosave();app.refresh();}}},i.playerId?'Choose replacement':'Auto pick'))))});
}

/* ---------------------------------------------------------------- shape */

function formationSelector(app,squad) {
  const t=app.game.save.tactics;
  return h('select.input', { 'aria-label':'Formation',
    onchange: (e) => {
      t.formation = e.target.value;
      t.shape = null;                 // a new formation starts from its own shape
      t.preset = null;                // and is no longer the preset you picked
      resetRoles(t);                  // roles belong to the shape, not the man
      const avail = squad.filter((p) => p.available !== false);
      t.lineup = autoPickXI(avail, t.formation);
      t.bench = autoPickBench(avail, t.lineup);
      app.autosave(); app.refresh();
    },
  }, FORMATION_IDS.map((id) => h('option',
    { value: id, selected: t.formation === id }, FORMATIONS[id].name)));

}

function shapePanel(app, squad, strength, issues) {
  const g = app.game;
  const t = g.save.tactics;

  const formationSel=formationSelector(app,squad);
  const n = (v) => String(Math.round(v ?? 0));

  return panel('Shape',
    strength
      ? h('div.lines3',
          h('div', h('label', 'Att'), h('b', { style: { color: 'var(--r-good)' } }, n(strength.att))),
          h('div', h('label', 'Mid'), h('b', { style: { color: 'var(--r-great)' } }, n(strength.mid))),
          h('div', h('label', 'Def'), h('b', { style: { color: 'var(--good)' } }, n(strength.def))))
      : null,
    h('div.panel-body',
      h('div.field', h('label', 'Formation'), formationSel),
      isCustomShape(t)
        ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px',
                              marginTop: '8px' } },
            h('span.chip.warn', 'Custom shape'),
            h('button.btn.sm', {
              onclick: () => { t.shape = null; app.refresh(); },
            }, 'Reset'))
        : null,
      h('div', { style: { display: 'flex', gap: '7px', marginTop: '10px' } },
        h('button.btn.sm', {
          style: { flex: 1 },
          onclick: () => { g.autoSelect(); toast('Assistant picked the side'); app.refresh(); },
        }, icon('squad'), 'Auto pick'),
        strength
          ? h('div', { style: { textAlign: 'right' } },
              h('div.tiny.muted.up', 'Overall'),
              h('div.num', { style: { fontSize: '21px', color: 'var(--good)',
                                      fontFamily: 'var(--fd)' } }, n(strength.overall)))
          : null),
      issues.length
        ? h('div', { style: { marginTop: '11px' } },
            issues.slice(0, 4).map((i) => h(`div.chip.${i.kind === 'bad' ? 'bad' : 'warn'}`,
              { style: { marginBottom: '4px', display: 'flex' } }, i.text)))
        : null));
}

/* ----------------------------------------------------------------- pitch */

/* A formation's y runs 0 (your own goal line) to 100 (theirs), and a card
 * centred on either end would hang half out of the picture. The drawing insets
 * the whole range into the middle of the pitch instead; it is a rendering
 * detail and never reaches the model, so the drop handler undoes it before the
 * new position is stored. */
const PITCH_INSET = 9, PITCH_SPAN = 82;
const toPitch = (y) => PITCH_INSET + (y / 100) * PITCH_SPAN;
const fromPitch = (y) => ((y - PITCH_INSET) / PITCH_SPAN) * 100;

/**
 * Nudge the cards apart so none sits on top of another.
 *
 * A formation's coordinates are where the players are, and two of them can be
 * legitimately in line: in a 5-3-2 the middle centre-half stands directly in
 * front of his keeper, ten units away, and a card is taller than that. Two
 * cards in the same place are unreadable — and now that positions can be
 * dragged anywhere, a manager can make a worse pile than any formation ships
 * with.
 *
 * So the CARDS are nudged, never the positions. shapeOf() is what the engine
 * reads and what slotNameAt() is told, and neither is touched here: this moves
 * a picture by a few pixels so it can be read.
 *
 * The card's size is measured off the rendered page rather than worked out
 * from the stylesheet. The first version computed it, got the height wrong by
 * a factor of seven, and every slot in every formation piled into the middle —
 * a layout fix that has to be told the layout will eventually be told wrong.
 */
function relaxCards(el, slots, landscape) {
  const pr = el.getBoundingClientRect();
  const nodes = [...el.querySelectorAll('.sq-slot')];
  if (!pr.width || !pr.height || nodes.length !== slots.length) return;
  const sr = {width:Math.max(...nodes.map(n=>n.offsetWidth)),height:Math.max(...nodes.map(n=>n.offsetHeight))};
  if (!sr.width) return;

  const minX = ((sr.width+4) / el.clientWidth) * 100 + 0.6;
  const minY = ((sr.height+4) / el.clientHeight) * 100 + 0.6;
  const pos = slots.map(([, x, y]) => (landscape ? {x:toPitch(y),y:100-toPitch(x)} : { x, y: toPitch(y) }));

  // Place each card nearest to its tactical anchor. The edges of already
  // placed cards are also candidate centres, so a crowded back five can
  // stagger sideways even when there is no remaining vertical space.
  const placed = [];
  const clampToField = (v, size) => Math.max(size / 2, Math.min(100 - size / 2, v));
  for (const point of pos) {
    const xs = [point.x, minX/2, 100-minX/2];
    const ys = [point.y, minY/2, 100-minY/2];
    for (const other of placed) {
      xs.push(other.x - minX, other.x + minX);
      ys.push(other.y - minY, other.y + minY);
    }
    let best, cost = Infinity;
    for (const candidateX of xs) for (const candidateY of ys) {
      const x = clampToField(candidateX, minX), y = clampToField(candidateY, minY);
      if (placed.some(p => Math.abs(p.x-x) < minX-.001 && Math.abs(p.y-y) < minY-.001)) continue;
      const distance = ((x-point.x) * pr.width) ** 2 + ((y-point.y) * pr.height) ** 2;
      if (distance < cost) { best = {x,y}; cost = distance; }
    }
    if (best) Object.assign(point,best);
    placed.push(point);
  }

  nodes.forEach((n, i) => {
    n.style.left = `${pos[i].x}%`;
    n.style.bottom = `${pos[i].y}%`;
  });
}

function pitch(app, slots, byId, landscape=false, selectPlayer=null) {
  const g = app.game;
  const t = g.save.tactics;

  const lines = h('div.lines');
  lines.innerHTML = `
    <svg viewBox="0 0 68 96" preserveAspectRatio="none" width="100%" height="100%">
      <rect x="1" y="1" width="66" height="94"/>
      <line x1="1" y1="48" x2="67" y2="48"/>
      <circle cx="34" cy="48" r="8.4"/>
      <rect x="13.85" y="1" width="40.3" height="15"/>
      <rect x="24.85" y="1" width="18.3" height="5"/>
      <rect x="13.85" y="80" width="40.3" height="15"/>
      <rect x="24.85" y="90" width="18.3" height="5"/>
    </svg>`;

  if (landscape) {
    const svg=lines.firstElementChild, group=document.createElementNS(svg.namespaceURI,'g');
    group.setAttribute('transform','translate(0 68) rotate(-90)');
    group.append(...svg.children); svg.append(group); svg.setAttribute('viewBox','0 0 96 68');
  }
  const el = h('div.sq-pitch'+(landscape?'.landscape':''), lines);

  slots.forEach(([slot, x, y], i) => {
    const id = t.lineup[i];
    const p = id ? byId.get(id) : null;
    const node = slotNode(app, { index: i, slot, player: p },selectPlayer);
    node.style.left = `${x}%`;
    node.style.bottom = `${toPitch(y)}%`;
    el.appendChild(node);
  });

  /* Run once the pitch has a size, and again whenever it changes. A
     ResizeObserver fires on first layout, which an animation frame cannot be
     relied on to do — in a window that is not being composited rAF can be
     throttled to nothing at all. */
  const settle = () => { if (el.isConnected) relaxCards(el, slots, landscape); };
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (!el.isConnected) { ro.disconnect(); return; }
      relaxCards(el, slots, landscape);
    });
    ro.observe(el);
    // A card is not its final height until its portrait and its font have
    // arrived, and a first pass measured before that separates by too little.
    if (el.firstElementChild) ro.observe(el.querySelector('.sq-slot') || el);
  }
  setTimeout(settle, 0);
  setTimeout(settle, 350);

  // Dropping a card on open grass moves that position rather than swapping two
  // players: the slot goes where you put it, and what he is being asked to do
  // follows from where that is.
  el.addEventListener('dragover', (e) => {
    if (landscape || dragSrc?.kind !== 'slot') return;
    e.preventDefault();
    el.classList.add('shaping');
  });
  el.addEventListener('dragleave', () => el.classList.remove('shaping'));
  el.addEventListener('drop', (e) => {
    el.classList.remove('shaping');
    if (landscape || dragSrc?.kind !== 'slot') return;
    // A drop that landed on another card has already been handled there.
    if (e.target.closest && e.target.closest('.sq-slot')) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = fromPitch(((r.bottom - e.clientY) / r.height) * 100);
    moveSlot(app, +dragSrc.index, x, y);
  });

  if (landscape || selectPlayer) return el;
  return h('div.panel', { style: { padding: '12px' } }, el,
    h('p.tiny.muted', { style: { textAlign: 'center', marginTop: '8px' } },
      'Drag a card onto another to swap. Drag onto open space to move the '
      + 'position — his role changes to suit where he ends up.'));
}

/** Put one position somewhere else on the pitch and re-read what it is. */
function moveSlot(app, index, x, y) {
  const t = app.game.save.tactics;
  const base = shapeOf(t);
  if (index < 0 || index >= base.length) return;

  const nx = Math.max(6, Math.min(94, Math.round(x)));
  const ny = Math.max(3, Math.min(96, Math.round(y)));

  // The keeper stays a keeper. Letting him be dragged up the pitch would leave
  // the side with no goalkeeper and every rating model reading nonsense.
  if (base[index][0] === 'GK') {
    toast('Your goalkeeper stays in goal.', 'warn');
    return;
  }
  if (ny < 14) {
    toast('That is the goalkeeper\'s ground.', 'warn');
    return;
  }

  const shape = base.map((sl) => [...sl]);
  shape[index] = [slotNameAt(nx, ny), nx, ny];
  t.shape = shape;
  app.autosave();app.refresh();
}

const roleCodes = {goalkeeper:'GK',sweeperKeeper:'SK',ballPlayingKeeper:'BPK',defender:'DEF',stopper:'STP',ballPlaying:'BPD',fullback:'FB',wingback:'AWB',falseback:'FBack',invertedFullback:'IWB',holding:'HLD',centreHalf:'CH',deepPlaymaker:'DLP',boxToBox:'B2B',playmaker:'PM',halfWinger:'HW',shadowStriker:'SS',classicTen:'10',winger:'W',insideForward:'IF',widePlaymaker:'WPM',wideMidfielder:'WM',advancedForward:'AF',poacher:'P',targetForward:'TF',falseNine:'F9'};

function slotNode(app, { index, slot, player },selectPlayer) {
  const g = app.game;
  const t = g.save.tactics;
  const fit = player ? fitLabel(player, slot) : null;
  const off = !!fit && fit !== 'natural' && fit !== 'accomplished';
  const { role, focus } = assignmentAt(t, index, slot);
  const r = roleById(role);

  const node = h(`div.sq-slot${player ? '' : '.empty'}`, {
    draggable: !!player, class:player && app.lastSwap===player.id?'recent-swap':'',
    dataset: { index: String(index), kind: 'slot' },
  });

  // The number on the card is what he is worth in THIS position, not his own
  // rating — a winger at left-back should look like the compromise it is. The
  // role bonus rides on top, because the job he is given is worth something too.
  node.appendChild(player
    ? fcCard(player, g.data, {
        slot, fit, offPosition: off, width: '68px',
        rating: fitRating(player, slot) + roleBonus(player, role, slot),
        condition: player.live?.fitness ?? player.condition,
        selectable:!!selectPlayer, onClick: () => selectPlayer ? selectPlayer(player.id) : openPlayer(app,player.id),
      })
    : fcEmpty(slot, '68px'));

  // What he is being asked to do, under the card the way the games print it.

  node.appendChild(h('button.sq-role', {
    draggable: false, 'aria-label':r.name+' · '+(FOCUSES[focus]?.name || focus),
    onclick: (e) => { e.stopPropagation(); openRole(app, index, slot, player); },
    title: `${player?.name || slot} · ${r.name} · ${FOCUSES[focus]?.name || focus} · ${r.note}`,
  },
    h('b',roleCodes[role] || r.name), h('span',FOCUSES[focus]?.name || focus)));
  if(player?.live) {
    const ps=player.live, fitness=Math.round(ps.fitness*100);
    const state = ps.injury ? 'INJ' : ps.bannedMatches ? 'SUS' : ps.morale >= .7 ? '↑' : ps.morale < .45 ? '↓' : '→';
    const availability = ps.injury?.name || (ps.bannedMatches ? 'Suspended' : 'Available');
    const condition = 'Physical condition '+fitness+'% · Morale '+Math.round(ps.morale*100)+'% · '+availability;
    node.append(h('span.sheet-condition', { title: condition, 'aria-label': condition }, fitness+'% '+state));
  }

  if(player && t.captain===player.id) node.append(h('small.captain-tag',{title:'Captain'},'C'));
  wireDrag(app, node);
  return node;
}

/* -------------------------------------------------------------- the role */

/**
 * Pick what this shirt is being asked to do.
 *
 * The number beside each role is how much that job suits this particular
 * player, measured against his own overall rather than against the league — it
 * answers "is he the right shape of player for this", not "is he any good".
 */
function openRole(app, index, slot, player) {
  const t = app.game.save.tactics;
  const list = rolesFor(slot);

  const body = h('div.role-pick');
  const draw = () => {
    const now = assignmentAt(t, index, slot);
    clear(body);
    for (const r of list) {
      const b = player ? roleBonus(player, r.id, slot) : 0;
      body.appendChild(h(`div.role-row${now.role === r.id ? '.on' : ''}`, {
        onclick: () => {
          setAssignment(t, index, r.id, now.focus);
          t.preset = null;
          draw();
        },
      },
        h('div.role-main',
          h('b', r.name),
          h('p.tiny.dim', r.note)),
        player
          ? h('span.role-fit', { class: `role-fit ${b > 0.8 ? 'good' : b < -0.8 ? 'bad' : ''}` },
              `${b > 0 ? '+' : ''}${b.toFixed(1)}`)
          : null));
    }
    const r = roleById(now.role);
    body.appendChild(h('div.role-focus',
      h('div.tiny.muted.up', { style: { marginBottom: '6px' } }, 'Focus'),
      h('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
        r.focuses.map((fid) => h(`button.btn.sm${now.focus === fid ? '.on' : ''}`, {
          onclick: () => { setAssignment(t, index, now.role, fid); t.preset = null; draw(); },
        }, FOCUSES[fid]?.name || fid)))));
  };
  draw();

  modal({
    title: player ? `${player.name} — ${slot}` : `${slot} role`,
    size: 'narrow',
    body,
    actions: [h('button.btn.pri', { onclick: () => { closeModal(); app.refresh(); } }, 'Done')],
    onClose: () => app.refresh(),
  });
}

/* ------------------------------------------------------- bench and rest */

function benchStrip(app, squad, byId,selectPlayer) {
  const g = app.game;
  const t = g.save.tactics;
  const inXI = new Set(t.lineup.filter(Boolean));
  const benchIds = (t.bench || []).filter((id) => byId.has(id) && !inXI.has(id));

  const strip = h('div.bench-strip', { dataset: { kind: 'bench' } });
  benchIds.forEach((id) => {
    const p = byId.get(id);
    const node = h('div', { draggable: true, dataset: { id: String(id), kind: 'bench' },
                            style: { flex: 'none' } },
      fcCard(p, g.data, { width: '78px', condition: p.live?.fitness ?? p.condition,
                          selectable:true,onClick: () => selectPlayer(p.id) }));
    wireDrag(app, node);
    strip.appendChild(node);
  });
  for (let i = benchIds.length; i < BENCH_MAX; i++) {
    const free = h('div.bench-slot.free', { dataset: { kind: 'bench' }, role: 'button', tabindex: '0',
      title: 'Drag a player here, or select one and click here',
      onclick: () => benchClicked(app),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); benchClicked(app); } } },
      h('span.bench-plus', '+'),
      h('span.bench-free-label', 'Empty'));
    wireDrag(app, free);
    strip.appendChild(free);
  }
  // The strip itself takes the drop, not only the 78px dashed square inside it.
  // Padding and the gaps between cards are nearly half of its width, and a drop
  // that lands on them has to mean the obvious thing rather than nothing at all.
  wireZone(app, strip, { kind: 'bench' });

  return h('div.panel',
    h('h3', h('span', 'Bench'), h('div.grow'),
      h('span.muted.tiny', `${benchIds.length} of ${BENCH_MAX}`)),
    h('div', { style: { padding: '0 2px 2px' } }, strip));
}

/** Click-to-place: the player last clicked goes into a free bench place. */
function benchClicked(app) {
  const t = app.game.save.tactics, id = app.pickedPlayer;
  if (!id || !app.game.mySquad().some((p) => p.id === id)) {
    toast('Select a player first, then click the empty place — or drag him onto it.', 'warn');
    return;
  }
  if (liveBench(app).includes(id)) { toast('He is already on the bench.', 'warn'); return; }
  const index = t.lineup.indexOf(id);
  applyDrop(app, index >= 0 ? { kind: 'slot', index: String(index) } : { kind: 'reserve', id: String(id) }, { kind: 'bench' });
  app.pickedPlayer = null;
}

function reservesPanel(app, squad, byId,selectPlayer) {
  const g = app.game;
  const t = g.save.tactics;
  const inXI = new Set(t.lineup.filter(Boolean));
  const benchIds = new Set((t.bench || []).filter((id) => byId.has(id) && !inXI.has(id)));
  const rest = squad.filter((p) => !inXI.has(p.id) && !benchIds.has(p.id));

  const grid = h('div.res-grid', { dataset: { kind: 'reserve' } });
  for (const p of rest) {
    const node = h('div', { draggable: true, dataset: { id: String(p.id), kind: 'reserve' } },
      fcCard(p, g.data, { condition: p.live?.fitness ?? p.condition, selectable:true,onClick: () => selectPlayer(p.id) }),
      h('div.res-caption', h('b', p.name), h('span', `${p.pos} · ${p.ovr} OVR`)));
    wireDrag(app, node);
    grid.appendChild(node);
  }
  wireZone(app, grid, { kind: 'reserve' });

  const body = h('div.panel-body', grid);
  if (!rest.length) {
    grid.appendChild(h('div.res-empty.tiny', 'Everyone is involved — drop a card here to leave him out'));
  }
  return panel(h('span', 'Reserves ', h('span.muted.tiny', String(rest.length))), body);
}

/* The slot or player the drag started from. Module-scoped because dragstart and
   drop fire on different elements, and the browser's own dataTransfer cannot
   carry an object. Losing this declaration in a refactor made every dragstart
   throw — modules are strict mode, so the assignment below is a ReferenceError
   without it — and silently broke swapping players on the pitch. */
let dragSrc = null;

/**
 * The bench as the screen draws it: squad members not in the XI. The saved
 * list can still hold a player who has since been sold, loaned out or moved
 * into the XI; counting him made a bench showing "6 of 7" refuse a seventh.
 */
function liveBench(app) {
  const t = app.game.save.tactics, inXI = new Set(t.lineup.filter(Boolean));
  const mine = new Set(app.game.mySquad().map((p) => p.id));
  return (t.bench || []).filter((id) => mine.has(id) && !inXI.has(id));
}

function dropError(app,from,to) {
  const t=app.game.save.tactics;
  const read=d=>d.kind==='slot'?t.lineup[+d.index]:+d.id;
  const a=read(from),b=read(to);
  if(a && a===b) return 'Already in this position.';
  if(from.kind==='reserve' && to.kind==='reserve') return 'Both players are in reserves.';
  if ((from.kind==='slot' && b && to.kind!=='slot' && !app.game.player(b)?.available) ||
      (to.kind==='slot' && from.kind!=='slot' && !app.game.player(a)?.available)) {
    return 'An injured or suspended player cannot enter the XI.';
  }
  if (to.kind==='bench' && !b && from.kind!=='bench' && liveBench(app).length>=BENCH_MAX) {
    return 'The bench is full. Select a substitute to exchange.';
  }
  return '';
}

function wireDrag(app, node) {
  node.addEventListener('dragstart', (e) => {
    dragSrc = { ...node.dataset };
    node.classList.add('drag');
    for(const dest of app.root.querySelectorAll('[data-kind]')) {
      const error=dropError(app,dragSrc,dest.dataset);
      dest.classList.add(error?'invalid-drop':'valid-drop');
    }
    if(e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(node,32,20);
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', node.dataset.id || node.dataset.index); } catch {}
  });
  node.addEventListener('dragend', () => { node.classList.remove('drag'); for(const n of app.root.querySelectorAll('.valid-drop,.invalid-drop'))n.classList.remove('valid-drop','invalid-drop','over'); dragSrc = null; });
  node.addEventListener('dragover', (e) => { e.preventDefault(); node.classList.add('over'); if(dragSrc)e.dataTransfer.dropEffect=dropError(app,dragSrc,node.dataset)?'none':'move'; });
  node.addEventListener('dragleave', () => node.classList.remove('over'));
  node.addEventListener('drop', (e) => {
    e.preventDefault();
    // Without this the drop also reaches the bench strip or the reserves grid
    // behind the card and the same move is applied twice.
    e.stopPropagation();
    node.classList.remove('over');
    if (!dragSrc) return;
    applyDrop(app, dragSrc, { ...node.dataset });
  });
}

/**
 * A whole container that accepts a card — the bench, the reserves — rather than
 * only the cards and placeholders inside it.
 *
 * `to` is the destination the drop means, the same shape the cards carry in
 * their dataset but without an id, so the move appends rather than swaps.
 */
function wireZone(app, el, to) {
  el.addEventListener('dragover', (e) => {
    if (!dragSrc) return;
    e.preventDefault();
    el.classList.add('zone-over');
  });
  el.addEventListener('dragleave', (e) => {
    if (e.target === el) el.classList.remove('zone-over');
  });
  el.addEventListener('drop', (e) => {
    el.classList.remove('zone-over');
    if (!dragSrc) return;
    e.preventDefault();
    applyDrop(app, dragSrc, { ...to });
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

  if (!a || !squad.some(p=>p.id===a)) return;
  const error=dropError(app,from,to);
  if(error) {toast(error,'warn');return;}
  const before=liveBench(app);   // read before the lineup changes under it
  delete app.game.save.selectionRestore;   // the manager's own edit is the selection now
  if(from.kind==='slot') t.lineup[+from.index]=b || null;
  if(to.kind==='slot') t.lineup[+to.index]=a;
  const bench=before.map(id=>id===a ? b : id===b ? a : id).filter(Boolean);
  if(to.kind==='bench' && !b && !bench.includes(a)) bench.push(a);
  t.bench=bench;
  app.autosave();
  app.lastSwap=a;
  app.refresh();
}

/* ------------------------------------------------- team tactical analysis */

/** The six-sided read on what the side has been set up to do. */
function analysisPanel(app, slots) {
  const t = app.game.save.tactics;
  const v = radar(t, slots, {
    mentality: mentalityOf(t), buildUp: buildUpOf(t), defApproach: pressingOf(t),
  });

  const R = 46, cx = 60, cy = 58;
  const pt = (i, r) => {
    const a = (Math.PI * 2 * i) / RADAR_AXES.length - Math.PI / 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const ring = (f) => RADAR_AXES.map((_, i) => pt(i, R * f).map((n) => n.toFixed(1)).join(','))
    .join(' ');
  const shape = RADAR_AXES.map((ax, i) => pt(i, R * v[ax.id]).map((n) => n.toFixed(1)).join(','))
    .join(' ');

  const svg = h('div.radar');
  svg.innerHTML = `
    <svg viewBox="0 0 120 116" width="120" height="116" aria-hidden="true">
      <polygon points="${ring(1)}" class="r-grid"/>
      <polygon points="${ring(0.66)}" class="r-grid"/>
      <polygon points="${ring(0.33)}" class="r-grid"/>
      ${RADAR_AXES.map((_, i) => {
        const [x, y] = pt(i, R);
        return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="r-grid"/>`;
      }).join('')}
      <polygon points="${shape}" class="r-shape"/>
      ${RADAR_AXES.map((ax, i) => {
        const [x, y] = pt(i, R + 10);
        return `<text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" class="r-label">${ax.label}</text>`;
      }).join('')}
    </svg>`;

  return panel('Team tactical analysis',
    h('div.panel-body',
      h('div.radar-wrap', svg,
        h('div.radar-key',
          RADAR_AXES.map((ax) => h('div.radar-row',
            h('span', ax.name),
            h('i', { style: { width: `${Math.round(v[ax.id] * 100)}%` } })))))));
}

function setPieces(app, squad) {
  const t = app.game.save.tactics;
  const outfield = squad.filter((p) => p.pos !== 'GK');
  const sel = (key, label, rank) => {
    const sorted = (key==='captain'?squad:outfield).slice().sort(rank);
    return h('div.field', { style: { marginBottom: '8px' } },
      h('label', label),
      h('select.input', {
        'aria-label':label,onchange: (e) => { t[key] = +e.target.value; app.autosave();app.refresh(); },
      }, h('option',{value:'',selected:!t[key]},'Automatic'),sorted.map((p) => h('option',
        { value: p.id, selected: t[key] === p.id },
        p.name+' · '+({penalties:'PEN '+p.penalties,freeKicks:'FK '+p.fkAccuracy,corners:'Crossing '+p.crossing,captain:'OVR '+p.ovr}[key])))));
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


function planPanel(app) {
  const g = app.game, plans = g.save.tacticPlans ||= [];
  const name = h('input.input', {placeholder:'Plan name', 'aria-label':'Plan name', maxlength:40});
  const save = () => { app.autosave(); app.refresh(); };
  return h('details.panel', h('summary','Saved tactical plans'), h('div.panel-body',
    name, h('button.btn.sm',{onclick: () => {
      if (!name.value.trim()) { name.focus(); return; }
      plans.push({name:name.value.trim(),tactics:structuredClone(g.save.tactics)}); save();
    }},'Save current setup'),
    plans.map((plan) => h('div.plan-row',h('b',plan.name),
      h('button.btn.sm',{onclick: () => {
        g.save.tactics = structuredClone(plan.tactics);
        if (g.lineupIssues().some((i)=>i.kind === 'bad')) g.repairSelection();
        save();
      }},'Use'), h('button.btn.sm',{onclick: () => {
        plans.push({name:plan.name+' copy',tactics:structuredClone(plan.tactics)}); save();
      }},'Duplicate'), h('button.btn.sm',{onclick: () => {
        if (!name.value.trim()) { name.focus(); toast('Enter the new plan name first.'); return; }
        plan.name=name.value.trim(); save();
      }},'Rename')))));
}

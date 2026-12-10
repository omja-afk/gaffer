import {overloadChoices} from '../../game/overload.js';
import {h} from '../../core/dom.js';
import {crest} from '../components.js';
import {shapeOf,formationOf} from '../../game/tactics.js';
import {GAME_PLANS,PLAN_GROUPS,executionProfile,readGamePlan,writeGamePlan} from '../../game/gameplan.js';

const colours={attacking:'#ff896d',control:'#ffce72',counter:'#6ec6ff',defensive:'#86ddac',special:'#e6c45a',custom:'#b3aedc'};
const crestPaths={
  attacking:'M5 23V12m-4 4 4-5 4 5m6 7V4m-4 4 4-5 4 5m6 15V12m-4 4 4-5 4 5',
  control:'M5 22 14 7l12 13-21 2m9-15 4 1m-4-1 1 5',
  counter:'M3 23h8L23 8m-7 0h8v8M3 16h6m-4-6h7',
  defensive:'M3 7v10m-3-3 3 4 3-4m8-11v17m-4-4 4 5 4-5m7-12v10m-3-3 3 4 3-4M2 25h25',
  special:'M15 3l3.4 7 7.6 1.1-5.5 5.4 1.3 7.6L15 20.5l-6.8 3.6 1.3-7.6L4 11.1l7.6-1.1z',
  custom:'M3 7h24M3 15h24M3 23h24M10 4v6m11 2v6m-8 2v6'
};
function glyph(id) {
  const box=h('span.plan-glyph',{'aria-hidden':'true'});
  box.innerHTML='<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+crestPaths[id]+'"/></svg>';
  return box;
}

// On a custom shape two shirts may occupy the same spot. Keep their labels
// readable on this miniature pitch without moving either slot in the saved XI.
function previewPositions(slots) {
  const placed=[];
  for (const [x,y] of slots) {
    const fits=([a,b])=>placed.every(([px,py])=>Math.abs(px-a)>=14 || Math.abs(py-b)>=15);
    let point=[Math.max(7,Math.min(93,x)),y];
    if (!fits(point)) {
      const candidates=[];
      for(let row=7;row<=93;row+=15) for(let col=7;col<=93;col+=14) candidates.push([col,row]);
      candidates.sort((a,b)=>Math.hypot(a[0]-x,a[1]-y)-Math.hypot(b[0]-x,b[1]-y));
      point=candidates.find(fits) || point;
    }
    placed.push(point);
  }
  return placed;
}

function board(entries,tactics,values,section,colour) {
  const slots=shapeOf(tactics), players=new Map(entries.map(e=>[e.index,e.player]));
  const points=previewPositions(slots.map(([slot,x,y],i)=>{
    const width=section===2?.8+.2*values.width:1;
    const depth=section===2 ? values.press*3+(values.trap?4:0)-4 : (values.mentality-1)*5;
    return [50+(x-50)*width,Math.max(7,Math.min(93,96-y*.91-(i?depth:0)))];
  }));
  const field=h('div.plan-field',{role:'img','aria-label':formationOf(tactics.formation).name+' tactical preview'});
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none');
  const ordered=points.map(([x,y],i)=>({x,y,i})).filter(p=>p.i).sort((a,b)=>a.y-b.y);
  const back=ordered.slice(-4).sort((a,b)=>a.x-b.x);
  const central=ordered.slice(3,-3).sort((a,b)=>Math.abs(a.x-50)-Math.abs(b.x-50))[0];
  const front=ordered[0], wing=ordered.slice(0,5).sort((a,b)=>a.x-b.x)[0];
  const outlet=back[1], forward={x:front.x,y:Math.max(4,front.y-9)};
  const path=points=>points.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
  let routes;
  if(section===2){
    routes=[path(back)];
    if(values.trap || values.press===2)routes.push(...[back[1],back[2]].map(p=>path([p,{x:p.x,y:p.y-9}])));
  }else if(section===1){
    routes=[path(values.cross===2?[central,wing,front]:[central,front]),path([front,forward])];
  }else{
    routes=values.range===2?[path([outlet,forward])]:[path([outlet,central]),path([central,values.range===0?wing:front])];
  }
  const markings='<g class="plan-lines"><rect x="2" y="2" width="96" height="96"/><path d="M2 50H98 M24 2v16h52V2 M39 2v6h22V2 M24 98V82h52v16 M39 98v-6h22v6"/><ellipse cx="50" cy="50" rx="12" ry="9"/></g>';
  svg.innerHTML=markings+'<defs><marker id="plan-tip" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="3.5" markerHeight="3.5" orient="auto"><path fill="'+colour+'" d="M0 0 6 3 0 6z"/></marker></defs>'+
    routes.map(d=>'<path class="plan-route" d="'+d+'" stroke="'+colour+'" marker-end="url(#plan-tip)"/>').join('');
  field.append(svg);
  points.forEach(([x,y],i)=>{
    const p=players.get(i);
    // Neighbours sharing a line split the available label space at their midpoint.
    const neighbours=points.filter(([nx,ny],j)=>j!==i && Math.abs(ny-y)<15);
    const span=Math.min(34,2*x,2*(100-x),...neighbours.map(([nx])=>Math.abs(nx-x)));
    field.append(h('span.plan-token',{style:{left:x+'%',top:y+'%',width:'calc('+span+'% - 4px)'},title:slots[i][0]+' · '+(p?.name || 'Vacant')},
      h('b',slots[i][0]),h('small',p?.name || 'Vacant')));
  });
  return field;
}

function readouts(skills,id) {
  const definitions={attacking:[['Movement','running'],['Wide delivery','delivery']],control:[['Midfield control','control'],['Distribution','release']],
    counter:[['Running power','running'],['Outlet passing','release']],defensive:[['Organisation','organisation'],['Defensive cover','cover']],
    special:[['Switching play','release'],['Defensive cover','cover']],
    custom:[['Midfield control','control'],['Running power','running']]};
  return h('div.plan-readouts',definitions[id].map(([label,key])=>h('div',h('span',label),h('b',Math.round(skills[key])),h('i',h('i',{style:{width:Math.max(0,Math.min(100,skills[key]))+'%'}})))));
}

// The draft belongs to this editor. Applying copies only instructions, preserving
// the manager's XI, formation and individual roles, including during a live match.
export function gamePlanDesk(app,liveSide=null,onApply=null) {
  const g=app.game, saved=g.save.tactics, t=liveSide?.tactics || saved;
  const start=readGamePlan(t);
  let appliedPattern=t.overload || 'off', pattern=appliedPattern;
  const matches=(a,b)=>Object.keys(a).every(key=>a[key]===b[key]);
  const known=values=>GAME_PLANS.find(p=>matches(values,p.values))?.id || 'custom';
  let values={...start}, selected=known(values), section=0, applied={...start}, confirmed=false;
  let custom={...(t.customInstructions || (selected==='custom'?values:start))};
  const available=liveSide?.onPitch.filter(e=>!e.off) || g.buildSide(g.club.id,true).onPitch;
  const skills=executionProfile(available,t);
  const host=h('section.plan-desk',{'aria-label':'Team tactics'});
  const draw=focus=>{
    const active=GAME_PLANS.find(p=>p.id===selected), dirty=!matches(values,applied) || pattern!==appliedPattern;
    const choose=id=>{
      if(selected==='custom')custom={...values};
      const plan=GAME_PLANS.find(p=>p.id===id);
      selected=id;values={...(plan?.values || custom)};if(plan?.pattern)pattern=plan.pattern;confirmed=false;draw('preset-'+id);
    };
    const change=(key,v,focus)=>{
      values={...values,[key]:v};custom={...values};selected='custom';confirmed=false;draw(focus);
    };
    const preset=(id,name)=>h('button.plan-preset',{type:'button','aria-pressed':String(selected===id),'data-action':'preset-'+id,
      style:{'--signal':colours[id]},onclick:()=>choose(id)},glyph(id),h('span',name),h('i',{'aria-hidden':'true'},selected===id?'✓':''));
    const control=([key,label,labels])=>{
      const value=values[key], name=PLAN_GROUPS[section][0]+' '+label;
      const step=delta=>{
        const action=key+(delta<0?'-down':'-up');
        return h('button.plan-step',{type:'button',disabled:value+delta<0 || value+delta>=labels.length,
          'aria-label':(delta<0?'Decrease ':'Increase ')+name,'data-action':action,onclick:()=>change(key,value+delta,action)},delta<0?'−':'+');
      };
      return h('div.plan-control',{'data-instruction':key},h('span',label),h('div.plan-stepper',step(-1),
        h('div.plan-level',h('b',labels[value]),h('div',{'aria-hidden':'true'},labels.map((_,i)=>h('i'+(i<=value?'.filled':''))))),step(1)));
    };
    const apply=()=>{
      for(const target of new Set([saved,t])){
        target.overload=pattern;writeGamePlan(target,values);target.gamePlan=selected;target.preset=null;target.customInstructions={...custom};
      }
      appliedPattern=pattern;applied={...values};confirmed=true;app.autosave();onApply?.();draw('preset-'+selected);
    };
    const tabs=PLAN_GROUPS.map(([label,rows],i)=>h('div.plan-group'+(section===i?'.open':''),
      h('button.plan-group-head',{'aria-expanded':String(section===i),'data-action':'group-'+i,onclick:()=>{section=i;draw('group-'+i);}},
        h('span',label),h('b',section===i?'−':'+')),section===i?h('div.plan-controls',rows.map(control)):null));
    host.style.setProperty('--plan-colour',colours[selected]);
    host.replaceChildren(h('header.plan-title',crest(g.club,37),h('div',h('span',g.club.name),h('h1','Team tactics')),
      h('div.plan-formation',h('small','Formation'),h('b',formationOf(t.formation).name))),
      h('div.plan-grid',
        h('nav.plan-rail',{'aria-label':'Tactical presets'},h('h2','Presets'),GAME_PLANS.map(p=>preset(p.id,p.name)),preset('custom','Custom')),
        h('section.plan-console',h('header.plan-console-head',h('small','Instructions'),h('h2',active?.name || 'Custom')),
          h('div.plan-accordion',tabs),
          h('label.pattern-choice','Attacking pattern',h('select.input',{'aria-label':'Attacking pattern',onchange:e=>{
            pattern=e.target.value; confirmed=false; draw();
          }},overloadChoices.map(([id,label])=>h('option',{value:id,selected:id===pattern},label)))),
          h('p.plan-note',active?.note || 'Adjust how the team builds, attacks and defends with the current XI.')),
        h('section.plan-preview',h('header',h('h2','Tactical preview'),h('span',PLAN_GROUPS[section][0])),
          board(available,t,values,section,colours[selected]),readouts(skills,selected))),
      h('footer.plan-actions',h('span',{role:'status'},dirty?'Unapplied changes':confirmed?'Instructions applied':'Current instructions'),
        h('button.plan-reset',{disabled:!dirty,onclick:()=>{values={...applied};pattern=appliedPattern;selected=known(values);confirmed=false;draw();}},'Reset'),
        h('button.plan-apply',{disabled:!dirty,onclick:apply,title:dirty?'Use these instructions in your next match':'These instructions are already in use; change one to apply again'},h('span',{'aria-hidden':'true'},'✓'),dirty?'Apply tactics':'Applied')));
    if(focus) {
      const el=host.querySelector('[data-action="'+focus+'"]');
      if(el?.disabled)el.parentElement.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
      else el?.focus({preventScroll:true});
    }
  };
  draw();return host;
}

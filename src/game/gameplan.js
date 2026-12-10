// A game plan describes decisions rather than the quality of the team making them.
// Levels run from 0 to 2. Older careers derive sensible levels from their existing tactics.
import { clamp } from '../core/rng.js';
import { fitRating, shapeOf } from './tactics.js';
import { assignmentAt, roleBonus } from './roles.js';

export const PLAN_GROUPS = [
  ['Build Up', [
    ['speed','Speed',['Patient','Measured','Quick']],
    ['range','Passing distance',['Short','Mixed','Long']],
    ['mentality','Mentality',['Defending','Balanced','Attacking']],
    ['support','Positioning',['Organised','Free']],
  ]],
  ['Offence', [
    ['risk','Passing risk',['Safe','Mixed','Incisive']],
    ['cross','Crossing rate',['Low','Balanced','High']],
    ['shots','Shooting rate',['Selective','Balanced','Early']],
    ['roam','Positioning',['Organised','Free']],
  ]],
  ['Defence', [
    ['press','Pressure',['Contain','Balanced','High']],
    ['width','Width',['Narrow','Balanced','Wide']],
    ['tackle','Tackling',['Stand off','Balanced','Commit']],
    ['trap','Back line',['Cover','Offside trap']],
  ]],
];
const definitions = [
  ['attacking','Attacking','Commit runners ahead of the ball and shoot early. The space behind midfield is the price.',[2,1,2,1,2,2,2,1,2,2,2,1]],
  ['control','Control','Offer short angles around the ball. A composed midfield can keep it under pressure and wait for an opening.',[0,0,1,1,0,0,0,1,1,1,1,0]],
  ['counter','Counter','Draw the opposition forward, then release runners behind their line. The first pass and the first few strides matter.',[2,2,0,0,2,0,1,0,0,0,1,0]],
  ['defensive','Defensive','Protect the middle in two compact lines. Hold positions and leave fewer players available for the next attack.',[0,2,0,0,0,1,0,0,0,0,0,0]],
  // After Mourinho's weak- and strong-side overloads: a compact, organised block,
  // a pivot that switches play, wingers cutting inside and full-backs overlapping.
  ['special','Special One','Mourinho’s overload. Stay compact, then let the pivot switch play: the far winger cuts inside for the striker’s lay-off, or the full-back overlaps the strong side.',[1,1,1,0,1,1,1,0,1,0,1,0],'read'],
];
const keys=PLAN_GROUPS.flatMap(([,rows])=>rows.map(([key])=>key));
export const GAME_PLANS=definitions.map(([id,name,note,levels,pattern])=>({
  id,name,note,pattern,values:Object.fromEntries(keys.map((key,i)=>[key,levels[i]])),
}));
const mentalities=['defensive','balanced','attacking'], widths=['narrow','normal','wide'], pressures=['deep','balanced','high'];
export function readGamePlan(t) {
  const tempo=t.tempo;
  const slow=tempo==='short' || tempo==='slow', direct=['long','counter','fast'].includes(tempo);
  const mentality=['ultraDefensive','defensive'].includes(t.mentality)?0:['ultraAttacking','attacking'].includes(t.mentality)?2:1;
  const press=t.pressing==='deep'?0:['high','aggressive'].includes(t.pressing)?2:1;
  return {
    speed:slow?0:direct?2:1,range:slow?0:direct?2:1,support:0,risk:1,cross:1,shots:1,roam:0,tackle:1,trap:0,
    ...t.instructions,mentality,press,width:t.width==='wide'?2:t.width==='narrow'?0:1,
  };
}

export function writeGamePlan(t, values) {
  const {mentality,press,width,...instructions}=values;
  Object.assign(t,{mentality:mentalities[mentality],pressing:pressures[press],width:widths[width],instructions:{...instructions}});
  t.tempo=instructions.range===0?'short':instructions.range===2?(instructions.speed===2?'counter':'long'):'balanced';
}

// Position and role suitability determine whose attributes contribute in each unit.
// Ratings are expressed in the same units as the database's attributes.
export function executionProfile(entries,tactics) {
  const sums={control:0,release:0,running:0,cover:0,delivery:0,aerial:0};
  const weights={...sums};
  const slots=shapeOf(tactics);
  const centre=(a,b,c,d)=>(a+b+c+d)/4;
  let leader=0, leaderWeight=0;
  for(const [i,e] of entries.entries()) {
    if(e.off)continue;
    if(e.slot==='GK') {
      if(e.player.id===tactics.captain){leader+=4*(e.player.composure ?? e.player.ovr);leaderWeight+=4;}
      continue;
    }
    const p=e.player, index=e.index ?? i, [,x,y]=slots[index] || [e.slot,50,50];
    const role=assignmentAt(tactics,index,e.slot).role;
    const condition=clamp(e.stamina ?? e.condition ?? 1,.12,1.05);
    const fit=clamp((fitRating(p,e.slot)+roleBonus(p,role,e.slot))/Math.max(1,p.ovr),.55,1.08);
    const wide=Math.abs(x-50)/50, up=y/100;
    const midfield=Math.max(.08,1-Math.abs(y-52)/38);
    const skill=(...names)=>centre(...names.map(k=>p[k] ?? p.ovr));
    function sample(key,value,weight){
      sums[key]+=value*(.56+.44*condition)*fit*weight;
      weights[key]+=weight;
    }
    sample('control',skill('shortPass','vision','ballControl','composure'),midfield);
    sample('release',skill('longPass','vision','shortPass','reactions'),midfield);
    sample('running',skill('sprintSpeed','acceleration','positioning','stamina'),up**3+midfield*.20);
    sample('cover',skill('interceptions','marking','reactions','standTackle'),(1-up)**2);
    sample('delivery',skill('crossing','curve','shortPass','vision'),wide**2+.03);
    sample('aerial',skill('heading','jumping','strength','positioning'),up**3*(1-.6*wide));
    const voice=p.id===tactics.captain?4:1;
    leader+=skill('composure','reactions','interceptions','vision')*voice;leaderWeight+=voice;
  }
  for(const key of Object.keys(sums))sums[key]=sums[key]/(weights[key] || 1);
  sums.organisation=(3*sums.cover+leader/(leaderWeight || 1))/4;
  return sums;
}

export function possessionEdge(side,opp) {
  const p=side.plan, unit=side.execution, marker=opp.execution;
  // Short support offers an extra passing angle. Free movement helps only if the
  // receiver can read the pass before the opponent can close the space.
  const patience=(2-p.speed + 2-p.range)/4;
  return (patience-.5)*11 + (1-p.risk)*3 + patience*(unit.control-marker.cover)*1.05
    + p.support*(unit.control-marker.organisation)*.22 + (p.mentality-1)*2;
}

import { h } from '../../core/dom.js';
import { ATTR_LABELS } from '../../core/data.js';
import { focusOptions, focusQuote, startSkillFocus, FOCUS_WEEKS } from '../../game/development.js';
import { cancelPlan, positionsOf, retrainPlan, RETRAIN_SLOTS, startRetrain } from '../../game/plans.js';
import { trainingById } from '../../game/progress.js';
import { toast } from '../components.js';

const skillName = key => ({sprintSpeed:'Sprint speed (pace)',standTackle:'Standing tackle (defending)'})[key] || ATTR_LABELS[key] || key;

export function developmentPanel(app, p) {
  const ps = p.live, base = app.game.base(p.id);
  const panel = h('section.panel.development-editor');
  function commit(message) {
    app.autosave();
    draw();
    app.refresh();
    toast(message);
  }
  function draw() {
    const programme = trainingById(ps.training);
    const body = h('div.panel-body');
    panel.replaceChildren(h('h3','Development plan'), body);
    const plan = ps.plan;
    const quoteLine = (keys, quote) => keys.map((key,i) => skillName(key)+' +'+quote.gains[i].toFixed(2)+'/wk').join(' · ') +
      ' · '+quote.fatigue+' physical condition points per week';
    if (plan) {
      const skills = plan.kind === 'skills';
      const quote = skills && focusQuote(ps,base,plan.keys,programme);
      const progress = Math.round((plan.progress || 0)*100);
      const remaining = skills ? FOCUS_WEEKS-plan.weeks : Math.ceil((1-plan.progress)/retrainPlan(p,plan.target).perWeek);
      body.append(h('strong','Current plan · '+(skills ? plan.keys.map(skillName).join(', ') : 'Learn '+plan.target)),
        h('progress',{max:100,value:progress,'aria-label':'Plan progress'}), h('span',progress+'% · '+remaining+' training weeks left'),
        h('small',ps.injury ? 'Paused during injury' : programme.name), ...(quote ? [h('small',quoteLine(plan.keys,quote))] : []),
        h('button.btn.sm',{onclick:()=>{cancelPlan(ps);commit('Development plan cancelled');}},'Cancel plan'));
      return;
    }
    if (ps.lastSkillFocus) body.append(h('small','Completed focus · '+ps.lastSkillFocus.map(skillName).join(', ')));
    const options = focusOptions(base);
    const picks = Array.from({length:3},(_,i)=>h('select.input',{'aria-label':'Focus attribute '+(i+1),onchange:preview},
      h('option',{value:''},i===0?'Choose a skill':'Optional skill'), options.map(key=>h('option',{value:key},skillName(key)))));
    const feedback = h('small',{'aria-live':'polite'});
    const selected = () => picks.map(el=>el.value).filter(Boolean);
    const start = h('button.btn.pri',{onclick:()=>{
      if (startSkillFocus(ps,base,selected(),programme)) commit('Skill focus started for '+p.name);
    }},'Start skill focus');
    function preview() {
      const keys = selected();
      picks.forEach(el=>Array.from(el.options).forEach(opt=>{opt.disabled=!!opt.value && opt.value!==el.value && keys.includes(opt.value);}));
      const quote = focusQuote(ps,base,keys,programme);
      start.disabled = !quote;
      feedback.textContent = quote ? quoteLine(keys,quote) : 'Choose one to three attributes.';
    }
    preview();
    body.append(h('strong','Skill focus'),h('small',FOCUS_WEEKS+' training weeks · '+programme.name), ...picks,feedback,start);
    const roles = RETRAIN_SLOTS.map(target=>({target,...retrainPlan(p,target)})).filter(r=>r.ok).sort((a,b)=>a.weeks-b.weeks);
    if (roles.length) {
      const select = h('select.input',{'aria-label':'New position'},roles.map(r=>h('option',{value:r.target},r.target+' · about '+r.weeks+' weeks')));
      body.append(h('details',h('summary','Position training'),h('small','Already registered · '+positionsOf(p).join(', ')),select,
        h('button.btn.sm',{onclick:()=>{startRetrain(ps,select.value);commit('Position training started for '+p.name);}},'Start position plan')));
    }
  }
  draw();
  return panel;
}

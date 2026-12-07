import { h, clear, icon } from '../../core/dom.js';
import { pressQuestion, answerPress } from '../../game/story.js';

export function pressRoom(app, phase, fixture) {
  const q = pressQuestion(app.game,phase,fixture);
  if (!q) return null;
  const reporter=phase==='post'?['AS','Alex Shaw']:['MR','Maya Reed'];
  const body = h('div.panel-body', h('div.reporter',h('span.reporter-initials',reporter[0]),h('div',h('strong',reporter[1]),h('small','Career match correspondent'))),h('blockquote',q.question));
  for (const [choice,label] of [['protect','Back the players'],['challenge','Challenge the squad'],['focus','Focus on preparation']]) {
    body.appendChild(h('button.btn', {onclick: () => {
      const effect = answerPress(app.game,q,choice);
      if (effect) { clear(body); body.append(h('p.press-outcome',{role:'status'},effect)); app.autosave(); }
    }}, label));
  }
  return h('section.panel.press-room',h('h3','Press conference'),body);
}

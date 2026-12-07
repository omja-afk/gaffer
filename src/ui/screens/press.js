import { h, clear } from '../../core/dom.js';
import { pressQuestion, answerPress } from '../../game/story.js';

export function pressRoom(app, phase, fixture) {
  const q = pressQuestion(app.game,phase,fixture);
  if (!q) return null;
  const body = h('div.panel-body', h('p',q.question));
  for (const [choice,label] of [['protect','Back the players'],['challenge','Challenge the squad']]) {
    body.appendChild(h('button.btn', {onclick: () => {
      const effect = answerPress(app.game,q,choice);
      if (effect) { clear(body); body.append(h('p',effect)); app.autosave(); }
    }}, label));
  }
  return h('section.panel.press-room',h('h3','Press conference'),body);
}

import { h, mount } from '../../core/dom.js';
import { edition, otherEdition } from '../../core/edition.js';
import { legacyCleanup } from './cloud.js';

const photo = new URL('../../../assets/brand/mourinho-touchline.jpg', import.meta.url).href;
export function renderHome(root, play) {
  const ed = edition(), other = otherEdition();
  const plans = [
    ['Weak-side overload', 'A pivot switches the point of attack. The far winger cuts inside to meet the striker’s return pass.'],
    ['Strong-side overload', 'The near winger joins the striker. If the defender follows, the full-back has room outside.'],
    ['Two-striker variation', 'In a 4-4-2, one forward can set the ball while the other attacks the space behind.'],
  ];
  const detail = h('p.playbook-detail', { role: 'status' }, plans[0][1]);
  const choices = h('div.playbook-choices', plans.map(([label, description], i) =>
    h('button', { 'aria-pressed': String(i === 0), onclick: e => {
      for (const b of choices.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      detail.textContent = description;
    } }, label)));
  mount(root, h('main.public-home',
    h('header', h('div.setup-mark','GAFFER'), h('a', {href:other.href}, other.label + ' edition ↗')),
    h('section.home-feature', h('div.home-copy', h('p.home-edition', ed.label + ' · ' + ed.season),
      h('h1','Win the space.'), h('p', 'Pick your XI, shape the next attack and manage a season from the touchline.'),
      h('div.account-tools', h('button.btn.pri',{onclick:()=>play(false)},'Enter game'),
        h('button.btn',{onclick:()=>play(true)},'Start a career'))),
      h('figure',h('img',{src:photo,alt:'José Mourinho directing play at Stamford Bridge in a suit',width:713,height:820}),
        h('figcaption', 'José Mourinho · Stamford Bridge, 2014'))),
    h('section.home-playbook',h('h2','The overload'),choices,detail),
    h('footer',h('a',{href:new URL('../../../privacy.html',import.meta.url).href},'Privacy'),
      h('a',{href:new URL('../../../assets/media/credits.html',import.meta.url).href},'Photo credits'),legacyCleanup())));
}

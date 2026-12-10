import { h, mount } from '../../core/dom.js';
import { edition, otherEdition } from '../../core/edition.js';
import { legacyCleanup } from './cloud.js';

const photo = new URL('../../../assets/brand/mourinho-touchline.jpg', import.meta.url).href;
export function renderHome(root, play) {
  const ed = edition(), other = otherEdition();
  mount(root, h('main.public-home',
    h('header', h('div.setup-mark','GAFFER'), h('a', {href:other.href}, other.label + ' edition ↗')),
    h('section.home-feature', h('div.home-copy', h('p.home-edition', ed.label + ' · ' + ed.season),
      h('h1','Take the job.'), h('p', 'Build your squad, pick your XI and manage every match from the touchline.'),
      h('div.account-tools', h('button.btn.pri',{onclick:()=>play(false)},'Enter game'),
        h('button.btn',{onclick:()=>play(true)},'Start a career')),
      h('button.special-one',{onclick:()=>{
        // Carried through sign-in in this tab; the setup screen reads it once.
        try { sessionStorage.setItem('gaffer.special', '1'); } catch {}
        play(true);
      }},h('strong','Manage as José Mourinho'),h('small','Start a career as the Special One'))),
      h('figure',h('img',{src:photo,alt:'José Mourinho directing play at Stamford Bridge in a suit',width:713,height:820}),
        h('figcaption', 'The Special One · Stamford Bridge, 2014'))),
    h('section.home-points', [
      ['Real squads', ed.label + ' edition players, clubs and divisions.'],
      ['Every match', 'Pick the XI, change it at half-time, make the big calls.'],
      ['Long careers', 'Develop youth, trade players and build a club over many seasons.'],
    ].map(([title, text]) => h('div', h('h2', title), h('p', text)))),
    h('footer',h('a',{href:new URL('../../../privacy.html',import.meta.url).href},'Privacy'),
      h('a',{href:new URL('../../../assets/media/credits.html',import.meta.url).href},'Photo credits'),legacyCleanup())));
}

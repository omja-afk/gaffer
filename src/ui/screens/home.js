import { h, mount, icon } from '../../core/dom.js';
import { edition, otherEdition } from '../../core/edition.js';
import { legacyCleanup } from './cloud.js';
import { signedIn, accountEmail, signOut } from '../../core/cloud.js';

// The Mourinho start is carried through sign-in in this tab; the setup screen
// reads it once. Any other choice on the landing clears it.
const special = (on) => { try { on ? sessionStorage.setItem('gaffer.special', '1') : sessionStorage.removeItem('gaffer.special'); } catch {} };

const photo = new URL('../../../assets/brand/mourinho-touchline.jpg', import.meta.url).href;
// `play(startNew, action)` names the control that was used, so a return from
// sign-in can put focus back on it; `focus` is that name on the way back.
export function renderHome(root, play, { focus } = {}) {
  const ed = edition(), other = otherEdition();
  mount(root, h('main.public-home',
    h('header', h('div.home-brand', h('div.setup-mark','The Special One'), h('div.home-tag','Football manager career mode')),
      h('div.home-account',
        signedIn()
          ? [h('span.home-signed', 'Signed in', accountEmail() ? h('small', accountEmail()) : null),
             h('button.btn.sm', {onclick: async () => { await signOut(); renderHome(root, play); }}, 'Sign out')]
          : h('button.btn.sm.home-signin', {'data-home-action':'signin', onclick:()=>{ special(false); play(false,'signin'); }}, 'Sign in'),
        h('a.edition-switch', {href:other.href}, other.label + ' edition', icon('next', 14)))),
    h('section.home-feature', h('div.home-copy', h('p.home-edition', 'Manager career · ' + ed.label + ' ' + ed.season),
      h('h1','Take the job.'), h('p', 'A football manager career mode. Build your squad, pick your XI and manage every match from the touchline.'),
      h('div.account-tools', h('button.btn.pri',{'data-home-action':'enter',onclick:()=>{ special(false); play(false,'enter'); }},'Enter game'),
        h('button.btn',{'data-home-action':'new',onclick:()=>{ special(false); play(true,'new'); }},'Start a career')),
      h('button.special-one',{'data-home-action':'special',onclick:()=>{
        special(true);
        play(true, 'special');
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
  if (focus) {
    const target = root.querySelector(`[data-home-action="${focus}"]`) || root.querySelector('[data-home-action]');
    target?.focus({ focusVisible: true });
  }
}

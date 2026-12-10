import { h } from '../../core/dom.js';
import { fmtDate, money } from '../../core/fmt.js';
import { shirtOptions } from '../../game/kits.js';
import { getSettings } from '../../game/save.js';
import { crest, modal, closeModal } from '../components.js';
import { managerFigure, careerArt } from '../manager.js';
import { loadMediaPortrait } from './mediaPortrait.js';

export function momentTitle(m) {
  if(m.player) return m.player.fullName || m.player.name;
  if(m.type==='appointment') return m.manager.name;
  return m.title;
}

export function showMoment(app,m) {
  const g=app.game, club=g.data.clubById.get(m.clubId), player=m.player;
  const arrival=m.type==='signing', trophy=m.type==='trophy', appointment=m.type==='appointment';
  const side = id => id == null ? null : g.data.clubById.get(id);
  const from=side(m.from), to=side(m.to);
  const label=m.importance || (appointment?'Manager appointed':trophy?'Champions':'European qualification');
  const heading=momentTitle(m);
  const playerShot=player && h('div.moment-player',
    h('div.portrait',arrival ? managerFigure(m.manager,true) : crest(from || club,105)),
    h('small.presented-by',arrival?'Presented by '+m.manager.name:(from || club).name));
  const distinction=label==='Career record signing'?'record':label==='Club legend farewell'?'legend':'standard';
  const kit=shirtOptions(club)[0];
  const shirt=arrival && m.number ? h('div.presentation-shirt',{style:{'--shirt':kit.colour}},
    h('span',player.name.replace(/^(?:\S\.\s*)+/,'')),h('b',String(m.number))) : null;
  const fact=(name,value)=>value==null?null:h('div',h('small',name),h('strong',String(value)));
  const stats=m.service;
  const duration=m.years!=null ? m.years+(m.years===1?' year':' years') : m.deal==='Loan'?'Season loan':null;
  const details=player ? [
    fact('Position',player.pos),fact('Age',player.age),fact('Overall',player.ovr),arrival && fact('Potential',player.pot),
    fact('Nationality',player.nat),fact(m.deal==='Loan'?'Agreement':'Transfer fee',m.fee?money(m.fee):m.deal==='Loan'?'Loan':'Free'),
    fact('Contract',duration),!arrival && stats && [fact('Competitive apps',stats.apps),fact('Goals',stats.goals),
      fact('Assists',stats.assists),fact('Seasons played',stats.seasons.length),fact('Trophies',stats.trophies.length)]
  ] : [fact('Club',club.name),fact('Season',m.season),fact('Manager',m.manager.name)];
  const body=h('section.career-film',{dataset:{kind:m.type,distinction},class:getSettings().reducedMotion || getSettings().mediaMotion===false?'still':''},
    h('div.film-landscape'),
    h('header.film-mast',crest(club,34),h('strong',club.name),h('span','Special One TV')),
    h('div.film-stage',appointment && h('div.appointment-emblem',crest(club,114)),playerShot || managerFigure(m.manager,true),shirt,
      trophy ? h('img.trophy-prop',{src:careerArt('trophy'),alt:'Trophy'}) : null),
    h('div.film-caption',h('small',label),h('h2',heading),
      player ? h('div.film-move',from && crest(from,23),from?.name || 'Free agent',h('b','→'),to && crest(to,23),to?.name,m.deal && h('em',m.deal)) :
        h('p',appointment?'Takes charge at '+club.name:m.detail || club.name+' lift the trophy')),
    !arrival && stats?.apps>0 && h('div.farewell-line',stats.apps+' competitive appearances for '+club.name+' in this career',
      stats.trophies.length>0 && h('small',stats.trophies.join(' · '))),
    h('div.film-facts',details),
    h('footer.film-foot',h('span',fmtDate(m.year,m.day)),h('button.btn.pri',{onclick:closeModal},'Skip presentation')));
  modal({title:label,className:'film-modal',size:'wide',body});
  if(player && getSettings().portraits)loadMediaPortrait(playerShot,g.base(player.id),g.data.startYear,g.data.photos);
}

export function momentHistory(app,transfersOnly=false) {
  const s=app.game.save;
  const rows=(s.moments || []).filter(m=>(!transfersOnly || m.player) && m.id <= (s.momentSeen || 0)).slice().reverse();
  return h('div.film-history', rows.length ? rows.map(m=>h('button',{onclick:()=>showMoment(app,m)},
    crest(app.game.data.clubById.get(m.clubId),30),h('span',h('small',m.importance || m.type),h('b',momentTitle(m))),
    h('time',fmtDate(m.year,m.day)),h('span','Replay ›'))) : h('p.dim','Completed career moments will appear here.'));
}

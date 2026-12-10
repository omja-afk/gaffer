import { managerFigure } from '../manager.js';
import { h, clear, icon } from '../../core/dom.js';
import { audioGesture, mix, sound } from '../../core/audio.js';
import { getSettings, setSetting } from '../../game/save.js';
import { pressQuestion, answerPress, specialLine } from '../../game/story.js';
import { loadMediaPortrait } from './mediaPortrait.js';
import { crest, portrait } from '../components.js';

const asset = name => new URL('../../../assets/media/'+name+'.jpg',import.meta.url).href;
const replies = [
  ['protect','Back the players','Keep the focus on the dressing room.'],
  ['challenge','Challenge the squad','Ask for more from the team.'],
  ['focus','Focus on preparation','Bring the conversation back to the work.']
];

function photograph(file,alt,container) {
  const img=h('img',{alt,decoding:'async',onload:()=>{container.dataset.media='ready';},
    onerror:e=>{container.dataset.media='unavailable';e.currentTarget.remove();}});
  img.src=asset(file);
  container.dataset.media='loading';
  container.append(img);
}

export function pressRoom(app, phase, fixture) {
  const game=app.game, question=pressQuestion(game,phase,fixture);
  if(!question)return null;
  const post=phase==='post', manager=game.save.manager;
  const reporter=post?'Alex Shaw':'Maya Reed';
  const home=game.data.clubById.get(fixture.home ?? fixture.homeId), away=game.data.clubById.get(fixture.away ?? fixture.awayId);
  const photographer=h('div.interview-photo',h('span.reporter-standin',{'aria-hidden':'true'},post?'AS':'MR'));
  const managerShot=h('div.manager-shot',{dataset:{outfit:manager.avatar || 'Tracksuit'}});
  const stage=h('div.interview-stage',photographer,managerShot,
    h('div.interview-manager',h('span',manager.name),h('small',game.club.name+' manager')),
    h('div.interview-correspondent',h('span',reporter),h('small',post?'Mixed-zone reporter':'Press correspondent')));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const motion=h('button.btn.sm',{type:'button',onclick:()=>{setSetting('mediaMotion',!(getSettings().mediaMotion ?? true));sync();}});
  const audio=h('button.btn.sm',{type:'button',onclick:()=>{
    setSetting('muted',!getSettings().muted);audioGesture();mix();sound('click');sync();
  }});
  function sync() {
    const s=getSettings(), moving=(s.mediaMotion ?? true) && !s.reducedMotion && !reduced.matches;
    stage.classList.toggle('moving',moving);
    motion.textContent=moving?'Pause motion':'Enable motion';motion.disabled=s.reducedMotion || reduced.matches;
    if(motion.disabled)motion.textContent='Reduced motion';
    motion.setAttribute('aria-pressed',String(moving));
    audio.textContent=s.muted?'Unmute sound':'Mute sound';audio.setAttribute('aria-pressed',String(!s.muted));
  }
  sync();
  const match=h('div.interview-score',crest(home,30),h('span',home.name),
    h('b',post?fixture.hg+' – '+fixture.ag:'v'),h('span',away.name),crest(away,30));
  const player=question.playerId!=null && game.player(question.playerId);
  const playerCard=player ? h('div.interview-player',portrait(player,56),h('small',player.name)) : null;
  const answers=h('div.interview-answers');
  const options=[...replies,['special','The Special One','“'+specialLine(question)+'”']];
  for(const [choice,label,hint] of options)answers.append(h('button.interview-answer',{
    'aria-label':label,title:hint,onclick:()=>{
      const effect=answerPress(game,question,choice);
      if(!effect)return;
      clear(answers);answers.append(h('div.press-outcome',{role:'status'},h('strong',label),
        choice==='special' && h('q',specialLine(question)),h('span',effect)));
      sound('click');app.autosave();
    }},h('strong',label),h('small',hint),icon('next',16)));
  const room=h('section.press-room.broadcast-interview',
    h('header.interview-mast',crest(game.club,24),h('strong','Special One TV'),h('span',post?'Mixed zone':'Press room'),
      h('div.interview-controls',audio,motion)),
    stage,h('div.interview-caption',post?match:null,h('span',fixture.competition || game.league.name)),
    h('div.interview-question',playerCard,
      h('blockquote',question.question)),answers);
  // Pre-match prepares the action before opening the dialog. Start downloads
  // only once the scene is on screen, including when returning to the report.
  room.activateMedia=()=>{
    sync();
    if (photographer.dataset.media) return;
    if(playerCard && getSettings().portraits)loadMediaPortrait(playerCard,game.base(player.id),game.data.startYear,game.data.photos);
    photograph(post?'mixed':'press',reporter+' at the '+(post?'stadium mixed zone':'press conference'),photographer);
    managerShot.append(managerFigure(manager));
  };
  return room;
}

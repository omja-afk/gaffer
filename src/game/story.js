// Career decisions live in the save so the inbox, profile and match report agree.
import { rivalry } from './clubdata.js';
import { theName } from './season.js';

const bound = (n) => Math.max(0, Math.min(1, n));
const now = (g) => g.save.seasonNo * 500 + g.day;
export const activePromise = (g, id) => (g.save.promises || []).find((p) => p.id === id && p.status === 'open');

export function promiseMinutes(g, id) {
  const player = g.state(id);
  if (!player || player.clubId !== g.club.id || activePromise(g,id) || g.calendar.seasonEnd - g.day < 21) return false;
  (g.save.promises ||= []).push({ id, made: now(g), due: now(g) + 21, target: 90, minutes: 0, status: 'open' });
  player.morale = bound(player.morale + 0.04);
  g.post('news', 'A promise to ' + g.base(id).name, 'You agreed to give him 90 minutes over the next 21 days.');
  return true;
}

export function assessPromises(g, lines = [], endOfDay = false) {
  for (const p of g.save.promises || []) {
    if (p.status !== 'open') continue;
    p.minutes += lines.find((l) => l.id === p.id)?.minutes || 0;
    const ps = g.state(p.id);
    if (p.minutes < p.target && ps?.clubId === g.club.id && (!endOfDay || now(g) < p.due)) continue;
    p.status = p.minutes >= p.target ? 'kept' : 'broken';
    if (ps) ps.morale = bound(ps.morale + (p.status === 'kept' ? 0.08 : -0.12));
    g.post('news', 'Playing-time promise ' + p.status, `${g.base(p.id)?.name} played ${p.minutes} of the ${p.target} minutes promised. ${p.status === 'kept' ? 'His trust has grown.' : 'His morale has fallen.'}`);
  }
}

export function storyTick(g) {
  const s = g.save;
  if (!s.pendingMatch) assessPromises(g, [], true);
  const frequency = s.eventFrequency || 'normal';
  if (frequency !== 'off' && g.day === 35) {
    const player = g.mySquad().filter((p) => !p.live.loan && p.live.contract.years <= 1).sort((a,b) => b.ovr-a.ovr)[0];
    if (player) g.post('transfer', player.name + ' requests contract talks', 'My contract ends this summer. Can we settle my future?',
      {kind:'renew', player:player.id, expires:now(g)+14});
  }
  if (frequency !== 'off' && g.day === 7) {
    const candidate = g.freeAgents().filter((p) => p.ovr >= g.club.ovr - 12 && !s.shortlist.includes(p.id)).sort((a,b)=>b.ovr-a.ovr)[0];
    if (candidate) g.post('transfer', 'Scout report · ' + candidate.name,
      candidate.name + ' is available on a free. The recruitment team rates him ' + candidate.ovr + ' at ' + candidate.pos + '.',
      {kind:'scout',player:candidate.id,expires:now(g)+7});
  }
  if (frequency === 'off' || g.day % (frequency === 'frequent' ? 14 : 28) || s.manager.record.p < 2) return;
  const p = g.mySquad().filter((p) => p.available && p.live.season.minutes < 90 && !activePromise(g, p.id))
    .sort((a,b) => b.ovr - a.ovr)[0];
  if (p && !s.inbox.some((m) => m.action?.player === p.id && !m.reply && m.action.expires >= now(g))) {
    g.post('news', p.name + ' asks for minutes', `I have played ${p.live.season.minutes} minutes this season. Where do I stand?`,
      { kind: 'minutes', player: p.id, expires: now(g) + 7 });
  }
}

export function replyOptions(g, m) {
  const a = m?.action;
  if (!a || m.reply || a.expires < now(g)) return [];
  if (a.kind === 'scout' && g.player(a.player)?.clubId == null) return [['track','Add to shortlist'],['pass','Close report']];
  const ps = g.state(a.player);
  if (a.kind === 'recovery' && ps?.clubId === g.club.id && ps.injury) return [['fitness','Set a conditioning plan'],['keep','Keep current programme']];
  if (a.kind === 'renew' && ps?.clubId === g.club.id && !ps.loan && ps.contract.years <= 1) {
    const d = g.renewalInfo(a.player).demand;
    return [['offer','Offer '+d.years+' years · €'+d.wage.toLocaleString()+'/wk'],['defer','Defer talks']];
  }
  if (a.kind === 'board') return [['youth', 'Commit to youth minutes'], ['results', 'Commit to league results']];
  if (a.kind === 'minutes' && g.state(a.player)?.clubId === g.club.id)
    return [...(!activePromise(g,a.player) && g.calendar.seasonEnd - g.day >= 21 ? [['promise','Promise 90 minutes in 21 days']] : []), ['honest','Keep his current role']];
  if ((a.kind === 'loan' ? g.save.loanOffersIn : a.kind === 'sale' ? g.save.offersIn : [])?.some((o) => o.id === a.offer))
    return [['accept','Accept offer'],['decline','Decline offer']];
  return [];
}
export function reply(g, m, choice) {
  if (!replyOptions(g,m).some(([id]) => id === choice)) return false;
  const a = m.action;
  if (a.kind === 'renew') {
    const ps = g.state(a.player);
    if (choice === 'offer') {
      const d = g.renewalInfo(a.player).demand;
      if (g.wageBill() - ps.contract.wage + d.wage > g.myClubState().wageBudget * 1.25) return false;
      m.reply = g.renewContract(a.player,d).message;
    } else { ps.morale = bound(ps.morale - 0.02); m.reply = 'Talks deferred. The player is disappointed.'; }
  } else if (a.kind === 'scout') {
    if (choice === 'track' && !g.save.shortlist.includes(a.player)) g.save.shortlist.push(a.player);
    m.reply = choice === 'track' ? 'Added to your shortlist.' : 'Report closed.';
  } else if (a.kind === 'recovery') {
    const ps = g.state(a.player);
    if (choice === 'fitness') ps.training = 'fitness';
    m.reply = choice === 'fitness' ? 'Conditioning plan assigned for his return.' : 'Current programme retained.';
  } else if (a.kind === 'board') {
    g.save.boardPledge = {kind:choice, due:now(g) + 56, progress:0, target:choice === 'youth' ? 180 : 5};
    m.reply = choice === 'youth' ? 'Committed to 180 minutes for under-22 players within 56 days.' : 'Committed to five league points within 56 days.';
  } else if (a.kind === 'minutes') {
    if (choice === 'promise') { if (!promiseMinutes(g,a.player)) return false; m.reply = 'Promised 90 minutes within 21 days.'; }
    else { const ps = g.state(a.player); ps.morale = bound(ps.morale - 0.025); m.reply = 'You kept his role. He was disappointed.'; }
  } else {
    const loan = a.kind === 'loan';
    if (choice === 'accept') {
      if (loan ? !g.acceptLoanOut(a.offer).ok : !g.acceptOffer(a.offer)) return false;
    } else if (loan) g.rejectLoanOut(a.offer); else g.rejectOffer(a.offer);
    m.reply = choice === 'accept' ? 'Offer accepted.' : 'Offer declined.';
  }
  m.read = true; return true;
}
export function assessBoard(g, result, type) {
  const pledge = g.save.boardPledge;
  if (!pledge || pledge.status) return;
  if (result) {
    const home = result.homeId === g.club.id;
    if (pledge.kind === 'youth') pledge.progress += result.players[home ? 'home':'away'].reduce((n,l) => n + (g.state(l.id)?.age < 22 ? l.minutes : 0),0);
    else if (type === 'league') {
      const diff = (result.homeGoals - result.awayGoals) * (home ? 1 : -1);
      pledge.progress += diff > 0 ? 3 : diff === 0 ? 1 : 0;
    }
  }
  if (pledge.progress < pledge.target && now(g) < pledge.due) return;
  const success = pledge.progress >= pledge.target;
  pledge.status = success ? 'met' : 'missed';
  const cs = g.myClubState();
  cs.boardConfidence = bound(cs.boardConfidence + (success ? 0.065 : -0.075));
  g.post('board','Board commitment ' + pledge.status, `Progress ${pledge.progress}/${pledge.target}. Board confidence is now ${Math.round(cs.boardConfidence*100)}%.`);
}

export function pressQuestion(g, phase, fixture) {
  if (!fixture || g.save.pressFrequency === 'off') return null;
  const home = g.data.clubById.get(fixture.home ?? fixture.homeId);
  const away = g.data.clubById.get(fixture.away ?? fixture.awayId);
  if (!home || !away) return null;
  const derby = rivalry(home.name,away.name);
  const opp = home.id === g.club.id ? away : home;
  const key = [g.save.seasonNo,fixture.day,phase,opp.id].join('/');
  if (g.save.media?.[key]) return null;
  const early = g.save.manager.record.p <= (phase === 'post' ? 1 : 0);
  const cup = fixture.type === 'cup';
  const injury = g.mySquad().find((p) => p.live.injury);
  const heavy = phase === 'post' && Math.abs(fixture.hg - fixture.ag) >= 3;
  const latest = g.save.results.filter((r) => r.mine && r.type === 'league').slice(-3);
  const losses = latest.length === 3 && latest.every((r) => (r.hg-r.ag) * (r.homeId === g.club.id ? 1 : -1) < 0);
  const transfer = g.save.negotiations.find((n) => ['club','player'].includes(n.stage) && n.rivals?.length);
  const pressure = losses || g.save.warned;
  if (!(derby || cup || early || heavy || pressure || (g.save.pressFrequency === 'frequent' && (injury || transfer)))) return null;
  const topic = phase === 'post' ? `${home.name} ${fixture.hg}–${fixture.ag} ${away.name}` : derby || fixture.competition;
  let question = phase === 'post' ? `After ${topic}, what will you tell the players?`
    : derby ? `How will you manage the pressure of the ${derby}?`
    : pressure ? `With results under scrutiny, how will your side respond against ${opp.name}?`
    : transfer ? `Will rival interest in ${g.base(transfer.playerId).name} distract the squad against ${opp.name}?`
    : injury ? `How will you approach ${opp.name} without ${injury.name}?`
    : `What do you expect from your side against ${opp.name} in ${theName(fixture.competition)}?`;
  let playerId;
  if(phase==='post') {
    const report=g.save.lastMatchReport;
    if(report?.day===fixture.day && report.season===g.seasonLabel && report.homeId===home.id && report.awayId===away.id) {
      const side=home.id===g.club.id?'home':'away', lines=report.players?.[side] || [];
      const moments=[];
      for(const e of report.events || []) {
        if(e.type==='goal' && e.data?.side===side)moments.push([e.data.scorer, name=>name+' scored in minute '+e.minute+'. What made that chance possible?']);
        if(e.type==='sub' && lines.some(p=>p.id===e.data?.on))moments.push([e.data.on,name=>'You sent '+name+' on in minute '+e.minute+'. What did you want to change?']);
        if(e.type==='save' && e.data?.missedPenalty && lines.some(p=>p.id===e.data.missedPenalty))moments.push([e.data.missedPenalty,name=>name+' had a penalty saved in minute '+e.minute+'. What will you say to them?']);
      }
      if(report.motm?.side===side)moments.push([report.motm.id,name=>name+' was player of the match with a '+report.motm.rating.toFixed(1)+' rating. What stood out?']);
      if(moments.length) {
        const [id,ask]=moments[Math.abs(fixture.day+report.homeGoals+report.awayGoals)%moments.length];
        if(g.base(id)){playerId=id;question=ask(g.base(id).name);}
      }
    }
  } else if(!derby && !pressure) playerId=transfer?.playerId || injury?.id;
  let result=null;
  if (phase==='post') {
    const diff=(fixture.hg-fixture.ag)*(home.id===g.club.id ? 1 : -1);
    result=diff>0 ? 'win' : diff<0 ? 'loss' : 'draw';
  }
  return {key,topic,question,playerId,result,pressure:!!pressure};
}

/* The Special One answer: one line in Mourinho's manner, chosen for the moment.
   It takes the noise onto the manager. After a defeat that shields the players
   and costs a little with the board; after a win it is swagger the board enjoys. */
const SPECIAL_LINES = {
  loss: ['Write about me, not my players. The defeat is mine.',
         'We lost a match. We did not lose our way. Ask me again next week.',
         'If you want someone to blame, I am here. They are not.'],
  draw: ['A point today. The table is decided in May, not this afternoon.',
         'Some will call it a draw. I call it a lesson they did not learn from us.'],
  win:  ['I do not need to talk. The result has already said it.',
         'Before the match you asked questions. Now you have the answers.'],
  pre:  ['Pressure? Pressure belongs to the other dressing room.',
         'Everyone has an opinion about us. Good. We only need ninety minutes.',
         'I know exactly what they will do. The question is whether they know us.'],
};
export function specialLine(press) {
  const lines=SPECIAL_LINES[press?.result || 'pre'];
  let hash=0; for (const ch of press?.key || '') hash=(hash*31+ch.charCodeAt(0))>>>0;
  return lines[hash%lines.length];
}

export function answerPress(g, press, choice) {
  const special = press?.result==='loss' ? [.03,-.012,'Special One']
    : press?.result==='win' ? [.01,.012,'Special One']
    : press?.pressure ? [.02,-.006,'Special One'] : [.012,0,'Special One'];
  const responses={protect:[.025,-.005,'Player advocate'],challenge:[-.01,.02,'Demanding'],focus:[.008,.008,'Tactician'],special};
  if (!press || g.save.media?.[press.key] || !Object.hasOwn(responses,choice)) return false;
  const [morale,board,style]=responses[choice], cs=g.myClubState(), squad=g.mySquad();
  const before=cs.boardConfidence;
  let total=0;
  for (const p of squad) {
    const previous=p.live.morale;
    p.live.morale=bound(previous+morale); total+=p.live.morale-previous;
  }
  cs.boardConfidence=bound(before+board);
  const signed=n=>(n>0?'+':'')+Number(n.toFixed(1));
  const effect='Average squad morale '+signed(100*total/(squad.length || 1))+' pp · Board confidence '+signed(100*(cs.boardConfidence-before))+' pp.';
  (g.save.media ||= {})[press.key]={choice,effect};
  g.save.manager.style=style;
  g.post('news', press.topic + ' · Press room', effect);
  return effect;
}

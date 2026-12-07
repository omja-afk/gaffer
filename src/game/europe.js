// Edition-specific main tournaments. Opening fixtures use UEFA's published draw.
import { shuffle } from '../core/rng.js';

const names = {champions:'Champions League', europa:'Europa League', conference:'Conference League'};
const modernDates = {
  champions:['02-17','02-24','03-10','03-17','04-07','04-14','04-28','05-05','06-05'],
  europa:['02-18','02-25','03-11','03-18','04-08','04-15','04-29','05-06','05-26'],
  conference:['02-18','02-25','03-11','03-18','04-08','04-15','04-29','05-06','06-02'],
};
const oldDates = {champions:['02-21','03-14','04-04','04-11','04-25','05-02','05-26'],
  europa:['02-15','02-22','03-08','03-15','04-05','04-12','04-26','05-03','05-16']};
const finalGrounds = {fc27:{champions:'Estadio Metropolitano · Madrid',europa:'Stadion Frankfurt · Frankfurt',conference:'Beşiktaş Stadium · Istanbul'},
  fifa18:{champions:'NSC Olimpiyskiy · Kyiv',europa:'Stade de Lyon · Lyon'}};

export function continentalFields(data, leagueClubs, ranking) {
  const fields = [];
  let offset = 0;
  for (const [id, source] of Object.entries(data.europe.competitions)) {
    const original = source.rounds[0].flatMap(([,home,away]) => [home,away]);
    const members = original.filter(id => leagueClubs.includes(id));
    const swap = new Map(members.map((club,i) => [club, ranking?.[offset+i] || club]));
    offset += members.length;
    fields.push({id,name:names[id],ids:original.map(c => swap.get(c) || c),source,swap,berths:members.length});
  }
  // The 2017 Europa knockout field depends on all eight Champions League groups.
  return offset ? fields : [];
}

const dayAt = (date, year) => Math.round((Date.parse(date) - Date.UTC(year,6,1)) / 86400000);

export function buildEurope(data, field, rng, seasonNo) {
  const classic = data.id === 'fifa18', openingYear = data.startYear;
  const {id,name,source,swap,berths} = field;
  const slots = source.rounds[0].flatMap(([,h,a]) => [h,a]);
  const mapped = new Map(slots.map(club => [club,swap.get(club) || club]));
  if (seasonNo && !field.finalMapping) {
    const pools = new Map();
    for (const club of slots) {
      const nation = data.europe.teams[club].nation;
      if (!pools.has(nation)) pools.set(nation,[]);
      pools.get(nation).push(club);
    }
    for (const pool of pools.values()) {
      const drawn = shuffle(rng,pool.map(club => mapped.get(club)));
      pool.forEach((club,i) => mapped.set(club,drawn[i]));
    }
  }
  // Subsequent seasons use the opening matchweeks shifted onto the same weekdays.
  const weekdayShift = (new Date(Date.UTC(openingYear,6,1)).getUTCDay() -
    new Date(Date.UTC(openingYear + seasonNo,6,1)).getUTCDay() + 10) % 7 - 3;
  const rounds = source.rounds.map(fixtures => fixtures.map(([date,h,a,report,venue]) => ({
    home:mapped.get(h), away:mapped.get(a), day:dayAt(date,openingYear) + weekdayShift,
    ...(seasonNo || mapped.get(h)!==h || mapped.get(a)!==a ? {} : {report,venue}),
  })));
  const dates = rounds.map(r => [...new Set(r.map(t => t.day))].sort((a,b) => a-b));
  const stages = rounds.map((_,i) => (classic ? 'Group stage' : 'League phase')+' · Matchday '+(i+1));
  const knockouts = classic ? (id === 'champions' ? [] : ['Round of 32']) : ['Knockout play-offs'];
  knockouts.push('Round of 16','Quarter-finals','Semi-finals');
  for (const stage of knockouts) stages.push(stage+' · First leg',stage+' · Second leg');
  stages.push('Final');
  for (const md of (classic ? oldDates : modernDates)[id]) dates.push([dayAt((openingYear+1)+'-'+md,openingYear)+weekdayShift]);
  const coefficient=id=>field.ranking?.[id] ?? data.europe.teams[id]?.coefficient ?? 0;
  const ranked = [...mapped.values()].sort((a,b) => coefficient(b)-coefficient(a) || a.localeCompare(b));
  const table = {};
  for (const club of mapped.values()) table[club] = {clubId:club,p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0,awayGoals:0,awayWins:0,discipline:0};
  return {id,name,berths,europe:true,classic,opening:!seasonNo,round:0,roundNames:stages,dates,rounds,
    groups:Object.fromEntries(Object.entries(source.groups).map(([club,n]) => [mapped.get(club),n])),
    nations:Object.fromEntries(slots.map(club => [mapped.get(club),field.nations?.[mapped.get(club)] || data.europe.teams[club].nation])),
    ranks:Object.fromEntries(ranked.map((club,i) => [club,i])),
    finalGround:seasonNo ? null : finalGrounds[data.id][id],table,alive:[...mapped.values()],ties:rounds[0],results:[],eliminated:{},winner:null};
}

const gd = r => r.gf-r.ga;
const ranksBy = (a,b) => b.pts-a.pts || gd(b)-gd(a) || b.gf-a.gf;

export function europeanTable(cup, group) {
  const rows = Object.values(cup.table).filter(r => group == null || cup.groups[r.clubId] === group);
  const fixtures = cup.rounds.flat().filter(t => t.played);
  const strength = r => {
    const opponents = fixtures.filter(t => t.home === r.clubId || t.away === r.clubId)
      .map(t => cup.table[t.home === r.clubId ? t.away : t.home]);
    return opponents.reduce((v,t) => [v[0]+t.pts,v[1]+gd(t),v[2]+t.gf],[0,0,0]);
  };
  const fallback = (a,b) => ranksBy(a,b) || b.awayGoals-a.awayGoals || b.w-a.w || b.awayWins-a.awayWins ||
    a.discipline-b.discipline || cup.ranks[a.clubId]-cup.ranks[b.clubId];
  if (!cup.classic) {
    const opp = Object.fromEntries(rows.map(r => [r.clubId,strength(r)]));
    return rows.sort((a,b) => ranksBy(a,b) || b.awayGoals-a.awayGoals || b.w-a.w || b.awayWins-a.awayWins ||
      opp[b.clubId][0]-opp[a.clubId][0] || opp[b.clubId][1]-opp[a.clubId][1] || opp[b.clubId][2]-opp[a.clubId][2] ||
      a.discipline-b.discipline || cup.ranks[a.clubId]-cup.ranks[b.clubId]);
  }
  function headToHead(tied) {
    if (tied.length < 2) return tied;
    const mini = Object.fromEntries(tied.map(r => [r.clubId,{pts:0,gf:0,ga:0,awayGoals:0}]));
    for (const t of fixtures) if (mini[t.home] && mini[t.away]) addScore(mini,t);
    const key = r => { const t=mini[r.clubId]; return [t.pts,gd(t),t.gf,t.awayGoals].join('/'); };
    const sorted = tied.sort((a,b) => ranksBy(mini[a.clubId],mini[b.clubId]) || mini[b.clubId].awayGoals-mini[a.clubId].awayGoals);
    const blocks = new Map();
    for (const row of sorted) { const k=key(row); if (!blocks.has(k)) blocks.set(k,[]); blocks.get(k).push(row); }
    return blocks.size === 1 ? tied.sort(fallback) : [...blocks.values()].flatMap(headToHead);
  }
  return [...new Set(rows.map(r => r.pts))].sort((a,b) => b-a).flatMap(p => headToHead(rows.filter(r => r.pts === p)));
}

function addScore(table,t) {
  const h=table[t.home], a=table[t.away], x=t.homeGoals, y=t.awayGoals;
  h.gf+=x; h.ga+=y; a.gf+=y; a.ga+=x; a.awayGoals+=y;
  h.pts+=x>y?3:x===y?1:0; a.pts+=y>x?3:x===y?1:0;
}

export function recordEuropeanResult(cup,res) {
  const t=cup.ties.find(t => !t.played && t.home===res.homeId && t.away===res.awayId);
  if (!t) return;
  Object.assign(t,{played:true,homeGoals:res.homeGoals,awayGoals:res.awayGoals});
  if (cup.round < cup.rounds.length) {
    addScore(cup.table,t);
    for (const [side,club,goals,conceded] of [['home',t.home,t.homeGoals,t.awayGoals],['away',t.away,t.awayGoals,t.homeGoals]]) {
      const row=cup.table[club]; row.p++; row[goals>conceded?'w':goals===conceded?'d':'l']++;
      if (side==='away' && goals>conceded) row.awayWins++;
      // A dismissal for two bookings is worth three disciplinary points in total.
      const secondYellows = res.players[side].filter(p => p.red && p.yellow===2).length;
      row.discipline += res.stats[side].yellow + 3*res.stats[side].red - 2*secondYellows;
    }
  } else if (t.decider) {
    const margin = decisiveMargin(t.decider,t.homeGoals,t.awayGoals);
    t.winner = margin>0 ? t.home : margin<0 ? t.away : res.penWinner;
    if (!t.winner) throw Error('European tie ended without a winner');
    t.aggregate = [t.homeGoals + t.decider.home, t.awayGoals + t.decider.away];
    if (res.shootout) t.shootout=res.shootout;
    if (res.extraTime) t.extraTime=true;
  }
}

export function decisiveMargin(rule, h, a) {
  const total = h+rule.home-a-rule.away;
  return total || (rule.awayGoals ? rule.home-a : 0);
}

// Pair seeded clubs with eligible runners-up, backtracking around blocked draws.
function seededDraw(seeds, others, cup, rng) {
  const order=shuffle(rng,others);
  function search(remaining, used) {
    if (!remaining.length) return [];
    const options = s => order.filter(o => !used.has(o) && cup.nations[o]!==cup.nations[s] &&
      (!cup.groups[o] || cup.groups[o]!==cup.groups[s]));
    const seed=remaining.slice().sort((a,b) => options(a).length-options(b).length)[0];
    for (const opp of options(seed)) {
      const rest=search(remaining.filter(s => s!==seed),new Set([...used,opp]));
      if (rest) return [[opp,seed],...rest];
    }
    return null;
  }
  const pairs=search(seeds,new Set());
  if (!pairs) throw Error('No eligible European knockout draw');
  return pairs;
}

function pairModern(cup,rank,rng) {
  const pairs=[], seeded=[];
  // Positions that share a path are on opposite sides of the final bracket.
  for (let i=0;i<4;i++) {
    const strong=shuffle(rng,rank.slice(8+2*i,10+2*i)), weak=shuffle(rng,rank.slice(22-2*i,24-2*i));
    for (let j=0;j<2;j++) pairs.push([weak[j],strong[j]]);
    seeded.push(...shuffle(rng,rank.slice(6-2*i,8-2*i)));
  }
  cup.direct=seeded;
  return pairs;
}
const inPairs = list => Array.from({length:list.length/2},(_,i) => [list[i*2],list[i*2+1]]);

export function closeEuropeanRound(cup,cups,rng) {
  if (!cup.ties.length || !cup.ties.every(t => t.played)) return false;
  const index=cup.round, phaseLength=cup.rounds.length;
  cup.results.push({round:index,ties:cup.ties});
  cup.round++;
  if (cup.round < phaseLength) { cup.ties=cup.rounds[cup.round]; return true; }
  let pairs;
  if (cup.round === phaseLength) {
    if (cup.classic) {
      const groups=[...new Set(Object.values(cup.groups))].sort((a,b) => a-b).map(n => europeanTable(cup,n));
      const seeds=groups.map(g => g[0].clubId), others=groups.map(g => g[1].clubId);
      if (cup.id==='champions') {
        cups.europa.dropIns=groups.map(g => g[2]).sort((a,b) => ranksBy(a,b) || b.awayGoals-a.awayGoals || b.w-a.w ||
          b.awayWins-a.awayWins || a.discipline-b.discipline || cup.ranks[a.clubId]-cup.ranks[b.clubId]).map(r => r.clubId);
        Object.assign(cups.europa.nations,cup.nations);
      } else {
        seeds.push(...cup.dropIns.slice(0,4)); others.push(...cup.dropIns.slice(4));
      }
      pairs=seededDraw(seeds,others,cup,rng);
    } else {cup.finalOrder=europeanTable(cup).map(r => r.clubId); pairs=pairModern(cup,cup.finalOrder,rng);}
  } else if (cup.round===cup.roundNames.length) {
    cup.winner=cup.ties[0].winner;
    for (const club of cup.alive) if (club!==cup.winner) cup.eliminated[club]=index;
    cup.alive=[cup.winner]; cup.ties=[]; return true;
  } else if ((cup.round-phaseLength)%2===1) {
    cup.ties=cup.ties.map(t => ({home:t.away,away:t.home,day:cup.dates[cup.round][0],
      decider:{home:t.awayGoals,away:t.homeGoals,awayGoals:cup.classic}}));
    return true;
  } else {
    const winners=cup.ties.map(t => t.winner);
    if (!cup.classic && cup.round===phaseLength+2) {
      const r16=winners.map((club,i) => [club,cup.direct[i]]);
      // Each half contains one of each top-eight rank pairing. The top two paths
      // can meet only in the final, the top four only in the semi-finals.
      pairs=[6,0,4,2,7,1,5,3].map(i => r16[i]);
    } else if (cup.classic) pairs=inPairs(shuffle(rng,winners));
    else pairs=inPairs(winners).map(([strong,weak]) => [weak,strong]);
  }
  const alive=[...new Set([...pairs.flat(),...(cup.round===phaseLength ? cup.direct||[] : [])])];
  for (const id of cup.alive) if (!alive.includes(id)) cup.eliminated[id]=index;
  cup.alive=alive;
  const final=cup.round===cup.roundNames.length-1;
  cup.ties=pairs.map(([home,away]) => ({home,away,day:cup.dates[cup.round][0],...(final ? {neutral:true,decider:{home:0,away:0,awayGoals:false}} : {})}));
  return true;
}

export function cupFixtures(cup,round) {
  if (!cup || cup.winner) return [];
  if (cup.round===round) return cup.ties;
  if (cup.round<0 || cup.awaitingMain) {
    if(round===cup.round+1 && cup.round<0 && cup.round%2===0)
      return cup.ties.map(t=>({home:t.away,away:t.home,day:t.returnDay,path:t.path}));
    return [];
  }
  if (cup.europe && round>cup.round && round<cup.rounds.length) return cup.rounds[round];
  // The reverse venue is known as soon as the first leg has been drawn.
  if (cup.europe && round===cup.round+1 && round<cup.roundNames.length && cup.roundNames[round].endsWith('Second leg'))
    return cup.ties.map(t => ({home:t.away,away:t.home,day:cup.dates[round][0]}));
  return [];
}

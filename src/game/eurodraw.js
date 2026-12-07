// Generate a fresh set of matchdays when a new set of associations cannot fit
// the historical opponent graph. Each matchday is a complete matching. Orient
// the resulting even-degree graph with Euler tours for equal home/away totals.
import {shuffle} from '../core/rng.js';

export function leaguePhaseDraw(clubs,nations,dates,rng) {
  const n=clubs.length, total=dates.length;
  for(let attempt=0;attempt<150;attempt++) {
    const used=clubs.map(()=>new Set()),seen=clubs.map(()=>({})), rounds=[];
    for(let round=0;round<total;round++) {
      const pending=new Set(clubs.map((_,i)=>i)),pairs=[];
      let budget=25000;
      const options=i=>[...pending].filter(j=>i!==j && nations[clubs[i]]!==nations[clubs[j]] && !used[i].has(j)
        && (seen[i][nations[clubs[j]]]||0)<2 && (seen[j][nations[clubs[i]]]||0)<2);
      function match(){
        if(!pending.size)return true;
        if(--budget<=0)return false;
        const i=[...pending].sort((a,b)=>options(a).length-options(b).length)[0];
        pending.delete(i);
        for(const j of shuffle(rng,options(i)).sort((a,b)=>options(a).length-options(b).length)) {
          pending.delete(j);pairs.push([i,j]);
          if(match())return true;
          pairs.pop();pending.add(j);
        }
        pending.add(i);return false;
      }
      if(!match())break;
      for(const [i,j] of pairs)for(const [a,b] of [[i,j],[j,i]]){used[a].add(b);const nation=nations[clubs[b]];seen[a][nation]=(seen[a][nation]||0)+1;}
      rounds.push(pairs);
    }
    if(rounds.length!==total)continue;
    const adj=clubs.map(()=>[]), ties=rounds.map((pairs,r)=>pairs.map(([i,j],k)=>{
      const t={day:dates[r][k%dates[r].length]};
      adj[i].push([j,t]);adj[j].push([i,t]);return t;
    }));
    for(let start=0;start<n;start++) {
      const stack=[start];
      while(stack.length) {
        const i=stack.at(-1),edge=adj[i].pop();if(!edge){stack.pop();continue;}
        const [j,t]=edge;if(t.home)continue;
        t.home=clubs[i];t.away=clubs[j];stack.push(j);
      }
    }
    return ties;
  }
  throw Error('Could not schedule the league phase');
}

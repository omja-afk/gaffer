import { h } from '../../core/dom.js';
import { shapeOf } from '../../game/tactics.js';

// Use the actual selected shape. Slot order stays aligned with the tactics sheet.
export function lineupMap(tactics, players, highlight = -1) {
  return h('div.mini-xi',{role:'list','aria-label':'Starting formation'},shapeOf(tactics).map(([role,x,y],i)=>{
    const name=players[i]?.name || 'Vacant';
    return h('span',{role:'listitem',class:highlight===i?'selected':'',title:role+' · '+name,
      style:{left:(8+x*.84)+'%',top:(92-y*.84)+'%'}},h('b',role),h('small',name.split(' ').at(-1)));
  }));
}

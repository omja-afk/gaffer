import { h } from '../core/dom.js';

const faces = ['Dark crop · trimmed beard', 'Natural curls · tied back', 'Silver hair · clean shaven'];
const outfits = ['Tracksuit','Suit','Touchline coat'];
export const careerArt = file => new URL('../../assets/media/career/'+file+'.webp',import.meta.url).href;

export function managerFigure(manager, full = false) {
  const name = manager.name || manager.managerName;
  const face = faces[manager.face] ? Number(manager.face) : 0;
  const outfit = Math.max(0,outfits.indexOf(manager.avatar));
  const box = h('span.coach-art',{class:full?'full':'head',dataset:{face,outfit},
    'aria-label':name || 'Your manager'},h('span.coach-initials',(name || 'GAFFER').slice(0,1)));
  const img = h('img',{alt:name || 'Manager appearance',decoding:'async',
    onload:()=>{box.classList.add('ready');box.dataset.media='ready';},onerror:e=>{e.currentTarget.remove();box.classList.remove('ready');box.dataset.media='unavailable';}});
  img.src=careerArt((full?'figure':'portrait')+'-'+face+'-'+outfit);
  box.append(img);
  return box;
}

export function appearanceEditor(manager, change) {
  const preview=h('div.coach-preview',managerFigure(manager,true));
  function update(key,value) {
    manager[key]=value;
    preview.replaceChildren(managerFigure(manager,true));
    change?.();
  }
  const select=(label,current,items,choose)=>h('label.field',label,h('select.input',{'aria-label':label,
    onchange:e=>choose(e.target.selectedIndex)},items.map((name,i)=>h('option',{selected:i===current},name))));
  return h('div.appearance-editor',preview,h('div',
    select('Appearance',Number(manager.face)||0,faces,i=>update('face',i)),
    select('Outfit',Math.max(0,outfits.indexOf(manager.avatar)),outfits,i=>update('avatar',outfits[i]))));
}

import { h } from '../core/dom.js';

const faces = ['Dark crop · trimmed beard', 'Natural curls · tied back', 'Silver hair · clean shaven','José Mourinho'];
const outfits = ['Tracksuit','Suit','Touchline coat'];
export const careerArt = file => new URL('../../assets/media/career/'+file+'.webp',import.meta.url).href;

export function managerFigure(manager, full = false) {
  const name = manager.name || manager.managerName;
  const face = faces[manager.face] ? Number(manager.face) : 0;
  const outfit = Math.max(0,outfits.indexOf(manager.avatar));
  const box = h('span.coach-art',{class:full?'full':'head',dataset:{face,outfit},
    'aria-label':name || 'Your manager'},h('span.coach-initials',(name || 'Manager').slice(0,1)));
  const img = h('img',{alt:name || 'Manager appearance',decoding:'async',
    onload:()=>{box.classList.add('ready');box.dataset.media='ready';},onerror:e=>{e.currentTarget.remove();box.classList.remove('ready');box.dataset.media='unavailable';}});
  if (face === 3) {
    const file = full ? (outfit === 2 ? 'mourinho-sideline.jpg' : 'mourinho-touchline.jpg') : 'mourinho-portrait.jpg';
    img.src = new URL('../../assets/brand/'+file,import.meta.url).href;
    box.classList.add('touchline-photo'); img.alt = 'José Mourinho';
  } else img.src=careerArt((full?'figure':'portrait')+'-'+face+'-'+outfit);
  box.append(img);
  return box;
}

export function appearanceEditor(manager, change) {
  const host=h('div.appearance-editor');
  const select=(label,value,items,choose)=>h('label.field',label,h('select.input',{'aria-label':label,
    onchange:e=>choose(e.target.value)},items.map(([id,name])=>h('option',{value:id,selected:id===value},name))));
  function update(key,value) {
    manager[key]=value;
    if (manager.face === 3 && manager.avatar==='Tracksuit') manager.avatar='Suit';
    draw(); change?.();
  }
  function draw() {
    const clothes=manager.face===3 ? outfits.slice(1) : outfits;
    host.replaceChildren(h('div.coach-preview',managerFigure(manager,true)),h('div',
      select('Appearance',Number(manager.face)||0,faces.map((name,i)=>[i,name]),v=>update('face',Number(v))),
      select('Outfit',manager.avatar || 'Tracksuit',clothes.map(v=>[v,v]),v=>update('avatar',v))));
  }
  draw();return host;
}

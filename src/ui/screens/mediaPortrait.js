// Interview photography is independent of the ratings database's portrait CDN.
import { archiveImage, photoCredits } from '../../core/data.js';
import { h } from '../../core/dom.js';

const cache = new Map();
const local = {
  177003: {
    src:new URL('../../../assets/media/modric.jpg',import.meta.url).href,
    page:'https://commons.wikimedia.org/wiki/File:Luka_Modric_Croatia_v_Portugal_2_July_2026-055.jpg',
    artist:'Bryan Berlin / WikiPortraits', license:'CC BY-SA 4.0', terms:'https://creativecommons.org/licenses/by-sa/4.0/'
  },
  262621: {
    src:new URL('../../../assets/media/mamardashvili.jpg',import.meta.url).href,
    page:'https://commons.wikimedia.org/wiki/File:Giorgi_Mamardashvili_04012026_(1).jpg',
    artist:'Timmy96', license:'CC0', terms:'https://creativecommons.org/publicdomain/zero/1.0/'
  }
};

async function query(host, params, signal) {
  const url=new URL('https://'+host+'/w/api.php');
  url.search=new URLSearchParams({format:'json',origin:'*',...params});
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Photo lookup unavailable');
  return response.json();
}

async function lookup(player,year) {
  const signal=globalThis.AbortSignal?.timeout?.(4500);
  const title=player.fullName || player.name;
  const result=await query('en.wikipedia.org',{action:'query',titles:title,redirects:1,prop:'pageprops',ppprop:'wikibase_item'},signal);
  const item=Object.values(result.query?.pages || {})[0]?.pageprops?.wikibase_item;
  if(!item)return null;
  const entity=await query('www.wikidata.org',{action:'wbgetentities',ids:item,props:'claims'},signal);
  const claims=entity.entities?.[item]?.claims || {};
  const values=prop=>(claims[prop] || []).map(c=>c.mainsnak.datavalue?.value);
  const birth=Number(values('P569')[0]?.time?.slice(1,5));
  if(!values('P106').some(v=>v?.id==='Q937857') || !birth || ![0,1].includes(year-birth-player.age))return null;
  const file=values('P18')[0];
  if(!file)return null;
  const info=await query('commons.wikimedia.org',{action:'query',titles:'File:'+file,prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:250,
    iiextmetadatafilter:'LicenseShortName|LicenseUrl|Artist|Attribution|Restrictions'},signal);
  const image=Object.values(info.query?.pages || {})[0]?.imageinfo?.[0], meta=image?.extmetadata;
  const license=meta?.LicenseShortName?.value, terms=meta?.LicenseUrl?.value?.replace(/^http:/,'https:');
  if (!image?.thumburl || !/^(CC0|CC BY(?:-SA)? [\d.]+)$/i.test(license) || !terms?.startsWith('https://creativecommons.org/'))return null;
  // Extract credit as text. Third-party markup is never inserted into the page.
  const credit=meta.Attribution?.value || meta.Artist?.value;
  const artist=credit && new DOMParser().parseFromString(credit,'text/html').body.textContent.trim();
  if(!artist)return null;
  return {src:image.thumburl,page:image.descriptionurl,artist,license,terms};
}

export async function loadMediaPortrait(container,player,year,archive) {
  if(!player || player.youth)return;
  const photoFile=archive?.[player.id];
  const bundled=local[player.id] || (photoFile && {src:archiveImage(photoFile),page:photoCredits(photoFile),artist:'Photo credit'});
  const identity=[year,player.id,player.fullName].join('|');
  if(!cache.has(identity))cache.set(identity,bundled || (player.id>0 && lookup(player,year).catch(()=>null)));
  const photo=await cache.get(identity);
  if(!photo)return;
  const image=h('img',{alt:player.name,decoding:'async',referrerPolicy:'no-referrer'});
  image.onload=()=>{
    container.dataset.playerPhoto='ready';
    container.querySelector('.portrait').replaceChildren(image);
    container.append(h('span.photo-credit',h('a',{href:photo.page,target:'_blank',rel:'noopener'},photo.artist),
      photo.terms ? [' · ',h('a',{href:photo.terms,target:'_blank',rel:'noopener'},photo.license)] : null));
  };
  image.onerror=()=>{container.dataset.playerPhoto='unavailable';};
  image.src=photo.src;
}

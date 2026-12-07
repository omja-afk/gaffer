import { h } from '../../core/dom.js';
import { fixtureFacts, dailyWeather, weatherLabel } from '../../game/matchfacts.js';
import { clubProfile } from '../../game/clubdata.js';

const source = r => h('a.tiny',{href:r.url,target:'_blank',rel:'noopener noreferrer'},r.source+' match report');
const crowd = value => value.toLocaleString('en-GB');
export function venueBand(g,f) {
  const home=g.data.clubById.get(f.home ?? f.homeId);
  const {date,venue,exact,reference,daily,coords}=fixtureFacts(g,f);
  const profile=!f.neutral && clubProfile(g,home);
  const details=[];
  if (exact?.kickoff) details.push(h('span','Kick-off · '+exact.kickoff+' UTC'));
  if (exact?.weather || Number.isFinite(exact?.temperature)) {
    details.push(h('span', 'Reported weather · '+[exact.weather,Number.isFinite(exact.temperature) ? exact.temperature+' °C' : ''].filter(Boolean).join(' · ')));
  }
  if (exact?.attendance != null) details.push(h('span','Reported attendance · '+crowd(exact.attendance)));
  if (details.length) details.push(h('span.tiny',date+' · ',source(exact)));
  if (!exact?.weather && !Number.isFinite(exact?.temperature)) {
    const where=venue?.[1] || 'Venue area';
    const weather=(row,label) => [where+' · '+label+' · '+weatherLabel(row[0])+' · '+row[1]+' to '+row[2]+' °C · ',
      h('a.tiny',{href:'https://open-meteo.com/',target:'_blank',rel:'noopener noreferrer'},'Open-Meteo')];
    if (daily) details.push(h('span',weather(daily,'Daily reanalysis')));
    else if (coords) {
      const slot=h('span',{hidden:true});
      details.push(slot);
      dailyWeather(date,coords).then(data => { if (data) {slot.replaceChildren(...weather(data.values,data.label));slot.hidden=false;} });
    }
  }
  if (exact?.attendance == null && reference) {
    const opp=g.data.clubById.get(reference.away);
    details.push(h('span.tiny','Previous recorded crowd · '+crowd(reference.attendance)+' vs '+opp.name+' · '+reference.date+' · ',source(reference)));
  }
  const sameGround=profile && (!venue || venue[0]===profile[0]);
  return h('div.fixture-venue',h('div.venue-band',venueImage(venue?.[0] || profile?.[0],g.data.id),h('b',venue?.[0] || profile?.[0] || (home.name+' · home ground')),
    h('span',[venue?.[1] || (profile && profile[1]),sameGround ? crowd(profile[2])+' seats' : ''].filter(Boolean).join(' · ')),
    f.neutral ? h('span','Neutral venue') : null),
    details.length ? h('div.fixture-observations',details) : null);
}

export function venueImage(name,edition) {
  if (name!=='Anfield' || edition==='fifa18') return null;
  return h('figure.ground-photo',h('img',{src:new URL('../../../assets/anfield.jpg',import.meta.url).href,alt:'Anfield viewed from the Main Stand in 2019',loading:'lazy'}),
    h('figcaption',h('a',{href:'https://commons.wikimedia.org/wiki/File:Anfield_stadium_(Liverpool)_panorama_view_from_main_stand.jpg',target:'_blank',rel:'noopener'},'Yurificacion · 2019'),' · ',
      h('a',{href:'https://creativecommons.org/licenses/by-sa/4.0/',target:'_blank',rel:'noopener'},'CC BY-SA 4.0')));
}

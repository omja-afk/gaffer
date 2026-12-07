import { clubProfile } from './clubdata.js';
// Match observations are keyed by competition, home, away and civil date.
// A previous crowd is always labelled and never becomes this fixture's gate.
const uefaPaths = {champions:'uefachampionsleague',europa:'uefaeuropaleague',conference:'uefaconferenceleague'};
const isoDate = (year,day) => new Date(Date.UTC(year,6,1+day)).toISOString().slice(0,10);
const key = (comp,date,home,away) => [comp,date,home,away].join('/');
const comparison = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const indexed = new WeakMap();

function archive(data) {
  if (indexed.has(data)) return indexed.get(data);
  const fixtures=new Map(), byHome=new Map();
  function add(comp,date,home,away,fact) {
    const report={...fact,date,home,away};
    fixtures.set(key(comp,date,home,away),report);
    if (report.attendance != null) {
      if (!byHome.has(home)) byHome.set(home,[]);
      byHome.get(home).push(report);
    }
  }
  for (const [comp,field] of Object.entries(data.europe.competitions)) for (const group of [...field.rounds,data.europe.qualifying?.fixtures?.[comp] || []]) {
    for (const [date,home,away,id,venueId] of group) {
      const venue=data.europe.venues[venueId];
      const [attendance,weather,temperature]=data.europe.reports[id] || [];
      add(comp,date,home,away,{venue,venueId,attendance,weather,temperature,kickoff:data.europe.kickoffs?.[id],shirts:data.europe.matchKits?.[id],source:'UEFA',url:'https://www.uefa.com/'+uefaPaths[comp]+'/match/'+id+'/'});
    }
  }
  const domestic=data.europe.premierLeague;
  for (const [date,home,away,id,venueId,attendance] of domestic?.fixtures || []) {
    add('league',date,home,away,{venue:domestic.venues[venueId],kickoff:domestic.kickoffs?.[id],shirts:domestic.matchKits?.[id],attendance,source:'ESPN',url:'https://www.espn.com/soccer/match/_/gameId/'+id});
  }
  for (const reports of byHome.values()) reports.sort((a,b) => b.date.localeCompare(a.date));
  const out={fixtures,byHome}; indexed.set(data,out); return out;
}

export function fixtureFacts(g,fixture) {
  const data=g.data, home=fixture.home ?? fixture.homeId, away=fixture.away ?? fixture.awayId;
  const year=fixture.season ? Number(fixture.season.slice(0,4)) : g.startYear;
  const date=isoDate(year,fixture.day ?? g.day);
  const {fixtures,byHome}=archive(data);
  const exact=fixtures.get(key(fixture.cup || fixture.type,date,home,away));
  if (fixture.neutral) return {date,venue:[fixture.finalGround || (year===g.startYear && g.save.cups[fixture.cup]?.finalGround) || 'Neutral final venue'],exact:null};
  const byClub=data.europe.venues[data.europe.teams[home]?.venue];
  // Clubs can play European matches in another city. Only reuse a ground for
  // a domestic fixture when the domestic archive independently identifies it.
  const domestic=data.europe.premierLeague;
  const domesticGame=domestic?.fixtures.find(row => row[1]===home);
  const domesticGround=domesticGame && domestic.venues[domesticGame[4]];
  const profile=clubProfile(g,data.clubById.get(home));
  const ground=fixture.cup && fixture.cup!=='domestic' ? byClub : (domesticGround || (profile ? profile.slice(0,2) : null));
  const venue=exact?.venue || ground;
  const reference=venue && (byHome.get(home) || []).find(r => r.date<date &&
    comparison(r.venue?.[0])===comparison(venue[0]));
  const city=domestic?.weather?.[venue?.[1]];
  const dayIndex=city ? Math.round((Date.parse(date)-Date.parse(city.start))/86400000) : -1;
  const daily=city?.days[dayIndex];
  const coords=venue?.length>=4 && venue.slice(2,4).every(Number.isFinite) ? venue.slice(2,4) : city?.coords;
  return {date,venue,exact,reference,daily,coords};
}

export const honourSources = {
  facup:['FA Cup','https://rsssf.org/tablese/engcuphist.html'],
  ger:['Bundesliga since 1963','https://rsssf.org/tablesd/duitchamp.html'],
  fra:['French professional league','https://rsssf.org/tablesf/franchamp.html'],
  ned:['Eredivisie since 1956','https://rsssf.org/tablesn/nedchamp.html'],
  por:['Portuguese league','https://rsssf.org/tablesp/portchamp.html'],
  sco:['Scottish top flight','https://rsssf.org/tabless/scotchamp.html'],
  eng:['English top flight','https://rsssf.org/tablese/engchamp.html'],
  esp:['Spanish top flight','https://rsssf.org/tabless/spanchamp.html'],
  ita:['Italian top flight','https://rsssf.org/tablesi/italchamp.html'],
  uefachampionsleague:['European Cup / Champions League','https://www.uefa.com/uefachampionsleague/history/winners/'],
  uefaeuropaleague:['UEFA Cup / Europa League','https://www.uefa.com/uefaeuropaleague/history/winners/'],
  uefaconferenceleague:['Conference League','https://www.uefa.com/uefaconferenceleague/history/winners/'],
};

const weatherCache = new Map();
export function weatherLabel(code) {
  if (code===0) return 'Clear';
  if (code<=3) return ['','Mainly clear','Partly cloudy','Overcast'][code];
  if (code<=48) return 'Fog';
  if (code<=57) return 'Drizzle';
  if (code<=67) return 'Rain';
  if (code<=77) return 'Snow';
  if (code<=82) return 'Rain showers';
  if (code<=86) return 'Snow showers';
  return 'Thunderstorms';
}

export async function dailyWeather(date,coords,now=Date.now()) {
  if (!coords || coords.length!==2 || !coords.every(Number.isFinite)) return null;
  const delta=Math.round((Date.parse(date)-Date.parse(new Date(now).toISOString().slice(0,10)))/86400000);
  if (delta>6 || delta < -30000) return null;
  const forecast=delta > -6;
  const host=forecast ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive';
  const params=new URLSearchParams({latitude:coords[0],longitude:coords[1],start_date:date,end_date:date,
    daily:'weather_code,temperature_2m_min,temperature_2m_max',timezone:'auto'});
  const url=host+'?'+params;
  if (weatherCache.get(url)?.until>now) return weatherCache.get(url).promise;
  const promise=fetch(url,{signal:globalThis.AbortSignal?.timeout?.(6000)}).then(async response => {
    if (!response.ok) return null;
    const {daily}=await response.json();
    if (daily?.time?.[0]!==date) return null;
    const values=[daily.weather_code?.[0],daily.temperature_2m_min?.[0],daily.temperature_2m_max?.[0]];
    return values.every(Number.isFinite) ? {values,label:forecast ? (delta<0?'Recent model estimate':'Forecast') : 'Weather reanalysis'} : null;
  }).catch(()=>null);
  if (weatherCache.size>=80) weatherCache.delete(weatherCache.keys().next().value);
  weatherCache.set(url,{promise,until:now+3600000});
  return promise;
}

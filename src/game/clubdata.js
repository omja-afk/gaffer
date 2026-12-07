// Edition-specific reference data. Sources and snapshot dates are in FC27-NOTES §7.
const fields = {
  fc27: {
    Champions: 'AEK Athens|Arsenal|Aston Villa|Atlético de Madrid|FC Barcelona|FC Bayern München|FK Bodø/Glimt|Borussia Dortmund|Club Brugge|Como|Fenerbahçe|Feyenoord|Galatasaray|Lombardia FC|LASK|RB Leipzig|RC Lens|LOSC Lille|Liverpool|Manchester City|Man Utd|SSC Napoli|Paris SG|FC Porto|PSV|Real Betis|Real Madrid|AS Roma|Shakhtar Donetsk|Slavia Praha|Sporting CP|VfB Stuttgart|Viking FK|Villarreal CF',
    Europa: 'Crystal Palace|AFC Bournemouth|Sunderland|Milano FC|Juventus|Real Sociedad|Celta|TSG Hoffenheim|Leverkusen|OM|Stade Rennais FC|AZ|Celtic|GNK Dinamo Zagreb|OL|N.E.C. Nijmegen|Olympiacos FC|Sparta Praha|SK Sturm Graz|Union SG|RSC Anderlecht|SL Benfica|Beşiktaş|Ferencvárosi TC|Jagiellonia|Lech Poznań|Lillestrøm SK|RB Salzburg|Viktoria Plzeň',
    Conference: 'Brighton|Bergamo Calcio|Getafe CF|SC Freiburg|AS Monaco|SC Braga|Ajax|FC Twente|KAA Gent|STVV|Trabzonspor|Panathinaikos|AGF|F.C. København|FC Midtjylland|FC Nordsjælland|SK Brann|FC Lugano|FC Thun|Hearts|Mjällby AIF|Hajduk Split|Univ. Craiova',
  },
  fifa18: {
    // Group-stage entrants matched to the 2017/18 roster names.
    Champions: 'SL Benfica|Manchester United|FC Basel|CSKA Moscow|FC Bayern Munich|Paris Saint-Germain|RSC Anderlecht|Celtic|Chelsea|Atlético Madrid|Roma|Juventus|FC Barcelona|Olympiakos CFP|Sporting CP|Spartak Moscow|Sevilla FC|Liverpool|Shakhtar Donetsk|Manchester City|Napoli|Feyenoord|AS Monaco|FC Porto|Beşiktaş JK|RB Leipzig|Real Madrid CF|Borussia Dortmund|Tottenham Hotspur',
    Europa: 'Villarreal CF|BSC Young Boys|SC Braga|TSG 1899 Hoffenheim|İstanbul Başakşehir FK|Milan|FK Austria Wien|AEK Athens|Olympique Lyonnais|Everton|Atalanta|FC København|Lokomotiv Moscow|FC Lugano|Arsenal|1. FC Köln|FC Red Bull Salzburg|Olympique de Marseille|Vitória Guimarães|Atiker Konyaspor|Athletic Club de Bilbao|Hertha BSC Berlin|Östersunds FK|Lazio|OGC Nice|SV Zulte-Waregem|Vitesse|Zenit St. Petersburg|Real Sociedad|Rosenborg BK',
  },
};
export function continentalFields(data, leagueClubs, ranking) {
  let offset = 0;
  const out = [];
  for (const [name, field] of Object.entries(fields[data.id] || {})) {
    const names = new Set(field.split('|'));
    let ids = data.clubs.filter((c) => names.has(c.name)).map((c) => c.id);
    const berths = ids.filter((id) => leagueClubs.includes(id)).length;
    if (!berths) continue;
    if (ranking) {
      ids = ids.filter((id) => !leagueClubs.includes(id)).concat(ranking.slice(offset, offset + berths));
      offset += berths;
    }
    out.push({ name: name + ' League', id: name.toLowerCase(), ids });
  }
  return out;
}

// The Premier League's September 2026 stadium guide includes temporary capacity reductions.
const profiles = {
  'AFC Bournemouth': ['Vitality Stadium', 'Bournemouth', 12357],
  Arsenal: ['Emirates Stadium', 'London', 60704, '4 Premier League titles since 1992 · 14 FA Cups'],
  'Aston Villa': ['Villa Park', 'Birmingham', 36887],
  Brentford: ['Gtech Community Stadium', 'London', 17250],
  Brighton: ['American Express Stadium', 'Brighton and Hove', 32176],
  Chelsea: ['Stamford Bridge', 'London', 40044, '5 Premier League titles since 1992'],
  'Coventry City': ['Coventry Building Society Arena', 'Coventry', 32609, '1987 FA Cup winners'],
  'Crystal Palace': ['Selhurst Park', 'London', 25194, '2025 FA Cup winners'],
  Everton: ['Hill Dickinson Stadium', 'Liverpool', 52769],
  Fulham: ['Craven Cottage', 'London', 28107],
  'Hull City': ['MKM Stadium', 'Hull', 24983],
  Ipswich: ['Portman Road', 'Ipswich', 30294],
  'Leeds United': ['Elland Road', 'Leeds', 37633],
  'Man Utd': ['Old Trafford', 'Manchester', 74158, '13 Premier League titles since 1992 · 13 FA Cups'],
  'Manchester City': ['Etihad Stadium', 'Manchester', 61038, '8 Premier League titles since 1992 · 2026 FA Cup winners'],
  'Newcastle Utd': ['St James’ Park', 'Newcastle upon Tyne', 52729],
  "Nott'm Forest": ['City Ground', 'West Bridgford', 31212],
  Sunderland: ['Stadium of Light', 'Sunderland', 48095, '1973 FA Cup winners'],
  Liverpool: ['Anfield', 'Liverpool', 61276, '20 English league titles · 8 FA Cups · 6 European Cups'],
  Spurs: ['Tottenham Hotspur Stadium', 'London', 62850, '2 English league titles · 8 FA Cups · 3 UEFA Cup / Europa League titles'],
};
export function clubProfile(game, club) {
  return game.data.id === 'fc27' ? profiles[club?.name] : null;
}
const rivalries = [
  ['Spurs', 'Arsenal', 'North London derby'], ['Tottenham Hotspur', 'Arsenal', 'North London derby'],
  ['Liverpool', 'Everton', 'Merseyside derby'], ['Man Utd', 'Manchester City', 'Manchester derby'],
  ['Manchester United', 'Manchester City', 'Manchester derby'], ['FC Barcelona', 'Real Madrid', 'El Clásico'],
  ['FC Barcelona', 'Real Madrid CF', 'El Clásico'],
];
export function rivalry(home, away) {
  return rivalries.find(([a,b]) => (a === home && b === away) || (b === home && a === away))?.[2];
}

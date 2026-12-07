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

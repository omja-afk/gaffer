function toHsl(colour) {
  const c = String(colour || '').trim();
  const m = /hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(c);
  if (m) return { h: +m[1] % 360, s: +m[2], l: +m[3] };

  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (!hex) return null;
  const t = hex[1].length === 3 ? hex[1].split('').map((x) => x + x).join('') : hex[1];
  const n = parseInt(t, 16);
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  let hh = 0;
  if (d) {
    hh = mx === r ? ((g - b) / d + (g < b ? 6 : 0))
       : mx === g ? ((b - r) / d + 2)
       : ((r - g) / d + 4);
    hh *= 60;
  }
  return { h: hh, s: d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0, l: l * 100 };
}

/* Black text on a light shirt, white on a dark one. A club's own colour is the
   dot's fill, and the shirt number sitting on it has to stay readable. */
function inkOn(colour) {
  const c = toHsl(colour);
  return c && c.l > 58 ? '#10100f' : '#ffffff';
}

function clashes(a, b) {
  const x = toHsl(a), y = toHsl(b);
  if (!x || !y) return false;
  let d = Math.abs(x.h - y.h);
  if (d > 180) d = 360 - d;
  const lowSat = x.s < 14 && y.s < 14;
  return (lowSat || d < 42) && Math.abs(x.l - y.l) < 26;
}

// The season data can identify a shirt, a traditional club colour, or just a
// generated palette. Only the first two have any claim to club identity.
export function shirtOptions(club) {
  const reported = club?.shirts || {};
  const knownPalette = club?.colours?.length === 2 && !club.visitor && !club.colours[0].startsWith('hsl');
  const colours = knownPalette ? club.colours : ['#ecece5', '#24394f'];
  const name = reported.home ? 'Home shirt' : knownPalette ? 'Club colour' : 'Simulation strip';
  const options = [{ id: 'home', name, colour: reported.home?.[0] || colours[0] }];
  for (const id of ['away', 'third', 'alternate']) {
    if (reported[id]) options.push({ id, name: id[0].toUpperCase()+id.slice(1)+' shirt', colour: reported[id][0] });
  }
  if (options.length === 1) options.push({ id: 'change', name: 'Change colour', colour: colours[1] });
  return options;
}

export function kits(homeClub, awayClub, selection = {}, reported = {}) {
  const choices = { home: shirtOptions(homeClub), away: shirtOptions(awayClub) };
  const colours = {};
  for (const side of ['home', 'away']) {
    const selected = choices[side].find(option => option.id === selection?.[side]);
    colours[side] = selected?.colour || reported?.[side] || choices[side][0].colour;
  }

  let changed = null;
  if (clashes(colours.home, colours.away)) {
    changed = selection?.away && selection.away !== 'auto' && (!selection.home || selection.home === 'auto') ? 'home' : 'away';
    const other = colours[changed === 'home' ? 'away' : 'home'];
    colours[changed] = choices[changed].find(option => !clashes(other, option.colour))?.colour ||
      ((toHsl(other)?.l ?? 50) > 50 ? '#102034' : '#fff5ce');
  }
  const keeper = ['#8cdb45', '#d69bf5', '#23242b', '#ffffff'].find(c => !clashes(c, colours.home) && !clashes(c, colours.away));
  const side = kit => ({ kit, keeper, ink: inkOn(kit) });
  return { home: side(colours.home), away: side(colours.away), changed };
}

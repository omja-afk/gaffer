// Exercise the same edition and image lookups as Squad, Recruitment and saved careers.
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { archiveImage, loadEdition } from '../src/core/data.js';

import { flagImage, countryCode, divisionCountries } from '../src/core/flags.js';

const catalog = new URL('../assets/media/catalog/', import.meta.url);
globalThis.fetch = async url => ({ok:true, json:async () => JSON.parse(await readFile(new URL(url),'utf8'))});
const credits = new Map();
for (const file of await readdir(catalog)) {
  if (!/^credits-\w{2}\.json$/.test(file)) continue;
  for (const [key, item] of Object.entries(JSON.parse(await readFile(new URL(file,catalog),'utf8')))) {
    assert.ok(!credits.has(key), 'Duplicate credit ' + key);
    assert.ok(item.name && item.author && item.license, 'Missing attribution for ' + key);
    for (const url of [item.page,item.terms]) assert.match(url,/^https?:\/\//);
    credits.set(key,item);
  }
}
const checked = new Set();
async function artwork(key) {
  assert.ok(credits.has(key), 'Uncredited artwork ' + key);
  if (checked.has(key)) return;
  const image = await readFile(new URL(archiveImage(key)));
  assert.ok(image.length > 32 && image.toString('ascii',0,4) === 'RIFF' &&
    image.toString('ascii',8,12) === 'WEBP', 'Invalid image ' + key);
  assert.equal(image.readUInt32LE(4) + 8,image.length,'Truncated image ' + key);
  checked.add(key);
}
const countries = new Set(), flags = new Set();
const missing = [['Edition','Roster','Player ID','Player name','Club']];
const reportPath = process.argv[2];
for (const edition of ['fc27','fifa18']) {
  const data = await loadEdition(edition);
  const badges = JSON.parse(await readFile(new URL('../data/' + edition + '/media.json',import.meta.url))).clubs;
  assert.equal(Object.keys(badges).length, data.clubById.size, edition + ' is missing club artwork');
  for (const [id,key] of Object.entries(badges)) {
    assert.equal(data.clubById.get(id)?.crest,archiveImage(key),id);
    await artwork(key);
  }
  for (const [id,key] of Object.entries(data.photos)) {
    assert.ok(data.byId.has(Number(id)),edition + ' has no such player ' + id);
    await artwork(key);
  }
  for (const p of data.byId.values()) {
    if (p.nat) countries.add(p.nat);
    if (!data.photos[p.id] && reportPath) missing.push([edition, p.id < 0 ? 'European visitor' : 'Main',
      p.id, p.fullName || p.name, data.clubById.get(p.clubId)?.name || '']);
  }
  for (const l of data.leagues.filter(l => l.playable)) {
    if (['conmebollibertadores','conmebolsudamericana'].includes(l.id)) continue;
    assert.ok(divisionCountries[l.id], 'Missing country for division '+l.name);
    countries.add(divisionCountries[l.id]);
  }
  if (edition==='fc27') assert.match(credits.get(data.photos[277954])?.page || '', /Kenan_Y%C4%B1ld%C4%B1z/);
  for (const league of data.leagues) {
    const art=data.competitionArt.get(league.name);
    assert.ok(art,edition+' missing league logo: '+league.name);
    await artwork(art);
  }
  const european=['Champions League','Europa League'];
  if (edition==='fc27') european.push('Conference League');
  for (const name of european) await artwork(data.competitionArt.get(name));
  const nations=new Set(data.players.map(p=>p.nat).filter(Boolean));
  for (const nation of nations) {
    const art=data.associations[countryCode(nation)];
    assert.ok(art,'Missing national team emblem: '+nation);
    await artwork(art);
  }
  for (const art of Object.values(data.associations)) await artwork(art);
  assert.match(credits.get(data.associations[countryCode('England')]).name,/England National Team/i);
  assert.match(credits.get(data.associations[countryCode('Russia')]).name,/Russia National Team/i);
  console.log('League and European competition logos: '+data.competitionArt.size+' · national-team emblems: '+Object.keys(data.associations).length);
  const priority = data.clubs.filter(c => ['Premier League','English Premier League'].includes(c.league) || c.name === 'Leicester City');
  for (const club of priority) assert.ok(club.crest,club.name + ' lacks a crest');
  const foxes = priority.find(c => c.name === 'Leicester City');
  assert.equal(credits.get(badges[foxes.id]).name,'Leicester City');
  const keeperOrWinger = edition === 'fc27' ? 'T. Watson' : 'D. Iversen';
  const leicesterPlayer = data.byClub.get(foxes.id).find(p => p.name === keeperOrWinger);
  const photo = credits.get(data.photos[leicesterPlayer.id]);
  assert.match(photo.page, edition === 'fc27' ? /Tom_Watson_14032026/ : /39694714973/,
    edition + ' Leicester photograph must belong to the identified player');
  const groups = [data.players,priority.flatMap(c=>data.byClub.get(c.id)),data.byClub.get(foxes.id)];
  console.log(edition + ' · real roster photos, Premier League plus Leicester, Leicester only: ' +
    groups.map(group=>group.filter(p=>data.photos[p.id]).length + '/' + group.length).join(' · '));
  console.log('Playable club crests ' + data.clubs.filter(c=>c.crest).length + '/' + data.clubs.length +
    ' · all club crests ' + Object.keys(badges).length + '/' + data.clubById.size);
  const guests = [...data.byId.values()].filter(player => player.id < 0);
  console.log('European visitor photos ' + guests.filter(player => data.photos[player.id]).length + '/' + guests.length);
}
assert.equal(checked.size, credits.size, 'An entry in the artwork catalogue is unreachable');
console.log('Verified ' + checked.size + ' local images and their credits.');

for (const nation of countries) {
  const url = flagImage(nation);
  assert.ok(url, 'Missing nationality flag '+nation);
  if (flags.has(url)) continue;
  const file = await readFile(new URL(url));
  assert.equal(file.toString('ascii',8,12),'WEBP',nation);
  assert.equal(file.readUInt32LE(4)+8,file.length,nation);
  flags.add(url);
}
assert.match(flagImage('England'), /gb-eng\.webp$/);
console.log('Verified '+flags.size+' local flags across '+countries.size+' country names.');
if (reportPath) {
  const field = s => '"'+String(s).replaceAll('"','""')+'"';
  await writeFile(reportPath,missing.map(row=>row.map(field).join(',')).join('\r\n')+'\r\n');
  console.log('Listed '+(missing.length-1)+' player entries without a verified photograph.');
}

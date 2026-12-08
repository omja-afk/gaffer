const directory = document.querySelector('#archive-directory');
const query = directory.querySelector('input');
const results = directory.querySelector('ul');
const message = directory.querySelector('[role=status]');
const selected = new URLSearchParams(location.search).get('art');
let index;

function link(label, href) {
  const element = document.createElement('a');
  element.textContent = label;
  element.href = href;
  return element;
}

async function showCredit(key) {
  const prefix = key.split('/').pop().slice(-2).padStart(2, '0');
  if (!/^[a-zA-Z0-9/_-]+$/.test(key)) return;
  const response = await fetch('./catalog/credits-' + prefix + '.json');
  if (!response.ok) throw Error('Missing credit');
  const credit = (await response.json())[key];
  if (!credit) throw Error('Missing credit');
  if (query.value.trim()) return;
  const row = document.createElement('li');
  const image = document.createElement('img');
  image.src = './archive/' + key + '.webp';
  image.alt = credit.name;
  image.width = 68;
  image.height = 68;
  const detail = document.createElement('small');
  detail.append(credit.author + ' · ', link(credit.license, credit.terms));
  const body = document.createElement('div');
  body.append(link(credit.name, credit.page), detail);
  row.className = 'work';
  row.append(image, body);
  results.replaceChildren(row);
  message.textContent = '';
}

function searchName(value) {
  return value.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").trim();
}

async function search() {
  const value = searchName(query.value);
  if (value.length < 2) {
    results.replaceChildren();
    message.textContent = 'Enter at least two letters.';
    return;
  }
  try {
    index ??= fetch('./catalog/directory.json').then(response => {
      if (!response.ok) throw Error('Missing directory');
      return response.json();
    }).catch(error => { index = undefined; throw error; });
    const rows = await index;
    if (searchName(query.value) !== value) return;
    const distinct = new Map();
    for (const [name, key] of rows) {
      if (searchName(name).includes(value) && !distinct.has(key)) distinct.set(key, name);
    }
    const matches = Array.from(distinct, ([key, name]) => [name, key]);
    results.replaceChildren(...matches.slice(0, 50).map(([name, key]) => {
      const li = document.createElement('li');
      li.append(link(name, '?art=' + encodeURIComponent(key) + '#archive-directory'));
      return li;
    }));
    message.textContent = matches.length > 50 ? 'First 50 of ' + matches.length + ' matches.' :
      matches.length + (matches.length === 1 ? ' match.' : ' matches.');
  } catch {
    message.textContent = 'The credit directory could not load. Try searching again.';
  }
}

query.addEventListener('input', search);
if (selected) showCredit(selected).catch(() => { message.textContent = 'This artwork could not be found.'; });

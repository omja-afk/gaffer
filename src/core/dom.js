/* A very small DOM layer. No framework, no build step — the game ships as the
 * files you see, which is also why it can be served on a static host. */

/**
 * h('div.row', {onclick}, child, child)
 * Tag accepts CSS-ish shorthand: 'button.btn.pri', 'span#score'.
 */
export function h(tag, props, ...kids) {
  let type = 'div', id = null;
  const classes = [];
  const m = String(tag).match(/^([a-zA-Z0-9-]*)((?:[.#][^.#]+)*)$/);
  if (m) {
    if (m[1]) type = m[1];
    for (const tok of m[2].match(/[.#][^.#]+/g) || []) {
      if (tok[0] === '.') classes.push(tok.slice(1));
      else id = tok.slice(1);
    }
  } else {
    type = tag;
  }

  const el = document.createElement(type);
  if (id) el.id = id;
  if (classes.length) el.className = classes.join(' ');

  if (props && (typeof props !== 'object' || props.nodeType || Array.isArray(props))) {
    kids.unshift(props);
    props = null;
  }

  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class' || k === 'className') {
      el.className = (el.className ? el.className + ' ' : '') + v;
    } else if (k === 'style' && typeof v === 'object') {
      for (const [property,value] of Object.entries(v)) {
        if (property.startsWith('--')) el.style.setProperty(property,value);
        else el.style[property]=value;
      }
    } else if (k === 'dataset') {
      Object.assign(el.dataset, v);
    } else if (k === 'html') {
      el.innerHTML = v;
    } else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2), v);
    } else if (k in el && k !== 'list' && typeof v !== 'object') {
      try { el[k] = v; } catch { el.setAttribute(k, v); }
    } else {
      el.setAttribute(k, v);
    }
  }

  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false || k === true) continue;
    if (Array.isArray(k)) append(el, k);
    else if (k.nodeType) el.appendChild(k);
    else el.appendChild(document.createTextNode(String(k)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function mount(el, ...kids) {
  clear(el);
  append(el, kids);
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Inline SVG icon set — one path spec per name, drawn with currentColor. */
const ICONS = {
  home: 'M3 10.2 12 3l9 7.2V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  squad: 'M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 20v-2a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8',
  tactics: 'M4 4h16v16H4zM4 12h16M12 4v16M8 8h8v8H8z',
  table: 'M3 5h18M3 12h18M3 19h18M8 5v14',
  calendar: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M8 2v4M16 2v4',
  transfer: 'M7 16H3m0 0 3-3m-3 3 3 3M17 8h4m0 0-3-3m3 3-3 3M14 4h7M3 20h7',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  mail: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6 9-6',
  finance: 'M12 2v20M17 6H9.5a3.5 3.5 0 1 0 0 7h5a3.5 3.5 0 1 1 0 7H6',
  train: 'M6 4v16M18 4v16M6 9h12M6 15h12M2 8v8M22 8v8',
  board: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  cog: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  play: 'M6 3l14 9-14 9z',
  sound: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  mute: 'M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6',
  next: 'M5 12h14M13 5l7 7-7 7',
  ball: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7l4.7 3.4-1.8 5.6H9.1l-1.8-5.6z',
  card: 'M6 3h9a2 2 0 0 1 2 2v16H8a2 2 0 0 1-2-2z',
  swap: 'M16 3h5v5M21 3l-7 7M8 21H3v-5M3 21l7-7',
  injury: 'M12 2v20M2 12h20',
  whistle: 'M3 12a6 6 0 1 0 12 0 6 6 0 0 0-12 0zM15 10h7M9 12h.01',
  trophy: 'M8 21h8M12 17v4M6 4h12v5a6 6 0 0 1-12 0zM6 6H3v2a3 3 0 0 0 3 3M18 6h3v2a3 3 0 0 1-3 3',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  close: 'M18 6 6 18M6 6l12 12',
  star: 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z',
  chart: 'M3 3v18h18M7 15l4-5 3 3 5-7',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6',
  cloud: 'M17.5 19a4.5 4.5 0 0 0 .4-9A6.5 6.5 0 0 0 5.3 11 4 4 0 0 0 6 19zM12 12v6M9 15l3-3 3 3',
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
};

export function icon(name, size = 18) {
  const d = ICONS[name] || ICONS.doc;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  // Always size it. An SVG with no intrinsic size stretches to fill a flex parent,
  // which turns a 16px glyph into a full-width arrow.
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.style.flex = 'none';
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
  return svg;
}

/** Hide an image that fails to load rather than showing a broken-image glyph. */
export function fallbackImg(img, onFail) {
  img.addEventListener('error', () => {
    img.style.display = 'none';
    if (onFail) onFail();
  }, { once: true });
  return img;
}

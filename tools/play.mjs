import { hostedProject } from '../src/core/cloud.js';

if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) throw Error('Local play runs on localhost only.');
window.__GAFFER_EDITION = new URLSearchParams(location.search).get('edition') === 'fifa18' ? 'fifa18' : 'fc27';

const session = JSON.stringify({ accessToken: 'local', refreshToken: 'local', userId: 'local',
  email: 'local@localhost', expiresAt: Date.now() + 864e5 });
const memory = new Map([['gaffer.cloud.session', session]]);
Object.defineProperty(window, 'sessionStorage', { value: {
  getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k),
} });

// A stand-in for the saves table and the account's preferences, kept in memory.
const rows = new Map();
let metadata = {};
const realFetch = window.fetch.bind(window);
window.fetch = async (url, opts = {}) => {
  const u = new URL(url, location.href);
  if (u.origin !== hostedProject.url) return realFetch(url, opts);
  const method = (opts.method || 'GET').toUpperCase();
  if (u.pathname.endsWith('/auth/v1/user')) {
    if (method === 'PUT') metadata = { ...metadata, ...JSON.parse(opts.body).data };
    return Response.json({ id: 'local', email: 'local@localhost', user_metadata: metadata });
  }
  if (!u.pathname.endsWith('/gaffer_saves')) return Response.json({});
  const id = u.searchParams.get('id')?.slice(3);
  if (method === 'GET') return Response.json(id ? [rows.get(id)].filter(Boolean) : [...rows.values()]);
  if (method === 'DELETE') { rows.delete(id); return new Response(null, { status: 204 }); }
  const row = JSON.parse(opts.body);
  rows.set(row.id, row);
  return Response.json([{ updated_at: row.updated_at }]);
};

await import('../src/main.js');

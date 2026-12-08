/* Exercises src/core/cloud.js against a stand-in Supabase project.
 *
 * Nothing here talks to the network: a fake fetch implements the handful of
 * PostgREST and GoTrue endpoints the client uses, including the failure modes
 * that matter (expired token, 401 mid-request, missing table, wrong password).
 * The point is that the sign-in → upload → download path and its retries are
 * checked without needing anybody's credentials.
 *
 *   node tools/cloud_check.mjs
 */

/* ------------------------------------------------------------- browser-ish */

import { createHash } from 'node:crypto';

const store = new Map();
const tabState = new Map();
globalThis.sessionStorage = {
  getItem: key => tabState.get(key) ?? null,
  setItem: (key, value) => tabState.set(key, value),
  removeItem: key => tabState.delete(key),
};
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

/* ------------------------------------------------------------- fake server */

const PROJECT = 'https://demo.supabase.co';
const ANON = 'anon-key-123';

const server = {
  users: new Map(),            // email -> {id, password, confirmed}
  rows: new Map(),             // `${userId}:${id}` -> row
  tokens: new Map(),           // access token -> {userId, dead}
  refresh: new Map(),          // refresh token -> userId
  requireConfirm: false,
  tableMissing: false,
  nextAccessFails: 0,          // make the next N REST calls answer 401
  calls: [],
};

let seq = 0;
const mint = (userId) => {
  const access = `at_${++seq}`;
  const refresh = `rt_${++seq}`;
  server.tokens.set(access, { userId });
  server.refresh.set(refresh, userId);
  return { access, refresh };
};

const json = (status, obj) => new Response(JSON.stringify(obj),
  { status, headers: { 'Content-Type': 'application/json' } });

globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const path = u.pathname;
  const body = opts.body ? JSON.parse(opts.body) : null;
  server.calls.push({ path, search: u.search, method: opts.method || 'GET', opts });

  if (!u.href.startsWith(PROJECT)) return json(404, { message: 'no project here' });
  if (opts.headers?.apikey !== ANON) return json(401, { message: 'bad anon key' });

  /* ---- auth ---- */
  if (path === '/auth/v1/settings') return json(200, { external: { google: server.googleEnabled } });
  if (path === '/auth/v1/signup') {
    if (server.users.has(body.email)) {
      return json(422, { msg: 'User already registered' });
    }
    const id = `user_${server.users.size + 1}`;
    server.users.set(body.email, { id, password: body.password, confirmed: !server.requireConfirm });
    if (server.requireConfirm) return json(200, { id, email: body.email });
    const t = mint(id);
    return json(200, { access_token: t.access, refresh_token: t.refresh, expires_in: 3600,
                       user: { id, email: body.email } });
  }

  if (path === '/auth/v1/token') {
    const grant = u.searchParams.get('grant_type');
    if (grant === 'pkce') {
      const hash = createHash('sha256').update(body.code_verifier).digest('base64url');
      if (!server.challenge || hash !== server.challenge || body.auth_code !== 'one-time-code') {
        return json(400, { message: 'Invalid authorization code or verifier' });
      }
      server.challenge = null;
      const t = mint('google_user');
      return json(200, { access_token: t.access, refresh_token: t.refresh,
        user: { id: 'google_user', email: 'player@example.com' } });
    }
    if (grant === 'password') {
      const user = server.users.get(body.email);
      if (!user || user.password !== body.password) {
        return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
      }
      if (!user.confirmed) return json(400, { error_description: 'Email not confirmed' });
      const t = mint(user.id);
      return json(200, { access_token: t.access, refresh_token: t.refresh, expires_in: 3600,
                         user: { id: user.id, email: body.email } });
    }
    if (grant === 'refresh_token') {
      const userId = server.refresh.get(body.refresh_token);
      if (!userId) return json(400, { error_description: 'Invalid Refresh Token' });
      server.refresh.delete(body.refresh_token);          // single use, as upstream
      const t = mint(userId);
      // Deliberately omit `user`, which is how a refresh often comes back.
      return json(200, { access_token: t.access, refresh_token: t.refresh, expires_in: 3600 });
    }
    return json(400, { message: 'bad grant' });
  }

  if (path === '/auth/v1/user' && opts.method === 'PUT') {
    const token = opts.headers.Authorization?.slice(7);
    const userId = server.tokens.get(token)?.userId;
    const user = [...server.users.values()].find(row => row.id === userId);
    if (!user) return json(401, { message: 'Invalid token' });
    user.password = body.password;
    return json(200, { id: userId });
  }
  if (path === '/auth/v1/logout') return new Response(null, { status: 204 });
  if (path === '/auth/v1/recover') return json(200, {});

  /* ---- rest ---- */
  if (path.startsWith('/rest/v1/')) {
    const table = path.slice('/rest/v1/'.length);
    const auth = (opts.headers?.Authorization || '').replace('Bearer ', '');
    const tok = server.tokens.get(auth);

    if (server.nextAccessFails > 0) {
      server.nextAccessFails--;
      return json(401, { message: 'JWT expired' });
    }
    if (!tok) return json(401, { message: 'invalid claim: missing sub claim' });
    if (server.tableMissing) {
      return json(404, { message: `relation "public.${table}" does not exist` });
    }
    if (table !== 'gaffer_saves') return json(404, { message: 'unknown table' });

    const mine = [...server.rows.values()].filter((r) => r.user_id === tok.userId);

    if ((opts.method || 'GET') === 'GET') {
      const idEq = u.searchParams.get('id');
      let rows = mine;
      if (idEq) rows = rows.filter((r) => r.id === idEq.replace('eq.', ''));
      rows = rows.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      const sel = (u.searchParams.get('select') || '*').split(',');
      return json(200, rows.map((r) => (sel[0] === '*' ? r
        : Object.fromEntries(sel.map((k) => [k, r[k]])))));
    }

    if (opts.method === 'POST') {
      if (!u.searchParams.has('on_conflict')) {
        return json(400, { message: 'upsert without on_conflict would duplicate' });
      }
      if (!/merge-duplicates/.test(opts.headers?.Prefer || '')) {
        return json(409, { message: 'duplicate key value violates unique constraint' });
      }
      for (const r of body) {
        if (r.user_id !== tok.userId) {
          return json(403, { message: 'new row violates row-level security policy' });
        }
        server.rows.set(`${r.user_id}:${r.id}`, { ...r });
      }
      return new Response(null, { status: 201 });
    }

    if (opts.method === 'DELETE') {
      const id = (u.searchParams.get('id') || '').replace('eq.', '');
      server.rows.delete(`${tok.userId}:${id}`);
      return new Response(null, { status: 204 });
    }
  }

  return json(404, { message: 'not found' });
};

/* ------------------------------------------------------------------ harness */

globalThis.window = {location:{href:'https://omja-afk.github.io/gaffer/fifa18/?resume=test'}};
const cloud = await import('../src/core/cloud.js');

let failures = 0;
let checks = 0;
function ok(label, cond, detail = '') {
  checks++;
  if (cond) {
    console.log(`  ok   ${label}${detail ? `  ${detail}` : ''}`);
  } else {
    failures++;
    console.log(`  FAIL ${label}${detail ? `  ${detail}` : ''}`);
  }
}
async function throws(label, fn, match) {
  try {
    await fn();
    ok(label, false, '(no error raised)');
  } catch (err) {
    const msg = String(err.message || err);
    ok(label, match.test(msg), `→ "${msg}"`);
  }
}

const section = (t) => console.log(`\n${t}`);

/* A save shaped like the real thing: deep, repetitive, a few hundred KB. */
function fakeSave(id = 'sv_test') {
  const players = {};
  for (let i = 1; i <= 2400; i++) {
    players[i] = {
      id: i, clubId: 1 + (i % 60), ovr: 55 + (i % 40), pot: 60 + (i % 35),
      fitness: 0.9, morale: 0.7, xp: i * 0.001, form: [6.4, 7.1, 6.8],
      contract: { years: 1 + (i % 5), wage: 1000 * (i % 90) },
    };
  }
  return {
    id, edition: 'fc27', day: 212, difficulty: 'normal',
    manager: { name: 'A. Jha', clubId: 9, record: { w: 14, d: 5, l: 3 } },
    table: {}, players, rosters: {}, inbox: [], trophies: [],
  };
}

/* ---------------------------------------------------------------- the run */

section('configuration');
await throws('a dashboard URL is rejected',
  async () => cloud.setCloudConfig('https://supabase.com/dashboard/project/abc', ANON),
  /dashboard/i);
await throws('a URL with no key is rejected',
  async () => cloud.setCloudConfig(PROJECT, '   '), /anon key/i);
await throws('nonsense is rejected',
  async () => cloud.setCloudConfig('not a url at all', ANON), /does not look like a URL/i);
ok('fresh browser connects to GAFFER with the public project key', cloud.cloudConfig().url === 'https://xztmgvpbumollxjvfbjl.supabase.co' && cloud.cloudConfig().anonKey.startsWith('sb_publishable_'));

cloud.setCloudConfig(`${PROJECT}/`, ANON);
ok('trailing slash trimmed', cloud.cloudConfig().url === PROJECT, cloud.cloudConfig().url);
ok('bare host gets https', (() => {
  cloud.setCloudConfig('demo.supabase.co', ANON);
  return cloud.cloudConfig().url === PROJECT;
})());

section('sign-up and sign-in');
server.requireConfirm = true;
const up = await cloud.signUp('me@example.com', 'hunter2hunter2');
ok('unconfirmed sign-up reports it rather than faking a session', up.confirmed === false);
ok('and leaves us signed out', !cloud.signedIn());
await throws('signing in before confirming says so',
  () => cloud.signIn('me@example.com', 'hunter2hunter2'), /not confirmed/i);

ok('confirmation returns to the selected edition', new URLSearchParams(server.calls.find(c=>c.path==='/auth/v1/signup').search).get('redirect_to') === 'https://omja-afk.github.io/gaffer/fifa18/');
server.users.get('me@example.com').confirmed = true;
await throws('a wrong password is reported plainly',
  () => cloud.signIn('me@example.com', 'nope'), /Wrong email or password/);
await cloud.signIn('me@example.com', 'hunter2hunter2');
ok('signed in', cloud.signedIn() && cloud.accountEmail() === 'me@example.com');
ok('session survives a reload', (() => {
  const raw = JSON.parse(localStorage.getItem('gaffer.cloud.session'));
  return !!raw.refreshToken && !!raw.userId;
})());

section('a missing table is diagnosed, not shrugged at');
server.tableMissing = true;
await throws('testConnection names the schema file', () => cloud.testConnection(),
  /schema\.sql/);
server.tableMissing = false;
ok('testConnection passes once the table is there', await cloud.testConnection());

section('upload and download');
const save = fakeSave();
const rawBytes = JSON.stringify(save).length;
const pushed = await cloud.pushSave(save, { club: 'Liverpool', season: '2026/27' });
ok('gzip was used', pushed.encoding === 'gzip');
ok('compression is worth having', pushed.bytes < rawBytes / 4,
  `${Math.round(rawBytes / 1024)} KB → ${Math.round(pushed.bytes / 1024)} KB`);

const rows = await cloud.listCloudSaves();
ok('the save is listed', rows.length === 1 && rows[0].id === 'sv_test');
ok('list carries the labels the UI shows',
  rows[0].club === 'Liverpool' && rows[0].season === '2026/27' && rows[0].day === 212);
ok('list does not drag the career down with it',
  !('data' in rows[0]), `fields: ${Object.keys(rows[0]).join(',')}`);

const back = await cloud.pullSave('sv_test');
ok('download round-trips the career exactly',
  JSON.stringify(back) === JSON.stringify(save));

save.day = 300;
await cloud.pushSave(save, { club: 'Liverpool', season: '2026/27' });
ok('a second upload replaces rather than duplicates', server.rows.size === 1);
ok('and the replacement is the newer career', (await cloud.pullSave('sv_test')).day === 300);

await throws('downloading something that is gone says so',
  () => cloud.pullSave('sv_missing'), /no longer in the cloud/i);

section('token refresh');
const beforeRefresh = JSON.parse(localStorage.getItem('gaffer.cloud.session')).accessToken;
// Age the session past the refresh threshold.
const aged = JSON.parse(localStorage.getItem('gaffer.cloud.session'));
aged.expiresAt = Date.now() + 5_000;
localStorage.setItem('gaffer.cloud.session', JSON.stringify(aged));


server.calls.length = 0;
const [a, b] = await Promise.all([cloud.listCloudSaves(), cloud.listCloudSaves()]);
const refreshCalls = server.calls.filter((c) => c.search.includes('refresh_token')).length;
ok('two parallel calls share one refresh', refreshCalls === 1, `refreshes: ${refreshCalls}`);
ok('both calls still succeeded', a.length === 1 && b.length === 1);
const afterRefresh = JSON.parse(localStorage.getItem('gaffer.cloud.session'));
ok('the access token actually rotated', afterRefresh.accessToken !== beforeRefresh);
ok('the user id survived a refresh that carried no user object',
  afterRefresh.userId === 'user_1', `userId: ${afterRefresh.userId}`);

section('a 401 mid-request is retried once');
server.nextAccessFails = 1;
server.calls.length = 0;
const afterRetry = await cloud.listCloudSaves();
ok('the request succeeded after refreshing', afterRetry.length === 1);
ok('it refreshed exactly once',
  server.calls.filter((c) => c.search.includes('refresh_token')).length === 1);

server.nextAccessFails = 5;
await throws('a persistent 401 surfaces instead of looping',
  () => cloud.listCloudSaves(), /refused|security|failed|expired/i);

section('delete and sign out');
server.nextAccessFails = 0;
await cloud.deleteCloudSave('sv_test');
ok('the row is gone', server.rows.size === 0);
ok('the list is empty', (await cloud.listCloudSaves()).length === 0);

await cloud.signOut();
ok('signed out locally', !cloud.signedIn());
await throws('and uploads now refuse', () => cloud.pushSave(fakeSave()), /Sign in/i);

section('each account only ever sees its own rows');
server.requireConfirm = false;
await cloud.signUp('other@example.com', 'another-password');
await cloud.pushSave(fakeSave('sv_other'), { club: 'Burnley', season: '2026/27' });
ok('the new account sees only its own save',
  (await cloud.listCloudSaves()).every((r) => r.id === 'sv_other'));
await cloud.signOut();
await cloud.signIn('me@example.com', 'hunter2hunter2');
ok('the first account does not see the second\'s',
  (await cloud.listCloudSaves()).length === 0);

section('password recovery');
await cloud.sendPasswordReset('me@example.com');
const recoveryCall = server.calls.at(-1);
ok('recovery email returns to the same edition', recoveryCall.path === '/auth/v1/recover'
  && new URLSearchParams(recoveryCall.search).get('redirect_to') === 'https://omja-afk.github.io/gaffer/fifa18/');
const recovery = 'header.' + btoa(JSON.stringify({iss: PROJECT + '/auth/v1'})) + '.signature';
server.tokens.set(recovery, { userId: 'user_1' });
await cloud.changeRecoveredPassword(recovery, 'updated-password');
await cloud.signOut();
await cloud.signIn('me@example.com', 'updated-password');
ok('a recovery token changes the password used at next login', cloud.signedIn());
const before = server.calls.length;
await throws('an incomplete recovery link is rejected', () => cloud.changeRecoveredPassword('broken', 'new'), /reset link/);
ok('no credential is sent for an unrecognized issuer', server.calls.length === before);
cloud.clearCloudConfig();
ok('switching back to GAFFER restores its hosted project and signs out', !cloud.signedIn()
  && cloud.cloudConfig().url === cloud.hostedProject.url);

section('Google sign-in and private saves in both editions');
cloud.setCloudConfig(PROJECT, ANON);
const location = window.location;
location.assign = href => { location.href = href; };
globalThis.history = { replaceState: (_, title, path) => { location.href = new URL(path, location.href).href; } };
await throws('an unconfigured Google provider keeps the player on GAFFER', () => cloud.startGoogleSignIn(), /not enabled/i);
server.googleEnabled = true;
for (const [edition, path] of [['fc27', '/gaffer/'], ['fifa18', '/gaffer/fifa18/']]) {
  const page = 'https://omja-afk.github.io' + path;
  const slot = 'google_' + edition;
  location.href = page + '?resume=local';
  await cloud.startGoogleSignIn(slot);
  const authorize = new URL(location.href);
  server.challenge = authorize.searchParams.get('code_challenge');
  ok(edition + ' requests Google through Supabase with a same-edition redirect', authorize.origin === PROJECT
    && authorize.pathname === '/auth/v1/authorize' && authorize.searchParams.get('provider') === 'google'
    && authorize.searchParams.get('redirect_to') === page && authorize.searchParams.get('code_challenge_method') === 's256');
  location.href = page + '?code=one-time-code';
  const result = await cloud.finishGoogleSignIn();
  ok(edition + ' verifies PKCE, removes the code and remembers the local career', result.careerId === slot
    && location.href === page && tabState.size === 0 && cloud.accountEmail() === 'player@example.com');
  const career = { ...fakeSave(slot), edition };
  await cloud.pushSave(career);
  ok(edition + ' can sync and restore the career with a Google session',
    JSON.stringify(await cloud.pullSave(slot)) === JSON.stringify(career));
  await cloud.signOut();
}
await cloud.startGoogleSignIn();
location.href = 'https://omja-afk.github.io/gaffer/fifa18/#error=access_denied';
await throws('cancelled consent clears the pending sign-in', () => cloud.finishGoogleSignIn(), /cancelled/);
ok('a cancellation leaves the player signed out', !cloud.signedIn() && !tabState.size);
location.href += '?code=unsolicited';
await throws('a callback without the initiating tab cannot sign in', () => cloud.finishGoogleSignIn(), /start Google sign-in again/i);

section('cloud restore when previous careers fill the browser');
store.clear();
window.__GAFFER_EDITION = 'fc27';
const contemporary = await import('../src/game/save.js?edition=fc27');
const old = fakeSave('older-slot');
old.manager.name = 'Ødegaard ⚽';
contemporary.writeSave(old, { club: 'Arsenal' });
const originalSet = localStorage.setItem;
const limit = [...store.values()].join('').length + 16;
localStorage.setItem = (key, value) => {
  const size = [...store].reduce((n, [k, v]) => n + (k === key ? 0 : v.length), value.length);
  if (size > limit) throw new DOMException('Full', 'QuotaExceededError');
  originalSet(key, value);
};
window.__GAFFER_EDITION = 'fifa18';
const classic = await import('../src/game/save.js?edition=fifa18');
const imported = { ...fakeSave('download'), edition: 'fifa18' };
classic.writeSave(imported, { club: 'Arsenal' });
ok('the downloaded classic career survives local reload', JSON.stringify(classic.loadSave('download')) === JSON.stringify(imported));
ok('the older contemporary career and metadata survive compaction', JSON.stringify(contemporary.loadSave(old.id)) === JSON.stringify(old)
  && contemporary.listSaves()[0].club === 'Arsenal');
localStorage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
await throws('a full store refuses an impossible write', () => classic.writeSave(fakeSave('impossible')), /Full/);
ok('the previously stored careers survive the failed write', classic.listSaves().length === 1
  && contemporary.loadSave(old.id).manager.name === old.manager.name);
localStorage.setItem = originalSet;

console.log(`\n${failures ? 'FAILED' : 'PASSED'} — ${checks - failures}/${checks} checks`);
process.exit(failures ? 1 : 0);

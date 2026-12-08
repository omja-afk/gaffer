/* Cloud saves on Supabase, over plain fetch.
 *
 * There is no Supabase JS SDK here on purpose: the whole game is served as raw
 * ES modules off GitHub Pages with no build step, and the three endpoints this
 * needs — sign in, refresh, and CRUD on one table — are a few lines each.
 *
 * The hosted game ships its publishable key. A saved custom project takes
 * precedence. Supabase Auth and the database's owner policy protect careers.
 *
 * A career is ~540 KB of JSON, so it goes up gzipped and base64'd — about a
 * tenth of that on the wire. Browsers without CompressionStream fall back to
 * plain JSON rather than losing the feature.
 */

const CFG_KEY = 'gaffer.cloud.config';
const SESSION_KEY = 'gaffer.cloud.session';
const GOOGLE_FLOW = 'gaffer.cloud.google';

/* ------------------------------------------------------------ configuration */

export const hostedProject = Object.freeze({
  url: 'https://xztmgvpbumollxjvfbjl.supabase.co',
  anonKey: 'sb_publishable_62EC8vNxTyoUbTA0sezTdQ_gyf61UZD',
});

export function cloudConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    if (raw && raw.url && raw.anonKey) return raw;
  } catch { /* corrupt entry behaves as "not configured" */ }
  return hostedProject;
}

export const isConfigured = () => !!cloudConfig();

/** Store the project the game talks to. Throws if the URL is not usable. */
export function setCloudConfig(url, anonKey) {
  const clean = normaliseUrl(url);
  const key = String(anonKey || '').trim();
  if (!key) throw new Error('Paste the project\'s anon key as well.');
  if (cloudConfig().url !== clean) dropSession();
  const config = { url: clean, anonKey: key };
  localStorage.setItem(CFG_KEY, JSON.stringify(config));
  return config;
}

export function clearCloudConfig() {
  localStorage.removeItem(CFG_KEY);
  localStorage.removeItem(SESSION_KEY);
}

function normaliseUrl(url) {
  let s = String(url || '').trim().replace(/\/+$/, '');
  if (!s) throw new Error('Paste your Supabase project URL.');
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    throw new Error('That does not look like a URL.');
  }
  if (parsed.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(parsed.hostname)) {
    throw new Error('The project URL must be https.');
  }
  // People paste the dashboard URL as often as the API one; the dashboard is a
  // different host entirely and would fail later with a confusing 404.
  if (/^supabase\.com$/i.test(parsed.hostname) || /^app\.supabase\./i.test(parsed.hostname)) {
    throw new Error('That is the dashboard URL. Use the Project URL from '
      + 'Settings → API — it ends in .supabase.co.');
  }
  return `${parsed.protocol}//${parsed.host}`;
}

/* ----------------------------------------------------------------- session */

/**
 * Read straight from storage every time rather than memoising. Supabase rotates
 * the refresh token on every use, so if the game is open in two tabs and one of
 * them refreshes, a cached session in the other is already invalid — it would
 * spend a dead token and log itself out. Storage is the one shared truth, and
 * parsing a few hundred bytes is nothing next to the requests this guards.
 */
export function session() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

export const signedIn = () => !!session()?.refreshToken;
export const accountEmail = () => session()?.email || null;

function putSession(body) {
  if (!body || !body.access_token) throw new Error('The server did not return a session.');
  const prev = session();
  const next = {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    // Trust our own clock over the server's expires_at: it only has to be
    // roughly right, and a skewed value here causes silent 401 loops.
    expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
    // A refresh response does not always carry the user object; losing the id
    // here would turn the next upload into a bogus "sign in first".
    userId: body.user?.id || prev?.userId || null,
    email: body.user?.email || prev?.email || null,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  return next;
}

function dropSession() {
  localStorage.removeItem(SESSION_KEY);
}

/* ------------------------------------------------------------------- auth */

async function authPost(path, body, headers = {}) {
  const cfg = requireConfig();
  const res = await fetch(`${cfg.url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const json = await readJson(res);
  if (!res.ok) throw Object.assign(new Error(authError(res.status, json)), { status: res.status });
  return json;
}

/**
 * Create an account. Projects with email confirmation on (the default) return
 * no session — the caller has to say so rather than pretend it worked.
 */
export async function signUp(email, password) {
  const json = await authPost(emailEndpoint('signup'), { email: trim(email), password });
  if (json.access_token) {
    putSession(json);
    return { confirmed: true };
  }
  return { confirmed: false, email: json.email || trim(email) };
}

export async function signIn(email, password) {
  const json = await authPost('token?grant_type=password',
    { email: trim(email), password });
  return putSession(json);
}

const returnPage = () => new URL('.', window.location.href).href;
const base64url = bytes => btoa(String.fromCharCode(...bytes))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Keep the PKCE verifier in the tab that initiated sign-in. Only its hash leaves for Google via Supabase. */
export async function startGoogleSignIn(careerId = null) {
  const cfg = cloudConfig();
  const settings = await fetch(cfg.url + '/auth/v1/settings', { headers: { apikey: cfg.anonKey } });
  if (!settings.ok) throw new Error('Could not connect to Google sign-in. Try again.');
  if (!(await settings.json()).external?.google) {
    throw new Error('Google sign-in is not enabled on this Supabase project yet.');
  }
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const page = returnPage();
  const authorize = new URL(cfg.url + '/auth/v1/authorize');
  authorize.search = new URLSearchParams({
    provider: 'google', redirect_to: page,
    code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: 's256',
  });
  sessionStorage.setItem(GOOGLE_FLOW, JSON.stringify({ verifier, project: cfg.url, page, careerId }));
  window.location.assign(authorize.href);
}

/** Consume the callback before the menu reads the session or resumes a local career. */
export async function finishGoogleSignIn() {
  const url = new URL(window.location.href);
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.slice(1));
  const error = query.get('error') || hash.get('error');
  const code = query.get('code');
  if (!code && !error) return null;
  const pending = sessionStorage.getItem(GOOGLE_FLOW);
  if (!code && !pending) return null; // Email confirmation and recovery have their own handler.
  for (const key of ['code', 'error', 'error_description', 'error_code']) query.delete(key);
  if (hash.has('error')) url.hash = '';
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  sessionStorage.removeItem(GOOGLE_FLOW);
  const flow = pending && JSON.parse(pending);
  if (!flow?.verifier || flow.project !== cloudConfig().url || flow.page !== returnPage()) {
    throw new Error('Start Google sign-in again in this tab.');
  }
  if (error) throw new Error(error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in failed. Try again.');
  const body = await authPost('token?grant_type=pkce', { auth_code: code, code_verifier: flow.verifier });
  if (!body?.user?.id || !body.refresh_token || cloudConfig().url !== flow.project) {
    throw new Error('Could not establish the Google session. Sign in again.');
  }
  putSession(body);
  return { careerId: flow.careerId };
}

export async function sendPasswordReset(email) {
  await authPost(emailEndpoint('recover'), { email: trim(email) });
}

function emailEndpoint(path) {
  return path + '?redirect_to=' + encodeURIComponent(returnPage());
}

export async function changeRecoveredPassword(token, password) {
  let issuer;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    issuer = JSON.parse(atob(payload)).iss;
  } catch { /* An incomplete link cannot identify the project that issued it. */ }
  const cfg = [hostedProject, cloudConfig()].find(project => issuer === project.url + '/auth/v1');
  if (!cfg) throw new Error('Open a new password reset link from your GAFFER project.');
  const response = await fetch(cfg.url + '/auth/v1/user', {
    method: 'PUT',
    headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (!response.ok) throw new Error(authError(response.status, await readJson(response)));
}

export async function signOut() {
  const s = session();
  if (s?.accessToken) {
    // Best effort: a revoked or expired token still means we are signed out here.
    try {
      await authPost('logout?scope=local', {}, { Authorization: `Bearer ${s.accessToken}` });
    } catch { /* ignore */ }
  }
  if (session()?.userId === s?.userId) dropSession();
}

let refreshing = null;

/** Returns a valid access token, refreshing if it is close to expiry. */
async function accessToken(force = false) {
  const s = session();
  if (!s) throw new Error('Sign in to use cloud saves.');
  if (!force && s.expiresAt - Date.now() > 60_000) return s.accessToken;
  if (!s.refreshToken) throw new Error('Your session expired. Sign in again.');

  // One refresh at a time: two parallel pushes would otherwise each spend the
  // refresh token, and the loser gets logged out.
  if (refreshing?.token !== s.refreshToken) {
    const pending = { token: s.refreshToken };
    pending.promise = authPost('token?grant_type=refresh_token', { refresh_token: s.refreshToken })
      .then((json) => {
        const latest = session();
        if (latest?.userId !== s.userId) throw new Error('The signed-in account changed.');
        return latest.refreshToken === s.refreshToken ? putSession(json).accessToken : latest.accessToken;
      })
      .catch((err) => {
        const latest = session();
        if (latest?.userId === s.userId && latest.refreshToken !== s.refreshToken) return latest.accessToken;
        if (latest?.refreshToken === s.refreshToken && [400, 401, 403].includes(err.status)) {
          dropSession();
          throw new Error('Your session expired. Sign in again.');
        }
        throw err;
      })
      .finally(() => { if (refreshing === pending) refreshing = null; });
    refreshing = pending;
  }
  return refreshing.promise;
}

/* ------------------------------------------------------------------- REST */

const TABLE = 'gaffer_saves';

async function rest(path, { method = 'GET', body, prefer, retry = true } = {}) {
  const cfg = requireConfig();
  const owner = session()?.userId;
  const token = await accessToken();
  const headers = {
    apikey: cfg.anonKey,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (res.status === 401 && retry) {
    // The token looked fresh but the server disagreed — refresh once, then give up.
    if (session()?.userId !== owner || cloudConfig().url !== cfg.url) throw new Error('The signed-in account changed.');
    await accessToken(true);
    return rest(path, { method, body, prefer, retry: false });
  }
  const json = await readJson(res);
  if (!res.ok) throw new Error(restError(res.status, json));
  return json;
}

function requireConfig() {
  const cfg = cloudConfig();
  if (!cfg) throw new Error('No Supabase project is connected yet.');
  return cfg;
}

/* ------------------------------------------------------------ save traffic */

/** Rows for the cloud save list: metadata only, so this stays a small request. */
export async function listCloudSaves() {
  const rows = await rest(`${TABLE}?select=id,edition,club,manager,season,day,bytes,`
    + `updated_at&order=updated_at.desc&limit=50`);
  return (rows || []).map((r) => ({
    id: r.id,
    edition: r.edition,
    club: r.club || '—',
    manager: r.manager || '—',
    season: r.season || '—',
    day: r.day ?? 0,
    bytes: r.bytes ?? 0,
    updatedAt: Date.parse(r.updated_at) || 0,
  }));
}

/** Upload one career, replacing whatever is up there under the same save id. */
export async function pushSave(save, meta = {}) {
  const s = session();
  if (!s?.userId) throw new Error('Sign in to use cloud saves.');
  const json = JSON.stringify(save);
  const packed = await pack(json);

  await rest(`${TABLE}?on_conflict=user_id,id`, {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: [{
      id: save.id,
      user_id: s.userId,
      edition: save.edition,
      club: meta.club || null,
      manager: save.manager?.name || null,
      season: meta.season || null,
      day: save.day ?? 0,
      encoding: packed.encoding,
      bytes: packed.body.length,
      data: packed.body,
      updated_at: new Date().toISOString(),
    }],
  });
  return { bytes: packed.body.length, raw: json.length, encoding: packed.encoding };
}

/** Download one career and hand back the save object itself. */
export async function pullSave(id) {
  const rows = await rest(`${TABLE}?id=eq.${encodeURIComponent(id)}`
    + `&select=data,encoding&limit=1`);
  const row = rows?.[0];
  if (!row) throw new Error('That career is no longer in the cloud.');
  const text = await unpack(row.data, row.encoding);
  const save = JSON.parse(text);
  if (!save || !save.manager || !save.edition) {
    throw new Error('The stored career could not be read.');
  }
  return save;
}

export async function deleteCloudSave(id) {
  await rest(`${TABLE}?id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE', prefer: 'return=minimal' });
}

/**
 * Check the connection end to end before the player trusts it with a career:
 * config reachable, signed in, table present, RLS letting us read.
 */
export async function testConnection() {
  await rest(`${TABLE}?select=id&limit=1`);
  return true;
}

/* ------------------------------------------------------------ compression */

const GZIP = typeof CompressionStream === 'function'
          && typeof DecompressionStream === 'function';

async function pack(text) {
  if (!GZIP) return { encoding: 'json', body: text };
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return { encoding: 'gzip', body: toBase64(bytes) };
  } catch {
    return { encoding: 'json', body: text };
  }
}

async function unpack(body, encoding) {
  if (encoding !== 'gzip') return body;
  if (!GZIP) throw new Error('This browser cannot read compressed saves.');
  const bytes = fromBase64(body);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

// Chunked both ways: a 100 KB spread into String.fromCharCode(...) overflows the
// call stack, which looks like a corrupt save rather than a bad conversion.
function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ---------------------------------------------------------------- errors */

const trim = (v) => String(v || '').trim();

async function readJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text.slice(0, 200) };
  }
}

const msgOf = (j) => j && (j.message || j.msg || j.error_description || j.error || j.hint);

function authError(status, json) {
  const m = msgOf(json);
  if (status === 400 && /invalid login/i.test(m || '')) {
    return 'Wrong email or password.';
  }
  if (status === 422 && /already registered/i.test(m || '')) {
    return 'That email already has an account — sign in instead.';
  }
  if (json?.code === 'email_address_not_authorized' || json?.error_code === 'email_address_not_authorized'
      || /email address not authorized/i.test(m || '')) {
    return 'The Supabase mailer currently sends account emails only to project team addresses.';
  }
  if (status === 404) return 'No Supabase project answered at that URL.';
  if (status === 401) return 'That anon key was rejected by the project.';
  return m || `Sign-in failed (${status}).`;
}

function restError(status, json) {
  const m = msgOf(json) || '';
  if (status === 404 || /relation .* does not exist/i.test(m)) {
    return `The ${TABLE} table is missing. Run supabase/schema.sql in the SQL editor.`;
  }
  if (status === 401 || status === 403 || /row-level security/i.test(m)) {
    return 'The project refused that — check the row-level security policy from '
         + 'supabase/schema.sql is in place.';
  }
  if (status === 413) return 'The career was too large for the project to store.';
  return m || `The cloud request failed (${status}).`;
}

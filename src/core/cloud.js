const SESSION_KEY = 'gaffer.cloud.session';
const GOOGLE_FLOW = 'gaffer.cloud.google';

/* ------------------------------------------------------------ configuration */

export const hostedProject = Object.freeze({
  url: 'https://xztmgvpbumollxjvfbjl.supabase.co',
  anonKey: 'sb_publishable_62EC8vNxTyoUbTA0sezTdQ_gyf61UZD',
});

export const cloudConfig = () => hostedProject;

export function session() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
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
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
  return next;
}

function dropSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

/* ------------------------------------------------------------------- auth */

async function authPost(path, body, headers = {}) {
  const cfg = hostedProject;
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
export async function startGoogleSignIn(careerId = null, newCareer = false) {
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
  sessionStorage.setItem(GOOGLE_FLOW, JSON.stringify({ verifier, project: cfg.url, page, careerId, newCareer }));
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
  return { careerId: flow.careerId, newCareer: flow.newCareer === true };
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
  const cfg = issuer === hostedProject.url + '/auth/v1' && hostedProject;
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
  const cfg = hostedProject;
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
  if (!res.ok) throw Object.assign(new Error(restError(res.status, json)), { status: res.status });
  return json;
}

/* ------------------------------------------------------------ save traffic */

/** Rows for the cloud save list: metadata only, so this stays a small request. */
export async function listCloudSaves(edition) {
  const filter = edition ? '&edition=eq.' + encodeURIComponent(edition) : '';
  const rows = await rest(`${TABLE}?select=id,edition,club,manager,season,day,bytes,`
    + `updated_at&order=updated_at.desc&limit=50` + filter);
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

// A save object carries the revision it was opened at. Another device can win
// an update, but an older tab cannot overwrite that device or recreate a deleted slot.
const revisions = new WeakMap();
const uncertainWrites = new WeakMap();

async function recoverWrite(save, owner) {
  const attempt = uncertainWrites.get(save);
  if (!attempt) return;
  if (attempt.owner !== owner) throw new Error('Sign in to the account that owns this career.');
  const rows = await rest(TABLE + '?id=eq.' + encodeURIComponent(save.id) + '&select=data,updated_at&limit=1');
  if (rows?.[0]?.data === attempt.data && Date.parse(rows[0].updated_at) === Date.parse(attempt.stamp)) {
    revisions.set(save, { owner, stamp: rows[0].updated_at });
  }
  uncertainWrites.delete(save);
}

export async function pushSave(save, meta = {}) {
  const owner = session()?.userId;
  if (!owner) throw new Error('Sign in to save your career.');
  await recoverWrite(save, owner);
  const previous = revisions.get(save);
  if (previous && previous.owner !== owner) throw new Error('Sign in to the account that owns this career.');
  const json = JSON.stringify(save);
  const packed = await pack(json);
  if (session()?.userId !== owner) throw new Error('The signed-in account changed.');
  const updatedAt = new Date(Math.max(Date.now(), (Date.parse(previous?.stamp) || 0) + 1)).toISOString();
  const row = {
    id: save.id, user_id: owner, edition: save.edition, manager: save.manager.name,
    club: meta.club, season: meta.season, day: save.day, encoding: packed.encoding,
    bytes: packed.body.length, data: packed.body, updated_at: updatedAt,
  };
  const filter = previous ? '&id=eq.' + encodeURIComponent(save.id)
    + '&updated_at=eq.' + encodeURIComponent(previous.stamp) : '';
  let rows;
  try {
    rows = await rest(TABLE + '?select=updated_at' + filter, {
      method: previous ? 'PATCH' : 'POST', prefer: 'return=representation', body: row,
    });
  } catch (error) {
    // A connection can break after the database commits. On retry, establish
    // whether this exact payload arrived before attempting another revision.
    if (!error.status || error.status >= 500) uncertainWrites.set(save, { owner, data: row.data, stamp: updatedAt });
    throw error;
  }
  if (!rows?.[0]?.updated_at) throw new Error('This career changed on another device or was deleted. Reopen it from Career menu.');
  revisions.set(save, { owner, stamp: rows[0].updated_at });
  return { bytes: row.bytes, raw: json.length, encoding: packed.encoding };
}

export async function pullSave(id, edition) {
  const owner = session()?.userId;
  const rows = await rest(TABLE + '?id=eq.' + encodeURIComponent(id) + '&select=data,encoding,updated_at&limit=1');
  const row = rows?.[0];
  if (!row) throw new Error('That career is no longer in the cloud.');
  const save = JSON.parse(await unpack(row.data, row.encoding));
  if (save?.id !== id || !save.manager || !save.edition || (edition && save.edition !== edition)) {
    throw new Error('This career could not be opened in this edition.');
  }
  if (session()?.userId !== owner) throw new Error('The signed-in account changed.');
  revisions.set(save, { owner, stamp: row.updated_at });
  return save;
}

export async function accountPreferences(changes) {
  const token = await accessToken();
  const response = await fetch(hostedProject.url + '/auth/v1/user', {
    method: changes ? 'PUT' : 'GET',
    headers: { apikey: hostedProject.anonKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: changes ? JSON.stringify({ data: changes }) : undefined,
  });
  if (!response.ok) throw new Error('Could not sync your preferences. Try again.');
  return (await response.json()).user_metadata || {};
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
    return 'Email delivery is unavailable for this address. Continue with Google to play.';
  }
  if (status === 404) return 'Sign-in is temporarily unavailable.';
  if (status === 401) return 'Sign-in failed. Try again.';
  return m || `Sign-in failed (${status}).`;
}

function restError(status, json) {
  if (status === 401 || status === 403) return 'Access refused. Sign in again.';
  if (status === 409) return 'A career with this ID already exists. Reopen it from Career menu.';
  if (status === 413) return 'This career exceeds the save size limit.';
  if (msgOf(json)?.includes('40 careers')) return 'You have 40 saved careers. Delete one to start another.';
  return 'Your careers are temporarily unavailable. Check your connection and retry.';
}

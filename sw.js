/* Keeps the game you are playing and the game that was deployed the same game.
 *
 * GitHub Pages serves every file with `cache-control: max-age=600`, and the
 * browser honours that without asking the server anything. Modules are cached
 * one at a time, so for ten minutes after a release a returning player can end
 * up running whatever mixture of old and new files their cache happens to
 * hold. That is worse than running the old version outright: new stylesheet
 * against old code, or a fixed module beside the one that still has the bug.
 * It happened on this site — a fix went out and the page kept loading the
 * previous copy of exactly the file that had been fixed.
 *
 * So: never cache-first for code. Every GET goes to the network with
 * revalidation, which GitHub answers with a 304 and no body when nothing has
 * changed, so it stays cheap. The cache is only a fallback for when the
 * network is not there at all, which is also what makes the game work on a
 * train.
 */

const CACHE = 'gaffer-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.searchParams.has('code') || url.searchParams.has('error')) return;
  e.respondWith(networkFirst(e.request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // 'no-cache' means "ask the server, with the ETag I already have" — not
    // "download it all again". A file that has not changed costs a 304.
    const res = await fetch(request, { cache: 'no-cache' });
    if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw new Error('offline, and this one was never cached');
  }
}

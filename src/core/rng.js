/* Deterministic pseudo-randomness.
 *
 * Every roll the game makes runs through one of these. A save stores its seed and
 * its draw counter, so reloading a save and replaying the same actions produces the
 * same season -- no quietly rerolling a bad result by refreshing the page.
 */

/** mulberry32 — small, fast, good enough for a game, and reproducible. */
export function makeRng(seed) {
  let s = seed >>> 0;
  const fn = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  fn.state = () => s;
  fn.seed = (v) => { s = v >>> 0; };
  return fn;
}

/** Stable hash of a string — used to seed per-club and per-player noise. */
export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Stable 0..1 for an (id, salt) pair — same answer on every machine, forever. */
export function stableUnit(id, salt = 0) {
  let x = (Math.imul(id, 2654435761) + Math.imul(salt, 40503) + 12345) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489917) >>> 0;
  x ^= x >>> 16;
  // XOR yields a signed 32-bit int in JS, so this last coercion is load-bearing:
  // without it the result can be negative and callers get nonsense (negative
  // contract lengths, for instance).
  return (x >>> 0) / 4294967296;
}

export const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
export const chance = (rng, p) => rng() < p;

/** Pick one item with weights; weights need not be normalised. */
export function weighted(rng, items, weightOf) {
  let total = 0;
  for (const it of items) total += Math.max(0, weightOf(it));
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (const it of items) {
    r -= Math.max(0, weightOf(it));
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

/** Approximately normal via the sum of three uniforms. */
export function gauss(rng, mean = 0, sd = 1) {
  const u = (rng() + rng() + rng()) / 3;       // mean .5, sd ≈ .1667
  return mean + (u - 0.5) * 6 * sd / 1.732;
}

export function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

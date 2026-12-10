/* Adaptive score. Original music, synthesised live in Web Audio: no samples.
 *
 * The career has a mood, and the music follows it. Menus are calm and lean
 * major or minor with the club's recent form; matchday builds; simulating
 * ahead drives, and every result lands as a short cue; the transfer window
 * ticks along under the business. Arrangement changes every eight bars, so a
 * long session in the squad screen is never one loop playing forever.
 *
 * Moods switch on a bar line so the music never lurches. Stingers (a win, a
 * defeat, a trophy, a signing) play on top and briefly duck the loop.
 */
import { audioParts } from './audio.js';
import { getSettings } from '../game/save.js';

// Chords as [semitones above A, 'M' | 'm'].
const MOODS = {
  menu:      { bpm: 90,  chords: [[0,'M'],[7,'M'],[9,'m'],[5,'M']],   drums: 1, arp: 1, bass: 1, bright: 0.40 },
  menuLow:   { bpm: 82,  chords: [[0,'m'],[8,'M'],[3,'M'],[10,'M']],  drums: 0, arp: 1, bass: 1, bright: 0.28 },
  menuHigh:  { bpm: 100, chords: [[0,'M'],[5,'M'],[9,'m'],[7,'M']],   drums: 2, arp: 2, bass: 2, bright: 0.55 },
  transfer:  { bpm: 104, chords: [[0,'m'],[0,'m'],[8,'M'],[7,'M']],   drums: 1, arp: 2, bass: 2, bright: 0.45 },
  matchday:  { bpm: 116, chords: [[0,'m'],[8,'M'],[3,'M'],[7,'M']],   drums: 2, arp: 2, bass: 2, bright: 0.55 },
  sim:       { bpm: 128, chords: [[0,'M'],[9,'m'],[5,'M'],[7,'M']],   drums: 3, arp: 3, bass: 3, bright: 0.68 },
  celebrate: { bpm: 122, chords: [[0,'M'],[5,'M'],[7,'M'],[0,'M']],   drums: 2, arp: 3, bass: 2, bright: 0.80 },
  gloom:     { bpm: 72,  chords: [[0,'m'],[8,'M'],[5,'m'],[7,'M']],   drums: 0, arp: 0, bass: 1, bright: 0.20 },
};
const A = 110;
const hz = (semi) => A * 2 ** (semi / 12);
const triad = ([root, q]) => [root, root + (q === 'M' ? 4 : 3), root + 7];

let parts = null, bus = null, echo = null, loop = null;
let want = null, mood = null, intensity = 0.5, ducked = false;
let timer = null, nextTime = 0, step = 0, bar = 0, holdUntil = 0, lastTick = 0, queued = null;
// While a stinger plays, the loop stays silent: two tunes in different keys at once is noise.
let stingUntil = 0;

const enabled = () => {
  const s = getSettings();
  return !s.muted && s.musicVolume > 0;
};

function graph() {
  const p = audioParts();
  if (!p) return null;
  if (parts !== p.ctx) {
    parts = p.ctx;
    const { ctx, music } = p;
    // The loop has its own gain so stingers can duck it.
    loop = ctx.createGain(); loop.gain.value = 0; loop.connect(music);
    bus = ctx.createGain(); bus.connect(loop);
    // A short tempo-free echo gives plucks and stingers some room.
    echo = ctx.createDelay(1); echo.delayTime.value = 0.28;
    const back = ctx.createGain(); back.gain.value = 0.28;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2400;
    echo.connect(tone); tone.connect(back); back.connect(echo); tone.connect(wet); wet.connect(music);
  }
  return p;
}

/* ---------------------------------------------------------------- voices */

function env(gain, t, peak, attack, hold, release) {
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + attack);
  gain.gain.setValueAtTime(peak, t + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  return t + attack + hold + release + 0.05;
}
function osc(ctx, type, f, t, end, out, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  o.connect(out); o.start(t); o.stop(end);
  o.onended = () => o.disconnect();
  return o;
}
function pad(ctx, notes, t, dur, bright, out = bus) {
  const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  filter.type = 'lowpass'; filter.Q.value = 0.7;
  filter.frequency.setValueAtTime(380 + bright * 1600, t);
  filter.frequency.linearRampToValueAtTime(520 + bright * 2300, t + dur * 0.6);
  filter.connect(gain); gain.connect(out);
  const end = env(gain, t, 0.05, Math.min(0.5, dur * 0.25), dur * 0.5, dur * 0.35);
  for (const n of notes) {
    osc(ctx, 'sawtooth', hz(n + 12), t, end, filter, -7);
    osc(ctx, 'sawtooth', hz(n + 12), t, end, filter, 7);
  }
  setTimeout(() => { filter.disconnect(); gain.disconnect(); }, (end - ctx.currentTime) * 1000 + 200);
}
function bassNote(ctx, semi, t, dur, peak = 0.16) {
  const gain = ctx.createGain(), filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  gain.connect(bus); filter.connect(gain);
  const end = env(gain, t, peak, 0.01, dur * 0.4, dur * 0.6);
  osc(ctx, 'triangle', hz(semi - 12), t, end, filter);
  osc(ctx, 'sine', hz(semi - 24), t, end, filter);
  setTimeout(() => { gain.disconnect(); filter.disconnect(); }, (end - ctx.currentTime) * 1000 + 200);
}
function pluck(ctx, semi, t, peak = 0.05, type = 'triangle', out = bus) {
  const gain = ctx.createGain();
  gain.connect(out); gain.connect(echo);
  const end = env(gain, t, peak, 0.005, 0.02, 0.32);
  osc(ctx, type, hz(semi), t, end, gain);
  setTimeout(() => gain.disconnect(), (end - ctx.currentTime) * 1000 + 200);
}
function noiseHit(ctx, noise, t, { type = 'highpass', f = 7000, q = 0.8, peak = 0.06, decay = 0.05, out = bus }) {
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = noise; filter.type = type; filter.frequency.value = f; filter.Q.value = q;
  src.connect(filter); filter.connect(gain); gain.connect(out);
  gain.gain.setValueAtTime(peak, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.start(t, Math.random()); src.stop(t + decay + 0.02);
  src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };
}
function kick(ctx, t, peak = 0.32, out = bus) {
  const o = ctx.createOscillator(), gain = ctx.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
  gain.gain.setValueAtTime(peak, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  o.connect(gain); gain.connect(out); o.start(t); o.stop(t + 0.34);
  o.onended = () => { o.disconnect(); gain.disconnect(); };
}

/* ------------------------------------------------------------ the loop */

function playStep(p, t, sixteenth) {
  const { ctx, noise } = p;
  const m = MOODS[mood];
  const s = step % 16;
  if (s === 0) {
    if (queued && performance.now() >= holdUntil) { want = queued; queued = null; }
    // Change mood only on the bar line.
    if (want !== mood && MOODS[want]) { mood = want; bar = 0; return playStep(p, t, 60 / MOODS[mood].bpm / 4); }
    bar++;
  }
  const chord = m.chords[(bar - 1 + m.chords.length) % m.chords.length];
  const notes = triad(chord);
  // Eight-bar sections: full, thinned, lifted, breakdown.
  const section = Math.floor((bar - 1) / 8) % 4;
  const thin = section === 1, breakdown = section === 3 && m.drums < 3;
  const drums = breakdown ? 0 : Math.max(0, m.drums - (thin ? 1 : 0));
  const arpLevel = breakdown ? Math.min(1, m.arp) : m.arp + (section === 2 ? 1 : 0);
  const busy = Math.min(1, 0.35 + intensity * 0.65);

  if (s === 0) pad(ctx, notes, t, sixteenth * 16, m.bright + (section === 2 ? 0.1 : 0));

  // Bass.
  const bassHits = m.bass === 1 ? [0, 8] : m.bass === 2 ? [0, 6, 8, 14] : [0, 2, 4, 6, 8, 10, 12, 14];
  if (!breakdown && bassHits.includes(s)) {
    const up = m.bass === 3 && s % 4 === 2 ? 12 : 0;
    bassNote(ctx, chord[0] + up, t, sixteenth * (m.bass === 1 ? 6 : 2));
  }

  // Melody: chord tones up an octave, denser with intensity.
  const every = arpLevel <= 1 ? 4 : arpLevel === 2 ? 2 : 1;
  if (arpLevel > 0 && s % every === 0 && Math.random() < 0.45 + busy * 0.5) {
    const order = [0, 1, 2, 1, 2, 0, 1, 2];
    const n = notes[order[(s / every) % order.length]] + 24 + (Math.random() < 0.15 ? 12 : 0);
    pluck(ctx, n, t, arpLevel >= 3 ? 0.035 : 0.045, arpLevel >= 3 ? 'square' : 'triangle');
  }

  // Drums.
  if (drums >= 1 && s % 2 === 0 && Math.random() < 0.5 + busy * 0.5) noiseHit(ctx, noise, t, { peak: drums >= 2 ? 0.05 : 0.03 });
  if (drums >= 3 && s % 2 === 1 && Math.random() < busy) noiseHit(ctx, noise, t, { peak: 0.025 });
  if (drums >= 1 && s === 0) kick(ctx, t, drums === 1 ? 0.18 : 0.3);
  if (drums >= 2 && s === 8) kick(ctx, t);
  if (drums >= 3 && (s === 4 || s === 12)) kick(ctx, t, 0.26);
  if (drums >= 2 && (s === 4 || s === 12)) noiseHit(ctx, noise, t, { type: 'bandpass', f: 1900, q: 0.9, peak: 0.14, decay: 0.16 });
  // A fill into every fourth bar.
  if (drums >= 2 && bar % 4 === 0 && s >= 12) noiseHit(ctx, noise, t, { type: 'bandpass', f: 1600 + s * 40, q: 1, peak: 0.07 + (s - 12) * 0.02, decay: 0.1 });
}

function schedule() {
  const p = graph();
  if (!p || p.ctx.state !== 'running' || !mood) return;
  if (document.hidden) { nextTime = p.ctx.currentTime + 0.05; return; }
  // Simulating keeps the main thread busy in bursts: schedule further ahead then.
  const ahead = p.ctx.currentTime + (mood === 'sim' || want === 'sim' ? 0.9 : 0.2);
  if (nextTime < p.ctx.currentTime) nextTime = p.ctx.currentTime + 0.02;
  while (nextTime < ahead) {
    const sixteenth = 60 / MOODS[mood].bpm / 4;
    playStep(p, nextTime, sixteenth);
    nextTime += sixteenth; step++;
  }
}

function level() {
  const p = graph();
  if (!p || !loop) return;
  const on = enabled() && want && !ducked;
  const stinging = performance.now() < stingUntil;
  loop.gain.setTargetAtTime(on && !stinging ? 0.75 : 0, p.ctx.currentTime, on && !stinging ? 0.6 : stinging ? 0.06 : 0.35);
  if (on && !timer) { timer = setInterval(schedule, 40); if (!mood) { mood = want; step = 0; bar = 0; } }
  if (!on && timer) { clearInterval(timer); timer = null; if (!want) mood = null; }
}

/* --------------------------------------------------------------- the API */

/** Ask for a mood. It takes over at the next bar line. */
export function setMood(name, { intensity: i, now = false } = {}) {
  if (i != null) intensity = Math.max(0, Math.min(1, i));
  if (performance.now() < holdUntil && !now) { queued = name; return; }
  want = name; queued = null;
  if (now && mood && mood !== name) { mood = name; bar = 0; }
  level();
}
export const setIntensity = (i) => { intensity = Math.max(0, Math.min(1, i)); };
/** The live match has its own crowd: keep the score out of the way. */
export function duckMusic(on) { ducked = on; level(); }
export function stopMusic() { want = null; level(); }
/** Call after any user gesture: starts the loop once audio is allowed. */
export function musicGesture() { level(); }

/* --------------------------------------------------------------- stingers */

const PHRASES = {
  // [semitone, beat offset, length in beats]
  win:      { notes: [[0,0,.5],[4,.5,.5],[7,1,.5],[12,1.5,2]], chord: [0,'M'], bpm: 132, after: 'celebrate' },
  draw:     { notes: [[0,0,.75],[7,.75,.75],[5,1.5,1.5]],       chord: [5,'M'], bpm: 110 },
  loss:     { notes: [[7,0,1],[3,1,1],[2,2,1],[0,3,2]],          chord: [0,'m'], bpm: 84, after: 'gloom' },
  trophy:   { notes: [[0,0,.5],[0,.5,.25],[0,.75,.25],[7,1,1],[5,2,.5],[4,2.5,.5],[5,3,.5],[7,3.5,.5],[12,4,3]], chord: [0,'M'], bpm: 120, brass: true, after: 'celebrate' },
  signing:  { notes: [[7,0,.25],[12,.25,.25],[16,.5,.5],[19,1,1.5]], chord: [0,'M'], bpm: 140 },
  sacked:   { notes: [[0,0,1.5],[-1,1.5,1.5],[-5,3,3]],          chord: [0,'m'], bpm: 70, after: 'gloom' },
  season:   { notes: [[0,0,.5],[5,.5,.5],[9,1,.5],[12,1.5,2]],   chord: [5,'M'], bpm: 116, after: 'celebrate' },
};

/** A short phrase over the loop: results, trophies, signings, the sack. */
export function stinger(kind) {
  const p = graph(), phrase = PHRASES[kind];
  if (!p || !phrase || !enabled() || p.ctx.state !== 'running') return;
  const { ctx, music, noise } = p, t = ctx.currentTime + 0.05, beat = 60 / phrase.bpm;
  const length = Math.max(...phrase.notes.map(([, at, len]) => at + len)) * beat;
  // Duck the loop under the phrase.
  stingUntil = performance.now() + length * 1000 + 400;
  level();
  setTimeout(level, length * 1000 + 450);
  pad(ctx, triad(phrase.chord), t, length + 0.6, phrase.brass ? 0.85 : 0.6, music);
  for (const [semi, at, len] of phrase.notes) {
    const start = t + at * beat;
    pluck(ctx, semi + 24, start, phrase.brass ? 0.07 : 0.06, phrase.brass ? 'sawtooth' : 'triangle', music);
    if (len >= 1.5) pluck(ctx, semi + 36, start, 0.03, 'sine', music);
  }
  if (kind === 'win' || kind === 'trophy' || kind === 'season') {
    kick(ctx, t, 0.35, music);
    noiseHit(ctx, noise, t, { type: 'highpass', f: 5000, peak: 0.12, decay: 1.4, out: music });   // cymbal
  }
  if (kind === 'trophy') for (let i = 0; i < 4; i++) kick(ctx, t + 4 * beat + i * beat * 0.25, 0.22 + i * 0.04, music);
  if (kind === 'sacked' || kind === 'loss') kick(ctx, t, 0.25, music);
  if (phrase.after) {
    holdUntil = performance.now() + length * 1000 + 6000;
    want = phrase.after; level();
  }
}

/**
 * One of your results, while the days fly by. Cues queue a fraction of a
 * second apart so a week with two fixtures still sounds like two results.
 */
export function simTick(result) {
  const p = graph();
  if (!p || !enabled() || p.ctx.state !== 'running') return;
  const { ctx, music } = p;
  const t = Math.max(ctx.currentTime + 0.02, lastTick + 0.22);
  lastTick = t;
  const notes = result === 'W' ? [12, 16, 19] : result === 'D' ? [12, 12] : [12, 8, 5];
  notes.forEach((n, i) => pluck(ctx, n + 24, t + i * 0.07, result === 'W' ? 0.06 : 0.045, result === 'L' ? 'sawtooth' : 'triangle', music));
  if (result === 'W') noiseHit(ctx, p.noise, t, { type: 'highpass', f: 6000, peak: 0.05, decay: 0.3, out: music });
}

/** Release a held mood early (e.g. leaving a celebration for the next job). */
export function releaseHold() { holdUntil = 0; if (queued) { want = queued; queued = null; level(); } }

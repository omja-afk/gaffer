// The stands, synthesised: voiced roars and boos, fans whistling, drums, a
// chant for each club and a goal tune over the PA. Everything is built from
// oscillators and noise on the match bus, so it follows the match volume.
import { matchParts } from './audio.js';

const VOWELS = { ah: [750, 1150], eh: [550, 1750], oh: [450, 800], oo: [320, 820] };
const hash = (s) => { let x = 2166136261; for (const c of String(s)) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
const rand = (a, b) => a + Math.random() * (b - a);
const semis = (root, n) => root * Math.pow(2, n / 12);

/** A crowd singing or shouting: many detuned voices through a vowel. */
function choir(a, { notes, voices = 10, vowel = 'ah', peak = 0.25, delay = 0, spread = 30, glide = 0, wobble = 5 }) {
  const { ctx, match } = a, t0 = ctx.currentTime + delay;
  const out = ctx.createGain(), f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), body = ctx.createGain();
  const [v1, v2] = VOWELS[vowel];
  f1.type = f2.type = 'bandpass'; f1.frequency.value = v1; f2.frequency.value = v2; f1.Q.value = 4; f2.Q.value = 6;
  body.connect(f1); body.connect(f2); f1.connect(out); f2.connect(out); out.connect(match);
  const end = notes.reduce((t, n) => t + n[1], 0);
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(peak, t0 + 0.12);
  out.gain.setValueAtTime(peak, t0 + Math.max(0.15, end - 0.35));
  out.gain.exponentialRampToValueAtTime(0.0001, t0 + end + 0.1);
  for (let v = 0; v < voices; v++) {
    const osc = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    osc.type = 'sawtooth'; osc.detune.value = rand(-spread, spread);
    lfo.frequency.value = rand(4, 6.5); depth.gain.value = wobble; lfo.connect(depth); depth.connect(osc.detune);
    g.gain.value = 1 / voices; osc.connect(g); g.connect(body);
    // Not everyone comes in together, and some sing an octave down.
    const late = rand(0, 0.08), oct = v % 4 === 3 ? 0.5 : 1;
    let t = t0 + late;
    for (const [hz, len] of notes) {
      osc.frequency.setValueAtTime(hz * oct * (glide ? 1 - glide : 1), t);
      if (glide) osc.frequency.exponentialRampToValueAtTime(hz * oct, t + Math.min(len, 0.4));
      t += len;
    }
    osc.start(t0 + late); lfo.start(t0 + late); osc.stop(t0 + end + 0.2); lfo.stop(t0 + end + 0.2);
    osc.onended = () => { osc.disconnect(); g.disconnect(); lfo.disconnect(); depth.disconnect(); };
  }
  setTimeout(() => { out.disconnect(); body.disconnect(); f1.disconnect(); f2.disconnect(); }, (delay + end + 0.5) * 1000);
}

/** The bass drum the ultras carry. */
function drum(a, at, peak = 0.5) {
  const { ctx, match } = a, t = ctx.currentTime + at, osc = ctx.createOscillator(), g = ctx.createGain();
  osc.frequency.setValueAtTime(110, t); osc.frequency.exponentialRampToValueAtTime(48, t + 0.18);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  osc.connect(g); g.connect(match); osc.start(t); osc.stop(t + 0.4);
  osc.onended = () => { osc.disconnect(); g.disconnect(); };
}

/** Thousands of hands: layered noise clicks. */
function clapAt(a, at, peak = 0.3) {
  const { ctx, match, noise } = a, t = ctx.currentTime + at;
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise; band.type = 'bandpass'; band.frequency.value = rand(1300, 1900); band.Q.value = 0.7;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  src.connect(band); band.connect(g); g.connect(match); src.start(t, Math.random()); src.stop(t + 0.15);
  src.onended = () => { src.disconnect(); band.disconnect(); g.disconnect(); };
}

/** Fans whistling at the referee or the other lot: shrill, sliding pitches. */
function crowdWhistles(a, { count = 8, dur = 2, peak = 0.05, delay = 0 } = {}) {
  const { ctx, match } = a;
  for (let i = 0; i < count; i++) {
    const t = ctx.currentTime + delay + rand(0, dur * 0.4), len = rand(0.4, dur * 0.7);
    const osc = ctx.createOscillator(), g = ctx.createGain(), base = rand(1900, 3300);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.linearRampToValueAtTime(base * rand(0.85, 1.2), t + len * 0.5);
    osc.frequency.linearRampToValueAtTime(base * rand(0.8, 1.1), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(g); g.connect(match); osc.start(t); osc.stop(t + len + 0.05);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }
}

/** An air horn from the stands. */
function airHorn(a, delay = 0) {
  const { ctx, match } = a, t = ctx.currentTime + delay, g = ctx.createGain(), lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 2400; lp.connect(g); g.connect(match);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.03);
  g.gain.setValueAtTime(0.06, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
  for (const hz of [466, 554, 698]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(lp); o.start(t); o.stop(t + 0.9);
    o.onended = () => o.disconnect();
  }
  setTimeout(() => { g.disconnect(); lp.disconnect(); }, (delay + 1.2) * 1000);
}

// Chant shapes in scale steps: [step, beats]. Each club gets one, its key and tempo.
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
const CHANTS = [
  [[4, 1], [4, 1], [4, 2], [2, 1], [4, 1], [5, 2]],                 // "We are ... the ..."
  [[0, 1], [2, 1], [4, 1], [4, 1], [5, 1], [4, 1], [2, 2]],
  [[7, 1.5], [7, 0.5], [5, 1], [4, 1], [2, 1], [4, 1], [0, 2]],
  [[4, 1], [5, 1], [7, 2], [7, 1], [5, 1], [4, 2]],
  [[0, 0.5], [0, 0.5], [4, 1], [4, 1], [7, 1], [5, 1], [4, 1], [2, 2]],
  [[2, 1], [4, 1], [5, 1], [7, 1], [9, 2], [7, 2]],
];
function clubTune(club) {
  const h = hash(club || 'club');
  return { shape: CHANTS[h % CHANTS.length], root: 190 + (h >>> 4) % 90, beat: 60 / (100 + (h >>> 9) % 30) };
}

/** The club's own song, sung by the stands with drum and claps. */
export function chant(club, { loud = 1, delay = 0 } = {}) {
  const a = matchParts(); if (!a) return 0;
  const { shape, root, beat } = clubTune(club);
  const notes = shape.map(([step, beats]) => [semis(root, MAJOR[step]), beats * beat]);
  choir(a, { notes, voices: 12, vowel: Math.random() < 0.5 ? 'oh' : 'ah', peak: 0.22 * loud, delay, spread: 35 });
  let t = 0;
  for (const [, len] of notes) { drum(a, delay + t, 0.35 * loud); t += len; }
  return t;
}

/** The "clap clap, clap-clap-clap" the stands do to lift a team. */
export function rhythmClap(loud = 1) {
  const a = matchParts(); if (!a) return;
  const b = 0.32;
  [0, 1, 2, 2.5, 3].forEach((x, i) => { clapAt(a, x * b * 2, 0.3 * loud); if (i < 2 || i === 4) drum(a, x * b * 2, 0.3 * loud); });
}

/** The PA plays the club's goal tune: brassy lead over bass and drums. */
function goalTune(a, club, delay) {
  const { ctx, match } = a, { shape, root } = clubTune(club), beat = 60 / 140;
  const lead = ctx.createGain(), lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 3200; lead.connect(lp); lp.connect(match);
  const t0 = ctx.currentTime + delay; let t = t0;
  const tune = [...shape, ...shape].slice(0, 10);
  for (const [step, beats] of tune) {
    const len = beats * beat * 0.5, hz = semis(root * 2, MAJOR[step]);
    for (const [type, mul, peak] of [['square', 1, 0.035], ['sawtooth', 1.003, 0.03], ['triangle', 0.5, 0.05]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz * mul;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len * 0.95);
      o.connect(g); g.connect(lead); o.start(t); o.stop(t + len); o.onended = () => { o.disconnect(); g.disconnect(); };
    }
    t += len;
  }
  for (let x = 0; x < (t - t0) / beat; x++) { drum(a, delay + x * beat, 0.4); if (x % 2) clapAt(a, delay + x * beat, 0.2); }
  setTimeout(() => { lead.disconnect(); lp.disconnect(); }, (delay + t - t0 + 0.5) * 1000);
}

/** Plain applause: thousands of claps, not in time. */
function applause(a, loud = 1) {
  for (let i = 0; i < 90; i++) clapAt(a, Math.random() * 3.2, rand(0.05, 0.16) * loud);
}

/* ------------------------------------------------------------- reactions */

let lastChant = 0, lastBoo = 0;
const now = () => performance.now();

/** Our goal: a voiced roar, horns, the PA goal tune, then the song. */
function ourGoal(a, club, homeCrowd) {
  const loud = homeCrowd ? 1 : 0.6;
  choir(a, { notes: [[rand(250, 300), 2.8]], voices: 16, vowel: 'eh', peak: 0.3 * loud, glide: 0.25, spread: 160, wobble: 30 });
  choir(a, { notes: [[rand(140, 170), 2.4]], voices: 10, vowel: 'ah', peak: 0.2 * loud, glide: 0.2, spread: 120, wobble: 25, delay: 0.1 });
  crowdWhistles(a, { count: 6, dur: 2.5, peak: 0.03 * loud, delay: 0.3 });
  airHorn(a, 0.6);
  if (homeCrowd) goalTune(a, club, 2.6);
  setTimeout(() => chant(club, { loud }), homeCrowd ? 8000 : 3200);
  lastChant = now() + 6000;
}

/** Their goal: our end goes quiet, theirs celebrates; late on, our lot boos. */
function theirGoal(a, club, homeCrowd, { minute, margin }) {
  const theirs = homeCrowd ? 0.45 : 1;
  choir(a, { notes: [[rand(250, 300), 2.2]], voices: 12, vowel: 'eh', peak: 0.22 * theirs, glide: 0.25, spread: 150, wobble: 30 });
  if (!homeCrowd) setTimeout(() => chant(club, { loud: 0.9 }), 3500);
  if (margin <= -2 || (minute >= 70 && margin < 0)) boo({ loud: 0.6, delay: 2.4 });
}

/** A low, long "boooo" from thousands, with whistles over it. */
export function boo({ loud = 1, delay = 0, len = 2.6 } = {}) {
  const a = matchParts(); if (!a || now() - lastBoo < 4000) return;
  lastBoo = now();
  choir(a, { notes: [[rand(120, 150), len * 0.6], [rand(105, 125), len * 0.4]], voices: 14, vowel: 'oo', peak: 0.28 * loud, spread: 90, wobble: 20, delay });
  crowdWhistles(a, { count: Math.round(6 + loud * 8), dur: len, peak: 0.04 * loud, delay: delay + 0.2 });
}

/**
 * React to a minute of the match. `side` is the user's side ('home' or
 * 'away'); `club` and `rival` name the two clubs, which picks each chant.
 */
export function stadium(events, { side, club, rival, minute = 0, margin = 0, quiet = false } = {}) {
  const a = matchParts(); if (!a) return;
  const homeCrowd = side === 'home', homeClub = homeCrowd ? club : rival;
  let reacted = false;
  for (const e of events) {
    const ours = e.team === side;
    if (e.type === 'goal') { reacted = true; ours ? ourGoal(a, club, homeCrowd) : theirGoal(a, rival, homeCrowd, { minute, margin }); }
    else if (e.type === 'card-y' || e.type === 'card-r') {
      reacted = true;
      // The home end jeers cards against its side and cheers the other's.
      if (e.team === 'home') boo({ loud: e.type === 'card-r' ? 1 : 0.55 });
      else crowdWhistles(a, { count: 10, dur: 1.6, peak: 0.045 });
    } else if (e.type === 'penalty') {
      reacted = true; crowdWhistles(a, { count: 12, dur: 2, peak: 0.05 });
    } else if (e.type === 'fulltime') {
      // The result stinger plays over full time, so no song here: just the
      // stands' verdict, applause or boos.
      reacted = true;
      if (margin < 0 && homeCrowd) boo({ loud: 1.1, len: 3.2 });
      else applause(a, margin > 0 ? 1 : 0.6);
    } else if (e.type === 'halftime') {
      reacted = true;
      if (margin < 0 && homeCrowd) boo({ loud: 0.8, len: 3.2 });
      else if (margin > 0) setTimeout(() => chant(club, { loud: 1 }), 1500);
      else if (margin < 0) setTimeout(() => chant(rival, { loud: 0.8 }), 1500);
    } else if (e.type === 'kickoff') {
      reacted = true; setTimeout(() => chant(homeClub, { loud: 0.9 }), 400); lastChant = now() + 4000;
    }
  }
  if (reacted || quiet || now() - lastChant < 14000) return;
  // Between incidents the stands sing: whoever is on top sings more.
  if (Math.random() < 0.35) {
    lastChant = now();
    const ourSong = margin > 0 ? 0.75 : margin < 0 ? 0.35 : homeCrowd ? 0.6 : 0.45;
    if (Math.random() < 0.3) rhythmClap(0.8);
    else Math.random() < ourSong ? chant(club, { loud: homeCrowd ? 0.8 : 0.55 }) : chant(rival, { loud: homeCrowd ? 0.5 : 0.8 });
  }
}

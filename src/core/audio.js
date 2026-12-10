// Original Web Audio synthesis. Create the graph only inside a user gesture.
import { getSettings } from '../game/save.js';

let ctx, master, match, ui, music, ambience, noise;
export function audioGesture() {
  if (getSettings().muted) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!ctx) {
    ctx = new Audio();
    master = ctx.createGain(); master.connect(ctx.destination);
    match = ctx.createGain(); match.connect(master);
    ui = ctx.createGain(); ui.connect(master);
    music = ctx.createGain(); music.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < samples.length; i++) samples[i] = prev = (prev + Math.random() * 0.12 - 0.06) / 1.02;
  }
  mix();
  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume().catch(() => {});
}
export function mix() {
  if (!ctx) return;
  const s = getSettings();
  master.gain.value = s.muted ? 0 : s.masterVolume / 100;
  match.gain.value = s.matchVolume / 100;
  ui.gain.value = s.uiVolume / 100;
  music.gain.value = s.musicVolume / 100;
}

/** The shared graph, for the music engine. Null until a user gesture creates it. */
export const audioParts = () => (ctx ? { ctx, music, ui, noise } : null);
/** The match bus, for the stadium voices (src/core/stadium.js). */
export const matchParts = () => (ctx && ctx.state === 'running' ? { ctx, match, noise } : null);
export function crowd(level) {
  if (!ctx) return;
  if (!level) {
    if (ambience) { ambience.source.stop(); ambience.gain.disconnect(); ambience = null; }
    return;
  }
  if (!ambience) {
    // Filtered so the bed reads as a stand murmuring, not as static.
    const source = ctx.createBufferSource(), gain = ctx.createGain(), tone = ctx.createBiquadFilter();
    tone.type = 'lowpass'; tone.frequency.value = 900; tone.Q.value = 0.6;
    source.buffer = noise; source.loop = true; source.connect(tone); tone.connect(gain); gain.connect(match);
    gain.gain.value = 0; source.start(); ambience = {source, gain, tone};
  }
  ambience.gain.gain.setTargetAtTime(level * (1 + tension * 0.6), ctx.currentTime, 0.15);
  ambience.tone.frequency.setTargetAtTime(700 + level * 500 + tension * 300, ctx.currentTime, 0.2);
}

/* ------------------------------------------------------- the match crowd */

let tension = 0, lastClap = 0;
const live = () => ctx && ctx.state === 'running';

/** A shaped burst of crowd noise: a roar, a groan, an "ooh". */
function swell({ dur, peak, f0, f1, q = 1.1, attack = 0.08, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = noise; src.loop = true;
  band.type = 'bandpass'; band.Q.value = q;
  band.frequency.setValueAtTime(f0, t); band.frequency.exponentialRampToValueAtTime(f1, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(band); band.connect(gain); gain.connect(match);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
  src.onended = () => { src.disconnect(); band.disconnect(); gain.disconnect(); };
}

/** Hands together: a short bright click of noise. */
function clap(delay = 0) {
  swell({ dur: 0.09, peak: 0.35, f0: 1800, f1: 1400, q: 0.8, attack: 0.004, delay });
}

function tonePulse(hz, start, dur, peak = 0.07, type = 'sine') {
  const t = ctx.currentTime + start, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(hz, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain); gain.connect(match); osc.start(t); osc.stop(t + dur + 0.02);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); };
}

/** The referee: one blast to start, two at half-time, three at full time. */
export function whistle(blasts = 1) {
  if (!live()) return;
  const lengths = blasts === 3 ? [0.22, 0.22, 0.7] : blasts === 2 ? [0.25, 0.55] : [0.45];
  let at = 0;
  for (const len of lengths) {
    tonePulse(2350, at, len, 0.08, 'triangle');
    tonePulse(2480, at, len, 0.03, 'sine');   // the pea's rattle
    at += len + 0.12;
  }
}

/**
 * React to a minute of the match. `mine` is 'home' or 'away': the crowd is
 * louder for your side, deflates when you concede, gasps at a near miss and
 * jeers a booking. Late in a close game the stands get tense and start clapping.
 */
export function matchMoments(events, { mine, minute = 0, margin = 0 } = {}) {
  if (!live()) return;
  tension = minute >= 75 && Math.abs(margin) <= 1 ? Math.min(1, (minute - 70) / 20) : 0;
  let reacted = false;
  for (const e of events) {
    const ours = e.team && e.team === mine;
    if (e.type === 'goal') {
      reacted = true;
      if (ours) {
        swell({ dur: 3.6, peak: 1.4, f0: 500, f1: 950, q: 0.7, attack: 0.12 });
        swell({ dur: 2.8, peak: 0.6, f0: 1500, f1: 2200, q: 1.4, attack: 0.1, delay: 0.15 });
        for (let i = 0; i < 6; i++) clap(1.6 + i * 0.32);
        [523, 659, 784].forEach((hz, i) => tonePulse(hz, 0.25 + i * 0.12, 0.4, 0.035, 'sawtooth'));
      } else {
        swell({ dur: 1.6, peak: 0.7, f0: 420, f1: 180, q: 1.2, attack: 0.2 });
        swell({ dur: 1.4, peak: 0.25, f0: 1300, f1: 1700, q: 2, attack: 0.08, delay: 0.1 });  // the away end
      }
    } else if (['save', 'shot-off', 'blocked'].includes(e.type)) {
      reacted = true;
      swell({ dur: 1.2, peak: ours ? 0.75 : 0.4, f0: 380, f1: ours ? 620 : 300, q: 1.6, attack: 0.15 });
    } else if (e.type === 'penalty') {
      reacted = true;
      swell({ dur: 1.8, peak: 0.8, f0: 300, f1: 700, q: 1, attack: 0.5 });
    } else if (e.type === 'card-y' || e.type === 'card-r') {
      reacted = true;
      swell({ dur: 1.4, peak: e.type === 'card-r' ? 0.8 : 0.45, f0: ours ? 260 : 700, f1: ours ? 200 : 900, q: 2.4, attack: 0.1 });
    } else if (e.type === 'corner' && ours) {
      swell({ dur: 0.9, peak: 0.35, f0: 600, f1: 800, q: 1.2, attack: 0.2 });
    }
  }
  // Rhythmic clapping when the game is on a knife edge late on.
  if (!reacted && tension > 0.3 && performance.now() - lastClap > 2600 && Math.random() < tension) {
    lastClap = performance.now();
    for (let i = 0; i < 3; i++) clap(i * 0.42);
  }
}
/**
 * Interface sounds. Each is short, quiet and slightly different every time, so
 * a hundred clicks in a transfer window do not become one repeated beep.
 */
export function sound(kind) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, jitter = 1 + (Math.random() - 0.5) * 0.08;
  const blip = (hz, at, dur, peak, type = 'sine', bus = ui) => {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(hz * jitter, t + at);
    gain.gain.setValueAtTime(0.0001, t + at);
    gain.gain.exponentialRampToValueAtTime(peak, t + at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
    osc.connect(gain); gain.connect(bus); osc.start(t + at); osc.stop(t + at + dur + 0.02);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  };
  const tick = (peak, f) => {
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = noise; band.type = 'bandpass'; band.frequency.value = f * jitter; band.Q.value = 3;
    gain.gain.setValueAtTime(peak, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(band); band.connect(gain); gain.connect(ui); src.start(t, Math.random()); src.stop(t + 0.06);
    src.onended = () => { src.disconnect(); band.disconnect(); gain.disconnect(); };
  };
  if (kind === 'click') tick(0.5, 2600);
  else if (kind === 'confirm') { tick(0.4, 2200); blip(660, 0, 0.09, 0.045, 'triangle'); blip(990, 0.06, 0.14, 0.04, 'triangle'); }
  else if (kind === 'tab') { tick(0.3, 1700); blip(440, 0, 0.07, 0.025, 'triangle'); }
  else if (kind === 'inbox') { blip(880, 0, 0.12, 0.05); blip(1320, 0.09, 0.22, 0.045); }
  else if (kind === 'day') blip(523, 0, 0.16, 0.04, 'triangle');
  else if (kind === 'whistle') { blip(2100, 0, 0.32, 0.08, 'triangle', match); }
}

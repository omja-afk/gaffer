// Original Web Audio synthesis. Create the graph only inside a user gesture.
import { getSettings } from '../game/save.js';

let ctx, master, match, ui, ambience, noise;
export function audioGesture() {
  if (getSettings().muted) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!ctx) {
    ctx = new Audio();
    master = ctx.createGain(); master.connect(ctx.destination);
    match = ctx.createGain(); match.connect(master);
    ui = ctx.createGain(); ui.connect(master);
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
}
export function crowd(level) {
  if (!ctx) return;
  if (!level) {
    if (ambience) { ambience.source.stop(); ambience.gain.disconnect(); ambience = null; }
    return;
  }
  if (!ambience) {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = noise; source.loop = true; source.connect(gain); gain.connect(match);
    gain.gain.value = 0; source.start(); ambience = {source, gain};
  }
  ambience.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.15);
}
export function sound(kind) {
  if (!ctx || ctx.state !== 'running') return;
  const whistle = kind === 'whistle';
  const hz = { whistle: 2100, inbox: 680, day: 360, click: 240 }[kind];
  if (!hz) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime;
  const duration = whistle ? 0.32 : kind === 'click' ? 0.045 : 0.13;
  osc.frequency.setValueAtTime(hz, t); osc.frequency.exponentialRampToValueAtTime(hz * 1.28, t + duration);
  gain.gain.setValueAtTime(whistle ? 0.09 : 0.055, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(gain); gain.connect(whistle ? match : ui); osc.start(t); osc.stop(t + duration);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); };
}

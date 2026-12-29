// Effects are synthesised here. The voice is a set of recorded lines: a stock
// text-to-speech preset, warped further each turn. It imitates nobody.
import cues from './voice/cues.json';
const files = import.meta.glob('./voice/*.mp3', { eager: true, query: '?url', import: 'default' });
let ctx, out, noiseBuf, drone;
let muted = false;
try { muted = localStorage.getItem('muted') === '1'; } catch {}

export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('muted', m ? '1' : '0'); } catch {}
  if (out) out.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.03);
}
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8;
  const comp = ctx.createDynamicsCompressor(); out.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  loadVoice();
}
const env = (g, a, d, peak) => { const t = ctx.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
function osc(type, f0, f1, dur, peak, a = 0.004) {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, a, dur, peak); o.connect(g).connect(out); o.start(); o.stop(t + dur + 0.1);
}
function noise(type, f0, f1, q, dur, peak, a = 0.003) {
  if (!ctx) return; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  s.buffer = noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, a, dur, peak); s.connect(f).connect(g).connect(out); s.start(0, Math.random()); s.stop(t + dur + 0.1);
}
export const sfx = {
  place() { noise('bandpass', 1500, 700, 2, 0.06, 0.7); osc('sine', 230, 120, 0.09, 0.5); },
  pick() { noise('bandpass', 2600, 2200, 3, 0.03, 0.18); },
  charge() { osc('sawtooth', 90, 900, 0.32, 0.09, 0.2); },
  laser() { osc('sawtooth', 1900, 130, 0.42, 0.24); osc('square', 2600, 90, 0.3, 0.09); noise('bandpass', 5200, 500, 1.2, 0.7, 0.42); osc('sine', 120, 38, 0.45, 0.7); },
  thud() { osc('sine', 130, 32, 0.4, 0.95); noise('lowpass', 900, 120, 0.7, 0.22, 0.6); },
  powerDown() { osc('sawtooth', 220, 24, 1.1, 0.26, 0.02); noise('lowpass', 800, 60, 1, 1.1, 0.35); },
  boom() { osc('sine', 95, 22, 2.2, 1); noise('lowpass', 1600, 40, 0.6, 2.2, 0.9); osc('sawtooth', 58, 29, 1.8, 0.24); },
};
export function startDrone() {
  if (!ctx || drone) return;
  const g = ctx.createGain(), f = ctx.createBiquadFilter(), t = ctx.currentTime; f.type = 'lowpass'; f.frequency.value = 210; f.Q.value = 5;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 2);
  const nodes = [41.2, 43.65, 61.7, 82.9].map((fr, i) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = i * 5; o.connect(f); o.start(); return o; });
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 110; lfo.connect(lg).connect(f.frequency); lfo.start(); nodes.push(lfo);
  const hiss = ctx.createBufferSource(), hf = ctx.createBiquadFilter(), hg = ctx.createGain(); hiss.buffer = noiseBuf; hiss.loop = true; hf.type = 'highpass'; hf.frequency.value = 3800; hg.gain.value = 0.09; hiss.connect(hf).connect(hg).connect(g); hiss.start(); nodes.push(hiss);
  f.connect(g).connect(out); drone = { g, nodes };
}
export function stopDrone() {
  if (!drone) return; const { g, nodes } = drone; drone = null;
  g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3); nodes.forEach((n) => n.stop(ctx.currentTime + 1.5));
}

/* ---------- the voice ---------- */
const lines = {}, live = new Set();
let bytes = [];
// Called by the game page only, so the clips are ready before the first click.
export function preloadVoice() {
  bytes = Object.entries(files).map(([path, url]) => [path.match(/([^/]+)\.mp3$/)[1], fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))]);
  bytes.forEach(([, p]) => p.catch(() => {}));
}
function loadVoice() {
  for (const [id, p] of bytes) p.then((b) => ctx.decodeAudioData(b)).then((b) => { lines[id] = b; }).catch(() => {});
  bytes = [];
}
export function hush(fade = 0.12) {
  for (const { src, g } of live) { g.gain.setTargetAtTime(0.0001, ctx.currentTime, fade); src.stop(ctx.currentTime + fade * 6); }
  live.clear();
}
// Plays a line and returns how many ms until its last word is out (0 if it stays silent).
export function voice(id, { over = false, gain = 1 } = {}) {
  const buffer = lines[id];
  if (muted || !ctx || ctx.state !== 'running' || !buffer) return 0;
  if (!over) hush();
  const src = ctx.createBufferSource(), g = ctx.createGain(), item = { src, g };
  src.buffer = buffer; g.gain.value = gain; src.connect(g).connect(out); src.start();
  live.add(item); src.onended = () => live.delete(item);
  return (cues[id] ?? buffer.duration) * 1000;
}

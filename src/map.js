import './styles.css';
import land from './land.json';
import { sfx, unlock } from './audio.js';

const cv = document.querySelector('#map'), c = cv.getContext('2d');
const count = document.querySelector('#count'), h1 = document.querySelector('h1'), finish = document.querySelector('#finish');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PER = 1000003;
let W, H, s, ox, oy, dots, embers = [], aim = null, fire = 0, auto = false, sweep = 0, left, visible = true, started = false, lastHit = 0;
const pawn = new Path2D('M0-5.2a2 2 0 0 1 1.15 3.6h.9v1.1H1.2C1.3 1.3 2 2.4 2.9 3.2V4.8H-2.9V3.2C-2 2.4-1.3 1.3-1.2-.5h-.85v-1.1h.9A2 2 0 0 1 0-5.2z');

function size() {
  const d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0);
  const tall = W < 700; s = tall ? Math.max(W / 1000, (H * 0.5) / 500) : Math.min(W / 1060, (H * 0.78) / 500);
  if (tall) s = W / 985;
  ox = (W - 1000 * s) / 2; oy = H * (tall ? 0.39 : 0.22);
}
function reset() { dots = []; for (let i = 0; i < land.length; i += 2) dots.push({ x: land[i], y: land[i + 1], on: true }); left = dots.length; tally(); }
function tally() { count.textContent = (left * PER).toLocaleString('en-GB'); }
const eyes = () => { const r = Math.max(15, Math.min(34, W * (W < 700 ? 0.07 : 0.024))), cx = W * 0.5, y = W < 700 ? H * 0.28 : H * 0.12; return [{ x: cx - r * 2.15, y, r }, { x: cx + r * 2.15, y, r }]; };

function burn(px, py, rad) {
  const mx = (px - ox) / s, my = (py - oy) / s, r2 = (rad / s) ** 2; let n = 0;
  for (const d of dots) if (d.on && (d.x - mx) ** 2 + (d.y - my) ** 2 < r2) {
    d.on = false; n++; if (embers.length < 900) embers.push({ x: d.x * s + ox, y: d.y * s + oy, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 60, l: 1 });
  }
  if (n) { left -= n; tally(); const t = performance.now(); if (t - lastHit > 260) { lastHit = t; sfx.laser(); } if (!left) done(); }
}
function done() { auto = false; fire = 0; aim = null; h1.textContent = 'Earth is quiet'; finish.textContent = 'Give them back'; }

let prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - prev) / 1000); prev = now; if (!visible) return;
  c.clearRect(0, 0, W, H);
  if (auto) {
    sweep += dt * (reduced ? 0.6 : 0.19); const rows = 7, p = sweep * rows, row = Math.floor(p), f = p - row;
    if (row > rows) { for (const d of dots) if (d.on) burn(d.x * s + ox, d.y * s + oy, 30 * s); }
    else { aim = { x: ox + 1000 * s * (row % 2 ? 1 - f : f), y: oy + (row + 0.5) * (470 / rows) * s }; fire = 1; }
  }
  c.save(); c.translate(ox, oy); c.scale(s, s);
  c.fillStyle = '#cbc8c0'; for (const d of dots) if (d.on) { c.translate(d.x, d.y); c.fill(pawn); c.translate(-d.x, -d.y); }
  c.restore();
  if (fire && aim) burn(aim.x, aim.y, Math.max(24, 44 * s));
  c.globalCompositeOperation = 'lighter';
  embers = embers.filter((e) => (e.l -= dt * 1.1) > 0);
  for (const e of embers) { e.x += e.vx * dt; e.y += e.vy * dt; c.fillStyle = `rgba(255,${60 + 120 * e.l | 0},30,${e.l})`; c.beginPath(); c.arc(e.x, e.y, 2.4 * e.l * Math.max(1, s), 0, 7); c.fill(); }
  const E = eyes();
  if (fire && aim) for (const e of E) for (const [w, col] of [[16, 'rgba(255,20,8,.16)'], [7, 'rgba(255,40,16,.5)'], [2.4, 'rgba(255,215,195,1)']]) { c.strokeStyle = col; c.lineWidth = w * (0.85 + Math.random() * 0.3); c.lineCap = 'round'; c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(aim.x, aim.y); c.stroke(); }
  c.globalCompositeOperation = 'source-over';
  E.forEach((e, i) => {
    const a = fire && aim ? aim : { x: e.x, y: e.y + 1 }, th = Math.atan2(a.y - e.y, a.x - e.x), k = fire && aim ? e.r * 0.34 : 0, m = i ? 1 : -1;
    const g = c.createRadialGradient(e.x, e.y, e.r * 0.8, e.x, e.y, e.r * 2.1); g.addColorStop(0, '#3a2526'); g.addColorStop(1, 'rgba(58,37,38,0)');
    c.fillStyle = g; c.fillRect(e.x - e.r * 2.2, e.y - e.r * 2.2, e.r * 4.4, e.r * 4.4);
    c.fillStyle = fire ? '#ffd9cf' : '#e9e6df'; c.beginPath(); c.ellipse(e.x, e.y, e.r * 1.1, e.r, 0, 0, 7); c.fill();
    const px = e.x + Math.cos(th) * k, py = e.y + Math.sin(th) * k;
    c.fillStyle = fire ? '#ff1d10' : '#5b4a42'; c.beginPath(); c.arc(px, py, e.r * 0.4, 0, 7); c.fill();
    c.fillStyle = fire ? '#fff' : '#000'; c.beginPath(); c.arc(px, py, e.r * 0.19, 0, 7); c.fill();
    c.strokeStyle = '#c9c5bc'; c.lineWidth = Math.max(1.5, e.r * 0.07); c.beginPath(); c.roundRect(e.x - e.r * 1.75, e.y - e.r * 1.25, e.r * 3.5, e.r * 2.6, e.r * 0.8); c.stroke();
    if (!i) { c.beginPath(); c.moveTo(e.x + e.r * 1.75, e.y - e.r * 0.4); c.quadraticCurveTo((e.x + E[1].x) / 2, e.y - e.r * 0.9, E[1].x - e.r * 1.75, e.y - e.r * 0.4); c.stroke(); }
  });
}
const at = (e) => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
cv.addEventListener('pointerdown', (e) => { unlock(); if (auto || !left) return; aim = at(e); fire = 1; if (e.pointerType === 'mouse') cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => { if (!auto) aim = at(e); });
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { if (!auto) fire = 0; });
cv.addEventListener('pointerleave', () => { if (!auto) { aim = null; fire = 0; } });
finish.addEventListener('click', () => { unlock(); if (!left) { reset(); h1.textContent = 'Every piece on Earth'; finish.textContent = 'Let it finish'; return; } auto = !auto; sweep = 0; fire = 0; finish.textContent = auto ? 'Stop it' : 'Let it finish'; });
new IntersectionObserver(([x]) => { visible = x.isIntersecting; }).observe(cv);
addEventListener('resize', size); size(); reset(); requestAnimationFrame(frame);

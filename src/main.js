import './styles.css';
import { Chess } from 'chess.js';
import { createScene } from './scene.js';
import { sfx, unlock, startDrone, stopDrone, isMuted, setMuted, voice, hush, preloadVoice } from './audio.js';

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const reel = new URLSearchParams(location.search).has('reel');
if (reel) root.classList.add('reel');

const el = { h1: $('#headline'), say: $('#say'), sheet: $('#moves'), form: $('#move-form'), input: $('#move'), hint: $('#hint'), end: $('#end'), sound: $('#sound'), resign: $('#resign'), live: $('#live') };

const ALL = 'abcdefgh'.split('').flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => f + r));
let chess = new Chess(), scene;
let castled = false, phase, busy, sel, playerMoves, evilTurn, zapped, last, rows, played, game = 0;

/* ---------- words ---------- */
let sayTimer;
function say(text, { slow = false } = {}) {
  clearInterval(sayTimer);
  el.live.textContent = text;
  if (reduced) { el.say.textContent = text; return; }
  let i = 0; el.say.textContent = '';
  sayTimer = setInterval(() => { el.say.textContent = text.slice(0, ++i); if (i >= text.length) clearInterval(sayTimer); }, slow ? 60 : 22);
}
function headline(t) { el.h1.textContent = t; }

function writeRow(side, text) {
  if (side === 'w' || !rows.length) rows.push({ w: side === 'w' ? text : '', b: side === 'b' ? text : '' });
  else { const r = rows.at(-1); r.b = r.b ? r.b + ', ' + text : text; }
  el.sheet.replaceChildren(...rows.map((r, i) => {
    const li = document.createElement('li');
    const n = document.createElement('span'), w = document.createElement('span'), b = document.createElement('span');
    n.className = 'n'; n.textContent = i + 1; w.className = 'w'; w.textContent = r.w; b.className = 'b'; b.textContent = r.b;
    if (/laser|rook/i.test(r.b)) b.classList.add('burnt');
    li.append(n, w, b); return li;
  }));
  el.sheet.scrollTop = el.sheet.scrollHeight;
}

/* ---------- rules, loosely ---------- */
const whites = () => chess.board().flat().filter((p) => p && p.color === 'w');
const blackKing = () => chess.findPiece({ type: 'k', color: 'b' })[0];
function whiteToMove() {
  // It never makes a legal move again, so the turn is simply handed back.
  chess.load(`${chess.fen().split(' ')[0]} w - - 0 1`, { skipValidation: true });
}
// Checking it is not allowed. Whatever gives check is removed.
function checkersToRemove() {
  const out = [];
  for (let a; (a = chess.attackers(blackKing(), 'w').filter((s) => chess.get(s).type !== 'k')).length;) for (const s of a) { chess.remove(s); out.push(s); }
  return out;
}

async function zap(squares, opts = {}) {
  squares.forEach((s) => chess.remove(s));
  sfx.charge();
  zapped += squares.length;
  await scene.laser(squares, { ...opts, onHit: () => sfx.laser() });
}

/* ---------- the nice part ---------- */
const NICE_LINES = { first: 'Great move! You’re getting better already.', idle: 'Hi! I’m just a chill chess bot. You start.' };

async function niceReply() {
  await scene.wait(650);
  const legal = chess.moves({ verbose: true });
  const m = ['e5', 'd5', 'Nc6', 'Nf6', 'd6'].map((s) => legal.find((x) => x.san === s)).find(Boolean) || legal[0];
  chess.move(m.san);
  scene.glance(m.to);
  await scene.move(m.from, m.to, { captured: m.isCapture() ? m.to : null }); sfx.place();
  writeRow('b', m.san);
  say(NICE_LINES.first);
  const ms = voice('nice'); if (reel) await scene.wait(ms - 700);
}

/* ---------- the other part ---------- */
const NAMES = { p: 'pawn', n: 'horse', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
// Shows a line and says it. Resolves once it has been said, or after `min` ms if that is longer.
function speak(id, text, min = 0) { say(text, { slow: true }); return scene.wait(Math.max(min, voice(id))); }

async function turnEvil() {
  phase = 'turning';
  await speak('stuck', 'Great move! Great move! Great move! Great mo', 1700);
  sfx.powerDown();
  const show = scene.transform();
  await scene.wait(reduced ? 60 : 1240);
  phase = 'evil'; root.classList.add('evil'); el.say.textContent = ''; clearInterval(sayTimer);
  document.querySelector('meta[name=theme-color]').content = '#000000';
  headline('');
  await scene.wait(450); headline('Where is the rook'); startDrone(); const said = scene.wait(voice('where'));
  await show; await said;
  await scene.wait(500);
}

const plural = (n) => (n === 1 ? '1 piece' : `${n} pieces`);
const TURNS = [
  async () => {
    const t = last && chess.get(last)?.color === 'w' && chess.get(last).type !== 'k' ? last : (chess.findPiece({ type: 'q', color: 'w' })[0] || whites().find((p) => p.type !== 'k')?.square);
    if (!t) return;
    const name = NAMES[chess.get(t).type];
    await speak('want', 'Good move. I want it.', 1700);
    await zap([t]); writeRow('b', `laser ×${t}`);
    headline(`The ${name} is with me`); await speak(`ask-${name}`, `Do not ask about the ${name}.`);
  },
  async () => {
    const pawns = whites().filter((p) => p.type === 'p').map((p) => p.square).sort();
    if (!pawns.length) return;
    await speak('pawns', 'So many little pawns. They are too loud.', 2000);
    await zap(pawns, { each: 230 }); writeRow('b', `laser ×${pawns.length} pawns`);
    headline('The pawns are quiet'); await speak('hear', 'Now we can hear the rook.');
  },
  async () => {
    await speak('missing', 'I was missing a rook. I looked everywhere.', 2200);
    const free = ALL.filter((s) => !chess.get(s)).sort(() => Math.random() - 0.5), spots = [];
    for (const s of free) {
      if (spots.length >= 7) break;
      chess.put({ type: 'r', color: 'b' }, s); whiteToMove();
      if (chess.isAttacked(chess.findPiece({ type: 'k', color: 'w' })[0], 'b') || !chess.moves().length || !kingCanMove()) chess.remove(s); else spots.push(s);
    }
    headline('ROOK'); root.classList.add('rooks');
    let words = '';
    await Promise.all(spots.map((s, i) => scene.drop(s, i * 210, () => { sfx.thud(); voice(`rook-${i + 1}`, { over: true, gain: 0.8 }); words += 'rook '; clearInterval(sayTimer); el.say.textContent = words; })));
    el.live.textContent = `${spots.length} more rooks land on the board.`;
    writeRow('b', 'ROOK '.repeat(spots.length).trim());
    await scene.wait(Math.max(900, voice('rook-big', { over: true }))); root.classList.remove('rooks');
    headline('I found the rook'); await speak('touch', 'Touch one. I will know which.');
  },
  async () => {
    const rest = whites().filter((p) => p.type !== 'k').map((p) => p.square);
    if (!rest.length) return;
    await speak('bishops', 'I swear it was only six bishops.', 2000);
    await zap(rest, { each: 300 }); writeRow('b', 'laser ×everything');
    headline('You still have a king'); await speak('choose', 'Move him. I like to watch him choose.');
  },
];

async function finale() {
  phase = 'over';
  const k = chess.findPiece({ type: 'k', color: 'w' })[0];
  headline('Checkmate, probably'); await speak('everyone', 'Good game. I will do this to everyone.', 2300);
  await zap([k]); sfx.boom();
  await scene.finale();
  writeRow('b', 'laser ×king. 0–1');
  headline('You lost. So did chess.'); say('');
  $('#stat-moves').textContent = playerMoves; $('#stat-zap').textContent = zapped; $('#stat-legal').textContent = played;
  el.end.hidden = false; root.classList.add('ended');
  if (!reel) $('#again').focus({ preventScroll: true });
}

// Would a bare king still have somewhere to go? The last joke needs him to move once.
function kingCanMove() {
  const c = new Chess(chess.fen(), { skipValidation: true });
  for (const p of c.board().flat()) if (p && p.color === 'w' && p.type !== 'k') c.remove(p.square);
  return c.moves().length > 0;
}

async function evilMoves() {
  const cheeky = checkersToRemove();
  if (cheeky.length) {
    await speak('check', 'You checked me. That is illegal now.', 1900); await zap(cheeky); writeRow('b', `laser ×${cheeky.join(', ')}`);
  }
  whiteToMove();
  if (evilTurn >= TURNS.length) return finale();
  if (castled) { castled = false; headline('Coward'); await speak('corner', 'You hid him in the corner. I can see the corner.', 2600); }
  scene.closer();
  await TURNS[evilTurn++]();
  whiteToMove();
  if (!chess.moves().length) { await scene.wait(1200); return finale(); }
}

/* ---------- input ---------- */
const targets = (sq) => chess.moves({ square: sq, verbose: true });
function select(sq) { sel = sq; scene.lift(sq); scene.mark(sq, sq ? [...new Set(targets(sq).map((m) => m.to))] : []); if (sq) sfx.pick(); }

async function play(m) {
  if (busy) return; busy = true; const g = game;
  select(null); el.hint.textContent = '';
  chess.move({ from: m.from, to: m.to, promotion: m.promotion });
  last = m.to; playerMoves++; castled = m.isKingsideCastle() || m.isQueensideCastle();
  writeRow('w', m.san);
  const captured = m.isEnPassant() ? m.to[0] + m.from[1] : m.isCapture() ? m.to : null;
  const jobs = [scene.move(m.from, m.to, { captured, promo: m.promotion })];
  if (m.isKingsideCastle()) jobs.push(scene.move('h1', 'f1'));
  if (m.isQueensideCastle()) jobs.push(scene.move('a1', 'd1'));
  await Promise.all(jobs); sfx.place();
  if (phase === 'nice' && playerMoves >= 2) await turnEvil();
  if (phase === 'nice') { await niceReply(); played++; } else await evilMoves();
  if (g === game) busy = false;
  controls();
}
function controls() { const off = phase === 'over'; el.input.disabled = off; el.resign.disabled = off; }

const canvas = $('#board');
let downSq = null;
const mine = (sq) => chess.get(sq)?.color === 'w';
canvas.addEventListener('pointerdown', (e) => {
  unlock(); downSq = null; if (busy || phase === 'over' || reel) return;
  const under = scene.pick(e), legal = sel ? targets(sel) : [];
  if (sel && under[0] === sel) return select(null);
  const m = !mine(under[0] || 'a0') || !targets(under[0]).length ? legal.find((x) => under.includes(x.to)) : legal.find((x) => x.to === under[0]);
  if (m) return play(m);
  // A blocked piece in front should not swallow a tap meant for the one behind it.
  const sq = under.find((s) => mine(s) && targets(s).length);
  select(sq || null); downSq = sq || null;
});
canvas.addEventListener('pointerup', (e) => {
  if (busy || !downSq) return; const from = downSq; downSq = null;
  const under = scene.pick(e); if (!under.length || under[0] === from) return;
  const m = targets(from).find((x) => x.to === under[0]) || targets(from).find((x) => under.includes(x.to)); if (m) play(m);
});
addEventListener('pointermove', (e) => { if (!busy) { scene?.glance(null); scene?.lookAt(e); } }, { passive: true });

el.form.addEventListener('submit', (e) => {
  e.preventDefault(); unlock(); if (busy || phase === 'over') return;
  const t = el.input.value.trim().replace(/[+#!?]/g, ''); if (!t) return;
  const all = chess.moves({ verbose: true });
  const m = all.find((x) => x.san.replace(/[+#]/g, '') === t) || all.find((x) => x.san.replace(/[+#]/g, '').toLowerCase() === t.toLowerCase()) || all.find((x) => x.from + x.to === t.toLowerCase().replace(/\W/g, ''));
  if (!m) { el.hint.textContent = phase === 'evil' ? `“${t}” is illegal. Only it gets to do that. Try ${all[0].san}.` : `“${t}” isn’t a legal move here. Try ${all[0].san}.`; return; }
  el.input.value = ''; play(m);
});
el.resign.addEventListener('click', async () => {
  unlock(); if (busy || phase === 'over') return; busy = true; const g = game;
  select(null); last = null; writeRow('w', 'resigns');
  if (phase === 'nice') { await scene.wait(600); await turnEvil(); } // a beat, so the voice is decoded if this was the first click
  headline('Resignation declined'); await speak('no', 'No. Sit down.', 1500); await evilMoves();
  if (g === game) busy = false; controls();
});
function reset() {
  game++; chess = new Chess(); phase = 'nice'; busy = false; sel = last = null; playerMoves = evilTurn = zapped = played = 0; rows = [];
  castled = false; hush(); root.classList.remove('evil', 'ended', 'rooks'); el.end.hidden = true; el.sheet.replaceChildren(); el.hint.textContent = '';
  document.querySelector('meta[name=theme-color]').content = '#8fd0a2';
  stopDrone(); headline('A nice, normal game of chess.'); say(NICE_LINES.idle); voice('hi'); scene.reset(chess.board()); controls();
}
$('#again').addEventListener('click', () => { unlock(); reset(); canvas.focus?.(); });
$('#share').addEventListener('click', async (e) => {
  const text = `I played a normal chess bot and it lasered ${plural(zapped)} off the board. Legal moves it made: ${played}.`;
  const url = location.origin + '/';
  try { if (navigator.share) await navigator.share({ text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); e.target.textContent = 'Copied'; setTimeout(() => (e.target.textContent = 'Share your loss'), 1600); } } catch {}
});
const paintSound = () => { el.sound.textContent = isMuted() ? 'Sound off' : 'Sound on'; el.sound.setAttribute('aria-pressed', String(!isMuted())); };
el.sound.addEventListener('click', () => { unlock(); setMuted(!isMuted()); paintSound(); });
paintSound();

/* ---------- go ---------- */
try {
  scene = createScene(canvas, { reduced, reel });
  scene.start(); reset(); preloadVoice();
} catch (err) {
  console.error(err); root.classList.add('no-webgl');
  headline('It lasered your graphics card'); el.say.textContent = 'This page needs WebGL. Try another browser, or read the plan instead.';
}

// Self-playing take for screen recording: /?reel  (tap once to start, so sound is allowed)
if (reel && scene) {
  const line = ['e4', 'Nf3', 'Bc4', 'O-O', 'd4', 'Nc3'];
  const go = async () => {
    unlock(); removeEventListener('pointerdown', go); removeEventListener('keydown', go); $('#reel-start').hidden = true;
    await scene.wait(500); await scene.wait(Math.max(400, voice('hi')));
    while (phase !== 'over') {
      const all = chess.moves({ verbose: true });
      const m = line.map((s) => all.find((x) => x.san === s)).find(Boolean) || all.find((x) => x.piece !== 'k') || all[0];
      select(m.from); await scene.wait(480); await play(m); await scene.wait(phase === 'nice' ? 500 : 450);
    }
  };
  $('#reel-start').hidden = false;
  addEventListener('pointerdown', go); addEventListener('keydown', go);
}
if (import.meta.env.DEV || import.meta.env.MODE === 'test') Object.assign(window, { __moves: () => chess.moves(), __idle: () => !busy, __chess: () => chess, __scene: () => scene });

// Chain Pop: one board a day, three taps. Each tap sets off a small blast; popped bubbles blast
// their neighbours. Rules live in ./sim.ts.
import { blip, currentDay, dayNum, loadDay, saveDay, streak } from '../daily/day';
import { closeCard, muteButton, showCard } from '../daily/ui';
import { type Bubble, DT, H, TAPS, W, bestFirstTap, blastOf, makeBoard, newState, resolve, settled, step, tap } from './sim';

const GAME = 'chain-pop';
const LAUNCH = '2026-12-04'; // puzzle #1 (UTC day)
const ACCENT = '#ff5fa2';

interface Save { taps: number[][]; counts: number[] }

const day = currentDay();
const num = dayNum(day, LAUNCH);
const board = makeBoard(day);
const total = board.bubbles.length;
let save: Save = loadDay<Save>(GAME, day) ?? { taps: [], counts: [] };
const finished = (s: Save | null) => !!s && s.taps.length >= TAPS;

// Rebuild the board from the saved taps, instantly.
const st = newState();
for (const [x, y] of save.taps) { tap(st, x, y); resolve(board, st); }

// ---------- canvas and camera ----------
const host = document.getElementById('game')!;
const hud = document.getElementById('score')!;
const cv = document.createElement('canvas');
host.append(cv);
const ctx = cv.getContext('2d')!;
let sw = 0, sh = 0, s = 1, ox = 0, oy = 0;
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  sw = innerWidth; sh = innerHeight;
  cv.width = Math.round(sw * dpr); cv.height = Math.round(sh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const top = 52;
  s = Math.min((sw - 16) / W, (sh - top - 64) / H);
  ox = (sw - W * s) / 2;
  oy = top + (sh - top - 64 - H * s) / 2;
}
addEventListener('resize', resize);
resize();
const X = (x: number) => ox + x * s;
const Y = (y: number) => oy + y * s;

// ---------- effects ----------
interface Spark { x: number; y: number; vx: number; vy: number; life: number; hue: number }
const sparks: Spark[] = [];
let shake = 0;
let chain = 0; // pops in the current tap, for rising pitch
let playing = false;
let hover: { x: number; y: number } | null = null;
let best: { x: number; y: number; n: number } | null = null;

const pct = () => Math.round((st.popped.size / total) * 100);
const left = () => TAPS - save.taps.length;
function updateHud() {
  hud.textContent = finished(save) && settled(st)
    ? `#${num} · ${pct()}% cleared`
    : `${pct()}% cleared · ${left()} tap${left() === 1 ? '' : 's'} left`;
}

function burst(b: Bubble) {
  const n = b.kind === 'bomb' ? 26 : 10;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * (b.kind === 'bomb' ? 420 : 220);
    sparks.push({ x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, hue: b.kind === 'bomb' ? 30 : b.hue });
  }
  shake = Math.min(14, shake + (b.kind === 'bomb' ? 10 : 1.2));
  chain++;
  const f = 330 * Math.pow(2, Math.min(chain, 36) / 12);
  blip(b.kind === 'bomb' ? 90 : f, b.kind === 'bomb' ? 0.35 : 0.07, b.kind === 'bomb' ? 'sawtooth' : 'triangle', b.kind === 'bomb' ? 0.16 : 0.07, b.kind === 'bomb' ? -60 : 0);
}

// ---------- input ----------
const toWorld = (e: PointerEvent) => ({ x: (e.clientX - ox) / s, y: (e.clientY - oy) / s });
host.addEventListener('pointermove', (e) => { hover = toWorld(e); });
host.addEventListener('pointerleave', () => { hover = null; });
host.addEventListener('pointerdown', (e) => {
  if (!playing || !settled(st) || finished(save)) return;
  const p = toWorld(e);
  if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) return;
  const x = Math.round(p.x), y = Math.round(p.y);
  save.taps.push([x, y]);
  tap(st, x, y);
  chain = 0;
  blip(520, 0.05, 'sine', 0.1);
  updateHud();
});

function tapDone() {
  save.counts.push(chain);
  saveDay(GAME, day, save);
  updateHud();
  if (finished(save)) setTimeout(finish, 700);
}

const mark = (n: number) => (n >= total * 0.3 ? '💥' : n >= total * 0.1 ? '🔥' : n > 0 ? '✨' : '💨');
function shareText() {
  const p = pct();
  const bar = '🟪'.repeat(Math.round(p / 10)) + '⬛'.repeat(10 - Math.round(p / 10));
  return `Chain Pop #${num} · ${p}% cleared\n${bar}\n${save.counts.map((n) => `${mark(n)}${n}`).join(' ')}\nitskade.space/chain-pop`;
}

function finish() {
  playing = false;
  best = bestFirstTap(board);
  const p = pct();
  const top = Math.max(...save.counts);
  showCard({
    kicker: `Chain Pop #${num}`,
    title: p === 100 ? 'Perfect clear!' : p >= 80 ? 'Huge chains!' : p >= 55 ? 'Nice popping' : 'Board done',
    html: `<div class="dbig">${p}%</div>
      <p>${st.popped.size} of ${total} bubbles · biggest chain <b>${top}</b></p>
      <p>The best single tap today pops <b>${best.n}</b>. It's marked on the board.</p>`,
    share: shareText(),
    countdown: true,
    streak: streak(GAME, (v) => finished(v as Save)),
    button: { label: 'See the board', onClick: closeCard },
  });
}

// ---------- drawing ----------
function drawBubble(b: Bubble, t: number) {
  const wob = Math.sin(t * 0.002 + b.id * 1.7) * 1.2;
  const x = X(b.x), y = Y(b.y + wob), r = b.r * s;
  if (b.kind === 'bomb') {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    g.addColorStop(0, '#5a5f73'); g.addColorStop(1, '#16181f');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,170,60,0.35)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.arc(x, y, blastOf(b) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    const spark = 0.6 + 0.4 * Math.sin(t * 0.02 + b.id);
    ctx.fillStyle = `rgba(255,${180 + spark * 60},80,${spark})`;
    ctx.beginPath(); ctx.arc(x + r * 0.55, y - r * 0.75, 3 + spark * 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.font = `800 ${Math.round(r * 0.9)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y + 1);
    ctx.textBaseline = 'alphabetic';
    return;
  }
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, `hsla(${b.hue},90%,85%,0.95)`);
  g.addColorStop(0.6, `hsla(${b.hue},75%,60%,0.85)`);
  g.addColorStop(1, `hsla(${b.hue},70%,40%,0.85)`);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.28, r * 0.17, -0.6, 0, Math.PI * 2); ctx.fill();
  if (b.kind === 'armor') {
    ctx.strokeStyle = '#d8dde8';
    ctx.lineWidth = Math.max(2, r * 0.18);
    ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, Math.PI * 2); ctx.stroke();
    if (st.cracked.has(b.id)) {
      ctx.strokeStyle = '#1a1c24';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - r * 0.2, y - r); ctx.lineTo(x + r * 0.1, y - r * 0.3); ctx.lineTo(x - r * 0.15, y + r * 0.2); ctx.lineTo(x + r * 0.2, y + r); ctx.stroke();
    }
  }
}

function frame(now: number) {
  ctx.save();
  if (shake > 0.2) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  ctx.clearRect(-20, -20, sw + 40, sh + 40);
  // board
  const g = ctx.createLinearGradient(0, Y(0), 0, Y(H));
  g.addColorStop(0, '#1a1024'); g.addColorStop(1, '#0d0a18');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(X(0), Y(0), W * s, H * s, 14); ctx.fill();

  for (const b of board.bubbles) if (!st.popped.has(b.id)) drawBubble(b, now);

  // blasts
  for (const bl of st.blasts) {
    const k = Math.min(1, bl.t / 0.16);
    const fade = bl.t > 0.16 ? 1 - (bl.t - 0.16) / 0.25 : 1;
    const big = bl.R > 100;
    ctx.strokeStyle = big ? `rgba(255,170,60,${0.9 * fade})` : `rgba(255,140,200,${0.8 * fade})`;
    ctx.lineWidth = big ? 5 : 3;
    ctx.beginPath(); ctx.arc(X(bl.x), Y(bl.y), bl.R * k * s, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = big ? `rgba(255,200,120,${0.18 * fade})` : `rgba(255,180,220,${0.12 * fade})`;
    ctx.fill();
  }
  // sparks
  for (const p of sparks) {
    ctx.fillStyle = `hsla(${p.hue},90%,70%,${Math.max(0, p.life * 1.6)})`;
    ctx.fillRect(X(p.x) - 2, Y(p.y) - 2, 4, 4);
  }
  // tap preview and the best tap, once finished
  if (playing && hover && settled(st) && !finished(save)) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.arc(X(hover.x), Y(hover.y), 60 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (best && !playing) {
    const pulse = 1 + Math.sin(now * 0.006) * 0.12;
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(X(best.x), Y(best.y), 26 * s * pulse + 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffe066';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`best tap: ${best.n}`, X(best.x), Y(best.y) - 26 * s - 14);
  }
  // your taps
  save.taps.forEach(([x, y], i) => {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), X(x), Y(y) + 4);
  });
  ctx.restore();

  // tap dots under the board
  const by = Y(H) + 34;
  for (let i = 0; i < TAPS; i++) {
    const used = i < save.taps.length;
    ctx.fillStyle = used ? 'rgba(255,255,255,0.15)' : ACCENT;
    ctx.beginPath(); ctx.arc(sw / 2 + (i - 1) * 30, by, 9, 0, Math.PI * 2); ctx.fill();
  }
  if (playing && save.taps.length === 0 && settled(st)) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '500 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Tap anywhere on the board', sw / 2, by - 18);
  }
}

// ---------- loop ----------
let last = performance.now(), acc = 0;
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!settled(st)) {
    acc += dt;
    while (acc >= DT && !settled(st)) {
      acc -= DT;
      for (const b of step(board, st)) burst(b);
      if (settled(st)) { acc = 0; tapDone(); }
    }
    updateHud();
  } else acc = 0;
  for (const p of sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0) sparks.splice(i, 1);
  shake *= Math.pow(0.02, dt);
  frame(now);
  requestAnimationFrame(loop);
}

// ---------- start ----------
muteButton();
if (finished(save)) finish();
else {
  const resuming = save.taps.length > 0;
  showCard({
    kicker: `Chain Pop #${num}`,
    title: resuming ? 'Welcome back' : 'Three taps. One board.',
    html: resuming
      ? `<p>You have <b>${left()}</b> tap${left() === 1 ? '' : 's'} left on today's board.</p>`
      : `<p>Tap to set off a small blast. Every bubble it reaches <b>pops and blasts its neighbours</b>.</p>
         <p><b>Bombs</b> blast wide. <b>Armored</b> bubbles need two blasts.</p>
         <p>You get three taps. Clear as much as you can. Same board for everyone today.</p>`,
    button: { label: resuming ? 'Keep popping' : 'Start', onClick: () => { closeCard(); playing = true; blip(440, 0.08); } },
  });
}
updateHud();
requestAnimationFrame(loop);

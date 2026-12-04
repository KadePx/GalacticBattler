// Orbit Golf: five holes a day across a starfield. Drag back anywhere and let go to shoot;
// planets bend the ball, suns burn it, the wormhole takes it. Rules live in ./sim.ts.
import { blip, currentDay, dayNum, loadDay, saveDay, streak } from '../daily/day';
import { closeCard, muteButton, showCard } from '../daily/ui';
import {
  type Ball, type Ending, type Hole, BALL_R, CUP_R, DT, H, HOLES, MAX_DRAG, MAX_STROKES, W, launch, makeHoles, preview, step,
} from './sim';

const GAME = 'orbit-golf';
const LAUNCH = '2026-12-04'; // puzzle #1 (UTC day)
const ACCENT = '#6fd3ff';

interface Save {
  holes: number[]; // strokes on each finished hole
  strokes: number; // on the current hole
  ball: { x: number; y: number } | null; // where it rests on the current hole
  shots: number[][][]; // every pull [dx, dy] per hole, for checking a round later
}

const day = currentDay();
const num = dayNum(day, LAUNCH);
const holes = makeHoles(day);
const totalPar = holes.reduce((s, h) => s + h.par, 0);
let save: Save = loadDay<Save>(GAME, day) ?? { holes: [], strokes: 0, ball: null, shots: [] };
const finished = (s: Save | null) => !!s && s.holes.length >= HOLES;

// ---------- canvas and camera ----------
const host = document.getElementById('game')!;
const hud = document.getElementById('score')!;
const cv = document.createElement('canvas');
host.append(cv);
const ctx = cv.getContext('2d')!;
let sw = 0, sh = 0, s = 1, ox = 0, oy = 0;
let stars: { x: number; y: number; z: number; t: number }[] = [];

function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  sw = innerWidth; sh = innerHeight;
  cv.width = Math.round(sw * dpr); cv.height = Math.round(sh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const top = 52;
  s = Math.min((sw - 16) / W, (sh - top - 10) / H);
  ox = (sw - W * s) / 2;
  oy = top + (sh - top - 10 - H * s) / 2;
  const r = Math.random;
  stars = Array.from({ length: Math.round((sw * sh) / 2600) }, () => ({ x: r() * sw, y: r() * sh, z: r(), t: r() * 6 }));
}
addEventListener('resize', resize);
resize();
const X = (x: number) => ox + x * s;
const Y = (y: number) => oy + y * s;

// ---------- play state ----------
type Phase = 'intro' | 'aim' | 'fly' | 'sunk' | 'done';
let phase: Phase = 'intro';
let hole: Hole = holes[Math.min(save.holes.length, HOLES - 1)];
const ball: Ball = { x: 0, y: 0, vx: 0, vy: 0 };
let shotFrom = { x: 0, y: 0 };
let flight = { t: 0, still: 0 };
let trail: { x: number; y: number }[] = [];
let drag: { sx: number; sy: number; cx: number; cy: number } | null = null;
let toast: { text: string; sub: string; t: number } | null = null;
let sinkT = 0;

function placeBall() {
  hole = holes[save.holes.length];
  const at = save.ball ?? hole.tee;
  ball.x = at.x; ball.y = at.y; ball.vx = ball.vy = 0;
  trail = [];
}

function updateHud() {
  if (phase === 'done' || phase === 'intro' && finished(save)) {
    const t = save.holes.reduce((a, b) => a + b, 0);
    hud.textContent = `#${num} · ${t} strokes (${vsPar(t - totalPar)})`;
    return;
  }
  const i = Math.min(save.holes.length, HOLES - 1);
  hud.textContent = `Hole ${i + 1}/${HOLES} · Par ${holes[i].par} · Shot ${save.strokes + 1}`;
}

const vsPar = (d: number) => (d === 0 ? 'E' : d > 0 ? `+${d}` : String(d));
function holeName(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in one!';
  const d = strokes - par;
  return ({ [-3]: 'Albatross!', [-2]: 'Eagle!', [-1]: 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' } as Record<number, string>)[d] ?? `${vsPar(d)}`;
}
const holeMark = (strokes: number, par: number) =>
  strokes === 1 ? '🌟' : strokes < par ? '🟢' : strokes === par ? '⚪' : strokes === par + 1 ? '🟠' : '🔴';

// ---------- input ----------
host.addEventListener('pointerdown', (e) => {
  if (phase !== 'aim') return;
  try { host.setPointerCapture(e.pointerId); } catch { /* not all pointers can be captured; the drag still works */ }
  drag = { sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY };
});
host.addEventListener('pointermove', (e) => {
  if (drag) { drag.cx = e.clientX; drag.cy = e.clientY; }
});
const endDrag = () => {
  if (!drag || phase !== 'aim') { drag = null; return; }
  const dx = (drag.cx - drag.sx) / s, dy = (drag.cy - drag.sy) / s;
  drag = null;
  if (Math.hypot(dx, dy) < 12) return; // a tap, not a shot
  shoot(dx, dy);
};
host.addEventListener('pointerup', endDrag);
host.addEventListener('pointercancel', () => { drag = null; });

function shoot(dx: number, dy: number) {
  const v = launch(dx, dy);
  shotFrom = { x: ball.x, y: ball.y };
  ball.vx = v.vx; ball.vy = v.vy;
  flight = { t: 0, still: 0 };
  trail = [];
  save.strokes++;
  (save.shots[save.holes.length] ??= []).push([Math.round(dx * 10) / 10, Math.round(dy * 10) / 10]);
  phase = 'fly';
  blip(220 + Math.min(1, Math.hypot(dx, dy) / MAX_DRAG) * 440, 0.12, 'triangle', 0.15, 200);
  updateHud();
}

function land(end: Ending) {
  const par = hole.par;
  if (end === 'cup') {
    phase = 'sunk';
    sinkT = 0;
    toast = { text: holeName(save.strokes, par), sub: `${save.strokes} stroke${save.strokes === 1 ? '' : 's'}`, t: 0 };
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.14, 'sine', 0.13), i * 70));
    save.holes.push(save.strokes);
    save.strokes = 0;
    save.ball = null;
    saveDay(GAME, day, save);
    setTimeout(nextHole, 1500);
    return;
  }
  if (end === 'out' || end === 'burn') {
    save.strokes++; // penalty
    ball.x = shotFrom.x; ball.y = shotFrom.y; ball.vx = ball.vy = 0;
    trail = [];
    toast = { text: end === 'burn' ? 'Burned up' : 'Lost in space', sub: '+1 stroke', t: 0 };
    blip(180, 0.3, 'sawtooth', 0.1, -120);
  } else blip(140, 0.06, 'sine', 0.08);
  save.ball = { x: Math.round(ball.x * 100) / 100, y: Math.round(ball.y * 100) / 100 };
  if (save.strokes >= MAX_STROKES) {
    toast = { text: 'Picked up', sub: `${MAX_STROKES} strokes`, t: 0 };
    save.holes.push(MAX_STROKES);
    save.strokes = 0;
    save.ball = null;
    saveDay(GAME, day, save);
    phase = 'sunk';
    sinkT = 1;
    setTimeout(nextHole, 1500);
    return;
  }
  saveDay(GAME, day, save);
  phase = 'aim';
  updateHud();
}

function nextHole() {
  if (save.holes.length >= HOLES) return finish();
  placeBall();
  phase = 'aim';
  toast = { text: `Hole ${save.holes.length + 1}`, sub: `Par ${hole.par}`, t: 0 };
  updateHud();
}

function shareText() {
  const t = save.holes.reduce((a, b) => a + b, 0);
  return `Orbit Golf #${num} ⛳ ${t} (${vsPar(t - totalPar)})\n${save.holes.map((n, i) => holeMark(n, holes[i].par)).join('')}\nitskade.space/orbit-golf`;
}

function finish() {
  phase = 'done';
  updateHud();
  const t = save.holes.reduce((a, b) => a + b, 0);
  const rows = save.holes.map((n, i) => `<span title="${holeName(n, holes[i].par)}">${holeMark(n, holes[i].par)} ${n}</span>`).join(' &nbsp;');
  showCard({
    kicker: `Orbit Golf #${num}`,
    title: t <= totalPar - 3 ? 'Stellar round!' : t <= totalPar ? 'Nice round' : 'Round complete',
    html: `<div class="dbig">${t}</div><p>${vsPar(t - totalPar)} against par ${totalPar}</p><p>${rows}</p>`,
    share: shareText(),
    countdown: true,
    streak: streak(GAME, (v) => finished(v as Save)),
    button: { label: 'See the field', onClick: closeCard },
  });
}

// ---------- drawing ----------
function drawBody(b: Hole['bodies'][number], t: number) {
  const x = X(b.x), y = Y(b.y), r = b.r * s;
  // the reach of its pull, as faint rings
  ctx.strokeStyle = b.sun ? 'rgba(255,150,60,0.10)' : `hsla(${b.hue},60%,70%,0.08)`;
  ctx.lineWidth = 1;
  for (let k = 1; k <= 3; k++) {
    ctx.beginPath(); ctx.arc(x, y, r * (1 + k * 0.55 * (b.g / 1500)), 0, Math.PI * 2); ctx.stroke();
  }
  if (b.sun) {
    const flick = 1 + Math.sin(t * 0.008) * 0.04;
    const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 2.4 * flick);
    glow.addColorStop(0, 'rgba(255,200,80,0.55)');
    glow.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r * 2.4 * flick, 0, Math.PI * 2); ctx.fill();
    const core = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    core.addColorStop(0, '#fff6c8'); core.addColorStop(0.5, '#ffc23d'); core.addColorStop(1, '#ff6a1f');
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    return;
  }
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, `hsl(${b.hue},60%,68%)`);
  g.addColorStop(1, `hsl(${(b.hue + 30) % 360},45%,22%)`);
  if (b.ring) {
    ctx.strokeStyle = `hsla(${(b.hue + 60) % 360},50%,75%,0.55)`;
    ctx.lineWidth = Math.max(2, r * 0.08);
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.6, r * 0.42, -0.35, Math.PI, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  if (b.ring) {
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.6, r * 0.42, -0.35, 0, Math.PI); ctx.stroke();
  }
}

function drawCup(t: number) {
  const x = X(hole.cup.x), y = Y(hole.cup.y), r = CUP_R * s;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(40,120,170,0.5)'); g.addColorStop(1, 'rgba(111,211,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    const a = t * 0.003 + (k * Math.PI * 2) / 3;
    ctx.beginPath(); ctx.arc(x, y, r * (0.7 + k * 0.25), a, a + 2.2); ctx.stroke();
  }
}

function frame(now: number) {
  ctx.clearRect(0, 0, sw, sh);
  // stars
  for (const st of stars) {
    const a = 0.35 + 0.35 * Math.sin(now * 0.0015 + st.t);
    ctx.fillStyle = `rgba(220,230,255,${a * (0.4 + st.z * 0.6)})`;
    const z = 0.6 + st.z * 1.4;
    ctx.fillRect(st.x, st.y, z, z);
  }
  // field edge
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.setLineDash([6, 8]);
  ctx.strokeRect(X(0), Y(0), W * s, H * s);
  ctx.setLineDash([]);

  for (const b of hole.bodies) drawBody(b, now);
  drawCup(now);
  // tee
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.arc(X(hole.tee.x), Y(hole.tee.y), 18 * s, 0, Math.PI * 2); ctx.stroke();

  // trail
  if (trail.length > 1) {
    for (let i = 1; i < trail.length; i++) {
      ctx.strokeStyle = `rgba(111,211,255,${(i / trail.length) * 0.6})`;
      ctx.lineWidth = Math.max(1, BALL_R * s * 0.6 * (i / trail.length));
      ctx.beginPath(); ctx.moveTo(X(trail[i - 1].x), Y(trail[i - 1].y)); ctx.lineTo(X(trail[i].x), Y(trail[i].y)); ctx.stroke();
    }
  }

  // aim
  if (drag && phase === 'aim') {
    const dx = (drag.cx - drag.sx) / s, dy = (drag.cy - drag.sy) / s;
    const len = Math.hypot(dx, dy);
    if (len > 12) {
      const k = Math.min(1, MAX_DRAG / len);
      const pull = Math.min(1, len / MAX_DRAG);
      ctx.strokeStyle = `hsl(${200 - pull * 170},90%,65%)`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(X(ball.x), Y(ball.y)); ctx.lineTo(X(ball.x + dx * k), Y(ball.y + dy * k)); ctx.stroke();
      const pts = preview(hole, ball, launch(dx, dy));
      pts.forEach((p, i) => {
        ctx.fillStyle = `rgba(255,255,255,${0.85 - (i / pts.length) * 0.7})`;
        ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 2.6, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = '#fff';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(pull * 100)}%`, X(ball.x), Y(ball.y) + 34);
    }
  }

  // ball
  let br = BALL_R * s;
  if (phase === 'sunk') br *= Math.max(0, 1 - sinkT * 2);
  if (br > 0.5) {
    ctx.shadowColor = ACCENT; ctx.shadowBlur = 12;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(X(ball.x), Y(ball.y), br, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  if (phase === 'aim' && !drag && save.strokes === 0 && save.holes.length === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '500 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Drag back anywhere, let go to shoot', sw / 2, Math.min(sh - 24, Y(hole.tee.y) + 60));
  }

  // toast
  if (toast) {
    const a = Math.min(1, (1.6 - toast.t) * 2);
    if (a <= 0) toast = null;
    else {
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.fillText(toast.text, sw / 2, sh * 0.42);
      ctx.fillStyle = ACCENT;
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText(toast.sub, sw / 2, sh * 0.42 + 28);
      ctx.globalAlpha = 1;
    }
  }
}

// ---------- loop ----------
let last = performance.now(), acc = 0;
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (toast) toast.t += dt;
  if (phase === 'fly') {
    acc += dt;
    while (acc >= DT && phase === 'fly') {
      acc -= DT;
      const end = step(hole, ball, flight);
      if (flight.t % (DT * 3) < DT) {
        trail.push({ x: ball.x, y: ball.y });
        if (trail.length > 60) trail.shift();
      }
      if (end) { acc = 0; land(end); }
    }
  } else acc = 0;
  if (phase === 'sunk') {
    sinkT += dt;
    ball.x += (hole.cup.x - ball.x) * Math.min(1, dt * 10);
    ball.y += (hole.cup.y - ball.y) * Math.min(1, dt * 10);
  }
  frame(now);
  requestAnimationFrame(loop);
}

// ---------- start ----------
muteButton();
if (finished(save)) {
  hole = holes[HOLES - 1];
  ball.x = hole.cup.x; ball.y = hole.cup.y;
  phase = 'done';
  finish();
} else {
  placeBall();
  const resuming = save.holes.length > 0 || save.strokes > 0;
  showCard({
    kicker: `Orbit Golf #${num}`,
    title: resuming ? 'Welcome back' : 'Five holes in orbit',
    html: resuming
      ? `<p>You are on hole <b>${save.holes.length + 1}</b> of ${HOLES}.</p>`
      : `<p><b>Drag back anywhere</b> and let go to shoot. The dots show where the ball starts to go.</p>
         <p>Planets pull the ball. <b>Suns burn it</b> and lost balls come back: +1 stroke.</p>
         <p>Sink it in the wormhole. Par today is <b>${totalPar}</b>, same holes for everyone.</p>`,
    button: { label: resuming ? 'Keep playing' : 'Tee off', onClick: () => { closeCard(); phase = 'aim'; updateHud(); blip(440, 0.08); } },
  });
}
updateHud();
requestAnimationFrame(loop);

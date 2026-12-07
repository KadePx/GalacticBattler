// Orbit Golf: five holes a day across a starfield. Drag back anywhere and let go to shoot;
// planets bend the ball, suns burn it, the wormhole takes it. Rules live in ./sim.ts.
import { blip, buzz, currentDay, dayNum, hash, link, loadDay, saveDay, stats } from '../daily/day';
import { beatPct, boardHtml, histHtml, me, nameFormHtml, wireNameForm } from '../daily/online';
import { markDone } from '../daily/trio';
import { type Card, closeCard, muteButton, showCard } from '../daily/ui';
import {
  type Ball, type Ending, type Flight, type Hole, type HoleState, type Moment,
  BALL_R, CUP_R, DT, GATE_R, H, HOLES, K, MAX_DRAG, MAX_STROKES, MIN_PULL, MOMENT_ICON, PREVIEW, STAR_R, W,
  holeScore, holeState, launch, makeHoles, moments, moonAt, newFlight, playHole, preview, quantize, replayRound, step, twistOf,
} from './sim';

const GAME = 'orbit-golf';
const LAUNCH = '2026-12-04'; // puzzle #1 (UTC day)
const ACCENT = '#6fd3ff';
const SAVE_V = 3; // the rules changed under older saves (v3: a ball resting off the field is lost): they can't be replayed

interface Save {
  v: number;
  holes: number[]; // score on each finished hole
  shots: number[][][]; // every pull [dx, dy] per hole: the round, exactly as the server will replay it
  notes: string[]; // the best moment on each finished hole ('' for none)
}

const day = currentDay();
const num = dayNum(day, LAUNCH);
const holes = makeHoles(day);
const twist = twistOf(day);
const totalPar = holes.reduce((s, h) => s + h.par, 0);
const finished = (s: unknown) => !!s && Array.isArray((s as Save).holes) && (s as Save).holes.length >= HOLES;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function loadSave(): Save {
  const fresh: Save = { v: SAVE_V, holes: [], shots: [], notes: [] };
  const s = loadDay<Save>(GAME, day);
  if (!s || s.v !== SAVE_V || !Array.isArray(s.shots)) return fresh;
  // The shots are the truth: replay them for the scores. (A reload during the shot that holed out saves the
  // shot but not yet the score; going by the replay keeps that hole rather than throwing the round away.)
  while (s.shots.length && !(s.shots[s.shots.length - 1]?.length > 0)) s.shots.pop();
  const rep = replayRound(holes, s.shots, { partial: true });
  if (typeof rep === 'string') return fresh;
  s.holes = rep.strokes;
  s.notes = Array.isArray(s.notes) ? s.notes.slice(0, s.holes.length) : [];
  while (s.notes.length < s.holes.length) s.notes.push('');
  return s;
}
let save = loadSave();

// ---------- online: the leaderboard, and everyone's shots replayed from their pulls ----------
interface TrailHole { shots: { x: number; y: number }[][]; strokes: number; first: { x: number; y: number } | null }
interface Trail { name: string; me: boolean; hue: number; holes: TrailHole[] }
let others: Trail[] = []; // everyone else's rounds, on the holes you have finished
let mine: Trail | null = null; // yours, replayed here
let firsts: ({ x: number; y: number } | null)[][] = []; // where others' first shot on each hole came to rest
const MAX_REPLAYS = 40; // rounds replayed for the swarm (the best ones first; the server sends no more)
const allTrails = () => (mine ? [...others, mine] : others);
const SWARM_T = 3.2; // seconds for everyone's shots on a hole to play out

async function api<T>(url: string, init?: RequestInit): Promise<T | { error: string }> {
  try {
    const r = await fetch(url, init);
    const j = await r.json();
    return r.ok ? (j as T) : { error: String(j.error ?? r.status) };
  } catch {
    return { error: 'offline' };
  }
}

function toTrail(name: string, isMe: boolean, shots: unknown): Trail | null {
  const rep = replayRound(holes, shots, { paths: true, partial: isMe });
  if (typeof rep === 'string') return null;
  return {
    name, me: isMe, hue: hash(name) % 360,
    holes: rep.paths.map((sh, i) => ({
      shots: sh, strokes: rep.strokes[i],
      first: rep.ends[i][0] === 'rest' ? sh[0][sh[0].length - 1] : null, // where their first shot came to rest
    })),
  };
}
const myTrail = () => { mine = toTrail(me().name || 'YOU', true, save.shots); };

let loading = 0;
async function loadTrails() {
  const ask = ++loading;
  // Others' shots only on the holes you have finished (the server cuts the rest off).
  const r = await api<{ firsts?: unknown; trails?: { name: string; shots: unknown; me: boolean }[] }>(`/api/orbit?day=${day}&player=${me().id}&trails=1&upto=${save.holes.length}`);
  if ('error' in r || ask !== loading) return;
  if (Array.isArray(r.firsts)) {
    firsts = r.firsts.filter(Array.isArray).map((f: unknown[]) => f.map((p) => (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? { x: Number(p[0]), y: Number(p[1]) } : null)));
  }
  if (!r.trails) return;
  // Replay them a few per frame: dozens of rounds at once would stall the page.
  const list = r.trails.filter((t) => !t.me).slice(0, MAX_REPLAYS);
  const got: Trail[] = [];
  for (let i = 0; i < list.length; i++) {
    const t = toTrail(String(list[i].name), false, list[i].shots);
    if (t) got.push(t);
    if (i % 4 === 3) await new Promise(requestAnimationFrame);
    if (ask !== loading) return;
  }
  others = got;
}

// ---------- canvas and camera ----------
const host = document.getElementById('game')!;
const hud = document.getElementById('score')!;
const twistEl = document.getElementById('twist')!;
const cv = document.createElement('canvas');
host.append(cv);
const ctx = cv.getContext('2d')!;
let sw = 0, sh = 0, s = 1, ox = 0, oy = 0;
let stars: { x: number; y: number; z: number; t: number }[] = [];
const cam = { x: W / 2, y: H / 2, z: 1 }; // the camera eases toward the cup when the ball is near it
const shake = { a: 0, x: 0, y: 0 };

function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  sw = innerWidth; sh = innerHeight;
  cv.width = Math.round(sw * dpr); cv.height = Math.round(sh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Room for the HUD above the field and a strip of hint text below it, so the tee ball never sits on the
  // bottom edge under the hints.
  const top = 66, bottom = 40;
  s = Math.min((sw - 16) / W, (sh - top - bottom) / H);
  ox = (sw - W * s) / 2;
  oy = top + (sh - top - bottom - H * s) / 2;
  const r = Math.random;
  stars = Array.from({ length: Math.round((sw * sh) / 2600) }, () => ({ x: r() * sw, y: r() * sh, z: r(), t: r() * 6 }));
}
addEventListener('resize', resize);
resize();
const S = () => s * cam.z; // screen pixels per world unit, right now
const X = (x: number) => ox + (W * s) / 2 + (x - cam.x) * S() + shake.x;
const Y = (y: number) => oy + (H * s) / 2 + (y - cam.y) * S() + shake.y;
/** The ball is drawn at least this big, so it reads on a phone. */
const ballPx = () => Math.max(BALL_R * S(), 7.5);
/** Baseline for hint text: in the strip under the field (camera at rest), never off the screen. */
const footY = () => Math.min(sh - 14, oy + H * s + 26);

// ---------- play state ----------
type Phase = 'intro' | 'aim' | 'fly' | 'sunk' | 'swarm' | 'done' | 'view';
let phase: Phase = 'intro';
let hi = Math.min(save.holes.length, HOLES - 1); // the hole being played
let hole: Hole = holes[hi];
let hs: HoleState = holeState(hole);
let strokes = 0; // on the current hole, penalties included
const ball: Ball = { x: 0, y: 0, vx: 0, vy: 0 };
let shotFrom = { x: 0, y: 0 };
let flight: Flight = newFlight();
let path: { x: number; y: number }[] = []; // this shot, for spotting moments
let trail: { x: number; y: number; v: number }[] = [];
let drag: { id: number; sx: number; sy: number; cx: number; cy: number } | null = null;
let fast = false; // tap during a flight to speed it up
let whooshed = new Set<number>();
let touched = false; // the ghost drag shows until the first touch
let sinkT = 0;
let swarm: { hole: number; t: number } | null = null; // everyone's shots on a hole, playing out

interface Callout { text: string; sub: string; t: number; life: number; big: boolean; color: string }
let callout: Callout | null = null;
const say = (text: string, sub = '', big = false, color = '#fff') => { callout = { text, sub, t: 0, life: big ? 2.4 : 1.6, big, color }; };

interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; spin?: { cx: number; cy: number; a: number; r: number; w: number } }
let sparks: Spark[] = [];
let flash = 0, flashColor = '255,180,80';

/** Put the ball where this hole's saved shots leave it (moons and star too). */
function placeBall() {
  hi = save.holes.length;
  hole = holes[hi];
  const p = playHole(hole, save.shots[hi] ?? []);
  if (typeof p === 'string' || p.done) {
    // Can't happen with a checked save; start the hole over rather than get stuck.
    save.shots[hi] = [];
    hs = holeState(hole); strokes = 0;
    ball.x = hole.tee.x; ball.y = hole.tee.y;
  } else {
    hs = p.hs; strokes = p.strokes;
    ball.x = p.ball.x; ball.y = p.ball.y;
  }
  ball.vx = ball.vy = 0;
  trail = [];
}

const vsPar = (d: number) => (d === 0 ? 'E' : d > 0 ? `+${d}` : `−${-d}`);
/** `ace`: it went in with the first shot (a 1 can also be two shots and the star). */
function holeName(n: number, par: number, ace: boolean): string {
  if (ace) return 'Hole in one!';
  const d = n - par;
  return ({ [-3]: 'Albatross!', [-2]: 'Eagle!', [-1]: 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' } as Record<number, string>)[d] ?? vsPar(d);
}
const isAce = (i: number) => save.shots[i]?.length === 1 && save.holes[i] === 1;
const holeMark = (n: number, par: number, ace: boolean) => (ace ? '🌟' : n < par ? '🟢' : n === par ? '⚪' : n === par + 1 ? '🟠' : '🔴');
const roundTotal = () => save.holes.reduce((a, b) => a + b, 0);

/** The scorecard across the top: one disc per hole, coloured by how it went, the one you're on ringed. */
const markClass = (n: number, par: number, ace: boolean) => (ace ? 'ace' : n < par ? 'under' : n === par ? 'par' : n === par + 1 ? 'over' : 'bad');
function cardHtml(on: number) {
  return holes.map((h, i) => {
    const n = save.holes[i];
    if (n !== undefined) return `<i class="${markClass(n, h.par, isAce(i))}${i === on ? ' on' : ''}" title="Hole ${i + 1}: ${holeName(n, h.par, isAce(i))}">${n}</i>`;
    return `<i class="${i === on ? 'on' : ''}" title="Hole ${i + 1}, par ${h.par}">${i + 1}</i>`;
  }).join('');
}
function setHud(on: number, line: string) {
  hud.innerHTML = `<div class="og-card" aria-label="Scorecard">${cardHtml(on)}</div><div class="og-line">${line}</div>`;
}
function updateHud() {
  if ((phase === 'swarm' || phase === 'view') && swarm) {
    const them = others.filter((t) => t.holes[swarm!.hole]);
    const avg = them.length ? them.reduce((a, t) => a + t.holes[swarm!.hole].strokes, 0) / them.length : 0;
    setHud(swarm.hole, them.length
      ? `Hole ${swarm.hole + 1} · ${them.length} other${them.length === 1 ? '' : 's'} · average ${avg.toFixed(1)}`
      : `Hole ${swarm.hole + 1} · your shots`);
    return;
  }
  if (phase === 'done' || finished(save)) {
    const t = roundTotal();
    setHud(-1, `${t} strokes · ${vsPar(t - totalPar)}`);
    return;
  }
  const i = Math.min(save.holes.length, HOLES - 1);
  const so = save.holes.length ? ` · ${vsPar(roundTotal() - holes.slice(0, save.holes.length).reduce((a, h) => a + h.par, 0))}` : '';
  setHud(i, `Par ${holes[i].par} · shot ${strokes + 1}${hs.star ? ' · ★' : ''}${so}`);
}

// ---------- sounds and sparks ----------
const sfx = {
  shoot: (p: number) => { blip(200 + p * 380, 0.14, 'triangle', 0.14, 160 + p * 200); buzz(8); },
  thud: (v: number) => { const k = Math.min(1, v / 900); blip(70 + k * 50, 0.16, 'sine', 0.12 + k * 0.12, -40); blip(160, 0.05, 'triangle', 0.05 * k); buzz(Math.round(10 + k * 25)); },
  whoosh: () => blip(520, 0.28, 'sawtooth', 0.018, -380),
  burn: () => { blip(220, 0.45, 'sawtooth', 0.09, -170); blip(70, 0.5, 'square', 0.05, -30); buzz([30, 40, 60]); },
  out: () => { blip(400, 0.5, 'sine', 0.08, -330); buzz(20); },
  warp: () => { blip(260, 0.22, 'sine', 0.1, 900); setTimeout(() => blip(1100, 0.16, 'sine', 0.06, -500), 120); buzz(12); },
  star: () => { [1319, 1760, 2093].forEach((f, i) => setTimeout(() => blip(f, 0.12, 'triangle', 0.08), i * 60)); buzz([10, 30, 10]); },
  sink: (ace: boolean, under: boolean) => {
    const notes = ace ? [523, 659, 784, 1047, 1319] : under ? [523, 659, 784, 1047] : [523, 659, 784];
    notes.forEach((f, i) => setTimeout(() => blip(f, ace ? 0.6 : 0.3, 'sine', 0.1), i * (ace ? 90 : 75)));
    if (ace) setTimeout(() => notes.forEach((f) => blip(f, 0.9, 'triangle', 0.05)), notes.length * 90 + 60); // the full chord
    buzz(ace ? [30, 40, 30, 40, 120] : [20, 30, 50]);
  },
  rest: () => blip(150, 0.06, 'sine', 0.06),
};

function burst(x: number, y: number, n: number, color: string, speed: number, size = 2.5, life = 0.7) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const v = speed * (0.5 + Math.random() * 0.7);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: life * (0.6 + Math.random() * 0.6), color, size });
  }
}
function spiral(x: number, y: number, n: number) {
  for (let i = 0; i < n; i++) {
    sparks.push({
      x, y, vx: 0, vy: 0, life: 0, max: 0.9 + Math.random() * 0.5, color: i % 3 ? ACCENT : '#ffffff', size: 2 + Math.random() * 2,
      spin: { cx: x, cy: y, a: (i / n) * Math.PI * 2, r: 50 + Math.random() * 70, w: 5 + Math.random() * 3 },
    });
  }
}
function kick(a: number) { if (!reduceMotion) shake.a = Math.max(shake.a, a); }

// ---------- input ----------
const pull = () => (drag ? { dx: (drag.cx - drag.sx) / S(), dy: (drag.cy - drag.sy) / S() } : { dx: 0, dy: 0 });
host.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return; // right or middle click
  touched = true;
  if (drag) return; // a second finger while aiming: keep the first one's shot
  if (phase === 'swarm') return endSwarm();
  if (phase === 'view') return swarm!.hole < HOLES - 1 ? viewHole(swarm!.hole + 1) : showResult();
  if (phase === 'fly') { fast = true; return; }
  if (phase !== 'aim') return;
  try { host.setPointerCapture(e.pointerId); } catch { /* not all pointers can be captured; the drag still works */ }
  drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY };
});
host.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) { drag.cx = e.clientX; drag.cy = e.clientY; }
});
const endDrag = (e: PointerEvent) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (phase !== 'aim') { drag = null; return; }
  drag.cx = e.clientX; drag.cy = e.clientY;
  const p = pull();
  drag = null;
  const [dx, dy] = shotOf(p.dx, p.dy);
  if (Math.sqrt(dx * dx + dy * dy) < MIN_PULL) return; // a tap, not a shot (the same test as the server's)
  shoot(dx, dy);
};
/** The pull as it is saved: past a full pull adds nothing, so cut it there (the server refuses absurdly long
 * pulls), then keep it to 0.1 of a unit. */
function shotOf(dx: number, dy: number): [number, number] {
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len > MAX_DRAG) { dx *= MAX_DRAG / len; dy *= MAX_DRAG / len; }
  return [quantize(dx), quantize(dy)];
}
host.addEventListener('pointerup', endDrag);
host.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) drag = null; });
addEventListener('keydown', (e) => { if (e.key === ' ' && phase === 'fly') fast = true; });

function shoot(dx: number, dy: number) {
  const v = launch(dx, dy);
  shotFrom = { x: ball.x, y: ball.y };
  ball.vx = v.vx; ball.vy = v.vy;
  flight = newFlight();
  path = [{ ...shotFrom }];
  trail = [];
  fast = false;
  whooshed = new Set();
  strokes++;
  (save.shots[hi] ??= []).push([dx, dy]); // already quantized: exactly what the server will replay
  saveDay(GAME, day, save);
  phase = 'fly';
  twistEl.classList.add('gone');
  sfx.shoot(Math.min(1, Math.hypot(dx, dy) / MAX_DRAG));
  updateHud();
}

/** What happened on the last step of flight: sounds, sparks, shakes. */
function onHit() {
  if (flight.hit === 'bounce') {
    const v = flight.hitV;
    const b = flight.body < hole.bodies.length ? hole.bodies[flight.body] : null;
    const col = b ? `hsl(${b.hue},70%,75%)` : '#dde';
    const n = 8 + Math.min(14, Math.round(v / 60));
    burst(ball.x, ball.y, n, col, 80 + v * 0.35, 2.2, 0.55);
    sfx.thud(v);
    kick(Math.min(9, 2 + v / 120));
  } else if (flight.hit === 'warp') {
    for (const g of hole.gates) burst(g.x, g.y, 16, '#c39bff', 160, 2.4, 0.6);
    sfx.warp();
  } else if (flight.hit === 'star' && hole.star) {
    burst(hole.star.x, hole.star.y, 22, '#ffe27a', 220, 2.8, 0.8);
    sfx.star();
    say('★ −1 stroke', 'grabbed the star', false, '#ffe27a');
  }
  // A whoosh as the ball swings close past a planet.
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > 280) {
    hole.bodies.forEach((b, k) => {
      if (b.sun || whooshed.has(k)) return;
      if (Math.hypot(ball.x - b.x, ball.y - b.y) - b.r < 55) { whooshed.add(k); sfx.whoosh(); }
    });
  }
}

const PRIORITY: Moment[] = ['sun-skim ace', 'hole in one', 'double slingshot', 'boomerang', 'long putt', 'lip-in'];
const MOMENT_SAY: Record<Moment, string> = {
  'sun-skim ace': 'Sun-skim ace!', 'hole in one': 'Hole in one!', 'double slingshot': 'Double slingshot!',
  boomerang: 'Boomerang!', 'long putt': 'Long putt!', 'lip-in': 'Lip-in!',
};

function land(end: Ending) {
  if (end === 'cup') {
    const score = holeScore(strokes, hs.star);
    const ms = moments(hole, path, strokes);
    const top = PRIORITY.find((m) => ms.includes(m)) ?? null;
    phase = 'sunk';
    sinkT = 0;
    spiral(hole.cup.x, hole.cup.y, strokes === 1 ? 40 : 24);
    if (strokes === 1) { burst(hole.cup.x, hole.cup.y, 40, '#ffe27a', 380, 3, 1.1); flash = 0.5; flashColor = '255,230,140'; kick(6); }
    sfx.sink(strokes === 1, score < hole.par);
    const name = holeName(score, hole.par, strokes === 1);
    if (top) say(MOMENT_SAY[top], top === 'hole in one' ? `${hole.par - 1} under par` : name, true, top.includes('ace') || top === 'hole in one' ? '#ffe27a' : ACCENT);
    else say(name, `${score} stroke${score === 1 ? '' : 's'}${hs.star ? ' · ★ −1' : ''}`, score < hole.par, score < hole.par ? '#9dffb0' : '#fff');
    save.holes.push(score);
    save.notes[hi] = top ?? '';
    saveDay(GAME, day, save);
    holeOut(top ? 2000 : 1500);
    return;
  }
  if (end === 'out' || end === 'burn') {
    strokes++; // penalty
    if (end === 'burn') {
      burst(ball.x, ball.y, 36, '#ff9a3c', 300, 3, 0.9);
      burst(ball.x, ball.y, 14, '#fff3b0', 160, 2, 0.5);
      flash = 0.45; flashColor = '255,140,60';
      kick(10);
      sfx.burn();
      say('Burned up', '+1 stroke', false, '#ffb070');
    } else {
      sfx.out();
      say('Lost in space', '+1 stroke', false, '#c9d2ff');
    }
    ball.x = shotFrom.x; ball.y = shotFrom.y;
    burst(ball.x, ball.y, 12, ACCENT, 90, 2, 0.5);
    trail = [];
  } else sfx.rest();
  ball.vx = ball.vy = 0;
  if (strokes >= MAX_STROKES) {
    say('Picked up', `${MAX_STROKES} strokes`);
    save.holes.push(MAX_STROKES);
    save.notes[hi] = '';
    saveDay(GAME, day, save);
    phase = 'sunk';
    sinkT = 1;
    holeOut(1400);
    return;
  }
  phase = 'aim';
  updateHud();
}

/** A hole is over: fetch everyone's shots on it while the callout plays, then go on (no waiting long for them). */
function holeOut(ms: number) {
  const i = save.holes.length - 1;
  const wait = (t: number) => new Promise((ok) => setTimeout(ok, t));
  void Promise.all([Promise.race([loadTrails(), wait(ms + 1500)]), wait(ms)]).then(() => afterHole(i));
}

/** After a hole: watch everyone else's shots on it, if anyone has played it today. */
function afterHole(i: number) {
  if (!others.some((t) => t.holes[i])) return nextHole();
  phase = 'swarm';
  swarm = { hole: i, t: 0 };
  say("Everyone's shots", 'tap to go on');
  updateHud();
}
function endSwarm() {
  if (phase !== 'swarm') return;
  swarm = null;
  nextHole();
}

/** After the round: step through the holes, watching everyone's shots and yours. */
function viewHole(i: number) {
  phase = 'view';
  hole = holes[i];
  hs = holeState(hole);
  swarm = { hole: i, t: 0 };
  trail = [];
  updateHud();
}

function nextHole() {
  if (save.holes.length >= HOLES) return finish();
  placeBall();
  phase = 'aim';
  say(`Hole ${save.holes.length + 1}`, `Par ${hole.par}`);
  updateHud();
}

/** The round's story in one line: its best moment, and where it ranks. */
function storyLine(topPct: number | null): string {
  const parts: string[] = [];
  let best: { m: Moment; i: number } | null = null;
  save.notes.forEach((n, i) => {
    const m = n as Moment;
    if (PRIORITY.includes(m) && (!best || PRIORITY.indexOf(m) < PRIORITY.indexOf(best.m))) best = { m, i };
  });
  const b = best as { m: Moment; i: number } | null;
  if (b) parts.push(`${MOMENT_ICON[b.m]} ${b.m} on hole ${b.i + 1}`);
  if (topPct !== null) parts.push(`top ${topPct}%`);
  if (!parts.length) parts.push(twist.name);
  return parts.join(' · ');
}

function shareText(topPct: number | null) {
  const t = roundTotal();
  return `Orbit Golf #${num} ⛳ ${t} (${vsPar(t - totalPar)})\n${save.holes.map((n, i) => holeMark(n, holes[i].par, isAce(i))).join('')}\n${storyLine(topPct)}\n${link(GAME)}`;
}

function finish() {
  myTrail();
  const t = roundTotal();
  markDone(GAME, day, `${t} (${vsPar(t - totalPar)}) ${save.holes.map((n, i) => holeMark(n, holes[i].par, isAce(i))).join('')}`);
  showResult();
}

/** The result card: at the end of the round, on a reload after it, and after looking over the field. */
function showResult() {
  phase = 'done';
  swarm = null;
  updateHud();
  const t = roundTotal();
  const rows = save.holes.map((n, i) => `<span title="${holeName(n, holes[i].par, isAce(i))}">${holeMark(n, holes[i].par, isAce(i))} ${n}</span>`).join(' &nbsp;');
  const notes = save.notes.map((n, i) => (n ? `${MOMENT_ICON[n as Moment] ?? ''} ${n} on hole ${i + 1}` : '')).filter(Boolean);
  const st = stats(GAME, finished);
  const card: Card = {
    kicker: `Orbit Golf #${num}`,
    title: t <= totalPar - 3 ? 'Stellar round!' : t < totalPar ? 'Under par!' : t === totalPar ? 'Level par' : 'Round complete',
    html: `<div class="dbig">${t}</div><p>${vsPar(t - totalPar)} against par ${totalPar} · ${twist.name}</p><p>${rows}</p>${notes.length ? `<p>${notes.join('<br>')}</p>` : ''}`,
    share: shareText(null),
    countdown: true,
    streak: st.streak,
    best: st.best,
    played: st.played,
    trio: { slug: 'orbit-golf', day, num },
    button: { label: 'See the field', onClick: () => { closeCard(); viewHole(0); } },
  };
  const el = showCard(card);
  const slot = el.querySelector<HTMLElement>('.dslot')!;
  const setShare = (topPct: number | null) => {
    card.share = shareText(topPct); // the Share button reads this when pressed
    const pre = el.querySelector('.dshare');
    if (pre) pre.textContent = card.share;
  };
  if (me().name) void post(slot, setShare);
  else {
    slot.innerHTML = `<p class="dboard-note">Put your round on today's leaderboard</p>${nameFormHtml()}`;
    wireNameForm(slot, () => void post(slot, setShare));
  }
}

const escHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface BoardReply {
  total: number; dist?: [number, number][];
  top: { rank: number; name: string; total: number; me: boolean }[];
  me: { rank: number; total: number; name: string; below: number; tied: number } | null;
}

async function post(slot: HTMLElement, setShare: (topPct: number | null) => void) {
  slot.innerHTML = '<p class="dboard-note">Posting your round…</p>';
  const r = await api<{ rank: number; players: number }>('/api/orbit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ player: me().id, name: me().name, day, shots: save.shots }),
  });
  if ('error' in r && r.error !== 'day closed') {
    const why = r.error === 'offline' ? 'no connection' : r.error === 'slow down' ? 'too many rounds from this network today' : r.error;
    slot.innerHTML = `<p class="dboard-note">Couldn't post your round (${escHtml(why)}). <a href="#" class="retry">Try again</a></p>`;
    slot.querySelector<HTMLAnchorElement>('.retry')!.onclick = (e) => { e.preventDefault(); void post(slot, setShare); };
    return;
  }
  const b = await api<BoardReply>(`/api/orbit?day=${day}&player=${me().id}`);
  if ('error' in b) { slot.innerHTML = ''; return; }
  const score = (n: number) => `${n} (${vsPar(n - totalPar)})`;
  let html = '';
  const pct = b.me ? beatPct(b.me.below, b.me.tied, b.total) : null;
  if (pct !== null) {
    html += `<p class="dboard-note" style="font-size:15px;color:var(--ink)">Better than <b>${pct}%</b> of today's golfers</p>`;
    setShare(Math.max(1, 100 - pct));
  }
  if (b.dist && b.dist.length > 1) {
    const rel = b.dist.map(([tot, n]) => [tot - totalPar, n] as const);
    const lo = Math.max(rel[0][0], -8), hi2 = Math.min(rel[rel.length - 1][0], lo + 16);
    const counts = Array.from({ length: hi2 - lo + 1 }, () => 0);
    for (const [d, n] of rel) counts[Math.min(hi2, Math.max(lo, d)) - lo] += n;
    const mineAt = b.me ? Math.min(hi2, Math.max(lo, b.me.total - totalPar)) - lo : null;
    html += histHtml('Everyone today, against par', counts, mineAt, vsPar(lo), vsPar(hi2));
  }
  html += boardHtml(`Today · ${b.total} golfer${b.total === 1 ? '' : 's'}`,
    b.top.slice(0, 10).map((x) => ({ rank: x.rank, name: x.name, score: score(x.total), me: x.me })),
    b.me && { rank: b.me.rank, name: b.me.name, score: score(b.me.total), me: true });
  slot.innerHTML = html;
  myTrail(); // under the name just chosen
  void loadTrails();
}

// ---------- drawing ----------
function circle(x: number, y: number, r: number) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); }

function drawBody(b: Hole['bodies'][number], t: number) {
  const x = X(b.x), y = Y(b.y), r = b.r * S();
  // how far its pull reaches: faint rings out to the edge of it
  ctx.strokeStyle = b.sun ? 'rgba(255,150,60,0.10)' : `hsla(${b.hue},60%,70%,0.09)`;
  ctx.lineWidth = 1;
  for (let k = 1; k <= 3; k++) { circle(x, y, r * (1 + (K.reach - 1) * (k / 3))); ctx.stroke(); }
  if (b.sun) {
    const flick = 1 + Math.sin(t * 0.008) * 0.04;
    const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 2.4 * flick);
    glow.addColorStop(0, 'rgba(255,200,80,0.55)');
    glow.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = glow;
    circle(x, y, r * 2.4 * flick); ctx.fill();
    const core = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    core.addColorStop(0, '#fff6c8'); core.addColorStop(0.5, '#ffc23d'); core.addColorStop(1, '#ff6a1f');
    ctx.fillStyle = core;
    circle(x, y, r); ctx.fill();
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
  circle(x, y, r); ctx.fill();
  if (b.ring) { ctx.beginPath(); ctx.ellipse(x, y, r * 1.6, r * 0.42, -0.35, 0, Math.PI); ctx.stroke(); }
}

function drawMoons() {
  hole.moons.forEach((m, i) => {
    const p = hole.bodies[m.p], at = moonAt(hole, hs, i);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.setLineDash([3, 6]);
    circle(X(p.x), Y(p.y), m.d * S()); ctx.stroke();
    ctx.setLineDash([]);
    const x = X(at.x), y = Y(at.y), r = m.r * S();
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r);
    g.addColorStop(0, '#f4f2ea'); g.addColorStop(1, `hsl(${m.hue},10%,38%)`);
    ctx.fillStyle = g;
    circle(x, y, r); ctx.fill();
  });
}

function drawGates(t: number) {
  if (hole.gates.length !== 2) return;
  const [a, b] = hole.gates;
  ctx.strokeStyle = 'rgba(195,155,255,0.12)';
  ctx.setLineDash([2, 10]);
  ctx.beginPath(); ctx.moveTo(X(a.x), Y(a.y)); ctx.lineTo(X(b.x), Y(b.y)); ctx.stroke();
  ctx.setLineDash([]);
  for (const [k, g] of hole.gates.entries()) {
    const x = X(g.x), y = Y(g.y), r = GATE_R * S();
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 1.8);
    glow.addColorStop(0, 'rgba(40,10,70,0.9)'); glow.addColorStop(0.6, 'rgba(150,100,255,0.35)'); glow.addColorStop(1, 'rgba(150,100,255,0)');
    ctx.fillStyle = glow;
    circle(x, y, r * 1.8); ctx.fill();
    ctx.strokeStyle = '#c39bff';
    ctx.lineWidth = 2;
    for (let j = 0; j < 2; j++) {
      const a0 = (k ? -1 : 1) * t * 0.004 + j * Math.PI;
      ctx.beginPath(); ctx.arc(x, y, r * 0.85, a0, a0 + 2.1); ctx.stroke();
    }
  }
}

function drawStar(t: number) {
  if (!hole.star || hs.star) return;
  const x = X(hole.star.x), y = Y(hole.star.y), r = STAR_R * S() * (1 + Math.sin(t * 0.006) * 0.12);
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
  glow.addColorStop(0, 'rgba(255,226,122,0.5)'); glow.addColorStop(1, 'rgba(255,226,122,0)');
  ctx.fillStyle = glow;
  circle(x, y, r * 2.2); ctx.fill();
  ctx.fillStyle = '#ffe27a';
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5 + t * 0.0006, rr = k % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

// The green's tide, drawn as drifting motes (decoration only).
const motes = Array.from({ length: 26 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.sqrt(Math.random()), p: Math.random() }));
function drawGreen(t: number, dt: number) {
  const x = X(hole.cup.x), y = Y(hole.cup.y), R = K.green * S();
  const g = ctx.createRadialGradient(x, y, R * 0.2, x, y, R);
  g.addColorStop(0, 'rgba(111,211,255,0.06)'); g.addColorStop(1, 'rgba(111,211,255,0)');
  ctx.fillStyle = g;
  circle(x, y, R); ctx.fill();
  const tl = Math.hypot(hole.tide.x, hole.tide.y) || 1, ux = hole.tide.x / tl, uy = hole.tide.y / tl;
  ctx.strokeStyle = 'rgba(160,220,255,0.22)';
  ctx.lineWidth = 1.2;
  for (const m of motes) {
    m.p += dt * 0.25 * (tl / K.slope);
    if (m.p > 1) { m.p -= 1; m.a = Math.random() * Math.PI * 2; m.r = Math.sqrt(Math.random()); }
    // each mote drifts across the green along the tide
    const bx = Math.cos(m.a) * m.r * K.green * 0.9, by = Math.sin(m.a) * m.r * K.green * 0.9;
    const along = (m.p - 0.5) * 120;
    const wx = hole.cup.x + bx + ux * along, wy = hole.cup.y + by + uy * along;
    if (Math.hypot(wx - hole.cup.x, wy - hole.cup.y) > K.green) continue;
    const a = Math.sin(m.p * Math.PI) * 0.35;
    ctx.globalAlpha = a;
    ctx.beginPath(); ctx.moveTo(X(wx), Y(wy)); ctx.lineTo(X(wx + ux * 14), Y(wy + uy * 14)); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  void t;
}

function drawCup(t: number) {
  const x = X(hole.cup.x), y = Y(hole.cup.y), r = CUP_R * S();
  // the reach of its pull
  ctx.strokeStyle = 'rgba(111,211,255,0.10)';
  ctx.setLineDash([2, 5]);
  circle(x, y, K.well * S()); ctx.stroke();
  ctx.setLineDash([]);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(40,120,170,0.5)'); g.addColorStop(1, 'rgba(111,211,255,0)');
  ctx.fillStyle = g;
  circle(x, y, r * 2.4); ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    const a = t * 0.003 * (1 + k * 0.3) + (k * Math.PI * 2) / 3;
    ctx.beginPath(); ctx.arc(x, y, r * (0.7 + k * 0.3), a, a + 2.2); ctx.stroke();
  }
}

/** The onboarding hint: a ghost finger dragging back from the ball, over and over, until the first touch. */
function drawGhost(now: number) {
  const k = (now / 2400) % 1;
  const ease = (v: number) => 1 - (1 - v) * (1 - v);
  const dx = hole.cup.x - ball.x, dy = hole.cup.y - ball.y, dl = Math.hypot(dx, dy) || 1;
  // world units of pull, kept short enough that the finger stays on the field, clear of the hint below it
  const down = -dy / dl, room = (H - ball.y - 20 / S()) / (down > 0.01 ? down : 0.01);
  const reach = Math.max(40, Math.min(150, room)) * ease(Math.min(1, k / 0.6));
  const fx = ball.x - (dx / dl) * reach, fy = ball.y - (dy / dl) * reach;
  const a = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
  ctx.globalAlpha = 0.7 * a;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 5]);
  ctx.beginPath(); ctx.moveTo(X(ball.x), Y(ball.y)); ctx.lineTo(X(fx), Y(fy)); ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 1; i <= 6; i++) {
    const t2 = (i / 6) * ease(Math.min(1, k / 0.6));
    ctx.fillStyle = `rgba(255,255,255,${0.8 - i * 0.1})`;
    circle(X(ball.x + (dx / dl) * 300 * t2), Y(ball.y + (dy / dl) * 300 * t2), 2.4); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  circle(X(fx), Y(fy), 13); ctx.fill();
  ctx.strokeStyle = 'rgba(111,211,255,0.9)';
  circle(X(fx), Y(fy), 17 + Math.sin(now * 0.01) * 2); ctx.stroke();
  ctx.globalAlpha = 1;
}

function frame(now: number, dt: number) {
  ctx.clearRect(0, 0, sw, sh);
  for (const st of stars) {
    const a = 0.35 + 0.35 * Math.sin(now * 0.0015 + st.t);
    ctx.fillStyle = `rgba(220,230,255,${a * (0.4 + st.z * 0.6)})`;
    const z = 0.6 + st.z * 1.4;
    ctx.fillRect(st.x, st.y, z, z);
  }
  // field edge, where the dust thickens
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.setLineDash([6, 8]);
  ctx.strokeRect(X(0), Y(0), W * S(), H * S());
  ctx.setLineDash([]);

  drawGreen(now, dt);
  for (const b of hole.bodies) drawBody(b, now);
  drawMoons();
  drawGates(now);
  drawStar(now);
  drawCup(now);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  circle(X(hole.tee.x), Y(hole.tee.y), 18 * S()); ctx.stroke();

  // Where everyone else's first shot came to rest: a hint, before your own first stroke.
  if (phase === 'aim' && strokes === 0 && !drag) {
    firsts.forEach((fs, k) => {
      const f = fs[hi];
      if (!f) return;
      ctx.fillStyle = `hsla(${(k * 137) % 360},80%,75%,0.32)`;
      circle(X(f.x), Y(f.y), 2.6); ctx.fill();
    });
  }

  // the ball's trail, wider and brighter the faster it went
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1], b = trail[i], k = i / trail.length;
    ctx.strokeStyle = `rgba(111,211,255,${k * (0.25 + Math.min(0.5, b.v / 2400))})`;
    ctx.lineWidth = Math.max(1, ballPx() * k * (0.5 + Math.min(0.9, b.v / 1600)));
    ctx.beginPath(); ctx.moveTo(X(a.x), Y(a.y)); ctx.lineTo(X(b.x), Y(b.y)); ctx.stroke();
  }

  // aim
  if (drag && phase === 'aim') {
    const { dx, dy } = pull();
    const len = Math.hypot(dx, dy);
    if (len > MIN_PULL) {
      const k = Math.min(1, MAX_DRAG / len);
      const pw = Math.min(1, len / MAX_DRAG);
      ctx.strokeStyle = `hsl(${200 - pw * 170},90%,65%)`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(X(ball.x), Y(ball.y)); ctx.lineTo(X(ball.x + dx * k), Y(ball.y + dy * k)); ctx.stroke();
      const pts = preview(hole, hs, ball, launch(...shotOf(dx, dy)), PREVIEW[hi] ?? 1);
      const fade = Math.floor(pts.length * 0.7);
      pts.forEach((p, i) => {
        const late = i >= fade; // the last 30% fainter: the dots get less sure
        ctx.fillStyle = `rgba(255,255,255,${late ? 0.3 - ((i - fade) / Math.max(1, pts.length - fade)) * 0.22 : 0.9 - (i / pts.length) * 0.35})`;
        circle(X(p.x), Y(p.y), late ? 2 : 2.8); ctx.fill();
      });
      ctx.fillStyle = '#fff';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(pw * 100)}%`, X(ball.x), Y(ball.y) + Math.max(34, ballPx() + 22));
    }
  }

  // everyone's shots
  if (swarm) {
    const f = Math.min(1, swarm.t / SWARM_T);
    for (const t of allTrails()) {
      const th = t.holes[swarm.hole];
      if (!th) continue;
      const total = th.shots.reduce((a, sh2) => a + sh2.length, 0);
      let left = Math.max(1, Math.floor(total * f));
      let head: { x: number; y: number } | null = null;
      ctx.strokeStyle = t.me ? 'rgba(255,255,255,0.95)' : `hsla(${t.hue},85%,70%,0.4)`;
      ctx.lineWidth = t.me ? 2.2 : 1.3;
      for (const sh2 of th.shots) {
        if (left <= 0) break;
        const n = Math.min(sh2.length, left);
        left -= n;
        ctx.beginPath();
        sh2.slice(0, n).forEach((p, k) => (k ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
        ctx.stroke();
        head = sh2[n - 1];
      }
      if (head) {
        ctx.fillStyle = t.me ? '#fff' : `hsl(${t.hue},85%,72%)`;
        circle(X(head.x), Y(head.y), t.me ? 4 : 2.6); ctx.fill();
      }
    }
    if (phase === 'view') {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '500 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(swarm.hole < HOLES - 1 ? 'Tap for the next hole' : 'Tap for your scorecard', sw / 2, footY());
    }
  }

  // sparks
  for (const p of sparks) {
    const k = 1 - p.life / p.max;
    ctx.globalAlpha = Math.max(0, k);
    ctx.fillStyle = p.color;
    circle(X(p.x), Y(p.y), p.size * (0.5 + k * 0.5)); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // ball: stretched along its flight when fast
  let br = ballPx();
  if (phase === 'sunk' || phase === 'swarm') br *= Math.max(0, 1 - sinkT * 2);
  if (phase === 'view' || phase === 'done') br = 0;
  if (br > 0.5) {
    const sp = phase === 'fly' ? Math.hypot(ball.vx, ball.vy) : 0;
    const stretch = 1 + Math.min(0.9, sp / 1800);
    ctx.save();
    ctx.translate(X(ball.x), Y(ball.y));
    if (sp > 1) ctx.rotate(Math.atan2(ball.vy, ball.vx));
    ctx.shadowColor = ACCENT; ctx.shadowBlur = 14;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(0, 0, br * stretch, br / Math.sqrt(stretch), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (phase === 'fly' && flight.t > 2.2 && !fast) {
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('tap to speed up', sw / 2, footY());
  }

  const firstShot = save.holes.length === 0 && strokes === 0;
  if (firstShot && !touched && (phase === 'aim' || phase === 'intro')) drawGhost(now);
  if (phase === 'aim' && !drag && firstShot) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '500 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Drag back anywhere, let go to shoot', sw / 2, footY());
  }

  if (flash > 0) {
    ctx.fillStyle = `rgba(${flashColor},${flash})`;
    ctx.fillRect(0, 0, sw, sh);
  }

  if (callout) {
    const c = callout;
    const a = Math.min(1, (c.life - c.t) * 2.5, c.t * 8);
    if (c.t >= c.life) callout = null;
    else {
      const pop = 1 + 0.35 * Math.max(0, 1 - c.t * 5);
      const y = sh * 0.4;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.translate(sw / 2, y);
      ctx.scale(pop, pop);
      ctx.textAlign = 'center';
      ctx.fillStyle = c.color;
      ctx.shadowColor = c.big ? c.color : 'transparent';
      ctx.shadowBlur = c.big ? 18 : 0;
      ctx.font = `800 ${c.big ? Math.min(46, sw / 9) : 32}px Syne, system-ui, sans-serif`;
      ctx.fillText(c.text, 0, 0);
      ctx.shadowBlur = 0;
      if (c.sub) {
        ctx.fillStyle = ACCENT;
        ctx.font = '600 16px system-ui, sans-serif';
        ctx.fillText(c.sub, 0, 30);
      }
      ctx.restore();
    }
  }
}

// ---------- loop ----------
let last = performance.now(), acc = 0;
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (callout) callout.t += dt;
  if (phase === 'fly') {
    acc += dt * (fast ? 4 : 1);
    let n = 0;
    while (acc >= DT && phase === 'fly' && n++ < 80) {
      acc -= DT;
      const end = step(hole, ball, flight, hs);
      if (flight.hit || Math.hypot(ball.vx, ball.vy) > 280) onHit();
      const k = Math.round(flight.t / DT);
      if (k % 2 === 0) path.push({ x: ball.x, y: ball.y });
      if (k % 2 === 0) {
        trail.push({ x: ball.x, y: ball.y, v: Math.hypot(ball.vx, ball.vy) });
        if (trail.length > 70) trail.shift();
      }
      if (flight.hit === 'warp') trail = [];
      if (end) { acc = 0; path.push({ x: ball.x, y: ball.y }); land(end); }
    }
  } else acc = 0;
  if (swarm) {
    swarm.t += dt;
    if (phase === 'swarm' && swarm.t > SWARM_T + 1.2) endSwarm();
    else if (phase === 'view' && swarm.t > SWARM_T + 2.5) swarm.t = 0; // play it again
  }
  if (phase === 'sunk' || phase === 'swarm') {
    sinkT += dt;
    ball.x += (hole.cup.x - ball.x) * Math.min(1, dt * 10);
    ball.y += (hole.cup.y - ball.y) * Math.min(1, dt * 10);
  }
  // sparks
  for (const p of sparks) {
    p.life += dt;
    if (p.spin) {
      p.spin.a += p.spin.w * dt;
      p.spin.r *= Math.max(0, 1 - dt * 2.6);
      p.x = p.spin.cx + Math.cos(p.spin.a) * p.spin.r;
      p.y = p.spin.cy + Math.sin(p.spin.a) * p.spin.r;
    } else {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 1 - dt * 2.5; p.vy *= 1 - dt * 2.5;
    }
  }
  sparks = sparks.filter((p) => p.life < p.max);
  flash = Math.max(0, flash - dt * 1.6);
  // shake
  shake.a = Math.max(0, shake.a - dt * 30);
  shake.x = (Math.random() * 2 - 1) * shake.a;
  shake.y = (Math.random() * 2 - 1) * shake.a;
  // camera: drift toward the cup when the ball is near it
  let tz = 1, tx = W / 2, ty = H / 2;
  if (phase === 'aim' || phase === 'fly' || phase === 'sunk') {
    const d = Math.hypot(ball.x - hole.cup.x, ball.y - hole.cup.y);
    if (d < 450) {
      const k = 1 - d / 450;
      tz = 1 + 0.55 * k * k * (2 - k); // up to about 1.55x
      tx = W / 2 + ((ball.x + hole.cup.x) / 2 - W / 2) * Math.min(1, k * 1.6);
      ty = H / 2 + ((ball.y + hole.cup.y) / 2 - H / 2) * Math.min(1, k * 1.6);
    }
  }
  if (!drag) { // never move the view under a finger that's aiming
    const e = Math.min(1, dt * 2.2);
    cam.z += (tz - cam.z) * e; cam.x += (tx - cam.x) * e; cam.y += (ty - cam.y) * e;
  }
  frame(now, dt);
  requestAnimationFrame(loop);
}

// ---------- start ----------
muteButton();
if (finished(save)) {
  hole = holes[HOLES - 1];
  hs = holeState(hole);
  ball.x = hole.cup.x; ball.y = hole.cup.y;
  finish();
} else {
  // Straight into play: today's twist sits under the scorecard until the first ball flies.
  placeBall();
  const resuming = save.holes.length > 0 || strokes > 0;
  touched = resuming;
  phase = 'aim';
  twistEl.innerHTML = `<b>${twist.name}</b> ${twist.blurb}`;
  twistEl.hidden = false;
  if (resuming) twistEl.classList.add('gone');
  say(`Hole ${save.holes.length + 1}`, `Par ${hole.par}`);
}
updateHud();
requestAnimationFrame(loop);
void loadTrails();

// Chain Pop: one board a day, three taps. Each tap sets off a small blast; popped bubbles blast
// their neighbours. After every tap the bubbles left charge up and blast further, so the puzzle is
// what to spend early and what to save. Rules live in ./sim.ts; par is worked out in ./par.worker.ts.
import { blip, buzz, currentDay, dayNum, link, loadDay, saveDay, share, stats } from '../daily/day';
import { beatPct, boardHtml, histHtml, me, nameFormHtml, wireNameForm } from '../daily/online';
import { markDone } from '../daily/trio';
import { closeCard, muteButton, showCard } from '../daily/ui';
import {
  type Board, type Bubble, type Line, type Pop, type State, BLAST, BOMB_R, CHARGE, FUSE, GROW, H, TAPS, TAP_R, W,
  bestLine, makeBoard, newState, poppedCount, reach, replay, tapOut,
} from './sim';

const GAME = 'chain-pop';
const LAUNCH = '2026-12-04'; // puzzle #1 (UTC day)
const ACCENT = '#ff5fa2';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

interface Save { v: 2; taps: number[][]; counts: number[]; posted?: boolean }

const day = currentDay();
const num = dayNum(day, LAUNCH);
const board: Board = makeBoard(day);
const total = board.bubbles.length;
const finished = (s: unknown) => !!s && (s as Save).v === 2 && (s as Save).taps.length >= TAPS;
const loaded = loadDay<Save>(GAME, day);
const save: Save = loaded && loaded.v === 2 ? loaded : { v: 2, taps: [], counts: [] };

// ---------- par: the best line, worked out off the main thread ----------
let par: Line | null = null;
const parKey = `${GAME}-par:v3:${day}`; // bump when the rules or the search change
const parReady: Promise<Line> = new Promise((done) => {
  const ok = (l: unknown): l is Line => {
    if (!l || typeof l !== 'object' || !Array.isArray((l as Line).taps)) return false;
    const st = replay(board, (l as Line).taps);
    return typeof st !== 'string' && poppedCount(st) === (l as Line).score;
  };
  const got = (l: Line) => { par = l; try { localStorage.setItem(parKey, JSON.stringify(l)); } catch { /* ignore */ } updateHud(); done(l); };
  try {
    const c = JSON.parse(localStorage.getItem(parKey) ?? 'null');
    if (ok(c)) { par = c; done(c); return; }
  } catch { /* none */ }
  try {
    const w = new Worker(new URL('./par.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); got(e.data as Line); };
    w.onerror = () => { w.terminate(); setTimeout(() => got(bestLine(board)), 0); };
    w.postMessage(day);
  } catch {
    setTimeout(() => got(bestLine(board)), 50);
  }
});

// ---------- what's on screen ----------
// The rules state (`st`) moves on at once when you tap; the show catches up with it, event by event.
interface Ring { x: number; y: number; R: number; t0: number; hue: number; bomb: boolean; tap: boolean }
interface Drop { x: number; y: number; vx: number; vy: number; life: number; max: number; hue: number; size: number }
interface Flash { x: number; y: number; r: number; life: number }

let st: State = newState(board);
let gone: boolean[] = board.bubbles.map(() => false); // popped, as shown
let crackShown: boolean[] = board.bubbles.map(() => false);
let events: Pop[] = [];
let evi = 0;
let clock = 0; // seconds into the current tap's show
let speed = 1;
let freeze = 0; // hit-stop, real seconds
let animating = false;
let chargeVis = 0; // the charge the rings show; eases up after each tap
let chain = 0;
let chainAt: { x: number; y: number } | null = null;
let punch = 0;
let chainFade = 0;
let tally: { text: string; sub: string; life: number } | null = null;
const rings: Ring[] = [];
const drops: Drop[] = [];
const flashes: Flash[] = [];
let kx = 0, ky = 0, kvx = 0, kvy = 0; // camera kick (a spring)
let sounds: (() => void)[] = [];
let onSettle: (() => void) | null = null;
let swell = 0; // 1 while the rings grow after a tap, fading after: they glow so the growth is seen

type Mode = 'intro' | 'play' | 'done' | 'line';
let mode: Mode = 'intro';
let heat: number[][] = []; // everyone's first taps [x, y, score]
let showLine = false; // par line markers on the finished board

// Rebuild a board from taps, instantly.
function rebuild(taps: number[][]) {
  st = newState(board);
  for (const [x, y] of taps) tapOut(board, st, x, y);
  gone = st.popped.slice();
  crackShown = st.cracked.slice();
  chargeVis = st.charge;
  events = []; evi = 0; animating = false; onSettle = null;
  rings.length = 0;
}
rebuild(save.taps);

// ---------- canvas and camera ----------
const host = document.getElementById('game')!;
const hud = document.getElementById('score')!;
const bar = document.getElementById('bar')!;
const cv = document.createElement('canvas');
host.append(cv);
const ctx = cv.getContext('2d')!;
let sw = 0, sh = 0, s = 1, ox = 0, oy = 0;
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  sw = innerWidth; sh = innerHeight;
  cv.width = Math.round(sw * dpr); cv.height = Math.round(sh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const top = 52, bottom = 70;
  s = Math.min((sw - 16) / W, (sh - top - bottom) / H);
  ox = (sw - W * s) / 2;
  oy = top + (sh - top - bottom - H * s) / 2;
}
addEventListener('resize', resize);
resize();
const X = (x: number) => ox + x * s;
const Y = (y: number) => oy + y * s;

// ---------- look: hue warms with charge; clusters get a small shift so they read as groups ----------
const HUES = [195, 265, 320, 15]; // charge 0, 1, 2, after the last tap
function chargeHue(c: number) {
  const i = Math.max(0, Math.min(HUES.length - 2, Math.floor(c)));
  const f = Math.max(0, Math.min(1, c - i));
  let a = HUES[i], b = HUES[i + 1];
  if (b < a - 180) b += 360;
  return (a + (b - a) * f) % 360;
}
const hueOf = (b: Bubble, c = chargeVis) => (chargeHue(c) + (b.group < 0 ? 0 : ((b.group * 37) % 5 - 2) * 7) + 360) % 360;
const reachVis = (b: Bubble) => (b.kind === 'bomb' ? BOMB_R : b.r * BLAST * Math.pow(CHARGE, Math.min(chargeVis, TAPS - 1)));

// ---------- score and medals ----------
const score = () => poppedCount(st);
const shownScore = () => gone.reduce((n, g) => n + (g ? 1 : 0), 0);
function medal(sc: number, p: number) {
  return sc >= p ? '🥇' : sc >= p * 0.9 ? '🥈' : sc >= p * 0.75 ? '🥉' : '';
}
const mark = (n: number) => (n >= 30 ? '💥' : n >= 10 ? '🔥' : n > 0 ? '✨' : '💨');
const marks = (counts: number[]) => counts.map((n) => `${mark(n)}${n}`).join(' ');
const left = () => TAPS - save.taps.length;
function updateHud() {
  const p = par ? ` / ${par.score} par` : '';
  if (mode === 'line') hud.textContent = `Par's line · ${shownScore()}${p} · tap to skip`;
  else if (finished(save) && !animating) hud.textContent = `#${num} · ${score()}${par ? `${p} ${medal(score(), par.score)}` : ' · working out par…'}`;
  else hud.textContent = `${shownScore()}${p} · ${left()} tap${left() === 1 ? '' : 's'} left`;
}

// ---------- the show ----------
function startShow(evs: Pop[], x: number, y: number, chargeAtTap: number, last: boolean) {
  events = evs; evi = 0; clock = 0; animating = true; freeze = 0;
  const pops = evs.filter((e) => !e.crack).length;
  speed = last && pops > 30 && !reduced ? 0.6 : 1;
  chain = 0; chainAt = { x, y }; punch = 0; chainFade = 0;
  rings.length = 0;
  rings.push({ x, y, R: TAP_R, t0: 0, hue: 0, bomb: false, tap: true });
  showCharge = chargeAtTap;
  blip(520, 0.05, 'sine', 0.1);
  blip(260, 0.12, 'triangle', 0.06, 120);
}
let showCharge = 0;

const PENTA = [0, 2, 4, 7, 9];
function note(i: number) {
  const oct = Math.floor(i / 5) % 3; // wraps after three octaves
  return 262 * Math.pow(2, (oct * 12 + PENTA[i % 5]) / 12);
}

function fire(e: Pop) {
  const b = board.bubbles[e.id];
  const src = e.from >= 0 ? board.bubbles[e.from] : chainAt!;
  let dx = b.x - src.x, dy = b.y - src.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  dx /= d; dy /= d;
  if (e.crack) {
    crackShown[e.id] = true;
    flashes.push({ x: b.x, y: b.y, r: b.r, life: 0.18 });
    sounds.push(() => blip(1400, 0.04, 'square', 0.04));
    return;
  }
  gone[e.id] = true;
  chain++;
  punch = 1;
  const hue = hueOf(b, showCharge);
  const bomb = b.kind === 'bomb';
  rings.push({ x: b.x, y: b.y, R: reach(b, showCharge), t0: clock, hue, bomb, tap: false });
  flashes.push({ x: b.x, y: b.y, r: b.r, life: 0.22 });
  const nd = reduced ? 3 : bomb ? 16 : 6 + (e.id % 3);
  for (let i = 0; i < nd; i++) {
    const a = (i / nd) * Math.PI * 2 + Math.random() * 0.6;
    const v = (bomb ? 260 : 120) + Math.random() * (bomb ? 380 : 160);
    const life = 0.35 + Math.random() * 0.3;
    drops.push({ x: b.x, y: b.y, vx: Math.cos(a) * v + dx * 60, vy: Math.sin(a) * v + dy * 60, life, max: life, hue: bomb ? 30 + Math.random() * 20 : hue + (Math.random() - 0.5) * 30, size: bomb ? 7 : 3 + Math.random() * 3 });
  }
  if (!reduced) {
    const k = bomb ? 9 : 0.8;
    kvx += dx * k * 60; kvy += dy * k * 60;
  }
  if (bomb) {
    freeze = reduced ? 0 : 0.06;
    buzz(30);
    sounds.unshift(() => { blip(70, 0.4, 'sawtooth', 0.16, -40); blip(140, 0.2, 'square', 0.06, -80); });
  } else {
    const n = chain - 1;
    sounds.push(() => blip(note(n), 0.09, 'triangle', 0.07));
  }
  if (chain % 10 === 0) sounds.push(() => blip(65, 0.22, 'sine', 0.3, -25));
}

function advance(dt: number) {
  if (!animating) return;
  if (freeze > 0) { freeze -= dt; return; }
  clock += dt * speed;
  while (evi < events.length && events[evi].t <= clock && freeze <= 0) fire(events[evi++]);
  const lastT = events.length ? events[events.length - 1].t : 0;
  if (evi >= events.length && clock > lastT + GROW + 0.3) {
    animating = false;
    chainFade = 1;
    // a chord at the end, bigger for bigger chains
    if (chain > 0) {
      const base = chain >= 30 ? 196 : chain >= 10 ? 262 : 330;
      const notes = chain >= 10 ? [0, 4, 7, 12] : [0, 7];
      notes.forEach((n, i) => setTimeout(() => blip(base * Math.pow(2, n / 12), 0.5, 'sine', 0.07), i * 40));
    }
    const f = onSettle; onSettle = null;
    f?.();
  }
}

// ---------- input: hover (mouse) or press and hold (touch) to aim, release to pop ----------
let aim: { x: number; y: number } | null = null;
let pressing = false;
let pid = -1; // the pointer that's aiming (a second finger is ignored)
const toWorld = (e: PointerEvent) => ({ x: (e.clientX - ox) / s, y: (e.clientY - oy) / s });
const onBoard = (p: { x: number; y: number }) => p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
const canTap = () => mode === 'play' && !animating && !finished(save);
host.addEventListener('pointermove', (e) => {
  if (pressing ? e.pointerId === pid : e.pointerType === 'mouse') aim = toWorld(e);
});
host.addEventListener('pointerleave', () => { if (!pressing) aim = null; });
host.addEventListener('pointerdown', (e) => {
  if (mode === 'line') { skipLine(); return; }
  if (!canTap() || pressing) return;
  pressing = true;
  pid = e.pointerId;
  aim = toWorld(e);
  host.setPointerCapture?.(e.pointerId);
});
host.addEventListener('pointercancel', (e) => { if (e.pointerId === pid) { pressing = false; aim = null; } });
host.addEventListener('pointerup', (e) => {
  if (!pressing || e.pointerId !== pid) return;
  pressing = false;
  const p = toWorld(e);
  if (e.pointerType !== 'mouse') aim = null;
  if (!canTap() || !onBoard(p)) return;
  doTap(Math.round(p.x), Math.round(p.y));
});

function doTap(x: number, y: number) {
  const c = st.charge;
  const evs = tapOut(board, st, x, y);
  save.taps.push([x, y]);
  save.counts.push(st.counts[st.counts.length - 1]);
  saveDay(GAME, day, save); // at once, so a reload mid-chain keeps the tap
  const last = save.taps.length >= TAPS;
  startShow(evs, x, y, c, last);
  onSettle = () => tapDone(c);
  updateHud();
}

function tapDone(c: number) {
  const n = save.counts[c];
  tally = { text: `${mark(n)} ${n}`, sub: `tap ${c + 1}${c + 1 < TAPS ? ' · everything swells' : ''}`, life: 1.8 };
  if (n >= 30) buzz([30, 40, 60]);
  updateHud();
  if (finished(save)) setTimeout(() => void finish(), 1100);
}

// ---------- the result ----------
interface BoardReply {
  total: number; top: { rank: number; name: string; score: number; me: boolean }[]; me: { rank: number; score: number; name: string } | null;
  hist: { lo: number; hi: number; counts: number[] }; dist: number[][]; firsts: number[][];
}

async function api<T>(url: string, init?: RequestInit): Promise<T | { error: string }> {
  try {
    const r = await fetch(url, init);
    const j = await r.json();
    return r.ok ? (j as T) : { error: String(j.error ?? r.status) };
  } catch {
    return { error: 'offline' };
  }
}

function shareText(p: Line, topPct: number | null) {
  const sc = score();
  return [`Chain Pop #${num} ${medal(sc, p.score) || '💥'} ${sc}/${p.score}`, marks(save.counts), ...(topPct !== null ? [`top ${topPct}% today`] : []), link(GAME)].join('\n');
}

let card: HTMLElement | null = null;
let boardCache: BoardReply | null = null; // today's leaderboard, once loaded (re-opening the card doesn't fetch or post again)
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function finish() {
  mode = 'done';
  updateHud();
  showResult(await parReady);
}

/** Bombs popped on each tap of a line. */
function bombsPerTap(taps: number[][]) {
  const t = newState(board), out: number[] = [];
  for (const [x, y] of taps) {
    const before = t.popped.slice();
    tapOut(board, t, x, y);
    out.push(board.bubbles.filter((b) => b.kind === 'bomb' && t.popped[b.id] && !before[b.id]).length);
  }
  return out;
}

function titleFor(sc: number, p: Line) {
  const f = sc / p.score;
  return sc === total ? 'Perfect clear!' : sc > p.score ? 'Beat par!' : sc === p.score ? 'Par! The perfect line'
    : f >= 0.9 ? 'So close to par' : f >= 0.75 ? 'Big chains' : f >= 0.6 ? 'Nearly a medal' : f >= 0.4 ? 'Some good pops' : 'Fizzled out';
}

/** One line on what par did differently, if there's a lesson in it. */
function lesson(sc: number, p: Line) {
  if (sc >= p.score) return '';
  const [a, b, c] = save.counts;
  const mine = bombsPerTap(save.taps), theirs = bombsPerTap(p.taps);
  if (mine[0] + mine[1] > 0 && theirs[0] + theirs[1] === 0 && theirs[2] > 0)
    return 'Par saves the bombs for last: a bomb never swells, but the bubbles around it do.';
  if (c < Math.max(a, b)) return 'Your biggest chain came early. Later taps reach further: try saving the big cluster for last.';
  return '';
}

function showResult(p: Line) {
  mode = 'done';
  bar.hidden = true;
  updateHud();
  const sc = score(), m = medal(sc, p.score);
  markDone(GAME, day, `${m || '💥'} ${sc}/${p.score} ${marks(save.counts)}`);
  const top = Math.max(...save.counts);
  const tip = lesson(sc, p);
  const { streak, best, played } = stats(GAME, finished);
  const c = card = showCard({
    kicker: `Chain Pop #${num}`,
    title: titleFor(sc, p),
    html: `<div class="dbig">${m ? `<span class="cp-medal">${m}</span> ` : ''}${sc}<span class="cp-par"> / ${p.score} par</span></div>
      <p class="cp-taps">${save.counts.map((n, i) => `<span title="tap ${i + 1}">${mark(n)} ${n}</span>`).join('')}</p>
      <p>Biggest chain <b>${top}</b>. Par's line goes <b>${p.counts.join(' → ')}</b>.</p>
      ${tip ? `<p class="cp-tip">${tip}</p>` : ''}
      <div class="cp-beat"></div>`,
    share: shareText(p, null),
    countdown: true,
    streak, best, played,
    trio: { slug: GAME, day, num },
    button: { label: 'Watch the line', onClick: () => { closeCard(); playLine(p); } },
  });
  const btns = c.querySelector('.dbtns');
  if (btns) {
    const b = document.createElement('button');
    b.className = 'dsharebtn cp-board';
    b.textContent = 'See the board';
    b.onclick = () => { closeCard(); viewBoard(); };
    btns.append(b);
  }
  const slot = c.querySelector<HTMLElement>('.dslot')!;
  if (boardCache) renderBoard(c, slot, p, boardCache);
  else if (me().name && !save.posted) void post(c, slot, p);
  else void loadBoard(c, slot, p);
}

function nameForm(c: HTMLElement, slot: HTMLElement, p: Line) {
  const f = document.createElement('div');
  f.innerHTML = `<p class="dboard-note">Put your run on today's leaderboard</p>${nameFormHtml()}`;
  slot.prepend(f);
  wireNameForm(f, () => void post(c, slot, p));
}

async function post(c: HTMLElement, slot: HTMLElement, p: Line) {
  slot.innerHTML = '<p class="dboard-note">Posting your run…</p>';
  const r = await api<{ rank: number; players: number }>('/api/pop', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ player: me().id, name: me().name, day, taps: save.taps }),
  });
  if (!c.isConnected) return; // the card was closed or replaced meanwhile
  if ('error' in r) {
    if (r.error === 'day closed') { slot.innerHTML = '<p class="dboard-note">This board has closed: a new one is up.</p>'; return; }
    slot.innerHTML = `<p class="dboard-note">Couldn't post your run (${r.error === 'offline' ? 'no connection' : esc(r.error)}). <a href="#" class="retry">Try again</a></p>`;
    slot.querySelector<HTMLAnchorElement>('.retry')!.onclick = (e) => { e.preventDefault(); void post(c, slot, p); };
    return;
  }
  save.posted = true;
  saveDay(GAME, day, save);
  await loadBoard(c, slot, p);
}

async function loadBoard(c: HTMLElement, slot: HTMLElement, p: Line) {
  const b = await api<BoardReply>(`/api/pop?day=${day}&player=${me().id}`);
  if (!c.isConnected) return;
  if ('error' in b) { slot.innerHTML = ''; if (!save.posted) nameForm(c, slot, p); return; }
  boardCache = b;
  renderBoard(c, slot, p, b);
}

function renderBoard(c: HTMLElement, slot: HTMLElement, p: Line, b: BoardReply) {
  heat = b.firsts;
  const sc = score();
  // how you compare: counted from everyone's scores, with yours added if it isn't posted yet
  const inBoard = !!b.me;
  let below = 0, tied = inBoard ? 0 : 1;
  for (const [v, n] of b.dist) { if (v < sc) below += n; else if (v === sc) tied += n; }
  const players = b.total + (inBoard ? 0 : 1);
  const beat = beatPct(below, tied, players);
  const lo = Math.min(b.hist.lo, sc), hi = Math.max(b.hist.hi, sc);
  const counts = new Array(10).fill(0);
  for (const [v, n] of b.dist) counts[hi > lo ? Math.min(9, Math.floor(((v - lo) * 10) / (hi - lo + 1))) : 9] += n;
  const mine = hi > lo ? Math.min(9, Math.floor(((sc - lo) * 10) / (hi - lo + 1))) : 9;
  if (!inBoard) counts[mine]++;
  const beatEl = c.querySelector('.cp-beat');
  if (beatEl && beat !== null) beatEl.innerHTML = `<p>Better than <b>${beat}%</b> of today's players</p>`;
  const html = (players > 1 ? histHtml(`Today · ${players} player${players === 1 ? '' : 's'}`, counts, mine, String(lo), String(hi)) : '') +
    (b.top.length ? boardHtml('Leaderboard', b.top.slice(0, 10).map((x) => ({ rank: x.rank, name: x.name, score: String(x.score), me: x.me })),
      b.me && { rank: b.me.rank, name: b.me.name, score: String(b.me.score), me: true }) : '');
  slot.innerHTML = html;
  if (!inBoard) nameForm(c, slot, p);
  // the share line gets "top N% today" once we know it
  if (beat !== null && players > 1) {
    const text = shareText(p, Math.max(1, 100 - beat));
    const pre = c.querySelector('.dshare');
    if (pre) pre.textContent = text;
    const sb = c.querySelector<HTMLButtonElement>('.dsharebtn:not(.cp-board)');
    if (sb) sb.onclick = async () => {
      const r = await share(text);
      sb.textContent = r === 'copied' ? 'Copied!' : r === 'shared' ? 'Shared!' : 'Select the text above to copy';
    };
  }
}

// The finished board, with everyone's first taps and the par line.
function viewBoard() {
  mode = 'done';
  rebuild(save.taps);
  bar.hidden = false;
  updateHud();
}

// Watch par's line play out on a fresh board.
let lineTimer = 0;
function playLine(p: Line) {
  mode = 'line';
  bar.hidden = true;
  clearTimeout(lineTimer);
  rebuild([]);
  updateHud();
  let i = 0;
  const next = () => {
    if (mode !== 'line') return;
    if (i >= p.taps.length) { lineTimer = window.setTimeout(() => { if (mode === 'line') { rebuild(save.taps); showResult(p); } }, 1600); return; }
    const [x, y] = p.taps[i];
    lineAim = { x, y, t: performance.now() };
    lineTimer = window.setTimeout(() => {
      if (mode !== 'line') return;
      lineAim = null;
      const c = st.charge;
      const evs = tapOut(board, st, x, y);
      startShow(evs, x, y, c, i === p.taps.length - 1);
      onSettle = () => {
        const n = st.counts[c];
        tally = { text: `${mark(n)} ${n}`, sub: `par tap ${c + 1}`, life: 1.6 };
        updateHud();
        i++;
        lineTimer = window.setTimeout(next, 900);
      };
    }, 900);
  };
  lineTimer = window.setTimeout(next, 500);
}
let lineAim: { x: number; y: number; t: number } | null = null;
function skipLine() {
  clearTimeout(lineTimer);
  lineAim = null;
  mode = 'done';
  rebuild(save.taps);
  void parReady.then(showResult);
}

document.getElementById('results')!.onclick = () => { void parReady.then(showResult); };
document.getElementById('lineBtn')!.onclick = () => { void parReady.then(playLine); };
document.getElementById('parBtn')!.onclick = () => { showLine = !showLine; };

// ---------- drawing ----------
function drawBubble(b: Bubble, t: number) {
  // lit: hit and about to pop (it swells and brightens over the fuse)
  let lit = 0;
  if (animating) {
    for (let k = evi; k < events.length; k++) {
      const e = events[k];
      if (e.id === b.id && !e.crack) { const h = e.t - FUSE; if (clock >= h) lit = Math.min(1, (clock - h) / FUSE); break; }
    }
  }
  const wob = reduced ? 0 : Math.sin(t * 0.002 + b.id * 1.7) * 1.2;
  const grow = 1 + lit * 0.28;
  const x = X(b.x), y = Y(b.y + wob), r = b.r * s * grow;
  if (b.kind === 'bomb') {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    g.addColorStop(0, lit ? '#ffd27a' : '#5a5f73'); g.addColorStop(1, lit ? '#c0501a' : '#16181f');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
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
  const hue = hueOf(b);
  const l = lit * 25;
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, `hsla(${hue},90%,${85 + l * 0.4}%,0.95)`);
  g.addColorStop(0.6, `hsla(${hue},75%,${60 + l}%,0.88)`);
  g.addColorStop(1, `hsla(${hue},70%,${40 + l}%,0.88)`);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  if (lit) { ctx.fillStyle = `rgba(255,255,255,${lit * 0.45})`; ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.28, r * 0.17, -0.6, 0, Math.PI * 2); ctx.fill();
  if (b.kind === 'armor') {
    const cracked = crackShown[b.id];
    ctx.strokeStyle = cracked ? 'rgba(216,221,232,0.45)' : '#d8dde8';
    ctx.lineWidth = Math.max(2, r * 0.18);
    if (cracked) ctx.setLineDash([r * 0.5, r * 0.35]);
    ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (cracked) {
      ctx.strokeStyle = '#1a1c24';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - r * 0.2, y - r); ctx.lineTo(x + r * 0.1, y - r * 0.3); ctx.lineTo(x - r * 0.15, y + r * 0.2); ctx.lineTo(x + r * 0.2, y + r); ctx.stroke();
    }
  }
}

function drawReach(b: Bubble, touched: boolean) {
  const R = reachVis(b) * s;
  ctx.lineWidth = touched ? 1.6 : 1;
  ctx.strokeStyle = b.kind === 'bomb'
    ? `rgba(255,170,60,${touched ? 0.55 : 0.28})`
    : `hsla(${hueOf(b)},90%,70%,${touched ? 0.5 : 0.09 + 0.05 * Math.min(chargeVis, 2) + 0.35 * swell})`;
  ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), R, 0, Math.PI * 2); ctx.stroke();
}

function frame(now: number) {
  ctx.save();
  ctx.clearRect(0, 0, sw, sh);
  ctx.translate(kx, ky);
  // board
  const g = ctx.createLinearGradient(0, Y(0), 0, Y(H));
  g.addColorStop(0, '#1a1024'); g.addColorStop(1, '#0d0a18');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(X(0), Y(0), W * s, H * s, 14); ctx.fill();

  // everyone's first taps, as a glow under the board
  if (mode === 'done' && heat.length) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [hx, hy] of heat) {
      const R = 70 * s;
      const hg = ctx.createRadialGradient(X(hx), Y(hy), 0, X(hx), Y(hy), R);
      hg.addColorStop(0, 'rgba(255,95,162,0.22)'); hg.addColorStop(1, 'rgba(255,95,162,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(X(hx) - R, Y(hy) - R, R * 2, R * 2);
    }
    ctx.restore();
  }

  // what the aim touches
  const aiming = canTap() && aim && onBoard(aim) ? aim : null;
  const touched = (b: Bubble) => !!aiming && Math.sqrt((b.x - aiming.x) ** 2 + (b.y - aiming.y) ** 2) - b.r <= TAP_R;

  // reach rings: faint and dashed, swelling after each tap
  ctx.setLineDash([3, 5]);
  for (const b of board.bubbles) if (!gone[b.id]) drawReach(b, touched(b));
  ctx.setLineDash([]);

  for (const b of board.bubbles) if (!gone[b.id]) drawBubble(b, now);
  if (aiming) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    for (const b of board.bubbles) if (!gone[b.id] && touched(b)) { ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), b.r * s + 3, 0, Math.PI * 2); ctx.stroke(); }
  }

  // blasts
  for (const rg of rings) {
    const age = clock - rg.t0;
    if (age < 0) continue;
    const k = Math.min(1, age / GROW);
    const ease = 1 - (1 - k) * (1 - k);
    const fade = age > GROW ? Math.max(0, 1 - (age - GROW) / 0.25) : 1;
    const R = rg.R * ease * s;
    const X0 = X(rg.x), Y0 = Y(rg.y);
    ctx.lineWidth = rg.bomb ? 5 : rg.tap ? 2.5 : 3;
    ctx.strokeStyle = rg.bomb ? `rgba(255,170,60,${0.9 * fade})` : rg.tap ? `rgba(255,255,255,${0.8 * fade})` : `hsla(${rg.hue},95%,72%,${0.75 * fade})`;
    ctx.beginPath(); ctx.arc(X0, Y0, R, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = rg.bomb ? `rgba(255,200,120,${0.16 * fade})` : `hsla(${rg.hue},95%,75%,${0.1 * fade})`;
    ctx.fill();
  }
  // white flash rings
  for (const f of flashes) {
    const k = 1 - f.life / 0.22;
    ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, f.life / 0.22) * 0.9})`;
    ctx.lineWidth = 2 + (1 - k) * 2;
    ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), (f.r + f.r * 1.2 * k) * s, 0, Math.PI * 2); ctx.stroke();
  }
  // droplets
  for (const p of drops) {
    const a = Math.max(0, p.life / p.max);
    ctx.fillStyle = `hsla(${p.hue},95%,${65 + (1 - a) * 15}%,${a})`;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), Math.max(0.5, p.size * s * (0.5 + a * 0.7) + 1), 0, Math.PI * 2); ctx.fill();
  }

  // your taps (on the finished board), and par's line
  if (mode === 'done') {
    save.taps.forEach(([x, y], i) => {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(x), Y(y), TAP_R * s, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), X(x), Y(y) + 5);
    });
    if (showLine && par) par.taps.forEach(([x, y], i) => {
      ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(X(x), Y(y), TAP_R * s, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ffe066'; ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`par ${i + 1}`, X(x), Y(y) - TAP_R * s - 6);
    });
  }
  // the next tap of par's line, about to happen
  if (lineAim) {
    const k = Math.min(1, (now - lineAim.t) / 700);
    const R = TAP_R * s * (2.2 - 1.2 * k);
    ctx.strokeStyle = `rgba(255,224,102,${0.3 + 0.7 * k})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(X(lineAim.x), Y(lineAim.y), R, 0, Math.PI * 2); ctx.stroke();
  }
  // the tap preview
  if (aiming) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(X(aiming.x), Y(aiming.y), TAP_R * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
  }

  // the chain counter, at the tap
  if (chainAt && chain > 0 && (animating || chainFade > 0)) {
    const a = animating ? 1 : chainFade;
    const sc = 1 + (reduced ? 0 : punch * 0.45);
    const size = Math.min(64, 22 + chain * 0.6);
    ctx.save();
    ctx.translate(X(chainAt.x), Y(chainAt.y) - TAP_R * s - 18);
    ctx.scale(sc, sc);
    ctx.globalAlpha = a;
    ctx.font = `900 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(10,8,20,0.8)';
    ctx.strokeText(`×${chain}`, 0, 0);
    ctx.fillStyle = chain >= 30 ? '#ffb347' : chain >= 10 ? '#ff7ab8' : '#fff';
    ctx.fillText(`×${chain}`, 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // the per-tap tally banner
  if (tally) {
    const a = Math.min(1, tally.life / 0.3, (1.8 - tally.life) / 0.15 + 0.01);
    const yb = Y(0) + 70 + (reduced ? 0 : (1 - Math.min(1, (1.8 - tally.life) / 0.2)) * -20);
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = 'rgba(11,12,18,0.78)';
    ctx.beginPath(); ctx.roundRect(sw / 2 - 90, yb - 34, 180, 62, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.fillText(tally.text, sw / 2, yb + 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(tally.sub, sw / 2, yb + 20);
    ctx.globalAlpha = 1;
  }

  // taps left, under the board
  const by = Y(H) + 34;
  if (mode !== 'done') {
    // one dot a tap, each labelled with how far that tap's blasts reach: later taps hit harder
    ctx.textAlign = 'center';
    for (let i = 0; i < TAPS; i++) {
      const used = i < st.charge, cx = sw / 2 + (i - 1) * 44;
      ctx.fillStyle = used ? 'rgba(255,255,255,0.15)' : `hsl(${chargeHue(i)},90%,65%)`;
      ctx.beginPath(); ctx.arc(cx, by, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = used ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.7)';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(`×${Math.round(Math.pow(CHARGE, i) * 10) / 10}`, cx, by + 24);
    }
  }
  if (mode === 'done' && heat.length && !card?.isConnected) {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Pink glow: where ${heat.length} players tapped first`, sw / 2, Y(H) - 14);
  }
  // a word on bombs and armor when you aim at one (teaches them where they're met); else how to tap
  const kinds = aiming ? board.bubbles.filter((b) => !gone[b.id] && touched(b)).map((b) => b.kind) : [];
  const hint = kinds.includes('bomb') ? 'Bomb: a big blast now, but it never swells'
    : kinds.includes('armor') ? 'Armored: needs two blasts in one tap. A crack lasts.'
    : mode === 'play' && st.charge === 0 && !animating ? (coarse ? 'Hold to aim, let go to pop' : 'Click to pop') : '';
  if (hint) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '500 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(hint, sw / 2, by - 18);
  }
}

// ---------- loop ----------
let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const wasAnimating = animating;
  advance(dt);
  if (wasAnimating) updateHud();
  // at most two sounds a frame (bombs first)
  for (const f of sounds.slice(0, 2)) f();
  sounds = [];
  // rings swell to the new charge once a tap has settled
  if (!animating && chargeVis < st.charge) {
    chargeVis = Math.min(st.charge, chargeVis + dt * (reduced ? 10 : 2.2));
    swell = 1;
  } else swell = Math.max(0, swell - dt * 1.2);
  if (!animating) clock += dt; // let the last rings fade
  for (let i = rings.length - 1; i >= 0; i--) if (clock - rings[i].t0 > GROW + 0.3) rings.splice(i, 1);
  for (const p of drops) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.04, dt); p.vy = p.vy * Math.pow(0.04, dt) + 300 * dt; p.life -= dt; }
  for (let i = drops.length - 1; i >= 0; i--) if (drops[i].life <= 0) drops.splice(i, 1);
  for (const f of flashes) f.life -= dt;
  for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].life <= 0) flashes.splice(i, 1);
  punch *= Math.pow(0.0005, dt);
  if (!animating && chainFade > 0) chainFade = Math.max(0, chainFade - dt * 0.8);
  if (tally) { tally.life -= dt; if (tally.life <= 0) tally = null; }
  // camera kick: a stiff spring back to rest
  for (let t = 0; t < dt; t += 1 / 240) {
    const h = Math.min(1 / 240, dt - t);
    kvx += (-kx * 900 - kvx * 30) * h; kvy += (-ky * 900 - kvy * 30) * h;
    kx += kvx * h; ky += kvy * h;
  }
  const kl = Math.sqrt(kx * kx + ky * ky);
  if (kl > 14) { kx *= 14 / kl; ky *= 14 / kl; }
  frame(now);
  requestAnimationFrame(loop);
}

// ---------- start ----------
muteButton();
if (finished(save)) {
  mode = 'done';
  void parReady.then((p) => showResult(p));
} else {
  const resuming = save.taps.length > 0;
  showCard({
    kicker: `Chain Pop #${num}`,
    title: resuming ? 'Welcome back' : 'Three taps. Save the big one.',
    html: resuming
      ? `<p>You have <b>${left()}</b> tap${left() === 1 ? '' : 's'} left on today's board.</p>`
      : `<p>Popped bubbles blast their neighbours. After each tap, <b>everything left swells</b> and reaches further.</p>`,
    button: { label: resuming ? 'Keep popping' : 'Start', onClick: () => { closeCard(); mode = 'play'; blip(440, 0.08); updateHud(); } },
  });
}
updateHud();
requestAnimationFrame(loop);

// Chain Pop rules: the day's board and how blasts spread. Pure and deterministic, so a day's three
// taps can be re-run anywhere (the server too) to check a score.
import { rng } from '../daily/day';

// Only + - * / and Math.sqrt here (never hypot, sin, cos, or sort with a random comparator): those are
// exact and ordered the same in every JS engine, so a board and its taps play out the same on a phone
// and on the server.
const len2 = (x: number, y: number) => Math.sqrt(x * x + y * y);

export const W = 1000;
export const H = 1400;
export const TAPS = 3;
export const TAP_R = 60; // the blast a tap makes
export const BOMB_R = 175;
export const DT = 1 / 60;
const GROW = 0.16; // seconds for a blast to reach full size
const FUSE = 0.04; // seconds between being hit and popping

export type Kind = 'pop' | 'bomb' | 'armor';
export interface Bubble { id: number; x: number; y: number; r: number; kind: Kind; hue: number }
export interface Board { bubbles: Bubble[] }

export const blastOf = (b: Bubble) => (b.kind === 'bomb' ? BOMB_R : b.r * 2.6);

/** The day's board: clusters that pop together, gaps between them, bombs that bridge gaps,
 *  armored bubbles that need two blasts. */
export function makeBoard(day: string): Board {
  const r = rng(`chainpop:${day}`);
  const between = (a: number, b: number) => a + r() * (b - a);
  const bubbles: Bubble[] = [];
  const hues = [330, 280, 200, 170, 45];
  for (let i = hues.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [hues[i], hues[j]] = [hues[j], hues[i]]; }
  hues.length = 3;
  const fits = (x: number, y: number, rad: number) =>
    x > rad + 20 && x < W - rad - 20 && y > rad + 20 && y < H - rad - 20 &&
    bubbles.every((o) => len2(o.x - x, o.y - y) > o.r + rad + 6);
  const add = (x: number, y: number, rad: number, kind: Kind, hue: number) => {
    if (fits(x, y, rad)) bubbles.push({ id: bubbles.length, x, y, r: rad, kind, hue });
  };

  const clusters = 7 + Math.floor(r() * 3);
  for (let c = 0; c < clusters; c++) {
    const cx = between(120, W - 120), cy = between(140, H - 140);
    const hue = hues[c % hues.length];
    const n = 5 + Math.floor(r() * 8);
    for (let i = 0, tries = 0; i < n && tries < 80; tries++) {
      const ox = between(-150, 150), oy = between(-150, 150);
      if (ox * ox + oy * oy > 150 * 150) continue; // a point in a circle, without sin and cos
      const before = bubbles.length;
      add(cx + ox, cy + oy, between(20, 32), r() < 0.12 ? 'armor' : 'pop', hue);
      if (bubbles.length > before) i++;
    }
  }
  // loners in the gaps, and a few bombs
  for (let i = 0, tries = 0; i < 14 && tries < 300; tries++) {
    const before = bubbles.length;
    add(between(60, W - 60), between(60, H - 60), between(18, 28), 'pop', hues[Math.floor(r() * hues.length)]);
    if (bubbles.length > before) i++;
  }
  for (let i = 0, tries = 0; i < 4 && tries < 300; tries++) {
    const before = bubbles.length;
    add(between(120, W - 120), between(140, H - 140), 30, 'bomb', 0);
    if (bubbles.length > before) i++;
  }
  return { bubbles };
}

export interface Blast { x: number; y: number; R: number; t: number; hit: Set<number>; from: number } // from: bubble id, -1 for a tap
export interface State {
  popped: Set<number>;
  cracked: Set<number>; // armored bubbles hit once
  blasts: Blast[];
  fuses: { id: number; t: number }[];
}

export const newState = (): State => ({ popped: new Set(), cracked: new Set(), blasts: [], fuses: [] });

export function tap(st: State, x: number, y: number) {
  st.blasts.push({ x, y, R: TAP_R, t: 0, hit: new Set(), from: -1 });
}

/** Advance one step. Returns the bubbles that popped in it (for sound and sparks). */
export function step(b: Board, st: State): Bubble[] {
  const popped: Bubble[] = [];
  for (const f of st.fuses) f.t -= DT;
  for (const f of st.fuses.filter((f) => f.t <= 0)) {
    const bub = b.bubbles[f.id];
    st.popped.add(f.id);
    st.blasts.push({ x: bub.x, y: bub.y, R: blastOf(bub), t: 0, hit: new Set([f.id]), from: f.id });
    popped.push(bub);
  }
  st.fuses = st.fuses.filter((f) => f.t > 0);
  for (const bl of st.blasts) {
    bl.t += DT;
    const rad = bl.R * Math.min(1, bl.t / GROW);
    for (const bub of b.bubbles) {
      if (st.popped.has(bub.id) || bl.hit.has(bub.id) || st.fuses.some((f) => f.id === bub.id)) continue;
      if (len2(bub.x - bl.x, bub.y - bl.y) > rad + bub.r) continue;
      bl.hit.add(bub.id);
      if (bub.kind === 'armor' && !st.cracked.has(bub.id)) st.cracked.add(bub.id);
      else st.fuses.push({ id: bub.id, t: FUSE });
    }
  }
  st.blasts = st.blasts.filter((bl) => bl.t < GROW + 0.25);
  return popped;
}

export const settled = (st: State) => st.blasts.length === 0 && st.fuses.length === 0;

/** Run until everything settles; returns how many popped. */
export function resolve(b: Board, st: State): number {
  const before = st.popped.size;
  for (let i = 0; i < 6000 && !settled(st); i++) step(b, st);
  return st.popped.size - before;
}

/** The best first tap on the board, searched on a grid: shown after you finish. */
export function bestFirstTap(b: Board): { x: number; y: number; n: number } {
  let best = { x: 0, y: 0, n: -1 };
  for (const bub of b.bubbles) {
    if (bub.kind === 'armor') continue;
    const st = newState();
    tap(st, bub.x, bub.y);
    const n = resolve(b, st);
    if (n > best.n) best = { x: bub.x, y: bub.y, n };
  }
  return best;
}

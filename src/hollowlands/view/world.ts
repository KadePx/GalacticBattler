// The world overlay: the land itself (drawn from the world's seed, so everyone sees the same
// hills and woods), roads between colonies and the colonies they connect, and a list to go
// and look at any of them.

import { TICKS_PER_DAY } from '../config';
import { hash32 } from '../sim/rng';
import { REGION_H, REGION_W } from '../sim/world';
import { esc } from './words';

export interface WorldSite { id: string; name: string; x: number; y: number; founded: number; from?: string; pop: number; ruler?: string; dead?: number; ruins?: string; wars?: string[] }
/** How colonies stand with each other (by pair, 'a|b'), who is on the road between them, and the tournament called (see sim/routes.ts). */
export interface WorldPacts { ties: Record<string, { trade?: number; ally?: number; kin?: number; trib?: string }>; trips: { a: string; b: string; t0: number; t1: number; k: string }[]; tourney?: { host: string; day: number } }

// Region size in cells (the same grid as sim/world.ts), and canvas pixels per cell.
const W = REGION_W;
const H = REGION_H;
const CELL = 6;
/** Drawings below were made for 20-pixel cells. */
const K = CELL / 20;

function noise(seed: number, salt: number, x: number, y: number, scale: number): number {
  const fx = x / scale;
  const fy = y / scale;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  let tx = fx - x0;
  let ty = fy - y0;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const h = (a: number, b: number): number => hash32(seed, 777, salt, a, b) / 4294967296;
  const a = h(x0, y0);
  const b = h(x0 + 1, y0);
  const c = h(x0, y0 + 1);
  const d = h(x0 + 1, y0 + 1);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

type Land = 'sea' | 'lake' | 'marsh' | 'plain' | 'forest' | 'hills' | 'mount';

/** Which side of the land the sea lies on: 0 west, 1 east, 2 north, 3 south. */
const seaSide = (seed: number): number => seed % 4;

/** How high the land is at a point: rolling ground with mountain ranges running through it. */
function height(seed: number, x: number, y: number): number {
  const e = noise(seed, 1, x, y, 13) * 0.6 + noise(seed, 2, x, y, 5) * 0.3 + noise(seed, 8, x, y, 2.2) * 0.1;
  const ridge = 1 - Math.abs(noise(seed, 7, x, y, 15) * 2 - 1);
  return e + Math.max(0, ridge - 0.72) * 1.1;
}

/** How far a point is in from the sea's edge, in cells. */
function inland(seed: number, x: number, y: number): number {
  const s = seaSide(seed);
  return s === 0 ? x : s === 1 ? W - 1 - x : s === 2 ? y : H - 1 - y;
}

/** What covers a point of the region (in cell units). Colonies always sit on open, dry ground. */
function landAt(seed: number, sites: WorldSite[], x: number, y: number, e = height(seed, x, y)): Land {
  const m = noise(seed, 3, x, y, 9) * 0.8 + noise(seed, 6, x, y, 3) * 0.2;
  let near = 99;
  for (const s of sites) near = Math.min(near, Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y));
  if (near < 1.4) return 'plain';
  if (inland(seed, x, y) / 6 + e * 0.6 + (noise(seed, 9, x, y, 6) - 0.5) * 0.25 < 0.55) return 'sea';
  if (e > 0.78 && near > 2) return 'mount';
  if (e > 0.66) return 'hills';
  if (m > 0.74 && e < 0.38 && near > 2) return 'lake';
  if (m > 0.62 && e < 0.46) return 'marsh';
  if (m > 0.47 || noise(seed, 4, x, y, 3) > 0.72) return 'forest';
  return 'plain';
}

/** What covers each cell (sampled at its middle), for the things drawn on top. */
function lands(seed: number, sites: WorldSite[]): Land[] {
  const out: Land[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out.push(landAt(seed, sites, x + 0.5, y + 0.5));
  return out;
}

/** Rivers: each rises in high ground and runs downhill towards the sea, or into another river. */
function rivers(seed: number, sites: WorldSite[]): [number, number][][] {
  const out: [number, number][][] = [];
  const n = 3 + (hash32(seed, 780) % 2);
  const s = seaSide(seed);
  const sea: [number, number] = s === 0 ? [-1, 0] : s === 1 ? [1, 0] : s === 2 ? [0, -1] : [0, 1];
  for (let k = 0; k < n; k++) {
    // a spring: the highest of a few places looked at, away from the sea
    let bx = 0;
    let by = 0;
    let best = -1;
    for (let t = 0; t < 30; t++) {
      const x = 2 + (hash32(seed, 781, k, t) % (W - 4));
      const y = 2 + (hash32(seed, 782, k, t) % (H - 4));
      const v = height(seed, x, y) + inland(seed, x, y) / (s < 2 ? W : H) * 0.5;
      if (v > best && out.every((r) => r.every(([px, py]) => Math.hypot(px - x, py - y) > 8))) { best = v; bx = x; by = y; }
    }
    if (best < 0) continue;
    const line: [number, number][] = [[bx, by]];
    let x = bx;
    let y = by;
    let dx = sea[0];
    let dy = sea[1];
    for (let step = 0; step < 400; step++) {
      const gx = height(seed, x + 0.5, y) - height(seed, x - 0.5, y);
      const gy = height(seed, x, y + 0.5) - height(seed, x, y - 0.5);
      const wob = (noise(seed, 783 + k, x, y, 4) - 0.5) * 0.9;
      let vx = dx * 0.62 - gx * 2.2 + sea[0] * 0.3 - sea[1] * wob;
      let vy = dy * 0.62 - gy * 2.2 + sea[1] * 0.3 + sea[0] * wob;
      const l = Math.hypot(vx, vy) || 1;
      vx /= l;
      vy /= l;
      x += vx * 0.5;
      y += vy * 0.5;
      dx = vx;
      dy = vy;
      line.push([x, y]);
      if (x < -1 || y < -1 || x > W + 1 || y > H + 1) break;
      if (landAt(seed, sites, x, y) === 'sea' && inland(seed, x, y) < W / 3) break;
      // joining another river ends this one
      const join = out.find((r) => r.some(([px, py]) => Math.hypot(px - x, py - y) < 0.7));
      if (join && step > 4) break;
    }
    if (line.length > 12) out.push(line);
  }
  return out;
}

// The map is pixel art: drawn at 6 pixels to a cell with whole pixels only, and shown at a whole multiple of that.
const KINDS: Land[] = ['sea', 'lake', 'marsh', 'plain', 'forest', 'hills', 'mount'];
/** Samples per cell side for the ground (2-pixel blocks). */
const SUB = 3;
/** [plain, lit, shaded] for each ground, in the game's palette. */
const TONE: Record<Land, [string, string, string]> = {
  sea: ['#3f7fae', '#4c8fbb', '#356f9c'], lake: ['#5aa5c4', '#6fb3c4', '#4c93ad'], marsh: ['#6fa07a', '#7dab85', '#5f8f6c'], plain: ['#80b48d', '#8cc095', '#74a782'],
  forest: ['#5f9a72', '#6aa67c', '#528a66'], hills: ['#b3b98a', '#c6c99a', '#989f72'], mount: ['#9e919a', '#b3a7ad', '#84767f'],
};
const INK = '#1b1420';

/** A block of whole pixels. */
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string): void {
  ctx.fillStyle = col;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}
/** A small picture from rows of letters ('.' clear), its middle bottom at (x, y); `flip` mirrors it. */
function stamp(ctx: CanvasRenderingContext2D, x: number, y: number, rows: string[], pal: Record<string, string>, flip = false): void {
  const w = rows[0].length;
  const x0 = Math.round(x) - (w >> 1);
  const y0 = Math.round(y) - rows.length + 1;
  for (let r = 0; r < rows.length; r++) for (let q = 0; q < w; q++) {
    const ch = rows[r][flip ? w - 1 - q : q];
    if (ch !== '.') { ctx.fillStyle = pal[ch]; ctx.fillRect(x0 + q, y0 + r, 1, 1); }
  }
}
/** A line of whole pixels; `on`/`off` make it dashed. */
function pline(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, w = 1, on = 0, off = 0, phase = 0): number {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let n = phase;
  ctx.fillStyle = col;
  for (;;) {
    if (!on || n % (on + off) < on) ctx.fillRect(x0 - ((w - 1) >> 1), y0 - ((w - 1) >> 1), w, w);
    n++;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return n;
}
/** The road's curve as a run of pixel lines. */
function pcurve(ctx: CanvasRenderingContext2D, l: { ax: number; ay: number; mx: number; my: number; bx: number; by: number }, col: string, w: number, on = 0, off = 0): void {
  let px = l.ax, py = l.ay, n = 0;
  for (let k = 1; k <= 16; k++) {
    const u = k / 16, v = 1 - u;
    const x = v * v * l.ax + 2 * v * u * l.mx + u * u * l.bx;
    const y = v * v * l.ay + 2 * v * u * l.my + u * u * l.by;
    n = pline(ctx, px, py, x, y, col, w, on, off, n);
    px = x; py = y;
  }
}

/** The ground at sub-cell samples, once, with a one-sample border so the shore pass can look at neighbours. */
function landGrid(seed: number, sites: WorldSite[]): { at: (x: number, y: number) => Land; hi: (x: number, y: number) => number } {
  const gw = W * SUB + 2;
  const gh = H * SUB + 2;
  const g = new Uint8Array(gw * gh);
  const e = new Float32Array(gw * gh);
  for (let y = -1; y <= H * SUB; y++) for (let x = -1; x <= W * SUB; x++) {
    const i = (y + 1) * gw + x + 1;
    const fx = (x + 0.5) / SUB;
    const fy = (y + 0.5) / SUB;
    const h = height(seed, fx, fy);
    e[i] = h;
    g[i] = KINDS.indexOf(landAt(seed, sites, fx, fy, h));
  }
  return { at: (x, y) => KINDS[g[(y + 1) * gw + x + 1]], hi: (x, y) => e[(y + 1) * gw + x + 1] };
}

function drawLand(ctx: CanvasRenderingContext2D, seed: number, land: Land[], sites: WorldSite[], flows: [number, number][][]): void {
  const px = CELL / SUB;
  const grid = landGrid(seed, sites);
  const wet = (x: number, y: number): boolean => { const k = grid.at(x, y); return k === 'sea' || k === 'lake'; };
  for (let y = 0; y < H * SUB; y++) for (let x = 0; x < W * SUB; x++) {
    const k = grid.at(x, y);
    let tone = 0;
    if (k === 'sea' || k === 'lake') tone = (x * 3 + y * 5) % 11 === 0 ? 1 : 0;
    else {
      // light on slopes facing the north-west, shade on the far side; a checker between
      const sl = (grid.hi(x + 1, y + 1) - grid.hi(x - 1, y - 1)) * 4;
      tone = sl > 0.16 ? 1 : sl < -0.16 ? 2 : sl > 0.07 ? ((x + y) % 2 ? 1 : 0) : sl < -0.07 ? ((x + y) % 2 ? 2 : 0) : 0;
    }
    dot(ctx, x * px, y * px, px, px, TONE[k][tone]);
  }
  // the shore: sand on the land's side, foam on the water's
  for (let y = 0; y < H * SUB; y++) for (let x = 0; x < W * SUB; x++) {
    const here = wet(x, y);
    const edge = wet(x + 1, y) !== here || wet(x - 1, y) !== here || wet(x, y + 1) !== here || wet(x, y - 1) !== here;
    if (!edge) continue;
    if (!here) dot(ctx, x * px, y * px, px, px, '#e4d8a8');
    else if ((x + y) % 2 === 0) dot(ctx, x * px, y * px, px, px, '#9fdde0');
  }
  // rivers, widening as they run
  for (const line of flows) for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    pline(ctx, ax * CELL, ay * CELL, bx * CELL, by * CELL, '#4c93ad', i > 40 ? 3 : 2);
  }
  for (const line of flows) for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    pline(ctx, ax * CELL, ay * CELL, bx * CELL, by * CELL, '#6fb3c4', i > 40 ? 2 : 1);
  }
  // what grows and stands on each cell, top row first so nearer things overlap further ones
  const TREE = ['.g.', 'ggh', 'dgg', '.t.'];
  const PINE = ['.g.', '.g.', 'dgh', '.t.'];
  const PEAK = ['...w...', '..wkd..', '..kkd..', '.kkkdd.', '.kkkddd', 'kkkkddd'];
  const BIG = ['....w....', '...wwd...', '...wkd...', '..kkkdd..', '..kkkdd..', '.kkkkddd.', '.kkkkdddd', 'kkkkkdddd'];
  const pal = { g: '#2f7350', h: '#46906a', d: '#235a42', t: '#3b2a34', k: '#84767f', w: '#f1ead6' } as Record<string, string>;
  const mpal = { k: '#b3a7ad', d: '#6b5d68', w: '#f1ead6' } as Record<string, string>;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = land[y * W + x];
    const r = (n: number): number => hash32(seed, 778, x, y, n) / 4294967296;
    const cx = x * CELL;
    const cy = y * CELL;
    if (k === 'forest') {
      for (let t = 0; t < 2; t++) stamp(ctx, cx + 1 + Math.floor(r(t) * 4), cy + 3 + Math.floor(r(t + 9) * 3), r(t + 20) > 0.6 ? PINE : TREE, pal);
    } else if (k === 'hills') {
      const hx = cx + 1 + Math.floor(r(1) * 2);
      dot(ctx, hx + 1, cy + 2, 3, 1, '#7d8458'); dot(ctx, hx, cy + 3, 1, 1, '#7d8458'); dot(ctx, hx + 4, cy + 3, 1, 1, '#7d8458');
    } else if (k === 'mount') {
      stamp(ctx, cx + 3 + Math.floor((r(2) - 0.5) * 3), cy + 5, r(5) > 0.55 ? BIG : PEAK, mpal);
    } else if (k === 'marsh') {
      const mx = cx + 1 + Math.floor(r(0) * 3);
      dot(ctx, mx, cy + 2, 1, 2, '#3f6b52'); dot(ctx, mx + 2, cy + 3, 1, 2, '#3f6b52');
    } else if (k === 'sea' && r(3) > 0.86) dot(ctx, cx + 1, cy + 3, 3, 1, '#7fb6d6');
  }
}

/** The land, rivers and what grows on them, drawn once per world shape and kept: drawing it costs a lot. */
let landCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function landLayer(seed: number, sites: WorldSite[]): HTMLCanvasElement | null {
  const key = `${seed}|${sites.length}|${sites.filter((s) => s.dead).length}`;
  if (landCache?.key === key) return landCache.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = W * CELL;
  canvas.height = H * CELL;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawLand(ctx, seed, lands(seed, sites), sites, rivers(seed, sites));
  landCache = { key, canvas };
  return canvas;
}

/** Push apart name labels that would cover each other (measured as laid out, so it works at any width). */
function spreadLabels(box: HTMLElement): void {
  const els = Array.from(box.querySelectorAll<HTMLElement>('.wlabel'));
  if (els.length < 2) return;
  const bh = box.clientHeight;
  const r = els.map((e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, h: b.height, dy: 0 }; });
  const top0 = box.getBoundingClientRect().top;
  const GAP = 1;
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    const order = r.map((_, k) => k).sort((a, b) => r[a].t + r[a].dy - (r[b].t + r[b].dy) || a - b);
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = r[order[i]];
        const b = r[order[j]];
        if (a.r <= b.l || b.r <= a.l) continue;
        const at = a.t + a.dy;
        const bt = b.t + b.dy;
        const need = at + a.h + GAP - bt;
        if (need <= 0 || bt + b.h + GAP <= at) continue;
        // the lower one steps down, unless that would take it off the map: then the upper one steps up
        if (bt + need + b.h - top0 <= bh) b.dy += need;
        else a.dy -= need;
        moved = true;
      }
    }
    if (!moved) break;
  }
  els.forEach((e, k) => { if (r[k].dy) e.style.marginTop = `${Math.round(r[k].dy)}px`; });
}

/** A small dark plate with a picture on it (the seals on the roads, the swords of a war). */
function plate(ctx: CanvasRenderingContext2D, x: number, y: number, rows: string[], pal: Record<string, string>): void {
  x = Math.round(x); y = Math.round(y);
  dot(ctx, x - 5, y - 5, 11, 11, INK);
  dot(ctx, x - 4, y - 4, 9, 9, '#2b2132');
  stamp(ctx, x, y + 3, rows, pal);
}

/** Two colonies at war: a red dashed line, crossed swords at the middle. */
function warLine(ctx: CanvasRenderingContext2D, a: WorldSite, b: WorldSite): void {
  const ax = a.x * CELL + CELL / 2;
  const ay = a.y * CELL + CELL / 2;
  const bx = b.x * CELL + CELL / 2;
  const by = b.y * CELL + CELL / 2;
  pline(ctx, ax, ay, bx, by, INK, 3, 4, 3);
  pline(ctx, ax, ay, bx, by, '#ee6a5c', 1, 4, 3);
  plate(ctx, (ax + bx) / 2, (ay + by) / 2, ['s.....s', '.s...s.', '..s.s..', '...s...', '..s.s..', '.h...h.', 'h.....h'], { s: '#f1ead6', h: '#e9c45a' });
}

/** The line a road takes between two places: its two ends and the point it bends toward (the same whichever end is named first). */
function roadLine(seed: number, p: WorldSite, q: WorldSite): { ax: number; ay: number; mx: number; my: number; bx: number; by: number } {
  const [a, b] = p.id < q.id ? [p, q] : [q, p];
  const ax = a.x * CELL + CELL / 2;
  const ay = a.y * CELL + CELL / 2;
  const bx = b.x * CELL + CELL / 2;
  const by = b.y * CELL + CELL / 2;
  const bend = ((hash32(seed, 779, a.x, a.y, b.x * 64 + b.y) / 4294967296) - 0.5) * 60;
  return { ax, ay, mx: (ax + bx) / 2 - (by - ay) * (bend / 200), my: (ay + by) / 2 + (bx - ax) * (bend / 200), bx, by };
}

/** A point part of the way along the road from p to q (f from 0 to 1), and which way the road runs there. */
function alongRoad(seed: number, p: WorldSite, q: WorldSite, f: number): { x: number; y: number; dx: number } {
  const l = roadLine(seed, p, q);
  const u = p.id < q.id ? f : 1 - f;
  const v = 1 - u;
  const x = v * v * l.ax + 2 * v * u * l.mx + u * u * l.bx;
  const y = v * v * l.ay + 2 * v * u * l.my + u * u * l.by;
  const tx = 2 * v * (l.mx - l.ax) + 2 * u * (l.bx - l.mx);
  return { x, y, dx: (p.id < q.id ? tx : -tx) >= 0 ? 1 : -1 };
}

/** What binds two colonies, as small seals side by side where their road is half run: a coin for trade, a shield for an alliance, a ring for a marriage, a chest for tribute. */
function tieSeals(ctx: CanvasRenderingContext2D, seed: number, a: WorldSite, b: WorldSite, t: { trade?: number; ally?: number; kin?: number; trib?: string }): void {
  const kinds: string[] = [];
  if (t.ally !== undefined) kinds.push('ally');
  if (t.trade !== undefined) kinds.push('trade');
  if (t.kin !== undefined) kinds.push('kin');
  if (t.trib !== undefined) kinds.push('trib');
  if (!kinds.length) return;
  const mid = alongRoad(seed, a, b, 0.5);
  kinds.forEach((k, n) => {
    const x = mid.x + (n - (kinds.length - 1) / 2) * 12;
    const y = mid.y;
    if (k === 'trade') plate(ctx, x, y, ['..ggg..', '.gyyyg.', 'gyygyyg', 'gygggyg', 'gyygyyg', '.gyyyg.', '..ggg..'], { g: '#b98a2a', y: '#e9c45a' });
    else if (k === 'ally') plate(ctx, x, y, ['bbbbbbb', 'bwwlwwb', 'bwwlwwb', 'blllllb', 'bwwlwwb', '.bwlwb.', '..bbb..'], { b: '#3f5fae', w: '#7c9cff', l: '#e6ecff' });
    else if (k === 'kin') plate(ctx, x, y, ['.......', '.pp.pp.', 'p..p..p', 'p..p..p', 'p..p..p', '.pp.pp.', '.......'], { p: '#f59ab4' });
    else {
      // a chest, and an arrow toward the town that is paid
      const to = t.trib === a.id ? b : a;
      const from = to === a ? b : a;
      const right = to.x >= from.x;
      plate(ctx, x, y, ['.......', '.ddddd.', 'dlllllld'.slice(0, 7), 'dpppppd', 'dppyppd', 'dpppppd', '.......'], { d: '#5a3d6a', l: '#d9b8f0', p: '#b98be0', y: '#e9c45a' });
      dot(ctx, x + (right ? 6 : -8), y, 3, 1, '#f1ead6');
      dot(ctx, x + (right ? 7 : -7), y - 1, 1, 3, '#f1ead6');
    }
  });
}

/** Someone on the road: a caravan's carts, a tribute cart, an envoy or knights on horseback, a bridal cart. */
function traveller(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, k: string, bob: number): void {
  const flip = dx < 0;
  const at = (off: number): number => x + (flip ? -off : off);
  const cart = (off: number, body: string, cover: string): void => stamp(ctx, at(off), y + 2 + bob, ['.cccc....', 'cccccc...', 'bbbbbb.oo', 'bbbbbboooo', '.k..k.o.o'].map((r) => r.slice(0, 9)), { c: cover, b: body, o: '#8c6764', k: INK }, flip);
  const horse = (off: number, coat: string, flag: string): void => stamp(ctx, at(off), y + 2 + bob, ['.ff....', '.f.....', '.pr....', '.rr.hh.', 'hhhhhh.', 'hhhhh..', 'h...h..'], { f: flag, p: '#693b4e', r: '#d7d7bd', h: coat }, flip);
  if (k === 'caravan') { cart(-6, '#8c6764', '#ebe3cc'); cart(6, '#8c6764', '#d7d7bd'); }
  else if (k === 'tribute') cart(0, '#5a3d6a', '#b98be0');
  else if (k === 'bride') { horse(-7, '#693b4e', '#f59ab4'); cart(4, '#8c3a3a', '#f8d6e2'); }
  else if (k === 'envoy') horse(0, '#d7d7bd', '#3f8a5e');
  else if (k === 'relief') { horse(-5, '#532a41', '#7c9cff'); horse(4, '#693b4e', '#7c9cff'); }
  else { horse(-5, '#693b4e', '#ee6a5c'); horse(4, '#532a41', '#ee6a5c'); }
}

/** A dirt road that wanders a little between two places (thinner when either end is abandoned). */
function road(ctx: CanvasRenderingContext2D, seed: number, a: WorldSite, b: WorldSite): void {
  const l = roadLine(seed, a, b);
  if (a.dead || b.dead) { pcurve(ctx, l, '#b9ad8f', 1, 1, 3); return; }
  pcurve(ctx, l, '#8c7a5c', 2);
  pcurve(ctx, l, '#e4d8a8', 1, 2, 2);
}

/** A colony: a cluster of roofs that grows with its people, or a ring of stones if abandoned. */
function settlement(ctx: CanvasRenderingContext2D, s: WorldSite, here: boolean, mine: boolean): void {
  const cx = Math.round(s.x * CELL + CELL / 2);
  const cy = Math.round(s.y * CELL + CELL / 2);
  if (here || mine) {
    // a square of gold round the town on screen; dashes round your own
    const R = 10;
    const col = here ? '#e9c45a' : '#f1ead6';
    for (const [x0, y0, x1, y1] of [[-R + 2, -R, R - 2, -R], [-R + 2, R, R - 2, R], [-R, -R + 2, -R, R - 2], [R, -R + 2, R, R - 2]]) {
      pline(ctx, cx + x0, cy + y0, cx + x1, cy + y1, INK, 3);
      pline(ctx, cx + x0, cy + y0, cx + x1, cy + y1, col, 1, here ? 0 : 2, here ? 0 : 2);
    }
  }
  if (s.dead) {
    for (const [dx, dy] of [[-4, -2], [0, -4], [4, -2], [5, 2], [1, 4], [-3, 3]]) { dot(ctx, cx + dx - 1, cy + dy - 1, 3, 3, INK); dot(ctx, cx + dx, cy + dy, 1, 1, '#9e919a'); }
    return;
  }
  const n = Math.max(2, Math.min(7, Math.round(s.pop / 6)));
  const spots: [number, number][] = [[0, 1], [-5, -2], [5, -1], [-4, 4], [5, 5], [0, -5], [-8, 2]];
  const HOUSE = ['..r..', '.rrr.', 'rrRRR', 'kwwkk', 'kwdkk'];
  const HALL = ['...r...', '..rrr..', '.rrrRR.', 'rrrrRRR', 'kwwwkkk', 'kwdwkkk'];
  const order = spots.slice(0, n).map((p, k) => ({ p, k })).sort((a, b) => a.p[1] - b.p[1]);
  for (const { p, k } of order) {
    const rows = k === 0 ? HALL : HOUSE;
    const x = cx + p[0], y = cy + p[1] + 2;
    dot(ctx, x - (rows[0].length >> 1) - 1, y - 1, rows[0].length + 2, 3, INK);
    stamp(ctx, x, y, rows, { r: k % 3 === 2 ? '#5d6a87' : '#c95a45', R: k % 3 === 2 ? '#444d66' : '#8c3a3a', w: '#ebe3cc', k: '#cfc3a8', d: '#532a41' });
  }
}

const TRIP_WORD: Record<string, string> = { caravan: 'A caravan', tribute: 'A tribute cart', envoy: 'An envoy', knights: 'Knights', relief: 'Riders', bride: 'A bridal party' };

export class WorldView {
  private el: HTMLElement;
  /** redraws those on the roads while the map is open */
  private timer = 0;

  constructor(private go: (id: string) => void) {
    this.el = document.createElement('div');
    this.el.id = 'world';
    this.el.className = 'hidden';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-c],[data-x]');
      if (!t) { if (e.target === this.el) this.close(); return; }
      if (t.dataset.x !== undefined) this.close();
      else if (t.dataset.c) this.go(t.dataset.c);
    });
  }

  close(): void {
    this.el.classList.add('hidden');
    if (this.timer) { clearInterval(this.timer); this.timer = 0; }
  }

  /** `pacts` is how the colonies stand and who is on the road; `tick` gives the hour of the world now, so travellers can be put where they have got to. */
  open(sites: WorldSite[], here: string, mine: Record<string, string>, seed = 1, pacts?: WorldPacts, tick?: () => number): void {
    const by = new Map(sites.map((s) => [s.id, s]));
    if (this.timer) { clearInterval(this.timer); this.timer = 0; }
    const ties = Object.entries(pacts?.ties ?? {}).map(([key, t]) => { const [x, y] = key.split('|'); return { a: by.get(x), b: by.get(y), t }; }).filter((x): x is { a: WorldSite; b: WorldSite; t: WorldPacts['ties'][string] } => !!x.a && !!x.b && !x.a.dead && !x.b.dead);
    const bonds = (s: WorldSite): string => {
      const out: string[] = [];
      const names = (f: (t: WorldPacts['ties'][string], o: WorldSite) => boolean): string => ties.filter((x) => (x.a === s || x.b === s) && f(x.t, x.a === s ? x.b : x.a)).map((x) => esc((x.a === s ? x.b : x.a).name)).join(' and ');
      const ally = names((t) => t.ally !== undefined);
      const trade = names((t) => t.trade !== undefined);
      const kin = names((t) => t.kin !== undefined);
      const pays = names((t) => t.trib === s.id);
      const paid = names((t) => t.trib !== undefined && t.trib !== s.id);
      if (ally) out.push(`allied with ${ally}`);
      if (trade) out.push(`trades with ${trade}`);
      if (kin) out.push(`kin by marriage to ${kin}`);
      if (pays) out.push(`pays tribute to ${pays}`);
      if (paid) out.push(`takes tribute from ${paid}`);
      if (pacts?.tourney?.host === s.id) out.push('holding a tournament');
      return out.length ? ` · <span class="up">${out.join(' · ')}</span>` : '';
    };
    const year = (t: number): number => Math.floor(t / (TICKS_PER_DAY * 60)) + 1;
    const rows = sites.slice().sort((a, b) => (a.dead ? 1 : 0) - (b.dead ? 1 : 0) || (b.id in mine ? 1 : 0) - (a.id in mine ? 1 : 0) || b.pop - a.pop).map((s) => {
      const p = s.from ? by.get(s.from) : undefined;
      const foes = (s.wars ?? []).map((id) => by.get(id)?.name).filter(Boolean);
      const sub = s.dead ? 'Abandoned' : `${s.pop} people${s.ruler ? ' · ruled by ' + esc(s.ruler) : ''}${foes.length ? ` · <span class="down">at war with ${foes.map((n) => esc(n!)).join(' and ')}</span>` : ''}${bonds(s)}`;
      const origin = p ? `Founded from ${esc(p.name)} in year ${year(s.founded)}${s.ruins ? `, on the ruins of ${esc(s.ruins)}` : ''}` : 'One of the first colonies';
      return `<button class="wrow${s.id === here ? ' here' : ''}" data-c="${s.id}"><b>${esc(s.name)}${s.id in mine ? ` <span class="tie kin"><i class="pm">◆</i> ${mine[s.id] ? esc(mine[s.id]) + ' lives here' : 'Your colonist lives here'}</span>` : ''}${s.id === here ? ' <span class="tie dim">Viewing</span>' : ''}</b><span>${sub}</span><span>${origin}</span></button>`;
    }).join('');
    // names over the map, as links, placed where the canvas puts the colonies
    // a colony founded on a ruin stands on the same spot: only the living one is named
    const named = sites.filter((s) => !s.dead || !sites.some((o) => !o.dead && o.x === s.x && o.y === s.y));
    const labels = named.map((s) => `<button class="wlabel${s.id === here ? ' here' : ''}${s.id in mine ? ' mine' : ''}${s.dead ? ' dead' : ''}" data-c="${s.id}" style="left:${(((s.x + 0.5) / W) * 100).toFixed(2)}%;top:${((((s.y + 0.5) * CELL + 12) / (H * CELL)) * 100).toFixed(2)}%">${s.id in mine ? '◆ ' : ''}${esc(s.name)}</button>`).join('');
    this.el.innerHTML = `<div class="wbox panel"><div class="whead"><b>The Hollow Lands</b><span>${sites.filter((s) => !s.dead).length} colonies</span><button class="icon" data-x title="Close" aria-label="Close">&times;</button></div><div class="wmapbox"><canvas class="wmap" width="${W * CELL}" height="${H * CELL}"></canvas><canvas class="wtrips" width="${W * CELL}" height="${H * CELL}" style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none"></canvas>${labels}</div>${ties.length || pacts?.trips.length ? '<div class="hint wkey" style="margin:8px 2px 0">On the roads: a coin for a trade agreement, a shield for an alliance, rings for a marriage between houses, a chest for tribute (the arrow points to the town that is paid). Carts and riders are caravans, envoys and knights on their way. <span class="wnow"></span></div>' : ''}<div class="wlist">${rows}</div></div>`;
    const canvas = this.el.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    const layer = ctx ? landLayer(seed, sites) : null;
    if (ctx && layer) {
      ctx.drawImage(layer, 0, 0);
      // roads: from each colony to the one that founded it, and to its two nearest neighbours
      const done = new Set<string>();
      const link = (a: WorldSite, b: WorldSite): void => {
        const key = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
        if (done.has(key)) return;
        done.add(key);
        road(ctx, seed, a, b);
      };
      for (const s of sites) { const p = s.from ? by.get(s.from) : undefined; if (p) link(p, s); }
      for (const a of sites) {
        const near = sites.filter((o) => o !== a).sort((x, y) => Math.hypot(x.x - a.x, x.y - a.y) - Math.hypot(y.x - a.x, y.y - a.y) || (x.id < y.id ? -1 : 1));
        for (const b of near.slice(0, 2)) if (Math.hypot(b.x - a.x, b.y - a.y) < 30) link(a, b);
      }
      // wars: a red line of crossed blades between the two
      // those bound to each other have a road between them, whoever else is nearer
      for (const x of ties) link(x.a, x.b);
      for (const s of sites) for (const id of s.wars ?? []) { const o = by.get(id); if (o && !o.dead && !s.dead && (s.id < o.id || !(o.wars ?? []).includes(s.id))) warLine(ctx, s, o); }
      for (const x of ties) tieSeals(ctx, seed, x.a, x.b, x.t);
      for (const s of sites) settlement(ctx, s, s.id === here, s.id in mine);
      // a tournament called: crossed lances over the town that holds it
      const th = pacts?.tourney ? by.get(pacts.tourney.host) : undefined;
      if (th && !th.dead) {
        const x = th.x * CELL + CELL / 2;
        const y = th.y * CELL + CELL / 2 - 12;
        pline(ctx, x - 5, y + 5, x + 5, y - 5, INK, 3); pline(ctx, x + 5, y + 5, x - 5, y - 5, INK, 3);
        pline(ctx, x - 5, y + 5, x + 5, y - 5, '#f1ead6', 1); pline(ctx, x + 5, y + 5, x - 5, y - 5, '#f1ead6', 1);
        dot(ctx, x + 5, y - 7, 4, 3, '#ee6a5c'); dot(ctx, x - 9, y - 7, 4, 3, '#ee6a5c');
      }
      // a dark frame, like the game's own panels
      dot(ctx, 0, 0, canvas.width, 2, INK); dot(ctx, 0, canvas.height - 2, canvas.width, 2, INK); dot(ctx, 0, 0, 2, canvas.height, INK); dot(ctx, canvas.width - 2, 0, 2, canvas.height, INK);
    }
    // shown at a whole number of screen pixels to each map pixel, as big as will fit (never blurred)
    const mapBox = this.el.querySelector<HTMLElement>('.wmapbox');
    if (mapBox) {
      const fit = (): void => {
        const room = (mapBox.parentElement?.clientWidth ?? 0) - 32;
        const k = Math.max(1, Math.floor(room / (W * CELL)));
        mapBox.style.width = room >= W * CELL ? `${W * CELL * k}px` : '100%';
      };
      this.el.classList.remove('hidden');
      fit();
    }
    this.el.classList.remove('hidden');
    const box = this.el.querySelector<HTMLElement>('.wmapbox');
    if (box) spreadLabels(box);
    // those on the roads, moved along a little at a time while the map is open
    const over = this.el.querySelector<HTMLCanvasElement>('.wtrips');
    const octx = over?.getContext('2d');
    const trips = (pacts?.trips ?? []).map((t) => ({ t, a: by.get(t.a), b: by.get(t.b) })).filter((x): x is { t: WorldPacts['trips'][number]; a: WorldSite; b: WorldSite } => !!x.a && !!x.b);
    const nowEl = this.el.querySelector<HTMLElement>('.wnow');
    if (over && octx && trips.length) {
      let frame = 0;
      const draw = (): void => {
        frame++;
        const now = tick ? tick() : Math.max(...trips.map((x) => x.t.t0));
        octx.clearRect(0, 0, over.width, over.height);
        const said: string[] = [];
        for (const { t, a, b } of trips) {
          if (now < t.t0 || now > t.t1 || t.t1 <= t.t0) continue;
          const p = alongRoad(seed, a, b, (now - t.t0) / (t.t1 - t.t0));
          traveller(octx, p.x, p.y, p.dx, t.k, frame % 2 ? 0 : -1);
          said.push(`${TRIP_WORD[t.k] ?? 'Travellers'} from ${a.name} to ${b.name}`);
        }
        if (nowEl) nowEl.textContent = said.length ? `Now: ${said.slice(0, 4).join('; ')}${said.length > 4 ? `; and ${said.length - 4} more` : ''}.` : '';
      };
      draw();
      this.timer = window.setInterval(draw, 450);
    }
  }
}

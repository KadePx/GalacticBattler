// Maps the land shader reads that are cheaper to work out than to download: rivers and lakes as distances,
// climates as soft-edged sheets, paving and lamplight. The planner reads the same water, so nothing is built in it.
import { tent } from './grid';
import { at, BD, BW, chaikin, clamp, H, hypot, toPlan, W } from './paper';
import type { Bed, House, Lamp, Town } from './types';

type F32 = Float32Array; type U8 = Uint8Array<ArrayBuffer>;

// ---------- rivers and lakes ----------
export const REACH = 3; // how far from a bank its distance is known, in cells
/** Rivers as they are drawn, corners rounded. */
export const drawn = (rivers: Bed[]): Bed[] => rivers.map((r) => chaikin(r));
/** Lakes with soft outlines, ready for banks(). */
export const softLakes = (lake: Uint8Array): F32 => tent(Float32Array.from(lake), W, H, 2);
/** Distance to the nearest bank, below zero in the water, for the rows of cells y0 to y1 with S samples per cell. K rounds
 *  the corners where two rivers run close or meet. d and own are room for the answer and for one river at a time. */
function banks(rivers: Bed[], lakes: F32, S: number, K: number, y0: number, y1: number, d: F32, own: F32): void {
  const w = W * S, top = y0 * S, rows = (y1 - y0) * S, R = REACH, hit: number[] = []; d.fill(R); own.fill(R);
  for (let Y = y0; Y < y1; Y++) for (let X = 0; X < W; X++) {
    const c = clamp(Y, 1, H - 2) * W + clamp(X, 1, W - 2); if (lakes[c] < 0.001 && lakes[c - 1] < 0.001 && lakes[c + 1] < 0.001 && lakes[c - W] < 0.001 && lakes[c + W] < 0.001) continue;
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) d[((Y - y0) * S + v) * w + X * S + u] = Math.min(R, (0.42 - at(lakes, W, H, X + (u + 0.5) / S - 0.5, Y + (v + 0.5) / S - 0.5)) * 3.4);
  }
  for (const r of rivers) {
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i], ya = Math.max(0, Math.floor((Math.min(a[1], b[1]) + 0.5 - R) * S) - top), yb = Math.min(rows - 1, Math.ceil((Math.max(a[1], b[1]) + 0.5 + R) * S) - top); if (ya > yb) continue;
      const ha = a[2], hd = b[2] - ha, vx = b[0] - a[0], vy = b[1] - a[1], q = vx * vx + vy * vy || 1e-9, xa = Math.max(0, Math.floor((Math.min(a[0], b[0]) + 0.5 - R) * S)), xb = Math.min(w - 1, Math.ceil((Math.max(a[0], b[0]) + 0.5 + R) * S));
      for (let y = ya; y <= yb; y++) for (let x = xa, k = y * w + xa; x <= xb; x++, k++) { const px = (x + 0.5) / S - 0.5 - a[0], py = (y + top + 0.5) / S - 0.5 - a[1], t = Math.max(0, Math.min(1, (px * vx + py * vy) / q)), ex = px - vx * t, ey = py - vy * t, e = Math.sqrt(ex * ex + ey * ey) - (ha + hd * t); if (e < own[k]) { if (own[k] === R) hit.push(k); own[k] = e; } }
    }
    for (const k of hit) { const e = own[k], s = d[k], m = K ? Math.max(K - Math.abs(e - s), 0) / K : 0; d[k] = Math.min(e, s) - m * m * K * 0.25; own[k] = R; } hit.length = 0;
  }
}
export const WS = 3; // samples per cell in the planner's water
export function waterField(rivers: Bed[], lakes: F32): F32 { const n = W * WS * H * WS, d = new Float32Array(n); banks(rivers, lakes, WS, 0, 0, H, d, new Float32Array(n)); return d; }
/** The water as the shader reads it: four samples per cell, one byte each, 128 at the bank. Worked out in strips, so it needs little room. */
export const WET = 4;
export function waterMap(rivers: Bed[], lakes: F32): U8 {
  const w = W * WET, out = new Uint8Array(w * H * WET).fill(255), rows = 64, n = w * rows * WET, d = new Float32Array(n), own = new Float32Array(n);
  for (let y = 0; y < H; y += rows) { banks(rivers, lakes, WET, 0.6, y, Math.min(H, y + rows), d, own); const o = y * WET * w; for (let k = 0; k < n; k++) if (d[k] < REACH) out[o + k] = clamp(Math.round((d[k] / REACH) * 127 + 128), 0, 255); }
  return out;
}

// ---------- climates ----------
const TILE = 32, SOFT = 5, KEEP = 7, KERNEL = [1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1].map((v) => v / 1024);
/** Every climate has a channel, and neighbours never share one, so the edge between any two is where two channels cross.
 *  wt: how strongly each of the eight channels shows in a cell, id: which climate it means there. Four channels to a map. */
export function climateMaps(clim: Uint8Array, channel: ArrayLike<number>): { wt: [U8, U8]; id: [U8, U8] } {
  const n = W * H, wt: [U8, U8] = [new Uint8Array(n * 4), new Uint8Array(n * 4)], id: [U8, U8] = [new Uint8Array(n * 4), new Uint8Array(n * 4)];
  const E = TILE + 2 * KEEP, who = new Uint8Array(E * E), next = new Uint8Array(E * E), mask = new Float32Array(E * E), mid = new Float32Array(E * E), local = new Uint8Array(E * E);
  for (let ty = 0; ty < H; ty += TILE) for (let tx = 0; tx < W; tx += TILE) {
    let kinds = 0; for (let y = 0; y < E; y++) { const o = clamp(ty + y - KEEP, 0, H - 1) * W; for (let x = 0; x < E; x++) { const b = clim[o + clamp(tx + x - KEEP, 0, W - 1)]; local[y * E + x] = b; if (b) kinds |= 1 << b; } }
    for (let c = 0; c < 8; c++) {
      let here = 0; for (let b = 1; b < 19; b++) if (kinds & (1 << b) && channel[b] === c) here++; if (!here) continue; const o = c >> 2, k = c & 3;
      for (let i = 0; i < E * E; i++) { const b = local[i], on = b && channel[b] === c; mask[i] = on ? 1 : 0; who[i] = on ? b : 0; }
      for (let t = 0; t < KEEP; t++) { next.set(who); for (let y = 0; y < E; y++) for (let x = 0; x < E; x++) { const i = y * E + x; if (!who[i]) next[i] = (x && who[i - 1]) || (x < E - 1 && who[i + 1]) || (y && who[i - E]) || (y < E - 1 && who[i + E]) || 0; } who.set(next); }
      for (let y = 0; y < E; y++) for (let x = KEEP; x < KEEP + TILE; x++) { let s = 0; for (let q = -SOFT; q <= SOFT; q++) s += KERNEL[q + SOFT] * mask[y * E + x + q]; mid[y * E + x] = s; }
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const i = (y + KEEP) * E + x + KEEP, j = ((ty + y) * W + tx + x) * 4 + k; let s = 0; for (let q = -SOFT; q <= SOFT; q++) s += KERNEL[q + SOFT] * mid[i + q * E]; wt[o][j] = Math.round(s * 255); id[o][j] = who[i]; }
    }
  }
  return { wt, id };
}

// ---------- towns ----------
export const PS = 2; // samples per cell of the two maps below
/** For every spot: nothing yet, which town it belongs to (its number + 1), and how far it is from the paving of 1890
 *  and of 1800: 128 at the edge, below that on it. */
export function pavingMap(towns: Town[]): U8 {
  const px = new Uint8Array(W * PS * H * PS * 4); for (let i = 0; i < px.length; i += 4) px[i + 2] = px[i + 3] = 255; for (const t of towns) pave(px, t); return px;
}
const byte = (v: number) => clamp(Math.round((v / 3) * 127 + 128), 0, 255), box = (u: number, v: number, a: number, b: number, r: number) => { const x = Math.abs(u) - a + r, y = Math.abs(v) - b + r; return hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - r; };
/** A part of a map, from one corner to just before the other. */
export type Rect = [x0: number, y0: number, x1: number, y1: number];
const round = (x: number, y: number, m: number): Rect => [Math.max(0, Math.floor((x - m) * PS)), Math.max(0, Math.floor((y - m) * PS)), Math.min(W * PS, Math.ceil((x + m) * PS)), Math.min(H * PS, Math.ceil((y + m) * PS))];
/** Paves one town. later: it comes to a map that is in use, and leaves alone what lies nearer to another town. Gives the part of the map it has changed. */
export function pave(px: U8, t: Town, later = false): Rect {
  const S = PS, w = W * S, sn = t.stn, far = sn.yard, r = round(t.cx, t.cy, t.reach + 5);
  for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) {
    const X = (x + 0.5) / S - 0.5, Y = (y + 0.5) / S - 0.5, [u, v] = toPlan(t, X, Y), k = (y * w + x) * 4, dx = X - sn.x, dy = Y - sn.y, yard = box(dx * sn.ny - dy * sn.nx, dx * sn.nx + dy * sn.ny - (far - 0.72) / 2, 1.75, (far + 0.72) / 2, 0.3); let a = 3, b = 3;
    t.blocks.forEach((q, n) => { const e = box(u - q.i * BW, v - q.j * BD, BW / 2 + 0.38, BD / 2 + 0.38, 0.5); a = Math.min(a, e); if (n < 3) b = Math.min(b, e + 0.12); });
    if (later) { if (px[k + 1] && byte(a) >= px[k + 2]) continue; px[k + 2] = px[k + 3] = 255; } px[k + 1] = t.k + 1; px[k + 2] = Math.min(px[k + 2], byte(Math.min(a, yard))); px[k + 3] = Math.min(px[k + 3], byte(b));
  }
  return r;
}
/** Paves the streets round one block: from now on it counts among those that are there from the start. far: how far they still have to spread. */
export function paveBlock(px: U8, t: Town, q: { i: number; j: number }, [cx, cy]: [number, number], far = 0): Rect {
  const S = PS, w = W * S, r = round(cx, cy, 5); for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) { const k = (y * w + x) * 4; if (px[k + 1] !== t.k + 1) continue; const [u, v] = toPlan(t, (x + 0.5) / S - 0.5, (y + 0.5) / S - 0.5); px[k + 3] = Math.min(px[k + 3], byte(Math.min(3, box(u - q.i * BW, v - q.j * BD, BW / 2 + 0.38, BD / 2 + 0.38, 0.5) + 0.12 + far))); } return r;
}
const DARK = ['rock', 'heap', 'mill', 'pier', 'stop', 'sheep', 'quay', 'crossing', 'stall', 'well', 'skiff'];
/** How much lamplight falls on every spot, in 1800 and in 1890. */
export function lampMap(houses: House[], lamps: Lamp[]): U8 {
  const S = PS, w = W * S, h = H * S, out = new Uint8Array(w * h * 2), L = new Float32Array(w * h), cut = (1 + 25) ** -1.5;
  const dot = (x: number, y: number, e: number, v: number) => { const R = e * 5; x = (x + 0.5) * S - 0.5; y = (y + 0.5) * S - 0.5; for (let j = Math.max(0, Math.ceil(y - R * S)); j <= Math.min(h - 1, y + R * S); j++) for (let i = Math.max(0, Math.ceil(x - R * S)); i <= Math.min(w - 1, x + R * S); i++) { const q = ((i - x) ** 2 + (j - y) ** 2) / (S * S * e * e), f = (1 + q) ** -1.5 - cut; if (f > 0) L[j * w + i] += v * f; } }; // a lamp e above the ground lights a pool about that wide
  const lit = houses.filter((q) => !DARK.includes(q.m)); for (const q of lit) if (q.at === 0) dot(q.x, q.y, 0.9, 0.3); for (let i = 0; i < w * h; i++) out[i * 2] = 255 * Math.min(1, L[i]); L.fill(0);
  for (const q of lit) if (q.gone > 1) { const big = q.m === 'works' || q.m === 'station'; dot(q.x, q.y, big ? 1.5 : 0.6, big ? 0.5 : 0.09); } for (const q of lamps) dot(q.x, q.y, q.h, q.v); for (let i = 0; i < w * h; i++) out[i * 2 + 1] = 255 * (1 - Math.exp(-L[i] * 1.1));
  return out;
}
/** Which blocks stand, for the street shader, 16 by 16 for each town: 1 the square, 2 there from the start, above that the moment they are built. */
export function blockMap(towns: Town[]): U8 { const o = new Uint8Array(256 * towns.length); for (const t of towns) t.blocks.forEach((b, n) => { o[t.k * 256 + (b.j + 8) * 16 + b.i + 8] = !n ? 1 : n < 3 ? 2 : 3 + Math.round(b.t * 200); }); return o; }

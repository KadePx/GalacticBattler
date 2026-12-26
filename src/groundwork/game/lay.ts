// From points on the map to a way that can be drawn: how high it lies, where it humps over a river, and the paths
// boats take from one landing to the next.
import { chaikin, clamp, fieldAt, ground, H, hypot, measure, spotOn, W } from '../paper';
import type { Line, Pt, Road } from '../types';
import type { Leap } from './ways';

/** How far apart the points of a finished way are. */
export const STEP = 0.4;
const r2 = (v: number): number => Math.round(v * 100) / 100;
/** The same line with points at even distances, short enough to be kept in a saved game. */
export function even(p: Pt[], step = STEP): Pt[] { const q = measure(p.map((e): Pt => [e[0], e[1]]) as Pt[] as Line), m = Math.max(2, Math.round(q.total / step)); return Array.from({ length: m + 1 }, (_, i): Pt => { const e = i === m ? { x: p[p.length - 1][0], y: p[p.length - 1][1] } : i ? spotOn(q, (i / m) * q.total) : { x: p[0][0], y: p[0][1] }; return [r2(e.x), r2(e.y)]; }); }

/** Puts a way on the ground: it climbs each step of paper on a small ramp and humps over rivers. from, to: heights it starts and ends with, where it leaves another way. */
export function lay(pts: Pt[], leaps: Leap[], from = NaN, to = NaN): Road {
  const p = measure(pts.map((e): Pt => [e[0], e[1]]) as Pt[] as Road), n = p.length, side = (i: number, k: number) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return Math.max(0, ground(p[i][0] - ((b[1] - a[1]) / l) * k, p[i][1] + ((b[0] - a[0]) / l) * k)); };
  const g = p.map((_, i) => Math.max(side(i, 0), side(i, -0.19), side(i, 0.19))), base = g.map((v, i) => Math.max(g[Math.max(0, i - 1)], v, g[Math.min(n - 1, i + 1)])); p.late = 0; p.gone = p.map(() => 9); p.bridges = [];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (const b of leaps) { if (b.x < x0 - 1 || b.x > x1 + 1 || b.y < y0 - 1 || b.y > y1 + 1) continue; let d = 0.45, k = -1; for (let i = 0; i < n; i++) { const e = hypot(p[i][0] - b.x, p[i][1] - b.y); if (e < d) { d = e; k = i; } } if (k < 1 || k > n - 2) continue; const tx = p[k + 1][0] - p[k - 1][0], ty = p[k + 1][1] - p[k - 1][1], l = hypot(tx, ty) || 1; if (Math.abs(tx * b.nx + ty * b.ny) / l < 0.9 || p.bridges.some((o) => Math.abs(o.s - p.len[k]) < o.half + b.half)) continue; p.bridges.push({ s: p.len[k] + ((b.x - p[k][0]) * tx + (b.y - p[k][1]) * ty) / l, half: b.half, h: b.h }); }
  for (let i = 0; i < n; i++) for (const b of p.bridges) { const t = (p.len[i] - b.s) / b.half; if (Math.abs(t) < 1) base[i] = b.h + 0.2 * (1 - t * t); }
  let y = [...base]; for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] - 0.5 * (p.len[i] - p.len[i - 1])); for (let i = n - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - 0.5 * (p.len[i + 1] - p.len[i])); y = y.map((v, i) => Math.min(v, base[i] + 0.4));
  for (let t = 0; t < 4; t++) y = y.map((v, i) => (i && i < n - 1 ? (y[i - 1] + v * 2 + y[i + 1]) / 4 : v)); y = y.map((v, i) => Math.max(v, base[i]));
  for (const [h, e] of [[from, 0], [to, 1]]) { if (Number.isNaN(h)) continue; const o = h - (e ? y[n - 1] : y[0]); for (let i = 0; i < n; i++) { const s = e ? p.total - p.len[i] : p.len[i]; if (s < 2) y[i] = Math.max(g[i], y[i] + o * (1 - s / 2)); } } p.y = y; return p;
}
/** A piece of a way, from s0 to s1 along it. */
export function piece(r: Road, s0: number, s1: number): Road {
  const a = Math.max(0, Math.min(s0, s1)), b = Math.min(r.total, Math.max(s0, s1)), pts: Pt[] = [], y: number[] = [], gone: number[] = [], len: number[] = [], add = (s: number, i = -1) => { if (i >= 0) { pts.push([r[i][0], r[i][1]]); y.push(r.y[i]); gone.push(r.gone[i]); } else { const q = spotOn(r, s); pts.push([q.x, q.y]); y.push(q.h); gone.push(r.gone[q.i]); } len.push(s - a); };
  add(a); for (let i = 0; i < r.length; i++) if (r.len[i] > a + 0.05 && r.len[i] < b - 0.05) add(r.len[i], i); add(b);
  const p = pts as Pt[] as Road; p.len = len; p.total = b - a; p.y = y; p.gone = gone; p.late = 0; p.bridges = r.bridges.filter((q) => q.s > a && q.s < b).map((q) => ({ ...q, s: q.s - a })); return p;
}

// ---------- the sea ----------
const C = 4, cw = W / C, ch = H / C; let deep: Uint8Array | null = null;
/** The way of a boat from one spot at the shore to another, or null where no water leads there. a: which way the sea lies from there. */
export function sail(p: { x: number; y: number; a: number }, q: { x: number; y: number; a: number }): Line | null {
  if (!deep) { deep = new Uint8Array(cw * ch); for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { let m = -9, wet = 0; for (const [a, b] of [[1.5, 1.5], [0, 0], [3, 0], [0, 3], [3, 3]]) { const f = fieldAt(i * C + a, j * C + b); m = Math.max(m, f); if (f < -0.05) wet++; } deep[j * cw + i] = m < -1.2 ? 3 : m < -0.45 ? 2 : m < -0.05 ? 1 : wet > 2 ? 4 : 0; } } // 4: half of it is water, for narrow bays
  const sea = deep, out = (e: typeof p, d: number): Pt => [e.x + Math.cos(e.a) * d, e.y + Math.sin(e.a) * d], cell = (e: typeof p): number => { for (let d = 3; d < 22; d += 1) for (const t of [0, 0.4, -0.4, 0.9, -0.9]) { const x = e.x + Math.cos(e.a + t) * d, y = e.y + Math.sin(e.a + t) * d, c = Math.floor(clamp(y, 0, H - 1) / C) * cw + Math.floor(clamp(x, 0, W - 1) / C); if (sea[c]) return c; } return -1; }, A = cell(p), B = cell(q); if (A < 0 || B < 0) return null;
  const G = new Float64Array(cw * ch).fill(1e9), P = new Int32Array(cw * ch).fill(-1), heap = new Heap(), bx = B % cw, by = (B / cw) | 0, far = (c: number) => hypot((c % cw) - bx, ((c / cw) | 0) - by); G[A] = 0; heap.push(far(A), A);
  while (heap.size) { const c = heap.pop(); if (c === B) break; const x = c % cw, y = (c / cw) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if ((!i && !j) || x + i < 0 || y + j < 0 || x + i >= cw || y + j >= ch) continue; const n = c + j * cw + i; if (!sea[n] || (i && j && (!sea[c + i] || !sea[c + j * cw]))) continue; const g = G[c] + (i && j ? 1.414 : 1) * [0, 2.2, 1.3, 1, 6][sea[n]]; if (g < G[n]) { G[n] = g; P[n] = c; heap.push(g + far(n), n); } } }
  if (G[B] > 1e8) return null; const L: Pt[] = []; for (let c = B; c >= 0; c = P[c]) L.unshift([(c % cw) * C + 1.5, ((c / cw) | 0) * C + 1.5]);
  for (let t = 0; t < 14; t++) for (let i = 1; i < L.length - 1; i++) { const x = L[i][0] * 0.4 + (L[i - 1][0] + L[i + 1][0]) * 0.3, y = L[i][1] * 0.4 + (L[i - 1][1] + L[i + 1][1]) * 0.3; if (fieldAt(x, y) < -0.3) L[i] = [x, y]; }
  const line = measure(even(chaikin(chaikin([out(p, 2.3), out(p, 3.6), ...L.slice(1, -1), out(q, 3.6), out(q, 2.3)])), 1.4) as Pt[] as Line); let y = line.map((e) => Math.min(-0.28, ground(e[0], e[1]))); for (let k = 0; k < 8; k++) y = y.map((v, i) => (y[Math.max(0, i - 1)] + v * 2 + y[Math.min(y.length - 1, i + 1)]) / 4); line.y = y; return line;
}

/** Numbers with a value each; the smallest value comes out first. */
export class Heap {
  private k: number[] = []; private v: number[] = [];
  get size(): number { return this.k.length; }
  clear(): void { this.k.length = this.v.length = 0; }
  push(k: number, v: number): void { const { k: K, v: V } = this; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop(): number { const { k: K, v: V } = this, out = V[0], k = K.pop()!, w = V.pop()!, n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = w; } return out; }
}

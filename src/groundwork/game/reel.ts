// Lines that roll out behind the crews who build them: railways, and the water that comes down from the hills. The
// mesh of a line is made once, in pieces of four corners each, sorted by where along the line they lie, and every
// corner knows from when on it is there.
import { SIZE } from '../gfx/arrays';
import type { linework } from '../gfx/shapes';
import type { Rail } from '../types';
import type { Piece, Pool } from './pool';

/** Beyond any clock. What is on the way in lies across 1, which is where the clock of these meshes stands. */
export const HID = 1e5;
/** from: its first corner; s: how far along the line each corner lies; low: where each piece begins. */
interface Track { from: number; s: Float32Array; low: Float32Array }
/** Longer than any piece of a line. */
const LONG = 1.6;

export class Reel {
  private tracks = new Map<number, Track>();
  constructor(private pool: Pool) {}
  has(L: number): boolean { return this.tracks.has(L); }
  /** The mesh of a line, made when it is first asked for: hidden at first. */
  add(L: number, r: Rail, make: () => ReturnType<typeof linework>): void {
    if (this.tracks.has(L)) return; const l = make() as unknown as Record<string, Float32Array>, n = l.position.length / 12, low = new Float32Array(n), far = (v: number) => ((l.aK[v * 4 + 3] - r.t0) / 0.42) * r.total; for (let i = 0; i < n; i++) low[i] = Math.min(far(i * 4), far(i * 4 + 1), far(i * 4 + 2), far(i * 4 + 3));
    const by = Array.from(low.keys()).sort((a, b) => low[a] - low[b]), p: Piece = { position: new Float32Array(n * 12), index: new Uint32Array(n * 6) }, s = new Float32Array(n * 4); for (const k of ['position', 'normal', 'aS', 'aK']) { const w = SIZE[k] * 4, a = l[k], q = new (a.constructor as new (n: number) => Float32Array)(n * w); by.forEach((i, m) => q.set(a.subarray(i * w, (i + 1) * w), m * w)); p[k] = q; }
    const K = p.aK as Float32Array; by.forEach((i, m) => { for (let c = 0; c < 4; c++) { s[m * 4 + c] = far(i * 4 + c); K[(m * 4 + c) * 4 + 3] = HID; } p.index.set([0, 1, 2, 1, 3, 2].map((c) => m * 4 + c), m * 6); }); this.tracks.set(L, { from: this.pool.add(p), s, low: Float32Array.from(by, (i) => low[i]) });
  }
  /** The pieces of a line that touch a stretch of it, a little more rather than less. */
  private each(L: number, a: number, b: number, f: (K: Float32Array, c: number, s: number) => void): void {
    const t = this.tracks.get(L); if (!t) return; const K = this.pool.at('aK') as Float32Array, n = t.low.length; let i = 0, j = n; while (i < j) { const m = (i + j) >> 1; if (t.low[m] < a - LONG) i = m + 1; else j = m; } const i0 = i; for (; i < n && t.low[i] <= b; i++) for (let c = i * 4; c < i * 4 + 4; c++) f(K, (t.from + c) * 4, t.s[c]); if (i > i0) this.pool.mark('aK', t.from + i0 * 4, (i - i0) * 4);
  }
  /** When the corners of a line between two points of it are there; NaN leaves one as it is. */
  roll(L: number, a: number, b: number, when: (s: number) => number): void { this.each(L, a, b, (K, c, s) => { const w = when(s); if (!Number.isNaN(w)) K[c + 3] = w; }); }
  /** Turns every corner of one kind between two points of a line into another kind. */
  turn(L: number, a: number, b: number, from: number, to: number): void { this.each(L, a, b, (K, c) => { if (Math.abs(K[c] - from) < 0.01) K[c] = to; }); }
  /** The line is gone, or it will be made anew. */
  drop(L: number): void { if (!this.tracks.has(L)) return; this.roll(L, 0, 1e9, () => HID); this.tracks.delete(L); }
}

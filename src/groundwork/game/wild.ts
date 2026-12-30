// What grew or lay on the land before anybody built there, found by where it stands: trees, fields, and small
// things like rocks and sheep. All of it makes way for roads, houses and fields.
import type { Tools } from '../gfx/props';
import type { Foot } from '../footprint';
import type { Shapes } from '../gfx/shapes';
import { H, hypot, toPlan, W } from '../paper';
import type { Pt, Road, Town } from '../types';

const C = 4, cw = W / C + 1, ch = H / C + 1, SMALL = ['sheep', 'rock', 'stump', 'haystack', 'cow'];
const sq = (x: number, y: number): number => Math.min(ch - 1, Math.max(0, Math.floor(y / C))) * cw + Math.min(cw - 1, Math.max(0, Math.floor(x / C)));
/** Something in the way: a tree (patch and number), a field, a copy of a small model, or a house. s: where along a road. */
export interface Bar { s: number; kind: number; a: number; b: number }

/** A house outside the streets of a village, for as long as it is there. */
export interface Home { foot: Foot; there: boolean; go: () => void }

export class Wild {
  readonly homes: Home[] = [];
  private from: Uint32Array; private ids: Uint32Array; private fields = new Map<number, number[]>();
  /** when: the moment things go. changed: called after some have; trees: whether trees were among them. */
  constructor(private S: Shapes, private tools: Tools, private when: () => number, private changed: (trees: boolean) => void) {
    // trees by squares of four cells: how many before each square, then their numbers one square after another
    const from = (this.from = new Uint32Array(cw * ch + 1)); S.woods.forEach((p) => { for (let j = 0; j < p.n * 4; j += 4) from[sq(p.aP[j] + W / 2, p.aP[j + 2] + H / 2) + 1]++; }); for (let i = 1; i < from.length; i++) from[i] += from[i - 1];
    const next = from.slice(); this.ids = new Uint32Array(from[from.length - 1]); S.woods.forEach((p, w) => { for (let i = 0; i < p.n; i++) this.ids[next[sq(p.aP[i * 4] + W / 2, p.aP[i * 4 + 2] + H / 2)]++] = w * 65536 + i; });
    for (let f = 0, { aM } = S.fields; f * 60 < aM.length; f++) { const c = sq(aM[f * 60] + W / 2, aM[f * 60 + 2] + H / 2), l = this.fields.get(c); if (l) l.push(f); else this.fields.set(c, [f]); }
  }
  /** Asks every tree in reach of a point. x, y in map cells. */
  private trees(x: number, y: number, r: number, ask: (x: number, y: number, w: number, i: number) => void): void {
    const ox = W / 2 - 0.5, oy = H / 2 - 0.5; for (let j = Math.floor((y - r) / C); j <= (y + r + 0.5) / C; j++) for (let i = Math.floor((x - r) / C); i <= (x + r + 0.5) / C; i++) { if (i < 0 || j < 0 || i >= cw || j >= ch) continue; const c = j * cw + i; for (let k = this.from[c]; k < this.from[c + 1]; k++) { const id = this.ids[k], w = id >>> 16, t = id & 65535, a = this.S.woods[w].aP; ask(a[t * 4] + ox, a[t * 4 + 2] + oy, w, t); } }
  }
  private fell(w: number, i: number): boolean { const a = this.S.woods[w].aR, j = i * 4 + 3, t = this.when(); if (a[j] <= t) return false; a[j] = t; return true; }
  /** Trees within r of a point go. */
  round(x: number, y: number, r: number): void { let n = 0; this.trees(x, y, r, (a, b, w, i) => { if (hypot(a - x, b - y) < r && this.fell(w, i)) n++; }); if (n) this.changed(true); }
  /** Trees on a four-cornered piece of land go. */
  quad(q: Pt[]): void { const x = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, y = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, r = Math.max(...q.map((p) => hypot(p[0] - x, p[1] - y))); let n = 0; this.trees(x, y, r, (a, b, w, i) => { if (within(q, a, b) && this.fell(w, i)) n++; }); if (n) this.changed(true); }
  /** Trees on a block of a town go. */
  block(t: Town, u: number, v: number, w2: number, d2: number, [cx, cy]: Pt): void { let n = 0; this.trees(cx, cy, hypot(w2, d2) + 0.8, (a, b, w, i) => { const [p, q] = toPlan(t, a, b); if (Math.abs(p - u) < w2 && Math.abs(q - v) < d2 && this.fell(w, i)) n++; }); if (n) this.changed(true); }

  /** Everything in the way of a road, in the order the road reaches it. */
  along(r: Road, wide = 0.5): Bar[] {
    const seen = new Set<number>(), out: Bar[] = [], cells = new Set<number>(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const near = (s: number, kind: number, a: number, b: number) => { const k = kind * 4e9 + a * 65536 + b; if (!seen.has(k)) { seen.add(k); out.push({ s, kind, a, b }); } }, small = SMALL.map((m) => { const c = this.S.houses[m], l: [number, number, number][] = []; if (c) for (let i = 0; i < c.n; i++) { const x = c.a[i * 4] + W / 2 - 0.5, y = c.a[i * 4 + 2] + H / 2 - 0.5; if (x > x0 - 1 && x < x1 + 1 && y > y0 - 1 && y < y1 + 1) l.push([x, y, i]); } return l; });
    const homes = this.homes.map(({ foot: f }, k): [number, number, number, number] => [f.x, f.y, wide * 0.9 + Math.min(f.w, f.d), k]).filter(([x, y, , k]) => this.homes[k].there && x > x0 - 1 && x < x1 + 1 && y > y0 - 1 && y < y1 + 1);
    for (let i = 0; i < r.length; i++) {
      const [x, y] = r[i], s = r.len[i]; for (const [a, b, e, k] of homes) if (hypot(a - x, b - y) < e) near(s, 3, k, 0); this.trees(x, y, wide, (a, b, w, t) => { if (hypot(a - x, b - y) < wide) near(s, 0, w, t); }); small.forEach((l, m) => { for (const [a, b, k] of l) if (hypot(a - x, b - y) < wide * 0.9) near(s, 2, m, k); });
      const c = sq(x, y); if (cells.has(c * 8 + (i % 4))) continue; cells.add(c * 8 + (i % 4)); for (const d of [0, 1, -1, cw, -cw, cw + 1, cw - 1, 1 - cw, -1 - cw]) for (const f of this.fields.get(c + d) ?? []) { const q = this.corners(f); if (within(q, x, y, 0.12)) near(s, 1, f, 0); }
    }
    return out.sort((a, b) => a.s - b.s);
  }
  private corners(f: number): Pt[] { const P = this.S.fields.position, j = f * 60; return [0, 1, 2, 3].map((c): Pt => [P[j + c * 3] + W / 2 - 0.5, P[j + c * 3 + 2] + H / 2 - 0.5]); }
  /** Takes away what a road has reached. */
  clear(b: Bar): void {
    if (b.kind === 3) { this.homes[b.a].go(); return; } const t = this.when(); if (b.kind === 0) { if (this.fell(b.a, b.b)) this.changed(true); return; }
    if (b.kind === 2) { const c = this.S.houses[SMALL[b.a]], j = b.b * 4 + 3; if (c.b[j] > t) { c.b[j] = t; this.changed(false); } return; } this.field(b.a);
  }
  /** One of the land's own fields goes. */
  field(f: number): void { const t = this.when(), { aT } = this.S.fields, j = f * 80; if (aT[j + 1] <= t) return; for (let c = 0; c < 80; c += 4) aT[j + c + 1] = t; const q = this.tools.fields.getAttribute('aT') as import('three').BufferAttribute; q.addUpdateRange(j, 80); q.needsUpdate = true; this.changed(false); }
}
/** Whether a point lies in a four-cornered piece of land, or within e of it. */
export const within = (q: Pt[], x: number, y: number, e = 0): boolean => { let a = 0, b = 0; for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4], l = hypot(n[0] - p[0], n[1] - p[1]) || 1, d = ((n[0] - p[0]) * (y - p[1]) - (n[1] - p[1]) * (x - p[0])) / l; if (d > -e) a++; if (d < e) b++; } return a > 3 || b > 3; };

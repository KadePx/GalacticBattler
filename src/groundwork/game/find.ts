// Finds the way for a road or a track the way people do: round lakes and houses, over a river on a short bridge,
// and along what is there already wherever that helps. What it finds is made of steps the rules understand.
import { chaikin, H, hypot, lerp, measure, spotOn, W } from '../paper';
import type { Line, Pt } from '../types';
import type { Courses } from './course';
import type { More } from './early';
import { even, Heap } from './lay';
import { toll, wet } from './terrain';
import { cellAt, type Door, full, type Leap, NO } from './ways';
import type { End, Step, World } from './world';

/** What a way is to be best at. */
export type Mode = 'cheap' | 'quick' | 'flat';
/** Where a way begins or ends: at a place, at a farm or pit, or somewhere on a way that is there. */
export type Goal = { place: number } | { site: number } | { line: number; s: number };
/** fresh: the new stretches, as points on the map; old: the pieces of ways it uses. */
export interface Route { steps: Step[]; fresh: Pt[][]; old: Pt[][]; bridges: number }

const N = W * H;
/** climb: what one step of paper costs; rough: how much bad ground counts; track, road: a kilometre of what is there, as a part of a new one; bridge: what each one adds. */
const TASTE: Record<Mode, { climb: number; rough: number; track: number; road: number; bridge: number }> = { cheap: { climb: 2.6, rough: 1, track: 0.28, road: 0.2, bridge: 11 }, quick: { climb: 1.1, rough: 0.3, track: 0.85, road: 0.6, bridge: 0 }, flat: { climb: 9, rough: 1, track: 0.45, road: 0.35, bridge: 8 } };
/** All ways there are, as points one can join. v: the end it is, or -1. */
interface Web { x: Float32Array; y: Float32Array; line: Int32Array; s: Float64Array; v: Int32Array; road: Uint8Array; next: Uint8Array; ends: Map<number, number[]>; under: Map<number, number[]>; n: number }

export class Finder {
  private G = new Float32Array(N + 20000).fill(1e9); private P = new Int32Array(N + 20000); private done = new Uint8Array(N + 20000); private jump = new Map<number, { to: number; leap: Leap; flip: number }[]>(); private heap = new Heap(); private web!: Web; private sign = ''; private open: number[] = []; /** Ground the way has already gone over on its way to a point: it goes on from there, not back. */ private gone = new Set<number>();
  constructor(private world: World, private more: More, private ways: Courses) { for (const l of more.grid.leaps) for (const [a, to, flip] of [[l.a, l.b, 1], [l.b, l.a, -1]]) { const e = this.jump.get(a); if (e) e.push({ to, leap: l, flip }); else this.jump.set(a, [{ to, leap: l, flip }]); } }

  /** Lists every way there is, point by point. */
  private weave(): Web {
    this.ways.sync(); const E = this.world.s.edges, sign = E.map((e) => (e.kind === 'none' && !e.busy ? 'x' : e.kind[0]) + e.a + ',' + e.b).join(' '); if (sign === this.sign) return this.web; this.sign = sign;
    const x: number[] = [], y: number[] = [], line: number[] = [], S: number[] = [], v: number[] = [], road: number[] = [], next: number[] = [], ends = new Map<number, number[]>(), under = new Map<number, number[]>(), hang = (m: Map<number, number[]>, k: number, i: number) => { const l = m.get(k); if (l) l.push(i); else m.set(k, [i]); };
    for (const e of E) { const r = this.ways.roads[e.line]; if (!r || (e.kind === 'none' && !e.busy)) continue; const m = Math.max(1, Math.ceil(Math.abs(e.s1 - e.s0) / 0.8)); for (let i = 0; i <= m; i++) { const s = lerp(e.s0, e.s1, i / m), q = spotOn(r, s), k = x.length; x.push(q.x); y.push(q.y); line.push(e.line); S.push(s); road.push(e.kind === 'road' ? 1 : 0); next.push(i < m ? 1 : 0); const end = i === 0 ? e.a : i === m ? e.b : -1; v.push(end); if (end >= 0) hang(ends, end, k); hang(under, cellAt(q.x, q.y), k); } }
    return (this.web = { x: Float32Array.from(x), y: Float32Array.from(y), line: Int32Array.from(line), s: Float64Array.from(S), v: Int32Array.from(v), road: Uint8Array.from(road), next: Uint8Array.from(next), ends, under, n: x.length });
  }
  /** What a kilometre costs on open land; nobody goes through houses, and through fields only if it saves a lot. */
  private price(c: number, rough: number): number {
    const { cost } = this.more.grid, near = this.open.includes(c); if (cost[c] > NO && !near) return 1e9; const [house, field] = full(this.more.busy, c);
    if (house > 1 && !near) return 1e9; const p = cost[c] > NO ? 2 : cost[c]; return 1 + (p - 1) * rough + (near ? 0 : house * 1.5) + (field > 1 ? 3 : 0) + (this.gone.has(c) ? 5 : 0);
  }
  /** Where a way can go through that is wanted at a point: through the village there, along a way that passes, or over the nearest ground that is neither rock, water nor roof. */
  near(p: Pt): Goal | Pt | null {
    const w = this.weave(), n = this.more.lots.towns.findIndex((t, i) => !!t && this.world.s.size[i] > 0 && hypot(t.cx - p[0], t.cy - p[1]) < t.reach + 1); if (n >= 0) return { place: n };
    let k = -1, d = 1.7; for (let i = 0; i < w.n; i++) { const e = hypot(w.x[i] - p[0], w.y[i] - p[1]); if (e < d) { d = e; k = i; } } if (k >= 0) return { line: w.line[k], s: w.s[k] };
    this.open = []; let best: Pt | null = null; d = 7; const X = Math.round(p[0]), Y = Math.round(p[1]); for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const x = X + i, y = Y + j, e = hypot(x - p[0], y - p[1]); if (e >= d || x < 1 || y < 1 || x > W - 2 || y > H - 2) continue; const c = y * W + x; if (w.under.has(c) || this.price(c, 1) > NO) continue; d = e; best = [x, y]; } return best;
  }
  /** The best way from a to b. to: a track or a road; over: points somebody dragged it to. */
  find(a: Goal, b: Goal, mode: Mode, to: 'track' | 'road', over: Pt[] = []): Route | null {
    const out: Route = { steps: [], fresh: [], old: [], bridges: 0 }, stops: (Goal | Pt)[] = [a]; for (const p of over) { const g = this.near(p); if (!g) return null; if (![a, b, stops[stops.length - 1]].some((q) => JSON.stringify(q) === JSON.stringify(g))) stops.push(g); } stops.push(b); this.gone.clear(); for (let i = 1; i < stops.length; i++) { const r = this.leg(stops[i - 1], stops[i], mode, to); if (!r) { this.gone.clear(); return null; } const turn = stops[i]; if (Array.isArray(turn)) for (const l of r.fresh) for (const [x, y] of l) if (hypot(x - turn[0], y - turn[1]) > 2.5) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) this.gone.add(cellAt(x + u, y + v)); const last = out.steps[out.steps.length - 1], next = r.steps[0]; if (i > 1 && last && next && 'pts' in last && 'pts' in next && last.pts && next.pts) this.sew(last, next, r, out); out.steps.push(...r.steps); out.fresh.push(...r.fresh); out.old.push(...r.old); out.bridges += r.bridges; }
    this.gone.clear(); return out;
  }
  /** Two new stretches that meet at a point somebody dragged them to become one. */
  private sew(last: Step, next: Step, r: Route, out: Route): void { if (!('pts' in last) || !('pts' in next) || !last.pts || !next.pts) return; const pts = even([...last.pts, ...next.pts.slice(1)]), t = toll(pts); Object.assign(last, { b: next.b, pts, ...t, bridges: (last.bridges ?? 0) + (next.bridges ?? 0) }); r.steps.shift(); r.fresh.shift(); out.fresh[out.fresh.length - 1] = pts; }

  private leg(a: Goal | Pt, b: Goal | Pt, mode: Mode, to: 'track' | 'road'): Route | null {
    const { world, more: { grid } } = this, w = this.weave(), { G, P, done, heap, jump } = this, t = TASTE[mode], old = to === 'road' ? Math.max(t.track, 0.5) : t.track, high = grid.high; this.open = [];
    /** Where one can set out from an end: cells of open land, and points on ways. */
    const mouths = (g: Goal | Pt): Map<number, { cost: number; door?: Door; end: End; at?: Pt }> => {
      const m = new Map<number, { cost: number; door?: Door; end: End; at?: Pt }>(), ways = (v: number) => { for (const k of w.ends.get(v) ?? []) m.set(N + k, { cost: 0, end: { v } }); };
      if (Array.isArray(g)) { m.set(cellAt(g[0], g[1]), { cost: 0, end: { x: g[0], y: g[1] }, at: g }); return m; }
      if ('place' in g) { for (const d of grid.doors[g.place] ?? []) { const o = m.get(d.c); if (!o || o.cost > d.cost) m.set(d.c, { cost: d.cost, door: d, end: { v: g.place } }); } ways(g.place); return m; }
      if ('site' in g) { const q = world.b.sites[g.site], v = world.s.door[g.site]; if (v >= 0 && w.ends.has(v)) { ways(v); return m; } const c = cellAt(q.x, q.y); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (hypot((c % W) + i - q.x, ((c / W) | 0) + j - q.y) < 1.15) this.open.push(c + j * W + i); m.set(c, { cost: 0, end: { site: g.site }, at: [q.x, q.y] }); return m; }
      let k = -1, d = 1e9; for (let i = 0; i < w.n; i++) if (w.line[i] === g.line && Math.abs(w.s[i] - g.s) < d) { d = Math.abs(w.s[i] - g.s); k = i; } if (k >= 0) m.set(N + k, { cost: 0, end: w.v[k] >= 0 ? { v: w.v[k] } : { line: g.line, s: w.s[k] } }); return m;
    };
    const A = mouths(a), B = mouths(b); if (!A.size || !B.size) return null; const X = (c: number) => (c < N ? c % W : w.x[c - N]), Y = (c: number) => (c < N ? (c / W) | 0 : w.y[c - N]);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const c of [...A.keys(), ...B.keys()]) { x0 = Math.min(x0, X(c)); x1 = Math.max(x1, X(c)); y0 = Math.min(y0, Y(c)); y1 = Math.max(y1, Y(c)); } const wide = hypot(x1 - x0, y1 - y0);
    for (const room of [18 + wide * 0.4, 70 + wide, 2000]) {
      const u0 = x0 - room, u1 = x1 + room, v0 = y0 - room, v1 = y1 + room, seen: number[] = [], cost = new Map<number, number>(), price = (c: number): number => { let p = cost.get(c); if (p === undefined) cost.set(c, (p = w.under.has(c) && !this.open.includes(c) ? 1e9 : this.price(c, t.rough))); return p; }, relax = (c: number, g: number, by: number) => { if (g >= G[c]) return; if (G[c] > NO) seen.push(c); G[c] = g; P[c] = by; heap.push(g, c); }; let end = -1, best = 1e9; heap.clear();
      for (const [c, e] of A) relax(c, e.cost, -1);
      while (heap.size) {
        const c = heap.pop(); if (done[c]) continue; done[c] = 1; const g = G[c]; if (g >= best) break; const e = B.get(c); if (e && g + e.cost < best) { best = g + e.cost; end = c; }
        if (c >= N) { // on a way: along it, over to another that ends here, or off onto open land
          const k = c - N, along = (q: number, i: number) => relax(N + q, g + hypot(w.x[q] - w.x[k], w.y[q] - w.y[k]) * (w.road[i] ? t.road : old), c); if (w.next[k]) along(k + 1, k); if (k && w.next[k - 1]) along(k - 1, k - 1); if (w.v[k] >= 0) for (const q of w.ends.get(w.v[k])!) if (q !== k) relax(N + q, g + 0.05, c);
          const m = cellAt(w.x[k], w.y[k]); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = m + j * W + i, p = price(q); if (p < NO) relax(q, g + 0.8 + hypot((q % W) - w.x[k], ((q / W) | 0) - w.y[k]) * p, c); } continue;
        }
        const x = c % W, y = (c / W) | 0, pc = price(c); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          if (!i && !j) continue; if (x + i < u0 || x + i > u1 || y + j < v0 || y + j > v1) continue; const n = c + j * W + i, on = w.under.get(n); if (on) for (const k of on) { const d = hypot(w.x[k] - x, w.y[k] - y); if (d < 1.6 && grid.cost[n] < NO) relax(N + k, g + 0.8 + d * pc, c); }
          if (done[n]) continue; const pn = price(n); if (pn > NO || (i && j && (price(c + i) > NO || price(c + j * W) > NO))) continue; relax(n, g + (i && j ? 1.414 : 1) * (pc + pn) * 0.5 + t.climb * Math.abs(high[n] - high[c]), c);
        }
        for (const q of jump.get(c) ?? []) if (!done[q.to] && price(q.to) < NO && !w.under.has(cellAt(q.leap.x, q.leap.y))) relax(q.to, g + q.leap.cost + t.bridge, c);
      }
      const path: number[] = []; if (end >= 0) for (let c = end; c >= 0; c = P[c]) path.unshift(c); for (const c of seen) { G[c] = 1e9; done[c] = 0; } if (path.length) return this.shape(path, A.get(path[0])!, B.get(end)!, w);
    }
    return null;
  }
  /** Cuts what was found into stretches of old ways and new ones, and bends the new ones into smooth lines. */
  private shape(path: number[], a: { door?: Door; end: End; at?: Pt }, b: { door?: Door; end: End; at?: Pt }, w: Web): Route {
    const out: Route = { steps: [], fresh: [], old: [], bridges: 0 }, joint = (c: number): { end: End; at: Pt } => { const k = c - N; return { end: w.v[k] >= 0 ? { v: w.v[k] } : { line: w.line[k], s: w.s[k] }, at: [w.x[k], w.y[k]] }; };
    for (let i = 0; i < path.length; ) {
      let j = i; if (path[i] >= N) { const l = w.line[path[i] - N]; while (j + 1 < path.length && path[j + 1] >= N && w.line[path[j + 1] - N] === l) j++; const s0 = w.s[path[i] - N], s1 = w.s[path[j] - N]; if (Math.abs(s1 - s0) > 0.5) { out.steps.push({ line: l, s0, s1 }); out.old.push(path.slice(i, j + 1).map((c): Pt => [w.x[c - N], w.y[c - N]])); } i = j + 1; continue; }
      while (j + 1 < path.length && path[j + 1] < N) j++; const from = i ? joint(path[i - 1]) : { end: a.end, at: a.at }, to = j + 1 < path.length ? joint(path[j + 1]) : { end: b.end, at: b.at }, cells = path.slice(i, j + 1);
      const pin: { p: Pt; fast: boolean }[] = [], put = (p: Pt, fast: boolean) => { pin.push({ p, fast }); }; let bridges = 0; if (i) put(from.at!, true); else if (a.door) for (const p of [...a.door.tail].reverse()) put(p, true); else if (a.at) put(a.at, true);
      cells.forEach((c, k) => { const q = k ? this.jump.get(cells[k - 1])?.find((e) => e.to === c && hypot((c % W) - (cells[k - 1] % W), ((c / W) | 0) - ((cells[k - 1] / W) | 0)) > 1.5) : undefined; if (q) { bridges++; const l = q.leap; for (const d of [1, 0.5, 0, -0.5, -1]) put([l.x + l.nx * d * (l.half + 0.5) * q.flip, l.y + l.ny * d * (l.half + 0.5) * q.flip], true); } if (k % 2 || k === cells.length - 1) put([c % W, (c / W) | 0], false); });
      if (j + 1 < path.length) put(to.at!, true); else if (b.door) for (const p of b.door.tail) put(p, true); else if (b.at) put(b.at, true);
      const fast = pin.filter((q) => q.fast), L = pin.filter((q) => q.fast || !fast.some((f) => hypot(f.p[0] - q.p[0], f.p[1] - q.p[1]) < 1.5)); if (L.length < 2) { const c = cells[0]; L.push({ p: [c % W, (c / W) | 0], fast: false }); }
      const dry = (x: number, y: number) => this.price(cellAt(x, y), 1) < NO && wet(x, y) > 0.42, between = (x: number, y: number, q: Pt) => hypot(q[0] - x, q[1] - y) < 0.8 || dry((x + q[0]) / 2, (y + q[1]) / 2);
      for (let t = 0; t < 40; t++) for (let k = 1; k < L.length - 1; k++) { if (L[k].fast) continue; const x = L[k].p[0] * 0.4 + (L[k - 1].p[0] + L[k + 1].p[0]) * 0.3, y = L[k].p[1] * 0.4 + (L[k - 1].p[1] + L[k + 1].p[1]) * 0.3; if (dry(x, y) && between(x, y, L[k - 1].p) && between(x, y, L[k + 1].p)) L[k].p = [x, y]; } // no bend may cut a corner through water
      const pts = even(chaikin(chaikin(L.map((q) => q.p)))), t = toll(pts); out.steps.push({ a: from.end, b: to.end, ...t, bridges, pts }); out.fresh.push(pts); out.bridges += bridges; i = j + 1;
    }
    return out;
  }
}
/** The whole of a route as one line, for whoever wants to show or follow it. */
export const whole = (r: Route): Line => { const p: Pt[] = []; let f = 0, o = 0; for (const s of r.steps) p.push(...('pts' in s ? r.fresh[f++] : r.old[o++])); return measure(p as Pt[] as Line); };

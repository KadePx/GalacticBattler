// Finds the way for a road or a track the way people do: round lakes and houses, over a river on a short bridge,
// and along what is there already wherever that helps. What it finds is made of steps the rules understand.
import { chaikin, H, hypot, lerp, measure, spotOn, W } from '../paper';
import type { Line, Pt } from '../types';
import type { Courses } from './course';
import type { More } from './early';
import { type Pin, straights, swing } from './bends';
import { doors, look, RING } from './halts';
import { even, Heap } from './lay';
import { toll, wet } from './terrain';
import { cellAt, type Door, full, type Leap, NO } from './ways';
import type { End, Step, Way, World } from './world';

/** What a way is to be best at. */
export type Mode = 'cheap' | 'quick' | 'flat';
/** Where a way begins or ends: at a place, at a farm or pit, or somewhere on a way that is there. */
export type Goal = { place: number } | { site: number } | { line: number; s: number };
/** fresh: the new stretches, as points on the map; old: the pieces of ways it uses. */
export interface Route { steps: Step[]; fresh: Pt[][]; old: Pt[][]; bridges: number }

const N = W * H;
interface Taste { climb: number; rough: number; track: number; bridge: number }
/** For railways: they go round hills, over rivers, and along others wherever they can. */
const RAILS: Record<Mode, Taste> = { cheap: { climb: 10, rough: 0.8, track: 0.12, bridge: 5 }, quick: { climb: 5, rough: 0.2, track: 0.5, bridge: 1 }, flat: { climb: 22, rough: 0.6, track: 0.2, bridge: 4 } };
/** climb: what one step of paper costs; rough: how much bad ground counts; track, road: a kilometre of what is there, as a part of a new one; bridge: what each one adds. */
const TASTE: Record<Mode, Taste & { road: number }> = { cheap: { climb: 2.6, rough: 1, track: 0.28, road: 0.2, bridge: 11 }, quick: { climb: 1.1, rough: 0.3, track: 0.85, road: 0.6, bridge: 0 }, flat: { climb: 9, rough: 1, track: 0.45, road: 0.35, bridge: 8 } };
/** Where one can set out or arrive, and what is there. */
interface Gate { cost: number; door?: Door; end: End; at?: Pt }
/** All ways there are, as points one can join. v: the end it is, or -1. */
interface Web { x: Float32Array; y: Float32Array; line: Int32Array; s: Float64Array; v: Int32Array; road: Uint8Array; next: Uint8Array; ends: Map<number, number[]>; under: Map<number, number[]>; /** Cells right next to one. */ beside: Set<number>; n: number }

export class Finder {
  private G = new Float32Array(N + 20000).fill(1e9); private P = new Int32Array(N + 20000); private done = new Uint8Array(N + 20000); private jump = new Map<number, { to: number; leap: Leap; flip: number }[]>(); private heap = new Heap(); /** The web of roads and that of railways: neither joins the other, but they may cross. */ private webs: (Web | undefined)[] = []; private signs = ['', '']; private open: number[] = []; /** The ways of the other kind, while one looks for a way. */ private others: Web | null = null; /** Ground the way has already gone over on its way to a point: it goes on from there, not back. */ private gone = new Set<number>();
  constructor(private world: World, private more: More, private ways: Courses) { for (const l of more.grid.leaps) for (const [a, to, flip] of [[l.a, l.b, 1], [l.b, l.a, -1]]) { const e = this.jump.get(a); if (e) e.push({ to, leap: l, flip }); else this.jump.set(a, [{ to, leap: l, flip }]); } }

  /** Lists every way there is, point by point: all roads and tracks, or all railways. */
  private weave(rail: boolean): Web {
    this.ways.sync(); const which = rail ? 1 : 0, E = this.world.s.edges.filter((e) => this.world.railed(e.line) === rail), sign = E.map((e) => (e.kind === 'none' && !e.busy ? 'x' : e.kind[0]) + e.a + ',' + e.b).join(' '), web = this.webs[which]; if (web && sign === this.signs[which]) return web; this.signs[which] = sign;
    const x: number[] = [], y: number[] = [], line: number[] = [], S: number[] = [], v: number[] = [], road: number[] = [], next: number[] = [], ends = new Map<number, number[]>(), under = new Map<number, number[]>(), beside = new Set<number>(), hang = (m: Map<number, number[]>, k: number, i: number) => { const l = m.get(k); if (l) l.push(i); else m.set(k, [i]); };
    for (const e of E) { const r = this.ways.roads[e.line]; if (!r || (e.kind === 'none' && !e.busy)) continue; const m = Math.max(1, Math.ceil(Math.abs(e.s1 - e.s0) / 0.8)); for (let i = 0; i <= m; i++) { const s = lerp(e.s0, e.s1, i / m), q = spotOn(r, s), k = x.length; x.push(q.x); y.push(q.y); line.push(e.line); S.push(s); road.push(e.kind === 'road' ? 1 : 0); next.push(i < m ? 1 : 0); const end = i === 0 ? e.a : i === m ? e.b : -1; v.push(end); if (end >= 0) hang(ends, end, k); const c = cellAt(q.x, q.y); if (!under.has(c)) for (let b = -W; b <= W; b += W) for (let a = -1; a <= 1; a++) beside.add(c + a + b); hang(under, c, k); } }
    return (this.webs[which] = { x: Float32Array.from(x), y: Float32Array.from(y), line: Int32Array.from(line), s: Float64Array.from(S), v: Int32Array.from(v), road: Uint8Array.from(road), next: Uint8Array.from(next), ends, under, beside, n: x.length });
  }
  /** Which piece of land every cell is part of, from 1 up; worked out when it is first asked for. */
  private piece: Int32Array | null = null;
  /** Whether no way can lead from any of some points to any of others: water or rock lies between, and no bridge or old way crosses it. Points of ways count from N up. */
  private apart(A: number[], B: number[], w: Web): boolean {
    const { cost, leaps } = this.more.grid; let l = this.piece; if (!l) { l = this.piece = new Int32Array(N); const list = new Int32Array(N); let id = 0; for (let c = 0; c < N; c++) { if (l[c] || cost[c] > NO) continue; l[c] = ++id; let n = 0; list[n++] = c; while (n) { const q = list[--n], x = q % W; if (x && !l[q - 1] && cost[q - 1] <= NO) { l[q - 1] = id; list[n++] = q - 1; } if (x < W - 1 && !l[q + 1] && cost[q + 1] <= NO) { l[q + 1] = id; list[n++] = q + 1; } if (q >= W && !l[q - W] && cost[q - W] <= NO) { l[q - W] = id; list[n++] = q - W; } if (q < N - W && !l[q + W] && cost[q + W] <= NO) { l[q + W] = id; list[n++] = q + W; } } } }
    const up = new Map<number, number>(), root = (a: number): number => { for (let b = up.get(a); b !== undefined; b = up.get(a)) a = b; return a; }, join = (a: number, b: number) => { if (!a || !b) return; const p = root(a), q = root(b); if (p !== q) up.set(p, q); }, at = (q: number): number => l[q < N ? q : cellAt(w.x[q - N], w.y[q - N])]; for (const e of leaps) join(l[e.a], l[e.b]); let last = 0; for (let k = 0; k < w.n; k++) { const p = at(N + k); if (p) { if (k && last && w.line[k] === w.line[k - 1]) join(p, last); last = p; } else if (!k || w.line[k] !== w.line[k - 1]) last = 0; } for (const m of w.ends.values()) for (const k of m) join(at(N + k), at(N + m[0]));
    const from = A.map(at), to = B.map(at); if (from.includes(0) || to.includes(0)) return false; const all = new Set(from.map(root)); return !to.some((q) => all.has(root(q)));
  }
  /** What a kilometre costs on open land; nobody goes through houses, and through fields only if it saves a lot. */
  private price(c: number, rough: number): number {
    const { cost } = this.more.grid, near = this.open.includes(c); if (cost[c] > NO && !near) return 1e9; const [house, field] = full(this.more.busy, c);
    if (house > 1 && !near) return 1e9; const p = cost[c] > NO ? 2 : cost[c]; return 1 + (p - 1) * rough + (near ? 0 : house * 1.5) + (field > 1 ? 3 : 0) + (this.gone.has(c) ? 5 : 0) + (this.others?.beside.has(c) ? (this.others.under.has(c) ? 3.5 : 0.8) : 0);
  }
  /** Where a way can go through that is wanted at a point: through the village there, along a way that passes, or over the nearest ground that is neither rock, water nor roof. */
  near(p: Pt, rail = false): Goal | Pt | null {
    const w = this.weave(rail), n = this.more.lots.towns.findIndex((t, i) => !!t && this.world.s.size[i] > 0 && (!rail || !!this.world.b.places[i].halt) && hypot(t.cx - p[0], t.cy - p[1]) < t.reach + 1); if (n >= 0) return { place: n };
    let k = -1, d = 1.7; for (let i = 0; i < w.n; i++) { const e = hypot(w.x[i] - p[0], w.y[i] - p[1]); if (e < d) { d = e; k = i; } } if (k >= 0) return { line: w.line[k], s: w.s[k] };
    this.open = []; let best: Pt | null = null; d = 7; const X = Math.round(p[0]), Y = Math.round(p[1]); for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const x = X + i, y = Y + j, e = hypot(x - p[0], y - p[1]); if (e >= d || x < 1 || y < 1 || x > W - 2 || y > H - 2) continue; const c = y * W + x; if (w.under.has(c) || this.price(c, 1) > NO) continue; d = e; best = [x, y]; } return best;
  }
  /** The best way from a to b. to: a track, a road or a railway; over: points somebody dragged it to. */
  find(a: Goal, b: Goal, mode: Mode, to: Way, over: Pt[] = []): Route | null {
    const out: Route = { steps: [], fresh: [], old: [], bridges: 0 }, stops: (Goal | Pt)[] = [a]; for (const p of over) { const g = this.near(p, to === 'rail'); if (!g) return null; if (![a, b, stops[stops.length - 1]].some((q) => JSON.stringify(q) === JSON.stringify(g))) stops.push(g); } stops.push(b); this.gone.clear(); if (to === 'rail') { const r = this.train(stops, mode); if (!r && !over.length && 'place' in a && 'place' in b) this.world.barred.set(`${Math.min(a.place, b.place)}-${Math.max(a.place, b.place)}`, this.world.s.hour); return r; } for (let i = 1; i < stops.length; i++) { const r = this.leg(stops[i - 1], stops[i], mode, to); if (!r) { this.gone.clear(); return null; } const turn = stops[i]; if (Array.isArray(turn)) for (const l of r.fresh) for (const [x, y] of l) if (hypot(x - turn[0], y - turn[1]) > 2.5) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) this.gone.add(cellAt(x + u, y + v)); const last = out.steps[out.steps.length - 1], next = r.steps[0]; if (i > 1 && last && next && 'pts' in last && 'pts' in next && last.pts && next.pts) this.sew(last, next, r, out); out.steps.push(...r.steps); out.fresh.push(...r.fresh); out.old.push(...r.old); out.bridges += r.bridges; }
    this.gone.clear(); return out;
  }
  /** Two new stretches that meet at a point somebody dragged them to become one. */
  private sew(last: Step, next: Step, r: Route, out: Route): void { if (!('pts' in last) || !('pts' in next) || !last.pts || !next.pts) return; const pts = even([...last.pts, ...next.pts.slice(1)]), t = toll(pts); Object.assign(last, { b: next.b, pts, ...t, bridges: (last.bridges ?? 0) + (next.bridges ?? 0) }); r.steps.shift(); r.fresh.shift(); out.fresh[out.fresh.length - 1] = pts; }

  private leg(a: Goal | Pt, b: Goal | Pt, mode: Mode, to: 'track' | 'road'): Route | null {
    const { world, more: { grid } } = this, w = this.weave(false), { G, P, done, heap, jump } = this, t = TASTE[mode], old = to === 'road' ? Math.max(t.track, 0.5) : t.track, high = grid.high; this.open = []; this.others = this.weave(true);
    /** Where one can set out from an end: cells of open land, and points on ways. */
    const mouths = (g: Goal | Pt): Map<number, Gate> => {
      const m = new Map<number, Gate>(), ways = (v: number) => { for (const k of w.ends.get(v) ?? []) m.set(N + k, { cost: 0, end: { v } }); };
      if (Array.isArray(g)) { m.set(cellAt(g[0], g[1]), { cost: 0, end: { x: g[0], y: g[1] }, at: g }); return m; }
      if ('place' in g) { for (const d of grid.doors[g.place] ?? []) { const o = m.get(d.c); if (!o || o.cost > d.cost) m.set(d.c, { cost: d.cost, door: d, end: { v: g.place } }); } ways(g.place); return m; }
      if ('site' in g) { const q = world.b.sites[g.site], v = world.s.door[g.site]; if (v >= 0 && w.ends.has(v)) { ways(v); return m; } const c = cellAt(q.x, q.y); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (hypot((c % W) + i - q.x, ((c / W) | 0) + j - q.y) < 1.15) this.open.push(c + j * W + i); m.set(c, { cost: 0, end: { site: g.site }, at: [q.x, q.y] }); return m; }
      let k = -1, d = 1e9; for (let i = 0; i < w.n; i++) if (w.line[i] === g.line && Math.abs(w.s[i] - g.s) < d) { d = Math.abs(w.s[i] - g.s); k = i; } if (k >= 0) m.set(N + k, { cost: 0, end: w.v[k] >= 0 ? { v: w.v[k] } : { line: g.line, s: w.s[k] } }); return m;
    };
    const A = mouths(a), B = mouths(b); if (!A.size || !B.size) return null; const X = (c: number) => (c < N ? c % W : w.x[c - N]), Y = (c: number) => (c < N ? (c / W) | 0 : w.y[c - N]);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const c of [...A.keys(), ...B.keys()]) { x0 = Math.min(x0, X(c)); x1 = Math.max(x1, X(c)); y0 = Math.min(y0, Y(c)); y1 = Math.max(y1, Y(c)); } const wide = hypot(x1 - x0, y1 - y0);
    for (const room of [18 + wide * 0.4, 70 + wide, 2000]) {
      if (room > 18 + wide * 0.4 && this.apart([...A.keys()], [...B.keys()], w)) return null; const u0 = x0 - room, u1 = x1 + room, v0 = y0 - room, v1 = y1 + room, seen: number[] = [], cost = new Map<number, number>(), price = (c: number): number => { let p = cost.get(c); if (p === undefined) cost.set(c, (p = w.under.has(c) && !this.open.includes(c) ? 1e9 : this.price(c, t.rough))); return p; }, relax = (c: number, g: number, by: number) => { if (g >= G[c]) return; if (G[c] > NO) seen.push(c); G[c] = g; P[c] = by; heap.push(g, c); }; let end = -1, best = 1e9; heap.clear();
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
  /** The best way for a railway through all stops. Trains cannot turn on the spot, so it matters which way one looks at a point: a step goes straight on or half to one side, and a line is left and joined along its own direction. */
  private train(stops: (Goal | Pt)[], mode: Mode): Route | null {
    const w = this.weave(true), path: number[] = [], through = new Map<number, Pt>(); this.open = []; this.others = this.weave(false); let from = this.gates(stops[0], w, true), a: Gate | undefined, b: Gate | undefined;
    for (let i = 1; i < stops.length; i++) { const to = this.gates(stops[i], w, false), l = this.run(from, to, w, RAILS[mode]); if (!l) return null; const z = l[l.length - 1], p = stops[i]; a ??= from.get(l[0]); b = to.get(z); from = new Map([[z, { ...b!, cost: 0 }]]); if (Array.isArray(p) && i < stops.length - 1) through.set(z >> 3, p); for (const q of l) { const c = q < N * 8 ? q >> 3 : N + ((q - N * 8) >> 1); if (c !== path[path.length - 1]) path.push(c); } }
    return this.shape(path, a!, b!, w, RAILS[mode], through);
  }
  /** Where a train sets out, or where it comes in, and which way it looks there. Cells count as eight each, one for every way of looking, and points of railways as two. */
  private gates(g: Goal | Pt, w: Web, out: boolean): Map<number, Gate> {
    const m = new Map<number, Gate>(), R = N * 8, line = (k: number, d: number, end: End) => m.set(R + k * 2 + d, { cost: 0, end }); if (Array.isArray(g)) { for (let h = 0; h < 8; h++) m.set(cellAt(g[0], g[1]) * 8 + h, { cost: 0, end: { x: g[0], y: g[1] }, at: g }); return m; } if ('site' in g) return m;
    if ('place' in g) { const { halt } = this.world.b.places[g.place]; if (halt) for (const d of doors(halt, this.more.grid.cost)) { const [p, q] = d.tail; if (!w.beside.has(d.c)) for (const [turn, more] of [[0, 0], [0.7854, 4], [-0.7854, 4]]) { const e = out ? 1 : -1, x = (p[0] - q[0]) * e, y = (p[1] - q[1]) * e, c = Math.cos(turn), s = Math.sin(turn); m.set(d.c * 8 + look(x * c - y * s, x * s + y * c), { cost: d.cost + more, door: d, end: { v: g.place } }); } } for (const k of w.ends.get(g.place) ?? []) line(k, !!w.next[k] === out ? 0 : 1, { v: g.place }); return m; }
    let k = -1, d = 1e9; for (let i = 0; i < w.n; i++) if (w.line[i] === g.line && Math.abs(w.s[i] - g.s) < d) { d = Math.abs(w.s[i] - g.s); k = i; } if (k >= 0) for (const e of [0, 1]) line(k, e, w.v[k] >= 0 ? { v: w.v[k] } : { line: g.line, s: w.s[k] }); return m;
  }
  /** The cheapest run from one of some points to one of others, as a list of points with the way one looks there. */
  private run(A: Map<number, Gate>, B: Map<number, Gate>, w: Web, t: Taste): number[] | null {
    if (!A.size || !B.size) return null; const { heap, jump, more: { grid: { cost, high } }, world: { P: places } } = this, R = N * 8, X = (q: number) => (q < R ? (q >> 3) % W : w.x[(q - R) >> 1]), Y = (q: number) => (q < R ? ((q >> 3) / W) | 0 : w.y[(q - R) >> 1]); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of [...A.keys(), ...B.keys()]) { x0 = Math.min(x0, X(q)); x1 = Math.max(x1, X(q)); y0 = Math.min(y0, Y(q)); y1 = Math.max(y1, Y(q)); }
    /** Which way the line runs at a point; d: 0 as its points are counted, 1 the other way. */
    const along = (k: number, d: number): Pt => { const a = w.next[k] ? k : k - 1, l = hypot(w.x[a + 1] - w.x[a], w.y[a + 1] - w.y[a]) * (d ? -1 : 1) || 1; return [(w.x[a + 1] - w.x[a]) / l, (w.y[a + 1] - w.y[a]) / l]; }, wide = hypot(x1 - x0, y1 - y0);
    for (const room of [18 + wide * 0.4, 70 + wide, 2000]) {
      if (room > 18 + wide * 0.4 && this.apart([...A.keys()].map((q) => (q < R ? q >> 3 : N + ((q - R) >> 1))), [...B.keys()].map((q) => (q < R ? q >> 3 : N + ((q - R) >> 1))), w)) return null; const u0 = Math.max(0, Math.floor(x0 - room)), v0 = Math.max(0, Math.floor(y0 - room)), u1 = Math.min(W - 1, Math.ceil(x1 + room)), v1 = Math.min(H - 1, Math.ceil(y1 + room)), cw = u1 - u0 + 1, M = cw * (v1 - v0 + 1), L = M * 8, G = new Float32Array(L + w.n * 2).fill(1e9), P = new Int32Array(G.length), done = new Uint8Array(G.length), first = new Float32Array(M).fill(1e9), paid = new Float32Array(M).fill(-1), rim = new Uint8Array(M);
      const cell = (i: number) => (v0 + ((i / cw) | 0)) * W + u0 + (i % cw), at = (c: number) => { const x = (c % W) - u0, y = ((c / W) | 0) - v0; return x < 0 || y < 0 || x >= cw || y > v1 - v0 ? -1 : y * cw + x; }, own = (q: number) => (q < R ? at(q >> 3) * 8 + (q & 7) : L + q - R), all = (q: number) => (q < L ? cell(q >> 3) * 8 + (q & 7) : R + q - L);
      const price = (i: number): number => { if (paid[i] < 0) { const c = cell(i); paid[i] = w.under.has(c) ? 1e9 : this.price(c, t.rough) + (w.beside.has(c) ? 1.5 : 0); } return paid[i]; }, relax = (q: number, g: number, by: number) => { if (g >= G[q] || done[q]) return; G[q] = g; P[q] = by; heap.push(g + rest(q), q); };
      for (let k = 0; k < w.n; k++) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const i = at(cellAt(w.x[k], w.y[k]) + b * W + a); if (i >= 0) rim[i] = 1; }
      // how far it is from everywhere to the goal, if trains could turn on the spot. It is never less than that, so nobody has to look where it would already be too far
      const far = new Float32Array(M + w.n).fill(1e9), shut = new Uint8Array(far.length), spot = (q: number) => (q < L ? q >> 3 : M + ((q - L) >> 1)), back = (q: number, g: number) => { if (g < far[q]) { far[q] = g; heap.push(g, q); } }, from = new Set([...A.keys()].map((q) => spot(own(q)))); let edge = 1e9, stop = 1e9; heap.clear(); for (const [q, e] of B) back(spot(own(q)), e.cost);
      while (heap.size) {
        const q = heap.pop(); if (shut[q]) continue; const g = far[q]; if (g > stop) { edge = g; break; } shut[q] = 1; if (stop > 1e8 && from.has(q)) stop = g + 25;
        if (q >= M) { const k = q - M; if (w.next[k]) back(q + 1, g + hypot(w.x[k + 1] - w.x[k], w.y[k + 1] - w.y[k]) * t.track); if (k && w.next[k - 1]) back(q - 1, g + hypot(w.x[k - 1] - w.x[k], w.y[k - 1] - w.y[k]) * t.track); if (w.v[k] >= 0) for (const o of w.ends.get(w.v[k])!) back(M + o, g + 0.05); const m = cellAt(w.x[k], w.y[k]); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const c = m + b * W + a, i = at(c), l = hypot((c % W) - w.x[k], ((c / W) | 0) - w.y[k]); if (i >= 0 && l > 0.9 && l < 2.7 && price(i) < NO) back(i, g + 0.8 + l * price(i)); } continue; }
        const c = cell(q), x = c % W, y = (c / W) | 0, pc = price(q); if (rim[q]) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) for (const k of w.under.get(c + b * W + a) ?? []) { const l = hypot(w.x[k] - x, w.y[k] - y); if (l > 0.9 && l < 2.7) back(M + k, g + 0.8 + l * pc); }
        for (const [a, b] of RING) { if (x + a < u0 || x + a > u1 || y + b < v0 || y + b > v1) continue; const n = q + b * cw + a; if (shut[n]) continue; const pn = price(n); if (pn > NO || (a && b && (price(q + a) > NO || price(q + b * cw) > NO))) continue; back(n, g + (a && b ? 1.414 : 1) * (pc + pn) * 0.5 + t.climb * Math.abs(high[c + b * W + a] - high[c])); }
        for (const e of jump.get(c) ?? []) { const n = at(e.to); if (n >= 0 && price(n) < NO && !w.under.has(cellAt(e.leap.x, e.leap.y))) back(n, g + e.leap.cost + t.bridge); }
      }
      if (stop > 1e8) continue; const rest = (q: number): number => { const k = spot(q); return shut[k] ? far[k] : edge; };
      const goal = new Map<number, number>(); for (const [q, e] of B) goal.set(own(q), e.cost); let end = -1, best = 1e9; heap.clear(); for (const [q, e] of A) relax(own(q), e.cost, -1);
      /** Wide bends are cheap, tight ones dear. s: 1 or 7, half a turn to one side or the other. */
      const bend = (q: number, s: number): number => { const a = P[q]; if (a < 0 || a >= L) return 0.2; const s1 = (q - a) & 7; if (s1 === s) return 12; const b = P[a]; return s1 || b < 0 || b >= L ? 0.2 : ((a - b) & 7) === s ? 2 : 0.2; };
      while (heap.size) {
        const q = heap.pop(); if (done[q]) continue; done[q] = 1; const g = G[q]; if (g + rest(q) >= best) break; const e = goal.get(q); if (e !== undefined && g + e < best) { best = g + e; end = q; }
        if (q >= L) { // on a railway: along it, over to another that ends here, or off onto open land
          const k = (q - L) >> 1, d = (q - L) & 1, u = along(k, d), n = d ? k - 1 : k + 1; if (d ? k && w.next[k - 1] : w.next[k]) relax(L + n * 2 + d, g + hypot(w.x[n] - w.x[k], w.y[n] - w.y[k]) * t.track, q);
          else if (w.v[k] >= 0) for (const o of w.ends.get(w.v[k])!) { const f = w.next[o] ? 0 : 1, r = along(o, f); if (o !== k && (w.v[k] < places || r[0] * u[0] + r[1] * u[1] > 0.5)) relax(L + o * 2 + f, g + 0.05, q); }
          const m = cellAt(w.x[k], w.y[k]); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const c = m + b * W + a, x = (c % W) - w.x[k], y = ((c / W) | 0) - w.y[k], l = hypot(x, y), i = at(c); if (i >= 0 && l > 1.1 && l < 2.7 && x * u[0] + y * u[1] > 0.8 * l && price(i) < NO && cost[cellAt(w.x[k] + x / 2, w.y[k] + y / 2)] < NO) relax(i * 8 + look(u[0], u[1]), g + 0.8 + l * price(i), q); } continue;
        }
        const i = q >> 3, h = q & 7, c = cell(i), x = c % W, y = (c / W) | 0, pc = price(i); if (first[i] > 1e8) first[i] = g; else if (g > first[i] + 16) continue;
        if (rim[i]) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) for (const k of w.under.get(c + b * W + a) ?? []) { const p = w.x[k] - x, r = w.y[k] - y, l = hypot(p, r); if (l > 0.9 && l < 2.7 && cost[cellAt(x + p / 2, y + r / 2)] < NO) for (const d of [0, 1]) { const u = along(k, d); if (p * u[0] + r * u[1] > 0.8 * l && (RING[h][0] * u[0] + RING[h][1] * u[1]) / hypot(...RING[h]) > 0.7) relax(L + k * 2 + d, g + 0.8 + l * pc, q); } }
        for (const s of [0, 1, 7]) { const o = (h + s) & 7, [a, b] = RING[o]; if (x + a < u0 || x + a > u1 || y + b < v0 || y + b > v1) continue; const n = i + b * cw + a, pn = price(n); if (pn > NO || (a && b && (price(i + a) > NO || price(i + b * cw) > NO))) continue; relax(n * 8 + o, g + (a && b ? 1.414 : 1) * (pc + pn) * 0.5 + t.climb * Math.abs(high[c + b * W + a] - high[c]) + (s ? bend(q, s) : 0), q); }
        for (const e of jump.get(c) ?? []) { const n = at(e.to), o = look((e.to % W) - x, ((e.to / W) | 0) - y), s = (o - h) & 7; if (n >= 0 && (s < 2 || s === 7) && price(n) < NO && !w.under.has(cellAt(e.leap.x, e.leap.y))) relax(n * 8 + o, g + e.leap.cost + t.bridge, q); }
      }
      if (end >= 0) { const l: number[] = []; for (let q = end; q >= 0; q = P[q]) l.unshift(all(q)); return l; }
    }
    return null;
  }
  /** Cuts what was found into stretches of old ways and new ones, and bends the new ones into smooth lines. */
  private shape(path: number[], a: Gate, b: Gate, w: Web, rail?: Taste, through?: Map<number, Pt>): Route {
    const out: Route = { steps: [], fresh: [], old: [], bridges: 0 }, joint = (c: number): { end: End; at: Pt } => { const k = c - N; return { end: w.v[k] >= 0 ? { v: w.v[k] } : { line: w.line[k], s: w.s[k] }, at: [w.x[k], w.y[k]] }; };
    for (let i = 0; i < path.length; ) {
      let j = i; if (path[i] >= N) { const l = w.line[path[i] - N]; while (j + 1 < path.length && path[j + 1] >= N && w.line[path[j + 1] - N] === l) j++; const s0 = w.s[path[i] - N], s1 = w.s[path[j] - N]; if (Math.abs(s1 - s0) > 0.5) { out.steps.push({ line: l, s0, s1 }); out.old.push(path.slice(i, j + 1).map((c): Pt => [w.x[c - N], w.y[c - N]])); } i = j + 1; continue; }
      while (j + 1 < path.length && path[j + 1] < N) j++; const from = i ? joint(path[i - 1]) : { end: a.end, at: a.at }, to = j + 1 < path.length ? joint(path[j + 1]) : { end: b.end, at: b.at }, cells = path.slice(i, j + 1), { high } = this.more.grid, n = cells.length;
      /** A railway swings out of the line it leaves, and into the one it joins. c: a cell of the new stretch, k: the point on the line, o: the point there before or after it. */
      const lead = (k: number, o: number | undefined, c: number): Pt[] => { if (!rail) return []; let u = w.x[k - N], v = w.y[k - N], p: Pt; if (o !== undefined && o >= N) p = [u - w.x[o - N], v - w.y[o - N]]; else { const q = k - N, m = w.next[q] ? q + 1 : q - 1; p = [w.x[m] - u, w.y[m] - v]; } if (hypot(...p) < 1e-3) return []; const x = (c % W) - u, y = ((c / W) | 0) - v, l = hypot(...p) * (p[0] * x + p[1] * y < 0 ? -1 : 1); return [[u + (p[0] / l) * 0.9, v + (p[1] / l) * 0.9]]; };
      const pin: Pin[] = [], put = (p: Pt, fast: boolean) => { pin.push({ p, fast }); }; let bridges = 0; if (i) { put(from.at!, true); for (const q of lead(path[i - 1], path[i - 2], cells[0])) put(q, true); } else if (a.door) for (const p of [...a.door.tail].reverse()) put(p, true); else if (a.at) put(a.at, true);
      cells.forEach((c, k) => { const q = k ? this.jump.get(cells[k - 1])?.find((e) => e.to === c && hypot((c % W) - (cells[k - 1] % W), ((c / W) | 0) - ((cells[k - 1] / W) | 0)) > 1.5) : undefined; if (q) { bridges++; const l = q.leap; for (const d of [1, 0.5, 0, -0.5, -1]) put([l.x + l.nx * d * (l.half + 0.5) * q.flip, l.y + l.ny * d * (l.half + 0.5) * q.flip], true); } const on = through?.get(c); if (on) put(on, true); else if (k % 2 || k === n - 1 || (rail && (k < 7 || k > n - 8))) put([c % W, (c / W) | 0], false); });
      if (j + 1 < path.length) { for (const q of lead(path[j + 1], path[j + 2], cells[n - 1])) put(q, true); put(to.at!, true); } else if (b.door) for (const p of b.door.tail) put(p, true); else if (b.at) put(b.at, true);
      const fast = pin.filter((q) => q.fast), L = pin.filter((q) => q.fast || !fast.some((f) => hypot(f.p[0] - q.p[0], f.p[1] - q.p[1]) < 1.5)); if (L.length < 2) { const c = cells[0]; L.push({ p: [c % W, (c / W) | 0], fast: false }); }
      const dry = (x: number, y: number) => this.price(cellAt(x, y), 1) < NO && wet(x, y) > 0.42, between = (x: number, y: number, q: Pt) => hypot(q[0] - x, q[1] - y) < 0.8 || dry((x + q[0]) / 2, (y + q[1]) / 2);
      if (!rail) for (let t = 0; t < 40; t++) for (let k = 1; k < L.length - 1; k++) { if (L[k].fast) continue; const x = L[k].p[0] * 0.4 + (L[k - 1].p[0] + L[k + 1].p[0]) * 0.3, y = L[k].p[1] * 0.4 + (L[k - 1].p[1] + L[k + 1].p[1]) * 0.3; if (dry(x, y) && between(x, y, L[k - 1].p) && between(x, y, L[k + 1].p)) L[k].p = [x, y]; } // no bend may cut a corner through water
      const paid = new Map<number, number>(), price = (c: number): number => { let p = paid.get(c); if (p === undefined) paid.set(c, (p = this.price(c, rail!.rough) + (w.under.has(c) ? 3 : 0))); return p; };
      /** What a straight costs a railway; it may not shave a hill the search went round. */
      const toll2 = (p: Pt, q: Pt): number => { const l = hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.ceil(l / 0.7)); let g = 0, h = high[cellAt(...p)]; for (let k = 1; k <= m; k++) { const x = lerp(p[0], q[0], k / m), y = lerp(p[1], q[1], k / m), c = cellAt(x, y), e = price(c); if (e > NO || wet(x, y) < 0.42) return 1e9; g += (e * l) / m + rail!.climb * Math.abs(high[c] - h); h = high[c]; } return g; };
      const pts = even(rail ? chaikin(swing(straights(L, toll2), (x, y, o) => dry(x, y) && Math.abs(high[cellAt(x, y)] - high[cellAt(...o)]) < 0.4)) : chaikin(chaikin(L.map((q) => q.p)))), t = toll(pts); out.steps.push({ a: from.end, b: to.end, ...t, bridges, pts }); out.fresh.push(pts); out.bridges += bridges; i = j + 1;
    }
    return out;
  }
}
/** The whole of a route as one line, for whoever wants to show or follow it. */
export const whole = (r: Route): Line => { const p: Pt[] = []; let f = 0, o = 0; for (const s of r.steps) p.push(...('pts' in s ? r.fresh[f++] : r.old[o++])); return measure(p as Pt[] as Line); };

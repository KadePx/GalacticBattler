// Every way on the land as it is drawn: the old tracks, and what the player lays beside and over them. A way is
// drawn stretch by stretch, so that it can roll out behind the crews, and a road can take the place of a track.
import * as THREE from 'three';
import { SIZE } from '../gfx/arrays';
import type { Paints, Tools } from '../gfx/props';
import { linework, type Shapes } from '../gfx/shapes';
import type { Uniforms } from '../gfx/uniforms';
import { clamp, hypot, spotOn } from '../paper';
import type { Pt, Road } from '../types';
import type { Bed } from './bed';
import type { Courses } from './course';
import { type Piece, Pool } from './pool';
import type { Bar, Wild } from './wild';
import type { Job, World } from './world';

/** Beyond any clock. What is on the way in lies across 1, which is where the clock of these meshes stands. */
const HID = 1e5, OFF = 0, TRACK = 1, ROAD = 2, WIDE = 3;
const lookOf = (e: { kind: string; wide?: boolean }): number => (e.kind === 'none' ? OFF : e.kind === 'track' ? TRACK : e.wide ? WIDE : ROAD);
/** The stretches a job works on, in the order its crews take them. from, to: along the line; back: they go towards its beginning. */
interface Route { parts: { line: number; from: number; to: number }[]; total: number; done: number; edges: number }
/** Where the crews of a job are: on the map, how high, and which way they are going; both 0 if they stay where they are. */
export interface Front { x: number; y: number; h: number; tx: number; ty: number }
/** A railway as it is drawn, in pieces of four corners each, sorted by where the crews get to first. from: its first corner; s: how far along the line each corner lies; low: where each piece begins. */
interface Track { from: number; s: Float32Array; low: Float32Array }
/** Longer than any piece of a railway. */
const LONG = 1.6;
const joined = (l: ReturnType<typeof linework>): Piece => { const n = l.parts.reduce((a, p) => a + p.index.length, 0), index = new Uint32Array(n); let o = 0; for (const p of l.parts) { index.set(p.index, o); o += p.index.length; } return { position: l.position, normal: l.normal, aS: l.aS, aK: l.aK, index }; };

export class Lines {
  /** By the number of its line; null for ways of later times. */
  readonly roads: (Road | null)[]; private first: number[] = []; /** Tracks, roads and wide roads, by their look. */ private pools: Pool[]; private own: { /** Where its mesh begins in each of the pools. */ at: number[]; look: Uint8Array; bars: Bar[]; gone: Uint8Array }[] = []; private state: number[] = []; private routes = new Map<number, Route>(); private rails: Pool; private tracks = new Map<number, Track>();
  /** paved: whether a town's streets cover a point. */
  constructor(S: Shapes, private tools: Tools, paints: Paints, private U: Uniforms, private world: World, private ways: Courses, private wild: Wild, private paved: (x: number, y: number) => boolean) {
    this.roads = ways.roads; let c = 0; this.roads.forEach((r, i) => { this.first[i] = c; if (r) { c += 12 * (r.length - 1); this.own[i] = { at: [-1, -1, -1, -1], look: new Uint8Array(r.length - 1).fill(TRACK), bars: [], gone: new Uint8Array(0) }; } });
    const like = joined(linework([], [])), look = (grow: number, half: number, far: { value: number }) => paints.twin(paints.way, { uNow: { value: 1 }, uGrow: { value: grow }, uWay: { value: new THREE.Vector3(half, 4, 3.2) }, uFar: far }); const track = new Pool(tools, look(0, 0.1, U.uFar), like); this.pools = [track, track, new Pool(tools, look(1, 0.17, this.far), like), new Pool(tools, look(1, 0.29, this.broad), like, false, 4000)]; this.old = S.lines.aK; this.oldP = S.lines.position;
    this.rails = new Pool(tools, paints.twin(paints.way, { uNow: { value: 1 }, uFar: this.steel, uWide: { get value() { return 1 + (paints.own.uWide.value - 1) * 1.7; } } }), like, true);
  }
  private old: Float32Array; private oldP: Float32Array; private steel = { value: 1 }; private far = { value: 1.3 }; private broad = { value: 2 };
  /** Ways stay easy to see from far away, on every screen. tall: its height in real pixels. */
  size(tall: number): void { const k = Math.max(0.8, tall / 900); this.U.uFar.value = 0.8 * k; this.far.value = 1.35 * k; this.broad.value = 2.1 * k; this.steel.value = k; }

  /** The land has been put in place anew: everything is looked at again. */
  anew(): void { this.state = []; this.routes.clear(); }
  /** Follows what the world says. */
  sync(): void {
    const { s } = this.world, dirty = new Set<number>(); this.ways.sync((l, r) => this.enter(l, r), (l, a, b) => { if (a < 0) { this.drop(l); dirty.add(l); } else this.heave(l, a, b); });
    for (let i = 0; i < s.edges.length; i++) { const e = s.edges[i], q = lookOf(e) + (e.busy ? 4 : 0); if (this.state[i] !== q) { this.state[i] = q; dirty.add(e.line); } } for (const l of dirty) this.show(l);
    for (const id of this.routes.keys()) if (!s.jobs.some((j) => j.id === id)) this.routes.delete(id);
  }
  /** A new line comes onto the map. Under streets it stays out of sight. */
  private enter(L: number, r: Road): void { r.gone = r.map(([x, y]) => (this.paved(x, y) ? -1 : 9)); const bars = this.wild.along(r, this.ways.beds.has(L) ? 0.66 : 0.5); this.own[L] = { at: [-1, -1, -1, -1], look: new Uint8Array(r.length - 1), bars, gone: new Uint8Array(bars.length) }; }
  /** The first corner of a line where it is drawn as a track or a road; its mesh is made when it is first asked for. */
  private mesh(L: number, look: number): number {
    if (look === TRACK && L < this.world.L0) return this.first[L]; const { at } = this.own[L]; if (at[look] >= 0) return at[look];
    const r = this.roads[L]!, p = joined(linework([], [Object.assign([...r] as Pt[] as Road, r, { late: 0, roll: false, gone: r.map(([x, y]) => (this.paved(x, y) ? -1 : 9)) })])), w = p.aK as Float32Array; for (let i = 3; i < w.length; i += 4) w[i] = HID; return (at[look] = this.pools[look].add(p));
  }
  /** One stretch between two points of a line: hidden, there, or there up to a part f of it, coming from its end if back is set. */
  private paint(L: number, m: number, look: number, on: boolean, f = 1, back = false): void {
    if (!on && (L >= this.world.L0 || look !== TRACK) && this.own[L].at[look] < 0) return;
    const old = look === TRACK && L < this.world.L0, from = this.mesh(L, look) + m * 12, a = old ? this.old : this.pools[look].at('aK'), lift = -0.3 * (L % 5) - (look - TRACK) * 1.6; for (let c = 0; c < 12; c++) { const end = (c & 3) > 1; a[(from + c) * 4 + 3] = !on ? HID : f >= 1 ? lift : end !== back ? 2 - f : 1 - f; }
    if (old) { const q = this.tools.lines.getAttribute('aK') as THREE.BufferAttribute; q.addUpdateRange(from * 4, 48); q.needsUpdate = true; } else this.pools[look].mark('aK', from, 12);
  }
  /** The rails along a platform, which are there before any line leads on from them. n: the number of the place; null takes them up again. */
  strip(n: number, r: Bed | null): void { const L = -1 - n; if (r) this.track(L, r); if (this.tracks.has(L)) this.roll(L, 0, 99, () => (r ? 0 : HID)); if (!r) this.tracks.delete(L); }
  /** The mesh of a railway, made when it is first asked for: hidden at first. */
  private track(L: number, r = this.ways.beds.get(L)!): Track {
    let t = this.tracks.get(L); if (t) return t; r.caps = L < 0 ? [0, 1] : undefined; const l = linework([r], []) as unknown as Record<string, Float32Array>, n = l.position.length / 12, low = new Float32Array(n), far = (v: number) => (l.aK[v * 4 + 3] / 0.42) * r.total; for (let i = 0; i < n; i++) low[i] = Math.min(far(i * 4), far(i * 4 + 1), far(i * 4 + 2), far(i * 4 + 3));
    const by = Array.from(low.keys()).sort((a, b) => low[a] - low[b]), p: Piece = { position: new Float32Array(n * 12), index: new Uint32Array(n * 6) }, s = new Float32Array(n * 4); for (const k of ['position', 'normal', 'aS', 'aK']) { const w = SIZE[k] * 4, a = l[k], q = new (a.constructor as new (n: number) => Float32Array)(n * w); by.forEach((i, m) => q.set(a.subarray(i * w, (i + 1) * w), m * w)); p[k] = q; }
    const K = p.aK as Float32Array; by.forEach((i, m) => { for (let c = 0; c < 4; c++) { s[m * 4 + c] = far(i * 4 + c); K[(m * 4 + c) * 4 + 3] = HID; } p.index.set([0, 1, 2, 1, 3, 2].map((c) => m * 4 + c), m * 6); }); this.tracks.set(L, (t = { from: this.rails.add(p), s, low: Float32Array.from(by, (i) => low[i]) })); return t;
  }
  /** When the corners of a railway between two points of it are there; NaN leaves one as it is. */
  private roll(L: number, a: number, b: number, when: (s: number) => number): void {
    const t = this.track(L), K = this.rails.at('aK'), n = t.low.length; let i = 0, j = n; while (i < j) { const m = (i + j) >> 1; if (t.low[m] < a - LONG) i = m + 1; else j = m; } const i0 = i; for (; i < n && t.low[i] <= b; i++) for (let c = i * 4; c < i * 4 + 4; c++) { const w = when(t.s[c]); if (!Number.isNaN(w)) K[(t.from + c) * 4 + 3] = w; } if (i > i0) this.rails.mark('aK', t.from + i0 * 4, (i - i0) * 4);
  }
  /** A railway is carried in another way now, because a road has come that goes under it: it is made anew. */
  private drop(L: number): void { if (!this.tracks.has(L)) return; this.roll(L, 0, 1e9, () => HID); this.tracks.delete(L); }
  /** Some points of a road lie elsewhere now, where it comes up to rails. */
  private heave(L: number, a: number, b: number): void {
    const r = this.roads[L], o = this.own[L]; if (!r || !o) return; const lo = Math.max(0, a - 1), hi = Math.min(r.length - 2, b), put = (P: Float32Array, K: ArrayLike<number>, from: number) => { for (let m = lo; m <= hi; m++) for (const [c, i] of [[0, m], [1, m], [4, m], [8, m], [2, m + 1], [3, m + 1], [6, m + 1], [10, m + 1]]) P[(from + m * 12 + c) * 3 + 1] = r.y[i] + (K[(from + m * 12 + c) * 4] > 4.5 ? 0.09 : 0); };
    if (L < this.world.L0) { put(this.oldP, this.old, this.first[L]); const q = this.tools.lines.getAttribute('position') as THREE.BufferAttribute; q.addUpdateRange((this.first[L] + lo * 12) * 3, (hi - lo + 1) * 36); q.needsUpdate = true; }
    for (const look of [TRACK, ROAD, WIDE]) { const from = o.at[look], q = this.pools[look]; if (from < 0) continue; put(q.at('position') as Float32Array, q.at('aK'), from); q.mark('position', from + lo * 12, (hi - lo + 1) * 12); }
  }
  /** Shows a line the way it is now. What crews are at work on follows with the job. */
  private show(L: number): void {
    const r = this.roads[L], o = this.own[L]; if (!r || !o) return; const E = this.world.s.edges.filter((e) => e.line === L); let k = 0; E.sort((a, b) => a.s0 - b.s0);
    if (this.ways.beds.has(L)) { const there = E.filter((e) => e.kind === 'rail'); if (there.length || this.tracks.has(L)) this.roll(L, 0, r.total, (s) => (there.some((e) => s > e.s0 - 0.01 && s < e.s1 + 0.01) ? 0 : HID)); for (const e of there) this.free(L, e.s0, e.s1); }
    else for (let m = 0; m < r.length - 1; m++) { const s = (r.len[m] + r.len[m + 1]) / 2; while (k < E.length - 1 && s > E[k].s1) k++; const e = E[k], look = e && s >= e.s0 - 0.3 && s <= e.s1 + 0.3 ? lookOf(e) : L < this.world.L0 ? TRACK : OFF; if (o.look[m] === look && look !== OFF) continue; o.look[m] = look; for (const k of [TRACK, ROAD, WIDE]) this.paint(L, m, k, look === k); if (look) this.free(L, r.len[m], r.len[m + 1]); }
    for (const q of this.routes.values()) if (q.parts.some((p) => p.line === L)) q.done = -1;
  }
  /** What is in the way of a stretch goes. */
  private free(L: number, a: number, b: number): void { const { bars, gone } = this.own[L]; for (let i = 0; i < bars.length && bars[i].s < b + 0.5; i++) if (!gone[i] && bars[i].s >= a - 0.5) { gone[i] = 1; this.wild.clear(bars[i]); } }

  /** The way a job goes: from its village on, always to the nearest stretch that is left. */
  private route(j: Job): Route {
    const { edges: E, ends } = this.world.s, left = new Set(j.edges.filter((i) => this.roads[E[i].line])), q: Route = { parts: [], total: 0, done: -1, edges: j.edges.length }; let v = -1, [x, y] = ends[j.n];
    while (left.size) { let b = -1, back = false, d = 1e9; for (const i of left) for (const end of [0, 1]) { const u = end ? E[i].b : E[i].a, m = u === v ? -1 : hypot(ends[u][0] - x, ends[u][1] - y); if (m < d) { d = m; b = i; back = !!end; } } left.delete(b); const e = E[b]; q.parts.push({ line: e.line, from: back ? e.s1 : e.s0, to: back ? e.s0 : e.s1 }); q.total += e.s1 - e.s0; v = back ? e.a : e.b; [x, y] = ends[v]; } return q;
  }
  /** Rolls out the way of a job up to a part of it. Gives where the crews are, or null where nothing is to be laid. */
  advance(j: Job, share: number): Front | null {
    let q = this.routes.get(j.id); if (!q || q.edges !== j.edges.length) this.routes.set(j.id, (q = this.route(j))); if (!q.parts.length) return null; const d = q.total * Math.min(1, share), look = j.wide ? WIDE : j.to === 'road' ? ROAD : TRACK; let c = 0, front: Front | null = null;
    for (const p of q.parts) {
      const l = Math.abs(p.to - p.from), r = this.roads[p.line]!, o = this.own[p.line], back = p.to < p.from; if (c > d) break;
      if (this.ways.beds.has(p.line)) { if (d !== q.done && c + l > q.done) { const at = back ? p.from - (d - c) : p.from + (d - c), was = clamp(q.done - c, 0, l), old = back ? p.from - was : p.from + was, lo = Math.min(p.from, p.to), hi = Math.max(p.from, p.to); this.roll(p.line, Math.max(lo, Math.min(at, old) - 1.3), Math.min(hi, Math.max(at, old) + 0.1), (s) => (s < lo - 0.01 || s > hi + 0.01 ? NaN : Math.max(0, 1 + (back ? at - s : s - at)))); this.free(p.line, Math.max(lo, Math.min(at, old)), Math.min(hi, Math.max(at, old))); } }
      else if (d !== q.done && c + l > q.done - 1) { const at = back ? p.from - (d - c) : p.from + (d - c), lo = Math.min(p.from, p.to), hi = Math.max(p.from, p.to); let m = 0; while (m < r.length - 2 && (r.len[m] + r.len[m + 1]) / 2 < lo) m++;
        for (; m < r.length - 1; m++) { const a = r.len[m], b = r.len[m + 1]; if ((a + b) / 2 > hi) break; const f = (back ? b - at : at - a) / (b - a); if (f <= 0) { if (back) continue; break; } if (f >= 1) { if (o.look[m] === look) continue; o.look[m] = look; this.paint(p.line, m, look, true); for (let k = TRACK; k < look; k++) this.paint(p.line, m, k, false); this.free(p.line, a, b); } else this.paint(p.line, m, look, true, f, back); } }
      if (d <= c + l || p === q.parts[q.parts.length - 1]) { const s = spotOn(r, back ? p.from - Math.min(l, d - c) : p.from + Math.min(l, d - c)); front = { x: s.x, y: s.y, h: s.h, tx: back ? -s.tx : s.tx, ty: back ? -s.ty : s.ty }; } c += l;
    }
    q.done = d; return front;
  }
  /** Streets now cover some ground: ways the player laid there disappear under them. */
  cover(x: number, y: number, r: number): void {
    this.own.forEach((o, L) => { const p = this.roads[L]; if (!p || o.at.every((k) => k < 0)) return; for (let i = 0; i < p.length; i++) { const [a, b] = p[i]; if (Math.abs(a - x) > r || Math.abs(b - y) > r || !this.paved(a, b)) continue; for (const look of [TRACK, ROAD, WIDE]) { const pool = this.pools[look], from = o.at[look]; if (from < 0) continue; const S = pool.at('aS'), K = pool.at('aK'); for (const [m, half] of [[i, 0], [i - 1, 1]]) if (m >= 0 && m < p.length - 1) { for (let c = 0; c < 12; c++) if ((c & 3) > 1 === !!half && K[(from + m * 12 + c) * 4] < 4.5) S[(from + m * 12 + c) * 3 + 2] = -1; pool.mark('aS', from + m * 12, 12); } } } });
  }
}

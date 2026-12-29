// The course of every way on the land: the old tracks, and what the player lays. Drawing them is for lines.ts.
import { measure, spotOn } from '../paper';
import type { Line, Pt, Road } from '../types';
import { type Bed, bed, type Below, type Cross, dress, FLUSH, meet, ramp, UNDER } from './bed';
import type { More } from './early';
import { lay } from './lay';
import type { World } from './world';

export class Courses {
  /** By the number of its line; null for ways of later times. */
  readonly roads: (Road | null)[]; /** The railways among them. */ readonly beds = new Map<number, Bed>(); /** By railway: the lines it leaves and joins, and every road it crosses. */ readonly met = new Map<number, { others: Bed[]; ways: (Cross & { line: number })[] }>(); /** Lines that have changed since they came: which points of a road lie elsewhere; -1 for a railway that is carried in another way. */ private moved = new Map<number, [from: number, to: number]>(); private known = 0; /** Lines whose course is not known yet, and those that nobody has heard of. */ private late: number[] = []; private fresh: number[] = [];
  /** In the shared world the rules must not ask the page for anything, because not everybody has one. */
  constructor(private world: World, private more: More) { this.roads = [...more.roads]; if (!world.many) world.point = (line, s) => { const r = this.roads[line]; if (!r) return [0, 0]; const q = spotOn(r, s); return [q.x, q.y]; }; }
  /** Follows the world. tell: hears of every new line, also of those somebody else has asked about before; and moved of those that lie elsewhere now. */
  sync(tell?: (line: number, r: Road) => void, moved?: (line: number, from: number, to: number) => void): void {
    const { s, L0 } = this.world, add = (k: number) => { if (this.enter(L0 + k, s.lines[k].pts)) this.fresh.push(L0 + k); else this.late.push(k); }; if (this.late.length) for (const k of this.late.splice(0)) add(k); while (this.known < s.lines.length) add(this.known++);
    if (tell) for (const L of this.fresh.splice(0)) tell(L, this.roads[L]!);
    if (moved && this.moved.size) { for (const [L, [a, b]] of this.moved) moved(L, a, b); this.moved.clear(); }
  }
  private note(L: number, a: number, b: number): void { const q = this.moved.get(L); this.moved.set(L, q ? [Math.min(q[0], a), Math.max(q[1], b)] : [a, b]); }
  /** A new line comes onto the map. It starts and ends as high as the ways it leaves and joins. */
  private enter(L: number, pts: Pt[]): Road | null {
    if (pts.length < 2) return (this.roads[L] = null); const rail = this.world.railed(L), E = this.world.s.edges, mine = E.filter((e) => e.line === L), a = mine.find((e) => e.s0 < 1e-6)?.a ?? -1, b = mine.reduce((m, e) => (e.s1 > m.s1 ? e : m), mine[0])?.b ?? -1, high = (v: number): number => { for (const e of E) { const r = e.line === L || this.world.railed(e.line) !== rail ? null : this.roads[e.line]; if (r && (e.a === v || e.b === v)) return spotOn(r, e.a === v ? e.s0 : e.s1).h; } return NaN; };
    const r = (this.roads[L] = rail ? this.rail(L, pts, high(a), high(b)) : lay(pts, this.more.grid.leaps, high(a), high(b))); if (!rail) this.under(L, r); this.tread(r, rail ? 0.5 : 0.25); return r;
  }
  /** What lies in the way of a railway right now. */
  private below(L: number): Below[] { return this.met.get(L)!.ways.map((c) => ({ s: c.s, y: spotOn(this.roads[c.line]!, c.t).h, sin: c.sin })); }
  /** A railway takes the roads it crosses as they lie: those far below go under it, all others come up to the rails. */
  private rail(L: number, pts: Pt[], from: number, to: number): Bed {
    const p = measure(pts.map((e): Pt => [e[0], e[1]]) as Pt[] as Line), ways: (Cross & { line: number })[] = [], ends = [p[0], p[p.length - 1]], others = Array.from(this.beds.values()).filter((o) => o.some((q) => ends.some((e) => Math.abs(q[0] - e[0]) < 0.8 && Math.abs(q[1] - e[1]) < 0.8)));
    this.roads.forEach((r, k) => { if (r && k !== L && !this.beds.has(k)) for (const c of meet(p, r)) ways.push({ ...c, line: k }); }); this.met.set(L, { others, ways }); const r = bed(pts, from, to, others, this.below(L)); this.beds.set(L, r); for (const c of ways) this.flush(r, c); return r;
  }
  private flush(r: Bed, c: Cross & { line: number }): boolean { const road = this.roads[c.line]!, h = spotOn(r, c.s).h; if (h - spotOn(road, c.t).h >= UNDER) return false; const q = ramp(road, c.t, h - FLUSH); if (q) this.note(c.line, q[0], q[1]); return true; }
  /** A new road finds railways in its way: it goes under those that lie high, which open up for it, and comes up to the others. */
  private under(L: number, r: Road): void { for (const [k, b] of this.beds) { const l = meet(b, r).map((c) => ({ ...c, line: L })); if (!l.length) continue; const m = this.met.get(k)!; m.ways.push(...l); if (l.filter((c) => !this.flush(b, c)).length) { dress(b, m.others, this.below(k)); this.note(k, -1, -1); } } }
  /** Nothing else is put on a way: neither houses nor fields. */
  private tread(r: Road, w: number): void { const { busy } = this.more; for (const [x, y] of r) for (const a of [-w, w]) for (const b of [-w, w]) { const c = Math.round((y + b + 0.5) * 2 - 0.5) * 2048 + Math.round((x + a + 0.5) * 2 - 0.5); if (busy[c] !== undefined && busy[c] !== 1) busy[c] = 3; } }
}

// The course of every way on the land: the old tracks, and what the player lays. Drawing them is for lines.ts.
import { spotOn } from '../paper';
import type { Pt, Road } from '../types';
import type { More } from './early';
import { lay } from './lay';
import type { World } from './world';

export class Courses {
  /** By the number of its line; null for ways of later times. */
  readonly roads: (Road | null)[]; private known = 0; /** Lines whose course is not known yet, and those that nobody has heard of. */ private late: number[] = []; private fresh: number[] = [];
  /** In the shared world the rules must not ask the page for anything, because not everybody has one. */
  constructor(private world: World, private more: More) { this.roads = [...more.roads]; if (!world.many) world.point = (line, s) => { const r = this.roads[line]; if (!r) return [0, 0]; const q = spotOn(r, s); return [q.x, q.y]; }; }
  /** Follows the world. tell: hears of every new line, also of those somebody else has asked about before. */
  sync(tell?: (line: number, r: Road) => void): void {
    const { s, L0 } = this.world, add = (k: number) => { if (this.enter(L0 + k, s.lines[k].pts)) this.fresh.push(L0 + k); else this.late.push(k); }; if (this.late.length) for (const k of this.late.splice(0)) add(k); while (this.known < s.lines.length) add(this.known++);
    if (tell) for (const L of this.fresh.splice(0)) tell(L, this.roads[L]!);
  }
  /** A new line comes onto the map. It starts and ends as high as the ways it leaves and joins. */
  private enter(L: number, pts: Pt[]): Road | null {
    if (pts.length < 2) return (this.roads[L] = null); const E = this.world.s.edges, mine = E.filter((e) => e.line === L), a = mine.find((e) => e.s0 < 1e-6)?.a ?? -1, b = mine.reduce((m, e) => (e.s1 > m.s1 ? e : m), mine[0])?.b ?? -1, high = (v: number): number => { for (const e of E) { const r = e.line === L ? null : this.roads[e.line]; if (r && (e.a === v || e.b === v)) return spotOn(r, e.a === v ? e.s0 : e.s1).h; } return NaN; };
    const r = (this.roads[L] = lay(pts, this.more.grid.leaps, high(a), high(b))); this.tread(r); return r;
  }
  /** Nothing else is put on a way: neither houses nor fields. */
  private tread(r: Road): void { const { busy } = this.more; for (const [x, y] of r) for (const a of [-0.25, 0.25]) for (const b of [-0.25, 0.25]) { const c = Math.round((y + b + 0.5) * 2 - 0.5) * 2048 + Math.round((x + a + 0.5) * 2 - 0.5); if (busy[c] !== undefined && busy[c] !== 1) busy[c] = 3; } }
}

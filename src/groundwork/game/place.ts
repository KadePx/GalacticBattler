// Where works, storehouses and the engine works stand: on the streets of their village, each on a block of its own.
import { footprint, PLAN } from '../footprint';
import { BD, BW, clamp, hypot, rng, toMap, toPlan } from '../paper';
import type { Town } from '../types';
import type { More } from './early';
import { facing, Ground } from './plots';
import { GROWTH } from './rules';
import { wet } from './terrain';
import { type What, works, type World } from './world';

/** How far the streets of a village have come at each size, on the clock that runs to 1890. */
const FAR = [0, 0, 0.3, 0.55];
export const streets = ({ s }: World, n: number): number => { const z = Math.min(3, s.size[n]), g = s.grow[n]; return FAR[z] + (g && z < 3 ? (FAR[z + 1] - FAR[z]) * clamp(g.did / GROWTH[z - 1].hours, 0, 1) * 0.99 : 0); };
/** block: which one of its village it takes, or -1 for open ground beside the streets. */
export interface Spot { x: number; y: number; th: number; block: number }
/** What a job or a works looks like. */
export const modelOf = (q: { what?: What; w?: string }): string => (q.what === 'store' ? 'storehouse' : q.what === 'big' ? 'engineworks' : (q.w ?? ''));

export class Places {
  readonly ground: Ground;
  /** far: how much of a village's streets is there, on its own clock. */
  constructor(private more: More, private world: World, private far: (n: number) => number) { this.ground = new Ground(more.busy); }
  town(n: number): Town | null { return this.more.lots.towns[n]; }
  /** The block of a village a point lies on, or -1. */
  block(t: Town, x: number, y: number): number { const [u, v] = toPlan(t, x, y), i = Math.round(u / BW), j = Math.round(v / BD); return t.blocks.findIndex((b) => b.i === i && b.j === j); }
  /** Blocks something of the game stands on, or will. What stands beside the streets is marked on the ground. */
  taken(n: number): Set<number> {
    const out = new Set<number>(), t = this.town(n), { shops, stands, jobs } = this.world.s, has = (q: { x: number; y: number; th: number }, m: string) => { const b = this.block(t!, q.x, q.y); if (b >= 0) out.add(b); else { const f = footprint(m, q.x, q.y, q.th, 1); if (this.block(t!, f.x, f.y) < 0) this.ground.mark(f, 0.2); } }; if (!t) return out;
    for (const q of shops) if (q.n === n) has(q, modelOf(q)); for (const q of stands) if (q.n === n) has(q, modelOf(q)); for (const j of jobs) if (j.n === n && (j.what === 'works' || j.what === 'store' || j.what === 'big')) has(j, modelOf(j)); return out;
  }
  /** The middle of a block, with a model's own middle on it. */
  private on(t: Town, b: number, m: string): Spot { const { i, j } = t.blocks[b], u = i * BW, v = j * BD, th = facing(t, u, v), [x, y] = toMap(t, u, v), [, , ox, oz] = PLAN[m], c = Math.cos(th), s = Math.sin(th); return { x: x - (c * ox + s * oz), y: y - (c * oz - s * ox), th, block: b }; }
  /** Where a building could stand in a village, the best first. */
  spots(n: number, m: string): Spot[] {
    const t = this.town(n); if (!t) return []; const y = this.far(n), had = this.taken(n), there = (b: number) => b < 3 || t.blocks[b].t <= y || had.has(b), w = works(m), [q0] = t.blocks, l: { v: number; b: number }[] = [];
    t.blocks.forEach((q, b) => {
      if (b < 3 || had.has(b) || !t.blocks.some((o, k) => k !== b && there(k) && Math.abs(o.i - q.i) + Math.abs(o.j - q.j) === 1)) return; const d = hypot((q.i - q0.i) * BW, (q.j - q0.j) * BD), [X, Y] = toMap(t, q.i * BW, q.j * BD);
      let v = d * (w?.smoke || m === 'powdermill' ? 0.05 : 0.25) + (there(b) ? 5 : 0); if (w?.drive === 'wheel') v += Math.min(3, wet(X, Y)) * 0.9; if (t.bay && (m === 'saltery' || m === 'storehouse')) v += hypot(t.bay.x - X, t.bay.y - Y) * 0.3; l.push({ v, b });
    });
    const out = l.sort((a, b) => a.v - b.v).map((q) => this.on(t, q.b, m)); if (out.length > 1) return out;
    // a village in the hills has few streets: works stand beside them there
    const r = rng(n * 91 + m.length * 7 + had.size); for (const more of [0.5, 0.25, 0.1]) { const e = this.ground.near(m, t.cx, t.cy, 1, r, { from: 2.5, far: 20, more }); if (e) { out.push({ x: e.x, y: e.y, th: e.th, block: -1 }); break; } } return out;
  }
  /** The place for a building nearest to where somebody points. */
  near(n: number, m: string, x: number, y: number): Spot | null { let b: Spot | null = null, d = 1e9; for (const q of this.spots(n, m)) { const f = footprint(m, q.x, q.y, q.th, 1), e = hypot(f.x - x, f.y - y); if (e < d) { d = e; b = q; } } return b; }
}

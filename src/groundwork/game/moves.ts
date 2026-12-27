// From a wish to a move on the map: which way a road takes, and which block of a village a works stands on. The
// rules in world.ts leave that open, because the test players have no map.
import type { Pt } from '../types';
import type { Courses } from './course';
import type { Finder, Mode } from './find';
import { modelOf, type Places } from './place';
import type { Action, Step, World } from './world';

export class Moves {
  /** What the last way looked like that was asked for: new stretches, and old ones it goes along. */
  fresh: Pt[][] = []; old: Pt[][] = []; bridges = 0;
  constructor(private world: World, private places: Places, private ways: Courses, private finder: Finder) { world.firstSteps = (i) => this.finder.find({ place: world.b.sites[i].node }, { site: i }, 'cheap', 'track')?.steps; }
  private way(a: Parameters<Finder['find']>[0], b: Parameters<Finder['find']>[1], mode: Mode, to: 'track' | 'road', over: Pt[]): Step[] | null { const r = this.finder.find(a, b, mode, to, over); if (!r) return null; this.fresh = r.fresh; this.old = r.old; this.bridges = r.bridges; return r.steps; }
  /** Fills in what a wish leaves open. Null where the land has no way or no room for it. mode: what matters about a road; over: points it is to go through. */
  dress(a: Action, mode: Mode = 'cheap', over: Pt[] = []): Action | null {
    const { world } = this, { s, b } = world; this.fresh = []; this.old = []; this.bridges = 0;
    if (a.do === 'site') { if (s.level[a.i] + s.coming[a.i] || s.door[a.i] >= 0) return a; const steps = this.way({ place: b.sites[a.i].node }, { site: a.i }, mode, 'track', over); return steps && { ...a, steps }; }
    if (a.do === 'works' || a.do === 'store' || a.do === 'big') { if (a.x !== undefined) return a; const q = this.places.spots(a.n, modelOf(a.do === 'works' ? { w: a.w } : { what: a.do }))[0]; return q ? { ...a, x: q.x, y: q.y, th: q.th } : null; }
    if (a.do === 'found') { const w = world.nearestWay(a.n), from = w && 'a' in w[0] && 'v' in w[0].a ? w[0].a.v : -1; if (from < 0) return world.landing(a.n) >= 0 ? { ...a, steps: [], ...this.then(a) } : null; const steps = this.way({ place: from }, { place: a.n }, mode, 'track', over); return steps && { ...a, steps, ...this.then(a) }; }
    if (a.do === 'road') { const q = a.steps[0]; if (!q || 'line' in q || q.pts || !('v' in q.a) || !('v' in q.b)) { this.old = a.steps.flatMap((e) => ('line' in e ? [this.piece(e.line, e.s0, e.s1)] : [])); return a; } const steps = this.way({ place: q.a.v }, { place: q.b.v }, mode, a.to, over); return steps && { ...a, steps }; }
    return a;
  }
  /** In the shared world settlers take their first track along with them, because it has to be the same for everybody. */
  private then(a: { n: number; good?: string }): { then?: Step[] } { const { b, many } = this.world, i = many ? b.sites.findIndex((q) => q.node === a.n && q.good === a.good) : -1, r = i >= 0 ? this.finder.find({ place: a.n }, { site: i }, 'cheap', 'track') : null; return r ? { then: r.steps } : {}; }
  /** A stretch of a way that is there, as points on the map. */
  piece(line: number, s0: number, s1: number): Pt[] { const r = this.ways.roads[line]; if (!r) return []; const a = Math.min(s0, s1), b = Math.max(s0, s1), at = (s: number): Pt => { let i = 1; while (i < r.length - 1 && r.len[i] < s) i++; const f = Math.min(1, Math.max(0, (s - r.len[i - 1]) / (r.len[i] - r.len[i - 1] || 1))); return [r[i - 1][0] + (r[i][0] - r[i - 1][0]) * f, r[i - 1][1] + (r[i][1] - r[i - 1][1]) * f]; }; return [at(a), ...r.filter((_, i) => r.len[i] > a && r.len[i] < b), at(b)]; }
  /** Does it, if it can be done. */
  act(a: Action): boolean { const q = this.dress(a); return !!q && !!this.world.act(q); }
}

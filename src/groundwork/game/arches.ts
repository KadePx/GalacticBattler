// Water from the hills, as it is drawn: a channel on arches that falls all the way from a spring to a tower beside a
// town. Its course comes with the land. Roads and rails go under it through a gate of iron, or over it where they lie
// too high for that, and then it dives under them. It is built from the town outwards; once the spring house stands,
// the water comes down.
import type { Paints, Tools } from '../gfx/props';
import { CANAL, linework } from '../gfx/shapes';
import { clamp, ground, hypot, measure, spotOn, topY } from '../paper';
import type { Pt, Rail, Road } from '../types';
import { type Cross, meet } from './bed';
import type { Courses } from './course';
import type { More } from './early';
import { joined, type Front } from './lines';
import type { Thing } from './plots';
import { Pool } from './pool';
import { Reel } from './reel';
import { sheet, wet } from './terrain';
import { FALL, HEAD } from './water';
import type { Bar, Wild } from './wild';
import type { World } from './world';

/** A channel is drawn like a railway and kept clear like a road. */
type Channel = Rail & Road;
/** How a job on it is shared out: the tower first, then the arches, and the spring house last. */
const TOWER = 0.1, SPRING = 0.92;
/** What a way needs to get through under it, and what it needs to get over it. */
const GATE = 0.5, TRAIN = 0.85, OVER = 0.25;
/** done: how much of it one can see, counted from the town; wet: how far the water has come down. gates: the ways it crosses, as they were when it was drawn. */
interface Run { line: Channel; bars: Bar[]; gone: Uint8Array; done: number; wet: number; gates: string }

/** The course of the water to a town, as long as nothing stands in its way there. short: how much is left out at its end. */
export function channel(more: More, n: number, short = 0): Channel | null {
  const q = more.board.places[n].spring, t = more.lots.towns[n]; if (!q || !t) return null; const all = measure(q.pts.map(([x, y]): Pt => [x, y]) as Pt[] as Channel), top = topY(t.level) + HEAD, end = all.total - short, pts: Pt[] = []; for (let i = 0; i < all.length && all.len[i] < end - 0.05; i++) pts.push(all[i]); const e = spotOn(all, end); pts.push([e.x, e.y]);
  const p = measure(pts as Channel); p.y = p.map((_, i) => top + FALL * (all.total - Math.min(p.len[i], end))); return dress(p, []);
}
/** What carries it: a wall where it is low, arches where it is higher, two rows of them in a valley, and iron over the ways that go under it. */
function dress(p: Channel, ways: (Cross & { h: number; rail: boolean })[]): Channel {
  const across = (s: number, f: (x: number, y: number) => number) => { const q = spotOn(p, s); return Math.max(f(q.x, q.y), f(q.x - q.ty * 0.16, q.y + q.tx * 0.16), f(q.x + q.ty * 0.16, q.y - q.tx * 0.16)); }, up = (s: number) => spotOn(p, s).h - across(s, ground), { bay } = CANAL;
  const merge = (l: { a: number; b: number }[]) => l.sort((u, v) => u.a - v.a).reduce((o: { a: number; b: number }[], w) => { const z = o[o.length - 1]; if (z && w.a < z.b + 0.3) z.b = Math.max(z.b, w.b); else o.push(w); return o; }, []), wide = (c: Cross & { rail: boolean }, w: number) => { const d = Math.min(1.5, w / Math.max(0.3, c.sin)); return { a: Math.max(0, c.s - d), b: Math.min(p.total, c.s + d) }; };
  const free = (c: { s: number; h: number }) => spotOn(p, c.s).h - c.h, gate = merge(ways.filter((c) => free(c) >= (c.rail ? TRAIN : GATE)).map((c) => wide(c, c.rail ? 0.46 : 0.4))), under = merge(ways.filter((c) => free(c) < (c.rail ? TRAIN : GATE) && free(c) > -OVER - (c.rail ? 0 : 1)).map((c) => wide(c, c.rail ? 0.42 : 0.34)));
  p.over = new Uint8Array(p.length); p.t0 = 0; p.late = 0; p.gone = p.map(() => 9); p.bridges = []; p.caps = undefined; p.under = under; p.spans = gate.filter((g) => !under.some((u) => u.a < g.b && u.b > g.a)).map((g) => ({ ...g, iron: true })); p.arch = []; p.rows = [];
  for (let k = 0; (k + 1) * bay < p.total; k++) { const s = k * bay; if ([...p.spans, ...under].some((w) => w.b > s && w.a < s + bay)) continue; const c = Math.min(up(s + 0.1), up(s + bay / 2), up(s + bay - 0.1)); if (c > 0.46) p.arch.push(k); if (c > 1.62) p.rows.push(k); } return p;
}
/** The same line with a point at both ends of every stretch where it dives under something. */
function notch(p: Channel): Channel {
  const at = (p.under ?? []).flatMap((w) => [w.a, w.b]).filter((s) => s > 0.02 && s < p.total - 0.02); if (!at.length) return p; const l: { s: number; q: Pt; y: number }[] = p.map((q, i) => ({ s: p.len[i], q, y: p.y[i] })); for (const s of at) { const e = spotOn(p, s); l.push({ s, q: [e.x, e.y], y: e.h }); } l.sort((a, b) => a.s - b.s); const m = l.filter((e, i) => !i || e.s - l[i - 1].s > 1e-3);
  const { under, spans, arch, rows } = p, o = measure(m.map((e) => e.q) as Channel); return Object.assign(o, { y: m.map((e) => e.y), over: new Uint8Array(m.length), t0: 0, late: 0, gone: m.map(() => 9), bridges: [], under, spans, arch, rows });
}

export class Aqueducts {
  private reel: Reel; private runs = new Map<number, Run>(); private web = -1; private far = { value: 1 };
  constructor(tools: Tools, paints: Paints, private world: World, private more: More, private ways: Courses, private wild: Wild) {
    this.reel = new Reel(new Pool(tools, paints.twin(paints.way, { uNow: { value: 1 }, uFar: this.far, uWide: { get value() { return 1 + (paints.own.uWide.value - 1) * 2.1; } } }, { CANAL: 1 }), joined(linework([], [])), true, 8000));
  }

  /** Every way that is there, or being built, where it crosses the water. */
  private crossings(p: Channel): (Cross & { h: number; rail: boolean; line: number })[] {
    const { edges } = this.world.s, out: (Cross & { h: number; rail: boolean; line: number })[] = []; this.ways.roads.forEach((r, line) => {
      if (!r) return; const E = edges.filter((e) => e.line === line && (e.kind === 'road' || e.kind === 'rail' || e.busy)); if (E.length) for (const c of meet(p, r)) if (E.some((e) => c.t > e.s0 - 0.2 && c.t < e.s1 + 0.2)) out.push({ ...c, h: spotOn(r, c.t).h, rail: this.ways.beds.has(line), line });
    }); return out;
  }
  /** Something of the game that stands where the water would come in, from before anybody knew where that is: it stops short of it. */
  private short(n: number): number {
    const p = channel(this.more, n), { shops, stands } = this.world.s; if (!p) return 0; const l = [...shops, ...stands].filter((q) => q.n === n); let d = 0; while (d < Math.min(9, p.total - 6)) { const q = spotOn(p, p.total - d); if (!l.some((h) => hypot(h.x - q.x, h.y - q.y) < 1.7)) return d; d += 0.6; } return 0;
  }
  private run(n: number): Run | null {
    let q = this.runs.get(n); if (q) return q; const line = channel(this.more, n, this.short(n)); if (!line) return null; const bars = this.wild.along(line, 0.42); this.runs.set(n, (q = { line, bars, gone: new Uint8Array(bars.length), done: 0, wet: 0, gates: '-' })); this.draw(n, q); return q;
  }
  /** Makes the line, with gates for the ways that cross it now. */
  private draw(n: number, q: Run): void {
    const ways = this.crossings(q.line), gates = ways.map((c) => `${c.line} ${c.s.toFixed(1)} ${c.h.toFixed(1)}`).join(','); if (gates === q.gates) return; q.gates = gates; this.reel.drop(n); const p = notch(dress(q.line, ways)); this.reel.add(n, p, () => linework([p], [], CANAL)); const { done, wet: w } = q; q.done = q.wet = 0; this.lay(n, q, done); this.pour(n, q, w);
  }
  /** Shows so much of it, from the town outwards. */
  private lay(n: number, q: Run, done: number): void {
    if (Math.abs(done - q.done) < 0.004) return; const { total } = q.line, at = total - done, lo = Math.min(at, total - q.done), hi = Math.max(at, total - q.done); q.done = done; this.reel.roll(n, lo - 1.3, hi + 0.1, (s) => Math.max(0, 1 + at - s)); if (done >= total) this.reel.roll(n, 0, 2, () => 0);
    for (let i = 0; i < q.bars.length; i++) if (!q.gone[i] && q.bars[i].s >= at - 0.4) { q.gone[i] = 1; this.wild.clear(q.bars[i]); }
  }
  /** Lets the water run so far down from the spring. */
  private pour(n: number, q: Run, wetTo: number): void { if (wetTo > q.wet) this.reel.turn(n, q.wet - 1.5, wetTo, 0.1, 0); q.wet = wetTo; }

  /** Follows the world. share: how much of each town's aqueduct is built; once: it has always been there. */
  sync(share: Map<number, number>, dt: number, once: boolean): void {
    let k = 1; if (this.runs.size) { this.world.s.edges.forEach((e, i) => { if (e.kind === 'road' || e.kind === 'rail' || e.busy) k = (k * 31 + i * 2 + (e.kind === 'rail' ? 1 : 0)) % 1000003; }); if (k !== this.web) for (const [n, q] of this.runs) this.draw(n, q); } this.web = k;
    for (const n of this.runs.keys()) if (!share.has(n)) { this.reel.drop(n); this.runs.delete(n); }
    for (const [n, f] of share) { const q = this.run(n); if (!q) continue; const { total } = q.line; this.lay(n, q, f >= 1 ? total : total * clamp((f - TOWER) / (SPRING - TOWER), 0, 0.999)); if (f >= 1 && q.wet < total) this.pour(n, q, once ? total : Math.min(total, q.wet + dt * Math.max(4, total / 6))); }
  }
  /** Where the crews are. */
  front(n: number, share: number): Front | null {
    const q = this.runs.get(n); if (!q) return null; const { total } = q.line, s = share < TOWER ? total : share > SPRING ? 0 : total * (1 - (share - TOWER) / (SPRING - TOWER)), e = spotOn(q.line, s), side = share < TOWER || share > SPRING ? 0.95 : 0.55; let best: Front | null = null;
    for (const d of [side, -side]) { const x = e.x - e.ty * d, y = e.y + e.tx * d, l = sheet(x, y); if (l >= 0 && (!best || (wet(x, y) > 0.2 && l <= sheet(best.x, best.y)))) best = { x, y, h: topY(l), tx: 0, ty: 0 }; } return best ?? { x: e.x, y: e.y, h: Math.max(0.2, ground(e.x, e.y)), tx: 0, ty: 0 };
  }
  /** The tower beside the town and the house over the spring. sy: how tall each has to be so that the water runs in and out at the right height. */
  ends(n: number): [tower: Thing, spring: Thing] | null {
    const q = this.run(n); if (!q) return null; const { line: p } = q, a = p[0], b = p[p.length - 1], out = spotOn(p, Math.min(1.2, p.total / 2)), into = spotOn(p, p.total - 0.4), gy = topY(sheet(...b)), sy = clamp((p.y[p.length - 1] - gy) / HEAD, 0.6, 1.6);
    return [{ m: 'watercastle', x: b[0], y: b[1], th: Math.atan2(into.tx, into.ty), s: 1, sy, gy, w: '#fbf3e4', r: '#2f8f88', o: 0.03 }, { m: 'springhouse', x: a[0], y: a[1], th: Math.atan2(out.x - a[0], out.y - a[1]), s: 1.15, gy: Math.min(topY(sheet(...a)), p.y[0] - 0.02), o: 0.06 }];
  }
  /** The whole course of the water to a town, for whoever thinks about building it. */
  course(n: number): Channel | null { return this.runs.get(n)?.line ?? channel(this.more, n); }
  /** Ways stay easy to see from far away, on every screen. */
  size(tall: number): void { this.far.value = Math.max(0.8, tall / 900); }
}

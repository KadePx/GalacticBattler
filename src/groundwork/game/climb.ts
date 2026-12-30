// Villages in steep hills have level ground for two or three blocks of streets and no more. The rest of their houses
// climb the terraces round them: short rows along the edge of a terrace, every front looking down the slope over a
// lane, and steps from one terrace to the next. Only the picture knows of them; whatever else comes takes their place.
import { type Foot, footprint, PLAN, touch } from '../footprint';
import { BD, BW, clamp, fieldAt, hypot, rng, toMap, toPlan, topY } from '../paper';
import { STYLE } from '../style';
import type { Pt, Town } from '../types';
import type { Ground, Rand, Thing } from './plots';
import { sheet, wet } from './terrain';

/** Places with fewer blocks than this have houses on the terraces. */
const FEW = 6;
/** How far from its last street a village climbs; how much room there is between a front and the edge of its terrace; a step along the ground. */
const FAR = 9, LANE = 0.3, STEP = 0.08;
/** What comes together: a house and the lane before it, or a flight of steps. at: when, on the clock of the village's streets. */
export interface Perch { at: number; things: Thing[] }
/** squares: level ground outside the streets for the new blocks of a city, the nearest first. */
export interface Climb { homes: Perch[]; squares: Thing[] }

/** Which way the ground falls at a point, or null where it hardly does. */
function fall(x: number, y: number): Pt | null { const e = 0.7, a = fieldAt(x - e, y) - fieldAt(x + e, y), b = fieldAt(x, y - e) - fieldAt(x, y + e), l = hypot(a, b); return l < 0.05 ? null : [a / l, b / l]; }
/** How far it is from a point to where its terrace ends, going one way. */
function brink(x: number, y: number, [a, b]: Pt, far = 2.4): number { const s = sheet(x, y); let d = 0; while (d < far && sheet(x + a * d, y + b * d) === s) d += STEP; return d; }
/** How far a point is from the streets; below zero on them. */
function off(t: Town, x: number, y: number): number { const [u, v] = toPlan(t, x, y); let d = 1e9; for (const b of t.blocks) { const p = Math.abs(u - b.i * BW) - BW / 2, q = Math.abs(v - b.j * BD) - BD / 2; d = Math.min(d, p > 0 && q > 0 ? hypot(p, q) : Math.max(p, q)); } return d; }

/** What stands on the terraces round one village. spring: the way by which water from the hills may come in one day. */
export function climb(g: Ground, t: Town, n: number, spring: Pt[] = []): Climb {
  if (t.blocks.length >= FEW) return { homes: [], squares: [] }; const r: Rand = rng(n * 71 + 29), st = STYLE[t.kind], want = (8 - t.blocks.length) * 14, homes: Perch[] = [], later: Perch[] = [], foots: Foot[] = [], tops: Pt[] = [], squares: Thing[] = [], any = <T,>(l: T[]): T => l[Math.floor(r() * l.length)], R = t.reach + FAR, dry = (x: number, y: number, e: number) => !spring.some(([a, b]) => hypot(a - x, b - y) < e);
  const plain = t.kind === 'dry' ? ['flatroof'] : t.kind === 'hot' ? ['veranda', 'veranda', 'cottage'] : ['cottage', 'ell'], tall = t.kind === 'dry' ? [] : ['town', 'town', 'gable'];
  // every spot at the right distance from the edge of its terrace, the nearest to the streets first
  const seeds: { x: number; y: number; d: number; v: number }[] = []; for (let j = -R; j <= R; j += 0.4) for (let i = -R; i <= R; i += 0.4) { const x = t.cx + i + (r() - 0.5) * 0.3, y = t.cy + j + (r() - 0.5) * 0.3, d = off(t, x, y); if (d < 0.5 || d > FAR || !g.free(x, y) || wet(x, y) < 0.5) continue; const s = sheet(x, y); if (s < 1) continue; const f = fall(x, y), e = f ? brink(x, y, f) : 2.4; seeds.push({ x, y, d, v: d + Math.abs(s - t.level) * 0.22 + Math.abs(Math.min(e, 1.4) - LANE - 0.3) * 1.4 + r() * 0.9 }); }
  for (const { x, y, d } of [...seeds].sort((a, b) => a.d - b.d)) { if (squares.length > 5) break; const f = fall(x, y) ?? [0, 1], th = Math.atan2(f[0], f[1]), foot = footprint('stepped', x, y, th, 1); if (d > 1.3 && dry(x, y, 2) && !squares.some((q) => hypot(q.x - x, q.y - y) < 3.4) && g.fits(foot, 0.16)) squares.push({ m: '', x, y, th, s: -1 }); }
  seeds.sort((a, b) => a.v - b.v);
  const dress = (m: string, x: number, y: number, th: number, s: number): Thing[] => { const [w, d, ox, oz] = PLAN[m], c = Math.cos(th), e = Math.sin(th), z = (oz + d / 2) * s + 0.1; return [{ m, x, y, th, s, w: any(st.w), r: any(st.r), o: 0.1 + r() * 0.8 }, { m: 'lane', x: x + (c * ox + 0) * s + e * z, y: y - e * ox * s + c * z, th, s: w * s + 0.07, o: 0.98 }]; };
  /** Puts a house where its front has its lane, if there is room for it. */
  const put = (m: string, s: number, x: number, y: number): Thing | null => {
    const f = fall(x, y), dir: Pt = f ?? [0, 1], deep = (PLAN[m][1] / 2 + PLAN[m][3]) * s; if (f) { const e = brink(x, y, f); if (e < 2.4) { const back = LANE + deep - e; if (Math.abs(back) < 0.9 || back > 0) { x -= f[0] * back; y -= f[1] * back; } } }
    // all of the lane lies on the same terrace: where its edge bends away, the house stands a little further back
    const half = (PLAN[m][0] * s) / 2, rim = deep + 0.22, level = (): boolean => { const here = sheet(x, y); return [-half, 0, half].every((a) => sheet(x + dir[0] * rim + dir[1] * a, y + dir[1] * rim - dir[0] * a) === here); }; for (let k = 0; k < 5 && !level(); k++) { x -= dir[0] * 0.09; y -= dir[1] * 0.09; } if (!level()) return null;
    const th = Math.atan2(dir[0], dir[1]), foot = footprint(m, x, y, th, s); if (off(t, x, y) < 0.45 || !g.fits(foot, 0.04) || foots.some((o) => touch(o, { ...foot, w: foot.w + 0.02, d: foot.d + 0.05 })) || !dry(x, y, 1.35)) return null;
    foots.push(foot); const things = dress(m, x, y, th, s); homes.push({ at: 0, things }); return things[0];
  };
  /** Steps from a point to where the slope is level again: over the narrow ledges on the way, as steep as they allow. */
  const down = (x: number, y: number, f: Pt, near = 1.4): boolean => {
    const s = sheet(x, y), e = brink(x, y, f, near), X = x + f[0] * (e - 0.06), Y = y + f[1] * (e - 0.06); if (e >= near || s < 2 || tops.some(([a, b]) => hypot(a - X, b - Y) < 1.7)) return false; const at = (d: number, w = 0): Pt => [X + f[0] * d + f[1] * w, Y + f[1] * d - f[0] * w], edges: [d: number, s: number][] = []; for (let d = 0.03, was = s; d < 3.4; d += 0.05) { const k = sheet(...at(d)); if (k > was) break; if (k < was) edges.push([d, (was = k)]); }
    for (let k = 0, steep = 0.95; k < Math.min(4, edges.length); k++) {
      const [from, low] = edges[k], high = topY(s) - topY(low), far = high / steep, next = edges[k + 1]?.[0] ?? 3.4; steep = Math.min(steep, high / (next + 0.03)); if (low < 1 || far < from + 0.12 || far > next - 0.1 || far > 2.7) continue;
      if ([0.2, 0.5, 0.8, 1.04].some((q) => [-0.16, 0.16].some((w) => { const p = at(far * q, w); return !g.free(...p) || wet(...p) < 0.2 || (q > 1 && sheet(...p) !== low); }))) return false;
      const m = far < 0.62 ? 'steps' : far < 1.3 ? 'stairs' : 'flight', th = Math.atan2(f[0], f[1]), foot = footprint(m, X, Y, th, far), [px, py] = at(far + 0.2), foothold: Foot = { ...foot, x: px, y: py, d: 0.2 }; if (foots.some((o) => touch(o, foot) || touch(o, foothold)) || !dry(X, Y, 1) || !dry(...at(far), 1)) return false; foots.push(foot, foothold); tops.push([X, Y]); homes.push({ at: 0, things: [{ m, x: X, y: Y, th, s: far, sy: high / far, gy: topY(low), o: 0.97 }] }); return true;
    } return false;
  };
  /** The same from the lane beside a house. */
  const beside = (h: Thing, side: number): boolean => { const f: Pt = [Math.sin(h.th), Math.cos(h.th)], by = (PLAN[h.m][0] * h.s) / 2 + 0.03; return down(h.x + f[1] * by * side, h.y - f[0] * by * side, f); };
  // from the streets themselves
  let ways = 0; for (const b of t.blocks) for (const [u, v] of [[0, 0.5], [0, -0.5], [0.5, 0], [-0.5, 0], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) { const [x, y] = toMap(t, (b.i + u) * BW, (b.j + v) * BD), f = fall(x, y); if (ways < 3 && f && off(t, x + f[0] * 0.5, y + f[1] * 0.5) > 0.2 && down(x, y, f, 1.1)) ways++; }
  let count = 0; for (const { x, y } of seeds) {
    if (count >= want) break; const late = clamp(count / want, 0, 1), kind = () => (tall.length && r() < 0.1 + late * 0.4 ? any(tall) : any(plain)), first = put(kind(), 0.94 + r() * 0.08, x, y); if (!first) continue; count++; const line = [first]; let long = 1 + Math.floor(r() * 5);
    for (const side of [1, -1]) for (let q: Thing = first, k = 0; k < 3 && long > 0 && count < want; k++, long--) { const m = kind(), s = 0.94 + r() * 0.08, by = (PLAN[q.m][0] * q.s + PLAN[m][0] * s) / 2 + 0.05, a = Math.cos(q.th) * side, b = -Math.sin(q.th) * side, e = put(m, s, q.x + a * by, q.y + b * by) ?? put(m, s, q.x + a * (by + 0.14), q.y + b * (by + 0.14)); if (!e) break; count++; if (side > 0) line.push(e); else line.unshift(e); q = e; }
    if (line.length > 1 || r() < 0.4) { const i = Math.floor(r() * line.length); void (beside(line[i], 1) || beside(line[line.length - 1], 1) || beside(line[0], -1)); }
  }
  // the first of them are there from the beginning, the last when the place is a city; by then the oldest have made way for taller ones
  homes.forEach((h, i) => { h.at = i < 10 ? 0 : 0.08 + 0.9 * ((i - 10) / Math.max(1, homes.length - 10)); const [q] = h.things; if (tall.length && i < homes.length * 0.55 && plain.includes(q.m)) later.push({ at: 0.58 + r() * 0.4, things: dress(any(tall), q.x, q.y, q.th, 1) }); });
  return { homes: [...homes, ...later], squares };
}

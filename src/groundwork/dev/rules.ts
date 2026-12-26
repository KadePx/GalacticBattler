// Counts everything on a land that stands where it should not. Works on the land file itself, so it sees
// exactly what the page draws, and shares nothing with the planner's own idea of what fits.
import { drawn, softLakes, waterField, WS } from '../maps';
import { BAY, clamp, ground, H, setField, W } from '../paper';
import type { House, Line, Plan, Pt, Rail, Road } from '../types';

const hyp = Math.hypot;
/** Width, depth and middle of the models themselves, a little smaller than the ground plans they are built on. */
const SIZE: Record<string, [w: number, d: number, ox: number, oz: number]> = { cottage: [0.66, 0.5, 0, 0], ell: [0.74, 0.66, 0, 0.06], town: [0.64, 0.54, 0, 0], gable: [0.46, 0.64, 0, 0], row: [1.5, 0.52, 0, 0], flatroof: [0.62, 0.68, 0, 0.08], veranda: [0.82, 0.72, 0, 0], church: [1.38, 0.54, 0.16, 0], hall: [1.38, 0.86, 0, 0.035], works: [2.36, 1.12, 0.25, 0], station: [2.86, 1.28, 0, -0.02], barn: [1, 0.5, 0.12, 0], mill: [0.6, 0.6, 0, 0], light: [0.7, 0.4, 0.17, 0], pit: [1.5, 1.3, -0.33, -0.27] };
const DEEP = 0.85; // a line this far below the ground runs in a tunnel
const CROWN = { leaf: 0.74, fir: 0.62, palm: 0.7, flat: 0.86, bush: 0.42, reed: 0.3 };

/** Things by the patch of land they are in, to find what is near a place. */
class Near<T> { private m = new Map<number, T[]>(); private key = (x: number, y: number) => Math.floor(y / 4) * 4096 + Math.floor(x / 4); add(x: number, y: number, v: T) { const k = this.key(x, y); const l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]); } at(x: number, y: number): T[] { const o: T[] = []; for (let a = -4; a <= 4; a += 4) for (let b = -4; b <= 4; b += 4) o.push(...(this.m.get(this.key(x + a, y + b)) ?? [])); return o; } }
/** How far a point is from one stretch of a line, and where on it the nearest point lies. */
const off = (x: number, y: number, a: Pt, b: Pt): [far: number, t: number] => { const vx = b[0] - a[0], vy = b[1] - a[1], t = clamp(((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1), 0, 1); return [hyp(x - a[0] - vx * t, y - a[1] - vy * t), t]; };
const high = (p: Line, i: number, t: number) => p.y![i - 1] * (1 - t) + p.y![i] * t;

export function rules(p: Plan): { facts: string; faults: Record<string, string[]> } {
  setField(p.maps.field); const water = waterField(drawn(p.maps.rivers), softLakes(p.maps.lake)), wet = (x: number, y: number) => water[clamp(Math.round((y + 0.5) * WS - 0.5), 0, H * WS - 1) * W * WS + clamp(Math.round((x + 0.5) * WS - 0.5), 0, W * WS - 1)];
  const faults: Record<string, string[]> = {}, say = (k: string, x: number, y: number, more = '') => { (faults[k] ??= []).push(`${x.toFixed(1)},${y.toFixed(1)}${more ? ' ' + more : ''}`); };
  const track = new Near<[Rail, number]>(); for (const r of p.rails) for (let i = 1; i < r.length; i++) track.add(r[i][0], r[i][1], [r, i]); const toTrack = (x: number, y: number) => track.at(x, y).reduce((m, [r, i]) => (ground(x, y) - r.y[i] > DEEP ? m : Math.min(m, off(x, y, r[i - 1], r[i])[0])), 9);
  // roads: across the rails on the level or under an arch, never along them, and over water only on a bridge
  let level = 0, under = 0;
  for (const w of p.roads) {
    const X: number[] = []; for (let j = 1; j < w.length; j++) { const a = w[j - 1], b = w[j]; for (const [r, i] of track.at(a[0], a[1])) { const c = r[i - 1], d = r[i], ax = b[0] - a[0], ay = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], q = ax * sy - ay * sx; if (Math.abs(q) < 1e-9) continue; const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / q, v = ((c[0] - a[0]) * ay - (c[1] - a[1]) * ax) / q; if (t < 0 || t > 1 || v < 0 || v > 1) continue;
      const up = high(r, i, v) - high(w, j, t), s = r.len[i - 1] + v * (r.len[i] - r.len[i - 1]), mid = Math.abs((((s % BAY) + BAY) % BAY) - BAY / 2), square = Math.asin(Math.min(1, Math.abs(q) / (hyp(ax, ay) * hyp(sx, sy)))) * 57.3; if (up < -DEEP) continue; X.push(w.len[j]); if (Math.abs(up) < 0.07 && square > 50) level++; else if (up > 0.4 && mid < 0.25 && square > 50) under++; else say('bad road-rail crossing', a[0] + ax * t, a[1] + ay * t, `rail ${up.toFixed(2)} above road, angle ${square.toFixed(0)}`); } }
    let run = 0; w.forEach((q, j) => { if (toTrack(q[0], q[1]) < 0.45 && !X.some((l) => Math.abs(l - w.len[j]) < 0.95)) { if (!run++) say('road lies along a track', q[0], q[1]); } else run = 0; });
    run = 0; w.forEach((q, j) => { if (wet(q[0], q[1]) < -0.06 && w.gone[j] === 9 && !w.bridges.some((b) => Math.abs(b.s - w.len[j]) < b.half)) { if (!run++) say('road on water without a bridge', q[0], q[1]); } else run = 0; });
  }
  // buildings: on dry, level ground of their own, off tracks and roads
  const box = (h: House): Pt[] | null => { const z = SIZE[h.m]; if (!z) return null; const c = Math.cos(h.th), s = Math.sin(h.th), o: Pt[] = []; for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 1) { const lx = (z[2] + (a * z[0]) / 2) * h.s, lz = (z[3] + (b * z[1]) / 2) * h.s; o.push([h.x + c * lx + s * lz, h.y - s * lx + c * lz]); } return o; };
  const inside = (h: House, x: number, y: number, by = 0.03) => { const z = SIZE[h.m], c = Math.cos(h.th), s = Math.sin(h.th), dx = x - h.x, dy = y - h.y; return Math.abs((c * dx - s * dy) / h.s - z[2]) < z[0] / 2 - by && Math.abs((s * dx + c * dy) / h.s - z[3]) < z[1] / 2 - by; };
  const road = new Near<[Road, number]>(); for (const w of p.roads) for (let i = 1; i < w.length; i++) if (w.gone[i] === 9 && w.gone[i - 1] === 9) road.add(w[i][0], w[i][1], [w, i]);
  const stand = p.houses.filter((h) => h.gone > 1), built = new Near<[House, Pt[]]>(), all: [House, Pt[]][] = [];
  for (const h of stand) {
    const P = box(h); if (!P) continue; all.push([h, P]); const g = ground(h.x, h.y); if (P.some((q) => wet(...q) < 0.05)) say('building in water', h.x, h.y, h.m); if (h.m !== 'station' && P.some((q) => toTrack(...q) < 0.3)) say('building on a track', h.x, h.y, h.m); if (P.some((q) => ground(...q) < g - 0.05)) say('building over an edge', h.x, h.y, h.m);
    const r = Math.min(...P.map((q) => road.at(...q).reduce((m, [w, i]) => Math.min(m, off(q[0], q[1], w[i - 1], w[i])[0]), 9))); if (h.m === 'station' ? road.at(h.x, h.y).some(([w, i]) => inside(h, w[i][0], w[i][1], 0.2)) : r < 0.12 && !(h.m === 'works' && p.roads.some((w) => [w[0], w[w.length - 1]].some((e) => hyp(e[0] - h.x, e[1] - h.y) < 1.6)))) say('building on a road', h.x, h.y, h.m); // a road does lead right up to a station and a works
    for (const [b, Q] of built.at(h.x, h.y)) if (P.some((q) => inside(b, ...q)) || Q.some((q) => inside(h, ...q))) say('building in a building', h.x, h.y, h.m + '/' + b.m); built.add(h.x, h.y, [h, P]);
  }
  for (const t of p.towns) { let d = 9, up = 9; for (const [r, i] of track.at(t.stn.x, t.stn.y)) { const [e, f] = off(t.stn.x, t.stn.y, r[i - 1], r[i]); if (e < d) { d = e; up = high(r, i, f) - ground(t.stn.x, t.stn.y); } } if (up > 0.22 || d > 1.2) say('station away from its track', t.stn.x, t.stn.y, `rail ${up.toFixed(2)} up, ${d.toFixed(2)} away`); if (t.blocks.length < 4) say('town with hardly any streets', t.cx, t.cy, t.blocks.length + ' blocks'); if (!p.roads.some((w) => !w.late && [w[0], w[w.length - 1]].some((e) => hyp(e[0] - t.cx, e[1] - t.cy) < t.reach + 4))) say('town without an old road', t.cx, t.cy); }
  // trees: a crown may touch a wall or hang over the edge of a road, no more
  let trees = 0; for (const g of p.woods.groves) for (let i = 0; i < g.x.length; i++) { trees++; if (g.gone[i] < 1) continue; const x = g.x[i], y = g.y[i], r = CROWN[g.kind] * g.s[i] * 0.55; if (built.at(x, y).some(([h]) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => inside(h, x + a, y + b)))) say('crown in a building', x, y); if (road.at(x, y).some(([w, k]) => off(x, y, w[k - 1], w[k])[0] < 0.12 + r * 0.8)) say('crown over a road', x, y); if (toTrack(x, y) < 0.26 + r * 1.4) say('crown over a track', x, y); }
  const n = (m: string) => stand.filter((h) => h.m === m).length, km = (l: Line[]) => Math.round(l.reduce((s, q) => s + q.total, 0));
  return { faults, facts: `${p.towns.length} towns of ${p.towns.map((t) => t.blocks.length).join(' ')} blocks, ${p.towns.filter((t) => t.bay).length} harbours; ${km(p.rails)} km of rails, ${km(p.roads)} km of roads, ${level} level crossings, ${under} roads under arches, ${p.roads.reduce((s, w) => s + w.bridges.length, 0)} bridges; ${p.houses.length} buildings (${n('works')} works, ${n('pit')} pits, ${n('mill')} mills, ${n('light')} lighthouses), ${p.fields.filter((f) => f.kind < 5).length} fields, ${trees} trees` };
}

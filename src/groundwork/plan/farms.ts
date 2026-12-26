// Farmland round the towns, and the mines at the ends of their lines.
import type { Mine } from '../land/survey';
import { clamp, fieldAt, hypot, lerp, ss, topY, wx, wz } from '../paper';
import type { Field, House, Pt } from '../types';
import { put, wayIn, type Wish } from './build';
import { clim, wet } from './ground';
import { ends } from './rails';
import { cell, FIELDS, house, mark, pickOf, PLANTED, sheet, SMOKE, strip, when, type Rand, type Site } from './stand';

/** A farm: its corners in the bent grid, and what it grows. */
interface Farm { a: number; b: number; x: number; y: number; crops: string[]; kinds: number[]; dir: number }
/** Farmland round a town: a patchwork that bends with the land, farm by farm, with hedges between the farms. */
export function farms(t: Site, r: Rand): void {
  const { st, k1, k2 } = t, fr = (t.kind === 'dry' ? 14 : t.kind === 'cold' ? 16 : 21) + t.deg, ang = t.rot + 0.3 + r() * 0.5, fc = Math.cos(ang), fs = Math.sin(ang), fw = (u: number, v: number): Pt => { const a = u + 1.5 * Math.sin(v * 0.15 + k2) + 0.35 * Math.sin(v * 0.5 + k1), b = v + 1.4 * Math.sin(u * 0.16 + k1) + 0.35 * Math.sin(u * 0.46 + k2); return [t.cx + a * fc - b * fs, t.cy + a * fs + b * fc]; }, rect: [a: number, b: number, x: number, y: number, F: Farm][] = [], later: [x: number, y: number, r: number, t: number][] = [], green = t.kind === 'cold' ? ['#5f8f6a', '#6f9a6e'] : t.kind === 'dry' ? ['#8b9d50', '#9aa85a'] : ['#4f9152', '#5f9f55', '#6da858'];
  const split = (a: number, b: number, x: number, y: number, F?: Farm): void => { const w = x - a, h = y - b, m = Math.max(w, h); if (!F && m < 9.5) { const base = pickOf(r, st.f), other = pickOf(r, st.f); F = { a, b, x, y, crops: [base, base, other, pickOf(r, st.f)], kinds: [Math.floor(r() * 3), Math.floor(r() * 2), 3], dir: r() < 0.5 ? 0 : Math.PI / 2 }; } if (m > 3.9 || (m > 2.5 && r() < 0.55)) { const q = 0.36 + r() * 0.28; if (w > h) { split(a, b, a + w * q, y, F); split(a + w * q, b, x, y, F); } else { split(a, b, x, b + h * q, F); split(a, b + h * q, x, y, F); } } else rect.push([a, b, x, y, F!]); }; split(-31, -31, 31, 31);
  for (const [a, b, x, y, F] of rect) {
    const e = 0.075, cx = (a + x) / 2, cy = (b + y) / 2, d = hypot(cx, cy); if (r() > ss(fr, fr * 0.62, d) * 0.95) continue; const [mx, my] = fw(cx, cy), S = sheet(mx, my), B0 = cell(clim, mx, my); if (S < 0 || [0, 1, 2, 13, 17].includes(B0) || fieldAt(mx, my) < 0.3) continue;
    const q = ([[a + e, b + e], [x - e, b + e], [x - e, y - e], [a + e, y - e]] as Pt[]).map((p) => fw(...p)) as Field['q'], test = [...q]; for (const f of [0, 0.25, 0.5, 0.75, 1]) for (const g of [0, 0.25, 0.5, 0.75, 1]) test.push(fw(lerp(a + e, x - e, f), lerp(b + e, y - e, g))); if (!test.every((p) => sheet(...p) === S && wet(...p) > 0.3)) continue;
    const w = Math.min(...test.map((p) => when(...p))); if (w === 0) continue; const early = d < 9.5 ? r() < 0.78 : d < 15 && r() < 0.5, at = early ? 0 : 0.08 + 0.72 * clamp((d - 6) / fr, 0, 1) * (0.7 + 0.3 * r()); if (w < 9 && !early) continue; const gone = w < 9 ? Math.max(0.02, w - 0.03) : 9;
    const col = pickOf(r, F.crops), kind = ['#62c2a8', '#5fb7a6'].includes(col) ? 4 : col === '#a98fc0' ? 2 : pickOf(r, F.kinds), yard = gone > 1 && r() < 0.075;
    if (yard) { // a farmstead instead of a crop
      const th = -ang + (r() < 0.5 ? 0 : Math.PI / 2); put(t.kind === 'dry' ? 'flatroof' : t.kind === 'hot' ? 'veranda' : 'ell', ...fw(cx - 0.45, cy), th, { w: pickOf(r, st.w), r: pickOf(r, st.r), at, o: 0.2 + r() * 0.8 }); if (t.kind !== 'hot') put('barn', ...fw(cx + 0.55, cy + 0.2), th + 1.57, { at, o: 0.6 }); for (let n = 0; n < 5; n++) { const [X, Y] = fw(lerp(a, x, r()), r() < 0.5 ? b + 0.2 : y - 0.2); PLANTED.push({ k: 'leaf', x: X, y: Y, s: 0.36 + r() * 0.24, from: at, b: B0 }); }
    } else if (FIELDS.push({ q, y: topY(S), h: 0.075, c: col, kind, at, gone, dir: ang + F.dir }) && kind === 3 && (x - a) * (y - b) > 3) { const f = FIELDS[FIELDS.length - 1]; f.c = t.kind === 'cold' ? '#a9c27c' : '#9fcb68'; const n = 3 + Math.floor(r() * 5), sx = lerp(a, x, 0.5), sy = lerp(b, y, 0.5); for (let i = 0; i < n; i++) house('sheep', ...fw(clamp(sx + (r() - 0.5) * 1.6, a + 0.3, x - 0.3), clamp(sy + (r() - 0.5) * 1.6, b + 0.3, y - 0.3)), r() * 6.28, { gy: topY(S) + 0.075, s: 1.05 + r() * 0.3, at, gone, o: 0.72 + r() * 0.28 }); }
    for (const [on, p, z] of ([[a === F.a, [a, b], [a, y]], [b === F.b, [a, b], [x, b]], [x === F.x && r() < 0.3, [x, b], [x, y]], [y === F.y && r() < 0.3, [a, y], [x, y]], [a !== F.a && r() < 0.18, [a, b], [a, y]]] as [boolean, Pt, Pt][])) if (on && r() < 0.86) for (let k = 0, n = Math.max(1, Math.round(hypot(z[0] - p[0], z[1] - p[1]) / 1.1)); k < n; k++) { const A = fw(lerp(p[0], z[0], (k + 0.04) / n), lerp(p[1], z[1], (k + 0.04) / n)), B = fw(lerp(p[0], z[0], (k + 0.96) / n), lerp(p[1], z[1], (k + 0.96) / n)); if ([A, B].some((c) => sheet(...c) !== S || wet(...c) < 0.3 || when(...c) < 9)) continue; if (r() < 0.16) { PLANTED.push({ k: 'leaf', x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2, s: 0.34 + r() * 0.24, from: at, gone, b: B0, tight: 1 }); if (r() < 0.6) continue; } strip(A, B, 0.055, 0.15 + r() * 0.03, topY(S), pickOf(r, green), at, gone); }
    for (let u = a + 0.4; u < x; u += 0.8) for (let v = b + 0.4; v < y; v += 0.8) later.push([...fw(u, v), 0.62, at]);
  }
  for (const m of later) mark(...m);
  // a mill or two, older than the railway
  if (t.kind !== 'hot') for (let n = 0, g = 0; g < 160 && n < 1 + (t.kind === 'mild' ? 1 : 0); g++) { const a = r() * 6.283, d = 6 + r() * 11, x = t.cx + Math.cos(a) * d, y = t.cy + Math.sin(a) * d; if ([-0.9, -0.45, 0, 0.45, 0.9].some((p) => [-0.9, -0.45, 0, 0.45, 0.9].some((q) => when(x + p, y + q) < 9))) continue; if (put('mill', x, y, r() * 1.2 - 0.6, { s: 1.35, w: '#fbf3e4', r: pickOf(r, st.r), o: 0.075, off: 0.5 })) { mark(x, y, 1.1); n++; } }
}

const HEAP: Record<string, string> = { coal: '#3a3548', iron: '#a8452f', copper: '#dd7a43', limestone: '#f5f0e2', nitrates: '#f0dc82', bauxite: '#d2603f', oil: '#33294d' };
/** Somewhere a road should lead: from when, what it is, and the ways to walk up to it. */
export interface Reach { x: number; y: number; at: number; name: string; pts: Pt[][] }
/** Where the miners live. */
export const HUTS: House[] = [];
/** A mine: the winding tower at the end of the line, spoil heaps, and a row of cottages. Returns where a road can reach it. */
export function dig(m: Mine, k: number, r: Rand): Reach | null {
  const E = ends.find(([p, e]) => { const q = e ? p[p.length - 1] : p[0]; return hypot(q[0] - m.x, q[1] - m.y) < 1.7; }), Z = E ? (E[1] ? E[0][E[0].length - 1] : E[0][0]) : [m.x, m.y], [ux, uy] = E?.[2] ?? [Math.cos(k * 1.3), Math.sin(k * 1.3)], at = 0.3 + (k % 7) * 0.08, side = Math.atan2(-uy, ux), spot = (a: number, b: number): Pt => [Z[0] + a * ux - b * uy, Z[1] + a * uy + b * ux], add = (n: string, a: number, b: number, th: number, o: Wish) => put(n, ...spot(a, b), th, { ...o, at: at + (o.at ?? 0) }); // u points on past the end of the track
  let pit: House | null = null; for (const [a, b, th] of [[1.3, 0, Math.atan2(uy, -ux)], [0.4, 1.5, side], [0.4, -1.5, side + Math.PI], [-1.2, 1.6, side], [-1.2, -1.6, side + Math.PI], [2.2, 0.8, side]]) { pit = add('pit', a, b, th, { s: 1.15, o: 0.16, off: 0.36 }); if (pit) break; }
  for (const [a, b, s, d] of [[-1.1, 1.5, 0.72, 0.05], [-0.9, -1.45, 0.6, 0.08], [-2.9, 1.35, 0.55, 0.12]]) add('heap', a, b, b > 0 ? side : side + Math.PI, { at: d, s, w: HEAP[m.k] ?? '#8d8296', o: 0.2 + d * 3 });
  for (let i = 0; i < 6; i++) { const h = add('cottage', -2.9 + i * 0.8, -2.55, side + Math.PI, { at: 0.04 + i * 0.01, w: r() < 0.5 ? '#f1e3cd' : '#e6c9a8', r: '#4a4560', s: 0.86, o: 0.4 + r() * 0.6 }); if (h) HUTS.push(h); }
  if (!pit) return null; const c = Math.cos(pit.th), s = Math.sin(pit.th), lx = -0.98 * 1.15, lz = -0.02; SMOKE.push({ x: wx(pit.x) + c * lx + s * lz, z: wz(pit.y) - s * lx + c * lz, gy: pit.gy, up: 0.9, at, small: 1 }); mark(pit.x, pit.y, 1.4, at);
  return { x: pit.x, y: pit.y, at, name: 'mine ' + k, pts: wayIn(pit.x, pit.y) };
}

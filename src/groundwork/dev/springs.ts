// Looks for water in the hills above every town, and for the course on which it runs down there by itself: an
// aqueduct falls all the way, a little with every kilometre, so it can only begin where a hillside is high enough,
// and it has to keep out of deep valleys. Worked out once, when the board of a land is made, and written down there.
import { type Pin, straights, swing } from '../game/bends';
import type { More } from '../game/early';
import type { Spring } from '../game/net';
import { Ground } from '../game/plots';
import { setWater, sheet, wet } from '../game/terrain';
import { FALL, HEAD } from '../game/water';
import { fieldAt, ground, H, hypot, topY, toPlan, W, BD, BW } from '../paper';
import type { Pt, Town } from '../types';

/** The shortest and the longest course worth building, in kilometres; how high above the ground the water may run; how close to it. */
const SHORT = 13, LONG = 78, HIGH = 2.4, LOW = 0.1;
const round = (x: number): number => Math.round(x * 100) / 100;

/** How far a point is from the nearest street of a town, in the town's own measure; below zero among the houses. */
const outside = (t: Town, x: number, y: number): number => { const [u, v] = toPlan(t, x, y); let d = 1e9; for (const b of t.blocks) d = Math.min(d, Math.max(Math.abs(u - b.i * BW) - BW / 2, Math.abs(v - b.j * BD) - BD / 2)); return d; };

export function springs(more: More): { list: (Spring | null)[]; say: string } {
  setWater(more.water); const g = new Ground(more.busy), towns = more.lots.towns, note: string[] = [], step = new Float64Array(W * H), way = new Float64Array(W * H), from = new Int32Array(W * H);
  /** What a kilometre costs with the water so high above the ground there: tall arches are dear, and so are houses in the way. 1e9: not there. */
  const price = (x: number, y: number, up: number): number => {
    if (x < 4 || y < 4 || x > W - 5 || y > H - 5 || up > HIGH || up < LOW) return 1e9; const f = fieldAt(x, y); let c = 1 + 0.45 * up * up; if (f < 0.02) c += 5; else if (wet(x, y) < 0) c += 1.2; for (const [a, b] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) { const w = g.what(x + a, y + b); if (w === 1) return 1e9; if (w === 3) c += 0.5; else if (w === 2) c += 0.12; } return c;
  };
  const list = towns.map((t, n): Spring | null => {
    if (!t) return null; const h0 = topY(t.level), at = (s: number) => h0 + HEAD + FALL * s, halt = more.board.places[n].halt, ends: Pt[] = [];
    // where the water may come in: just outside the streets, on open ground as high as the town, clear of the trains and the beach
    for (let a = 0; a < 36; a++) for (let d = 1; d < 40; d += 0.4) { const x = t.cx + Math.cos(a * 0.17453) * d, y = t.cy + Math.sin(a * 0.17453) * d, o = outside(t, x, y); if (o < 0.95) continue; if (o > 2.6) break; const l = sheet(x, y); let ok = Math.abs(l - t.level) < 3 && l > 0 && wet(x, y) > 0.8 && (!halt || hypot(halt.x - x, halt.y - y) > 3.4); for (let k = 0; k < 12 && ok; k++) { const X = x + Math.cos(k * 0.5236) * 0.8, Y = y + Math.sin(k * 0.5236) * 0.8, w = g.what(X, Y); ok = w !== 1 && w !== 3 && sheet(X, Y) === l; } if (ok) { ends.push([x, y]); break; } }
    if (!ends.length) { note.push(`${n}: no room`); return null; }
    step.fill(1e9); way.fill(0); from.fill(-1); const Q: number[][] = [], put = (c: number, v: number) => { (Q[Math.floor(v * 4)] ??= []).push(c); }, first = new Map<number, Pt>();
    for (const e of ends) { const c = Math.round(e[1]) * W + Math.round(e[0]); if (first.has(c)) continue; first.set(c, e); step[c] = 0; put(c, 0); }
    let end = -1; for (let q = 0; q < Q.length && end < 0; q++) for (let i = 0; i < (Q[q]?.length ?? 0) && end < 0; i++) {
      const c = Q[q][i], v = step[c], s = way[c], x = c % W, y = (c / W) | 0; if (Math.floor(v * 4) !== q) continue;
      for (let j = -1; j <= 1 && end < 0; j++) for (let k = -1; k <= 1; k++) {
        if (!j && !k) continue; const X = x + k, Y = y + j, o = Y * W + X; if (X < 5 || Y < 5 || X > W - 6 || Y > H - 6) continue; const l = Math.sqrt(k * k + j * j), S = s + l, up = at(S) - ground(X, Y); if (S > LONG) continue;
        if (up < LOW + 0.05) { // a hillside. Is there more of it behind, and is it dry land that nobody has built on?
          if (S < SHORT || fieldAt(X, Y) < 0 || wet(X, Y) < 0.5 || !g.free(X, Y)) continue; let more1 = 0; for (let b = -7; b <= 7; b++) for (let a = -7; a <= 7; a++) if (a * a + b * b < 50 && ground(X + a, Y + b) > at(S) - 0.1) more1++; if (more1 < 45) continue; from[o] = c; way[o] = S; end = o; break;
        }
        const b0 = c === end || from[c] >= 0 ? [x, y] : first.get(c)!; if (at(S - l / 2) - ground((b0[0] + X) / 2, (b0[1] + Y) / 2) < LOW || at(S - l * 0.25) - ground(b0[0] * 0.25 + X * 0.75, b0[1] * 0.25 + Y * 0.75) < LOW || at(S - l * 0.75) - ground(b0[0] * 0.75 + X * 0.25, b0[1] * 0.75 + Y * 0.25) < LOW) continue; // no crest between the two
        const p = price(X, Y, up); if (p >= 1e9) continue; const V = v + p * l; if (V < step[o] - 1e-6) { step[o] = V; way[o] = S; from[o] = c; put(o, V); }
      }
    }
    if (end < 0) { note.push(`${n}: no hill`); return null; }
    const cells: number[] = []; for (let c = end; c >= 0; c = from[c]) cells.push(c); cells.reverse(); const pins: Pin[] = cells.map((c, i) => ({ p: i ? [c % W, (c / W) | 0] : first.get(c)!, fast: i === 0 || i === cells.length - 1 })), S = new Map(pins.map((q, i) => [q.p, way[cells[i]]]));
    const toll = (a: Pt, b: Pt): number => { const l = hypot(b[0] - a[0], b[1] - a[1]), m = Math.ceil(l / 0.45), s0 = S.get(a) ?? 0, s1 = S.get(b) ?? 0; let c = 0; for (let i = 1; i < m; i++) { const f = i / m, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, s = s0 + (s1 - s0) * f, up = at(s) - ground(x, y); if (s1 >= way[end] - 1.5 && f > 0.6 && up < LOW + 0.05) continue; const p = price(x, y, Math.max(up, s < 1.4 ? LOW : -1)); if (p >= 1e9) return 1e9; c += (p * l) / m; } return c; };
    const held = straights(pins, toll), run: number[] = [0]; for (let i = 1; i < held.length; i++) run.push(run[i - 1] + hypot(held[i].p[0] - held[i - 1].p[0], held[i].p[1] - held[i - 1].p[1]));
    /** How far from the town a point of the unbent line lies. */
    const far = new Map<Pt, number>(), along = (p: Pt): number => { let s = far.get(p); if (s !== undefined) return s; let d = 1e9; s = 0; for (let i = 1; i < held.length; i++) { const a = held[i - 1].p, b = held[i].p, l = run[i] - run[i - 1] || 1, f = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l))), e = hypot(a[0] + (b[0] - a[0]) * f - p[0], a[1] + (b[1] - a[1]) * f - p[1]); if (e < d) { d = e; s = run[i - 1] + l * f; } } far.set(p, s); return s; }, end1 = run[run.length - 1];
    const bent = swing(held, (x, y, p) => { const s = along(p), up = at(s) - ground(x, y); return g.what(x, y) !== 1 && up < HIGH + 0.1 && (up > LOW + 0.03 || s > end1 - 1.2) && (fieldAt(x, y) > 0.02 || fieldAt(...p) < 0.02); }), pts: Pt[] = bent.filter((_, i) => i % 2 === 0 || i === bent.length - 1).map(([x, y]): Pt => [round(x), round(y)]); { let s = 0; cut: for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = hypot(b[0] - a[0], b[1] - a[1]), m = Math.ceil(l / 0.2); for (let k = 1; k <= m; k++) { const x = a[0] + ((b[0] - a[0]) * k) / m, y = a[1] + ((b[1] - a[1]) * k) / m; if (s + (l * k) / m > 4 && at(s + (l * k) / m) - ground(x, y) < 0.12) { pts.length = i; pts.push([round(x), round(y)]); break cut; } } s += l; } } // the spring is where the course first comes to the ground
    let km = 0; for (let i = 1; i < pts.length; i++) km += hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    // how it came out: how high the arches get, and whether the ground sticks out of the water anywhere
    let top = 0, dip = 0, where = 0, s = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = hypot(b[0] - a[0], b[1] - a[1]), m = Math.ceil(l / 0.3); for (let k = 1; k <= m; k++) { const x = a[0] + ((b[0] - a[0]) * k) / m, y = a[1] + ((b[1] - a[1]) * k) / m, up = at(s + (l * k) / m) - ground(x, y); top = Math.max(top, up); if (up < dip) { dip = up; where = s + (l * k) / m; } } s += l; }
    note.push(`${n}: ${Math.round(km)} km, up to ${top.toFixed(1)}${dip < -0.05 ? `, under ground by ${(-dip).toFixed(2)} at ${where.toFixed(1)} of ${s.toFixed(1)}` : ''}`); pts.reverse(); return { km: Math.max(1, Math.round(km)), x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], pts };
  });
  return { list, say: note.join(' | ') };
}

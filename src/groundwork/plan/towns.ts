// Towns: where each one has room beside its railway, and how its streets, square, station, houses and works lie.
import { BD, BW, fieldAt, ground, hypot, lerp, sheetOf, spotOn, topY, wx, wz } from '../paper';
import type { Block, House, Kind, Pt } from '../types';
import { put, room, type Wish } from './build';
import { type Flat, land, shore, wet } from './ground';
import { LINES, RAIL, rails, track, type Track } from './rails';
import { cell, claim, footprint, house, mark, pickOf, PLAN, PLANTED, setTowns, sheet, SMOKE, strip, STYLE, towns, when, type Rand, type Site } from './stand';

/** Picks the side of the railway with room for each town, before the land is cut. Returns the places that need level ground. */
export function sites(): Flat[] {
  setTowns(land.towns.map((t, k) => {
    const me = t.x + ',' + t.y, out = LINES.filter((c) => c.a === me || c.b === me).map((c) => (c.a === me ? c.q : [...c.q].reverse())); let a = 0, b = 0; for (const c of out) { const q = c[Math.min(c.length - 1, 12)], g = 2 * Math.atan2(q[1] - t.y, q[0] - t.x); a += Math.cos(g); b += Math.sin(g); }
    const rot = Math.atan2(b, a) / 2, c = Math.cos(rot), s = Math.sin(rot), n: Record<Kind, number> = { cold: 0, mild: 0, dry: 0, hot: 0 }; let best: { sc: number; cx: number; cy: number; side: number; al: number; off: number } | null = null;
    for (let y = -9; y <= 9; y += 3) for (let x = -9; x <= 9; x += 3) { const q = cell(land.bio, t.x + x, t.y + y); if (q && q !== 18) n[q < 5 || q === 9 || q === 17 ? 'cold' : q < 9 ? 'mild' : q === 10 || q === 13 || q === 12 ? 'dry' : 'hot']++; }
    for (const side of [1, -1]) for (const al of [0, -3, 3]) for (const off of [6.2, 7.6]) {
      const cx = t.x + c * al - s * off * side, cy = t.y + s * al + c * off * side, h0 = cell(land.hM, cx, cy); let sc = -Math.abs(al) * 0.02 - off * 0.02;
      for (let r = 1.5; r <= 9; r += 2.5) for (let q = 0; q < 10; q++) { const x = cx + Math.cos(q * 0.628) * r, y = cy + Math.sin(q * 0.628) * r, h = cell(land.hM, x, y); sc += (h < 0 || cell(land.bio, x, y) === 18 ? -1.3 : 1 - Math.min(1, Math.abs(h - h0) / 110)) * (r < 6 ? 1 : 0.5); }
      for (const { q: p } of LINES) for (let i = 0; i < p.length; i += 2) { const d = hypot(p[i][0] - cx, p[i][1] - cy); if (d < 8) sc -= d < 5 ? 1 : 0.35; }
      if (h0 >= 0 && (!best || sc > best.sc)) best = { sc, cx, cy, side, al, off };
    }
    const kind = (Object.keys(n) as Kind[]).sort((p, q) => n[q] - n[p])[0]; return { x: t.x, y: t.y, k, deg: out.length, rot, kind, st: STYLE[kind], ...best! } as Partial<Site> as Site; // the rest follows in settle()
  }));
  return [...towns.map((t) => ({ x: lerp(t.x, t.cx, 0.72), y: lerp(t.y, t.cy, 0.72), r: 7.5 + Math.min(3, t.deg) * 1.1 })), ...land.mines.map((m) => ({ x: m.x, y: m.y, r: 2.6, firm: true })), ...towns.filter((t) => t.deg === 1).map((t) => ({ x: t.x, y: t.y, r: 2.6, firm: true }))];
}
/** Lays a town's streets over the map, in slightly wavy rows round its middle: t.to goes from its own measure to the map, t.from back. */
function streets(t: Site): void {
  const c = Math.cos(t.rot), s = Math.sin(t.rot), k1 = (t.k1 = t.k * 1.7), k2 = (t.k2 = t.k * 2.3); t.level = sheet(t.cx, t.cy);
  t.to = (u, v) => { const a = u + 0.55 * Math.sin(v * 0.4 + k1), b = v + 0.5 * Math.sin(u * 0.36 + k2); return [t.cx + a * c - b * s, t.cy + a * s + b * c]; };
  t.from = (x, y) => { const dx = x - t.cx, dy = y - t.cy, a = dx * c + dy * s, b = dy * c - dx * s; let u = a, v = b; for (let i = 0; i < 4; i++) { const n = a - 0.55 * Math.sin(v * 0.4 + k1); v = b - 0.5 * Math.sin(u * 0.36 + k2); u = n; } return [u, v]; };
}
/** Where a block fits: level, dry and clear of the railway. uneven: how much chance has a say in which are nearest. */
function lots(t: Site, uneven: () => number): Cand[] {
  const good = (u: number, v: number) => { const [x, y] = t.to(u, v), f = fieldAt(x, y); return f > 0.3 && sheetOf(f) === t.level && wet(x, y) > 0.5 && track(x, y) > 0.8; }, G = [-0.57, -0.28, 0, 0.28, 0.57], E = [-0.6, -0.3, 0, 0.3, 0.6];
  const out: Cand[] = []; for (let j = -7; j <= 7; j++) for (let i = -6; i <= 6; i++) if (G.every((a) => E.every((b) => good((i + a) * BW, (j + b) * BD)))) out.push([hypot(i * BW, j * BD) + uneven() + (i || j ? 0 : -3), i, j]); return out.sort((a, b) => a[0] - b[0]);
}
type Cand = [far: number, i: number, j: number];
/** Up to that many blocks, the nearest first, each beside one that is there already. */
function join(cand: Cand[], want: number): Block[] {
  const has = new Set<string>(), out: Block[] = [], next = (i: number, j: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => has.has(i + a + ',' + (j + b)));
  for (let again = true; again && out.length < want; ) { again = false; for (const q of cand) { const k = q[1] + ',' + q[2]; if (has.has(k) || (out.length && !next(q[1], q[2]))) continue; has.add(k); out.push({ i: q[1], j: q[2], t: 0 }); again = true; break; } } return out;
}
/** A town that ended up in the bend of a river or on a narrow shore looks along its own railway for a wider place. */
function move(t: Site, mine: [Track, boolean][], want: number): boolean {
  const old = { cx: t.cx, cy: t.cy, rot: t.rot }; let best: { sc: number; cx: number; cy: number; rot: number } | null = null;
  for (const [p, st0] of mine) for (let d = 3; d < Math.min(24, p.total - 3); d += 1.5) { const q = spotOn(p, st0 ? d : p.total - d); if (p.tun[q.i]) continue; for (const e of [1, -1]) for (const off of [5.4, 6.4, 7.6, 9]) {
    t.cx = q.x - q.ty * e * off; t.cy = q.y + q.tx * e * off; t.rot = Math.atan2(q.ty, q.tx); if (sheet(t.cx, t.cy) < 1 || wet(t.cx, t.cy) < 1 || land.mines.some((m) => hypot(m.x - t.cx, m.y - t.cy) < 12) || towns.some((o) => o !== t && hypot(o.cx - t.cx, o.cy - t.cy) < 26)) continue;
    streets(t); const b = join(lots(t, () => 0), want), sc = b.length - d * 0.12 - off * 0.1 - Math.abs(sheet(q.x, q.y) - t.level) * 1.5; if (b.length > 3 && (!best || sc > best.sc)) best = { sc, cx: t.cx, cy: t.cy, rot: t.rot };
  } }
  Object.assign(t, best ?? old); streets(t); return !!best;
}
/** A town: its blocks, square, station, houses in rows along the streets, and works beside the line. */
export function settle(t: Site, r: Rand): void {
  const st = t.st, mine = rails.filter((p) => [p.a, p.b].includes(t.x + ',' + t.y)).map((p): [Track, boolean] => [p, p.a === t.x + ',' + t.y]), uneven = () => r() * 2.2; streets(t);
  const cand = lots(t, uneven), want = 7 + t.deg * 4 + Math.floor(r() * 4); t.blocks = join(cand, want); if (t.blocks.length < 10) { const b = t.blocks.length, was = { cx: t.cx, cy: t.cy, rot: t.rot }; if (move(t, mine, want)) { const n = join(lots(t, uneven), want); if (n.length > b + 1) t.blocks = n; else { Object.assign(t, was); streets(t); } } }
  const c = Math.cos(t.rot), s = Math.sin(t.rot), turn = (u: number, v: number) => { const a = t.to(u - 0.1, v), b = t.to(u + 0.1, v); return -Math.atan2(b[1] - a[1], b[0] - a[0]); };
  if (!t.blocks.length) t.blocks.push({ i: 0, j: 0, t: 0 }); t.reach = Math.max(...t.blocks.map((b) => hypot(b.i * BW, b.j * BD))) + 2; t.blocks.forEach((b, n) => { b.t = n < 3 ? 0 : 0.1 + (n / want) * 0.75; });
  t.on = (x, y, e = 0.4) => { const [u, v] = t.from(x, y); return t.blocks.some((b) => Math.abs(u - b.i * BW) < BW / 2 + e && Math.abs(v - b.j * BD) < BD / 2 + e); };
  { // the station stands where the line is straight, level with the street, and on the town's side
    interface Stand { sc: number; x: number; y: number; nx: number; ny: number }
    const seek = (reach: number, careful: boolean) => { let best: Stand | null = null; for (const [p, st0] of mine) for (let d = 1.6; d < Math.min(reach, p.total - 1.6); d += 0.3) { const q = spotOn(p, st0 ? d : p.total - d); if (p.tun[q.i]) continue; for (const e of [1, -1]) { const nx = -q.ty * e, ny = q.tx * e, x = q.x + nx * 0.98, y = q.y + ny * 0.98, S = sheet(x, y); if (S < 1) continue; let sc = d * 0.05 + Math.abs(S - t.level) * 0.7 + hypot(x - t.cx, y - t.cy) * 0.14 + 9 * Math.max(0, Math.abs(q.h - 0.1 - topY(S)) - 0.04) + ((t.cx - q.x) * nx + (t.cy - q.y) * ny < 0 ? 1.6 : 0); for (const a of [-1.5, -0.75, 0, 0.75, 1.5]) for (const w of [-0.7, 0, 0.72]) { const X = x + q.tx * a + nx * w, Y = y + q.ty * a + ny * w; sc += (sheet(X, Y) !== S ? 1.6 : 0) + (wet(X, Y) < 0.25 ? 2.5 : 0) + (t.on(X, Y, 0.1) ? 0.7 : 0) + (track(X, Y) < 0.25 ? 3 : w < 0 && track(X, Y) > 0.36 ? 1 : 0); } if (careful && Math.abs(q.h - 0.1 - topY(S)) > 0.1) continue; const now = { sc, x, y, nx, ny }; if ((!best || sc < best.sc) && !(careful && poor(now))) best = now; } } return best; };
    // a poor place hangs over the edge of a sheet, stands off its track, or has no way out of its door: then a longer look along the line
    const poor = (o: Stand) => { const S = sheet(o.x, o.y), on = (a: number, w: number): Pt => [o.x + o.ny * a + o.nx * w, o.y - o.nx * a + o.ny * w]; if (Math.abs(track(o.x, o.y) - 0.98) > 0.09 || [-1.5, -0.75, 0, 0.75, 1.5].some((a) => [-0.7, 0, 0.72].some((w) => { const q = on(a, w); return sheet(...q) !== S || wet(...q) < 0.25; }))) return true;
      return ![1.2, 1.7, 2.2].some((w) => t.on(...on(0, w), 0.38)) && [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2].every((g) => [1, 1.4, 1.8, 2.2, 2.6, 3].some((d) => { const q = on(Math.sin(g) * d, Math.cos(g) * d); return wet(...q) < 0.4 || track(...q) < 0.7 || sheet(...q) < 1; })); };
    let best = seek(13, false); if (best && poor(best)) best = seek(26, true) ?? best; const w = best ?? { x: t.x - s * t.side * 0.98, y: t.y + c * t.side * 0.98, nx: -s * t.side, ny: c * t.side }, b = (t.stn = { x: w.x, y: w.y, nx: w.nx, ny: w.ny, yard: 1.2 }), th = Math.atan2(w.nx, w.ny); house('station', b.x, b.y, th, { at: 0.12, s: 1.05, o: 0.11 }); claim(Object.assign(footprint('station', b.x, b.y, th, 1.05), { t0: 0, t1: 9 })); mark(b.x, b.y, 1.6, 0.1); let d = 0.7; while (d < 9 && !t.on(b.x + b.nx * d, b.y + b.ny * d, 0.38)) d += 0.1; t.ahead = d; if (d <= 2.2) b.yard = d + 0.25; }
  { // the square: church, town hall, a well and market stalls
    const q = t.blocks[0], U = q.i * BW, V = q.j * BD, at = (m: string, u: number, v: number, a: number, o: Wish) => { const [x, y] = t.to(U + u, V + v); return put(m, x, y, turn(U + u, V + v) + a, o); }; at('church', 0.72, -0.42, 0, { s: 1.12, w: pickOf(r, st.w), r: st.r[0], o: 0.01 }) ?? at('church', 0.3, 0, 0, { s: 0.95, w: st.w[0], r: st.r[0], o: 0.01 });
    if (t.deg > 1 || t.blocks.length > 9) at('hall', -1.02, 0, Math.PI / 2, { s: 0.98, w: st.w[1], r: st.r[1], at: 0.4, o: 0.07 }); at('well', 0.0, 0.46, 0, { w: '#e6dccb', r: st.r[0] });
    [[0.52, 0.42], [0.98, 0.42], [1.44, 0.42], [0.52, 0.86], [0.98, 0.86]].forEach(([u, v], i) => at('stall', u, v, i > 2 ? Math.PI : 0, { w: '#fff6e6', r: ['#d9533f', '#2f938b', '#e9a93f', '#3f7fb0', '#d9533f'][i], o: 0.5 + i * 0.05, sy: 1 }));
    for (const [u, v] of [[-0.36, 0.84], [-0.36, -0.84], [1.5, -0.86], [-0.02, -0.88], [1.5, 0.86]]) { const [x, y] = t.to(U + u, V + v); PLANTED.push({ k: 'leaf', x, y, s: 0.3 + r() * 0.08, from: 0, b: 5, c: pickOf(r, ['#e58a4f', '#7fb053', '#e0a94a', '#d8727a']), tight: 1 }); } }
  t.blocks.forEach((b, n) => { if (!n) return; const U = b.i * BW, V = b.j * BD, near = Math.exp(-hypot(U - t.blocks[0].i * BW, V - t.blocks[0].j * BD) / 6), T = n < 3 ? 0.1 + n * 0.07 : b.t, wide = BW - 0.86;
    const run = (side: number, kinds: () => string[], keep: number, o: (i: number) => Partial<House>) => { const L: [m: string, s: number, w: number][] = []; let w = 0; for (let g = 0; g < 14; g++) { const m = pickOf(r, kinds()), q = 0.94 + r() * 0.07, e = PLAN[m === 'hallet' ? 'town' : m][0] * q; if (w + e > wide) continue; L.push([m === 'hallet' ? 'town' : m, q, e]); w += e + 0.02; } const gap = Math.max(0, wide - w) / L.length; let u = U - wide / 2; L.forEach(([m, q, e], i) => { const uc = u + (e + gap) / 2; u += e + gap + 0.02; if (r() > keep) return; const v = V + side * (BD / 2 - 0.45 - (PLAN[m][3] + PLAN[m][1] / 2) * q), [x, y] = t.to(uc, v), f = o(i + (side > 0 ? 4 : 0)); put(m, x, y, turn(uc, v) + (side < 0 ? Math.PI : 0), { s: q, w: pickOf(r, st.w), r: pickOf(r, st.r), o: 0.12 + r() * 0.88, ...f }); }); };
    for (const side of [1, -1]) { const own = T + (side > 0 ? 0.03 : 0), tall = () => (r() < 0.2 + near * 1.1 ? st.big : st.small); if (n < 3) { run(side, () => (t.kind === 'dry' ? ['flatroof'] : t.kind === 'hot' ? ['veranda'] : ['cottage', 'ell']), 0.7, () => ({ at: 0, gone: own })); run(side, tall, 1, (i) => ({ at: own + 0.03 + i * 0.008, sy: 1 + r() * 0.25 })); } else run(side, tall, 0.96, (i) => ({ at: own + i * 0.012, sy: 0.92 + r() * 0.24 + near * 0.15 })); }
    const green = t.kind === 'cold' ? '#6f9a72' : t.kind === 'dry' ? '#93a65c' : '#5d9a58'; for (const e of [-1, 1]) if (r() < 0.8) { const u = U + e * (BW / 2 - 0.47); strip(t.to(u, V - 0.3), t.to(u, V + 0.3), 0.045, 0.13, topY(t.level), green, n < 3 ? 0 : T, 9); }
    for (let q = 0; q < 4; q++) { const [x, y] = t.to(U + (q - 1.5) * 0.62 + (r() - 0.5) * 0.3, V + (r() - 0.5) * 0.22); if (r() < 0.72) PLANTED.push({ k: r() < 0.7 ? 'leaf' : 'bush', x, y, s: 0.24 + r() * 0.14, from: n < 3 ? 0 : T, b: 5, tight: 1 }); } });
  for (const b of t.blocks) for (const a of [-0.5, -0.25, 0, 0.25, 0.5]) for (const q of [-0.5, 0, 0.5]) mark(...t.to((b.i + a) * BW, (b.j + q) * BD), 0.8, b.t);
  let left = Math.min(3, t.deg + 1); for (const [p, st0] of mine) for (let d = 5, got = 0; d < Math.min(20, p.total - 3) && left > 0 && got < 2; d += 0.6) { const q = spotOn(p, st0 ? d : p.total - d); if (p.tun[q.i] || q.h - ground(q.x, q.y) > 0.5) continue; for (const e of [1.62, -1.62]) { const x = q.x + q.ty * e, y = q.y - q.tx * e, th = Math.atan2(-q.ty, q.tx) + (e > 0 ? Math.PI : 0), at = 0.45 + r() * 0.35, b = room('works', x, y, th, { off: 0.6 }); if (!b || [[-1.3, -0.7], [1.6, -0.7], [-1.3, 0.8], [1.6, 0.8], [0, 0]].some(([a, w]) => when(x + b.c * a + b.n * w, y + b.c * w - b.n * a) < RAIL - 0.01 || t.on(x + b.c * a + b.n * w, y + b.c * w - b.n * a, 0.5) || Math.abs(shore(x, y)) < 1.5)) continue;
    const h = put('works', x, y, th, { at, o: 0.14 + r() * 0.2, off: 0.6 })!; SMOKE.push({ x: wx(x) + Math.cos(th) * 1.2 - Math.sin(th) * 0.42, z: wz(y) - Math.sin(th) * 1.2 - Math.cos(th) * 0.42, gy: h.gy, up: 2.3, at, small: 0 }); mark(b.x, b.y, 1.5, at); left--; got++; d += 6; break; } }
}

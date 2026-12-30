// Makes the board of each land for the game: npm run gw:board -- 10 36 40
// Places and what lies near them come from the land maker, the old tracks from the finished land. One process per land.
import { unpack } from '../file';
import { drawn, softLakes, waterMap } from '../maps';
import type { Board, Lane, Old, Place, Site, Way } from '../game/net';
import { GOODS, SOFAR, type Climate } from '../game/rules';
import { coarse, setWater, toll } from '../game/terrain';
import { KM_W, route, wholeLand, type Land, type Place as Spot0 } from '../land/maker';
import { hypot, setField } from '../paper';
import type { Plan, Road } from '../types';
import { each, fs, node as proc, zlib } from './node';
import { ready } from './ready';
import { springs } from './springs';

type Spot = { b: number; t: number; p: number; h: number; sl: number; sea: number; fl: number };
/** What the ground has to be like for things that are not a mineral field. Better ground gives a higher number. */
const GROUND: Record<string, (c: Spot) => number> = {
  timber: ({ b, t }) => (t < -3 ? 0 : b === 3 ? 1.2 : b === 5 || b === 6 ? 1 : 0), stone: ({ sl, b }) => (sl > 9 || b === 17 ? 1 : 0), clay: ({ h, sl, fl, b, p }) => (h < 320 && sl < 5 && (fl > 25 || b === 16) && p > 150 ? 1 : 0),
  sand: ({ b, sea, h }) => (b === 13 || b === 9 || (sea < 4 && h < 25) ? 1 : 0), salt: ({ t, p, sea, h }) => (sea < 14 && h < 60 && t > 13 && p < 560 ? 1.3 - p / 800 : 0),
  grain: ({ b, t, sl, p }) => ([4, 5, 7, 8, 10, 11].includes(b) && t > 1.5 && t < 21 && sl < 8 ? (b === 7 || b === 5 ? 1.1 : 0.8) : [11, 12, 14, 15, 16].includes(b) && t > 17 && p > 850 && sl < 4 ? 1 : 0),
  cattle: ({ b, sl }) => (sl < 9 ? (b === 7 ? 1.2 : b === 5 || b === 12 ? 0.9 : 0) : 0), wool: ({ b, t }) => (t < 18 ? (b === 8 || b === 4 ? 1.2 : [2, 7, 9, 10].includes(b) ? 0.8 : 0) : 0),
  cotton: ({ b, t, p, sl }) => ([10, 11, 12, 14].includes(b) && t > 17 && p > 420 && p < 1500 && sl < 6 ? 1 : 0), cane: ({ b, t, p, sl }) => ([12, 14, 15].includes(b) && t > 20.5 && p > 850 && sl < 5 ? 1 : 0),
  tea: ({ t, p, h }) => (t > 14 && t < 24 && p > 900 && h > 280 && h < 1700 ? 1 : 0), rubber: ({ b, t, p }) => ([14, 15].includes(b) && t > 22.5 && p > 1450 ? 1 : 0), bark: ({ t, p, h }) => (t > 12 && t < 21 && p > 1000 && h > 600 ? 1 : 0), ice: ({ t }) => (t < 3.5 ? 1 : 0),
  fruit: ({ b, t }) => ([10, 11, 12].includes(b) && t > 14 ? 1 : b === 14 ? 0.7 : 0),
};
const MINERAL: Record<string, string> = { coal: 'coal', iron: 'ironore', copper: 'copperore', limestone: 'limestone', nitrates: 'nitrates', geothermal: 'sulphur', fish: 'fish', oil: 'oil', bauxite: 'bauxite', uranium: 'uranium' };
const GROUP = [-1, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 2, 3, 3, 1, 0, -1], KIND: Climate[] = ['cold', 'mild', 'dry', 'hot'], REACH = 38;

/** Places, sites and possible ways of a land. Slow: about 15 seconds. */
function net(L: Land): Pick<Board, 'places' | 'sites' | 'ways' | 'sea'> {
  const { W, H, h, sea, T, rain, flow, B, lake, dSea } = L, cs = KM_W / W;
  const spot = (i: number): Spot => ({ b: B[i], t: T[i], p: rain[i], h: h[i], sl: Math.hypot(h[i + 1] - h[i - 1], h[i + W] - h[i - W]) / (2 * cs), sea: dSea[i], fl: flow[i] });
  const kindAt = (x: number, y: number): Climate => { const c = [0, 0, 0, 0]; for (let d = 0; d < 9; d++) for (let a = 0; a < 12; a++) { const X = Math.round(x + Math.cos(a * 0.5236) * d * 2 / cs), Y = Math.round(y + Math.sin(a * 0.5236) * d * 2 / cs); if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) continue; const g = GROUP[B[Y * W + X]]; if (g >= 0) c[g]++; } return KIND[c.indexOf(Math.max(...c))]; };
  const place = (x: number, y: number, town: number): Place => { let big = 0, up = 0; const r = Math.ceil(5 / cs); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const X = x + a, Y = y + b; if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) continue; const i = Y * W + X; if (!sea[i]) { big = Math.max(big, flow[i]); up = Math.max(up, h[i]); } } const i = y * W + x; return { x: Math.round(x * cs), y: Math.round(y * cs), kind: kindAt(x, y), hills: h[i] > 600 || up - h[i] > 450, coast: dSea[i] < 9, wheels: big > 1500 ? 3 : big > 250 ? 2 : 1, town }; };
  const places: Place[] = L.towns.map((t, k) => place(t.x, t.y, k)), cell: Spot0[] = L.towns.map((t) => ({ x: t.x, y: t.y })), sites: Site[] = [], dist = (x: number, y: number, p: Spot0) => Math.hypot(x - p.x, y - p.y) * cs;
  const add = (good: string, x: number, y: number, rich: number) => { // belongs to the town within reach, or starts a village of its own
    let n = -1, d = REACH; cell.forEach((c, k) => { const e = dist(x, y, c); if (e < d) { d = e; n = k; } });
    if (n < 0) { let X = x, Y = y; if (sea[Y * W + X] || lake[Y * W + X]) { let e = 1e9; const r = Math.ceil(30 / cs); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const xx = x + a, yy = y + b; if (xx < 3 || yy < 3 || xx >= W - 3 || yy >= H - 3 || sea[yy * W + xx] || lake[yy * W + xx]) continue; const q = a * a + b * b; if (q < e) { e = q; X = xx; Y = yy; } } if (e === 1e9) return; } places.push(place(X, Y, -1)); cell.push({ x: X, y: Y }); n = places.length - 1; d = dist(x, y, cell[n]); }
    sites.push({ good, node: n, far: Math.round(d * 1.25 + 3), rich, x: Math.round(x * cs), y: Math.round(y * cs) });
  };
  for (const r of L.res) add(MINERAL[r.k], r.x, r.y, r.r > 1.1 ? 3 : r.r > 0.6 ? 2 : 1);
  for (const [good, ok] of Object.entries(GROUND)) {
    const best: { x: number; y: number; s: number; n: number }[] = []; let near = 0; // the best ground near every town
    L.towns.forEach((t, k) => { let b = { x: 0, y: 0, s: 0, n: k }; const r = Math.round(34 / cs); for (let y = -r; y <= r; y += 2) for (let x = -r; x <= r; x += 2) { const X = t.x + x, Y = t.y + y, d = Math.hypot(x, y) * cs; if (d > 34 || X < 2 || Y < 2 || X >= W - 2 || Y >= H - 2) continue; const i = Y * W + X; if (sea[i] || lake[i]) continue; const q = ok(spot(i)); if (q <= 0) continue; const s = q * (1 - d / 60); if (s > b.s) b = { x: X, y: Y, s, n: k }; } if (b.s > 0) { best.push(b); near++; } });
    for (const b of best) add(good, b.x, b.y, 3);
    if (near < 5) { const far: { x: number; y: number; s: number }[] = []; for (let y = 6; y < H - 6; y += 3) for (let x = 6; x < W - 6; x += 3) { const i = y * W + x; if (sea[i] || lake[i]) continue; const q = ok(spot(i)); if (q > 0) far.push({ x, y, s: q - Math.min(...cell.map((c) => dist(x, y, c))) / 200 }); } far.sort((a, b) => b.s - a.s); const got: Spot0[] = best.slice(); for (const f of far) { if (got.length >= 5) break; if (got.every((g) => dist(f.x, f.y, g) > 70)) { got.push(f); add(good, f.x, f.y, 3); } } }
  }
  // a village that was founded for its coal can also cut the forest it stands in: what the ground around the other places gives
  const founded = cell.length; for (const good of ['timber', 'stone', 'clay', 'grain', 'cattle', 'wool']) for (let n = L.towns.length; n < founded; n++) { if (sites.some((q) => q.node === n && q.good === good)) continue; let b = { x: 0, y: 0, s: 0 }; const r = Math.round(22 / cs), t = cell[n]; for (let y = -r; y <= r; y += 2) for (let x = -r; x <= r; x += 2) { const X = Math.round(t.x) + x, Y = Math.round(t.y) + y, d = Math.hypot(x, y) * cs; if (d > 22 || X < 2 || Y < 2 || X >= W - 2 || Y >= H - 2) continue; const i = Y * W + X; if (sea[i] || lake[i]) continue; const q = GROUND[good](spot(i)); if (q > 0 && q * (1 - d / 60) > b.s) b = { x: X, y: Y, s: q * (1 - d / 60) }; } if (b.s > 0.35) sites.push({ good, node: n, far: Math.round(dist(b.x, b.y, t) * 1.25 + 3), rich: b.s > 0.7 ? 3 : 2, x: Math.round(b.x * cs), y: Math.round(b.y * cs) }); }
  const ways: Way[] = [], seen = new Set<string>(); for (let a = 0; a < places.length; a++) { const near = cell.map((c, k) => [dist(cell[a].x, cell[a].y, c), k]).filter(([d, k]) => k !== a && d < 420).sort((p, q) => p[0] - q[0]), towns = near.filter(([, k]) => k < L.towns.length).slice(0, a < L.towns.length ? 5 : 3), any = near.slice(0, 3); for (const [, b] of [...towns, ...any]) { const key = a < b ? `${a},${b}` : `${b},${a}`; if (seen.has(key)) continue; seen.add(key); const w = route(L, cell[a], cell[b], null, 0.09); if (!w) continue; let km = 0, up = 0; for (let i = 1; i < w.path.length; i++) { const p = w.path[i - 1], q = w.path[i], l = Math.hypot((p % W) - (q % W), ((p / W) | 0) - ((q / W) | 0)) * cs; km += l; if (Math.abs(h[q] - h[p]) / l > 22 || h[q] > 900) up += l; } if (km < 460) ways.push({ a, b, km: Math.round(km), hard: +(w.cost / km).toFixed(2), hills: +(up / km).toFixed(2) }); } }
  // the sea, on a coarser grid
  const C = 4, w = Math.floor(W / C), hh = Math.floor(H / C), wet = new Uint8Array(w * hh); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { let c = 0; for (let b = 0; b < C; b++) for (let a = 0; a < C; a++) if (sea[(y * C + b) * W + x * C + a]) c++; wet[y * w + x] = c >= C * C * 0.4 ? 1 : 0; }
  const ports = places.map((_, k) => k).filter((k) => places[k].coast), door = ports.map((k) => { const X = Math.round(cell[k].x / C), Y = Math.round(cell[k].y / C); let b = -1, e = 1e9; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const xx = X + x, yy = Y + y; if (xx < 0 || yy < 0 || xx >= w || yy >= hh || !wet[yy * w + xx]) continue; const q = x * x + y * y; if (q < e) { e = q; b = yy * w + xx; } } return b; });
  const lanes: Lane[] = []; ports.forEach((k, i) => { if (door[i] < 0) return; const D = new Float32Array(w * hh).fill(1e9), Q: number[][] = [[door[i]]]; D[door[i]] = 0; for (let c = 0; c < Q.length; c++) for (const p of Q[c] ?? []) { if (Math.floor(D[p]) !== c) continue; const x = p % w, y = (p / w) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const xx = x + a, yy = y + b; if (xx < 0 || yy < 0 || xx >= w || yy >= hh) continue; const q = yy * w + xx, nd = D[p] + (a && b ? 1.414 : 1); if (wet[q] && nd < D[q] - 1e-4) { D[q] = nd; (Q[Math.floor(nd)] ??= []).push(q); } } } for (let c = 0; c < Q.length; c++) Q[c] ??= []; ports.forEach((m, j) => { if (j > i && door[j] >= 0 && D[door[j]] < 1e8) lanes.push({ a: k, b: m, km: Math.round(D[door[j]] * C * cs) + 6 }); }); });
  return { places, sites, ways, sea: lanes };
}

/** The land's old roads as stretches between places and crossings. Roads that lead nowhere else (down to a harbour) are left out. */
function old(p: Plan, places: Place[]): Pick<Board, 'cross' | 'old'> {
  const cross: Board['cross'] = [], out: Old[] = [], on: [s: number, v: number][][] = p.roads.map(() => []), P = places.length, roads = p.roads.map((r, i): [Road, number] => [r, i]).filter(([r]) => !r.late);
  const nearest = (r: Road, x: number, y: number): [d: number, s: number] => { let d = 1e9, s = 0; r.forEach((q, i) => { const e = hypot(q[0] - x, q[1] - y); if (e < d) { d = e; s = r.len[i]; } }); return [d, s]; };
  for (const [r, i] of roads) for (const t of p.towns) { const [d, s] = nearest(r, t.cx, t.cy); if (d < t.reach * 0.8) on[i].push([s, t.k]); }
  for (const [r, i] of roads) for (const e of [0, 1]) { const q = r[e ? r.length - 1 : 0], s = e ? r.total : 0; if (on[i].some(([z]) => Math.abs(z - s) < 14)) continue; let b = -1, d = 0.7, z = 0; for (const [o, j] of roads) if (j !== i) { const [g, a] = nearest(o, q[0], q[1]); if (g < d) { d = g; b = j; z = a; } } if (b < 0) continue; const v = P + cross.length; cross.push({ x: +q[0].toFixed(2), y: +q[1].toFixed(2) }); on[i].push([s, v]); on[b].push([z, v]); }
  for (const [r, i] of roads) { const l = on[i].sort((a, b) => a[0] - b[0]); for (let k = 1; k < l.length; k++) { const [s0, a] = l[k - 1], [s1, b] = l[k]; if (a === b || s1 - s0 < 0.5) continue; const q = toll(r, s0, s1); out.push({ a, b, km: +(s1 - s0).toFixed(1), hard: +q.hard.toFixed(2), hills: +q.hills.toFixed(2), line: i, s0: +s0.toFixed(2), s1: +s1.toFixed(2) }); } }
  return { cross, old: out };
}

const DIR = 'public/groundwork/boards', args = proc.argv.slice(2), one = args.indexOf('--one');
if (one >= 0) {
  const seed = +args[one + 1], t = performance.now(), p = unpack(new Uint8Array(zlib.inflateSync(fs.readFileSync(`public/groundwork/lands/${seed}.bin`)))); setField(p.maps.field); setWater(coarse(waterMap(drawn(p.maps.rivers), softLakes(p.maps.lake))));
  const n = net(wholeLand(seed)), b: Board = { land: seed, ...n, sites: [...n.sites.filter((s) => GOODS[s.good].age === 1), ...SOFAR.goods.flatMap((g) => n.sites.filter((s) => s.good === g))], ...old(p, n.places) }, file = `${DIR}/${seed}.json`; fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify(b));
  // water from the hills can only be looked for once everything else has its ground, so the board is read back the way the game gets it
  const { more } = ready(seed), { list, say } = springs(more); list.forEach((q, i) => { if (q) b.places[i].spring = q; }); const text = JSON.stringify(b); fs.writeFileSync(file, text);
  const root = b.places.map((_, i) => i).concat(b.cross.map((_, i) => b.places.length + i)), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]))); for (const e of b.old) root[find(e.a)] = find(e.b); const g = new Map<number, number[]>(); p.towns.forEach((_, k) => { const r = find(k); g.set(r, [...(g.get(r) ?? []), k]); });
  console.log(`\nland ${seed}, ${((performance.now() - t) / 1000).toFixed(1)} s, ${Math.round(text.length / 1024)} KB: ${b.places.length} places, ${b.sites.length} sites, ${b.ways.length} ways, ${b.sea.length} lanes\n  ${b.old.length} old stretches, ${b.cross.length} crossings; towns joined: ${[...g.values()].map((x) => x.join('+')).join(' | ')}\n  hard ${b.old.map((o) => o.hard).sort((a, c) => a - c).join(' ')}\n  hills ${b.old.map((o) => o.hills).sort((a, c) => a - c).join(' ')}\n  springs for ${list.filter((q) => q).length} of ${more.lots.towns.filter((q) => q).length}: ${say}`);
} else { const all = args.map(Number).filter((n) => Number.isInteger(n) && n > 0); if (!all.length) throw new Error('Which lands? Give their numbers.'); proc.exitCode = (await each(all.map((n) => ['--one', String(n)]))) ? 0 : 1; }

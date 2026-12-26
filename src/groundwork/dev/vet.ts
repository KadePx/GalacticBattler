// Which numbers give a land worth playing on? npm run gw:vet -- 1 60
// Looks at them on a coarse grid, which is quick and close to the real thing. A good land has every climate, nearly all
// minerals, room for all towns, and no town that has everything nearby: regions are meant to need each other. The full
// land may differ a little, so look at the ones picked with gw:bake as well.
import { KM_W, makeLand, climate, biomes, resources, route, towns, type Mineral } from '../land/maker';
import { each, node } from './node';

const GROUP = [-1, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 2, 3, 3, 1, -1, -1]; // climate to cold, mild, dry or hot
const DUG: Mineral[] = ['coal', 'iron', 'copper', 'limestone', 'oil', 'nitrates', 'bauxite'], REACH = 150, CLOSE = 60; // km
const args = node.argv.slice(2), one = args.indexOf('--one');
function vet(s: number): void {
  const L = towns(resources(biomes(climate(makeLand(s, [[256, 90]]))), s), s), g = [0, 0, 0, 0], cs = KM_W / L.W; let land = 0; for (let i = 0; i < L.B.length; i++) if (!L.sea[i]) { land++; const k = GROUP[L.B[i]]; if (k >= 0) g[k]++; }
  const by = (t: { x: number; y: number }, k: Mineral, d: number) => L.res.some((r) => r.k === k && Math.hypot(r.x - t.x, r.y - t.y) * cs < d);
  const part = g.map((v) => Math.round((100 * v) / land)), kinds = new Set(L.res.map((r) => r.k)).size, near = L.towns.map((t) => DUG.filter((k) => by(t, k, REACH)).length), both = L.towns.filter((t) => by(t, 'coal', CLOSE) && by(t, 'iron', CLOSE)).length;
  // lands the towns lie on: towns with a way over land between them share one
  const isles: number[][] = []; L.towns.forEach((t, i) => { const home = isles.find((l) => route(L, L.towns[l[0]], t, null)); if (home) home.push(i); else isles.push([i]); });
  const mean = near.reduce((a, b) => a + b, 0) / near.length, no = [part.some((p) => p < 8) && 'a climate is missing', kinds < 9 && 'minerals are missing', L.towns.length < 14 && 'no room for all towns', Math.max(...near) === DUG.length && 'a town has everything nearby', both > 2 && 'coal and iron lie together', mean < 1.5 && 'towns lie far from everything'].filter(Boolean);
  console.log(`${String(s).padStart(5)}  ${no.length ? 'no  ' : 'GOOD'}  cold ${part[0]}%  mild ${part[1]}%  dry ${part[2]}%  hot ${part[3]}%  minerals ${kinds} of 10, ${mean.toFixed(1)} of ${DUG.length} near a town, at most ${Math.max(...near)}  coal and iron side by side ${both}  towns on their own land: ${isles.map((l) => l.length).sort((a, b) => b - a).join(' + ')}  ${no.join(', ')}`);
}
if (one >= 0) for (let s = +args[one + 1]; s <= +args[one + 2]; s++) vet(s);
else {
  const from = +args[0], to = +(args[1] ?? args[0]); if (!(Number.isInteger(from) && Number.isInteger(to) && from > 0 && to >= from)) throw new Error('Which numbers? For example: npm run gw:vet -- 1 60');
  const work: string[][] = []; for (let s = from; s <= to; s += 5) work.push(['--one', String(s), String(Math.min(to, s + 4))]); node.exitCode = (await each(work)) ? 0 : 1;
}

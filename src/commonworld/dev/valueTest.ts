// Which founding value pulls ahead? Each world: 12 bots, each with one tested value plus two
// random fillers, a random bent. Tally towns and population share per tested value over many seeds.
// Run: npx esbuild src/commonworld/dev/valueTest.ts --bundle --platform=node --format=esm --outfile=node_modules/.cache/vt.mjs && node node_modules/.cache/vt.mjs [seeds] [years]
import { createWorld, step, TICKS_PER_YEAR, type Civ, type World } from '../sim/index';
import { Rand } from '../sim/rng';
import { botInputs, type Bot, type Bent } from './bots';

declare const process: { argv: string[] };
const ALL = ['curious', 'devout', 'martial', 'mercantile', 'seafaring', 'stubborn', 'artistic', 'expansionist', 'isolationist', 'egalitarian', 'ancestral', 'pragmatic'];
const seeds = Number(process.argv[2]) || 10;
const years = Number(process.argv[3]) || 200;
const agg = new Map<string, { towns: number; share: number; alive: number; n: number; wins: number }>();
for (const v of ALL) agg.set(v, { towns: 0, share: 0, alive: 0, n: 0, wins: 0 });
for (let s = 0; s < seeds; s++) {
  const seed = 1000 + s * 7;
  const w: World = createWorld({ seed, civs: 0, W: 90, H: 68 });
  const r = new Rand(seed, 0xabc);
  const order = [...ALL].sort(() => r.float() - 0.5);
  const bents: Bent[] = ['builder', 'warrior', 'trader', 'scholar'];
  const bots: (Bot & { v: string; vals: string[] })[] = order.map((v, i) => {
    const fill = ALL.filter((x) => x !== v && x !== 'martial').sort(() => r.float() - 0.5).slice(0, 2);
    return { f: `b${i}`, bent: (process.argv[4] as Bent) || bents[r.int(4)], joins: 0, v, vals: [v, ...fill] };
  });
  // botInputs takes values from its bent table; patch found inputs to carry our values.
  for (let t = 0; t < years * TICKS_PER_YEAR; t++) {
    const ins = botInputs(w, bots, r).map((i) => (i.k === 'found' ? { ...i, values: bots.find((b) => b.f === i.founder)!.vals as never } : i));
    step(w, ins);
  }
  const towns = w.setts.filter((x) => x.died < 0);
  const total = towns.reduce((a, x) => a + x.pop, 0) || 1;
  let best = '', bestPop = -1;
  for (const b of bots) {
    const cs = w.civs.filter((c: Civ) => c.founder === b.f && c.died < 0);
    const tw = towns.filter((x) => cs.some((c) => c.id === x.civ));
    const pop = tw.reduce((a, x) => a + x.pop, 0);
    const a = agg.get(b.v)!;
    a.n++; a.towns += tw.length; a.share += pop / total; a.alive += cs.length ? 1 : 0;
    if (pop > bestPop) { bestPop = pop; best = b.v; }
  }
  agg.get(best)!.wins++;
  console.log(`seed ${seed} done; biggest: ${best}`);
}
console.log('value        towns  share%  ruling%  biggest');
for (const [v, a] of [...agg].sort((x, y) => y[1].share - x[1].share)) console.log(`${v.padEnd(12)} ${(a.towns / a.n).toFixed(1).padStart(5)}  ${((100 * a.share) / a.n).toFixed(1).padStart(5)}  ${((100 * a.alive) / a.n).toFixed(0).padStart(6)}  ${a.wins}`);

// Everything that moves: trains, ships, carts, people, balloons, birds, smoke and clouds. Who there is and what
// they look like is worked out here once, from the plan; gfx/props.ts then moves them.
import { BERTH, ROUND, rng, topY, wx, wz } from './paper';
import type { Block, Cloud, Line, Plan, Rail, Road, Ship, Smoke, Town } from './types';

/** Runs up and down one line. s: where on its way it starts, v: how fast. */
export interface Train { p: Rail; s: number; v: number; goods: boolean; col: string }
export interface Boat { c: Line; s: number; v: number }
/** Someone walking the streets round one block: from s0 over a stretch L, or all the way round. */
export interface Walker { t: Town; b: Block; s0: number; L: number; all: boolean; s: number; v: number; o: number; y: number; w: string; r: string; h: number; old: boolean }
export interface Team { p: Road; s: number; v: number; late: boolean; w: string; r: string }
export interface Balloon { x: number; z: number; w: string }
export interface Life { towns: Town[]; trains: Train[]; boats: Boat[]; moored: { x: number; y: number; a: number }[]; ships: Ship[]; crowd: Walker[]; teams: Team[]; balloons: Balloon[];
  /** on: how strong it is, 1 if nothing is said. */
  smoke: (Smoke & { on?: number })[]; clouds: Cloud[]; rose: Plan['rose'] }

export const CARS = 5; // wagons to a train
const pick = <T>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length)];
const COAT = ['#d9533f', '#2f8f88', '#e9b949', '#3d4f86', '#f3e6d2', '#8a4a6b', '#5c8f4f', '#e58a4f', '#46343f'], HAT = ['#2c2540', '#7a4a3a', '#4a3340', '#c9483a', '#2f5f66'], LIVERY = ['#d9503f', '#e9b949', '#2f938b', '#f4e6cf', '#7c4a6b'], SILK = ['#e0503f', '#2f9f94', '#f0b545', '#d9648a'];
/** Each one keeps to the streets round one block. */
function crowd(towns: Town[]): Walker[] {
  const r = rng(63), out: Walker[] = [];
  for (const t of towns) t.blocks.forEach((b, n) => { if (!b.walk) return; const [s0, L] = b.walk, all = L > ROUND - 0.01, many = n < 1 ? 11 : 4 + Math.round(4 * Math.exp(-n / 5)); for (let i = 0; i < many; i++) out.push({ t, b, s0, L, all, s: r() * L, v: (0.1 + r() * 0.1) * (r() < 0.5 ? 1 : -1), o: (r() - 0.5) * 0.36, y: topY(t.level), w: pick(r, COAT), r: pick(r, HAT), h: 0.92 + r() * 0.22, old: n < 3 && i < 4 }); });
  return out;
}
/** Carts keep to the longest of the old roads. */
function teams(roads: Road[]): Team[] { const r = rng(17); return roads.filter((p) => !p.late && p.total > 9).sort((a, b) => b.total - a.total).slice(0, 46).flatMap((p, i) => Array.from({ length: p.total > 30 ? 3 : 2 }, (_, k) => ({ p, s: (((i * 0.37) % 1) + k * 0.31) % 1, v: 0.3 + ((i * 0.61) % 1) * 0.12, late: k > 0, w: pick(r, ['#f3e6d2', '#d9b06a', '#8fae5a', '#c9604a']), r: pick(r, ['#2f8f88', '#d9533f', '#3d4f86']) }))); }

export function life(p: Plan): Life {
  const a = rng(12), b = rng(31);
  return {
    towns: p.towns, crowd: crowd(p.towns), teams: teams(p.roads), ships: p.ships, smoke: p.smoke, clouds: p.clouds, rose: p.rose,
    trains: p.rails.filter((l) => l.total > 30).sort((l, m) => m.total - l.total).slice(0, 30).map((l) => ({ p: l, s: a(), v: 1.5 + a() * 0.6, goods: a() < 0.4, col: pick(a, LIVERY) })),
    boats: p.seaways.flatMap((c) => [0, 1].map(() => ({ c, s: b(), v: 0.55 + b() * 0.3 }))),
    moored: p.towns.flatMap(({ bay }) => (bay ? [{ x: bay.x + Math.cos(bay.a) * 1.5 - Math.sin(bay.a) * BERTH, y: bay.y + Math.sin(bay.a) * 1.5 + Math.cos(bay.a) * BERTH, a: -bay.a + Math.PI }] : [])),
    balloons: p.towns.filter((_, i) => i % 2 === 1).slice(0, 7).map((t, i) => ({ x: wx(t.cx) + 10, z: wz(t.cy) + 6, w: SILK[i % 4] })),
  };
}

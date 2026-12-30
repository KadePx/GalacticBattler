// A land of 1890 taken back to 1800, to be played from there. What only railways, mines and works brought is left
// out. What comes with the growth of a town stays in, with its moment: in the game every town has a time of its own.
import { BD, BW, toPlan } from '../paper';
import type { Life } from '../life';
import type { Other } from '../prepare';
import { footprint, PLAN } from '../footprint';
import type { House, Plan, Road, Town } from '../types';
import { type Climb, climb } from './climb';
import { type Clocks, furnish } from './furnish';
import type { Board } from './net';
import { type Lots, settle, taken } from './plots';
import { coarse, setWater } from './terrain';
import { gates, type Grid, survey } from './ways';

/** What the page gets besides the picture. roads: the old ones, by their number among all roads of the plan. */
export interface More { board: Board; grid: Grid; roads: (Road | null)[]; water: Uint8Array; /** What ground is taken: see Ground in plots.ts. */ busy: Uint8Array<ArrayBuffer>; lots: Lots; /** For every place what stands on the terraces round it. */ climbs: Climb[]; /** What comes and goes in every town, and how many lamps the land has of its own. */ clocks: Clocks; lamps: number }
const HOMES = new Set(['cottage', 'ell', 'town', 'gable', 'row', 'veranda', 'flatroof', 'hall', 'sheep', 'barn']);
/** Whether a point lies on a town's streets, or within e of them. */
export const inTown = (t: Town, x: number, y: number, e = 0.4, year = 1): boolean => { if (Math.abs(x - t.cx) + Math.abs(y - t.cy) > 60) return false; const [u, v] = toPlan(t, x, y); return t.blocks.some((b) => b.t <= year && Math.abs(u - b.i * BW) < BW / 2 + e && Math.abs(v - b.j * BD) < BD / 2 + e); };
const near = (p: Plan, x: number, y: number, r: number): boolean => p.towns.some((t) => Math.hypot(t.cx - x, t.cy - y) < r);

/** The board's sites are moved to where there is room for them; places without any leave it. */
export const early = (board: Board): Other => ({
  plan(p: Plan): Plan {
    const stays = (h: House) => h.at === 0 || (HOMES.has(h.m) && h.r !== '#4a4560' && near(p, h.x, h.y, 44));
    return {
      ...p, rails: [], roads: p.roads.filter((r) => !r.late), houses: p.houses.filter(stays), smoke: p.smoke.filter((s) => s.small === 2), lamps: p.lamps.filter((l) => Math.abs(l.k - 4.2) < 0.4 && p.towns.some((t) => inTown(t, l.x, l.y))),
      towns: p.towns.map((t) => ({ ...t, stn: { x: -999, y: -999, nx: 1, ny: 0, yard: 0 } })), seaways: p.seaways.slice(0, 4), ships: p.ships.filter((s) => !s.late),
    };
  },
  /** Carts and boats are those that carry something, so nobody only pretends to. */
  life: (l: Life): Life => ({ ...l, teams: [], trains: [], moored: [], balloons: l.balloons.slice(0, 2) }),
  more(p: Plan, water: Uint8Array, now: Plan): More {
    const w = coarse(water); setWater(w); const land = survey(p), { ground, wood } = taken(now), lots = settle(board, now.towns, ground, wood, land.cost, p.towns.map(({ stn: s }) => (s.x > 0 ? { x: s.x - s.nx * 0.98, y: s.y - s.ny * 0.98, tx: s.ny, ty: -s.nx } : undefined)), land.leaps), grid: Grid = { ...land, doors: lots.towns.map((t) => (t ? gates(t, land.cost) : [])) };
    // farms the towns would lay out later give way where something of the game has its place
    now.fields = now.fields.filter((f) => f.at === 0 || ground.open(f.q)); now.houses = now.houses.filter((h) => h.at === 0 || !PLAN[h.m] || now.towns.some((t) => inTown(t, h.x, h.y)) || ground.clear(footprint(h.m, h.x, h.y, h.th, h.s)));
    return { board, grid, roads: p.roads.map((r) => (r.late ? null : r)), water: w, busy: ground.busy, lots, climbs: lots.towns.map((t, n) => (t && board.places[n].town < 0 ? climb(ground, t, n, board.places[n].spring?.pts) : { homes: [], squares: [] })), clocks: { keys: [], towns: [], own: { well: new Int32Array(0), quay: new Int32Array(0), pier: new Int32Array(0) } }, lamps: 0 };
  },
  last: furnish,
});

// Moto Rally's daily track: a motocross park laid out as a maze of square tiles, five by five. Each tile is a
// piece of track: its sides are either open (a gate into the next tile) or closed (taped off), and inside it
// lanes join its open sides: a corner, a split (all corners), or a straight. There are no plain straightaways:
// a straight always carries a tabletop, a double jump, rollers, mud, a chicane or boost pads. The generator trades those about until
// a few clearly different routes come out within a couple of percent of each other.
//
// Pure and seeded by the UTC date: everyone gets the same park and the server can rebuild it to check runs.
// No three.js here: the game draws what this file describes. Forward is (sin h, cos h).

/** Bump when the generator changes what a given day looks like: old times then belong to an older park. */
export const GEN = 3;

export const HALF_W = 4.5; // lane half-width, metres
export const CELL = 3; // height grid spacing

// ---------------------------------------------------------------- seeded randomness

export function hash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** mulberry32: our own generator, so a day's track never changes under a browser update. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dayKey = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
export const isDayKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const LAUNCH = '2026-12-11'; // track #1
const EPOCH = Date.parse(LAUNCH + 'T00:00:00Z');
export const trackNum = (day: string) => Math.round((Date.parse(day + 'T00:00:00Z') - EPOCH) / 864e5) + 1;
export const shiftDay = (day: string, by: number) => dayKey(Date.parse(day + 'T00:00:00Z') + by * 864e5);

// ---------------------------------------------------------------- themes

export interface Theme {
  id: string;
  name: string;
  // ride
  grip: number; // 1 = normal, lower slides more
  offMax: number; // top speed off the lanes
  hill: number; // how tall the country is, metres
  rim: number; // far beyond the track the land rises to this (mountains) or, if negative, sinks (sea)
  // look
  sky: [number, number, number]; // top, middle, horizon (also the fog)
  sun: number; sunPower: number; hemiSky: number; hemiGround: number;
  ground: [number, number, number]; // low, high, steep
  road: number; edge: number; verge: number;
  water?: number;
  dust: number;
  props: string[]; // what grows in the infield
}

export const THEMES: Theme[] = [
  {
    id: 'desert', name: 'Dust Canyon', grip: 1, offMax: 14, hill: 9, rim: 46,
    sky: [0x40357f, 0xd9799a, 0xf4ae86], sun: 0xffdcb0, sunPower: 2.3, hemiSky: 0xffe4cc, hemiGround: 0x5a3a4e,
    ground: [0xe0a46c, 0xd58a55, 0xb4553a], road: 0x8a6a58, edge: 0xf6e2c0, verge: 0xc98f5e, dust: 0xd9b48a,
    props: ['cactus', 'rock', 'mesa'],
  },
  {
    id: 'alpine', name: 'Pine Ridge', grip: 1, offMax: 14, hill: 11, rim: 70,
    sky: [0x2f6fb5, 0x8fc4ea, 0xd6ecf2], sun: 0xfff2d6, sunPower: 2.4, hemiSky: 0xdff1ff, hemiGround: 0x3e5a3a,
    ground: [0x6fae52, 0x4f8f47, 0x8a8f96], road: 0x7a6248, edge: 0xe9e2cf, verge: 0x8f9a5a, water: 0x3a8fc4, dust: 0xb59a78,
    props: ['pine', 'pine', 'rock'],
  },
  {
    id: 'snow', name: 'Frost Pass', grip: 0.72, offMax: 13, hill: 10, rim: 80,
    sky: [0x3a5a9a, 0xa9c6e8, 0xe6eef5], sun: 0xfff6ea, sunPower: 2.0, hemiSky: 0xf0f6ff, hemiGround: 0x6a7a96,
    ground: [0xf2f6fb, 0xdfe9f3, 0x8d9bb0], road: 0xb9d3e6, edge: 0xff6b5a, verge: 0xe4edf5, dust: 0xffffff,
    props: ['snowpine', 'snowpine', 'ice'],
  },
  {
    id: 'volcano', name: 'Ember Fields', grip: 0.95, offMax: 13, hill: 10, rim: 60,
    sky: [0x1a0f1f, 0x6a2030, 0xc8502e], sun: 0xff9a5a, sunPower: 2.0, hemiSky: 0xff9a70, hemiGround: 0x2a1420,
    ground: [0x3b3238, 0x2a2429, 0x191418], road: 0x7a6a70, edge: 0xff8a3c, verge: 0x4a3e44, water: 0xff5a1e, dust: 0x6a5a5a,
    props: ['spire', 'ember', 'rock'],
  },
  {
    id: 'coast', name: 'Palm Coast', grip: 1, offMax: 13, hill: 7, rim: -9,
    sky: [0x1f7fd0, 0x7fd0f0, 0xcff2f0], sun: 0xfff4d0, sunPower: 2.5, hemiSky: 0xe0fbff, hemiGround: 0x4a7a6a,
    ground: [0xf0dca0, 0x8cc26a, 0xb9a070], road: 0x9a8a78, edge: 0xffffff, verge: 0xe6cf92, water: 0x2aa6c8, dust: 0xf0dca0,
    props: ['palm', 'palm', 'rock'],
  },
  {
    id: 'autumn', name: 'Maple Hollow', grip: 0.95, offMax: 14, hill: 10, rim: 50,
    sky: [0x54407a, 0xe89a6a, 0xf6d9a8], sun: 0xffd9a0, sunPower: 2.2, hemiSky: 0xffe9c8, hemiGround: 0x4a3a2a,
    ground: [0xb99a4a, 0xa8742e, 0x7a6a5a], road: 0x6e5a4a, edge: 0xf2e6c8, verge: 0x9a8a42, dust: 0xa88a5a,
    props: ['maple', 'maple', 'rock'],
  },
];

/** Where the sea or lava lies, for themes that have one (far below everything otherwise). */
export const waterLevel = (th: Theme) => (th.water === undefined ? -1e9 : th.rim < 0 ? th.rim * 0.55 : -2.2);

/** Every theme once per six days, shuffled per block, and never the same theme two days running. */
export function themeFor(num: number): Theme {
  const n = THEMES.length;
  const order = (block: number) => {
    const r = rng(hash('themes/' + block));
    const a = THEMES.map((_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const k = num - 1, block = Math.floor(k / n), pos = ((k % n) + n) % n;
  const cur = order(block);
  if (cur[0] === order(block - 1)[n - 1]) [cur[0], cur[1]] = [cur[1], cur[0]];
  return THEMES[cur[pos]];
}

// ---------------------------------------------------------------- noise

/** Seeded value noise, smooth between lattice points. Returns 0..1. */
function makeNoise(seed: number) {
  const lat = (ix: number, iz: number) => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + seed) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x: number, z: number) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    let fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = lat(ix, iz), b = lat(ix + 1, iz), c = lat(ix, iz + 1), d = lat(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
}

// ---------------------------------------------------------------- the park

/** What a lane is like to ride. The generator swaps these to balance the routes. */
export type Kind = 'flat' | 'boost' | 'table' | 'jump' | 'twisty' | 'rollers' | 'mud';
/** Rough speed down each kind of lane, metres a second: what route times are estimated from. */
// (Measured: test riders ran hundreds of routes and these are the paces that best explain their times.)
export const PACE: Record<Kind, number> = { boost: 27.3, table: 23.7, jump: 23.2, rollers: 22.6, flat: 21.7, mud: 18.8, twisty: 15.1 };
/** Fastest to slowest: balancing moves a lane one step along this. */
const LADDER: Kind[] = ['boost', 'table', 'jump', 'rollers', 'flat', 'mud', 'twisty'];
/** Corners and the lanes of a split can't carry a jump: they only get these. */
const PLAIN: Kind[] = ['boost', 'flat', 'mud'];
/** A straight always carries something: there are no plain straightaways. */
const STRAIGHT: Kind[] = LADDER.filter((k) => k !== 'flat');
const SPLIT: Kind[] = STRAIGHT.filter((k) => k !== 'twisty');
const TURN_COST = 0; // seconds lost per radian of corner

export interface Node { x: number; z: number; y: number }
export interface Edge {
  a: number; b: number; kind: Kind;
  n: number; px: Float32Array; pz: Float32Array; // centreline from node a to node b, a point every 2 m or so
  s: Float32Array; // distance along from a
  base: Float32Array; // lane height at each point, before jumps and rollers
  len: number;
  cx: number; cz: number; // the middle of the tile it lies in
  bend: boolean; turn: number; // a quarter-circle corner (and how far it turns, radians) or a straight
  feat: number; // 0 a corner (dirt, mud or boost); 1 a straight with a lane splitting off it; 2 a tile's only lane, a straight.
  // A straight always carries a jump, rollers, mud or boost (or, with the tile to itself, a chicane).
  wig: number; // how far its chicane swings, if it becomes one
}
export interface Pad { x: number; z: number; h: number }
export interface Obstacle { x: number; z: number; r: number; kind: string; s: number }
/** One way through the park: the lanes in order, and which way each is ridden (1 = a to b). */
export interface Route { edges: number[]; dirs: number[]; time: number }
export interface Grid { x0: number; z0: number; w: number; h: number; y: Float32Array; d: Float32Array; k: Float32Array } // height, metres from the nearest lane, how fast the surface is (1 lane .. 0 rough)

export interface Track {
  day: string; num: number; theme: Theme;
  nodes: Node[]; edges: Edge[];
  start: number; fin: number; // node ids
  startH: number; // heading off the start gate
  routes: Route[]; // the best few ways through that differ from each other, fastest first
  toGo: Float32Array; // estimated seconds from each node to the finish
  x0: number; x1: number; z0: number; z1: number; // the edge of the world
  SP: number; C: number; // a tile's side, metres, and how many tiles across (and up) the park is
  straight: Int32Array; // by tile: the straight lane in it, or -1
  walls: Float32Array; // closed tile sides, taped off: x0, z0, x1, z1 each
  cx: number; cz: number; rad: number;
  pads: Pad[]; obstacles: Obstacle[];
  land: (x: number, z: number) => number; // open ground height
  // built on demand: the game needs them, the server doesn't
  grid: Grid | null; bins: Int32Array[] | null; lane: LaneIndex | null;
}
interface LaneIndex { cell: number; w: number; h: number; lists: Int32Array[]; pe: Int32Array; pi: Int32Array } // lane points by map square

const STEP = 2;
const MARGIN = 40;
const BIN = 24;
export const NODE_R = 8; // the start and finish are round pads this big
export const MUD_K = 0.22; // mud is this much of the way from rough-ground speed to lane speed

const smooth = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Direction (heading) a lane leaves a node in. */
function leave(e: Edge, node: number) {
  const k = Math.min(e.n - 1, 4);
  return node === e.a ? Math.atan2(e.px[k] - e.px[0], e.pz[k] - e.pz[0]) : Math.atan2(e.px[e.n - 1 - k] - e.px[e.n - 1], e.pz[e.n - 1 - k] - e.pz[e.n - 1]);
}
const wrapA = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/**
 * Fastest way from `from` to the finish by estimated time, corners included.
 * `tax` makes chosen lanes dearer, so a second search finds a different way.
 */
function bestRoute(nodes: Node[], edges: Edge[], adj: number[][], out: number[][], from: number, fin: number, tax: Float32Array | null): Route | null {
  // state = arriving at a node along a lane (2 per lane), plus one for "standing on the start"
  const S = edges.length * 2 + 1, START = S - 1;
  const dist = new Float64Array(S).fill(1e18), prev = new Int32Array(S).fill(-1), done = new Uint8Array(S);
  const at = (st: number) => (st === START ? from : st % 2 ? edges[st >> 1].a : edges[st >> 1].b); // odd = rode b to a
  dist[START] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < S; i++) if (!done[i] && dist[i] < 1e17 && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) break;
    done[u] = 1;
    const node = at(u);
    if (node === fin) {
      const es: number[] = [], ds: number[] = [];
      for (let v = u; v !== START && v >= 0; v = prev[v]) { es.unshift(v >> 1); ds.unshift(v % 2 ? -1 : 1); }
      let time = 0;
      for (let k = 0; k < es.length; k++) {
        time += edges[es[k]].len / PACE[edges[es[k]].kind] + edges[es[k]].turn * TURN_COST;
        if (k) time += Math.abs(wrapA(out[es[k]][ds[k] > 0 ? 0 : 1] - (out[es[k - 1]][ds[k - 1] > 0 ? 1 : 0] + Math.PI))) * TURN_COST;
      }
      return { edges: es, dirs: ds, time };
    }
    for (const ei of adj[node]) {
      if (u !== START && ei === u >> 1) continue; // no U-turns
      const e = edges[ei], fwd = e.a === node, v = ei * 2 + (fwd ? 0 : 1);
      if (done[v]) continue;
      let c = (e.len / PACE[e.kind] + e.turn * TURN_COST) * (tax ? tax[ei] : 1);
      if (u !== START) {
        const ang = Math.abs(wrapA(out[ei][fwd ? 0 : 1] - (out[u >> 1][u % 2 ? 0 : 1] + Math.PI)));
        if (ang > 1.6) continue; // that would be doubling back inside the tile you just rode
        c += ang * TURN_COST;
      }
      if (dist[u] + c < dist[v]) { dist[v] = dist[u] + c; prev[v] = u; }
    }
  }
  return null;
}

/** The part of a track a run is checked against: where the junctions are, which are the gate and the finish, and the map's edge. */
export type Gate = Pick<Track, 'nodes' | 'start' | 'fin' | 'x0' | 'x1' | 'z0' | 'z1'>;

/** Gates, start, finish and bounds. Cheap, and all the server needs (balancing the lanes is the slow part). */
function layout(day: string) {
  const r = rng(hash('mx3/' + day));
  const between = (a: number, b: number) => a + r() * (b - a);
  // Five by five square tiles. A node is a gate: the middle of a side shared by two tiles. The start is the
  // bottom side of a tile in the bottom row, the finish the top side of one in the top row.
  const C = 5, R = 5, SP = between(46, 50);
  const TS = R * C, TF = R * C + 1; // the start and finish, as pretend tiles outside the grid
  const id = (c: number, row: number) => row * C + c;
  const centre = (t: number) => ({ x: ((t % C) - (C - 1) / 2) * SP, z: (Math.floor(t / C) - (R - 1) / 2) * SP });
  const nodes: Node[] = [];
  for (let row = 0; row < R; row++) for (let c = 0; c + 1 < C; c++) nodes.push({ x: (c + 1 - C / 2) * SP, z: (row - (R - 1) / 2) * SP, y: 0 });
  for (let row = 0; row + 1 < R; row++) for (let c = 0; c < C; c++) nodes.push({ x: (c - (C - 1) / 2) * SP, z: (row + 1 - R / 2) * SP, y: 0 });
  const sc = 1 + Math.floor(r() * 3), fc = 1 + Math.floor(r() * 3);
  const start = nodes.length; nodes.push({ x: centre(sc).x, z: (-R / 2) * SP, y: 0 });
  const fin = nodes.length; nodes.push({ x: centre(fc).x, z: (R / 2) * SP, y: 0 });
  /** The gate between two neighbouring tiles. */
  const gate = (a: number, b: number) => {
    if (a > b) [a, b] = [b, a];
    return b === TS ? start : b === TF ? fin : b === a + 1 ? Math.floor(a / C) * (C - 1) + (a % C) : R * (C - 1) + a;
  };
  const x1 = (C / 2) * SP + MARGIN, z1 = (R / 2) * SP + MARGIN, x0 = -x1, z0 = -z1;
  return { r, between, C, R, SP, TS, TF, id, centre, gate, sc, fc, nodes, start, fin, x0, x1, z0, z1 };
}
export function genGate(day: string): Gate {
  const { nodes, start, fin, x0, x1, z0, z1 } = layout(day);
  return { nodes, start, fin, x0, x1, z0, z1 };
}

export function genTrack(day: string): Track {
  const num = trackNum(day);
  const theme = themeFor(num);
  const { r, C, R, SP, TS, TF, id, centre, gate, sc, fc, nodes, start, fin, x0, x1, z0, z1 } = layout(day);

  // 3. The country: gentle rolling ground (it's a park, not a mountain), ponds for the themes that have water.
  const n1 = makeNoise(hash('land/' + day)), n2 = makeNoise(hash('detail/' + day)), n5 = makeNoise(hash('ponds/' + day));
  const wet = waterLevel(theme);
  const land = (wx: number, wz: number) => {
    const base = n1(wx / 120, wz / 120) * 0.62 + n1(wx / 50 + 40, wz / 50 - 17) * 0.28 + n2(wx / 22, wz / 22) * 0.1;
    let y = (Math.pow(base, 1.4) - 0.15) * theme.hill * 1.1;
    if (wet > -1e8) y += (wet - 1.6 - y) * smooth(0.62, 0.78, n5(wx / 44 - 11, wz / 44 + 7));
    // the edge of the map is a natural wall: banks on land, open sea on the coast
    const far = Math.max(Math.abs(wx) - (x1 - 16), Math.abs(wz) - (z1 - 16));
    if (theme.rim >= 0) { const e = smooth(-22, 8, far); y += e * e * 26; }
    if (far > 0) {
      const k = Math.min(1, far / 200), kk = k * k * (3 - 2 * k);
      y = theme.rim >= 0 ? y + kk * theme.rim * (0.5 + n1(wx / 90 - 9, wz / 90 + 31)) : y * (1 - kk) + theme.rim * kk;
    }
    return y;
  };
  const dry = wet + 1.5; // lanes stay out of the water
  for (const n of nodes) n.y = Math.max(dry, land(n.x, n.z));

  // 2-5. The tiles. Up to eight different mazes are tried over the same grid (so the start, the
  //      finish and the map's edge never depend on which one wins), and the first whose three best routes
  //      come out within 4% of each other is the day's park. If none does, the closest is.
  const tryPark = (attempt: number) => {
    const r = rng(hash(`mx-lanes/${day}/${attempt}`));
    const between = (a: number, b: number) => a + r() * (b - a);
    // 2. Open sides. Start from a maze (a random tree over the grid: one way between any two tiles), then open
    //    extra sides so there are loops, then close off every dead end. What's left is all through-routes.
    const links: [number, number][] = [];
    const all: [number, number][] = [];
    for (let row = 0; row < R; row++) for (let c = 0; c < C; c++) {
      if (c + 1 < C) all.push([id(c, row), id(c + 1, row)]);
      if (row + 1 < R) all.push([id(c, row), id(c, row + 1)]);
    }
    const seen = new Uint8Array(R * C), stack = [id(sc, 0)];
    seen[stack[0]] = 1;
    const has = (a: number, b: number) => links.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
    while (stack.length) {
      const cur = stack[stack.length - 1], c = cur % C, row = Math.floor(cur / C);
      const opts = [[c + 1, row], [c - 1, row], [c, row + 1], [c, row - 1]].filter(([x, y]) => x >= 0 && y >= 0 && x < C && y < R && !seen[id(x, y)]);
      if (!opts.length) { stack.pop(); continue; }
      const [x, y] = opts[Math.floor(r() * opts.length)];
      seen[id(x, y)] = 1; links.push([cur, id(x, y)]); stack.push(id(x, y));
    }
    // shuffled, so the extra links (and any more the route check asks for later) open in no particular order
    const spare = all.filter(([a, b]) => !has(a, b));
    for (let i = spare.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [spare[i], spare[j]] = [spare[j], spare[i]]; }
    for (let k = Math.round(spare.length * 0.1); k > 0; k--) links.push(spare.pop()!);
    links.push([TS, id(sc, 0)], [id(fc, R - 1), TF]);
    /** The links with every dead end cut back: only lanes that lead somewhere. */
    const pruned = () => {
      const keep = links.slice();
      for (let again = true; again;) {
        again = false;
        for (let n = 0; n < R * C; n++) {
          const mine = keep.filter(([a, b]) => a === n || b === n);
          if (mine.length === 1) { keep.splice(keep.indexOf(mine[0]), 1); again = true; }
        }
      }
      return keep;
    };

    // 4. Each tile's lanes: one between every pair of its open sides. Opposite sides get a straight, sides that
    //    meet at a corner get a quarter circle round that corner, so every lane crosses a gate square-on and
    //    runs smoothly into whatever the next tile holds. A point every 2 m.
    const wigs = new Map<string, number>(); // each lane keeps its chicane however many times the park is rebuilt
    const makeEdges = (): Edge[] => {
      const keep = pruned(), made: Edge[] = [];
      for (let t = 0; t < R * C; t++) {
        const gs = keep.filter(([a, b]) => a === t || b === t).map(([a, b]) => gate(a, b));
        const ct = centre(t);
        for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
          const A = nodes[gs[i]], B = nodes[gs[j]];
          const bend = Math.hypot(B.x - A.x, B.z - A.z) < SP * 0.9;
          if (!bend && gs.length > 3) continue; // a four-way is all corners: nobody rides straight across one
          const L = bend ? (SP * Math.PI) / 4 : SP;
          const key = t + ':' + gs[i] + ':' + gs[j];
          if (!wigs.has(key)) wigs.set(key, between(0.2, 0.27) * SP * (r() < 0.5 ? 1 : -1));
          const n = Math.max(8, Math.round((L * 1.06) / STEP) + 1);
          made.push({
            a: gs[i], b: gs[j], kind: 'flat', n, px: new Float32Array(n), pz: new Float32Array(n), s: new Float32Array(n), base: new Float32Array(n),
            len: 0, cx: ct.x, cz: ct.z, bend, turn: bend ? Math.PI / 2 : 0, feat: bend ? 0 : gs.length === 2 ? 2 : 1, wig: wigs.get(key)!,
          });
        }
      }
      return made;
    };
    let edges = makeEdges();
    const shape = (e: Edge) => {
      const A = nodes[e.a], B = nodes[e.b];
      if (e.bend) {
        const kx = A.x + B.x - e.cx, kz = A.z + B.z - e.cz; // the tile corner the lane curls round
        for (let i = 0; i < e.n; i++) {
          const th = (i / (e.n - 1)) * Math.PI * 0.5, ca = Math.cos(th), sa = Math.sin(th);
          e.px[i] = kx + (A.x - kx) * ca + (B.x - kx) * sa;
          e.pz[i] = kz + (A.z - kz) * ca + (B.z - kz) * sa;
        }
      } else {
        const dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
        for (let i = 0; i < e.n; i++) {
          const t = i / (e.n - 1);
          // a chicane swings one way then the other, and still meets both gates square-on
          const off = e.kind === 'twisty' ? Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI) ** 2 * e.wig : 0;
          e.px[i] = A.x + dx * t + nx * off;
          e.pz[i] = A.z + dz * t + nz * off;
        }
      }
      e.len = 0;
      for (let i = 0; i < e.n; i++) { if (i) e.len += Math.hypot(e.px[i] - e.px[i - 1], e.pz[i] - e.pz[i - 1]); e.s[i] = e.len; }
    };

    // 5. Enough ways through. The park needs three routes that are mostly different lanes; while it has
    //    fewer, open another link and look again.
    let adj: number[][] = [];
    let out: number[][] = [];
    const wire = () => { adj = nodes.map(() => []); edges.forEach((e, i) => { adj[e.a].push(i); adj[e.b].push(i); }); };
    const reshape = () => { edges.forEach(shape); out = edges.map((e) => [leave(e, e.a), leave(e, e.b)]); };
    const fixed = (i: number) => edges[i].a === start || edges[i].b === fin || edges[i].b === start || edges[i].a === fin;
    const lad = (e: Edge) => (e.feat === 2 ? STRAIGHT : e.feat ? SPLIT : PLAIN);
    const step = (e: Edge, by: number): Kind | undefined => lad(e)[lad(e).indexOf(e.kind) + by];
    /** The fastest route, then the fastest that mostly avoids it, then one that mostly avoids both. */
    const topRoutes = (): Route[] => {
      const found: Route[] = [];
      const tax = new Float32Array(edges.length).fill(1);
      for (let k = 0; k < 7 && found.length < 3; k++) {
        const rt = bestRoute(nodes, edges, adj, out, start, fin, k ? tax : null);
        if (!rt) break;
        const share = (o: Route) => rt.edges.filter((e) => o.edges.includes(e)).length / rt.edges.length;
        if (!found.some((o) => share(o) > 0.66)) found.push(rt);
        for (const e of rt.edges) if (!fixed(e)) tax[e] *= 1.8;
      }
      return found.sort((a, b) => a.time - b.time);
    };
    wire(); reshape();
    let routes = topRoutes();
    while (routes.length < 3 && spare.length) {
      links.push(spare.pop()!);
      edges = makeEdges(); wire(); reshape();
      routes = topRoutes();
    }

    // 5b. Lane kinds. A first deal at random, then the balancing: while the three routes are too far apart,
    //     slow a lane on the quickest that the slowest doesn't use, or quicken one on the slowest. Each change
    //     is one step along the ladder of kinds, and it picks the lane furthest from the middle of the ladder
    //     first, so the park doesn't end up all boost pads or all mud.
    const deal: Kind[] = ['table', 'table', 'jump', 'jump', 'rollers', 'rollers', 'mud', 'boost', 'twisty', 'twisty'];
    const plain: Kind[] = ['flat', 'flat', 'flat', 'flat', 'mud', 'boost'];
    edges.forEach((e, i) => { const d = e.feat ? deal : plain; e.kind = fixed(i) && !e.feat ? 'flat' : d[Math.floor(r() * (e.feat === 1 ? d.length - 2 : d.length))]; });
    reshape();
    routes = topRoutes();
    const spread = (rs: Route[]) => (rs.length < 3 ? 9 : (rs[2].time - rs[0].time) / rs[0].time);
    let bestKinds = edges.map((e) => e.kind), bestSpread = spread(routes);
    for (let pass = 0; pass < 70 && bestSpread > 0.02 && routes.length >= 2; pass++) {
      const fast = routes[0];
      // every one-step change that could close the gap: slow a lane the quickest route has to itself,
      // or quicken a lane on a slower route that the quickest doesn't use
      const moves: [number, number][] = [];
      for (const e of fast.edges) if (!fixed(e) && step(edges[e], 1) && !routes.slice(1).every((o) => o.edges.includes(e))) moves.push([e, 1]);
      for (const o of routes.slice(1)) for (const e of o.edges) if (!fixed(e) && step(edges[e], -1) && !fast.edges.includes(e) && !moves.some((m) => m[0] === e)) moves.push([e, -1]);
      if (!moves.length) break;
      // try each, keep the one that leaves the routes closest (ties go to the lane furthest from the ladder's middle)
      let pick = -1, pickSpread = 9;
      for (let k = 0; k < moves.length; k++) {
        const e = edges[moves[k][0]], was = e.kind;
        e.kind = step(e, moves[k][1])!;
        shape(e);
        const sp = spread(topRoutes()) + Math.abs(LADDER.indexOf(e.kind) - 3) * 0.0006;
        if (sp < pickSpread) { pickSpread = sp; pick = k; }
        e.kind = was;
        shape(e);
      }
      // stuck on a plateau: take a random step rather than stop
      if (pickSpread >= spread(routes) - 1e-6) pick = Math.floor(r() * moves.length);
      const e = edges[moves[pick][0]];
      e.kind = step(e, moves[pick][1])!;
      reshape();
      routes = topRoutes();
      if (spread(routes) < bestSpread) { bestSpread = spread(routes); bestKinds = edges.map((x) => x.kind); }
    }
    edges.forEach((e, i) => { e.kind = bestKinds[i]; });
    reshape();
    routes = topRoutes();

    return { edges, routes, spread: spread(routes), open: pruned() };
  };
  // A race should be over in under half a minute, but not in a blink: a park whose quickest route is estimated
  // past 25 s, or under 16, counts against it.
  const score = (p: { routes: Route[]; spread: number }) => { const t = p.routes[0]?.time ?? 99; return p.spread + Math.max(0, t - 25, 16 - t) / 25; };
  let park = tryPark(0);
  for (let k = 1; k < 8 && score(park) > 0.04; k++) { const p = tryPark(k); if (score(p) < score(park)) park = p; }
  const { edges, routes, open } = park;
  const adj: number[][] = nodes.map(() => []);
  edges.forEach((e, i) => { adj[e.a].push(i); adj[e.b].push(i); });

  // 6. Heights along each lane: follow the ground, smoothed, pinned to the junction heights at both ends.
  for (const e of edges) {
    const raw = new Float32Array(e.n);
    for (let i = 0; i < e.n; i++) raw[i] = Math.max(dry, land(e.px[i], e.pz[i]));
    for (let i = 0; i < e.n; i++) {
      let v = 0, c = 0;
      for (let k = -5; k <= 5; k++) { const j = i + k; if (j >= 0 && j < e.n) { v += raw[j]; c++; } }
      e.base[i] = v / c;
    }
    const da = nodes[e.a].y - e.base[0], db = nodes[e.b].y - e.base[e.n - 1];
    // ease into each junction's height over the last 16 m, and never dip into the water doing it
    for (let i = 0; i < e.n; i++) e.base[i] = Math.max(dry, e.base[i] + da * (1 - smooth(0, 16, e.s[i])) + db * (1 - smooth(0, 16, e.len - e.s[i])));
  }

  // 7. Seconds to the finish from every junction (for standings while watching), boost pads, and things to hit.
  const toGo = new Float32Array(nodes.length).fill(1e9);
  toGo[fin] = 0;
  for (let pass = 0; pass < nodes.length; pass++) for (const e of edges) {
    const c = e.len / PACE[e.kind] + e.turn * TURN_COST;
    if (toGo[e.b] + c < toGo[e.a]) toGo[e.a] = toGo[e.b] + c;
    if (toGo[e.a] + c < toGo[e.b]) toGo[e.b] = toGo[e.a] + c;
  }
  const straight = new Int32Array(R * C).fill(-1);
  edges.forEach((e, i) => { if (!e.bend) straight[Math.round(e.cz / SP + (R - 1) / 2) * C + Math.round(e.cx / SP + (C - 1) / 2)] = i; });
  const pads: Pad[] = [];
  for (const e of edges) if (e.kind === 'boost') for (const t of [0.3, 0.7]) {
    const i = Math.round(t * (e.n - 1));
    pads.push({ x: e.px[i], z: e.pz[i], h: Math.atan2(e.px[i + 1] - e.px[i - 1], e.pz[i + 1] - e.pz[i - 1]) });
  }
  const laneDist = (ox: number, oz: number) => {
    let best = 1e18;
    for (const e of edges) for (let i = 0; i < e.n; i += 2) best = Math.min(best, (e.px[i] - ox) ** 2 + (e.pz[i] - oz) ** 2);
    return Math.sqrt(best);
  };
  const obstacles: Obstacle[] = [];
  // Closed sides: every side of a tile in use that isn't a gate is taped off, with hay bales along the tape.
  const wallList: number[] = [];
  {
    const used = new Uint8Array(R * C), gates = new Set<string>(), done = new Set<string>();
    for (const [a, b] of open) { if (a < R * C) used[a] = 1; if (b < R * C) used[b] = 1; gates.add(Math.min(a, b) + ':' + Math.max(a, b)); }
    for (let t = 0; t < R * C; t++) {
      if (!used[t]) continue;
      const c = t % C, row = Math.floor(t / C), ct = centre(t), h = SP / 2;
      const sides: [number, number, number, number, number][] = [ // the tile beyond, then the side's two ends
        [c + 1 < C ? t + 1 : -1, ct.x + h, ct.z - h, ct.x + h, ct.z + h],
        [c > 0 ? t - 1 : -2, ct.x - h, ct.z - h, ct.x - h, ct.z + h],
        [row + 1 < R ? t + C : t === id(fc, R - 1) ? TF : -3, ct.x - h, ct.z + h, ct.x + h, ct.z + h],
        [row > 0 ? t - C : t === id(sc, 0) ? TS : -4, ct.x - h, ct.z - h, ct.x + h, ct.z - h],
      ];
      for (const [nb, ax, az, bx, bz] of sides) {
        const key = nb < 0 ? t + ':' + nb : Math.min(t, nb) + ':' + Math.max(t, nb);
        if (gates.has(key) || done.has(key)) continue;
        done.add(key);
        wallList.push(ax, az, bx, bz);
        for (let d = 3.5; d < SP - 3; d += 5.2) {
          const ox = ax + ((bx - ax) * d) / SP, oz = az + ((bz - az) * d) / SP;
          if (laneDist(ox, oz) > HALF_W + 2) obstacles.push({ x: ox, z: oz, r: 0.7, kind: r() < 0.8 ? 'bale' : 'tyres', s: 1 });
        }
      }
    }
  }
  // hay bales and tyre stacks here and there beside the lanes (never where another lane runs)
  for (const e of edges) for (const t of [0.22, 0.5, 0.78]) {
    if (r() < 0.45) continue;
    const i = Math.round(t * (e.n - 1)), hx = e.px[i + 1] - e.px[i - 1], hz = e.pz[i + 1] - e.pz[i - 1], l = Math.hypot(hx, hz) || 1;
    const side = r() < 0.5 ? 1 : -1, off = HALF_W + 1.4;
    const ox = e.px[i] - (hz / l) * off * side, oz = e.pz[i] + (hx / l) * off * side;
    if (laneDist(ox, oz) > HALF_W + 0.9) obstacles.push({ x: ox, z: oz, r: 0.7, kind: r() < 0.6 ? 'bale' : 'tyres', s: 1 });
  }
  // trees and rocks out in the infield and round the outside, in clumps, clear of every lane
  const n4 = makeNoise(hash('woods/' + day));
  const want = Math.round(((x1 - x0) * (z1 - z0)) / 300);
  for (let k = 0; k < want; k++) {
    const ox = x0 + 6 + r() * (x1 - x0 - 12), oz = z0 + 6 + r() * (z1 - z0 - 12);
    const kind = theme.props[Math.floor(r() * theme.props.length)];
    const scale = 0.8 + r() * 0.7, keep = r();
    if (kind === 'mesa') continue;
    if (keep > smooth(0.3, 0.7, n4(ox / 55, oz / 55)) * 0.9 + 0.1) continue;
    if (laneDist(ox, oz) < HALF_W + 4.5) continue;
    const big = kind === 'rock' || kind === 'ice' || kind === 'spire';
    obstacles.push({ x: ox, z: oz, r: (big ? 1.25 : 0.55) * scale, kind, s: scale });
  }

  return {
    day, num, theme, nodes, edges, start, fin, startH: 0, routes, toGo,
    x0, x1, z0, z1, SP, C, straight, walls: Float32Array.from(wallList), cx: 0, cz: 0, rad: Math.max(x1 - x0, z1 - z0) / 2, pads, obstacles, land,
    grid: null, bins: null, lane: null,
  };
}

// ---------------------------------------------------------------- where am I

function laneIndex(t: Track): LaneIndex {
  if (t.lane) return t.lane;
  const cell = 16, w = Math.ceil((t.x1 - t.x0) / cell), h = Math.ceil((t.z1 - t.z0) / cell);
  const lists: number[][] = Array.from({ length: w * h }, () => []);
  const pe: number[] = [], pi: number[] = [];
  t.edges.forEach((e, ei) => {
    for (let i = 0; i < e.n; i++) {
      const bi = Math.floor((e.px[i] - t.x0) / cell), bj = Math.floor((e.pz[i] - t.z0) / cell);
      if (bi >= 0 && bj >= 0 && bi < w && bj < h) lists[bj * w + bi].push(pe.length);
      pe.push(ei); pi.push(i);
    }
  });
  t.lane = { cell, w, h, lists: lists.map((l) => Int32Array.from(l)), pe: Int32Array.from(pe), pi: Int32Array.from(pi) };
  return t.lane;
}

/** Filled by near(): distance to the nearest lane's centreline, which lane, how far along it, and its heading there. */
export const NEAR = { d: 1e9, e: -1, s: 0, x: 0, z: 0, h: 0 };

/** The nearest lane to a point, looking up to about 16 m away (further than that, d comes back huge). */
export function near(t: Track, x: number, z: number) {
  const L = laneIndex(t);
  const bi = Math.floor((x - t.x0) / L.cell), bj = Math.floor((z - t.z0) / L.cell);
  let bd = 1e18, be = -1, bp = 0;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const i = bi + di, j = bj + dj;
    if (i < 0 || j < 0 || i >= L.w || j >= L.h) continue;
    const list = L.lists[j * L.w + i];
    for (let k = 0; k < list.length; k++) {
      const e = t.edges[L.pe[list[k]]], p = L.pi[list[k]];
      const d = (e.px[p] - x) ** 2 + (e.pz[p] - z) ** 2;
      if (d < bd) { bd = d; be = L.pe[list[k]]; bp = p; }
    }
  }
  NEAR.e = be;
  if (be < 0) { NEAR.d = 1e9; return NEAR; }
  // slide along the two segments either side of that point for the true nearest spot
  const e = t.edges[be];
  let best = 1e18;
  for (let i = Math.max(0, bp - 1); i <= Math.min(e.n - 2, bp); i++) {
    const ax = e.px[i], az = e.pz[i], dx = e.px[i + 1] - ax, dz = e.pz[i + 1] - az, l2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const qx = ax + dx * f, qz = az + dz * f, d = (x - qx) ** 2 + (z - qz) ** 2;
    if (d < best) { best = d; NEAR.s = e.s[i] + Math.sqrt(l2) * f; NEAR.x = qx; NEAR.z = qz; NEAR.h = Math.atan2(dx, dz); }
  }
  NEAR.d = Math.sqrt(best);
  return NEAR;
}

/** What a lane's kind builds on top of its base height, `s` metres along. */
function feature(e: Edge, s: number) {
  if (e.kind === 'table') {
    // tabletop jumps: up a ramp, across a flat top, down the far side. They ride the same from either end.
    const tops = e.len > 96 ? [e.len * 0.32, e.len * 0.68] : [e.len * 0.5];
    for (const c of tops) {
      const u = Math.abs(s - c);
      if (u < 13) return 2.3 * (u < 4 ? 1 : 1 - (u - 4) / 9);
    }
    return 0;
  }
  if (e.kind === 'jump') {
    // a double: two sharp humps with a gap between. Carry speed and you clear it; roll it and you ride both.
    const u = Math.abs(Math.abs(s - e.len * 0.5) - 8.5);
    return u < 6 ? 1.8 * (1 - u / 6) : 0;
  }
  if (e.kind === 'rollers') {
    const run = e.len - 20;
    if (s < 10 || s > e.len - 10 || run < 12) return 0;
    return 0.95 * (0.5 - 0.5 * Math.cos(((s - 10) / (run / Math.max(1, Math.round(run / 12)))) * Math.PI * 2));
  }
  return 0;
}

const SH = { d: 0, k: 0 };
/** Ground height with the lanes cut in: level across a lane, easing into open ground beside it. */
function shaped(t: Track, x: number, z: number) {
  const ground = t.land(x, z);
  // the start and finish are round pads
  let pad = 1e9, padY = 0;
  for (const n of [t.nodes[t.start], t.nodes[t.fin]]) {
    const d = Math.hypot(n.x - x, n.z - z) - (NODE_R - HALF_W);
    if (d < pad) { pad = d; padY = n.y; }
  }
  const nr = near(t, x, z);
  let d = pad, lane = padY, k = 1;
  if (nr.e >= 0 && nr.d < pad) {
    const e = t.edges[nr.e];
    const f = Math.min(e.n - 1.001, nr.s / (e.len / (e.n - 1))), i = Math.floor(f);
    let lift = feature(e, nr.s) * (1 - smooth(HALF_W - 0.5, HALF_W + 2.5, nr.d));
    const nd = nr.d, ns = nr.s;
    // a jump keeps its whole shape even where a lane splitting off the straight runs closer
    const ci = Math.floor(x / t.SP + t.C / 2), cj = Math.floor(z / t.SP + t.C / 2);
    const si = ci >= 0 && cj >= 0 && ci < t.C && cj < t.C ? t.straight[cj * t.C + ci] : -1;
    if (si >= 0 && si !== nr.e && t.edges[si].kind !== 'twisty') {
      const e2 = t.edges[si], A = t.nodes[e2.a], B = t.nodes[e2.b], ux = (B.x - A.x) / e2.len, uz = (B.z - A.z) / e2.len;
      const s2 = (x - A.x) * ux + (z - A.z) * uz, d2 = Math.abs((x - A.x) * uz - (z - A.z) * ux);
      if (s2 > 0 && s2 < e2.len) lift = Math.max(lift, feature(e2, s2) * (1 - smooth(HALF_W - 0.5, HALF_W + 2.5, d2)));
    }
    lane = e.base[i] + (e.base[i + 1] - e.base[i]) * (f - i) + lift;
    d = nd;
    if (e.kind === 'mud') k = MUD_K + (1 - MUD_K) * (1 - smooth(3, 9, Math.min(ns, e.len - ns))); // mud stops short of the gates
  }
  SH.d = Math.max(0, d);
  SH.k = k * (1 - smooth(HALF_W - 0.5, HALF_W + 3, d));
  return lane + (ground - lane) * smooth(HALF_W + 1.5, HALF_W + 13, d);
}

/** The height grid the game rides and draws: both use exactly these numbers, so wheels never sink or float. */
export function buildGrid(t: Track): Grid {
  if (t.grid) return t.grid;
  const w = Math.ceil((t.x1 - t.x0) / CELL) + 1, h = Math.ceil((t.z1 - t.z0) / CELL) + 1;
  const y = new Float32Array(w * h), d = new Float32Array(w * h), k = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    y[j * w + i] = shaped(t, t.x0 + i * CELL, t.z0 + j * CELL);
    d[j * w + i] = SH.d; k[j * w + i] = SH.k;
  }
  t.grid = { x0: t.x0, z0: t.z0, w, h, y, d, k };
  // obstacles by map square, so the bike only tests the few around it
  const bw = Math.ceil((t.x1 - t.x0) / BIN), bh = Math.ceil((t.z1 - t.z0) / BIN);
  const lists: number[][] = Array.from({ length: bw * bh }, () => []);
  t.obstacles.forEach((o, n) => {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const bi = Math.floor((o.x - t.x0) / BIN) + di, bj = Math.floor((o.z - t.z0) / BIN) + dj;
      if (bi >= 0 && bj >= 0 && bi < bw && bj < bh) lists[bj * bw + bi].push(n);
    }
  });
  t.bins = lists.map((l) => Int32Array.from(l));
  return t.grid;
}

const NONE = new Int32Array(0);
/** Obstacles in and around the map square holding this point. */
export function obstaclesNear(t: Track, x: number, z: number): Int32Array {
  if (!t.bins) buildGrid(t);
  const bw = Math.ceil((t.x1 - t.x0) / BIN);
  const bi = Math.floor((x - t.x0) / BIN), bj = Math.floor((z - t.z0) / BIN);
  return (bi >= 0 && bj >= 0 && bi < bw && t.bins![bj * bw + bi]) || NONE;
}

function gridAt(g: Grid, a: Float32Array, x: number, z: number) {
  let u = (x - g.x0) / CELL, v = (z - g.z0) / CELL;
  u = u < 0 ? 0 : u > g.w - 1.001 ? g.w - 1.001 : u;
  v = v < 0 ? 0 : v > g.h - 1.001 ? g.h - 1.001 : v;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const k = j * g.w + i;
  const p00 = a[k], p10 = a[k + 1], p01 = a[k + g.w], p11 = a[k + g.w + 1];
  // the same two triangles per cell the terrain mesh is drawn with
  return fu + fv <= 1 ? p00 + (p10 - p00) * fu + (p01 - p00) * fv : p11 + (p01 - p11) * (1 - fu) + (p10 - p11) * (1 - fv);
}

export const heightAt = (t: Track, x: number, z: number) => gridAt(t.grid ?? buildGrid(t), (t.grid as Grid).y, x, z);
/** How fast the ground is here: 1 on a lane, 0 on open ground, in between in mud. */
export const surfaceAt = (t: Track, x: number, z: number) => gridAt(t.grid ?? buildGrid(t), (t.grid as Grid).k, x, z);
/** Distance from the nearest lane's centreline (junction pads count as lane), from the grid. */
export const roadDist = (t: Track, x: number, z: number) => gridAt(t.grid ?? buildGrid(t), (t.grid as Grid).d, x, z);

export const startOf = (t: Track) => ({ x: t.nodes[t.start].x, z: t.nodes[t.start].z, h: t.startH });
export const finishOf = (t: Track) => ({ x: t.nodes[t.fin].x, z: t.nodes[t.fin].z });
export const FINISH_R = 8.5;
/** Inside the finish circle. */
export const atFinish = (t: Gate, x: number, z: number, slack = 0) => Math.hypot(x - t.nodes[t.fin].x, z - t.nodes[t.fin].z) < FINISH_R + slack;
export const inWorld = (t: Gate, x: number, z: number, pad = 5) => x > t.x0 + pad && x < t.x1 - pad && z > t.z0 + pad && z < t.z1 - pad;

/** Estimated seconds from here to the finish, by the lane you're nearest. */
export function remaining(t: Track, x: number, z: number) {
  const nr = near(t, x, z);
  if (nr.e < 0) return 1e6;
  const e = t.edges[nr.e], pace = PACE[e.kind];
  return Math.min(t.toGo[e.a] + nr.s / pace, t.toGo[e.b] + (e.len - nr.s) / pace);
}

/** A route's centreline as x,z pairs in riding order: what the test rider follows. */
export function routeLine(t: Track, rt: Route): Float32Array {
  const out: number[] = [];
  rt.edges.forEach((ei, k) => {
    const e = t.edges[ei];
    for (let i = 0; i < e.n; i++) { const j = rt.dirs[k] > 0 ? i : e.n - 1 - i; out.push(e.px[j], e.pz[j]); }
  });
  return Float32Array.from(out);
}

// ---------------------------------------------------------------- checking a run (server and game)

export interface Pt { x: number; z: number; state: number }
const MAX_MOVE = 46 * 1.3 * 0.1 + 0.6; // metres per 10 Hz sample a boosted bike can cover downhill, with rounding slack

/**
 * A run is believable when it starts at the gate, ends in the finish circle, stays on the map and never
 * moves faster than a boosted bike can. Which lanes it took is the rider's business.
 */
export function checkRun(t: Gate, pts: Pt[], ms: number, maxSamples: number): string | null {
  if (pts.length < 100) return 'too short';
  if (pts.length > maxSamples) return 'too long';
  if (!Number.isFinite(ms) || ms < (pts.length - 2) * 100 - 1 || ms > pts.length * 100 + 50) return 'bad time'; // 100 ms a sample
  const s = t.nodes[t.start];
  if (Math.hypot(pts[0].x - s.x, pts[0].z - s.z) > 3) return 'bad start';
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k];
    if (!inWorld(t, p.x, p.z, -12)) return 'off the map';
    if (k === 0) continue;
    const q = pts[k - 1];
    if (q.state === 2 && p.state !== 2) continue; // put back on the lane after a wipeout: the game picks where
    if (Math.hypot(p.x - q.x, p.z - q.z) > MAX_MOVE) return 'too fast';
  }
  const e = pts[pts.length - 1];
  if (!atFinish(t, e.x, e.z, 0.8)) return 'not finished'; // replays are stored to the nearest 10 cm
  return null;
}

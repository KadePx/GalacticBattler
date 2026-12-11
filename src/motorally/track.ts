// Moto Rally's daily track: a race from A to B along a dirt road that winds through the valleys of one of
// six kinds of country. Pure and seeded by the UTC date, so everyone gets the same map and the server can
// rebuild it to check runs. No three.js here: the game draws what this file describes.
//
// The road is the easy way, not the only way. Leave it and the ground is slower and rises into ridges,
// woods and water, so a shortcut over the top is shorter but may not be quicker. Forward is (sin h, cos h).

export const HALF_W = 5.5; // road half-width, metres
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
  offMax: number; // top speed off the road
  hill: number; // how tall the country is, metres
  rim: number; // far beyond the track the land rises to this (mountains) or, if negative, sinks (sea)
  // look
  sky: [number, number, number]; // top, middle, horizon (also the fog)
  sun: number; sunPower: number; hemiSky: number; hemiGround: number;
  ground: [number, number, number]; // low, high, steep
  road: number; edge: number; verge: number;
  water?: number;
  dust: number;
  props: string[]; // what stands beside the road
}

export const THEMES: Theme[] = [
  {
    id: 'desert', name: 'Dust Canyon', grip: 1, offMax: 22, hill: 13, rim: 46,
    sky: [0x40357f, 0xd9799a, 0xf4ae86], sun: 0xffdcb0, sunPower: 2.3, hemiSky: 0xffe4cc, hemiGround: 0x5a3a4e,
    ground: [0xe0a46c, 0xd58a55, 0xb4553a], road: 0x8a6a58, edge: 0xf6e2c0, verge: 0xc98f5e, dust: 0xd9b48a,
    props: ['cactus', 'rock', 'mesa'],
  },
  {
    id: 'alpine', name: 'Pine Ridge', grip: 1, offMax: 21, hill: 20, rim: 70,
    sky: [0x2f6fb5, 0x8fc4ea, 0xd6ecf2], sun: 0xfff2d6, sunPower: 2.4, hemiSky: 0xdff1ff, hemiGround: 0x3e5a3a,
    ground: [0x6fae52, 0x4f8f47, 0x8a8f96], road: 0x7a6248, edge: 0xe9e2cf, verge: 0x8f9a5a, water: 0x3a8fc4, dust: 0xb59a78,
    props: ['pine', 'pine', 'rock'],
  },
  {
    id: 'snow', name: 'Frost Pass', grip: 0.72, offMax: 19, hill: 17, rim: 80,
    sky: [0x3a5a9a, 0xa9c6e8, 0xe6eef5], sun: 0xfff6ea, sunPower: 2.0, hemiSky: 0xf0f6ff, hemiGround: 0x6a7a96,
    ground: [0xf2f6fb, 0xdfe9f3, 0x8d9bb0], road: 0xb9d3e6, edge: 0xff6b5a, verge: 0xe4edf5, dust: 0xffffff,
    props: ['snowpine', 'snowpine', 'ice'],
  },
  {
    id: 'volcano', name: 'Ember Fields', grip: 0.95, offMax: 20, hill: 16, rim: 60,
    sky: [0x1a0f1f, 0x6a2030, 0xc8502e], sun: 0xff9a5a, sunPower: 2.0, hemiSky: 0xff9a70, hemiGround: 0x2a1420,
    ground: [0x3b3238, 0x2a2429, 0x191418], road: 0x7a6a70, edge: 0xff8a3c, verge: 0x4a3e44, water: 0xff5a1e, dust: 0x6a5a5a,
    props: ['spire', 'ember', 'rock'],
  },
  {
    id: 'coast', name: 'Palm Coast', grip: 1, offMax: 19, hill: 8, rim: -9,
    sky: [0x1f7fd0, 0x7fd0f0, 0xcff2f0], sun: 0xfff4d0, sunPower: 2.5, hemiSky: 0xe0fbff, hemiGround: 0x4a7a6a,
    ground: [0xf0dca0, 0x8cc26a, 0xb9a070], road: 0x9a8a78, edge: 0xffffff, verge: 0xe6cf92, water: 0x2aa6c8, dust: 0xf0dca0,
    props: ['palm', 'palm', 'rock'],
  },
  {
    id: 'autumn', name: 'Maple Hollow', grip: 0.95, offMax: 21, hill: 15, rim: 50,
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

// ---------------------------------------------------------------- the track

export interface Ramp { i: number; x: number; z: number; h: number; len: number; half: number; rise: number }
export interface Pad { i: number; x: number; z: number; h: number }
export interface Obstacle { x: number; z: number; r: number; kind: string; s: number }
export interface Trail { ax: number; az: number; bx: number; bz: number }
export interface Grid { x0: number; z0: number; w: number; h: number; y: Float32Array; d: Float32Array; k: Float32Array } // height, metres from the road, how fast the surface is (1 road .. 0 rough)

export interface Track {
  day: string; num: number; theme: Theme;
  n: number; // points along the road
  px: Float32Array; pz: Float32Array; // centreline
  hd: Float32Array; // heading at each point
  road: Float32Array; // road height at each point
  curv: Float32Array; // 1 / turn radius
  len: number; // metres of road from start line to finish line
  startI: number; finI: number; // the start and finish lines (the road runs on a little either side)
  x0: number; x1: number; z0: number; z1: number; // the edge of the world: ride past it and you're put back
  cx: number; cz: number; rad: number; // middle and reach, for cameras and maps
  ramps: Ramp[]; pads: Pad[]; obstacles: Obstacle[];
  trails: Trail[]; // rough tracks that cut across the big bends
  trailDist: (x: number, z: number) => number;
  land: (x: number, z: number, d: number) => number; // open country height, d metres from the road
  grid: Grid | null; // built on demand: the game needs it, the server doesn't
  bins: Int32Array[] | null; // obstacles by map square, built with the grid
}

const N = 940;
const STEP = 1.4; // metres between road points
const MARGIN = 85; // country either side of the road's furthest reach
const BIN = 24;
export const TRAIL_K = 0.35; // a trail is this much of the way from rough-ground speed to road speed
export const TRAIL_HALF = 2.3;

const smooth = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

export function genTrack(day: string): Track {
  const r = rng(hash('rally/' + day));
  const num = trackNum(day);
  const theme = themeFor(num);

  // 1. The road: walk forward, letting the heading swing left and right. A few slow waves make the big
  //    bends, quicker ones the kinks. Heading never passes 78 degrees off "north", so the road can't cross itself.
  const waves: [number, number, number][] = [];
  for (const [k, a] of [[1.5 + r(), 0.75], [2.6 + r() * 1.4, 0.7], [4.5 + r() * 2, 0.4], [7.5 + r() * 3, 0.22]] as const) {
    waves.push([k, a * (0.6 + r() * 0.8), r() * Math.PI * 2]);
  }
  const headingAt = (i: number, scale: number) => {
    let h = 0;
    for (const [k, a, ph] of waves) h += a * Math.sin((i / N) * Math.PI * 2 * k + ph);
    const ease = smooth(0, 60, i) * smooth(0, 50, N - 1 - i); // straight off the line and into the finish
    return 1.36 * Math.tanh(h * scale) * ease;
  };
  // Tightest bend a bike can take is about 19 m: if the waves ask for sharper, calm them all down a little.
  let scale = 1.15;
  for (let tries = 0; tries < 12; tries++) {
    let worst = 0;
    for (let i = 4; i < N - 4; i++) worst = Math.max(worst, Math.abs(headingAt(i + 4, scale) - headingAt(i - 4, scale)) / (8 * STEP));
    if (worst <= 1 / 20) break;
    scale *= 0.9;
  }
  const flip = r() < 0.5 ? -1 : 1;
  const px = new Float32Array(N), pz = new Float32Array(N), hd = new Float32Array(N), curv = new Float32Array(N);
  let x = 0, z = 0;
  for (let i = 0; i < N; i++) {
    const h = headingAt(i, scale) * flip;
    hd[i] = h; px[i] = x; pz[i] = z;
    x += Math.sin(h) * STEP; z += Math.cos(h) * STEP;
  }
  // centre the map on the road
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < N; i++) { x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); z0 = Math.min(z0, pz[i]); z1 = Math.max(z1, pz[i]); }
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (let i = 0; i < N; i++) { px[i] -= mx; pz[i] -= mz; }
  x0 -= mx + MARGIN; x1 += MARGIN - mx; z0 -= mz + MARGIN; z1 += MARGIN - mz;
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 4), b = Math.min(N - 1, i + 4);
    curv[i] = (hd[b] - hd[a]) / ((b - a) * STEP);
  }
  const startI = 14, finI = N - 34;

  // 1b. Shortcuts: where the road swings wide, a rough trail runs straight across the bend. Pick the two or
  //     three that save the most road, none overlapping.
  const trails: Trail[] = [];
  {
    const cands: { i: number; j: number; save: number }[] = [];
    for (let i = startI + 40; i < finI - 110; i += 8) for (let j = i + 90; j <= Math.min(i + 260, finI - 20); j += 8) {
      const chord = Math.hypot(px[j] - px[i], pz[j] - pz[i]), by = (j - i) * STEP;
      if (chord < 60 || chord > by * 0.66) continue;
      // the middle of the trail must be well clear of the road, or it isn't a shortcut at all
      const cx = (px[i] + px[j]) / 2, cz = (pz[i] + pz[j]) / 2;
      let clear = 1e9;
      for (let k = i; k <= j; k += 4) clear = Math.min(clear, Math.hypot(px[k] - cx, pz[k] - cz));
      if (clear < 30) continue;
      if (by - chord > 120) continue; // a trail that saved more than this would make the road pointless
      cands.push({ i, j, save: by - chord });
    }
    cands.sort((a, b) => b.save - a.save);
    const used: [number, number][] = [];
    for (const c of cands) {
      if (trails.length >= 3) break;
      if (used.some(([a, b]) => c.i < b + 20 && c.j > a - 20)) continue;
      used.push([c.i, c.j]);
      trails.push({ ax: px[c.i], az: pz[c.i], bx: px[c.j], bz: pz[c.j] });
    }
  }
  const trailDist = (wx: number, wz: number) => {
    let best = 1e9;
    for (const t of trails) {
      const dx = t.bx - t.ax, dz = t.bz - t.az;
      const f = Math.max(0, Math.min(1, ((wx - t.ax) * dx + (wz - t.az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(wx - t.ax - dx * f, wz - t.az - dz * f));
    }
    return best;
  };

  // 2. The country. Layered noise for hills, and the land climbs as you leave the road: the road runs in the
  //    valleys, so cutting a corner means going over whatever stands inside the bend. How tall that is varies
  //    from place to place, which is what makes some shortcuts worth it and others not.
  const n1 = makeNoise(hash('land/' + day)), n2 = makeNoise(hash('detail/' + day)), n3 = makeNoise(hash('ridge/' + day));
  const n5 = makeNoise(hash('ponds/' + day)), wet = waterLevel(theme);
  const halfSpan = Math.max(x1 - x0, z1 - z0) / 2;
  const land = (wx: number, wz: number, d: number) => {
    const base = n1(wx / 130, wz / 130) * 0.6 + n1(wx / 55 + 40, wz / 55 - 17) * 0.28 + n2(wx / 23, wz / 23) * 0.12;
    let y = (Math.pow(base, 1.5) - 0.2) * theme.hill * 1.5;
    const gap = n3(wx / 70 + 5, wz / 70 - 3); // low here = a pass through the high ground
    const td = trailDist(wx, wz); // a trail is a notch through the high ground: still a climb, but less of one
    y += smooth(14, 80, d) * theme.hill * 2 * smooth(0.25, 0.7, gap) * (0.55 + 0.45 * smooth(6, 34, td));
    // lakes (or lava) lie in some of the hollows away from the road: a pass isn't always dry
    if (wet > -1e8) {
      const pond = smooth(0.6, 0.76, n5(wx / 48 - 11, wz / 48 + 7)) * smooth(22, 55, d) * smooth(7, 24, td);
      y += (wet - 1.6 - y) * pond;
    }
    // the edge of the map is a natural wall: cliffs on land, open sea on the coast
    const far = Math.max(Math.abs(wx) - (x1 - 20), Math.abs(wz) - (z1 - 20));
    if (theme.rim >= 0) { const e = smooth(-28, 6, far); y += e * e * 32; }
    if (far > 0) {
      const k = Math.min(1, far / 200), kk = k * k * (3 - 2 * k);
      y = theme.rim >= 0 ? y + kk * theme.rim * (0.5 + n1(wx / 90 - 9, wz / 90 + 31)) : y * (1 - kk) + theme.rim * kk;
    }
    return y;
  };

  // 3. The road follows the valley floor, smoothed so it rolls rather than jolts, and stays out of the water.
  const dry = waterLevel(theme) + 1.4;
  let road = new Float32Array(N);
  for (let i = 0; i < N; i++) road[i] = Math.max(dry, land(px[i], pz[i], 0) * 0.8);
  for (let pass = 0; pass < 3; pass++) {
    const out = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let v = 0, c = 0;
      for (let k = -9; k <= 9; k++) { const j = i + k; if (j >= 0 && j < N) { v += road[j]; c++; } }
      out[i] = v / c;
    }
    road = out;
  }

  // 4. Ramps and boost pads on the road.
  const straight = (i: number, span: number, radius: number) => {
    for (let k = -span; k <= span; k++) if (Math.abs(curv[Math.max(0, Math.min(N - 1, i + k))]) > 1 / radius) return false;
    return true;
  };
  const taken: number[] = [];
  const free = (i: number, gap: number) => i > startI + 60 && i < finI - 50 && taken.every((t) => Math.abs(t - i) > gap);
  const ramps: Ramp[] = [];
  const pads: Pad[] = [];
  const wantRamps = 2 + Math.floor(r() * 3), wantPads = 4 + Math.floor(r() * 3);
  for (let tries = 0; tries < 400 && ramps.length < wantRamps; tries++) {
    const i = Math.floor(r() * N);
    if (!free(i, 90) || !straight(i + 10, 20, 70)) continue;
    taken.push(i);
    ramps.push({ i, x: px[i], z: pz[i], h: hd[i], len: 9, half: 4.2, rise: 2.4 });
  }
  for (let tries = 0; tries < 400 && pads.length < wantPads; tries++) {
    const i = Math.floor(r() * N);
    if (!free(i, 45) || Math.abs(curv[i]) > 1 / 45) continue;
    taken.push(i);
    const off = (r() - 0.5) * 5;
    pads.push({ i, x: px[i] - Math.cos(hd[i]) * off, z: pz[i] + Math.sin(hd[i]) * off, h: hd[i] });
  }
  ramps.sort((a, b) => a.i - b.i);
  pads.sort((a, b) => a.i - b.i);

  // 5. Trees and rocks over the whole map, in clumps (thick woods here, open ground there), never on the road.
  //    Placed against the road with a coarse search, so the server gets the same list without the height grid.
  const obstacles: Obstacle[] = [];
  const n4 = makeNoise(hash('woods/' + day));
  const area = (x1 - x0) * (z1 - z0);
  const want = Math.round(area / 330);
  for (let k = 0; k < want; k++) {
    const ox = x0 + 6 + r() * (x1 - x0 - 12), oz = z0 + 6 + r() * (z1 - z0 - 12);
    const kind = theme.props[Math.floor(r() * theme.props.length)];
    const scale = 0.8 + r() * 0.7, keep = r();
    if (kind === 'mesa') continue; // far scenery only
    if (keep > smooth(0.3, 0.7, n4(ox / 60, oz / 60)) * 0.95 + 0.05) continue;
    let near = 1e18;
    for (let i = 0; i < N; i += 2) near = Math.min(near, (px[i] - ox) ** 2 + (pz[i] - oz) ** 2);
    if (near < (HALF_W + 2.6) ** 2 || trailDist(ox, oz) < 4.6) continue;
    const big = kind === 'rock' || kind === 'ice' || kind === 'spire';
    obstacles.push({ x: ox, z: oz, r: (big ? 1.25 : 0.55) * scale, kind, s: scale });
  }

  return {
    day, num, theme, n: N, px, pz, hd, road, curv, len: (finI - startI) * STEP, startI, finI,
    x0, x1, z0, z1, cx: 0, cz: 0, rad: halfSpan, ramps, pads, obstacles, trails, trailDist, land, grid: null, bins: null,
  };
}

// ---------------------------------------------------------------- where am I

/** Filled by locate(): nearest road point, the fraction on to the next, and metres to the right of the centreline. */
export const LOC = { i: 0, f: 0, d: 0 };

/** Nearest point on the road, looking `span` points either side of `near`. */
export function locate(t: Track, x: number, z: number, near: number, span: number) {
  let bi = 0, bf = 0, bd = 1e18;
  const a0 = Math.max(0, near - span), a1 = Math.min(N - 2, near + span);
  for (let i = a0; i <= a1; i++) {
    const ax = t.px[i], az = t.pz[i], dx = t.px[i + 1] - ax, dz = t.pz[i + 1] - az;
    const l2 = dx * dx + dz * dz;
    let f = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const ex = x - ax - dx * f, ez = z - az - dz * f;
    const d = ex * ex + ez * ez;
    if (d < bd) { bd = d; bi = i; bf = f; }
  }
  const dx = t.px[bi + 1] - t.px[bi], dz = t.pz[bi + 1] - t.pz[bi];
  const cross = (x - t.px[bi]) * -dz + (z - t.pz[bi]) * dx; // right of travel is (-fz, fx)
  LOC.d = Math.sqrt(bd) * (cross < 0 ? -1 : 1);
  LOC.i = bi; LOC.f = bf;
  return LOC;
}

/** Roughly the nearest road point from anywhere on the map: a starting guess for locate(). */
export function guess(t: Track, x: number, z: number) {
  let bi = 0, bd = 1e18;
  for (let i = 0; i < N; i += 6) {
    const d = (t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2;
    if (d < bd) { bd = d; bi = i; }
  }
  return bi;
}

/** Ground height with the road cut in: flat across the road, easing into open country beside it. */
function shaped(t: Track, x: number, z: number, out: { d: number }) {
  const l = locate(t, x, z, guess(t, x, z), 14);
  const rh = t.road[l.i] + (t.road[l.i + 1] - t.road[l.i]) * l.f;
  const d = Math.abs(l.d);
  out.d = d;
  return rh + (t.land(x, z, d) - rh) * smooth(HALF_W + 1.5, HALF_W + 24, d);
}

/** The height grid the game rides and draws: both use exactly these numbers, so wheels never sink or float. */
export function buildGrid(t: Track): Grid {
  if (t.grid) return t.grid;
  const w = Math.ceil((t.x1 - t.x0) / CELL) + 1, h = Math.ceil((t.z1 - t.z0) / CELL) + 1;
  const y = new Float32Array(w * h), d = new Float32Array(w * h), k = new Float32Array(w * h);
  const out = { d: 0 };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    y[j * w + i] = shaped(t, t.x0 + i * CELL, t.z0 + j * CELL, out);
    d[j * w + i] = out.d;
    k[j * w + i] = Math.max(1 - smooth(HALF_W - 0.5, HALF_W + 3.5, out.d), TRAIL_K * (1 - smooth(1.6, 5.5, t.trailDist(t.x0 + i * CELL, t.z0 + j * CELL))));
  }
  t.grid = { x0: t.x0, z0: t.z0, w, h, y, d, k };
  // obstacles by map square, so the bike only tests the few around it
  const bw = Math.ceil((t.x1 - t.x0) / BIN), bh = Math.ceil((t.z1 - t.z0) / BIN);
  const lists: number[][] = Array.from({ length: bw * bh }, () => []);
  t.obstacles.forEach((o, k) => {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const bi = Math.floor((o.x - t.x0) / BIN) + di, bj = Math.floor((o.z - t.z0) / BIN) + dj;
      if (bi >= 0 && bj >= 0 && bi < bw && bj < bh) lists[bj * bw + bi].push(k);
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

/** How far up a ramp's slope this point is, in metres of height (0 off the ramp). */
function rampAt(t: Track, x: number, z: number) {
  for (const rp of t.ramps) {
    const dx = x - rp.x, dz = z - rp.z;
    if (dx * dx + dz * dz > 150) continue;
    const fx = Math.sin(rp.h), fz = Math.cos(rp.h);
    const u = dx * fx + dz * fz, v = dx * -fz + dz * fx;
    if (u < 0 || u > rp.len || Math.abs(v) > rp.half) continue;
    return rp.rise * (u / rp.len);
  }
  return 0;
}

export function heightAt(t: Track, x: number, z: number): number {
  const g = t.grid ?? buildGrid(t);
  return gridAt(g, g.y, x, z) + rampAt(t, x, z);
}
/** How fast the ground is here: 1 on the road, 0 on open country, in between on a trail. */
export const surfaceAt = (t: Track, x: number, z: number) => gridAt(t.grid ?? buildGrid(t), (t.grid as Grid).k, x, z);
/** Distance from the road's centreline, from the grid. */
export const roadDist = (t: Track, x: number, z: number) => gridAt(t.grid ?? buildGrid(t), (t.grid as Grid).d, x, z);

export const startOf = (t: Track) => ({ x: t.px[t.startI], z: t.pz[t.startI], h: t.hd[t.startI] });
export const finishOf = (t: Track) => ({ x: t.px[t.finI], z: t.pz[t.finI], h: t.hd[t.finI] });
export const FINISH_R = 13; // the finish is a zone this wide either side of the road's middle

/** Over the finish line: level with it or past it, and within reach of the road. Come at it from any side you like. */
export function atFinish(t: Track, x: number, z: number, slack = 0) {
  const f = finishOf(t), dx = x - f.x, dz = z - f.z;
  const along = dx * Math.sin(f.h) + dz * Math.cos(f.h);
  return along >= -slack && along < 30 + slack && Math.abs(dx * -Math.cos(f.h) + dz * Math.sin(f.h)) < FINISH_R + slack;
}
export const inWorld = (t: Track, x: number, z: number, pad = 5) => x > t.x0 + pad && x < t.x1 - pad && z > t.z0 + pad && z < t.z1 - pad;

// ---------------------------------------------------------------- checking a run (server and game)

export interface Pt { x: number; z: number; state: number }
const MAX_MOVE = 46 * 1.3 * 0.1 + 0.6; // metres per 10 Hz sample a boosted bike can cover downhill, with rounding slack

/**
 * A run is believable when it starts on the line, ends over the finish, stays on the map and never moves
 * faster than a boosted bike can. The route between is the rider's business: shortcuts are part of the game.
 */
export function checkRun(t: Track, pts: Pt[], ms: number, maxSamples: number): string | null {
  if (pts.length < 100) return 'too short';
  if (pts.length > maxSamples) return 'too long';
  if (!Number.isFinite(ms) || ms < (pts.length - 2) * 100 - 1 || ms > pts.length * 100 + 50) return 'bad time'; // 100 ms a sample
  const s = startOf(t);
  if (Math.hypot(pts[0].x - s.x, pts[0].z - s.z) > 3) return 'bad start';
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k];
    if (!inWorld(t, p.x, p.z, -12)) return 'off the map';
    if (k === 0) continue;
    const q = pts[k - 1];
    if (q.state === 2 && p.state !== 2) continue; // put back on the road after a wipeout: the game picks where
    if (Math.hypot(p.x - q.x, p.z - q.z) > MAX_MOVE) return 'too fast';
  }
  const e = pts[pts.length - 1];
  if (!atFinish(t, e.x, e.z, 0.6)) return 'not finished'; // replays are stored to the nearest 10 cm
  return null;
}

// Rampart rules. Pure code (no DOM, no three.js), so it runs headless for testing.
// World: metres. x across, z towards the river behind the castle; the army comes from -z. y is up.
// A concentric castle: an outer ring with a barbican before its gate, an inner ring, the keep in the middle.

// ================================================================ the castle

export type SegKind = 'wall' | 'tower' | 'gate';
export type Ring = 'outer' | 'inner' | 'barbican';
export interface Seg {
  id: number; name: string; kind: SegKind; ring: Ring;
  cx: number; cz: number; ux: number; uz: number; // centre, and the direction it runs in
  nx: number; nz: number; // outward: the side the attackers come from
  len: number; wid: number; h: number; // length along u, width across, walkway height
  hp: number; max: number; breached: boolean;
  links: number[];
  stair: { x: number; z: number } | null; // the foot of its stairs, inside
  equip: Equip | null; cd: number; fired: number;
  gate: number; // the gate in it, or -1
}
export interface Gate { id: number; name: string; seg: number; hp: number; max: number; x: number; z: number }

export const OUTER = { x: 90, z0: 0, z1: 72 }; // the outer ring's tower centres: x = ±90, z from 0 to 72
export const INNER = { x: 40, z0: 20, z1: 58 };
export const RING_C = { outer: { x: 0, z: 36 }, inner: { x: 0, z: 39 }, barbican: { x: 0, z: -7 } };
export const KEEP = { x: 0, z: 39, half: 8, h: 20 };
export const BARRACKS = { x: -66, z: 52 };
export const RIVER_Z = 78;
export const SPAWN_Z = -160;
export const PASSAGE = 2.4; // half the width of a gate passage

type Node = { name: string; x: number; z: number; kind: 'tower' | 'gate'; out: [number, number] };
function makeCastle() {
  const segs: Seg[] = [];
  const byName = new Map<string, number>();
  const add = (name: string, kind: SegKind, ring: Ring, ax: number, az: number, bx: number, bz: number, wid: number, h: number, hp: number, out: [number, number]) => {
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const s: Seg = {
      id: segs.length, name, kind, ring, cx: (ax + bx) / 2, cz: (az + bz) / 2, ux, uz, nx: out[0], nz: out[1], len, wid, h,
      hp, max: hp, breached: false, links: [], stair: null, equip: null, cd: 0, fired: 0, gate: -1,
    };
    segs.push(s); byName.set(name, s.id);
    return s;
  };
  const link = (a: number, b: number) => { segs[a].links.push(b); segs[b].links.push(a); };
  /** A ring: its towers and gatehouses in order round it, and the walls between their faces. */
  const ring = (ring: Ring, nodes: Node[], o: { T: number; G: number; th: number; gh: number; wid: number; wh: number; thp: number; ghp: number; whp: number; wallName: (i: number, a: Node, b: Node) => string }) => {
    const half = (n: Node) => (n.kind === 'gate' ? o.G / 2 : o.T / 2);
    const ids = nodes.map((n) => (n.kind === 'gate'
      ? add(n.name, 'gate', ring, n.x - o.G / 2, n.z, n.x + o.G / 2, n.z, 9, o.gh, o.ghp, n.out)
      : add(n.name, 'tower', ring, n.x - o.T / 2, n.z, n.x + o.T / 2, n.z, o.T, o.th, o.thp, n.out)).id);
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i], b = nodes[(i + 1) % nodes.length];
      const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
      const ha = dx ? half(a) : a.kind === 'gate' ? 4.5 : o.T / 2, hb = dx ? half(b) : b.kind === 'gate' ? 4.5 : o.T / 2;
      // outward: the side of the line away from the ring's centre
      const c = RING_C[ring === 'barbican' ? 'outer' : ring];
      const out: [number, number] = dx ? [0, a.z < c.z ? -1 : 1] : [a.x < c.x ? -1 : 1, 0];
      const w = add(o.wallName(i, a, b), 'wall', ring, a.x + dx * ha, a.z + dz * ha, b.x - dx * hb, b.z - dz * hb, o.wid, o.wh, o.whp, out);
      link(ids[i], w.id); link(w.id, ids[(i + 1) % nodes.length]);
    }
  };
  const T = (name: string, x: number, z: number, out: [number, number]): Node => ({ name, x, z, kind: 'tower', out });
  const X = OUTER.x, Z = OUTER.z1;
  const sideName = (a: Node, b: Node) => (a.z === b.z ? (a.z <= 0 ? 'Front' : 'River') : a.x < 0 ? 'West' : 'East');
  const count = new Map<string, number>();
  const wallName = (prefix: string) => (_i: number, a: Node, b: Node) => {
    const side = sideName(a, b), n = (count.get(prefix + side) ?? 0) + 1;
    count.set(prefix + side, n);
    return `${prefix}${side} wall ${n}`;
  };
  ring('outer', [
    T('Southwest corner tower', -X, 0, [-0.7, -0.7]), T('Front tower, far west', -60, 0, [0, -1]), T('Front tower, west', -30, 0, [0, -1]),
    { name: 'Gatehouse', x: 0, z: 0, kind: 'gate', out: [0, -1] },
    T('Front tower, east', 30, 0, [0, -1]), T('Front tower, far east', 60, 0, [0, -1]), T('Southeast corner tower', X, 0, [0.7, -0.7]),
    T('East tower, south', X, 24, [1, 0]), T('East tower, north', X, 48, [1, 0]), T('Northeast corner tower', X, Z, [0.7, 0.7]),
    T('River tower, east', 45, Z, [0, 1]), T('River tower', 0, Z, [0, 1]), T('River tower, west', -45, Z, [0, 1]),
    T('Northwest corner tower', -X, Z, [-0.7, 0.7]), T('West tower, north', -X, 48, [-1, 0]), T('West tower, south', -X, 24, [-1, 0]),
  ], { T: 9, G: 14, th: 9.5, gh: 8, wid: 3, wh: 6, thp: 1200, ghp: 1400, whp: 700, wallName: wallName('') });
  const IX = INNER.x, IZ0 = INNER.z0, IZ1 = INNER.z1;
  ring('inner', [
    T('Inner tower, southwest', -IX, IZ0, [-0.7, -0.7]), T('Inner tower, south west', -20, IZ0, [0, -1]),
    { name: 'Inner gatehouse', x: 0, z: IZ0, kind: 'gate', out: [0, -1] },
    T('Inner tower, south east', 20, IZ0, [0, -1]), T('Inner tower, southeast', IX, IZ0, [0.7, -0.7]),
    T('Inner tower, east', IX, 39, [1, 0]), T('Inner tower, northeast', IX, IZ1, [0.7, 0.7]),
    T('Inner tower, north', 0, IZ1, [0, 1]), T('Inner tower, northwest', -IX, IZ1, [-0.7, 0.7]), T('Inner tower, west', -IX, 39, [-1, 0]),
  ], { T: 10, G: 12, th: 12, gh: 10, wid: 3.5, wh: 8.5, thp: 1600, ghp: 1600, whp: 1100, wallName: wallName('Inner ') });
  // the barbican: two short walls out from the gatehouse, and a gate of its own
  const bw = add('Barbican, west', 'wall', 'barbican', -6.5, -3, -6.5, -10, 2.5, 5, 500, [-1, 0]);
  const be = add('Barbican, east', 'wall', 'barbican', 6.5, -3, 6.5, -10, 2.5, 5, 500, [1, 0]);
  const bg = add('Barbican gate', 'gate', 'barbican', -7.75, -12.5, 7.75, -12.5, 5, 5.5, 900, [0, -1]);
  const gh = byName.get('Gatehouse')!;
  link(gh, bw.id); link(bw.id, bg.id); link(bg.id, be.id); link(be.id, gh);
  // stairs: every tower and gatehouse of the two rings goes down inside its ring
  for (const s of segs) {
    if (s.kind === 'wall' || s.ring === 'barbican') continue;
    const off = s.wid / 2 + 2.5;
    if (s.kind === 'gate') { s.stair = { x: s.cx + 5, z: s.cz - s.nz * off }; continue; }
    const diag = s.nx !== 0 && s.nz !== 0;
    if (!diag) { s.stair = { x: s.cx - s.nx * off, z: s.cz - s.nz * off }; continue; }
    const c = RING_C[s.ring], dx = c.x - s.cx, dz = c.z - s.cz, L = Math.hypot(dx, dz);
    s.stair = { x: s.cx + (dx / L) * off * 1.15, z: s.cz + (dz / L) * off * 1.15 };
  }
  const gates: Gate[] = [];
  for (const [name, gname, hp] of [['Barbican gate', 'the barbican gate', 1100], ['Gatehouse', 'the main gate', 1600], ['Inner gatehouse', 'the inner gate', 1800]] as const) {
    const s = segs[byName.get(name)!];
    s.gate = gates.length;
    gates.push({ id: gates.length, name: gname, seg: s.id, hp, max: hp, x: s.cx, z: s.cz });
  }
  return { segs, gates };
}

// ================================================================ the ground grid

export const GX0 = -150, GZ0 = -175, GW = 300, GH = 265; // 1 m cells
const FREE = 0, WALL = 1, WATER = 2, GATE = 3, SOLID = 4;
export const cellOf = (x: number, z: number) => {
  const i = Math.floor(x - GX0), j = Math.floor(z - GZ0);
  return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i;
};
const cellX = (c: number) => (c % GW) + GX0 + 0.5;
const cellZ = (c: number) => Math.floor(c / GW) + GZ0 + 0.5;

// ================================================================ soldiers

export type DefKind = 'archer' | 'xbow' | 'spear' | 'sword';
export type FoeKind = 'levy' | 'foot' | 'bow' | 'knight';
export type Kind = DefKind | FoeKind;
interface Stats { hp: number; melee: number; rate: number; armor: number; speed: number; range?: number; dmg?: number; fire?: number }
export const STATS: Record<Kind, Stats> = {
  archer: { hp: 55, melee: 4, rate: 1.1, armor: 0, speed: 4.2, range: 52, dmg: 12, fire: 1.7 },
  xbow: { hp: 65, melee: 5, rate: 1.1, armor: 0.1, speed: 4, range: 58, dmg: 26, fire: 3.8 },
  spear: { hp: 110, melee: 12, rate: 1.1, armor: 0.2, speed: 4.2 },
  sword: { hp: 140, melee: 17, rate: 1.0, armor: 0.35, speed: 4 },
  levy: { hp: 28, melee: 5, rate: 1.2, armor: 0, speed: 4.4 },
  foot: { hp: 90, melee: 11, rate: 1.1, armor: 0.25, speed: 4 },
  bow: { hp: 45, melee: 4, rate: 1.2, armor: 0, speed: 4.2, range: 46, dmg: 6, fire: 2.5 },
  knight: { hp: 230, melee: 22, rate: 1.0, armor: 0.45, speed: 3.8 },
};
export const SQUAD: Record<DefKind, { name: string; size: number; cost: number; desc: string }> = {
  archer: { name: 'Archers', size: 40, cost: 300, desc: 'Longbows. They reach far from the walls, and farther from the towers.' },
  xbow: { name: 'Crossbows', size: 30, cost: 340, desc: 'Slow to load, but each bolt goes through armour.' },
  spear: { name: 'Spearmen', size: 40, cost: 260, desc: 'Hold the wall walk and shove the ladders off it.' },
  sword: { name: 'Men-at-arms', size: 30, cost: 400, desc: 'Armoured swordsmen, for wherever the fighting is thickest.' },
};
export const BOUNTY: Record<FoeKind, number> = { levy: 0.6, foot: 1.5, bow: 1.5, knight: 5 };

export type Step = { k: 'ground'; x: number; z: number } | { k: 'wall'; x: number; z: number; seg: number } | { k: 'up'; seg: number; x: number; z: number } | { k: 'down'; x: number; z: number };

export interface Unit {
  id: number; team: 0 | 1; kind: Kind; hp: number; max: number;
  x: number; z: number; y: number;
  lvl: 'ground' | 'wall' | 'climb' | 'stair';
  seg: number; // the section underfoot, on a wall
  sq: number; // squad (yours) or company (theirs)
  path: Step[];
  slot: { x: number; z: number; seg: number } | null; // a defender's post
  cd: number; think: number; tgt: Unit | null;
  carry: boolean; // carrying a ladder
  ladder: Ladder | null; stair: Step | null; reroute: boolean;
  t: number; t0: number; fx: number; fz: number; fy: number; // climbing or on the stairs: from where, over t0 seconds
  burn: number; hit: number; face: number; moving: boolean; swing: number;
  dead: boolean; shots: number; pow: number;
  jam: number; // stuck in a press of bodies: seconds before trying to move again
}
export type Order = { seg: number } | { x: number; z: number };
export interface Squad { id: number; kind: DefKind; name: string; size: number; order: Order | null; members: Unit[]; vet: number }
export interface Company { id: number; kind: FoeKind; aim: 'ladder' | 'gate' | 'shoot'; seg: number; x: number; z: number; members: Unit[]; quiet: number }
export interface Ladder { id: number; seg: number; x: number; z: number; tx: number; tz: number; push: number; climbing: number; last: number; siege: Engine | null }
export type EngineKind = 'ram' | 'siege' | 'trebuchet';
export interface Engine { id: number; kind: EngineKind; x: number; z: number; hp: number; max: number; state: 'move' | 'work' | 'docked' | 'leave'; seg: number; gx: number; gz: number; carry: number; cd: number; ammo: number; face: number; hit: number; dead: boolean }
export interface Shot { kind: 'arrow' | 'bolt' | 'fire' | 'stone' | 'foe' | 'ballista' | 'rock'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; t: number; dur: number; hit: (() => void) | null }
export interface Fx { kind: 'oil' | 'dust' | 'smash' | 'text'; x: number; y: number; z: number; t: number; dur: number; text?: string; color?: string }
export interface Corpse { x: number; y: number; z: number; team: 0 | 1; kind: Kind; rot: number }

export type Equip = 'ballista' | 'oil' | 'brazier';
export const EQUIP: Record<Equip, { name: string; cost: number; on: SegKind[]; desc: string }> = {
  ballista: { name: 'Ballista', cost: 220, on: ['tower'], desc: 'A heavy bolt through a whole file of men. Wrecks rams, siege towers and trebuchets.' },
  oil: { name: 'Boiling oil', cost: 160, on: ['wall', 'gate'], desc: 'Pours on whoever crowds the foot of this wall, its ladders or its gate.' },
  brazier: { name: 'Braziers', cost: 120, on: ['wall', 'tower', 'gate'], desc: 'Fire arrows: bows here hit harder and set men alight.' },
};

export type Phase = 'build' | 'wave' | 'lost';
export interface Game {
  wave: number; phase: Phase; gold: number;
  keep: number; keepMax: number;
  segs: Seg[]; gates: Gate[];
  grid: Uint8Array; gateOf: Int8Array;
  units: Unit[]; squads: Squad[]; companies: Company[]; ladders: Ladder[]; engines: Engine[];
  shots: Shot[]; fx: Fx[]; corpses: Corpse[];
  queue: { at: number; fn: () => void }[];
  clock: number; nextId: number; kills: number; lost: number; gridVer: number;
  rnd: () => number;
  events: string[];
  fields: Map<string, Int32Array>; // flow fields, cleared when the ground changes
  budget: number; // new fields still allowed this tick
  hash: Map<number, Unit[]>;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ================================================================ setting up

export function newGame(seed = Date.now()): Game {
  const { segs, gates } = makeCastle();
  const g: Game = {
    wave: 0, phase: 'build', gold: 900, keep: 5000, keepMax: 5000, segs, gates,
    grid: new Uint8Array(GW * GH), gateOf: new Int8Array(GW * GH).fill(-1),
    units: [], squads: [], companies: [], ladders: [], engines: [], shots: [], fx: [], corpses: [], queue: [],
    clock: 0, nextId: 1, kills: 0, lost: 0, gridVer: 0, rnd: rng(seed), events: [], fields: new Map(), hash: new Map(), budget: 99,
  };
  paintGrid(g);
  // the garrison: bows on the front walls, spears beside them, men-at-arms behind the gate
  const start: [DefKind, string][] = [
    ['archer', 'Front wall 3'], ['archer', 'Front wall 4'], ['spear', 'Front wall 2'], ['spear', 'Front wall 5'], ['xbow', 'Barbican gate'], ['sword', ''],
  ];
  for (const [k, where] of start) {
    const s = raise(g, k);
    if (where) orderSquad(g, s, { seg: segs.find((q) => q.name === where)!.id }, true);
    else orderSquad(g, s, { x: -14, z: 9 }, true);
  }
  return g;
}

function paintGrid(g: Game) {
  const { grid, gateOf } = g;
  grid.fill(FREE); gateOf.fill(-1);
  for (let c = 0; c < GW * GH; c++) if (cellZ(c) > RIVER_Z) grid[c] = WATER;
  for (const s of g.segs) {
    const halfL = s.len / 2 + (s.kind === 'wall' ? 0.6 : 0), halfW = s.wid / 2;
    const r = Math.ceil(Math.max(halfL, halfW)) + 1;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const c = cellOf(s.cx + dx, s.cz + dz);
      if (c < 0) continue;
      const px = cellX(c) - s.cx, pz = cellZ(c) - s.cz;
      const a = px * s.ux + pz * s.uz, b = px * -s.uz + pz * s.ux;
      if (Math.abs(a) > halfL || Math.abs(b) > halfW) continue;
      if (s.kind === 'gate' && Math.abs(a) < PASSAGE) { grid[c] = GATE; gateOf[c] = s.gate; continue; }
      if (s.breached && Math.abs(a) < Math.min(5, s.len / 2 - 1)) { if (grid[c] !== WALL) grid[c] = FREE; continue; } // rubble you can scramble over
      grid[c] = WALL;
    }
  }
  for (let c = 0; c < GW * GH; c++) {
    if (Math.abs(cellX(c) - KEEP.x) < KEEP.half && Math.abs(cellZ(c) - KEEP.z) < KEEP.half) grid[c] = SOLID;
  }
  g.fields.clear();
  g.gridVer++;
}

// ================================================================ flow fields

/** Can a team walk this cell? Yours go through your own gates; theirs only through broken ones. */
function walkable(g: Game, c: number, team: number) {
  const v = g.grid[c];
  if (v === FREE) return true;
  if (v === GATE) return team === 0 || g.gates[g.gateOf[c]].hp <= 0;
  return false;
}
const DI8 = [1, -1, 0, 0, 1, 1, -1, -1], DJ8 = [0, 0, 1, -1, 1, -1, 1, -1];
/** Distance to the goal from every cell (tenths of a metre). With gateCost, closed gates count as passable at a price: that's where to batter.
 *  Null when this tick has already spent its budget of new fields; the caller then walks straight. */
function field(g: Game, team: number, key: string, goals: number[], gateCost = 0): Int32Array | null {
  const id = team + ':' + key;
  const have = g.fields.get(id);
  if (have) return have;
  if (g.budget <= 0) return null;
  g.budget--;
  if (g.fields.size > 60) g.fields.delete(g.fields.keys().next().value!);
  const cost = new Int32Array(GW * GH).fill(BIG);
  // Dial's algorithm: a bucket per cost
  const buckets: number[][] = [];
  const push = (c: number, v: number) => { (buckets[v] ??= []).push(c); };
  for (const c of goals) { cost[c] = 0; push(c, 0); }
  const gatePrice = gateCost * 10;
  for (let v = 0; v < buckets.length; v++) {
    const b = buckets[v];
    if (!b) continue;
    for (let q = 0; q < b.length; q++) {
      const c = b[q];
      if (cost[c] !== v) continue;
      const i = c % GW, j = (c / GW) | 0;
      for (let d = 0; d < 8; d++) {
        const di = DI8[d], dj = DJ8[d], ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
        const n = nj * GW + ni;
        if (!pass(g, n, team, gateCost)) continue;
        if (di && dj && (!pass(g, j * GW + ni, team, gateCost) || !pass(g, nj * GW + i, team, gateCost))) continue; // no cutting corners
        const nv = v + (di && dj ? 14 : 10) + (g.grid[n] === GATE && !walkable(g, n, team) ? gatePrice : 0);
        if (nv < cost[n]) { cost[n] = nv; push(n, nv); }
      }
    }
    buckets[v] = undefined as unknown as number[];
  }
  g.fields.set(id, cost);
  return cost;
}
const BIG = 1 << 30;
const pass = (g: Game, c: number, team: number, gateCost: number) => walkable(g, c, team) || (gateCost > 0 && g.grid[c] === GATE);
/** The attackers' way to the keep: round the walls, through the gates (battering them) or a breach. */
function keepField(g: Game) {
  const have = g.fields.get('1:keep');
  if (have) return have;
  const goals: number[] = [];
  for (let dz = -KEEP.half - 1; dz <= KEEP.half + 1; dz++) for (let dx = -KEEP.half - 1; dx <= KEEP.half + 1; dx++) {
    const c = cellOf(KEEP.x + dx, KEEP.z + dz);
    if (c >= 0 && g.grid[c] === FREE) goals.push(c);
  }
  return field(g, 1, 'keep', goals, 40);
}
function nearestFree(g: Game, c: number, team: number) {
  if (c >= 0 && walkable(g, c, team)) return c;
  const i0 = c % GW, j0 = (c / GW) | 0;
  for (let r = 1; r < 14; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const i = i0 + di, j = j0 + dj;
    if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
    if (walkable(g, j * GW + i, team)) return j * GW + i;
  }
  return c;
}
/** A field towards a point, snapped to a coarse grid so that a crowd shares a few fields. */
function pointField(g: Game, team: number, x: number, z: number) {
  const c = nearestFree(g, cellOf(Math.round(x / 3) * 3, Math.round(z / 3) * 3), team);
  return field(g, team, 'p' + c, [c]);
}
/** Which way is downhill on a field from (x, z). */
function downhill(f: Int32Array | null, x: number, z: number): { dx: number; dz: number; next: number } | null {
  const c = cellOf(x, z);
  if (c < 0 || !f) return null;
  const i = c % GW, j = (c / GW) | 0;
  let best = -1, bv = f[c];
  for (let d = 0; d < 8; d++) {
    const ni = i + DI8[d], nj = j + DJ8[d];
    if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
    const n = nj * GW + ni;
    if (f[n] < bv) { bv = f[n]; best = n; }
  }
  if (best < 0) return null;
  const tx = cellX(best) - x, tz = cellZ(best) - z, L = Math.hypot(tx, tz) || 1;
  return { dx: tx / L, dz: tz / L, next: best };
}

// ================================================================ your squads

function makeUnit(g: Game, team: 0 | 1, kind: Kind, x: number, z: number, sq: number): Unit {
  const st = STATS[kind], tough = team === 1 ? 1 + (g.wave - 1) * 0.07 : 1;
  const hp = Math.round(st.hp * tough);
  const u: Unit = {
    id: g.nextId++, team, kind, hp, max: hp, x, z, y: 0, lvl: 'ground', seg: -1, sq, path: [], slot: null,
    cd: g.rnd() * st.rate, think: g.rnd() * 0.5, tgt: null, carry: false, ladder: null, stair: null, reroute: false,
    t: 0, t0: 1, fx: 0, fz: 0, fy: 0, burn: 0, hit: 0, face: team ? 0 : Math.PI, moving: false, swing: 0, dead: false, shots: 0, pow: 1, jam: 0,
  };
  g.units.push(u);
  return u;
}

const SQUAD_NAMES: Record<DefKind, string[]> = {
  archer: ['Greenhill Bows', 'Ashford Bows', 'Marsh Bows', 'Highmoor Bows', 'Wren Valley Bows', 'Oakshaw Bows', 'Fenwick Bows', 'Kestrel Bows'],
  xbow: ['Gilded Bolts', 'Iron Bolts', 'Harbour Bolts', 'Stonegate Bolts', 'Black Bolts', 'Riverside Bolts'],
  spear: ['Old Guard', 'Mill Spears', 'Thornfield Spears', 'Bridge Spears', 'Hollow Spears', 'Crow Spears', 'Long Spears', 'Saltmarsh Spears'],
  sword: ["Lord's Own", 'Grey Company', 'Oath Company', 'Lion Company', 'Iron Company', 'Red Company'],
};
export function raise(g: Game, kind: DefKind): Squad {
  const used = new Set(g.squads.map((s) => s.name));
  const name = SQUAD_NAMES[kind].find((n) => !used.has(n)) ?? `${SQUAD[kind].name} ${g.squads.length + 1}`;
  const s: Squad = { id: g.nextId++, kind, name, size: SQUAD[kind].size, order: null, members: [], vet: 0 };
  g.squads.push(s);
  for (let i = 0; i < s.size; i++) s.members.push(makeUnit(g, 0, kind, BARRACKS.x + 2 + (g.rnd() - 0.5) * 8, BARRACKS.z - 9 + (g.rnd() - 0.5) * 6, s.id));
  return s;
}
export const MAX_SQUADS = 20;
export function hire(g: Game, kind: DefKind): Squad | null {
  if (g.gold < SQUAD[kind].cost || g.phase === 'lost' || g.squads.length >= MAX_SQUADS) return null;
  g.gold -= SQUAD[kind].cost;
  const s = raise(g, kind);
  const n = g.squads.filter((q) => q.order && !('seg' in q.order)).length;
  orderSquad(g, s, { x: -76 + (n % 2) * 13, z: 10 + (Math.floor(n / 2) % 5) * 9 }, false);
  g.events.push('coin');
  return s;
}
/** Drill a squad: each level is a fifth more toughness and punch. */
export const MAX_VET = 3;
export const drillCost = (s: Squad) => (s.vet >= MAX_VET ? 0 : Math.round(SQUAD[s.kind].cost * (0.8 + s.vet * 0.6)));
export function drill(g: Game, s: Squad): boolean {
  const c = drillCost(s);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c; s.vet++;
  for (const u of s.members) veteran(u, s.vet);
  g.events.push('build');
  return true;
}
function veteran(u: Unit, vet: number) {
  u.pow = 1 + vet * 0.2;
  u.max = Math.round(STATS[u.kind].hp * u.pow); u.hp = u.max;
}
export const refillCost = (s: Squad) => Math.ceil(((s.size - s.members.length) * SQUAD[s.kind].cost) / s.size * 0.8);
export function refill(g: Game, s: Squad): boolean {
  const c = refillCost(s);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c;
  while (s.members.length < s.size) { const u = makeUnit(g, 0, s.kind, BARRACKS.x + 2 + (g.rnd() - 0.5) * 8, BARRACKS.z - 9 + (g.rnd() - 0.5) * 6, s.id); veteran(u, s.vet); s.members.push(u); }
  if (s.order) orderSquad(g, s, s.order, false);
  g.events.push('coin');
  return true;
}
export function disband(g: Game, s: Squad) {
  for (const u of s.members) u.dead = true;
  g.units = g.units.filter((u) => !u.dead);
  g.squads.splice(g.squads.indexOf(s), 1);
  if (s.order && 'seg' in s.order) restack(g, s.order.seg, false);
}

export const postedOn = (g: Game, seg: number) => g.squads.filter((s) => s.order && 'seg' in s.order && s.order.seg === seg);
const ranged = (k: Kind) => STATS[k].range !== undefined;

/** Give a squad an order and work out everyone's post. */
export function orderSquad(g: Game, s: Squad, order: Order | null, instant = false) {
  const was = s.order && 'seg' in s.order ? s.order.seg : -1;
  if (order && 'seg' in order && g.segs[order.seg].breached) return;
  s.order = order;
  if (order && 'seg' in order) restack(g, order.seg, instant);
  else if (order) {
    // a loose block round the point, eight wide
    const n = s.members.length, cols = Math.min(10, n);
    s.members.forEach((u, k) => {
      const r = Math.floor(k / cols), c = k % cols;
      const cell = nearestFree(g, cellOf(order.x + (c - (cols - 1) / 2) * 1.3, order.z + (r - 1) * 1.3), 0);
      const slot = { x: cellX(cell) + (g.rnd() - 0.5) * 0.4, z: cellZ(cell) + (g.rnd() - 0.5) * 0.4, seg: -1 };
      u.slot = slot;
      if (instant) { u.x = slot.x; u.z = slot.z; u.y = 0; u.lvl = 'ground'; u.seg = -1; u.path = []; } else route(g, u, slot);
    });
  }
  if (was >= 0 && !(order && 'seg' in order && order.seg === was)) restack(g, was, false);
}
/** Spread everyone posted to a section over it, bows in the front rank. */
function restack(g: Game, seg: number, instant: boolean) {
  const s = g.segs[seg];
  const people = postedOn(g, seg).flatMap((q) => q.members);
  people.sort((a, b) => (ranged(b.kind) ? 1 : 0) - (ranged(a.kind) ? 1 : 0));
  const spots: { a: number; b: number }[] = []; // a along the section, b across it (negative = outward)
  if (s.kind === 'wall') {
    const per = Math.max(1, Math.floor(s.len / 1.05));
    for (let r = 0; spots.length < people.length; r++)
      for (let k = 0; k < per && spots.length < people.length; k++) spots.push({ a: -s.len / 2 + (k + 0.5) * (s.len / per) + (r > 1 ? 0.5 : 0), b: r === 0 ? -0.6 : r === 1 ? 0.6 : 0 });
  } else {
    const cols = Math.max(1, Math.floor((s.len - 1.5) / 1.2)), rows = Math.max(1, Math.floor((s.wid - 1.5) / 1.2));
    for (let k = 0; spots.length < people.length; k++) {
      const r = Math.floor(k / cols) % rows, c = k % cols, layer = Math.floor(k / (cols * rows));
      spots.push({ a: -((cols - 1) / 2) * 1.2 + c * 1.2 + layer * 0.4, b: -((rows - 1) / 2) * 1.2 + r * 1.2 + layer * 0.4 });
    }
  }
  // across: the outward normal for walls; for a square tower, whichever of its sides faces out the most
  let px = s.nx, pz = s.nz;
  if (s.kind !== 'wall') { px = -s.uz; pz = s.ux; if (px * s.nx + pz * s.nz < 0) { px = -px; pz = -pz; } }
  people.forEach((u, k) => {
    const p = spots[k];
    const slot = { x: s.cx + s.ux * p.a - px * p.b, z: s.cz + s.uz * p.a - pz * p.b, seg };
    u.slot = slot;
    if (instant) { u.x = slot.x; u.z = slot.z; u.y = s.h; u.lvl = 'wall'; u.seg = seg; u.path = []; } else route(g, u, slot);
  });
}

// --- getting about: along the wall walks, up and down stairs, over the ground

const net = (g: Game, s: number) => (g.segs[s].ring === 'barbican' ? 'outer' : g.segs[s].ring);
const sameNet = (g: Game, a: number, b: number) => net(g, a) === net(g, b);
function wallPath(g: Game, from: number, to: number): number[] | null {
  if (from === to) return [from];
  const prev = new Map<number, number>([[from, -1]]), q = [from];
  for (let k = 0; k < q.length; k++) {
    const s = q[k];
    for (const n of g.segs[s].links) {
      if (prev.has(n) || g.segs[n].breached) continue;
      prev.set(n, s);
      if (n === to) { const out = [n]; for (let p = s; p >= 0; p = prev.get(p)!) out.unshift(p); return out; }
      q.push(n);
    }
  }
  return null;
}
const stairsOf = (g: Game, ofSeg: number) => g.segs.filter((s) => s.stair && sameNet(g, s.id, ofSeg));
/** Plan someone's way to a post on a wall, or a spot on the ground. */
function route(g: Game, u: Unit, slot: { x: number; z: number; seg: number }) {
  if (u.lvl === 'stair' || u.lvl === 'climb') { u.reroute = true; return; }
  u.path = [];
  u.tgt = null;
  const along = (from: number, to: number) => {
    const p = wallPath(g, from, to) ?? [from, to];
    for (let i = 1; i < p.length - 1; i++) { const s = g.segs[p[i]]; u.path.push({ k: 'wall', x: s.cx, z: s.cz, seg: s.id }); }
  };
  let fromSeg = u.lvl === 'wall' ? u.seg : -1;
  if (fromSeg >= 0 && slot.seg >= 0 && sameNet(g, fromSeg, slot.seg) && wallPath(g, fromSeg, slot.seg)) {
    along(fromSeg, slot.seg);
    u.path.push({ k: 'wall', x: slot.x, z: slot.z, seg: slot.seg });
    return;
  }
  let ax = u.x, az = u.z;
  if (fromSeg >= 0) {
    // down the nearest stairs first
    const st = stairsOf(g, fromSeg).filter((s) => wallPath(g, fromSeg, s.id)).sort((a, b) => Math.hypot(a.cx - u.x, a.cz - u.z) - Math.hypot(b.cx - u.x, b.cz - u.z))[0];
    if (!st) return;
    along(fromSeg, st.id);
    u.path.push({ k: 'wall', x: st.cx, z: st.cz, seg: st.id }, { k: 'down', x: st.stair!.x, z: st.stair!.z });
    ax = st.stair!.x; az = st.stair!.z; fromSeg = -1;
  }
  if (slot.seg >= 0) {
    // to the stairs that leave the shortest walk overall, then up and along
    const t = g.segs[slot.seg];
    const cost = (s: Seg) => Math.hypot(s.stair!.x - ax, s.stair!.z - az) + Math.hypot(s.cx - t.cx, s.cz - t.cz) * 1.3;
    const st = stairsOf(g, slot.seg).filter((s) => wallPath(g, s.id, slot.seg)).sort((a, b) => cost(a) - cost(b))[0];
    if (!st) return;
    u.path.push({ k: 'ground', x: st.stair!.x, z: st.stair!.z }, { k: 'up', seg: st.id, x: st.cx, z: st.cz });
    along(st.id, slot.seg);
    u.path.push({ k: 'wall', x: slot.x, z: slot.z, seg: slot.seg });
  } else u.path.push({ k: 'ground', x: slot.x, z: slot.z });
}

// ================================================================ money

export const repairCost = (s: Seg) => (s.hp >= s.max && !s.breached ? 0 : s.breached ? 350 : Math.ceil((s.max - s.hp) / 4));
export const gateCost = (gt: Gate) => Math.ceil((gt.max - gt.hp) / 3);
export const keepCost = (g: Game) => Math.ceil((g.keepMax - g.keep) / 3);
export function repair(g: Game, s: Seg): boolean {
  const c = repairCost(s);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c;
  const was = s.breached;
  s.hp = s.max; s.breached = false;
  if (was) { paintGrid(g); for (const u of g.units) unstick(g, u); }
  g.events.push('build');
  return true;
}
export function repairGate(g: Game, gt: Gate): boolean {
  const c = gateCost(gt);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c;
  if (gt.hp <= 0) g.fields.clear();
  gt.hp = gt.max;
  g.events.push('build');
  return true;
}
export function repairKeep(g: Game): boolean {
  const c = keepCost(g);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c; g.keep = g.keepMax; g.events.push('build');
  return true;
}
export function buy(g: Game, s: Seg, e: Equip): boolean {
  if (s.equip || s.breached || g.gold < EQUIP[e].cost || !EQUIP[e].on.includes(s.kind)) return false;
  g.gold -= EQUIP[e].cost; s.equip = e; g.events.push('build');
  return true;
}
function unstick(g: Game, u: Unit) {
  if (u.lvl !== 'ground') return;
  const c = cellOf(u.x, u.z);
  if (c >= 0 && walkable(g, c, u.team)) return;
  const n = nearestFree(g, c, u.team);
  u.x = cellX(n); u.z = cellZ(n);
}

// ================================================================ the attacking army

/** Who comes in wave n: companies of men, and engines. */
export function waveList(n: number) {
  return {
    // the horde: mostly levies, in their thousands by the later waves
    levy: Math.min(64, 8 + n * 4), foot: n >= 2 ? Math.min(16, n) : 0, bow: Math.min(12, 2 + Math.floor(n / 2)), knight: n >= 4 ? Math.min(10, Math.floor((n - 2) / 2)) : 0,
    ram: n >= 2 ? Math.min(4, 1 + Math.floor(n / 5)) : 0, siege: n >= 3 ? Math.min(8, n - 2) : 0, trebuchet: n >= 3 ? Math.min(6, Math.floor(n / 2)) : 0,
  };
}
export const CO_SIZE: Record<FoeKind, number> = { levy: 50, foot: 32, bow: 24, knight: 16 };
/** Stretches the army can put ladders to: the outer ring's front and flanks, and the barbican. */
const assaultable = (s: Seg) => s.kind === 'wall' && !s.breached && (s.ring === 'barbican' || (s.ring === 'outer' && s.nz <= 0));

export function startWave(g: Game) {
  if (g.phase !== 'build') return;
  g.wave++; g.phase = 'wave'; g.clock = 0; g.queue = [];
  const w = waveList(g.wave), r = g.rnd;
  const targets = g.segs.filter(assaultable);
  const pickWall = () => {
    const ws = targets.map((s) => ({ s, w: s.nz < -0.5 ? 3 : s.ring === 'barbican' ? 1 : 1.3 }));
    let t = r() * ws.reduce((a, b) => a + b.w, 0);
    for (const x of ws) { t -= x.w; if (t <= 0) return x.s; }
    return ws[0].s;
  };
  const at = (t: number, fn: () => void) => g.queue.push({ at: t, fn });
  const spread = 40 + g.wave * 6;
  for (let i = 0; i < w.trebuchet; i++) at(r() * 6, () => engine(g, 'trebuchet', pickWall()));
  for (let i = 0; i < w.siege; i++) at(2 + r() * 12, () => engine(g, 'siege', pickWall()));
  for (let i = 0; i < w.ram; i++) at(4 + i * 20 + r() * 6, () => engine(g, 'ram', null));
  for (const [k, n] of [['bow', w.bow], ['levy', w.levy], ['foot', w.foot], ['knight', w.knight]] as [FoeKind, number][]) for (let i = 0; i < n; i++) {
    const t = (k === 'bow' ? 0 : 4) + r() * spread;
    const aim: Company['aim'] = k === 'bow' ? 'shoot' : k === 'knight' || (k === 'foot' && r() < 0.35) ? 'gate' : 'ladder';
    at(t, () => company(g, k, aim, pickWall()));
  }
  g.queue.sort((a, b) => a.at - b.at);
  g.events.push('horn');
}

function company(g: Game, kind: FoeKind, aim: Company['aim'], seg: Seg) {
  const r = g.rnd;
  const co: Company = { id: g.nextId++, kind, aim, seg: seg.id, x: 0, z: 0, members: [], quiet: 0 };
  // they form up far out in the field in front of their target
  const fx = Math.max(-138, Math.min(138, seg.cx + seg.nx * 150 + (r() - 0.5) * 50)), fz = Math.max(SPAWN_Z, Math.min(-70, seg.cz + seg.nz * 150 + (r() - 0.5) * 20));
  if (aim === 'shoot') { co.x = seg.cx + seg.nx * 38 + (r() - 0.5) * 12; co.z = seg.cz + seg.nz * 38 - 4; }
  for (let i = 0; i < CO_SIZE[kind]; i++) co.members.push(makeUnit(g, 1, kind, fx + (r() - 0.5) * 22, fz + (r() - 0.5) * 12, co.id));
  if (aim === 'ladder') { const n = 4 + (r() < 0.5 ? 1 : 0); for (let i = 0; i < n; i++) co.members[i].carry = true; }
  g.companies.push(co);
}

function engine(g: Game, kind: EngineKind, seg: Seg | null) {
  const r = g.rnd;
  const e: Engine = {
    id: g.nextId++, kind, x: (r() - 0.5) * 30, z: SPAWN_Z, hp: 0, max: 0, state: 'move', seg: seg?.id ?? -1, gx: 0, gz: 0,
    carry: kind === 'siege' ? 30 + g.wave * 2 : 0, cd: 3, ammo: kind === 'trebuchet' ? 14 : 0, face: 0, hit: 0, dead: false,
  };
  e.max = e.hp = Math.round((kind === 'ram' ? 900 : kind === 'siege' ? 1600 : 700) * (1 + (g.wave - 1) * 0.05));
  if (seg) {
    e.x = Math.max(-138, Math.min(138, seg.cx + seg.nx * 140));
    if (kind === 'trebuchet') { e.gx = Math.max(-140, Math.min(140, seg.cx + seg.nx * 85 + (r() - 0.5) * 30)); e.gz = Math.max(-150, Math.min(-60, seg.cz + seg.nz * 85 - 20)); }
    else { const a = (r() - 0.5) * Math.max(0, seg.len - 8); e.gx = seg.cx + seg.ux * a + seg.nx * (seg.wid / 2 + 2.8); e.gz = seg.cz + seg.uz * a + seg.nz * (seg.wid / 2 + 2.8); }
  }
  g.engines.push(e);
  if (kind === 'ram') {
    // a ram comes with an escort
    const co: Company = { id: g.nextId++, kind: 'foot', aim: 'gate', seg: -1, x: 0, z: 0, members: [], quiet: 0 };
    for (let i = 0; i < 24; i++) co.members.push(makeUnit(g, 1, 'foot', e.x + (r() - 0.5) * 10, e.z - 4 - r() * 8, co.id));
    g.companies.push(co);
  }
}

// ================================================================ hurting things

function hurt(g: Game, u: Unit, dmg: number, pierce = 0) {
  if (u.dead) return;
  u.hp -= dmg * (1 - STATS[u.kind].armor * (1 - pierce));
  u.hit = 0.2;
  if (u.hp <= 0) die(g, u);
}
function die(g: Game, u: Unit) {
  if (u.dead) return;
  u.dead = true;
  if (u.ladder) u.ladder.climbing = Math.max(0, u.ladder.climbing - 1);
  if (u.carry) {
    const heir = g.companies.find((c) => c.id === u.sq)?.members.find((m) => !m.dead && !m.carry && m.lvl === 'ground');
    if (heir) heir.carry = true;
  }
  const fell = u.lvl === 'climb';
  g.corpses.push({ x: u.x, y: fell ? 0 : u.y, z: fell ? u.z - 1 : u.z, team: u.team, kind: u.kind, rot: g.rnd() * 6.28 });
  if (g.corpses.length > 5000) g.corpses.splice(0, g.corpses.length - 5000);
  if (u.team === 1) { g.kills++; g.gold += BOUNTY[u.kind as FoeKind]; if (g.rnd() < 0.3) g.events.push('die'); }
  else { g.lost++; g.events.push('ouch'); }
}
function hurtEngine(g: Game, e: Engine, dmg: number) {
  if (e.dead) return;
  e.hp -= dmg; e.hit = 0.2;
  if (e.hp > 0) return;
  e.dead = true;
  const bounty = e.kind === 'ram' ? 25 : e.kind === 'siege' ? 40 : 50;
  g.gold += bounty;
  g.fx.push({ kind: 'smash', x: e.x, y: 1, z: e.z, t: 0, dur: 1.6 });
  g.fx.push({ kind: 'text', x: e.x, y: 7, z: e.z, t: 0, dur: 1.5, text: `+${bounty}`, color: '#f4cf6a' });
  g.events.push('crash');
  if (e.kind === 'siege' && e.state !== 'docked') {
    // the men inside tumble out, not all of them whole
    const co: Company = { id: g.nextId++, kind: 'foot', aim: 'gate', seg: -1, x: 0, z: 0, members: [], quiet: 0 };
    for (let i = 0; i < Math.floor(e.carry / 2); i++) co.members.push(makeUnit(g, 1, 'foot', e.x + (g.rnd() - 0.5) * 4, e.z + (g.rnd() - 0.5) * 4, co.id));
    g.companies.push(co);
  }
  for (const l of g.ladders) if (l.siege === e) l.siege = null;
}
function hurtSeg(g: Game, s: Seg, dmg: number) {
  if (s.breached) return;
  s.hp -= dmg;
  if (s.hp > 0) return;
  if (s.kind !== 'wall') { s.hp = 1; return; } // towers and gatehouses don't come down, they just look awful
  s.hp = 0; s.breached = true; s.equip = null;
  g.fx.push({ kind: 'smash', x: s.cx, y: s.h * 0.6, z: s.cz, t: 0, dur: 2.2 });
  g.fx.push({ kind: 'text', x: 0, y: 0, z: 0, t: 0, dur: 2.5, text: `The ${s.name.toLowerCase()} is breached!`, color: '#ff8a6a' });
  g.events.push('collapse');
  // whoever stood on it comes down with it
  for (const u of g.units) if (!u.dead && (u.lvl === 'wall' || u.lvl === 'climb') && u.seg === s.id) {
    hurt(g, u, 45);
    if (!u.dead) { u.lvl = 'ground'; u.y = 0; u.seg = -1; u.path = []; u.ladder = null; u.x -= s.nx * 2.5; u.z -= s.nz * 2.5; }
  }
  for (const l of g.ladders.filter((q) => q.seg === s.id)) dropLadder(g, l);
  paintGrid(g);
  for (const u of g.units) unstick(g, u);
  for (const sq of g.squads) if (sq.order && 'seg' in sq.order && sq.order.seg === s.id) {
    const c = RING_C[s.ring === 'inner' ? 'inner' : 'outer'];
    orderSquad(g, sq, { x: s.cx + (c.x - s.cx) * 0.25, z: s.cz + (c.z - s.cz) * 0.25 }, false);
  }
}
function dropLadder(g: Game, l: Ladder) {
  const i = g.ladders.indexOf(l);
  if (i < 0) return;
  g.ladders.splice(i, 1);
  for (const u of g.units) if (u.ladder === l && !u.dead) {
    u.ladder = null;
    if (u.lvl === 'climb') { hurt(g, u, 25 + u.y * 8); if (!u.dead) { u.lvl = 'ground'; u.y = 0; u.x = l.x; u.z = l.z; } }
  }
  g.events.push('ladder');
  // the horde doesn't give up on a wall: someone below picks the ladder up again
  if (g.rnd() < 0.7) {
    const co = g.companies.find((c) => c.aim === 'ladder' && c.seg === l.seg && c.members.length > 6);
    const heir = co?.members.find((m) => !m.dead && !m.carry && m.lvl === 'ground');
    if (heir) { heir.carry = true; heir.t = 0; }
  }
}

// ================================================================ the tick

const HB = 4; // hash bucket size, metres
const coById = new Map<number, Company>(); // rebuilt every tick
const hkey = (bx: number, bz: number) => ((bz + 100) << 10) | (bx + 100);
function rehash(g: Game) {
  g.hash.clear();
  for (const u of g.units) {
    if (u.dead) continue;
    const k = hkey(Math.floor(u.x / HB), Math.floor(u.z / HB));
    let b = g.hash.get(k);
    if (!b) { b = []; g.hash.set(k, b); }
    b.push(u);
  }
}
/** Everyone within r of (x, z), at any height. */
function near(g: Game, x: number, z: number, r: number, fn: (u: Unit) => void) {
  const x0 = Math.floor((x - r) / HB), x1 = Math.floor((x + r) / HB), z0 = Math.floor((z - r) / HB), z1 = Math.floor((z + r) / HB);
  for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
    const b = g.hash.get(hkey(bx, bz));
    if (b) for (const u of b) if (!u.dead) fn(u);
  }
}

function shoot(g: Game, u: Unit, tgt: Unit | Engine, isEngine: boolean) {
  const st = STATS[u.kind];
  const sec = u.lvl === 'wall' ? g.segs[u.seg] : null;
  const fire = !!sec && sec.equip === 'brazier' && u.team === 0;
  const tx = tgt.x, tz = tgt.z, ty = isEngine ? 2 : (tgt as Unit).y + 1.1;
  const d = Math.hypot(tx - u.x, tz - u.z);
  let chance = Math.max(0.25, 0.95 - d / 110);
  if (!isEngine && (tgt as Unit).lvl === 'wall') chance *= 0.5; // merlons
  const pierce = u.kind === 'xbow' ? 0.8 : 0.1;
  const dmg = (st.dmg ?? 5) * u.pow * (fire ? 1.4 : 1) * (isEngine ? 0.25 : 1);
  const hits = g.rnd() < chance;
  const jx = hits ? 0 : (g.rnd() - 0.5) * 5, jz = hits ? 0 : (g.rnd() - 0.5) * 5;
  g.shots.push({
    kind: fire ? 'fire' : u.team === 1 ? 'foe' : u.kind === 'xbow' ? 'bolt' : 'arrow',
    x0: u.x, y0: u.y + 1.5, z0: u.z, x1: tx + jx, y1: hits ? ty : 0, z1: tz + jz, t: 0, dur: d / (u.kind === 'xbow' ? 60 : 40) + 0.15,
    hit: hits ? () => {
      if (isEngine) hurtEngine(g, tgt as Engine, dmg);
      else { hurt(g, tgt as Unit, dmg, pierce); if (fire && !(tgt as Unit).dead) (tgt as Unit).burn = 3; }
    } : null,
  });
  u.face = Math.atan2(tx - u.x, tz - u.z);
  u.shots++;
  if (g.rnd() < 0.08) g.events.push(u.team ? 'bow2' : 'bow');
}

export function tick(g: Game, dt: number) {
  if (g.phase === 'lost') { ageFx(g, dt); return; }
  if (g.phase === 'wave') {
    g.clock += dt;
    while (g.queue.length && g.queue[0].at <= g.clock) g.queue.shift()!.fn();
  }
  g.budget = 1;
  rehash(g);
  coById.clear();
  for (const c of g.companies) coById.set(c.id, c);
  for (const u of g.units) if (!u.dead) step(g, u, dt);
  for (const e of g.engines) if (!e.dead) stepEngine(g, e, dt);

  // ladders: shoved off by whoever on the wall has nobody to fight
  for (const l of g.ladders.slice()) {
    if (l.siege) continue;
    let shove = 0, foes = 0;
    near(g, l.tx, l.tz, 3.5, (u) => {
      if (u.lvl !== 'wall') return;
      if (u.team === 1) foes++;
      else if (!u.path.length && !u.tgt) shove += u.kind === 'spear' ? 0.14 : 0.05;
    });
    if (foes) l.push = Math.max(0, l.push - dt * 0.5);
    else l.push += shove * dt;
    if (l.push >= 1) dropLadder(g, l);
  }

  if (g.phase === 'wave') equipment(g, dt);

  // the dead go
  if (g.units.some((u) => u.dead)) {
    g.units = g.units.filter((u) => !u.dead);
    for (const sq of g.squads) sq.members = sq.members.filter((u) => !u.dead);
    for (const co of g.companies) co.members = co.members.filter((u) => !u.dead);
    g.companies = g.companies.filter((c) => c.members.length);
  }
  g.engines = g.engines.filter((e) => !e.dead);

  for (const s of g.shots) { s.t += dt; if (s.t >= s.dur && s.hit) { const h = s.hit; s.hit = null; h(); } }
  g.shots = g.shots.filter((s) => s.t < s.dur);
  ageFx(g, dt);

  if (g.keep <= 0) { g.keep = 0; g.phase = 'lost'; g.events.push('lost'); return; }
  if (g.phase === 'wave' && g.clock > 300 && !g.queue.length) {
    const left = g.units.filter((u) => u.team === 1);
    if (left.length < 100 && left.every((u) => !isInside(u.x, u.z) && u.lvl === 'ground')) {
      for (const u of left) u.dead = true;
      g.units = g.units.filter((u) => !u.dead);
      g.companies = [];
      for (const e of g.engines) e.state = 'leave';
      g.fx.push({ kind: 'text', x: 0, y: 0, z: 0, t: 0, dur: 2.5, text: 'The last of them flee', color: '#f4cf6a' });
    }
  }
  if (g.phase === 'wave' && !g.queue.length && !g.units.some((u) => u.team === 1) && g.engines.every((e) => e.state === 'docked' || e.state === 'leave')) {
    g.phase = 'build';
    const bonus = 400 + g.wave * 100;
    g.gold += bonus;
    g.engines = []; g.ladders = []; g.companies = [];
    for (const u of g.units) { u.hp = u.max; u.burn = 0; }
    g.fx.push({ kind: 'text', x: 0, y: 0, z: 0, t: 0, dur: 3, text: `Wave ${g.wave} held  +${bonus} gold`, color: '#f4cf6a' });
    g.events.push('won');
  }
}
function ageFx(g: Game, dt: number) {
  for (const f of g.fx) f.t += dt;
  g.fx = g.fx.filter((f) => f.t < f.dur);
}

function equipment(g: Game, dt: number) {
  for (const s of g.segs) {
    if (!s.equip || s.breached) continue;
    s.fired += dt;
    let crew = 0;
    for (const sq of postedOn(g, s.id)) for (const u of sq.members) if (u.lvl === 'wall' && u.seg === s.id) crew++;
    if (!crew) continue;
    s.cd -= dt;
    if (s.cd > 0) continue;
    if (s.equip === 'oil') {
      // whoever crowds the foot of the wall, its ladders or its gate
      const bx = s.cx + s.nx * (s.wid / 2 + 2.5), bz = s.cz + s.nz * (s.wid / 2 + 2.5);
      const under: Unit[] = [];
      near(g, bx, bz, s.len / 2 + 2, (u) => {
        if (u.team !== 1 || (u.lvl !== 'ground' && u.lvl !== 'climb')) return;
        const across = (u.x - bx) * s.nx + (u.z - bz) * s.nz, along = (u.x - bx) * s.ux + (u.z - bz) * s.uz;
        if (Math.abs(across) < 3.5 && Math.abs(along) < s.len / 2) under.push(u);
      });
      const ram = s.gate >= 0 ? g.engines.find((e) => e.kind === 'ram' && e.state === 'work' && Math.hypot(e.x - bx, e.z - bz) < 8) : undefined;
      if (under.length >= 6 || ram) {
        s.cd = 12; s.fired = 0;
        for (const u of under) { hurt(g, u, 80); u.burn = 3; }
        if (ram) hurtEngine(g, ram, 220);
        g.fx.push({ kind: 'oil', x: bx, y: s.h, z: bz, t: 0, dur: 1.8, text: String(s.len) });
        g.events.push('oil');
      } else s.cd = 0.4;
    } else if (s.equip === 'ballista') {
      // engines first; else the thickest crowd of men in reach
      let tx = 0, tz = 0, best: Engine | null = null, bd = 120;
      for (const e of g.engines) if (e.state !== 'leave' || e.kind === 'trebuchet') { const d = Math.hypot(e.x - s.cx, e.z - s.cz); if (d < bd) { bd = d; best = e; } }
      if (best) { tx = best.x; tz = best.z; }
      else {
        let most = 3;
        for (const [k, b] of g.hash) {
          let n = 0;
          for (const u of b) if (u.team === 1 && u.lvl === 'ground') n++;
          if (n <= most) continue;
          const x = ((k & 1023) - 100 + 0.5) * HB, z = ((k >> 10) - 100 + 0.5) * HB;
          const d = Math.hypot(x - s.cx, z - s.cz);
          if (d > 100 || d < 8 || (x - s.cx) * s.nx + (z - s.cz) * s.nz < 0) continue;
          most = n; tx = x; tz = z;
        }
        if (most === 3) { s.cd = 0.5; continue; }
      }
      s.cd = 4; s.fired = 0;
      const ang = Math.atan2(tx - s.cx, tz - s.cz), sx = Math.sin(ang), cz = Math.cos(ang);
      const reach = Math.hypot(tx - s.cx, tz - s.cz) + 25;
      g.shots.push({ kind: 'ballista', x0: s.cx, y0: s.h + 1.5, z0: s.cz, x1: s.cx + sx * reach, y1: 0.3, z1: s.cz + cz * reach, t: 0, dur: reach / 90, hit: null });
      near(g, s.cx + sx * reach / 2, s.cz + cz * reach / 2, reach / 2 + 2, (u) => {
        if (u.team !== 1 || u.lvl !== 'ground') return;
        const px = u.x - s.cx, pz = u.z - s.cz, along = px * sx + pz * cz, off = Math.abs(px * cz - pz * sx);
        if (along > 4 && along < reach && off < 1.0) hurt(g, u, 100, 0.8);
      });
      if (best) hurtEngine(g, best, 170);
      g.events.push('ballista');
    } else s.cd = 1;
  }
}

// --- one soldier

function step(g: Game, u: Unit, dt: number) {
  const st = STATS[u.kind];
  u.hit = Math.max(0, u.hit - dt);
  u.swing = Math.max(0, u.swing - dt);
  u.cd -= dt; u.think -= dt; u.jam -= dt;
  u.moving = false;
  if (u.burn > 0) { u.burn -= dt; hurt(g, u, dt * 9); if (u.dead) return; }

  // on a ladder or the stairs: carry on till the top (or bottom)
  if (u.lvl === 'climb') {
    const l = u.ladder;
    if (!l) { u.lvl = 'ground'; u.y = 0; return; }
    u.t += dt;
    const k = Math.min(1, u.t / u.t0), h = g.segs[l.seg].h;
    u.x = l.x + (l.tx - l.x) * k; u.z = l.z + (l.tz - l.z) * k; u.y = h * k; u.seg = l.seg;
    u.moving = true;
    if (k >= 1) { l.climbing = Math.max(0, l.climbing - 1); u.ladder = null; u.lvl = 'wall'; u.think = 0; u.path = []; g.events.push('onWall'); }
    return;
  }
  if (u.lvl === 'stair') {
    const p = u.stair as { k: 'up' | 'down'; x: number; z: number; seg?: number };
    u.t += dt;
    const k = Math.min(1, u.t / u.t0);
    u.x = u.fx + (p.x - u.fx) * k; u.z = u.fz + (p.z - u.fz) * k;
    const top = p.k === 'up' ? g.segs[p.seg!].h : 0;
    u.y = u.fy + (top - u.fy) * k;
    u.moving = true;
    if (k >= 1) {
      u.stair = null;
      if (p.k === 'up') { u.lvl = 'wall'; u.seg = p.seg!; } else { u.lvl = 'ground'; u.seg = -1; u.y = 0; }
      if (u.reroute && u.slot) { u.reroute = false; route(g, u, u.slot); }
    }
    return;
  }

  // a fight within reach comes first
  if (u.think <= 0 || (u.tgt && u.tgt.dead)) {
    u.think = 0.35 + g.rnd() * 0.3;
    u.tgt = findFoe(g, u);
  }
  const t = u.tgt;
  if (t && !t.dead) {
    const d = Math.hypot(t.x - u.x, t.z - u.z), level = Math.abs(t.y - u.y) < 1.4;
    if (st.range && !(level && d < 2.5) && !(u.team === 1 && u.shots > 36)) {
      if (u.cd <= 0 && d <= rangeOf(g, u)) { u.cd = st.fire! * (0.85 + g.rnd() * 0.3); shoot(g, u, t, false); }
      if (u.team === 1 || !u.path.length) return; // bows hold their ground while there's something to shoot
    } else if (level && d < 1.6) {
      if (u.cd <= 0) {
        u.cd = st.rate * (0.85 + g.rnd() * 0.3); u.swing = 0.35;
        hurt(g, t, st.melee * u.pow * (0.8 + g.rnd() * 0.4));
        if (g.rnd() < 0.12) g.events.push('clash');
      }
      u.face = Math.atan2(t.x - u.x, t.z - u.z);
      return;
    } else if (level && d < chaseRange(u) && !(u.team === 0 && u.path.length)) {
      moveToward(g, u, t.x, t.z, st.speed, dt);
      return;
    }
  } else if (!st.range && u.team === 0 && u.lvl === 'wall' && !u.path.length) {
    // nobody up here to fight: drop rocks on whoever crowds the foot of the wall
    if (u.cd <= 0) {
      let low: Unit | null = null, ld = 7.5;
      near(g, u.x, u.z, 7.5, (o) => {
        if (o.team !== 1 || (o.lvl !== 'ground' && o.lvl !== 'climb') || isInside(o.x, o.z)) return;
        const d = Math.hypot(o.x - u.x, o.z - u.z) - (o.lvl === 'climb' ? 3 : 0);
        if (d < ld) { ld = d; low = o; }
      });
      const o = low as Unit | null;
      if (!o) u.cd = 0.5 + g.rnd() * 0.4;
      else {
        u.cd = 2.4 * (0.85 + g.rnd() * 0.3); u.swing = 0.35; u.face = Math.atan2(o.x - u.x, o.z - u.z);
        const dmg = 16 * u.pow;
        g.shots.push({ kind: 'rock', x0: u.x, y0: u.y + 1.4, z0: u.z, x1: o.x, y1: o.y + 0.8, z1: o.z, t: 0, dur: 0.55, hit: () => hurt(g, o, dmg, 0.3) });
      }
    }
  } else if (!st.range && u.team === 0 && u.lvl === 'ground' && g.engines.length) {
    const e = g.engines.find((q) => q.state !== 'leave' && Math.hypot(q.x - u.x, q.z - u.z) < chaseRange(u) + 2);
    if (e && !u.path.length) {
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d < 3.2) { if (u.cd <= 0) { u.cd = st.rate; u.swing = 0.35; hurtEngine(g, e, st.melee * u.pow); if (g.rnd() < 0.1) g.events.push('clash'); } u.face = Math.atan2(e.x - u.x, e.z - u.z); }
      else moveToward(g, u, e.x, e.z, st.speed, dt);
      return;
    }
  } else if (st.range && u.team === 0 && u.cd <= 0 && g.engines.length) {
    // nobody to shoot: an engine will do
    const R = rangeOf(g, u);
    const e = g.engines.find((q) => q.state !== 'leave' && Math.hypot(q.x - u.x, q.z - u.z) < R);
    if (e) { u.cd = st.fire! * (0.85 + g.rnd() * 0.3); shoot(g, u, e, true); }
  }

  if (u.team === 0) defender(g, u, dt);
  else attacker(g, u, dt);
}

const rangeOf = (g: Game, u: Unit) => (STATS[u.kind].range ?? 0) + (u.lvl === 'wall' ? Math.min(14, g.segs[u.seg].h * 1.3) : 0);
const chaseRange = (u: Unit) => (u.lvl === 'wall' ? 9 : u.team === 0 ? (u.slot && u.slot.seg < 0 ? 14 : 4) : 9);

function findFoe(g: Game, u: Unit): Unit | null {
  let best: Unit | null = null, bv = Infinity;
  if (STATS[u.kind].range && !(u.team === 1 && u.shots > 36)) {
    const R = rangeOf(g, u);
    near(g, u.x, u.z, R, (o) => {
      if (o.team === u.team || o.lvl === 'stair') return;
      if (u.lvl === 'ground' && o.lvl === 'ground' && isInside(u.x, u.z) !== isInside(o.x, o.z)) return;
      const d = Math.hypot(o.x - u.x, o.z - u.z);
      if (d > R) return;
      let v = d + (o.id % 7) * 2; // a little spread so a whole company doesn't pick the same man
      if (u.team === 0) { if (o.lvl === 'climb') v -= 30; if (o.lvl === 'wall') v -= 20; if (o.carry) v -= 4; }
      else if (o.lvl !== 'wall') v += 25; // their bows aim at the battlements
      if (Math.abs(o.y - u.y) < 1.4 && d < 2.5) v -= 100; // someone in my face
      if (v < bv) { bv = v; best = o; }
    });
    return best;
  }
  const R = chaseRange(u);
  near(g, u.x, u.z, R, (o) => {
    if (o.team === u.team || Math.abs(o.y - u.y) > 1.4 || o.lvl === 'climb' || o.lvl === 'stair') return;
    const d = Math.hypot(o.x - u.x, o.z - u.z);
    if (d < R && d < bv) { bv = d; best = o; }
  });
  return best;
}

/** Walk towards a point: straight along a wall walk; on the ground straight if the way is clear, else by a flow field. */
function moveToward(g: Game, u: Unit, x: number, z: number, speed: number, dt: number): boolean {
  const dx = x - u.x, dz = z - u.z, L = Math.hypot(dx, dz);
  if (L < 0.08) return true;
  const mv = Math.min(L, speed * dt);
  u.face = Math.atan2(dx, dz); u.moving = true;
  if (u.lvl === 'wall') {
    u.x += (dx / L) * mv; u.z += (dz / L) * mv;
    const s = g.segs[u.seg];
    if (!inSeg(s, u.x, u.z)) { const n = s.links.find((k) => inSeg(g.segs[k], u.x, u.z) && !g.segs[k].breached); if (n !== undefined) u.seg = n; }
    u.y = g.segs[u.seg].h;
    return L <= mv;
  }
  let vx = dx / L, vz = dz / L;
  const look = Math.min(L, 1.5);
  if (!walkableFor(g, u.x + vx * look, u.z + vz * look, u.team) || (L > 3 && !walkableFor(g, u.x + vx * Math.min(L, 5), u.z + vz * Math.min(L, 5), u.team))) {
    const h = downhill(pointField(g, u.team, x, z), u.x, u.z);
    if (h) { vx = h.dx; vz = h.dz; }
  }
  walk(g, u, vx, vz, mv);
  return L <= mv;
}
function inSeg(s: Seg, x: number, z: number) {
  const px = x - s.cx, pz = z - s.cz, a = px * s.ux + pz * s.uz, b = px * -s.uz + pz * s.ux;
  return Math.abs(a) <= s.len / 2 + 0.4 && Math.abs(b) <= s.wid / 2 + 0.4;
}
/** A step on the ground, shouldering past friends and never into a wall. */
function walk(g: Game, u: Unit, vx: number, vz: number, dist: number) {
  if (u.jam > 0) return;
  let sx = 0, sz = 0, ahead = 0;
  near(g, u.x, u.z, 1, (o) => {
    if (o === u || o.lvl !== 'ground') return;
    const ox = u.x - o.x, oz = u.z - o.z, d = Math.hypot(ox, oz);
    if (d < 0.8 && d > 0.001) {
      sx += (ox / d) * (0.8 - d); sz += (oz / d) * (0.8 - d);
      if (d < 0.6 && ox * vx + oz * vz < 0) ahead++;
    }
  });
  // a press of bodies in front: hold, and only shuffle apart, so a crowd backs up instead of piling into one spot
  if (ahead >= 2) { vx = 0; vz = 0; dist *= 0.5; u.jam = 0.12 + g.rnd() * 0.2; }
  vx += sx * 2; vz += sz * 2;
  const L = Math.hypot(vx, vz) || 1;
  vx /= L; vz /= L;
  const nx = u.x + vx * dist, nz = u.z + vz * dist;
  if (walkableFor(g, nx, nz, u.team)) { u.x = nx; u.z = nz; }
  else if (walkableFor(g, nx, u.z, u.team)) u.x = nx;
  else if (walkableFor(g, u.x, nz, u.team)) u.z = nz;
  u.moving = true;
}
function followField(g: Game, u: Unit, f: Int32Array | null, speed: number, dt: number) {
  const h = downhill(f, u.x, u.z);
  if (!h) return null;
  u.face = Math.atan2(h.dx, h.dz);
  walk(g, u, h.dx, h.dz, speed * dt);
  return h;
}

function defender(g: Game, u: Unit, dt: number) {
  const st = STATS[u.kind];
  if (u.path.length) {
    const p = u.path[0];
    if (p.k === 'up' || p.k === 'down') {
      if ((p.k === 'up') !== (u.lvl === 'ground')) { u.path = []; return; }
      u.path.shift(); u.stair = p;
      u.lvl = 'stair'; u.t = 0; u.t0 = p.k === 'up' ? g.segs[p.seg].h * 0.3 + 1 : 2.4; u.fx = u.x; u.fz = u.z; u.fy = u.y;
      return;
    }
    if ((p.k === 'wall') !== (u.lvl === 'wall')) { u.path = []; return; }
    const speed = u.lvl === 'wall' ? st.speed * 0.85 : st.speed;
    if (moveToward(g, u, p.x, p.z, speed, dt) || (p.k === 'ground' && Math.hypot(p.x - u.x, p.z - u.z) < 0.5)) u.path.shift();
    return;
  }
  if (!u.slot) return;
  // at the post, or drifting back to it after a scuffle
  const d = Math.hypot(u.slot.x - u.x, u.slot.z - u.z);
  if (u.slot.seg >= 0 && u.lvl === 'ground') { route(g, u, u.slot); return; }
  if (u.slot.seg < 0 && u.lvl === 'wall') { route(g, u, u.slot); return; }
  if (d > 0.15) {
    if (u.lvl === 'wall' && (d > 6 || !sameNet(g, u.seg, u.slot.seg))) { route(g, u, u.slot); return; }
    moveToward(g, u, u.slot.x, u.slot.z, st.speed * 0.7, dt);
  } else if (u.lvl === 'wall') { const s = g.segs[u.seg]; u.face = Math.atan2(s.nx, s.nz); }
  else u.face = Math.PI;
}

function attacker(g: Game, u: Unit, dt: number) {
  const st = STATS[u.kind];
  // on the wall with nobody to fight: along to the nearest stairs and down into the bailey
  if (u.lvl === 'wall') {
    if (!u.path.length) {
      const stairs = stairsOf(g, u.seg).filter((q) => wallPath(g, u.seg, q.id));
      const sd = stairs.sort((a, b) => Math.hypot(a.cx - u.x, a.cz - u.z) - Math.hypot(b.cx - u.x, b.cz - u.z))[0];
      if (!sd) return;
      const p = wallPath(g, u.seg, sd.id)!;
      for (let i = 1; i < p.length; i++) u.path.push({ k: 'wall', x: g.segs[p[i]].cx, z: g.segs[p[i]].cz, seg: p[i] });
      u.path.push({ k: 'down', x: sd.stair!.x, z: sd.stair!.z });
    }
    const p = u.path[0];
    if (p.k === 'down') { u.path.shift(); u.stair = p; u.lvl = 'stair'; u.t = 0; u.t0 = 2.2; u.fx = u.x; u.fz = u.z; u.fy = u.y; return; }
    if (moveToward(g, u, p.x, p.z, st.speed * 0.85, dt)) u.path.shift();
    return;
  }
  const co = coById.get(u.sq) ?? g.companies.find((c) => c.id === u.sq);
  if (!co || co.aim === 'gate' || isInside(u.x, u.z)) { toKeep(g, u, dt); return; }
  if (co.aim === 'shoot') {
    // stand off and shoot; out of arrows, join the assault
    if (u.shots > 36) { toKeep(g, u, dt); return; }
    const k = co.members.indexOf(u), fx = co.x + ((k % 10) - 4.5) * 1.4, fz = co.z - Math.floor(k / 10) * 1.6;
    if (Math.hypot(fx - u.x, fz - u.z) > 0.6) moveToward(g, u, fx, fz, st.speed, dt);
    else if (!u.tgt) {
      co.quiet += dt / co.members.length;
      if (co.quiet > 5) { co.quiet = 0; const s = g.segs[co.seg]; co.x -= s.nx * 5; co.z -= s.nz * 5; }
    } else u.face = Math.atan2(g.segs[co.seg].cx - u.x, g.segs[co.seg].cz - u.z);
    return;
  }
  // a ladder company
  const s = g.segs[co.seg];
  const ls = g.ladders.filter((l) => l.seg === co.seg);
  if (s.breached) { co.aim = 'gate'; return; }
  if (!ls.length && !co.members.some((m) => m.carry)) {
    // our ladders are gone: try another close by, else make for the gate
    const alt = g.ladders.filter((l) => Math.hypot(l.x - u.x, l.z - u.z) < 45).sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z))[0];
    if (alt) co.seg = alt.seg; else co.aim = 'gate';
    return;
  }
  if (u.carry) {
    // carry it to its spot along the wall, and set it up
    const carriers = co.members.filter((m) => m.carry), k = carriers.indexOf(u);
    const a = ((k + 0.5) / carriers.length - 0.5) * Math.max(0, s.len - 5) + ((co.id * 7) % 5 - 2) * 0.6;
    const fx = s.cx + s.ux * a + s.nx * (s.wid / 2 + 3), fz = s.cz + s.uz * a + s.nz * (s.wid / 2 + 3);
    if (Math.hypot(fx - u.x, fz - u.z) > 0.7) { u.t = 0; moveToward(g, u, fx, fz, st.speed * 0.8, dt); return; }
    u.t += dt; u.face = Math.atan2(-s.nx, -s.nz);
    if (u.t > 2) {
      u.carry = false; u.t = 0;
      g.ladders.push({ id: g.nextId++, seg: s.id, x: fx, z: fz, tx: s.cx + s.ux * a + s.nx * 0.4, tz: s.cz + s.uz * a + s.nz * 0.4, push: 0, climbing: 0, last: 0, siege: null });
      g.events.push('ladderUp');
    }
    return;
  }
  if (!ls.length) {
    // waiting for the ladders: hang back short of the wall
    const k = co.members.indexOf(u);
    const wx = s.cx + s.nx * 13 + s.ux * ((k % 12) - 6) * 1.2, wz = s.cz + s.nz * 13 + s.uz * ((k % 12) - 6) * 1.2 + s.nz * Math.floor(k / 12) * 1.3;
    if (Math.hypot(wx - u.x, wz - u.z) > 1) moveToward(g, u, wx, wz, st.speed, dt);
    return;
  }
  // up the nearest ladder in turn
  const l = ls.reduce((a, b) => (Math.hypot(a.x - u.x, a.z - u.z) + a.climbing * 3 < Math.hypot(b.x - u.x, b.z - u.z) + b.climbing * 3 ? a : b));
  const d = Math.hypot(l.x - u.x, l.z - u.z);
  if (d > 1.3) { moveToward(g, u, l.x, l.z, st.speed, dt); return; }
  if (g.clock - l.last > (l.siege ? 0.45 : 1.1) && l.climbing < 4) {
    l.last = g.clock; l.climbing++;
    u.lvl = 'climb'; u.ladder = l; u.t = 0; u.t0 = l.siege ? 1.4 : 3 + g.segs[l.seg].h * 0.2;
  }
}
/** Inside the outer ring, or the barbican? */
export const isInside = (x: number, z: number) => (x > -OUTER.x + 1.5 && x < OUTER.x - 1.5 && z > OUTER.z0 + 1.5 && z < OUTER.z1 - 1.5) || (x > -5.3 && x < 5.3 && z > -10 && z < -4.5);
export const inInner = (x: number, z: number) => x > -INNER.x + 1.75 && x < INNER.x - 1.75 && z > INNER.z0 + 1.75 && z < INNER.z1 - 1.75;

function toKeep(g: Game, u: Unit, dt: number) {
  const st = STATS[u.kind];
  const kd = Math.max(Math.abs(u.x - KEEP.x) - KEEP.half, Math.abs(u.z - KEEP.z) - KEEP.half);
  if (kd < 1.4) {
    // at the keep: hack at it
    if (u.cd <= 0) { u.cd = st.rate; u.swing = 0.35; g.keep -= st.melee * 0.2; if (g.rnd() < 0.05) g.events.push('keepHit'); }
    u.face = Math.atan2(KEEP.x - u.x, KEEP.z - u.z);
    return;
  }
  const f = keepField(g);
  if (!f) { walk(g, u, KEEP.x - u.x, KEEP.z - u.z, st.speed * dt); return; }
  const h = downhill(f, u.x, u.z);
  if (!h) return;
  if (g.grid[h.next] === GATE && !walkable(g, h.next, 1)) {
    // a shut gate in the way: batter it
    const gt = g.gates[g.gateOf[h.next]];
    if (u.cd <= 0) { u.cd = st.rate * 1.3; u.swing = 0.35; gt.hp -= st.melee * 0.05; if (gt.hp <= 0) gateDown(g, gt); }
    u.face = Math.atan2(h.dx, h.dz);
    return;
  }
  followField(g, u, f, st.speed, dt);
}
function gateDown(g: Game, gt: Gate) {
  if (gt.hp < 0) gt.hp = 0;
  g.fields.clear();
  g.fx.push({ kind: 'smash', x: gt.x, y: 2, z: gt.z, t: 0, dur: 1.6 });
  g.fx.push({ kind: 'text', x: 0, y: 0, z: 0, t: 0, dur: 2.5, text: `They're through ${gt.name}!`, color: '#ff8a6a' });
  g.events.push('gateDown');
}

// --- engines

function stepEngine(g: Game, e: Engine, dt: number) {
  e.hit = Math.max(0, e.hit - dt);
  e.cd -= dt;
  const r = g.rnd;
  const moveTo = (x: number, z: number, speed: number) => {
    const d = Math.hypot(x - e.x, z - e.z);
    if (d < 0.8) return true;
    let vx = (x - e.x) / d, vz = (z - e.z) / d;
    if (!walkableFor(g, e.x + vx * 3, e.z + vz * 3, 1)) { const h = downhill(pointField(g, 1, x, z), e.x, e.z); if (h) { vx = h.dx; vz = h.dz; } }
    e.x += vx * speed * dt; e.z += vz * speed * dt; e.face = Math.atan2(vx, vz);
    return false;
  };
  if (e.state === 'leave') {
    if (e.kind !== 'trebuchet') { e.z -= 2 * dt; e.face = Math.PI; }
    if (e.z < SPAWN_Z - 5) e.dead = true;
    return;
  }
  if (e.kind === 'trebuchet') {
    if (e.state === 'move') { if (moveTo(e.gx, e.gz, 1.5)) { e.state = 'work'; e.cd = 4; } return; }
    if (e.cd > 0) return;
    // at a stretch of wall that faces it: the most crowded of the nearer ones
    const opts = g.segs.filter((s) => s.kind === 'wall' && !s.breached && s.ring !== 'inner' && Math.hypot(s.cx - e.x, s.cz - e.z) < 150 && (s.cx - e.x) * s.nx + (s.cz - e.z) * s.nz < 0);
    if (!opts.length || e.ammo <= 0) { e.state = 'leave'; return; }
    const score = (s: Seg) => postedOn(g, s.id).reduce((a, q) => a + q.members.length, 0) * 2 - Math.hypot(s.cx - e.x, s.cz - e.z) * 0.5 + (s.hp < s.max ? 10 : 0);
    const pick = opts.sort((a, b) => score(b) - score(a))[r() < 0.7 ? 0 : Math.floor(r() * opts.length)];
    const a = (r() - 0.5) * pick.len * 0.8, tx = pick.cx + pick.ux * a + (r() - 0.5) * 2, tz = pick.cz + pick.uz * a + (r() - 0.5) * 2;
    e.cd = 9 + r() * 3; e.face = Math.atan2(tx - e.x, tz - e.z); e.ammo--;
    g.shots.push({
      kind: 'stone', x0: e.x, y0: 7, z0: e.z, x1: tx, y1: pick.h * 0.8, z1: tz, t: 0, dur: 3.4,
      hit: () => {
        hurtSeg(g, pick, 75);
        g.fx.push({ kind: 'dust', x: tx, y: pick.h * 0.8, z: tz, t: 0, dur: 1.3 });
        near(g, tx, tz, 2.5, (u) => { if (u.team === 0 && u.lvl === 'wall') hurt(g, u, 40); });
        g.events.push('crash');
      },
    });
    g.events.push('throw');
    return;
  }
  if (e.kind === 'siege') {
    if (e.state === 'move') {
      const s = g.segs[e.seg];
      if (s.breached) { e.state = 'leave'; return; }
      if (moveTo(e.gx, e.gz, 1.3)) {
        e.state = 'docked'; e.cd = 1.5; e.face = Math.atan2(-s.nx, -s.nz);
        const a = (e.x - s.cx) * s.ux + (e.z - s.cz) * s.uz;
        g.ladders.push({ id: g.nextId++, seg: s.id, x: e.x, z: e.z, tx: s.cx + s.ux * a, tz: s.cz + s.uz * a, push: 0, climbing: 0, last: 0, siege: e });
        g.events.push('dock');
      }
      return;
    }
    if (e.state === 'docked' && e.carry > 0 && e.cd <= 0) {
      // men pour over the drawbridge onto the wall
      const s = g.segs[e.seg];
      if (s.breached) { e.carry = 0; return; }
      e.cd = 0.6; e.carry--;
      const a = (e.x - s.cx) * s.ux + (e.z - s.cz) * s.uz;
      let co = g.companies.find((c) => c.id === -e.id);
      if (!co) { co = { id: -e.id, kind: 'foot', aim: 'gate', seg: s.id, x: 0, z: 0, members: [], quiet: 0 }; g.companies.push(co); }
      const u = makeUnit(g, 1, 'foot', s.cx + s.ux * (a + (r() - 0.5) * 2), s.cz + s.uz * (a + (r() - 0.5) * 2), co.id);
      u.lvl = 'wall'; u.seg = s.id; u.y = s.h;
      co.members.push(u);
    }
    return;
  }
  // a ram: down the attackers' way to the keep, stopping to batter each gate
  if (!g.queue.length && !g.units.some((u) => u.team === 1)) { e.state = 'leave'; return; }
  const f = keepField(g), h = downhill(f, e.x, e.z);
  if (!h) return;
  let gi = -1;
  for (const k of [1, 2, 3]) { const c = cellOf(e.x + h.dx * k, e.z + h.dz * k); if (c >= 0 && g.grid[c] === GATE && g.gates[g.gateOf[c]].hp > 0) { gi = g.gateOf[c]; break; } }
  if (gi >= 0) {
    e.state = 'work'; e.face = Math.atan2(h.dx, h.dz);
    if (e.cd <= 0) {
      e.cd = 2.6;
      const gt = g.gates[gi];
      gt.hp -= 40;
      g.fx.push({ kind: 'dust', x: e.x + h.dx * 3, y: 2, z: e.z + h.dz * 3, t: 0, dur: 0.8 });
      g.events.push('ram');
      if (gt.hp <= 0) gateDown(g, gt);
    }
    return;
  }
  const kd = Math.max(Math.abs(e.x - KEEP.x) - KEEP.half, Math.abs(e.z - KEEP.z) - KEEP.half);
  if (kd < 3.5) { e.state = 'work'; if (e.cd <= 0) { e.cd = 2.4; g.keep -= 60; g.events.push('ram'); } return; }
  e.state = 'move';
  e.x += h.dx * 1.8 * dt; e.z += h.dz * 1.8 * dt; e.face = Math.atan2(h.dx, h.dz);
}

// ================================================================ for the page

export const segAt = (g: Game, x: number, z: number) => g.segs.find((s) => inSeg(s, x, z));
export const squadOf = (g: Game, u: Unit) => (u.team === 0 ? g.squads.find((s) => s.id === u.sq) ?? null : null);
export function walkableFor(g: Game, x: number, z: number, team: number) { const c = cellOf(x, z); return c >= 0 && walkable(g, c, team); }

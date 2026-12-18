// Brawlbox: the battle rules. Pure and deterministic, so every player's browser can run the same
// fight from the same commands (lockstep): only +, -, *, / and sqrt on numbers, a seeded
// generator for luck, and a state that is plain data (it goes over the wire as JSON to resync).

import { BASE, UNITS, type ShotKind, type UnitDef } from './units';

export const TICK = 1 / 30;
export const MAPS = [{ name: 'Small', w: 150, h: 96 }, { name: 'Medium', w: 230, h: 136 }, { name: 'Huge', w: 340, h: 200 }];
export const TEAMS = [
  { name: 'Red', color: 0xd8432e }, { name: 'Blue', color: 0x3f73d8 }, { name: 'Green', color: 0x4fa83f }, { name: 'Gold', color: 0xe0b03c },
];
export const MAX_UNITS = 5000; // on the field at once, everyone together
export const FLY_H = 4.5;

export interface Settings {
  gold: number;    // what each player starts with
  income: number;  // gold a second
  bounty: number;  // share of a unit's price paid for killing it (0..1)
  squad: number;   // times the usual number of bodies per purchase
  cap: number;     // units one player may have at once
  map: number;     // index into MAPS
  zone: number;    // 0: spawn on your own side only, 1: anywhere
  baseHp: number;  // 0: no bases, the fight never ends
  frozen: boolean; // start frozen: place armies, then the host says go
  free: boolean;   // everything is free
}
export const DEFAULTS: Settings = { gold: 1000, income: 15, bounty: 0.3, squad: 1, cap: 600, map: 1, zone: 0, baseHp: 6000, frozen: false, free: false };

export interface Player { name: string; team: number; bot: boolean; gold: number; kills: number; lost: number; units: number; spent: number; out: boolean; want: number }
export interface Unit {
  id: number; d: number; p: number; t: number;
  x: number; z: number; hp: number; max: number;
  cd: number; think: number; tgt: number; sp: number; run: number; jam: number;
  burn: number; bd: number; bp: number; slow: number; sf: number;
  fx: number; fz: number; // facing, a unit vector
  hit: number; dead: boolean;
}
export interface Shot { k: ShotKind; x0: number; z0: number; y0: number; x1: number; z1: number; y1: number; t: number; dur: number; tgt: number; src: number; d: number; p: number; team: number; dmg: number }
export interface Game {
  tick: number; seed: number; set: Settings; w: number; h: number;
  players: Player[]; teams: number[]; units: Unit[]; shots: Shot[];
  nextId: number; frozen: boolean; over: number; // over: -1 while it lasts, else the winning team
}
export type Cmd =
  | { k: 's'; p: number; d: number; x: number; z: number } // spawn
  | { k: 'f' }                                             // freeze or unfreeze (host)
  | { k: 'c' }                                             // clear the field (host)
  | { k: 'g'; n: number };                                 // gold for everyone (host)

/** Things worth a sound or a puff. Not part of the state: each browser drains its own. */
export interface Ev { k: 'die' | 'boom' | 'spawn' | 'hit' | 'shot' | 'base' | 'heal'; x: number; z: number; r?: number; d?: number; t?: number; fly?: boolean }
export const events: Ev[] = [];
const ev = (e: Ev) => { if (events.length < 400) events.push(e); };

// ---------------------------------------------------------------- luck

function rnd(g: Game) {
  g.seed = (g.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(g.seed ^ (g.seed >>> 15), 1 | g.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- the field

/** Where a team's base stands, and the middle of the side its players spawn on. */
export function anchor(g: { w: number; h: number }, team: number) {
  const mx = g.w / 2 - 14, mz = g.h / 2 - 12;
  return team === 0 ? { x: -mx, z: 0 } : team === 1 ? { x: mx, z: 0 } : team === 2 ? { x: 0, z: -mz } : { x: 0, z: mz };
}
/** May this team put units down here? */
export function canSpawnAt(g: Game, team: number, x: number, z: number) {
  if (x < -g.w / 2 + 1 || x > g.w / 2 - 1 || z < -g.h / 2 + 1 || z > g.h / 2 - 1) return false;
  if (g.set.zone === 1) return true;
  const a = anchor(g, team), own = (x - a.x) * (x - a.x) + (z - a.z) * (z - a.z);
  const reach = (team < 2 ? g.w : g.h) * 0.36;
  if (own > reach * reach) return false;
  for (const t of g.teams) if (t !== team) { const b = anchor(g, t); if ((x - b.x) * (x - b.x) + (z - b.z) * (z - b.z) < own) return false; }
  return true;
}
export const squadSize = (set: Settings, d: UnitDef) => Math.max(1, Math.round(d.n * set.squad));

export function newGame(set: Settings, who: { name: string; team: number; bot: boolean }[], seed: number): Game {
  const m = MAPS[set.map] ?? MAPS[1];
  const g: Game = {
    tick: 0, seed: seed | 0, set: { ...set }, w: m.w, h: m.h,
    players: who.map((p) => ({ name: p.name, team: p.team, bot: p.bot, gold: set.gold, kills: 0, lost: 0, units: 0, spent: 0, out: false, want: -1 })),
    teams: [...new Set(who.map((p) => p.team))].sort((a, b) => a - b),
    units: [], shots: [], nextId: 1, frozen: set.frozen, over: -1,
  };
  if (set.baseHp > 0) for (const t of g.teams) {
    const a = anchor(g, t);
    const u = makeUnit(g, BASE, -1, t, a.x, a.z);
    u.hp = u.max = set.baseHp;
  }
  return g;
}

function makeUnit(g: Game, d: UnitDef, p: number, team: number, x: number, z: number): Unit {
  const a = anchor(g, team);
  let fx = -a.x, fz = -a.z;
  const L = Math.sqrt(fx * fx + fz * fz) || 1;
  fx /= L; fz /= L;
  const u: Unit = {
    id: g.nextId++, d: d.i, p, t: team, x, z, hp: d.hp, max: d.hp,
    cd: rnd(g) * d.rate, think: rnd(g) * 0.3, tgt: 0, sp: d.spawn ? d.spawn[2] : 0, run: 0, jam: 0,
    burn: 0, bd: 0, bp: -1, slow: 0, sf: 1, fx, fz, hit: 0, dead: false,
  };
  g.units.push(u);
  return u;
}

/** A block of bodies round a point. */
function spawnSquad(g: Game, d: UnitDef, p: number, team: number, x: number, z: number, n: number) {
  const gap = d.r * 2 + 0.25, cols = Math.ceil(Math.sqrt(n));
  const hw = g.w / 2 - 1, hh = g.h / 2 - 1;
  for (let i = 0; i < n; i++) {
    if (g.units.length >= MAX_UNITS) return;
    const cx = (i % cols) - (cols - 1) / 2, cz = Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2;
    const ux = Math.max(-hw, Math.min(hw, x + cx * gap + (rnd(g) - 0.5) * 0.1)), uz = Math.max(-hh, Math.min(hh, z + cz * gap + (rnd(g) - 0.5) * 0.1));
    makeUnit(g, d, p, team, ux, uz);
  }
  ev({ k: 'spawn', x, z, d: d.i, t: team });
}

// ---------------------------------------------------------------- commands

/** Why a spawn would be refused right now, or '' if it would go through. The UI asks before sending. */
export function spawnBlock(g: Game, p: number, di: number, x: number, z: number): string {
  const pl = g.players[p], d = UNITS[di];
  if (!pl || !d || d.hidden) return 'no';
  if (g.over >= 0) return 'The battle is over';
  if (pl.out) return 'Your base has fallen';
  if (!canSpawnAt(g, pl.team, x, z)) return 'Out of your spawn zone';
  const n = squadSize(g.set, d);
  if (pl.units + n > g.set.cap) return 'Unit cap reached';
  if (g.units.length + n > MAX_UNITS) return 'The field is full';
  if (!g.set.free && pl.gold < d.cost) return 'Not enough gold';
  return '';
}
function apply(g: Game, c: Cmd) {
  if (c.k === 's') {
    if (spawnBlock(g, c.p, c.d, c.x, c.z)) return;
    const pl = g.players[c.p], d = UNITS[c.d], n = squadSize(g.set, d);
    if (!g.set.free) pl.gold -= d.cost;
    pl.spent += d.cost; pl.units += n;
    spawnSquad(g, d, c.p, pl.team, c.x, c.z, n);
  } else if (c.k === 'f') g.frozen = !g.frozen;
  else if (c.k === 'c') { g.units = g.units.filter((u) => u.d === BASE.i); g.shots = []; for (const p of g.players) p.units = 0; }
  else if (c.k === 'g') for (const p of g.players) p.gold += Math.max(0, Math.min(100000, c.n | 0));
}

// ---------------------------------------------------------------- per-tick lookups (rebuilt, never stored)

const HB = 4;
const byId = new Map<number, Unit>();
const hash = new Map<number, Unit[]>();
const byTeam: Unit[][] = [[], [], [], []];
const hkey = (bx: number, bz: number) => (bz + 512) * 2048 + bx + 512;
function index(g: Game) {
  byId.clear(); hash.clear();
  for (const l of byTeam) l.length = 0;
  for (const p of g.players) p.units = 0;
  for (const u of g.units) {
    byId.set(u.id, u);
    byTeam[u.t].push(u);
    if (u.p >= 0) g.players[u.p].units++;
    const k = hkey(Math.floor(u.x / HB), Math.floor(u.z / HB));
    const b = hash.get(k);
    if (b) b.push(u); else hash.set(k, [u]);
  }
}
function near(x: number, z: number, r: number, fn: (u: Unit) => void) {
  const x0 = Math.floor((x - r) / HB), x1 = Math.floor((x + r) / HB), z0 = Math.floor((z - r) / HB), z1 = Math.floor((z + r) / HB);
  for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
    const b = hash.get(hkey(bx, bz));
    if (b) for (let i = 0; i < b.length; i++) if (!b[i].dead) fn(b[i]);
  }
}

// ---------------------------------------------------------------- the tick

export function tick(g: Game, cmds: Cmd[]) {
  for (const c of cmds) apply(g, c);
  g.tick++;
  if (g.over >= 0) return;
  if (g.tick % 30 === 0) for (let i = 0; i < g.players.length; i++) if (g.players[i].bot) botAct(g, i);
  if (g.frozen) return;
  for (const p of g.players) if (!p.out) p.gold += g.set.income * TICK;
  index(g);
  const n = g.units.length; // whoever is raised this tick waits for the next
  for (let i = 0; i < n; i++) { const u = g.units[i]; if (!u.dead) step(g, u); }
  for (const s of g.shots) { s.t += TICK; if (s.t >= s.dur) land(g, s); }
  if (g.shots.length) g.shots = g.shots.filter((s) => s.t < s.dur);
  if (g.units.some((u) => u.dead)) g.units = g.units.filter((u) => !u.dead);
  if (g.set.baseHp > 0) {
    const left = g.teams.filter((t) => g.units.some((u) => u.d === BASE.i && u.t === t));
    if (left.length <= 1 && g.teams.length > 1) g.over = left[0] ?? g.teams[0];
  }
}

const SHOT_SPEED: Record<ShotKind, number> = { arrow: 42, bolt: 60, bullet: 140, fire: 30, rock: 30, magic: 36, laser: 400, bomb: 34, frost: 34, spit: 30 };

function step(g: Game, u: Unit) {
  const d = UNITS[u.d];
  u.cd -= TICK; u.think -= TICK; u.jam -= TICK;
  if (u.hit > 0) u.hit -= TICK;
  if (u.slow > 0) u.slow -= TICK;
  if (u.burn > 0) { u.burn -= TICK; hurt(g, u, u.bd * TICK, u.bp, 1); if (u.dead) return; }
  if (d.regen && u.hp < u.max) u.hp = Math.min(u.max, u.hp + d.regen * TICK);
  if (d.spawn) {
    u.sp -= TICK;
    if (u.sp <= 0) {
      u.sp = d.spawn[2];
      const kid = UNITS.find((q) => q.id === d.spawn![0])!;
      const n = Math.max(1, Math.round(d.spawn[1] * Math.min(2, g.set.squad)));
      if (u.p < 0 || g.players[u.p].units + n <= g.set.cap) spawnSquad(g, kid, u.p, u.t, u.x - u.fx * (d.r + 1.5), u.z - u.fz * (d.r + 1.5), n);
    }
  }
  if (d.speed === 0 && d.dmg === 0 && !d.heal) return;

  let t = u.tgt ? byId.get(u.tgt) : undefined;
  if (u.think <= 0 || !t || t.dead) {
    u.think = 0.3 + rnd(g) * 0.3;
    u.tgt = d.heal ? pickFriend(u, d) : pickFoe(u, d);
    t = u.tgt ? byId.get(u.tgt) : undefined;
  }
  if (!t) return;
  const td = UNITS[t.d];
  const dx = t.x - u.x, dz = t.z - u.z, dist = Math.sqrt(dx * dx + dz * dz) || 0.001;
  const reach = (d.kamikaze ? 0.3 : d.range > 0 ? d.range : 0.7) + d.r + td.r;
  if (d.heal && t.hp >= t.max) { if (dist > 6 + d.r + td.r) move(g, u, d, dx / dist, dz / dist); return; } // nobody hurt: keep up with the others
  if (dist <= reach) {
    u.fx = dx / dist; u.fz = dz / dist;
    if (d.kamikaze) { die(g, u, -1); return; }
    if (u.cd <= 0) { u.cd = d.rate * (0.9 + rnd(g) * 0.2); strike(g, u, d, t, dist); }
    return;
  }
  if (d.speed > 0) move(g, u, d, dx / dist, dz / dist);
}

/** Nearest enemy this unit can reach; if none is close, the nearest of a spread sample of them all. */
function pickFoe(u: Unit, d: UnitDef): number {
  const groundOnly = !d.fly && d.range <= 2; // on foot with a blade: can't reach fliers
  let best = 0, bd = 1e9;
  const sight = Math.min(60, Math.max(22, d.range + 8));
  near(u.x, u.z, sight, (o) => {
    if (o.t === u.t) return;
    const od = UNITS[o.d];
    if (groundOnly && od.fly) return;
    const v = (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z) - od.r * od.r;
    if (v < bd) { bd = v; best = o.id; }
  });
  if (best) return best;
  for (let t = 0; t < 4; t++) {
    if (t === u.t) continue;
    const l = byTeam[t], stepBy = Math.max(1, Math.ceil(l.length / 32));
    for (let i = u.id % stepBy; i < l.length; i += stepBy) {
      const o = l[i];
      if (o.dead || (groundOnly && UNITS[o.d].fly)) continue;
      const v = (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z);
      if (v < bd) { bd = v; best = o.id; }
    }
  }
  return best;
}
/** A healer's pick: the worst-hurt friend close by, else the nearest fighter to follow. */
function pickFriend(u: Unit, d: UnitDef): number {
  let best = 0, bv = 1;
  near(u.x, u.z, d.range + 14, (o) => {
    if (o.t !== u.t || o === u || o.d === BASE.i) return;
    const v = o.hp / o.max;
    if (v < bv && v < 0.95) { bv = v; best = o.id; }
  });
  if (best) return best;
  let bd = 1e9;
  const l = byTeam[u.t], stepBy = Math.max(1, Math.ceil(l.length / 32));
  for (let i = u.id % stepBy; i < l.length; i += stepBy) {
    const o = l[i];
    if (o.dead || o === u || UNITS[o.d].heal || o.d === BASE.i) continue;
    const v = (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z);
    if (v < bd) { bd = v; best = o.id; }
  }
  return best;
}

function move(g: Game, u: Unit, d: UnitDef, vx: number, vz: number) {
  if (u.jam > 0) return;
  let dist = d.speed * (u.slow > 0 ? u.sf : 1) * TICK;
  let sx = 0, sz = 0, ahead = 0;
  const fly = !!d.fly;
  near(u.x, u.z, d.r + 2.2, (o) => {
    if (o === u) return;
    const od = UNITS[o.d];
    if (!!od.fly !== fly) return;
    const ox = u.x - o.x, oz = u.z - o.z, gap = d.r + od.r, q = ox * ox + oz * oz;
    if (q >= gap * gap || q < 1e-6) return;
    const dd = Math.sqrt(q), push = ((gap - dd) / gap) * (od.r / (d.r + od.r)) * 2;
    sx += (ox / dd) * push; sz += (oz / dd) * push;
    if (o.t === u.t && dd < gap * 0.75 && ox * vx + oz * vz < 0) ahead++;
  });
  // a press of friends in front: hold and shuffle apart, so a crowd backs up instead of piling into one spot
  if (ahead >= 2 && d.r < 1) { vx = 0; vz = 0; dist *= 0.5; u.jam = 0.1 + rnd(g) * 0.2; }
  else { u.fx = vx; u.fz = vz; u.run += dist; }
  vx += sx * 2; vz += sz * 2;
  const L = Math.sqrt(vx * vx + vz * vz);
  if (L < 1e-6) return;
  const hw = g.w / 2 - 0.5, hh = g.h / 2 - 0.5;
  u.x = Math.max(-hw, Math.min(hw, u.x + (vx / L) * dist));
  u.z = Math.max(-hh, Math.min(hh, u.z + (vz / L) * dist));
}

function strike(g: Game, u: Unit, d: UnitDef, t: Unit, dist: number) {
  let dmg = d.dmg;
  if (d.charge && u.run > 6) dmg *= d.charge;
  u.run = 0;
  if (d.heal || d.shot || d.range > 2) {
    const k = d.shot ?? 'arrow', td = UNITS[t.d];
    g.shots.push({
      k, x0: u.x, z0: u.z, y0: (d.fly ? FLY_H : 0) + d.r * 1.6, x1: t.x, z1: t.z, y1: (td.fly ? FLY_H : 0) + td.r, t: 0,
      dur: dist / SHOT_SPEED[k] + 0.06, tgt: t.id, src: u.id, d: d.i, p: u.p, team: u.t, dmg,
    });
    if (rnd(g) < 0.15) ev({ k: 'shot', x: u.x, z: u.z, d: d.i });
    return;
  }
  blow(g, d, t, dmg, u.p, u.x, u.z, u);
  if (d.splash) near(t.x, t.z, d.splash + 1, (o) => {
    if (o.t === u.t || o === t || (UNITS[o.d].fly && !d.fly)) return;
    const q = (o.x - t.x) * (o.x - t.x) + (o.z - t.z) * (o.z - t.z), lim = d.splash! + UNITS[o.d].r;
    if (q < lim * lim) blow(g, d, o, dmg * 0.6, u.p, u.x, u.z, u);
  });
  if (rnd(g) < 0.1) ev({ k: 'hit', x: t.x, z: t.z });
}

/** A shot arrives. */
function land(g: Game, s: Shot) {
  const d = UNITS[s.d], t = byId.get(s.tgt), src = byId.get(s.src);
  const x = t && !t.dead ? t.x : s.x1, z = t && !t.dead ? t.z : s.z1;
  const from = src && !src.dead ? src : undefined;
  if (d.heal) {
    const mend = (o: Unit) => { if (o.hp < o.max) { o.hp = Math.min(o.max, o.hp + d.heal!); o.hit = 0; } };
    if (t && !t.dead) mend(t);
    if (d.splash) near(x, z, d.splash + 1, (o) => { if (o.t === s.team && o !== t && o.d !== BASE.i && (o.x - x) * (o.x - x) + (o.z - z) * (o.z - z) < d.splash! * d.splash!) mend(o); });
    if (rnd(g) < 0.2) ev({ k: 'heal', x, z });
    return;
  }
  if (d.splash) {
    ev({ k: 'boom', x, z, r: d.splash, d: s.d, fly: !!(t && UNITS[t.d].fly) });
    near(x, z, d.splash + 4, (o) => {
      if (o.t === s.team) return;
      const q = (o.x - x) * (o.x - x) + (o.z - z) * (o.z - z), lim = d.splash! + UNITS[o.d].r;
      if (q < lim * lim) blow(g, d, o, o === t ? s.dmg : s.dmg * 0.7, s.p, s.x0, s.z0, from);
    });
  } else if (t && !t.dead) blow(g, d, t, s.dmg, s.p, s.x0, s.z0, from);
}

/** One blow from a unit of kind d lands on t, with everything that kind of blow does. */
function blow(g: Game, d: UnitDef, t: Unit, dmg: number, p: number, fromX: number, fromZ: number, by?: Unit) {
  const td = UNITS[t.d];
  if (td.fly && d.antiair) dmg *= d.antiair;
  if (t.d === BASE.i && d.siege) dmg *= d.siege;
  if (d.burn) { t.burn = 3; t.bd = Math.max(t.bd, d.burn); t.bp = p; }
  if (d.slow && td.speed > 0) { t.slow = 2; t.sf = d.slow; }
  if (d.knock && td.speed > 0) {
    const dx = t.x - fromX, dz = t.z - fromZ, L = Math.sqrt(dx * dx + dz * dz) || 1, far = d.knock / Math.max(1, td.r * td.r * 5);
    t.x = Math.max(-g.w / 2 + 0.5, Math.min(g.w / 2 - 0.5, t.x + (dx / L) * far));
    t.z = Math.max(-g.h / 2 + 0.5, Math.min(g.h / 2 - 0.5, t.z + (dz / L) * far));
  }
  const dealt = hurt(g, t, dmg, p, 1 - (td.armor ?? 0) * (1 - (d.pierce ?? 0)));
  if (d.leech && by && !by.dead) by.hp = Math.min(by.max, by.hp + dealt * d.leech);
}
function hurt(g: Game, u: Unit, dmg: number, p: number, mult: number): number {
  if (u.dead) return 0;
  const n = dmg * mult;
  u.hp -= n; u.hit = 0.15;
  if (u.hp <= 0) die(g, u, p);
  return n;
}
function die(g: Game, u: Unit, killer: number) {
  if (u.dead) return;
  u.dead = true; u.hp = 0;
  const d = UNITS[u.d];
  if (u.p >= 0) g.players[u.p].lost++;
  if (killer >= 0 && g.players[killer].team !== u.t) {
    g.players[killer].kills++;
    g.players[killer].gold += (d.cost / d.n) * g.set.bounty;
  }
  ev({ k: u.d === BASE.i ? 'base' : 'die', x: u.x, z: u.z, d: u.d, t: u.t, fly: !!d.fly });
  if (u.d === BASE.i) for (const p of g.players) if (p.team === u.t) p.out = true;
  if (d.boom) {
    const r = d.splash ?? 2.5;
    ev({ k: 'boom', x: u.x, z: u.z, r, d: u.d });
    near(u.x, u.z, r + 4, (o) => {
      if (o.t === u.t) return;
      const q = (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z), lim = r + UNITS[o.d].r;
      if (q < lim * lim) blow(g, d, o, d.boom!, u.p, u.x, u.z);
    });
  }
  if (d.split) {
    const kid = UNITS.find((q) => q.id === d.split![0])!;
    spawnSquad(g, kid, u.p, u.t, u.x, u.z, d.split[1]);
  }
}

// ---------------------------------------------------------------- bots

const BUYABLE = UNITS.filter((u) => !u.hidden);
function botAct(g: Game, i: number) {
  const p = g.players[i];
  if (p.out || g.over >= 0) return;
  if (p.want < 0) {
    // save for something: anything it could afford within half a minute
    const top = Math.max(120, p.gold + g.set.income * 30);
    const can = BUYABLE.filter((u) => u.cost <= top || g.set.free);
    p.want = can[Math.floor(rnd(g) * can.length)].i;
  }
  const d = UNITS[p.want];
  if (!g.set.free && p.gold < d.cost) return;
  if (p.units + squadSize(g.set, d) > Math.min(g.set.cap, g.set.free ? 250 : g.set.cap)) { p.want = -1; return; }
  const a = anchor(g, p.team), deep = (p.team < 2 ? g.w : g.h) * 0.3, wide = (p.team < 2 ? g.h : g.w) * 0.42;
  const L = Math.sqrt(a.x * a.x + a.z * a.z) || 1, ix = -a.x / L, iz = -a.z / L; // towards the middle
  const fwd = (d.range > 8 ? 0.15 : 0.5) * deep + rnd(g) * deep * 0.4, side = (rnd(g) - 0.5) * 2 * wide;
  apply(g, { k: 's', p: i, d: d.i, x: a.x + ix * fwd - iz * side, z: a.z + iz * fwd + ix * side });
  p.want = -1;
}

// ---------------------------------------------------------------- keeping browsers in step

/** A fingerprint of the state. Two browsers in step always agree on it. */
export function hashOf(g: Game): number {
  let h = (g.tick * 2654435761) | 0;
  const mix = (v: number) => { h = Math.imul(h ^ (v | 0), 16777619); h ^= h >>> 13; };
  mix(g.seed); mix(g.units.length); mix(g.shots.length);
  for (const p of g.players) mix(Math.round(p.gold * 100));
  for (const u of g.units) { mix(u.id); mix(Math.round(u.x * 1000)); mix(Math.round(u.z * 1000)); mix(Math.round(u.hp * 100)); }
  return h >>> 0;
}
export const snapshot = (g: Game) => JSON.stringify(g);
export const restore = (s: string) => JSON.parse(s) as Game;

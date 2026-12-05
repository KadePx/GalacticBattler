// War on the map. Each people at war fields an army: a body of soldiers on a tile that musters
// at home, marches toward a goal, fights the enemy armies it meets, lays siege to towns or
// raids them, and needs supply from home. Players set aims (take a town, raid, conquer, hold);
// the army's captain does the marching. Wars against a horde keep the older abstract rules.

import { ev, mods, tally } from './civ';
import { hexDist, neighbors } from './hex';
import { caretaker, passive, ruled } from './orders';
import { Rand, S } from './rng';
import { TICKS_PER_YEAR, type Army, type Civ, type Sett, type War, type World } from './types';
import { capture, generalOf, hordeWar, strength } from './war';
import { wonderFx } from './wonders';
import { B, isLand } from './worldgen';

export const AIMS = ['take', 'raid', 'conquer', 'hold'] as const; // index = the stored aim
const FIELD_SHARE = 0.7; // of a people's soldiers march; the rest guard the towns
const SUPPLY_REACH = 5; // hexes from own land before supply runs down

const ROUGH = new Set<number>([B.FOREST, B.JUNGLE, B.TAIGA, B.HILLS, B.MARSH, B.MOUNTAIN, B.SNOW, B.DESERT]);

export function sideA(war: War): number[] { return [war.atk, ...war.atkAllies]; }
export function sideD(war: War): number[] { return [war.def, ...war.defAllies]; }
function enemiesOf(war: War, civ: number): number[] {
  return sideA(war).includes(civ) ? sideD(war) : sideA(war);
}

/** The aim a people follows in a war: [kind, town]. Players set it; otherwise the captain's default. */
export function aimOf(w: World, war: War, c: Civ): [number, number] {
  const a = war.aims.find((x) => x[0] === c.id);
  if (a) return [a[1], a[2]];
  const attacker = sideA(war).includes(c.id);
  if (passive(c) || caretaker(w, c)) return [3, -1];
  // A player's standing order for wars they start; defenders hold unless told to press.
  if (ruled(w, c)) return [attacker ? c.ord.war : c.ord.bold === 1 ? c.ord.war : 3, -1];
  return [attacker || c.ord.bold === 1 ? 0 : 3, -1];
}

/** An army's fighting strength: its share of the people's strength, weakened by hunger. */
export function power(w: World, a: Army): number {
  const c = w.civs[a.civ];
  return strength(c) * (a.n / Math.max(1, c.army)) * (0.6 + 0.4 * (a.sup / 100));
}

function fieldOf(w: World, civ: number): number {
  let n = 0;
  for (const a of w.armies) if (a.civ === civ) n += a.n;
  return n;
}

/** What defends a town: its people on the walls, plus its share of the soldiers left at home. */
export function garrison(w: World, T: Sett): number {
  const Y = w.civs[T.civ];
  const m = mods(Y);
  const def = m.def + wonderFx(Y).def;
  const home = Math.max(0, Y.army - fieldOf(w, Y.id)) * (1 + m.mil) / Math.max(1, (tally.list[Y.id] ?? []).length);
  let g = T.pop * 0.012 * (1 + T.b.walls * 0.5) * (1 + def) + home * (Y.capital === T.id ? 2 : 1);
  if (w.t.biome[T.tile] === B.HILLS) g *= 1.2;
  // An army of the defenders standing in the town fights on its walls.
  for (const a of w.armies) if (a.civ === Y.id && hexDist(w.W, a.tile, T.tile) <= 1) g += power(w, a) * 1.2;
  return g;
}

function passable(w: World, c: Civ, i: number): boolean {
  return isLand(w.t, i) || mods(c).sail > 0;
}

/** One step of the march: the tile to move to next on the shortest way to `goal`, or -1. */
function nextStep(w: World, c: Civ, from: number, goal: number): number {
  if (from === goal) return -1;
  // Breadth-first from the goal; stop when the army's tile is reached.
  const dist = new Int16Array(w.W * w.H).fill(-1);
  const queue = [goal];
  dist[goal] = 0;
  const nb: number[] = [];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (i === from) break;
    if (dist[i] > 60) continue;
    for (const j of neighbors(w.W, w.H, i, nb)) {
      if (dist[j] >= 0 || !passable(w, c, j)) continue;
      dist[j] = dist[i] + 1;
      queue.push(j);
    }
  }
  if (dist[from] < 0) return -1;
  let best = -1;
  for (const j of neighbors(w.W, w.H, from, nb)) if (dist[j] >= 0 && dist[j] < dist[from] && (best < 0 || dist[j] < dist[best])) best = j;
  return best;
}

function march(w: World, a: Army, goal: number): void {
  const c = w.civs[a.civ];
  let mp = 2;
  let moved = 0;
  while (mp > 0 && a.tile !== goal) {
    const n = nextStep(w, c, a.tile, goal);
    if (n < 0) break;
    const water = !isLand(w.t, n);
    const cost = water ? 0.67 : ROUGH.has(w.t.biome[n]) ? 2 : 1;
    if (cost > mp && moved > 0) break;
    // Boarding ships and landing each take the rest of the month.
    const boards = water !== !isLand(w.t, a.tile);
    a.tile = n;
    mp -= cost;
    moved++;
    if (boards) break;
  }
}

function nearestTown(w: World, civs: number[], tile: number, skip = -1): Sett | null {
  let best: Sett | null = null;
  let bd = Infinity;
  for (const k of civs) {
    for (const id of tally.list[k] ?? []) {
      if (id === skip) continue;
      const d = hexDist(w.W, w.setts[id].tile, tile);
      if (d < bd) { bd = d; best = w.setts[id]; }
    }
  }
  return best;
}

function lose(w: World, a: Army, n: number): number {
  const c = w.civs[a.civ];
  const k = Math.min(a.n, Math.max(0, Math.floor(n)));
  a.n -= k;
  c.army = Math.max(0, c.army - k);
  return k;
}

function battleName(w: World, tile: number, near: Sett | null, r: Rand): string {
  const river = w.t.river[tile] ? w.rivers[w.t.river[tile] - 1].name : null;
  const b = w.t.biome[tile];
  const place = near ? near.name : 'the Marches';
  const p = r.int(4);
  if (river && p < 2) return `the Battle of the ${river} Ford`;
  if ((b === B.HILLS || b === B.MOUNTAIN) && p < 3) return `the Battle of ${place} Heights`;
  if ((b === B.FOREST || b === B.JUNGLE || b === B.TAIGA) && p < 3) return `the Battle of ${place} Wood`;
  return `the Battle of ${place}`;
}

/** Two armies meet. `x` came to `y`: the one standing has the ground. */
function fight(w: World, war: War, x: Army, y: Army, r: Rand): void {
  const X = w.civs[x.civ];
  const Y = w.civs[y.civ];
  const fx = power(w, x);
  let fy = power(w, y);
  const b = w.t.biome[y.tile];
  if (b === B.HILLS || b === B.MOUNTAIN) fy *= 1.25;
  else if (b === B.FOREST || b === B.JUNGLE || b === B.TAIGA) fy *= 1.1;
  if (w.t.river[y.tile]) fy *= 1.1;
  const ratio = (fx * (0.7 + r.float() * 0.6) + 1) / (fy * (0.7 + r.float() * 0.6) + 1);
  const xWins = ratio > 1;
  const win = xWins ? x : y;
  const los = xWins ? y : x;
  const W_ = w.civs[win.civ];
  const L = w.civs[los.civ];
  const lossL = lose(w, los, los.n * (0.15 + r.float() * 0.1) * Math.min(2, xWins ? ratio : 1 / ratio));
  const lossW = lose(w, win, win.n * (0.05 + r.float() * 0.04));
  war.deaths += lossL + lossW;
  war.battles++;
  W_.ruler.won++;
  const gen = generalOf(W_);
  if (gen) for (const g of W_.greats) if (g.kind === 'general') g.deeds++;
  L.weary = Math.min(100, L.weary + 4 + (lossL / Math.max(1, tally.pop[L.id])) * 400);
  W_.weary = Math.min(100, W_.weary + 1.5);
  const decisive = ratio > 1.6 || ratio < 1 / 1.6;
  war.score += (sideA(war).includes(win.civ) ? 1 : -1) * (decisive ? 6 : 4);
  const near = nearestTown(w, [X.id, Y.id], y.tile);
  // The first clash of a war and the crushing ones make the chronicle; skirmishes do not.
  if (war.battles === 1 || ratio > 2.2 || ratio < 1 / 2.2) ev(w, { k: 'battle', a: W_.id, b: L.id, s: near?.id, x: battleName(w, y.tile, near, r), n: lossL + lossW, y: gen ?? undefined });
  // The beaten army falls back toward home.
  const home = nearestTown(w, [L.id], los.tile);
  if (home) { march(w, los, home.tile); los.goal = home.id; }
  los.rout = w.tick + 6;
  win.rest = w.tick + 2; // the victors bury their dead and re-form before moving on
}

function siege(w: World, war: War, a: Army, T: Sett, r: Rand): void {
  const X = w.civs[a.civ];
  const Y = w.civs[T.civ];
  const ratio = (power(w, a) * (0.8 + r.float() * 0.4) + 1) / (garrison(w, T) + 1);
  const side = sideA(war).includes(X.id) ? 1 : -1;
  if (ratio > 0.8) {
    if (T.siegeBy !== X.id) { T.siege = 0; ev(w, { k: 'battle', a: X.id, b: Y.id, s: T.id, x: `the Siege of ${T.name}`, n: 0 }); }
    T.siegeBy = X.id;
    T.siege += ratio > 1.5 ? 2 : 1;
    war.deaths += lose(w, a, a.n * 0.02);
    const dead = Math.floor(T.pop * 0.01);
    T.pop -= dead;
    war.deaths += dead;
    war.score += side * 2;
    Y.weary = Math.min(100, Y.weary + 1.5);
    const m = mods(Y);
    const need = 3 + T.b.walls * 2 + T.tier + Math.round((m.def + wonderFx(Y).def) * 3);
    if (T.siege >= need) {
      capture(w, war, T, X, Y, r);
      a.goal = -1;
    }
  } else {
    // Too few for the walls: the assault is thrown back.
    war.deaths += lose(w, a, a.n * 0.06);
    T.siege = Math.max(0, T.siege - 1);
    war.score -= side * 2;
    X.weary = Math.min(100, X.weary + 2);
  }
}

function raid(w: World, war: War, a: Army, T: Sett): void {
  const X = w.civs[a.civ];
  const Y = w.civs[T.civ];
  const loot = T.mat + Y.wealth * 0.05;
  X.wealth += loot;
  Y.wealth *= 0.95;
  T.mat = 0;
  T.stab = Math.max(5, T.stab - 8);
  const dead = Math.floor(T.pop * 0.02);
  T.pop -= dead;
  war.deaths += dead;
  war.score += (sideA(war).includes(X.id) ? 1 : -1) * 4;
  Y.weary = Math.min(100, Y.weary + 3);
  a.raids = (a.raids ?? 0) + 1;
  a.last = T.id;
  ev(w, { k: 'raid', a: X.id, b: Y.id, s: T.id, n: Math.round(loot) });
}

/** Where should this army go? Returns a tile, and sets a.goal to the town it means to take (or -1). */
function decide(w: World, war: War, a: Army): number {
  const c = w.civs[a.civ];
  const foes = enemiesOf(war, c.id);
  const home = nearestTown(w, [c.id], a.tile);
  if (!home) return a.tile;
  if (a.rout !== undefined && a.rout > w.tick) return home.tile;
  const mine = power(w, a);
  // An enemy army near our towns comes first: meet it if we can, shelter in a town if we can't.
  let threat: Army | null = null;
  let td = Infinity;
  for (const e of w.armies) {
    if (e.war !== war.id || !foes.includes(e.civ)) continue;
    const t = nearestTown(w, [c.id], e.tile);
    const d = Math.min(hexDist(w.W, e.tile, a.tile), t ? hexDist(w.W, e.tile, t.tile) + 2 : 99);
    if (d < td && d <= 7) { td = d; threat = e; }
  }
  if (threat) {
    a.goal = -1;
    if (mine >= power(w, threat) * 0.75) return threat.tile;
    const t = nearestTown(w, [c.id], threat.tile);
    return (t ?? home).tile;
  }
  const [aim, town] = aimOf(w, war, c);
  if (aim === 3 || a.sup < 25) { a.goal = -1; return w.setts[c.capital].tile; }
  let T: Sett | null = town >= 0 && w.setts[town] && w.setts[town].died < 0 && foes.includes(w.setts[town].civ) ? w.setts[town] : null;
  if (!T) T = nearestTown(w, foes, a.tile, aim === 1 ? a.last ?? -1 : -1);
  if (!T) { a.goal = -1; return home.tile; }
  // Don't throw the army at walls it cannot take.
  if (aim !== 1 && mine < garrison(w, T) * 0.85) {
    // Too strong: look for a softer town within reach before giving up the march.
    let soft: Sett | null = null;
    for (const k of foes) for (const id of tally.list[k] ?? []) {
      const s = w.setts[id];
      if (hexDist(w.W, s.tile, a.tile) <= 14 && mine >= garrison(w, s) * 0.85 && (!soft || hexDist(w.W, s.tile, a.tile) < hexDist(w.W, soft.tile, a.tile))) soft = s;
    }
    if (!soft) { a.goal = -1; return home.tile; }
    T = soft;
  }
  if (aim === 1 && (a.raids ?? 0) >= 3) { a.goal = -1; return home.tile; }
  a.goal = T.id;
  return T.tile;
}

/** Monthly: every war that is not against a horde is fought by armies on the map. */
export function monthlyCampaign(w: World): void {
  // Armies whose war or people is gone go home.
  w.armies = w.armies.filter((a) => {
    const war = w.wars[a.war];
    return war && war.end < 0 && w.civs[a.civ].died < 0 && (tally.list[a.civ] ?? []).length > 0 && (sideA(war).includes(a.civ) || sideD(war).includes(a.civ));
  });
  for (const war of w.wars) {
    if (war.end >= 0 || hordeWar(w, [war.atk, war.def])) continue;
    if (w.civs[war.atk].died >= 0 || w.civs[war.def].died >= 0) continue;
    const r = new Rand(w.seed, S.EVENT, w.tick, 0xca4, war.id);
    // Muster: each people in the war fields one army for it.
    for (const k of [...sideA(war), ...sideD(war)]) {
      const c = w.civs[k];
      if (c.died >= 0 || c.army < 40 || w.armies.some((a) => a.war === war.id && a.civ === k)) continue;
      const wars = w.wars.filter((x) => x.end < 0 && (sideA(x).includes(k) || sideD(x).includes(k))).length;
      const n = Math.floor(Math.max(0, c.army * FIELD_SHARE - fieldOf(w, k)) / Math.max(1, wars - w.armies.filter((a) => a.civ === k).length));
      if (n < 20) continue;
      const foe = nearestTown(w, enemiesOf(war, k), w.setts[c.capital].tile);
      const start = foe ? nearestTown(w, [k], foe.tile) : null;
      w.armies.push({ id: w.armyN++, civ: k, war: war.id, tile: (start ?? w.setts[c.capital]).tile, n, goal: -1, sup: 100 });
    }
    const mine = w.armies.filter((a) => a.war === war.id);
    const busy = new Set<number>();
    for (const a of mine) {
      if (a.n <= 0) continue;
      const c = w.civs[a.civ];
      // Supply: full on our own or an ally's land, running down far from it and in hard country.
      const owner = w.t.owner[a.tile];
      const friendly = owner === c.id || (owner >= 0 && (sideA(war).includes(c.id) ? sideA(war) : sideD(war)).includes(owner));
      const near = nearestTown(w, [c.id], a.tile);
      const far = near ? hexDist(w.W, near.tile, a.tile) : 99;
      if (friendly || far <= 2) a.sup = Math.min(100, a.sup + 25);
      else if (far > SUPPLY_REACH) {
        const b = w.t.biome[a.tile];
        a.sup = Math.max(0, a.sup - (b === B.DESERT || b === B.SNOW || b === B.TUNDRA || b === B.MOUNTAIN ? 14 : 8));
      } else a.sup = Math.max(0, a.sup - 3);
      if (a.sup < 30) war.deaths += lose(w, a, a.n * 0.04);
      // Reinforcements reach an army that is close to home.
      const want = Math.floor(c.army * FIELD_SHARE / Math.max(1, w.armies.filter((x) => x.civ === c.id).length));
      if (far <= 3 && a.n < want) a.n += Math.ceil((Math.min(want, c.army - fieldOf(w, c.id) + a.n) - a.n) * 0.25);
      if (a.n > c.army) a.n = c.army;
      march(w, a, decide(w, war, a));
    }
    // Battles: hostile armies that have come within a hex of each other.
    const tired = (x: Army) => (x.rout ?? -1) > w.tick || (x.rest ?? -1) > w.tick;
    for (const a of mine) {
      if (busy.has(a.id) || a.n <= 0 || tired(a)) continue;
      const foes = enemiesOf(war, a.civ);
      const e = mine.find((x) => !busy.has(x.id) && x.n > 0 && !((x.rout ?? -1) > w.tick) && foes.includes(x.civ) && hexDist(w.W, x.tile, a.tile) <= 1);
      if (!e) continue;
      busy.add(a.id);
      busy.add(e.id);
      // The one on its own ground stands; the other came to it.
      if (w.t.owner[a.tile] === a.civ && w.t.owner[e.tile] !== e.civ) fight(w, war, e, a, r);
      else fight(w, war, a, e, r);
    }
    // Sieges and raids: an army at an enemy town's gates with no field army to face.
    for (const a of mine) {
      if (busy.has(a.id) || a.n <= 0 || a.goal < 0) continue;
      const T = w.setts[a.goal];
      const c = w.civs[a.civ];
      if (T.died >= 0 || !enemiesOf(war, c.id).includes(T.civ) || hexDist(w.W, a.tile, T.tile) > 1) continue;
      if (aimOf(w, war, c)[0] === 1) raid(w, war, a, T);
      else siege(w, war, a, T, r);
    }
    w.armies = w.armies.filter((a) => a.n >= 15 || a.war !== war.id);
  }
  // A siege needs besiegers: when they march away the town recovers.
  for (const s of w.setts) {
    if (s.died >= 0 || s.siege <= 0 || s.siegeBy < 0 || w.civs[s.siegeBy].horde) continue;
    if (!w.armies.some((a) => a.civ === s.siegeBy && hexDist(w.W, a.tile, s.tile) <= 1)) s.siege--;
  }
}

/** A player sets what their people fight for in a war. */
export function setAim(w: World, c: Civ, warId: number, aim: number, town: number): void {
  const war = w.wars[warId];
  if (!war || war.end >= 0 || !(sideA(war).includes(c.id) || sideD(war).includes(c.id))) return;
  if (!Number.isInteger(aim) || aim < 0 || aim > 3) return;
  const foes = enemiesOf(war, c.id);
  const s = Number.isInteger(town) && w.setts[town] && w.setts[town].died < 0 && foes.includes(w.setts[town].civ) ? town : -1;
  war.aims = war.aims.filter((x) => x[0] !== c.id);
  war.aims.push([c.id, aim, s]);
}

export { ruled, TICKS_PER_YEAR };

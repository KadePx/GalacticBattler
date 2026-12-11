// Animals the colony keeps: chickens, goats, sheep and cows in the pen, and pets: dogs that pick a
// colonist and follow them about, cats that keep to their person's home and street, and (rarely) a
// lizard. A player's colonist can ask for a pet, buy one, name it, play with it (SIM_V 22).

import { TICKS_PER_DAY, TICKS_PER_YEAR, dayOf, hourOf, seasonOf } from '../config';
import { NAME_RE } from './create';
import { foodDays } from './econ';
import { cacheOf } from './cache';
import { cells } from './data/buildings';
import { bump, log, note } from './events';
import { think } from './mood';
import { STAGE, awayById, pawnById, posAt, stage } from './pawn';
import { Rand, S, hash32 } from './rng';
import type { Animal, Bld, Colony, Pawn } from './types';

export interface AnimalDef { k: string; name: string; plural: string; feed: number; prod: number; res: 'eggs' | 'milk' | 'cloth' | ''; meat: number; hide: number; price: number; life: number }

export const ANIMALS: Record<string, AnimalDef> = {
  chicken: { k: 'chicken', name: 'chicken', plural: 'chickens', feed: 0.04, prod: 0.8, res: 'eggs', meat: 2, hide: 0, price: 2, life: 6 },
  goat: { k: 'goat', name: 'goat', plural: 'goats', feed: 0.15, prod: 1.1, res: 'milk', meat: 8, hide: 1, price: 6, life: 12 },
  sheep: { k: 'sheep', name: 'sheep', plural: 'sheep', feed: 0.15, prod: 0.18, res: 'cloth', meat: 9, hide: 1, price: 6, life: 11 },
  cow: { k: 'cow', name: 'cow', plural: 'cows', feed: 0.35, prod: 2.6, res: 'milk', meat: 22, hide: 2, price: 14, life: 18 },
  dog: { k: 'dog', name: 'dog', plural: 'dogs', feed: 0.1, prod: 0, res: '', meat: 0, hide: 0, price: 0, life: 13 },
  cat: { k: 'cat', name: 'cat', plural: 'cats', feed: 0.05, prod: 0, res: '', meat: 0, hide: 0, price: 0, life: 14 },
  lizard: { k: 'lizard', name: 'lizard', plural: 'lizards', feed: 0.025, prod: 0, res: '', meat: 0, hide: 0, price: 0, life: 10 },
};

/** The kinds that live with a person, in the order the player's choice is sent (0 dog, 1 cat, 2 lizard). */
export const PET_KINDS = ['dog', 'cat', 'lizard'];
export const isPet = (k: string): boolean => k === 'dog' || k === 'cat' || k === 'lizard';
/** Kinds a player may ask for, and that the pedlar may have: a lizard comes only by the owner's grant. */
export const PET_ASK = ['dog', 'cat'];
/** Kinds the pedlar stocks once in a long while, on top of puppies and kittens. Empty: none yet (put 'lizard' here to turn it on). */
export const PEDLAR_RARE: string[] = [];
/** Silver for a puppy or a kitten at the pedlar's. */
export const PET_PRICE = 12;
/** Bond at which a pet is truly its person's: the larger mood lift, and a dog that will take a blow. */
export const BOND_HIGH = 60;

const CAT_NAMES = ['Mouser', 'Tibb', 'Sorrel', 'Pepper', 'Wisp', 'Cinder', 'Bean', 'Thistle', 'Mog', 'Barley', 'Gib', 'Flint', 'Minnow', 'Dusk', 'Rue', 'Nutmeg', 'Smoke', 'Tansy', 'Pim', 'Shadow'];
const LIZARD_NAMES = ['Basil', 'Ember', 'Sprig', 'Pebble', 'Moss', 'Slate', 'Fern', 'Scute', 'Newt', 'Jasper', 'Olive', 'Skink', 'Twig', 'Flick', 'Sage', 'Bracken', 'Dart', 'Lichen', 'Agate', 'Sunny'];
const DOG_NAMES = ['Rook', 'Bramble', 'Ash', 'Moss', 'Patch', 'Thorn', 'Biscuit', 'Smudge', 'Wolf', 'Badger', 'Pip', 'Grim', 'Fennel', 'Soot', 'Hob', 'Tansy', 'Bran', 'Nettle', 'Clover', 'Burr'];

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const pens = (c: Colony): Bld[] => c.blds.filter((b) => b.k === 'pen' && b.built);
/** How many beasts the pens hold. Dogs live with people, not in the pen. */
export const penRoom = (c: Colony): number => pens(c).length * 10;
export const livestock = (c: Colony): Animal[] => (c.herd ?? []).filter((a) => !isPet(a.k));

/** The open ground inside a pen, as tile indexes. */
function penTiles(c: Colony, b: Bld): number[] {
  const out: number[] = [];
  for (const cell of cells('pen')) if (cell.ch === ',') out.push((b.y + cell.dy) * c.w + b.x + cell.dx);
  return out;
}

function homePen(c: Colony, a: Animal): Bld | undefined {
  const list = pens(c);
  return list.find((b) => a.x >= b.x && a.x < b.x + b.w && a.y >= b.y && a.y < b.y + b.h) ?? list[a.id % Math.max(1, list.length)];
}

function addAnimal(c: Colony, k: string, at: number, r: Rand): Animal {
  const a: Animal = { id: (c.nextAnimal = (c.nextAnimal ?? 0) + 1), k, x: at % c.w, y: Math.floor(at / c.w), px: at % c.w, py: Math.floor(at / c.w), born: c.tick - r.int(TICKS_PER_DAY * 60), prod: 0, fed: 100 };
  (c.herd ??= []).push(a);
  return a;
}

/** Every tick: beasts amble about the pen; dogs keep up with their person and bark at trouble. */
export function stepHerd(c: Colony): void {
  const list = c.herd;
  if (!list?.length) return;
  const r = new Rand(c.seed, S.WILD, c.tick, 7);
  const k = cacheOf(c);
  for (const a of list) {
    a.px = a.x;
    a.py = a.y;
    if (a.k === 'cat') { stepCat(c, a, r, k.walk); continue; }
    if (a.k === 'dog' || a.k === 'lizard') {
      // trouble on the map: a dog hears it long before anyone else
      if (a.k === 'dog' && !c.alarm) {
        for (const f of c.foes) {
          if (Math.abs(f.x - a.x) + Math.abs(f.y - a.y) <= 16 && f.wait <= c.tick + 6) {
            c.alarm = c.tick;
            log(c, 'dogbark', a.owner, undefined, a.name, a.id);
            log(c, 'alarm');
            break;
          }
        }
      }
      const o = a.owner ? pawnById(c, a.owner) : undefined;
      let tx = c.cx;
      let ty = c.cy;
      if (o && !o.gone) { const i = posAt(c, o, c.tick); tx = i % c.w; ty = Math.floor(i / c.w); }
      else if (a.owner) {
        // their person is away: they wait at the door of home
        const b = homeOf(c, awayById(c, a.owner));
        if (b) { tx = b.x + (b.w >> 1); ty = b.y + b.h; if (!k.walk[ty * c.w + tx]) { tx = c.cx; ty = c.cy; } }
      }
      const far = Math.abs(tx - a.x) + Math.abs(ty - a.y);
      if (far <= 1 || (far <= 3 && !r.chance(0.25))) continue;
      let best = -1;
      let bd = far;
      for (const [dx, dy] of STEPS) {
        const i = (a.y + dy) * c.w + a.x + dx;
        if (!k.walk[i]) continue;
        const d = Math.abs(tx - a.x - dx) + Math.abs(ty - a.y - dy);
        if (d < bd || (d === bd && r.chance(0.3))) { bd = d; best = i; }
      }
      // a long way behind: they run to catch up
      if (best < 0 || far > 30) { a.x = tx; a.y = ty; a.px = tx; a.py = ty; continue; }
      a.x = best % c.w;
      a.y = Math.floor(best / c.w);
      continue;
    }
    if (!r.chance(a.k === 'chicken' ? 0.22 : 0.1)) continue;
    const pen = homePen(c, a);
    if (!pen) continue;
    const inside = new Set(penTiles(c, pen));
    const [dx, dy] = STEPS[r.int(4)];
    const i = (a.y + dy) * c.w + a.x + dx;
    if (inside.has(i)) { a.x = i % c.w; a.y = Math.floor(i / c.w); }
  }
}

/** Once a day: feeding, eggs and milk, young ones, old age, strays and the first beasts for a new pen. */
export function dailyHerd(c: Colony): void {
  const day = dayOf(c.tick);
  const r = new Rand(c.seed, S.WILD, day, 8);
  const list = (c.herd ??= []);
  const room = penRoom(c);

  // a new pen is stocked from a farm down the road
  if (room && !livestock(c).length && !(c.stats.penStocked > 0)) {
    const pen = pens(c)[0];
    const tiles = penTiles(c, pen);
    for (const k of ['chicken', 'chicken', 'chicken', 'goat', 'goat', r.chance(0.5) ? 'sheep' : 'chicken']) addAnimal(c, k, r.pick(tiles), r);
    c.stats.penStocked = 1;
    c.stock.silver = Math.max(0, c.stock.silver - 18);
    log(c, 'pen_stocked', undefined, undefined, undefined, 6);
  }

  // feeding: grain first, then vegetables; the hungry give nothing and may not last
  let need = 0;
  for (const a of list) need += ANIMALS[a.k]?.feed ?? 0;
  const fromGrain = Math.min(c.stock.grain, need);
  c.stock.grain -= fromGrain;
  const fromVeg = Math.min(c.stock.veg, need - fromGrain);
  c.stock.veg -= fromVeg;
  const share = need > 0 ? (fromGrain + fromVeg) / need : 1;
  for (const a of list) a.fed = Math.max(0, Math.min(100, a.fed + (share >= 0.99 ? 25 : -30 * (1 - share))));

  // what they give, waiting for the herder to collect
  for (const a of list) {
    const def = ANIMALS[a.k];
    if (!def?.prod || a.fed < 40) continue;
    const mature = c.tick - a.born > TICKS_PER_DAY * 30;
    if (mature) a.prod = Math.min(def.prod * 6, a.prod + def.prod * (seasonOf(c.tick) === 3 ? 0.6 : 1));
  }

  // pets and their people: the bond grows with every day together (and is first filled in here, quietly,
  // for the dogs that were here before bonds were kept)
  for (const a of list) {
    if (!isPet(a.k)) continue;
    if (a.bond === undefined) { a.bond = a.owner ? Math.min(50, 10 + Math.floor((c.tick - a.born) / (TICKS_PER_DAY * 12))) : 0; continue; }
    const o = a.owner ? pawnById(c, a.owner) : undefined;
    if (o && !o.gone) a.bond = Math.max(0, Math.min(100, a.bond + (a.fed >= 40 ? 1 : -2)));
  }
  // (the day pets' new ways begin: nothing of theirs is felt or offered before the day after)
  if (!(c.stats.petSeen > 0)) c.stats.petSeen = day + 1;

  // old age, and starving beasts
  for (const a of list.slice()) {
    const def = ANIMALS[a.k];
    const years = (c.tick - a.born) / (TICKS_PER_DAY * 60);
    if (a.fed <= 0 || years > def.life + r.float() * 2) {
      c.herd = c.herd!.filter((x) => x !== a);
      if (isPet(a.k)) {
        const o = a.owner ? pawnById(c, a.owner) : undefined;
        if (o) think(c, o, a.k === 'dog' ? 'dogdied' : 'petdied');
        if (a.k === 'dog') log(c, 'dogdied', a.owner, undefined, a.name);
        else log(c, 'petdied', a.owner, undefined, a.k + '|' + (a.name ?? ''));
        if (o && a.pet) note(c, o, 'petdied', undefined, a.k + '|' + (a.name ?? ''));
      } else if (a.fed <= 0) bump(c, 'herdStarved');
    }
  }

  // young ones, in spring and summer, while there is room
  const season = seasonOf(c.tick);
  if (season <= 1) {
    for (const k of ['chicken', 'goat', 'sheep', 'cow']) {
      const grown = livestock(c).filter((a) => a.k === k && a.fed > 60 && c.tick - a.born > TICKS_PER_DAY * 40);
      if (grown.length < 2 || livestock(c).length >= room || !r.chance(k === 'chicken' ? 0.12 : 0.05)) continue;
      const mother = r.pick(grown);
      const young = addAnimal(c, k, mother.y * c.w + mother.x, r);
      young.born = c.tick;
      bump(c, 'animalsBorn');
    }
  }

  // someone is waiting for a stray: one turns up within a few days, and goes to whoever asked first
  // (pets' own draws come from a stream of their own, so the beasts' luck is what it always was)
  const r2 = new Rand(c.seed, S.WILD, day, 9);
  const q = c.petq;
  if (q) {
    for (let i = q.length - 1; i >= 0; i--) {
      const w = pawnById(c, q[i][0]) ?? awayById(c, q[i][0]);
      if (!w || w.gone || petOf(c, w)) q.splice(i, 1);
    }
    const at = q.findIndex((e) => !!pawnById(c, e[0]));
    if (at >= 0 && (c.tick - q[at][3] >= TICKS_PER_DAY * 2 || r2.chance(0.45))) {
      const e = q[at];
      givePet(c, pawnById(c, e[0])!, e[1], e[2], 'stray');
    }
    if (c.petq && !c.petq.length) delete c.petq;
  }

  // a stray turns up now and then, and chooses someone (pets a player came by are not counted against the strays)
  const strays = (c.herd ?? []).filter((a) => isPet(a.k) && !a.pet);
  if (strays.length < Math.max(1, Math.floor(c.pawns.length / 7)) && r.chance(0.012)) {
    const cat = r2.chance(0.25) && petCount(c) < petCap(c);
    const dog = addAnimal(c, cat ? 'cat' : 'dog', c.gy * c.w + c.gx, r);
    dog.name = (cat ? CAT_NAMES : DOG_NAMES)[r.int(DOG_NAMES.length)];
    dog.bond = 0;
    if (cat) log(c, 'catcame', undefined, undefined, dog.name);
    else log(c, 'dogcame', undefined, undefined, dog.name);
  }
  for (const d of (c.herd ?? []).filter((a) => isPet(a.k))) {
    const o = d.owner ? pawnById(c, d.owner) : undefined;
    if (o && !o.gone) continue;
    // their person is away with an expedition: they wait at home
    if (d.owner && awayById(c, d.owner)) continue;
    if (o?.gone || d.owner) {
      // their person is gone: they wait a while, then choose someone new
      if (r.chance(0.6)) continue;
    }
    const pick = chooseOwner(c, r);
    if (!pick) continue;
    d.owner = pick.id;
    if (d.bond !== undefined) d.bond = 10;
    think(c, pick, d.k === 'dog' ? 'gotdog' : 'gotpet');
    if (d.k === 'dog') log(c, 'adopted', pick.id, undefined, d.name);
    else log(c, 'adopted', pick.id, undefined, d.name, PET_KINDS.indexOf(d.k));
  }
}

/** Who a dog takes to: someone good with animals who has no dog yet, the kind before the cruel. */
function chooseOwner(c: Colony, r: Rand): Pawn | undefined {
  const taken = new Set((c.herd ?? []).filter((a) => isPet(a.k) && a.owner).map((a) => a.owner));
  // (someone waiting for a pet of their own choosing is left to wait for it)
  for (const e of c.petq ?? []) taken.add(e[0]);
  let best: Pawn | undefined;
  let bs = -1e9;
  for (const p of c.pawns) {
    if (p.gone || taken.has(p.id) || stage(c, p) < STAGE.CHILD) continue;
    const s = p.sk[9] + p.per[0] * 3 + (stage(c, p) === STAGE.CHILD ? 3 : 0) + r.float() * 5;
    if (s > bs) { bs = s; best = p; }
  }
  return best;
}

/** A passing trader sells a beast or two, if the pen has room and the colony has silver. */
export function buyBeasts(c: Colony, r: Rand): string {
  const room = penRoom(c) - livestock(c).length;
  if (room < 2 || c.stock.silver < 30) return '';
  const k = r.pick(['cow', 'sheep', 'goat', 'cow']);
  const def = ANIMALS[k];
  const n = k === 'cow' ? 1 : 2;
  const pen = pens(c)[0];
  const tiles = penTiles(c, pen);
  for (let i = 0; i < n; i++) addAnimal(c, k, r.pick(tiles), r);
  c.stock.silver -= def.price * n;
  return n === 1 ? 'a ' + def.name : 'two ' + def.plural;
}

/** A colonist's pet, if they have one. */
export function petOf(c: Colony, p: { id: number }): Animal | undefined {
  const list = c.herd;
  if (list) for (const a of list) if (a.owner === p.id && isPet(a.k)) return a;
  return undefined;
}

/** How many pets the town has, and how many it can keep: one for every four people. */
export function petCount(c: Colony): number { let n = 0; for (const a of c.herd ?? []) if (isPet(a.k)) n++; return n; }
export const petCap = (c: Colony): number => Math.max(1, Math.floor(c.pawns.length / 4));

function homeOf(c: Colony, p: Pawn | undefined): Bld | undefined {
  const id = p?.home;
  if (!id) return undefined;
  for (const b of c.blds) if (b.id === id) return b.built ? b : undefined;
  return undefined;
}

/**
 * A cat keeps to its person's home and the street round it: out and about by day, indoors at night.
 * It moves one tick in three, and never far.
 */
function stepCat(c: Colony, a: Animal, r: Rand, walk: Uint8Array): void {
  if ((c.tick + a.id) % 3) return;
  const o = a.owner ? pawnById(c, a.owner) ?? awayById(c, a.owner) : undefined;
  const b = homeOf(c, o && !o.gone ? o : undefined);
  let tx = c.cx;
  let ty = c.cy;
  const h = hourOf(c.tick);
  const night = h >= 21 || h < 6;
  if (b) {
    tx = b.x + (b.w >> 1);
    ty = b.y + (b.h >> 1);
    if (night) {
      // a place on the floor at home, the nearest to the middle of the house
      let bd = 1e9;
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
        const i = y * c.w + x;
        if (!walk[i] || c.sb[i] !== b.id) continue;
        const d = Math.abs(x - b.x - (b.w >> 1)) + Math.abs(y - b.y - (b.h >> 1));
        if (d < bd) { bd = d; tx = x; ty = y; }
      }
    }
  }
  if (!night || !b) {
    const e = hash32(c.seed, S.WILD, a.id, Math.floor(c.tick / 45), 11);
    tx += (e % 9) - 4;
    ty += ((e >>> 8) % 9) - 4;
  }
  const far = Math.abs(tx - a.x) + Math.abs(ty - a.y);
  if (far === 0) return;
  let best = -1;
  let bd = far;
  for (const [dx, dy] of STEPS) {
    const i = (a.y + dy) * c.w + a.x + dx;
    if (!walk[i]) continue;
    const d = Math.abs(tx - a.x - dx) + Math.abs(ty - a.y - dy);
    if (d < bd || (d === bd && r.chance(0.3))) { bd = d; best = i; }
  }
  if (best < 0 || far > 30) {
    // a wall in the way (cats find a way through), or a long way from home: they turn up where they meant to be
    if ((far > 2 || night) && tx > 0 && ty > 0 && tx < c.w - 1 && ty < c.h - 1 && walk[ty * c.w + tx]) { a.x = tx; a.y = ty; a.px = tx; a.py = ty; }
    return;
  }
  a.x = best % c.w;
  a.y = Math.floor(best / c.w);
}

function listName(k: string, r: Rand): string {
  const list = k === 'cat' ? CAT_NAMES : k === 'lizard' ? LIZARD_NAMES : DOG_NAMES;
  return list[r.int(list.length)];
}

/** May this colonist take a pet now? A reason why not, or null. The owner's grant is not held to the town's limit. */
export function petWhy(c: Colony, p: Pawn, grant = false): string | null {
  if (petOf(c, p)) return 'They have a pet already.';
  if (!grant && petCount(c) >= petCap(c)) return 'The town has all the animals it can keep just now.';
  return null;
}

/** Is this colonist waiting for a stray? Their place in the line (1 is next), or 0. */
export function petWaiting(c: Colony, p: Pawn): number {
  const q = c.petq;
  if (q) for (let i = 0; i < q.length; i++) if (q[i][0] === p.id) return i + 1;
  return 0;
}

/** A pet becomes this colonist's own. how: 'stray' (asked for), 'bought', 'boon' or 'grant'. */
export function givePet(c: Colony, p: Pawn, k: string, name: string, how: string): Animal {
  const r = new Rand(c.seed, S.WILD, c.tick, p.id, 12);
  const a = addAnimal(c, k, posAt(c, p, c.tick), r);
  // (one bought or found young is young)
  if (how !== 'grant') a.born = c.tick - r.int(TICKS_PER_DAY * 20);
  a.name = name || listName(k, r);
  a.owner = p.id;
  a.pet = 1;
  a.bond = 10;
  if (name) a.nt = c.tick;
  const q = c.petq;
  if (q) {
    for (let i = q.length - 1; i >= 0; i--) if (q[i][0] === p.id) q.splice(i, 1);
    if (!q.length) delete c.petq;
  }
  think(c, p, 'gotpet');
  note(c, p, 'gotpet', undefined, k + '|' + a.name);
  log(c, 'petgot', p.id, undefined, how + '|' + k + '|' + a.name, a.id);
  bump(c, 'pets');
  return a;
}

/** What the pedlar has in the basket today, if anything: a puppy or a kitten, one day in four. */
export function pedlarPet(c: Colony): string | undefined {
  const day = dayOf(c.tick);
  if (!(c.stats.petSeen > 0) || day < c.stats.petSeen) return undefined;
  const r = new Rand(c.seed, S.MARKET, day, 82);
  const has = r.chance(0.25);
  const k = PET_ASK[r.int(PET_ASK.length)];
  const rare = r.chance(0.08);
  if (!has) return undefined;
  return rare && PEDLAR_RARE.length ? PEDLAR_RARE[day % PEDLAR_RARE.length] : k;
}

const nameOk = (s: string): boolean => s === '' || NAME_RE.test(s);

/** Why a player's colonist cannot do this with a pet right now, or null if they can. v is the kind (see PET_KINDS), s a name. */
export function petActWhy(c: Colony, p: Pawn, kind: string, v: number, s: string): string | null {
  const a = petOf(c, p);
  const day = dayOf(c.tick);
  if (kind === 'pet' || kind === 'petbuy') {
    const k = PET_KINDS[v];
    if (!nameOk(s)) return 'A name is 2 to 16 letters.';
    const why = petWhy(c, p);
    if (why) return why;
    if (kind === 'pet') {
      if (!k || !PET_ASK.includes(k)) return 'No such animal comes by here.';
      return petWaiting(c, p) ? 'They are already asking around.' : null;
    }
    if (!k || pedlarPet(c) !== k) return 'The pedlar does not have one today.';
    if (p.thrall) return 'They have nothing of their own to spend.';
    return p.coin >= PET_PRICE ? null : 'Not enough silver.';
  }
  if (!a) return 'They have no pet.';
  if (kind === 'petname') {
    if (!NAME_RE.test(s)) return 'A name is 2 to 16 letters.';
    if (s === a.name) return 'That is its name already.';
    return a.nt !== undefined && c.tick - a.nt < TICKS_PER_YEAR ? 'A name can be changed once a year.' : null;
  }
  if (kind === 'petplay') return a.pt === day ? 'They have played already today.' : null;
  if (kind === 'pettreat') {
    if (a.tt === day) return 'It has had its treat today.';
    return treatFrom(c) ? null : 'There is nothing in the stores to spare.';
  }
  return 'No such thing.';
}

/** What a treat is cut from: meat, then fish, then a cooked meal; nothing when the town itself is short. */
function treatFrom(c: Colony): 'meat' | 'fish' | 'meal' | undefined {
  if (foodDays(c) < 2) return undefined;
  return c.stock.meat >= 0.5 ? 'meat' : c.stock.fish >= 0.5 ? 'fish' : c.stock.meal >= 0.5 ? 'meal' : undefined;
}

/** A player's colonist asks around for a stray (the caller has taken the Resolve). */
export function askPet(c: Colony, p: Pawn, v: number, s: string): void {
  (c.petq ??= []).push([p.id, PET_KINDS[v], s, c.tick]);
  log(c, 'petask', p.id, undefined, PET_KINDS[v]);
}

/** Buy today's puppy or kitten from the pedlar. */
export function buyPet(c: Colony, p: Pawn, v: number, s: string): void {
  p.coin -= PET_PRICE;
  givePet(c, p, PET_KINDS[v], s, 'bought');
}

/** Play with, treat or name their pet (each checked by petActWhy first). */
export function petAct(c: Colony, p: Pawn, kind: string, s: string): void {
  const a = petOf(c, p);
  if (!a) return;
  const day = dayOf(c.tick);
  if (kind === 'petplay') {
    a.pt = day;
    a.bond = Math.min(100, (a.bond ?? 10) + 4);
    p.joy = Math.min(100, p.joy + 8);
    think(c, p, 'petplay');
    log(c, 'petplay', p.id, undefined, a.k + '|' + (a.name ?? ''));
  } else if (kind === 'pettreat') {
    const from = treatFrom(c);
    if (!from) return;
    c.stock[from] -= 0.5;
    a.tt = day;
    a.fed = Math.min(100, a.fed + 20);
    a.bond = Math.min(100, (a.bond ?? 10) + 2);
  } else if (kind === 'petname') {
    a.name = s;
    a.nt = c.tick;
    log(c, 'petnamed', p.id, undefined, a.k + '|' + s);
  }
}

/** Their person has died: the partner, a child or someone of the same house takes the pet in. Otherwise it chooses for itself in time. */
export function petBereft(c: Colony, p: Pawn): void {
  const a = petOf(c, p);
  if (!a) return;
  const free = (o: Pawn): boolean => !o.gone && o !== p && stage(c, o) >= STAGE.CHILD && !petOf(c, o);
  const sp = p.sp ? pawnById(c, p.sp) : undefined;
  let to = sp && free(sp) ? sp : undefined;
  if (!to) {
    const kids = c.pawns.filter((o) => (o.mo === p.id || o.fa === p.id) && free(o)).sort((x, y) => x.born - y.born || x.id - y.id);
    to = kids[0];
  }
  if (!to && p.home) to = c.pawns.filter((o) => o.home === p.home && free(o)).sort((x, y) => x.born - y.born || x.id - y.id)[0];
  if (!to) return;
  a.owner = to.id;
  if (a.bond !== undefined) a.bond = Math.max(10, Math.floor(a.bond / 2));
  const q = c.petq;
  if (q) {
    for (let i = q.length - 1; i >= 0; i--) if (q[i][0] === to.id) q.splice(i, 1);
    if (!q.length) delete c.petq;
  }
  think(c, to, 'pettook', p.id);
  log(c, 'pettaken', to.id, p.id, a.k + '|' + (a.name ?? ''));
}

/** A blow meant for this colonist: their dog, if it is truly theirs and beside them, takes it. Once a fight. */
export function petGuard(c: Colony, p: Pawn): boolean {
  const a = petOf(c, p);
  if (!a || a.k !== 'dog' || a.sv || (a.bond ?? 0) < BOND_HIGH) return false;
  const i = posAt(c, p, c.tick);
  if (Math.abs((i % c.w) - a.x) + Math.abs(Math.floor(i / c.w) - a.y) > 2) return false;
  a.sv = 1;
  think(c, p, 'petsaved');
  note(c, p, 'petsaved', undefined, a.name);
  log(c, 'petsaved', p.id, undefined, a.name);
  return true;
}

/** The fight is over: every dog may stand by its person again. */
export function petsRest(c: Colony): void {
  const list = c.herd;
  if (list) for (const a of list) if (a.sv) delete a.sv;
}

/** The owner of the world gives a colonist a pet (any kind; not held to the town's limit). Why not, or null. */
export function grantWhy(c: Colony, id: number, k: string, name: string): string | null {
  const p = pawnById(c, id);
  if (!p || p.gone) return awayById(c, id) ? 'That colonist is away with an expedition.' : 'No such colonist here.';
  if (!isPet(k)) return 'The kind must be dog, cat or lizard.';
  if (!nameOk(name)) return 'A name is 2 to 16 letters.';
  return petWhy(c, p, true);
}
export function grantPet(c: Colony, id: number, k: string, name: string): void {
  if (grantWhy(c, id, k, name)) return;
  givePet(c, pawnById(c, id)!, k, name, 'grant');
}

/** The owner of the world renames a colonist ('pawn': first and, if given, family name) or a pet ('pet': by the animal's id). Why not, or null. */
export function renameWhy(c: Colony, what: string, id: number, first: string, fam: string): string | null {
  if (!NAME_RE.test(first) || (fam !== '' && !NAME_RE.test(fam))) return 'A name is 2 to 16 letters.';
  if (what === 'pawn') return pawnById(c, id) ?? awayById(c, id) ? null : 'No such colonist here.';
  if (what === 'pet') return (c.herd ?? []).some((a) => a.id === id && isPet(a.k)) ? (fam ? 'A pet has one name.' : null) : 'No such pet here.';
  return 'Rename a pawn or a pet.';
}
export function rename(c: Colony, what: string, id: number, first: string, fam: string): void {
  if (renameWhy(c, what, id, first, fam)) return;
  if (what === 'pawn') {
    const p = (pawnById(c, id) ?? awayById(c, id))!;
    p.first = first;
    if (fam) p.fam = fam;
  } else {
    const a = c.herd!.find((x) => x.id === id)!;
    a.name = first;
    // (the player may not change it straight back)
    a.nt = c.tick;
  }
}

/** The herder's rounds: collect eggs, milk and wool; in a hungry season, slaughter one. */
export function herdWork(c: Colony, p: Pawn, speed: number, hours: number, hungry: boolean): void {
  const stock = livestock(c);
  let got = 0;
  for (const a of stock) {
    const def = ANIMALS[a.k];
    if (!def.res || a.prod <= 0) continue;
    const n = Math.min(a.prod, def.prod * 2 * speed * hours);
    a.prod -= n;
    c.stock[def.res] += n;
    got += n;
    bump(c, 'made_' + def.res, n);
  }
  for (const a of stock) a.fed = Math.min(100, a.fed + 5);
  if (hungry && stock.length > 3) {
    const old = stock.filter((a) => a.k !== 'chicken').sort((x, y) => x.born - y.born)[0] ?? stock[0];
    const def = ANIMALS[old.k];
    c.herd = c.herd!.filter((x) => x !== old);
    c.stock.meat += def.meat;
    c.stock.leather += def.hide;
    log(c, 'slaughter', p.id, undefined, old.k);
  }
  void got;
}

/** What the herder has to do: is there anything to collect, or a hungry pen? */
export function herdNeed(c: Colony): number {
  let prod = 0;
  let hungry = 0;
  for (const a of livestock(c)) { prod += a.prod / Math.max(0.1, ANIMALS[a.k].prod); if (a.fed < 50) hungry++; }
  return prod / 4 + hungry * 0.5;
}

void cells;

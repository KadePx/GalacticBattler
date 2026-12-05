// Version 8: the players' world. Every people is ruled by the player who founded or claimed it,
// through standing orders that hold until changed. A people that splits off has no ruler of its
// own choosing yet: it is leaderless (passive, claimable) until a player takes it up.

import { ev, moveCapital, tally, transferSett } from './civ';
import { relOf } from './diplo';
import { hexDist } from './hex';
import { Rand, S } from './rng';
import { TECHS } from './techs';
import { TICKS_PER_YEAR, type Civ, type Orders, type World } from './types';

const Y = TICKS_PER_YEAR;
export const CARETAKER_YEARS = 240; // ten real days at a year an hour
export const REFOUND_YEARS = 72; // three real days before a fallen founder may found anew
export const IDLE_DRIFT_YEARS = 25; // a leaderless people starts losing towns to its neighbours
export const CLAIM_PROTECT_YEARS = 10;

export const PRI = ['grow', 'build', 'learn', 'army', 'faith'] as const;
export const STANCES = ['friend', 'wary', 'rival', 'target'] as const;

export function defaultOrders(): Orders {
  return { tax: 1, pri: [2, 2, 2, 2, 2], settle: 1, dir: -1, queue: [], stance: [], army: 1, bold: 0, war: 0 };
}

/** No player rules this people: it defends itself but starts nothing, and can be claimed. */
export function passive(c: Civ): boolean {
  return c.idle !== undefined;
}

/** A player rules this people (in worlds without self-running peoples, that is everyone not passive). */
export function ruled(w: World, c: Civ): boolean {
  return !w.ai && !!c.founder && c.idle === undefined;
}

/** Its player has been away a long time: it keeps its orders but starts no wars. */
export function caretaker(w: World, c: Civ): boolean {
  return ruled(w, c) && w.tick - (c.seen ?? c.born) > CARETAKER_YEARS * Y;
}

/** Share of effort given to one priority, 0..1 (0.2 each when all are equal). */
export function share(c: Civ, k: (typeof PRI)[number]): number {
  const p = c.ord.pri;
  let sum = 0;
  for (const v of p) sum += v;
  return sum > 0 ? p[PRI.indexOf(k)] / sum : 0.2;
}

/** 0 friend, 1 wary (the default), 2 rival, 3 target. */
export function stanceOf(c: Civ, other: number): number {
  for (const [k, v] of c.ord.stance) if (k === other) return v;
  return 1;
}

/** What the tax level does: coin, contentment, growth. */
export function taxFx(c: Civ): { coin: number; stab: number; grow: number } {
  return c.ord.tax === 0 ? { coin: 0.7, stab: 4, grow: 1.05 } : c.ord.tax === 2 ? { coin: 1.35, stab: -6, grow: 0.95 } : { coin: 1, stab: 0, grow: 1 };
}

const int = (x: unknown, lo: number, hi: number): number | null => (Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi ? (x as number) : null);

/** Take a player's new orders. Anything malformed is ignored, field by field. */
export function setOrders(w: World, c: Civ, o: Partial<Orders>): void {
  const d = c.ord;
  const tax = int(o.tax, 0, 2);
  if (tax !== null) d.tax = tax;
  if (Array.isArray(o.pri) && o.pri.length === PRI.length && o.pri.every((v) => int(v, 0, 4) !== null) && o.pri.some((v) => v > 0)) d.pri = o.pri.slice();
  const settle = int(o.settle, 0, 2);
  if (settle !== null) d.settle = settle;
  const dir = int(o.dir, -1, 3);
  if (dir !== null) d.dir = dir;
  if (Array.isArray(o.queue) && o.queue.length <= 6 && o.queue.every((t) => int(t, 0, TECHS.length - 1) !== null)) d.queue = [...new Set(o.queue)];
  if (Array.isArray(o.stance) && o.stance.length <= 64) {
    const out: [number, number][] = [];
    for (const e of o.stance) {
      if (!Array.isArray(e) || int(e[0], 0, w.civs.length - 1) === null || int(e[1], 0, 3) === null || e[0] === c.id) continue;
      if (e[1] !== 1 && w.civs[e[0]].died < 0 && !out.some((x) => x[0] === e[0])) out.push([e[0], e[1]]);
    }
    d.stance = out;
  }
  const army = int(o.army, 0, 2);
  if (army !== null) d.army = army;
  const bold = int(o.bold, 0, 1);
  if (bold !== null) d.bold = bold;
  const war = int(o.war, 0, 3);
  if (war !== null) d.war = war;
  c.seen = w.tick;
}

/** A player without a living people takes up a leaderless one. */
export function claim(w: World, founder: string, id: number, byName?: string): void {
  const c = w.civs[id];
  if (!c || c.died >= 0 || c.idle === undefined) return;
  if (w.civs.some((x) => x.founder === founder && x.died < 0)) return;
  c.founder = founder;
  c.byName = byName ?? '';
  delete c.idle;
  c.seen = w.tick;
  c.inf = 3;
  c.infT = w.tick;
  c.ord = defaultOrders();
  c.protectedUntil = Math.max(c.protectedUntil, w.tick + CLAIM_PROTECT_YEARS * Y);
  ev(w, { k: 'claimed', a: c.id, x: c.byName });
}

/** May this player found a new people now? Not while one lives, nor too soon after one fell. */
export function mayFound(w: World, founder: string): boolean {
  let last = -Infinity;
  for (const c of w.civs) {
    if (c.founder !== founder) continue;
    if (c.died < 0) return false;
    last = Math.max(last, c.died);
  }
  return w.tick - last >= REFOUND_YEARS * Y;
}

/**
 * Yearly: a people left leaderless for a generation frays. Its outlying towns go over, one by
 * one, to whichever neighbour they admire most; its capital holds out as a free city.
 */
export function yearlyIdle(w: World): void {
  for (const c of w.civs) {
    if (c.died >= 0 || c.idle === undefined || w.tick - c.idle < IDLE_DRIFT_YEARS * Y) continue;
    for (const id of (tally.list[c.id] ?? []).slice()) {
      const s = w.setts[id];
      if (s.siege > 0) continue;
      // The capital holds out as a free city for a long while, then it too finds a new home.
      const last = s.id === c.capital;
      if (last && ((tally.list[c.id] ?? []).length > 1 || w.tick - c.idle < 70 * Y)) continue;
      if (!new Rand(w.seed, S.CULTURE, w.tick, s.id, 0x1d7e).chance(last ? 0.05 : 0.14)) continue;
      let best: Civ | null = null;
      for (const o of w.setts) {
        if (o.died >= 0 || o.civ === c.id || hexDist(w.W, o.tile, s.tile) > 6) continue;
        const n = w.civs[o.civ];
        if (n.idle !== undefined || relOf(w, c.id, n.id)?.st === 'war') continue;
        if (!best || n.culture > best.culture || (n.culture === best.culture && n.id < best.id)) best = n;
      }
      if (!best) continue;
      transferSett(w, s, best.id);
      s.stab = 60;
      ev(w, { k: 'join', a: best.id, b: c.id, s: s.id });
      if (last) moveCapital(w, c, best.id);
    }
  }
}

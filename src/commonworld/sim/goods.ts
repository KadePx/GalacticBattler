// Goods: what each people makes and needs, year by year, and the trade that evens it out.
// Six goods. Grain is the food towns grow beyond their own mouths; timber, stone, metal, horses
// and luxuries come from the land a people works. A shortage has a cost (slow building, weaker
// armies, restless cities, hunger); trade along routes fills shortages for coin, at prices that
// rise when the world runs short.

import { tally } from './civ';
import { relOf } from './diplo';
import { stanceOf } from './orders';
import { mods, civAge } from './techs';
import type { Civ, World } from './types';
import { B, R } from './worldgen';

export const GOODS = ['grain', 'timber', 'stone', 'metal', 'horses', 'luxuries'] as const;
export type Good = (typeof GOODS)[number];
export const G = { GRAIN: 0, TIMBER: 1, STONE: 2, METAL: 3, HORSES: 4, LUX: 5 } as const;
const BASE_PRICE = [1, 2, 2, 5, 5, 8];
const PER_ROUTE = 10; // units of each good one trade route can carry in a year

const key = (a: number, b: number) => (a < b ? a * 65536 + b : b * 65536 + a);

/** What every people makes and needs this year, as [make, need] per good. */
export function ledger(w: World): { make: Float64Array[]; need: Float64Array[] } {
  const n = w.civs.length;
  const make = GOODS.map(() => new Float64Array(n));
  const need = GOODS.map(() => new Float64Array(n));
  const t = w.t;
  for (let i = 0; i < t.owner.length; i++) {
    const o = t.owner[i];
    if (o < 0 || t.work[i] < 0) continue;
    const b = t.biome[i];
    const r = t.res[i];
    if (b === B.FOREST || b === B.TAIGA || b === B.JUNGLE) make[G.TIMBER][o] += 1;
    if (b === B.HILLS || b === B.MOUNTAIN) { make[G.STONE][o] += 1; make[G.METAL][o] += b === B.MOUNTAIN ? 0.4 : 0.15; }
    if (r === R.STONE) make[G.STONE][o] += 3;
    if (r === R.IRON) make[G.METAL][o] += 4;
    if (r === R.COPPER) make[G.METAL][o] += 2;
    if (r === R.HORSES) make[G.HORSES][o] += 4;
    if (r === R.GOLD || r === R.SPICES) make[G.LUX][o] += 4;
    if (r === R.GAME) make[G.LUX][o] += 1; // furs
  }
  for (const c of w.civs) {
    if (c.died >= 0) continue;
    const m = mods(c);
    const age = civAge(c);
    for (const id of tally.list[c.id] ?? []) {
      const s = w.setts[id];
      const feeds = s.cap * m.food * (1 + 0.12 * s.b.fields);
      if (feeds > s.pop) make[G.GRAIN][c.id] += (feeds - s.pop) / 100;
      else need[G.GRAIN][c.id] += (s.pop - feeds) / 100;
      // Lean years count too: a town that starved lately wants grain brought in.
      if (s.starve > 0) need[G.GRAIN][c.id] += s.starve / 20;
      need[G.TIMBER][c.id] += 1 + s.pop / 4000;
      if (s.tier >= 1) need[G.STONE][c.id] += s.tier;
      if (s.tier >= 2) need[G.LUX][c.id] += s.pop / 2500;
      make[G.TIMBER][c.id] += s.b.workshop * 0.5;
      make[G.STONE][c.id] += 0.6; // every town has a quarry or a clay pit of some kind
      make[G.METAL][c.id] += 0.25; // and a little bog iron
      make[G.LUX][c.id] += s.b.market * 0.5; // craftsmen's wares
    }
    // Bronze and iron arm the soldiers from the Bronze Age on; horses carry them.
    if (age >= 1) need[G.METAL][c.id] += c.army / 250;
    need[G.HORSES][c.id] += c.army / 300;
  }
  return { make, need };
}

/**
 * Yearly, after trade routes are refreshed: work out every people's goods, trade surpluses to
 * neighbours with shortages along their routes, and record how well each need was met.
 */
export function yearlyGoods(w: World, routesPerPair: Map<number, number>): void {
  const { make, need } = ledger(w);
  const alive = w.civs.filter((c) => c.died < 0);
  w.price = GOODS.map((_, g) => {
    let m = 0;
    let n = 0;
    for (const c of alive) { m += make[g][c.id]; n += need[g][c.id]; }
    const scarcity = Math.max(0.5, Math.min(3, (n + 1) / (m + 1)));
    return Math.round(BASE_PRICE[g] * scarcity * 100) / 100;
  });
  for (const c of alive) {
    c.trade = [0, 0, 0, 0, 0, 0];
    c.net = GOODS.map((_, g) => Math.round((make[g][c.id] - need[g][c.id]) * 10) / 10);
  }
  // Trade deals come first: what was promised is sent before anything goes to market.
  const dealt = GOODS.map(() => new Float64Array(w.civs.length));
  for (const p of w.pacts) {
    if (p.k !== 'trade') continue;
    const A = w.civs[p.a];
    const B = w.civs[p.b];
    if (A.died >= 0 || B.died >= 0 || relOf(w, A.id, B.id)?.st === 'war') continue;
    const send = (from: Civ, to: Civ, g: number, q: number): number => {
      const d = Math.min(q, Math.max(0, make[g][from.id]));
      make[g][from.id] -= d;
      make[g][to.id] += d;
      dealt[g][from.id] -= d;
      dealt[g][to.id] += d;
      return d / q;
    };
    const part = send(A, B, p.terms.g ?? 0, p.terms.q ?? 1);
    if (p.terms.g2 !== undefined) send(B, A, p.terms.g2, p.terms.q2 ?? 1);
    else {
      const pay = Math.min(B.wealth, (p.terms.coin ?? 0) * part);
      B.wealth -= pay;
      A.wealth += pay;
    }
  }
  // Each pair with routes between them trades what one lacks and the other can spare.
  const pairs = [...routesPerPair].sort((a, b) => a[0] - b[0]);
  for (let g = 0; g < GOODS.length; g++) {
    const left = new Map<number, number>(); // surplus (+) or shortage (-) still open
    for (const c of alive) left.set(c.id, make[g][c.id] - need[g][c.id]);
    for (const [k, routes] of pairs) {
      const a = w.civs[Math.floor(k / 65536)];
      const b = w.civs[k % 65536];
      if (a.died >= 0 || b.died >= 0 || relOf(w, a.id, b.id)?.st === 'war') continue;
      for (const [seller, buyer] of [[a, b], [b, a]] as [Civ, Civ][]) {
        const spare = left.get(seller.id)!;
        const lack = -left.get(buyer.id)!;
        if (spare <= 0 || lack <= 0) continue;
        const coinFor = Math.floor(buyer.wealth / w.price[g]);
        const q = Math.min(spare, lack, routes * PER_ROUTE, coinFor);
        if (q <= 0) continue;
        const pay = q * w.price[g];
        buyer.wealth -= pay;
        seller.wealth += pay * mods(seller).wealth;
        left.set(seller.id, spare - q);
        left.set(buyer.id, -lack + q);
        buyer.trade[g] += q;
        seller.trade[g] -= q;
      }
    }
    for (const c of alive) {
      const n = need[g][c.id];
      const have = make[g][c.id] + c.trade[g];
      c.sat[g] = n <= 0 ? 1 : Math.max(0, Math.min(1, Math.round((have / n) * 100) / 100));
      c.trade[g] = Math.round((c.trade[g] + dealt[g][c.id]) * 10) / 10;
    }
  }
  // Bought grain goes to the hungriest towns.
  for (const c of alive) {
    const grain = c.trade[G.GRAIN];
    if (grain <= 0) continue;
    const m = mods(c);
    const hungry = (tally.list[c.id] ?? []).map((id) => w.setts[id]).map((s) => ({ s, d: Math.max(0, s.pop - s.cap * m.food * (1 + 0.12 * s.b.fields)) + s.starve * 5 })).filter((x) => x.d > 0);
    const total = hungry.reduce((a, x) => a + x.d, 0);
    for (const { s, d } of hungry) s.food += Math.round((grain * 100 * 12 * d) / total);
  }
}

/** A people shuns trade with those it has marked as rivals or targets. */
export function embargo(a: Civ, b: Civ): boolean {
  return stanceOf(a, b.id) >= 2 || stanceOf(b, a.id) >= 2;
}

/** How shortages of building goods slow the workshops (1 = well supplied). */
export function buildFx(c: Civ): number {
  return 0.65 + 0.35 * ((c.sat[G.TIMBER] + c.sat[G.STONE]) / 2);
}

/** How arms and mounts change an army's strength. */
export function armsFx(c: Civ): number {
  return (0.75 + 0.25 * c.sat[G.METAL]) * (1 + 0.12 * c.sat[G.HORSES]);
}

/** Contentment from luxuries in a town of this tier. */
export function luxFx(c: Civ, tier: number): number {
  return tier >= 2 ? Math.round((5 * c.sat[G.LUX] - 2) * 10) / 10 : 0;
}

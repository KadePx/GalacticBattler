// Bot players for headless tests of the players' world (version 8): there are no self-running
// peoples to fill a test world, so scripted founders stand in for people. Each bot has a bent
// (builder, warrior, trader, scholar) or is absent after founding.
// Run: npm run world:bots -- [players] [years] [seed] [WxH]

import { canFoundAt, foundingSpots } from '../sim/civ';
import { hexDist } from '../sim/hex';
import { createWorld, deserialize, serialize, step, stateHash, TICKS_PER_YEAR, type Civ, type Input, type Orders, type World } from '../sim/index';
import { mayFound } from '../sim/orders';
import { relOf } from '../sim/diplo';
import { influence } from '../sim/player';
import { wouldAccept } from '../sim/treaty';
import { Rand } from '../sim/rng';
import { strength } from '../sim/war';

declare const process: { argv: string[]; exit(code: number): never };

export const BENTS = ['builder', 'warrior', 'trader', 'scholar', 'absent'] as const;
export type Bent = (typeof BENTS)[number];
export interface Bot { f: string; bent: Bent; joins: number }

const VALS: Record<Bent, string[]> = {
  builder: ['artistic', 'pragmatic', 'ancestral'], warrior: ['martial', 'expansionist', 'stubborn'], trader: ['mercantile', 'seafaring', 'curious'],
  scholar: ['curious', 'egalitarian', 'devout'], absent: ['pragmatic', 'stubborn', 'devout'],
};

export function botOrders(b: Bent): Partial<Orders> {
  if (b === 'builder') return { tax: 1, pri: [3, 4, 2, 1, 2], settle: 1, army: 1 };
  if (b === 'warrior') return { tax: 2, pri: [2, 1, 1, 4, 1], settle: 2, army: 2, bold: 1, war: 2 };
  if (b === 'trader') return { tax: 0, pri: [3, 3, 2, 1, 1], settle: 2, army: 0, war: 1 };
  if (b === 'scholar') return { tax: 1, pri: [2, 2, 4, 1, 2], settle: 1, army: 1 };
  return {};
}

const mine = (w: World, f: string): Civ | undefined => w.civs.find((c) => c.founder === f && c.died < 0);

/** What the bots send this month. */
export function botInputs(w: World, bots: Bot[], r: Rand): Input[] {
  const out: Input[] = [];
  const taken: number[] = [];
  for (const b of bots) {
    if (w.tick < b.joins) continue;
    const c = mine(w, b.f);
    if (!c) {
      // Take up a leaderless people if there is one; otherwise found again when allowed.
      const idle = w.civs.filter((x) => x.died < 0 && x.idle !== undefined && !out.some((i) => i.k === 'claim' && i.civ === x.id));
      if (idle.length && w.tick % 12 === 0) { out.push({ k: 'claim', founder: b.f, civ: r.pick(idle).id, byName: b.f }); continue; }
      if (!mayFound(w, b.f) || w.tick % 6 !== 0) continue;
      const spot = foundingSpots(w, 12).find((t) => canFoundAt(w, t) && taken.every((o) => hexDist(w.W, o, t) >= 6));
      if (spot === undefined) continue;
      taken.push(spot);
      out.push({ k: 'found', founder: b.f, tile: spot, values: VALS[b.bent] as never, byName: b.f });
      continue;
    }
    if (b.bent === 'absent') continue;
    // First orders once, then a look-in every couple of years.
    if (c.ord.pri.every((v) => v === 2) && c.ord.tax === 1 && c.ord.army === 1) out.push({ k: 'orders', founder: b.f, ord: botOrders(b.bent) });
    if (w.tick % 24 !== (c.id * 7) % 24 || !r.chance(0.5)) continue;
    const om = w.omens.find((o) => o.civ === c.id);
    if (om) out.push({ k: 'omen', founder: b.f, id: om.id, pick: r.int(2) });
    const stance: [number, number][] = [];
    const my = strength(c);
    for (const k of c.contacts) {
      const o = w.civs[k];
      if (o.died >= 0) continue;
      const weak = strength(o) < my * 0.7;
      if (b.bent === 'warrior') stance.push([k, weak ? 3 : 2]);
      else if (b.bent === 'trader') stance.push([k, 0]);
      else if (weak && o.idle !== undefined && r.chance(0.3)) stance.push([k, 3]);
    }
    out.push({ k: 'orders', founder: b.f, ord: { stance } });
    // Answer what was proposed to them, mostly as their own ruler would.
    for (const o of w.offers) if (o.to === c.id) out.push({ k: 'answer', founder: b.f, id: o.id, yes: r.chance(wouldAccept(w, o) ? 0.9 : 0.1) });
    // And propose something to a neighbour now and then.
    const known = c.contacts.map((k) => w.civs[k]).filter((o) => o.died < 0);
    if (known.length && influence(w, c) >= 2 && r.chance(0.6)) {
      const o = r.pick(known);
      const st = relOf(w, c.id, o.id)?.st;
      if (st === 'war') { if (c.weary > 25 || r.chance(0.3)) out.push({ k: 'treat', founder: b.f, to: o.id, what: 'peace', terms: { coin: r.chance(0.5) ? Math.round(c.wealth * 0.1) : 0 }, note: 'Enough blood.' }); }
      else if (b.bent === 'trader') {
        const g = c.net.indexOf(Math.max(...c.net));
        const want = c.sat.indexOf(Math.min(...c.sat));
        if (c.net[g] > 2) out.push({ k: 'treat', founder: b.f, to: o.id, what: 'trade', terms: r.chance(0.5) || want === g ? { g, q: Math.floor(c.net[g] / 2), coin: Math.round(Math.floor(c.net[g] / 2) * w.price[g]) } : { g, q: Math.floor(c.net[g] / 2), g2: want, q2: 2 } });
        else out.push({ k: 'treat', founder: b.f, to: o.id, what: 'nap' });
      } else if (b.bent === 'warrior') { if (r.chance(0.3)) out.push({ k: 'treat', founder: b.f, to: o.id, what: r.chance(0.5) ? 'nap' : 'tribute', terms: { coin: 5 } }); }
      else out.push({ k: 'treat', founder: b.f, to: o.id, what: r.pick(['nap', 'ally', 'marriage', 'border'] as const) });
    }
    if (b.bent === 'warrior' && r.chance(0.05)) { const p = w.pacts.find((x) => x.a === c.id || x.b === c.id); if (p) out.push({ k: 'break', founder: b.f, id: p.id }); }
  }
  return out;
}

export function makeBots(n: number, r: Rand): Bot[] {
  const out: Bot[] = [];
  for (let i = 0; i < n; i++) {
    const bent: Bent = i % 6 === 5 ? 'absent' : BENTS[i % 4];
    // Most arrive at the start; some join in the first decades.
    const joins = i < Math.ceil(n * 0.7) ? 0 : r.range(5, 80) * TICKS_PER_YEAR;
    out.push({ f: `bot${i}`, bent, joins });
  }
  return out;
}

function report(w: World, bots: Bot[], y: number): void {
  const alive = w.civs.filter((c) => c.died < 0);
  const towns = w.setts.filter((s) => s.died < 0);
  const pop = (c: Civ) => towns.filter((s) => s.civ === c.id).reduce((a, s) => a + s.pop, 0);
  const total = towns.reduce((a, s) => a + s.pop, 0) || 1;
  let land = 0;
  let owned = 0;
  for (let i = 0; i < w.t.owner.length; i++) if (w.t.h[i] > 0) { land++; if (w.t.owner[i] >= 0) owned++; }
  const big = alive.map((c) => pop(c)).sort((a, b) => b - a)[0] ?? 0;
  const line = bots.map((b) => {
    const c = mine(w, b.f);
    return c ? `${b.bent[0]}${towns.filter((s) => s.civ === c.id).length}` : `${b.bent[0]}-`;
  }).join(' ');
  console.log(`y${String(y).padStart(4)}: ruled ${alive.filter((c) => c.idle === undefined).length} leaderless ${alive.filter((c) => c.idle !== undefined).length} fallen ${w.civs.length - alive.length} | towns ${towns.length} pop ${Math.round(total / 1000)}k land ${Math.round((100 * owned) / land)}% biggest ${Math.round((100 * big) / total)}% | wars now ${w.wars.filter((x) => x.end < 0).length} ever ${w.wars.length} | age ${w.age} | ${line}`);
}

function main(): void {
  const n = Number(process.argv[2]) || 12;
  const years = Number(process.argv[3]) || 300;
  const seed = Number(process.argv[4]) || 11;
  const [W, H] = (process.argv[5] ?? '90x68').split('x').map(Number);
  const w = createWorld({ seed, civs: 0, W, H });
  const r = new Rand(seed, 0xb07);
  const bots = makeBots(n, r);
  let mid = '';
  let worst = 0;
  const kinds = new Map<string, number>();
  for (let t = 0; t < years * 12; t++) {
    const n0 = w.log.length;
    const t0 = performance.now();
    step(w, botInputs(w, bots, r));
    worst = Math.max(worst, performance.now() - t0);
    for (let i = n0; i < w.log.length; i++) kinds.set(w.log[i].k, (kinds.get(w.log[i].k) ?? 0) + 1);
    const y = (t + 1) / 12;
    if (y === Math.floor(years / 2)) mid = serialize(w);
    if ([1, 5, 10, 25, 50, 100, 150, 200, 300, 400, 500, 750, 1000].includes(y) || y === years) report(w, bots, y);
  }
  console.log(`pacts in force ${w.pacts.length} (${['nap', 'ally', 'trade', 'tribute', 'border'].map((k) => `${k} ${w.pacts.filter((p) => p.k === k).length}`).join(', ')}); offers open ${w.offers.length}`);
  const show = ['treaty_offer', 'treaty', 'treaty_refused', 'treaty_broken', 'treaty_end', 'ally', 'marriage', 'court_new', 'court_died', 'plot_end', 'coup', 'embezzle', 'regency', 'found_civ', 'claimed', 'join', 'secede', 'crisis', 'collapse', 'revival', 'civ_fall', 'war', 'conquest', 'peace', 'tribute', 'famine', 'revolt', 'omen'];
  console.log(show.map((k) => `${k} ${kinds.get(k) ?? 0}`).join(', '));
  const done = w.wars.filter((x) => x.end >= 0);
  const res = new Map<string, number>();
  for (const x of done) res.set(x.result, (res.get(x.result) ?? 0) + 1);
  const dur = done.map((x) => (x.end - x.start) / 12).sort((p, q) => p - q);
  console.log(`wars ${w.wars.length}: ${[...res].map(([k, v]) => `${k} ${v}`).join(', ')}; years p50 ${(dur[dur.length >> 1] ?? 0).toFixed(1)} p90 ${(dur[Math.floor(dur.length * 0.9)] ?? 0).toFixed(1)}; battles ${kinds.get('battle') ?? 0}, raids ${kinds.get('raid') ?? 0}, conquests ${kinds.get('conquest') ?? 0}, razed ${kinds.get('razed') ?? 0}, ceded ${kinds.get('cede') ?? 0}; no-battle wars ${done.filter((x) => x.battles === 0).length}`);
  const live = w.civs.filter((c) => c.died < 0);
  const GN = ['grain', 'timber', 'stone', 'metal', 'horses', 'luxuries'];
  console.log('goods (met %, short peoples, traded, price): ' + GN.map((g, i) => `${g} ${Math.round((100 * live.reduce((a, c) => a + c.sat[i], 0)) / live.length)}% ${live.filter((c) => c.sat[i] < 0.5).length} ${Math.round(live.reduce((a, c) => a + Math.max(0, c.trade[i]), 0))} @${w.price[i]}`).join(' | '));
  console.log(`routes ${w.routes.length}; wealth median ${Math.round(live.map((c) => c.wealth).sort((x, y) => x - y)[live.length >> 1] ?? 0)}`);
  console.log(`worst month ${worst.toFixed(1)} ms`);
  if (mid) {
    const a = deserialize(mid);
    const b = deserialize(mid);
    for (let k = 0; k < 240; k++) { step(a); step(b); }
    const ok = stateHash(a) === stateHash(b);
    console.log(ok ? 'save and replay ok' : 'REPLAY MISMATCH');
    if (!ok) process.exit(1);
  }
}

if (process.argv[1]?.includes("bots")) main();

// Diplomacy between players: one people proposes, the other answers at its player's next visit
// (or its ruler answers for it after two days). What is agreed is kept by the world itself, and
// breaking it costs a people its good name with everyone.

import { ev, tally, transferSett } from './civ';
import { rel, relOf, setState } from './diplo';
import { caretaker, ruled, stanceOf } from './orders';
import { TICKS_PER_YEAR, type Civ, type Offer, type Pact, type Terms, type War, type World } from './types';
import { endWar, strength } from './war';

const Y = TICKS_PER_YEAR;
export const OFFER_TICKS = 576; // two real days to answer, then the ruler decides
export const TREATY_KINDS = ['nap', 'ally', 'trade', 'tribute', 'marriage', 'border', 'peace'] as const;
export const HONOR_START = 70;
const DEFAULT_YEARS: Record<string, number> = { nap: 30, trade: 20, tribute: 20, border: 40 };

const int = (x: unknown, lo: number, hi: number): number | undefined => (Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi ? (x as number) : undefined);

/** Agreements in force between two peoples. */
export function pactsOf(w: World, a: number, b: number): Pact[] {
  return w.pacts.filter((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
}

/** Sworn not to fight: a non-aggression pact or an alliance made by treaty. */
export function sworn(w: World, a: number, b: number): boolean {
  return w.pacts.some((p) => (p.k === 'nap' || p.k === 'ally') && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));
}

/** A border agreement: neither settles close to the other's land. */
export function borderPact(w: World, a: number, b: number): boolean {
  return w.pacts.some((p) => p.k === 'border' && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));
}

function warBetween(w: World, a: number, b: number): War | undefined {
  return w.wars.find((x) => x.end < 0 && ((x.atk === a && x.def === b) || (x.atk === b && x.def === a)));
}

/** Tidy a player's terms into something every kind can rely on. Returns null if they make no sense. */
function cleanTerms(w: World, from: Civ, to: Civ, k: Offer['k'], t: Terms | undefined): Terms | null {
  const o: Terms = {};
  const src = t ?? {};
  if (k === 'trade') {
    o.g = int(src.g, 0, 5);
    o.q = int(src.q, 1, 200);
    o.coin = int(src.coin, 0, 100000);
    o.g2 = int(src.g2, 0, 5);
    o.q2 = int(src.q2, 1, 200);
    if (o.g === undefined || o.q === undefined) return null;
    if (o.g2 !== undefined && (o.q2 === undefined || o.g2 === o.g)) return null;
    if (o.g2 === undefined && o.coin === undefined) o.coin = 0; // a gift of goods
  } else if (k === 'tribute') {
    o.coin = int(src.coin, 1, 100000);
    if (o.coin === undefined) return null;
  } else if (k === 'peace') {
    o.coin = int(src.coin, -100000, 100000) ?? 0; // + the proposer pays, - the proposer is paid
    const s = int(src.s, 0, w.setts.length - 1);
    if (s !== undefined) {
      const town = w.setts[s];
      const owner = w.civs[town.civ];
      if (town.died >= 0 || (owner !== from && owner !== to) || owner.capital === s) return null;
      o.s = s;
    }
  }
  if (DEFAULT_YEARS[k]) o.years = int(src.years, 5, 100) ?? DEFAULT_YEARS[k];
  return o;
}

/** Would this make sense to propose at all? */
function allowed(w: World, from: Civ, to: Civ, k: Offer['k']): boolean {
  if (from === to || to.died >= 0 || !from.contacts.includes(to.id)) return false;
  const st = relOf(w, from.id, to.id)?.st ?? 'peace';
  if (k === 'peace') return !!warBetween(w, from.id, to.id);
  if (st === 'war') return false;
  if (k === 'nap') return !sworn(w, from.id, to.id);
  if (k === 'ally') return st !== 'ally';
  if (k === 'border') return !borderPact(w, from.id, to.id);
  if (k === 'marriage') return from.ruler.wed === undefined && to.ruler.wed === undefined && !from.ruler.regent && !to.ruler.regent;
  return true;
}

/** A player proposes. An absent or leaderless people's ruler answers at once. */
export function propose(w: World, from: Civ, toId: number, k: Offer['k'], terms: Terms | undefined, note: string | undefined): void {
  const to = w.civs[toId];
  if (!to || !(TREATY_KINDS as readonly string[]).includes(k) || !allowed(w, from, to, k)) return;
  const t = cleanTerms(w, from, to, k, terms);
  if (!t) return;
  if (w.offers.some((o) => o.from === from.id && o.to === to.id && o.k === k)) return;
  if (w.offers.filter((o) => o.from === from.id).length >= 8) return;
  // An offer of peace cannot wait two days while the fighting goes on: six years, then the ruler answers.
  const o: Offer = { id: w.offerN++, from: from.id, to: to.id, k, t: w.tick, due: w.tick + (k === 'peace' ? 6 * Y : OFFER_TICKS), terms: t };
  if (note) o.note = note.slice(0, 140);
  w.offers.push(o);
  ev(w, { k: 'treaty_offer', a: from.id, b: to.id, x: k, n: o.id });
  if (!ruled(w, to) || caretaker(w, to)) settle(w, o, wouldAccept(w, o), false);
}

/** What the recipient's own ruler would say (used when no player answers). */
export function wouldAccept(w: World, o: Offer): boolean {
  const from = w.civs[o.from];
  const to = w.civs[o.to];
  const op = relOf(w, o.from, o.to)?.op ?? 0;
  const st = stanceOf(to, from.id);
  const trust = from.honor >= 40;
  const t = o.terms;
  switch (o.k) {
    case 'nap': return trust && op >= -10 && st < 2;
    case 'border': return op >= -5 && st < 3;
    case 'ally': return trust && op >= 25 && st < 2;
    case 'marriage': return trust && op >= 10 && st < 2;
    case 'tribute': return true;
    case 'trade': {
      // Fair if what they get is worth at least most of what they give, and they can use it.
      const gets = (t.q ?? 0) * w.price[t.g ?? 0];
      const gives = (t.coin ?? 0) + (t.g2 !== undefined ? (t.q2 ?? 0) * w.price[t.g2] : 0);
      return st < 2 && gives <= gets * 1.25 && to.sat[t.g ?? 0] < 1;
    }
    case 'peace': {
      const war = warBetween(w, o.from, o.to);
      if (!war) return false;
      const mine = war.atk === to.id ? war.score : -war.score; // how the war goes for the recipient
      const asks = (t.coin ?? 0) < 0 || (t.s !== undefined && w.setts[t.s].civ === to.id); // they must pay or cede
      if (asks) return mine < -25 || to.weary > 60;
      return mine < 15 || to.weary > 30 || strength(to) < strength(from);
    }
  }
  return false;
}

/** An offer is answered: by its player (`by` true) or by the ruler. */
export function settle(w: World, o: Offer, yes: boolean, by: boolean): void {
  w.offers = w.offers.filter((x) => x !== o);
  const A = w.civs[o.from];
  const B = w.civs[o.to];
  if (A.died >= 0 || B.died >= 0) return;
  if (!yes || !allowed(w, A, B, o.k)) {
    if (!yes) ev(w, { k: 'treaty_refused', a: o.from, b: o.to, x: o.k, n: by ? 1 : 0 });
    return;
  }
  const t = o.terms;
  const rl = rel(w, A.id, B.id);
  if (o.k === 'peace') {
    const war = warBetween(w, A.id, B.id);
    if (!war) return;
    const coin = t.coin ?? 0;
    const payer = coin >= 0 ? A : B;
    const paid = Math.min(payer.wealth, Math.abs(coin));
    payer.wealth -= paid;
    (payer === A ? B : A).wealth += paid;
    if (t.s !== undefined && w.setts[t.s].died < 0) {
      const town = w.setts[t.s];
      const gets = town.civ === A.id ? B : A;
      if (w.civs[town.civ].capital !== town.id) {
        transferSett(w, town, gets.id);
        town.conq = w.tick;
        town.stab = 45;
        ev(w, { k: 'cede', a: gets.id, b: gets === A ? B.id : A.id, s: town.id, x: war.name });
      }
    }
    ev(w, { k: 'treaty', a: A.id, b: B.id, x: 'peace', n: Math.round(paid) });
    endWar(w, war, 'stalemate');
    return;
  }
  if (o.k === 'marriage') {
    A.ruler.wed = B.id;
    B.ruler.wed = A.id;
    rl.op = Math.min(100, rl.op + 10);
    ev(w, { k: 'marriage', a: A.id, b: B.id, x: A.ruler.house, y: B.ruler.house });
    return;
  }
  const p: Pact = { id: w.pactN++, k: o.k, a: A.id, b: B.id, t: w.tick, until: t.years ? w.tick + t.years * Y : -1, terms: t };
  w.pacts.push(p);
  if (o.k === 'ally') {
    setState(w, rl, 'ally');
    rl.op = Math.max(rl.op, 30);
    ev(w, { k: 'ally', a: Math.min(A.id, B.id), b: Math.max(A.id, B.id) });
  } else {
    if (o.k === 'nap') rl.truce = Math.max(rl.truce, p.until);
    ev(w, { k: 'treaty', a: A.id, b: B.id, x: o.k, n: t.years ?? 0 });
  }
  rl.op = Math.min(100, rl.op + 6);
}

/** A player goes back on their word. Everyone who knows of it thinks less of them. */
export function breakPact(w: World, c: Civ, id: number): void {
  const p = w.pacts.find((x) => x.id === id && (x.a === c.id || x.b === c.id));
  if (!p) return;
  const other = w.civs[p.a === c.id ? p.b : p.a];
  w.pacts = w.pacts.filter((x) => x !== p);
  // Ending a gift or a payment you make is no betrayal; ending a sworn peace is.
  const grave = p.k === 'nap' || p.k === 'ally' || p.k === 'border';
  c.honor = Math.max(0, c.honor - (grave ? 25 : 10));
  const rl = rel(w, c.id, other.id);
  rl.grudge += grave ? 25 : 8;
  rl.op = Math.max(-100, rl.op - (grave ? 25 : 10));
  if (p.k === 'ally' && rl.st === 'ally') setState(w, rl, 'peace');
  if (p.k === 'nap' || p.k === 'ally') rl.truce = Math.min(rl.truce, w.tick + 2 * Y); // two years' warning, at least
  for (const id2 of tally.list[c.id] ?? []) w.setts[id2].stab = Math.max(5, w.setts[id2].stab - (grave ? 4 : 1));
  ev(w, { k: 'treaty_broken', a: c.id, b: other.id, x: p.k });
}

/** Yearly: answer overdue offers, end pacts that ran out or lost a party, mend good names. */
export function yearlyTreaties(w: World): void {
  for (const o of w.offers.slice()) {
    if (w.civs[o.from].died >= 0 || w.civs[o.to].died >= 0) w.offers = w.offers.filter((x) => x !== o);
    else if (o.due <= w.tick) settle(w, o, wouldAccept(w, o), false);
  }
  for (const p of w.pacts.slice()) {
    const A = w.civs[p.a];
    const B = w.civs[p.b];
    const dead = A.died >= 0 || B.died >= 0;
    const over = p.until >= 0 && p.until <= w.tick;
    const atWar = relOf(w, p.a, p.b)?.st === 'war';
    if (!dead && !over && !(atWar && p.k !== 'ally')) continue;
    w.pacts = w.pacts.filter((x) => x !== p);
    if (!dead) ev(w, { k: 'treaty_end', a: p.a, b: p.b, x: p.k });
    if (!dead && p.k === 'ally' && relOf(w, p.a, p.b)?.st === 'ally') setState(w, rel(w, p.a, p.b), 'peace');
  }
  for (const p of w.pacts) {
    if (p.k !== 'tribute') continue;
    const A = w.civs[p.a];
    const pay = Math.min(A.wealth, p.terms.coin ?? 0);
    A.wealth -= pay;
    w.civs[p.b].wealth += pay;
  }
  for (const c of w.civs) if (c.died < 0 && c.honor < HONOR_START) c.honor = Math.min(HONOR_START, c.honor + 1);
}

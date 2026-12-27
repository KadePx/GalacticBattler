// A test player in the shared world: with the same map, eyes and hands as somebody at a page, but nobody in front of
// it. They look at the wanted list and do the first thing on it that can be done.
import type { Commons, Order } from '../game/commons';
import { Courses } from '../game/course';
import type { More } from '../game/early';
import { Finder } from '../game/find';
import type { Link } from '../game/link';
import { Moves } from '../game/moves';
import { Places, streets } from '../game/place';
import { setWater } from '../game/terrain';
import { Mind } from '../game/think';
import type { Action } from '../game/world';

/** The map of a land for one more page: ground that is taken is marked on it, so nobody can share one. */
export const copyOf = (m: More): More => ({ ...m, busy: m.busy.slice() });
/** What people of ill will could order, nine at a time or more: take away what others built, found villages with silly names, lay roads to nowhere, agree with each other. */
export function harm(p: Player, mob: Player[], R: () => number): Order[] {
  const { world: w, hand } = p, { s, P } = w, all: Order[] = [], own = (by?: number) => mob.some((q) => q.link.me === by); for (const q of s.asks) all.push({ do: own(q.by) ? 'yes' : 'no', id: q.id }); for (const q of s.shops) if (!own(q.by) && R() < 0.5) all.push({ do: 'close', id: q.id! }); s.level.forEach((l, i) => { if (l && R() < 0.3) all.push({ do: 'shrink', i }); }); for (const j of s.jobs) if (!own(j.by)) all.push({ do: 'stop', id: j.id });
  for (let k = 0; k < 5; k++) { const a = Math.floor(R() * P), b = Math.floor(R() * P), q = a !== b && hand.dress({ do: 'road', to: 'track', n: a, steps: [{ a: { v: a }, b: { v: b }, km: 0, hard: 1, hills: 0 }] }, 'quick'); if (q) all.push(q as Order); } for (let n = 0; n < P; n++) if (!s.size[n] && R() < 0.1) { const q = hand.dress({ do: 'found', n }); if (q) all.push({ ...(q as Extract<Order, { do: 'found' }>), name: `Mobtown ${'abcdefghijklmnopqrstuvwxyz'[n % 26].repeat(3)}` }); } return all.map((a) => ({ a, k: a.do === 'yes' ? -1 : R() })).sort((x, y) => x.k - y.k).map((x) => x.a);
}
export class Player {
  world!: Commons; mind!: Mind; hand!: Moves;
  constructor(readonly link: Link, readonly name: string, private more: More) {}
  async come(tell?: (left: number) => void): Promise<void> {
    const b = await this.link.begin(tell), old = this.more.board; if (b.sites.length !== old.sites.length || b.places.length !== old.places.length || b.sites.some((q, i) => q.good !== old.sites[i].good || q.node !== old.sites[i].node)) throw new Error('This is another land'); this.more.board = b;
    const w = (this.world = this.link.world), ways = new Courses(w, this.more); setWater(this.more.water); this.hand = new Moves(w, new Places(this.more, w, (n) => streets(w, n)), ways, new Finder(w, this.more, ways)); this.mind = new Mind(w);
  }
  /** What one could do now, the most wanted first. */
  *ideas(): Generator<Order> {
    const can = this.mind.wants().filter((x) => x.offers.length && (x.sort === 'good' ? !x.coming.length || x.weight > 40 : !x.coming.length)); for (const x of can.slice(0, 5)) for (const o of x.offers) { const a = o.act.do === 'first' ? { do: 'pick' as const, id: o.act.id } : (this.hand.dress(o.act) as Exclude<Action, { do: 'first' }> | null); if (a) yield a; }
  }
  /** Does one thing. Gives what was ordered, and what spoke against it; null if there is nothing to do. */
  async act(): Promise<{ act: Order; no: string } | null> {
    if (!this.world.s.who[this.link.me]) { const act: Order = { do: 'join', name: this.name }; return { act, no: await this.link.order(act) }; } for (const act of this.ideas()) if (!this.world.why(this.link.me, act)) return { act, no: await this.link.order(act) }; return null;
  }
}

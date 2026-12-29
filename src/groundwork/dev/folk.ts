// People who share a land, without a keeper or pages between them: test players who drop in a few times a day, follow
// the wanted list for some minutes and leave. Days pass in no time, so other tests can begin where they left off.
import { HOME } from '../lands';
import { rng } from '../paper';
import { Commons, type Entry, type Order } from '../game/commons';
import { Courses } from '../game/course';
import type { More } from '../game/early';
import { Finder } from '../game/find';
import { Moves } from '../game/moves';
import { Places, streets } from '../game/place';
import { setWater } from '../game/terrain';
import { Mind, type Want } from '../game/think';
import type { Action } from '../game/world';

export interface Habits { people: number; visits: number; moves: number; days: number; seed: number }
export class Folk {
  readonly w: Commons; readonly mind: Mind; readonly list: Entry[] = []; private hand: Moves; private plan: number[][];
  /** Hears of an order before it is done, of what somebody did and why, and of what they were told they cannot do. */
  hears: (act: Order, seq: number) => void = () => undefined; did: (who: number, act: Order, x: Want) => void = () => undefined; refused: (no: string) => void = () => undefined;
  constructor(land: number, more: More, readonly life: Habits) {
    const { people, visits, days } = life, R = rng(life.seed * 31 + 5), w = (this.w = new Commons(more.board, undefined, HOME[land] ?? 0)); this.mind = new Mind(w); setWater(more.water); const ways = new Courses(w, more); this.hand = new Moves(w, new Places(more, w, (n) => streets(w, n)), ways, new Finder(w, more, ways));
    this.plan = Array.from({ length: people }, () => []); for (let d = 0; d < days; d++) for (const l of this.plan) for (let v = 0; v < visits; v++) l.push(Math.floor(d * 1440 + 420 + R() * 900)); for (const l of this.plan) l.sort((x, y) => x - y);
  }
  /** Gives an order, or says what speaks against it. */
  order(who: number, act: Order): string { const { w, list } = this, no = w.why(who, act); if (no) return no; const seq = list.length + 1; this.hears(act, seq); const e: Entry = { seq, tick: w.s.tick, who, act: JSON.parse(JSON.stringify(act)) as Order }; list.push(e); const bad = w.apply(e); if (bad) throw new Error(`why() allowed ${JSON.stringify(act)}, apply() did not: ${bad}`); return ''; }
  /** Everybody who is here right now does one thing. Gives how many of them found nothing to do. */
  turn(): number {
    const { w, life } = this; let none = 0; this.plan.forEach((l, i) => {
      const who = i + 1, at = l[0]; if (at === undefined || w.s.tick < at) return; if (w.s.tick >= at + life.moves) { l.shift(); return; } if (!w.s.who[who]) this.order(who, { do: 'join', name: `Player ${who}` }); else if (w.s.tick === at) this.order(who, { do: 'here' });
      const can = this.mind.wants().filter((x: Want) => x.offers.length && (x.sort === 'good' ? !x.coming.length || x.weight > 40 : !x.coming.length)); for (const x of can.slice(0, 5)) for (const o of x.offers) { const a = o.act.do === 'first' ? { do: 'pick' as const, id: o.act.id } : (this.hand.dress(o.act) as Exclude<Action, { do: 'first' }> | null); if (!a) continue; const no = this.order(who, a); if (!no) { this.did(who, a, x); return; } this.refused(no); } none++;
    }); return none;
  }
  /** Lets them live on until something has happened, or the days are over. */
  live(until: (w: Commons) => boolean): Commons { const { w } = this; while (!until(w) && w.s.tick < this.life.days * 1440) { w.pass(); w.news.length = 0; this.turn(); } return w; }
}

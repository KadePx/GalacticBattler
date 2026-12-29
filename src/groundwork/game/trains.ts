// The trains. One runs between any two places that goods travel between by rail, there with what goes there and back
// with what comes back; and one on every railway nobody sends goods over yet, for the people. There is only one track,
// so a train sets off when its whole way will be free: two never meet, and none runs into another.
import type { Herd } from '../gfx/props';
import type { Picture } from '../gfx/render';
import { copies } from '../gfx/shapes';
import { along, clamp, H, hypot, measure, spotOn, ss, W } from '../paper';
import type { Line, Pt } from '../types';
import { pad } from './furnish';
import { TINT } from './icons';
import { LIES } from './models';
import type { Stage } from './stage';
import { IDS, type Load, type World } from './world';

/** How fast a train gets, in cells a second, and how fast it gets there. How far its cars are apart, and how many it draws at most. */
const FAST = 8, PULL = 2, GAP = 1.16, MOST = 5;
/** Seconds: how long it stands before it leaves, before it goes back the other way at a junction, and after it has come. How long it takes to fold up. */
const LEAVES = 3.2, TURNS = 1.2, COMES = 3.4, FOLD = 0.9;
/** The track is given out in pieces this long. A train has all to itself from this far ahead of it to this far behind; more where lines meet. */
const BLOCK = 12, FREE = 3, MEET = 7, /** What lies this near to a stop belongs to it. */ SHORT = 6;
/** How long a train is kept that has nothing to carry any more, and how far back things are worked out when one comes to look. */
const KEEP = 200, BEFORE = 260;
const COACH = -2, EMPTY = -1, /** What engines and coaches are painted like. */ LIVERY = [['#2f938b', '#d9503f'], ['#d9503f', '#3c3350'], ['#3d4f86', '#d9503f'], ['#4f9152', '#c9443c'], ['#8a4a6b', '#e9b949']], COACHES = [['#d9533f', '#fff4e0'], ['#2f938b', '#fff4e0'], ['#e9b949', '#4a3f5e'], ['#5c8f4f', '#fff4e0'], ['#f3e6d2', '#c9443c']];

/** One stretch between two halts of the engine: at a junction where a line turns off the other way, a train runs past it and is pushed on from there. */
interface Leg { p: Line; /** Whether there is room for all of the train where it turns. */ room: boolean; use: { id: string; a: number; b: number }[] }
interface Pair { a: number; b: number; /** There and back. */ ways: [Leg[], Leg[]] | null; mark: string; goods: [Map<number, Load[]>, Map<number, Load[]>]; people: boolean; last: number; next: 0 | 1; trip: Trip | null }
interface Trip { pair: Pair; back: 0 | 1; legs: Leg[]; at: number; /** When each leg begins and ends, after it began. */ t: [number, number][]; long: number; cars: number[]; use: { id: string; a: number; b: number }[] }

/** How long it takes to get so far from standing to standing, and how far one is after so long. */
const lasts = (d: number): number => (d * PULL < FAST * FAST ? 2 * Math.sqrt(d / PULL) : d / FAST + FAST / PULL), gone = (d: number, t: number): number => { const all = lasts(d), up = Math.min(all / 2, FAST / PULL); return t <= 0 ? 0 : t >= all ? d : t < up ? (PULL * t * t) / 2 : t > all - up ? d - (PULL * (all - t) ** 2) / 2 : (PULL * up * up) / 2 + (t - up) * FAST; }, after = (d: number, s: number): number => { const all = lasts(d), up = Math.min(all / 2, FAST / PULL), k = (PULL * up * up) / 2; return s <= 0 ? 0 : s >= d ? all : s < k ? Math.sqrt((2 * s) / PULL) : s > d - k ? all - Math.sqrt((2 * (d - s)) / PULL) : up + (s - k) / FAST; };
/** Where the foremost car of n behind the first stands when it sets off, and how far it goes. */
const start = (n: number, big: number) => (n * GAP + 0.5) * big, path = (l: Leg, n: number, big = 1) => Math.max(0.1, l.p.total - 0.5 * big - start(n, big));

export class Trains {
  private engines: Herd; private coaches: Herd; private trucks: Herd; private vans: Herd; /** What lies on the open wagons, by the way it lies. */ private loads = new Map<string, Herd>(); private pairs = new Map<string, Pair>(); private then = NaN; private mark = ''; /** The lights of the engines, and how many of them are lit. */ private lights: number[] = []; private lit = 0; /** Where every engine is, on the map; from where to where it goes, for how long it has been on its way and will be, and what is in its wagons. */ readonly at: { x: number; y: number; a: number; b: number; now: number; left: number; cars: number[] }[] = [];
  constructor(private pic: Picture, private world: World, private stage: Stage) {
    const herd = (m: string, l: { w?: string; r?: string }[], n: number) => pic.props.tools.herd(m, pad(copies(l), n), pic.paints.body), goods = IDS.map((g) => ({ w: TINT[g] ?? '#c9a070', r: '#4a3f5e' })), paint = (l: string[][]) => l.map(([w, r]) => ({ w, r })); this.engines = herd('loco', paint(LIVERY), 50); this.coaches = herd('coach', paint(COACHES), 90); this.trucks = herd('truck', [{}], 200); this.vans = herd('van', goods, 90); for (const g of IDS) { const m = LIES[g]; if (m && !this.loads.has(m)) this.loads.set(m, herd(m, goods, 90)); }
  }

  // ---------- who runs where ----------
  private look(now: number): void {
    const { s, P } = this.world, had = new Set<string>(), used = new Set<number>(); for (const p of this.pairs.values()) for (const m of p.goods) m.clear();
    const ask = (at: number[], via: number[]): Pair => {
      const a = at[0], b = at[at.length - 1], turn = a > b, [A, V] = turn ? [[...at].reverse(), [...via].reverse()] : [at, via], key = `${A[0]} ${A[A.length - 1]}`; let q = this.pairs.get(key); if (!q) this.pairs.set(key, (q = { a: A[0], b: A[A.length - 1], ways: null, mark: '', goods: [new Map(), new Map()], people: false, last: now, next: 0, trip: null })); if (had.has(key)) return q; had.add(key); q.last = now;
      const mark = V.map((e) => `${s.edges[e].line}:${s.edges[e].s0.toFixed(2)}`).join(); if (mark !== q.mark) { const there = this.way(A, V), back = this.way([...A].reverse(), [...V].reverse()); q.mark = mark; q.ways = there && back ? [there, back] : null; } for (const e of V) used.add(e); return q;
    };
    for (const l of s.loads) for (let i = 0; i < l.via.length; i++) { if (l.via[i] < 0 || s.edges[l.via[i]].kind !== 'rail') continue; let j = i; while (j + 1 < l.via.length && l.via[j + 1] >= 0 && s.edges[l.via[j + 1]].kind === 'rail') j++; const q = ask(l.at.slice(i, j + 2), l.via.slice(i, j + 1)), m = q.goods[l.at[i] === q.a ? 0 : 1], c = m.get(l.g); q.people = false; if (c) c.push(l); else m.set(l.g, [l]); i = j; }
    // railways without goods: from one stop to the next
    s.edges.forEach((e, i) => { if (e.kind !== 'rail' || used.has(i)) return; const at = [e.a, e.b], via = [i]; for (const end of [0, 1]) for (let k = 0; k < 40; k++) { const v = end ? at[at.length - 1] : at[0]; if (v < P) break; const c = end ? via[via.length - 1] : via[0], n = this.on(v, c); if (n < 0) break; const o = s.edges[n].a === v ? s.edges[n].b : s.edges[n].a; if (at.includes(o)) break; if (end) { at.push(o); via.push(n); } else { at.unshift(o); via.unshift(n); } } if (at[0] < P && at[at.length - 1] < P) ask(at, via).people = true; });
    for (const [k, q] of this.pairs) if (!had.has(k) && (now - q.last > KEEP || q.people || !q.ways)) { if (!q.trip || q.trip.at > now) this.pairs.delete(k); }
  }
  /** Which way a line leads away from one of its ends. */
  private from(e: number, v: number): Pt { const q = this.world.s.edges[e], r = this.stage.ways.beds.get(q.line); if (!r) return [0, 0]; const k = Math.min(1.5, (q.s1 - q.s0) / 2), a = spotOn(r, q.a === v ? q.s0 : q.s1), b = spotOn(r, q.a === v ? q.s0 + k : q.s1 - k), l = hypot(b.x - a.x, b.y - a.y) || 1; return [(b.x - a.x) / l, (b.y - a.y) / l]; }
  /** The rails one gets to over a junction without turning round. */
  private on(v: number, c: number): number { const { s } = this.world, a = this.from(c, v); let best = -1, turn = 0.2; s.edges.forEach((e, i) => { if (i === c || e.kind !== 'rail' || (e.a !== v && e.b !== v)) return; const b = this.from(i, v), k = -(a[0] * b[0] + a[1] * b[1]) + (e.line === s.edges[c].line ? 0.5 : 0); if (k > turn) { turn = k; best = i; } }); return best; }

  /** The way a train takes, in legs, and what of the track it needs on each. */
  private way(at: number[], via: number[]): Leg[] | null {
    const { s, b, P } = this.world, { beds } = this.stage.ways, legs: Leg[] = []; let pts: [number, number, number][] = [], use: { id: string; a: number; b: number }[] = [], d = 0;
    const put = (q: [number, number, number]) => { const l = pts[pts.length - 1]; if (l) { const e = hypot(q[0] - l[0], q[1] - l[1]); if (e < 0.02) return; d += e; } pts.push(q); }, meets = (v: number) => use.push({ id: `n${v}`, a: d - MEET, b: d + MEET });
    /** Follows a line from one point of it to another. */
    const follow = (L: number, from: number, to: number) => { const r = beds.get(L)!, up = to > from, spot = (x: number) => { const q = spotOn(r, x); put([q.x, q.y, q.h]); }; let was = d, k = Math.floor(from / BLOCK), i = up ? 0 : r.length - 1; const cut = (n: number) => { if (n === k) return; use.push({ id: `${L} ${k}`, a: was - FREE, b: d + FREE }); was = d; k = n; }; spot(from); for (; up ? i < r.length : i >= 0; i += up ? 1 : -1) { if (up ? r.len[i] <= from + 0.02 : r.len[i] >= from - 0.02) continue; if (up ? r.len[i] >= to - 0.02 : r.len[i] <= to + 0.02) break; put([r[i][0], r[i][1], r.y[i]]); cut(Math.floor(r.len[i] / BLOCK)); } spot(to); use.push({ id: `${L} ${k}`, a: was - FREE, b: d + FREE }); };
    const close = (room: boolean) => { const p = measure(pts.map((q): Pt => [q[0], q[1]]) as Line); p.y = pts.map((q) => q[2]); legs.push({ p, room, use }); pts = []; use = []; d = 0; };
    /** The rails at a platform go on a little beyond it. dir: the way the train goes there. */
    const strip = (v: number, dir: Pt, ahead: number): void => { const h = v < P ? b.places[v].halt : undefined; if (!h) return; const k = (dir[0] * h.tx + dir[1] * h.ty < 0 ? -1 : 1) * 1.5 * ahead, q = pts.length ? pts[pts.length - 1][2] : NaN; pts.push([h.x + h.tx * k, h.y + h.ty * k, q]); if (pts.length > 1) d += 1.5; };
    for (let i = 0; i < via.length; i++) {
      const e = s.edges[via[i]], r = beds.get(e.line); if (!r || e.kind !== 'rail') return null; const up = e.a === at[i], from = up ? e.s0 : e.s1, to = up ? e.s1 : e.s0, dir = this.from(via[i], at[i]);
      if (!i) { strip(at[0], dir, -1); } meets(at[i]); follow(e.line, from, to); if (!i && pts.length > 1 && Number.isNaN(pts[0][2])) pts[0][2] = pts[1][2];
      const v = at[i + 1], a = this.from(via[i], v), go: Pt = [-a[0], -a[1]]; meets(v); if (i === via.length - 1) { strip(v, go, 1); close(true); break; }
      const c = this.from(via[i + 1], v); if (go[0] * c[0] + go[1] * c[1] > -0.2) continue; if (!legs.length && d < SHORT) { pts = []; use = []; d = 0; continue; } if (i === via.length - 2 && s.edges[via[i + 1]].s1 - s.edges[via[i + 1]].s0 < SHORT) { close(true); break; } // a stop right beside a junction: it does without the last little way
      // the next line turns off the other way: on past the junction, as far as the train is long, and then back
      const k = this.on(v, via[i]), long = start(MOST, 1) + 1.5; let beyond: [number, number, number][] = [], room = false;
      if (k >= 0) { const q = s.edges[k], far = Math.min(long, q.s1 - q.s0), n = pts.length; if (q.a === v) follow(q.line, q.s0, q.s0 + far); else follow(q.line, q.s1, q.s1 - far); beyond = pts.slice(n - 1); room = far >= long - 0.1; } else { const n = pts.length; strip(v, go, 1); beyond = pts.slice(n - 1); }
      const mine = use.filter((q) => q.b > d - long * 2).map((q) => q.id); close(room); beyond.reverse().forEach(put); for (const id of new Set(mine)) use.push({ id, a: -FREE, b: d + FREE });
    } return legs;
  }

  // ---------- when ----------
  /** Lets a train set off on its next trip, as soon after `from` as its whole way is free for it. */
  private plan(q: Pair, from: number): void {
    const { ways } = q; if (!ways) { q.trip = null; return; } const back = q.next, legs = ways[back], cars = this.cars(q, back), n = cars.length, t: [number, number][] = [], use: Trip['use'] = []; let c = 0;
    legs.forEach((l, k) => {
      const wait = k ? TURNS : LEAVES, d = path(l, n), h0 = start(n, 1), run = lasts(d), a = c, go = c + wait, end = go + run + (k === legs.length - 1 ? COMES : 0); t.push([go, go + run]); c = end;
      for (const u of l.use) { const x = u.a - h0, y = u.b + n * GAP - h0; use.push({ id: u.id, a: x <= 0 ? a : go + after(d, x), b: y >= d ? end + 0.6 : go + after(d, y) + 0.6 }); }
    });
    const mine = new Map<string, [number, number][]>(); for (const u of use) { const l = mine.get(u.id); if (l) l.push([u.a, u.b]); else mine.set(u.id, [[u.a, u.b]]); }
    const no: [number, number][] = []; for (const o of this.pairs.values()) if (o !== q && o.trip) for (const u of o.trip.use) for (const [a, b] of mine.get(u.id) ?? []) no.push([o.trip.at + u.a - b, o.trip.at + u.b - a]); no.sort((x, y) => x[0] - y[0]); let at = from; for (const [a, b] of no) { if (a >= at) break; at = Math.max(at, b); }
    q.trip = { pair: q, back, legs, at, t, long: c, cars, use }; q.next = back ? 0 : 1;
  }
  /** What is in the wagons: something of every kind of goods, more of what there is more of. */
  private cars(q: Pair, back: 0 | 1): number[] {
    if (q.people) return [COACH, COACH, COACH]; const l = Array.from(q.goods[back], ([g, m]) => ({ g, q: m.reduce((a, b) => a + b.out, 0), n: 1 })).sort((a, b) => b.q - a.q).slice(0, MOST); if (!l.length) return [EMPTY, EMPTY]; let all = l.length; const want = clamp(Math.round(1.6 + l.reduce((a, b) => a + b.q, 0) / 3), l.length, MOST); for (; all < want; all++) l.reduce((a, b) => (a.q / a.n >= b.q / b.n ? a : b)).n++; return l.flatMap((e) => Array.from({ length: e.n }, () => e.g));
  }
  private jig(q: Pair): number { const v = Math.sin(q.a * 12.9898 + q.b * 78.233) * 43758.5453; return v - Math.floor(v); }
  private run(now: number): void {
    const s = this.world.s, mark = `${Math.floor(s.hour * 2)} ${s.edges.length}`; if (!(now >= this.then && now - this.then < 40)) { this.pairs.clear(); this.look(now); for (const q of this.pairs.values()) this.plan(q, now - BEFORE + this.jig(q) * 30); } else if (mark !== this.mark) this.look(now); this.then = now; this.mark = mark;
    for (const q of this.pairs.values()) if (!q.trip) this.plan(q, now + 1); for (let k = 0; k < 900; k++) { let l: Trip | null = null; for (const q of this.pairs.values()) if (q.trip && q.trip.at + q.trip.long < now && (!l || q.trip.at + q.trip.long < l.at + l.long)) l = q.trip; if (!l) break; this.plan(l.pair, l.at + l.long + 4 + this.jig(l.pair) * 8); }
  }
  /** Lets the next train between two places come out `wait` seconds from now, or as soon after that as its way is free; one that comes sooner or is on its way already goes on. Gives from where to where it goes and how many seconds from now, less than 0 where it is on its way; or null if none runs there. */
  soon(a: number, b: number, wait = 0.5): { a: number; b: number; wait: number } | null {
    if (!(this.then >= 0)) return null; const key = `${Math.min(a, b)} ${Math.max(a, b)}`; if (!this.pairs.has(key)) this.look(this.then); const q = this.pairs.get(key); if (!q?.ways) return null; const had = q.trip;
    if (!had || had.at > this.then) { const { next } = q; q.next = a < b ? 0 : 1; this.plan(q, this.then + wait); if (had && (!q.trip || (q.trip.at > had.at && q.trip.at > this.then + wait + 1.5))) { q.trip = had; q.next = next; } } const t = q.trip; return t && { a: t.back ? q.b : q.a, b: t.back ? q.a : q.b, wait: t.at - this.then };
  }
  /** From where to where a train goes that one could go along with: one that leaves in a moment or has only just set off, rather a long way than a short one, and rather loaded than empty. */
  next(): [from: number, to: number] | null {
    let best: Pair | null = null, least = 1e9; for (const q of this.pairs.values()) { if (!q.trip) continue; const { at, long, cars } = q.trip, on = this.then - at, w = (on < 0 ? Math.max(3, -on) : on < long * 0.2 ? 4 : 60) - Math.min(long, 45) * 0.15 + (cars[0] === EMPTY ? 4 : 0); if (w < least) { least = w; best = q; } }
    return best && (best.trip!.back ? [best.b, best.a] : [best.a, best.b]);
  }

  // ---------- on the rails ----------
  /** t: seconds on the clock the trains go by. seen: hears where every wagon is that carries something. */
  draw(t: number, d: number, seen: { l: Load; x: number; y: number }[]): void {
    this.run(t); this.at.length = 0; const { props, paints } = this.pic, { tools } = props, big = paints.plain.uHouse.value.x, near = 1 - ss(330, 620, d), smoke = near * big, dark = this.pic.U.uNight.value > 0.1; let lit = 0;
    for (const { trip } of this.pairs.values()) {
      if (!trip || t < trip.at || t > trip.at + trip.long) continue; const n = trip.cars.length, { legs } = trip, now = t - trip.at;
      /** Where the engine and the wagons are after so long: on which leg, and how far along it the foremost of them is. */
      const place = (q: number): [number, number] => { let k = 0; while (k < legs.length - 1 && q > trip.t[k][1] + TURNS / 2) k++; const h0 = start(n, big), all = path(legs[k], n, big), one = path(legs[k], n); return [k, h0 + (all * gone(one, q - trip.t[k][0])) / one]; }, car = (k: number, h: number, c: number) => h - (k % 2 ? n - c : c) * GAP * big;
      const [k, h] = place(now), leg = legs[k], turned = k % 2, tight = !leg.room && k < legs.length - 1 ? ss(0, 1, (trip.t[k][1] + 0.5 - now) / 0.5) : k && !legs[k - 1].room ? ss(0, 1, (now - trip.t[k][0] + 0.5) / 0.5) : 1;
      for (let c = 0; c <= n; c++) {
        const s = car(k, h, c); if (s < 0.1 || s > leg.p.total) continue; const up = ss(0, 1, (now - c * 0.16) / FOLD) * ss(0, 1, (trip.long - now - (n - c) * 0.1) / FOLD) * tight; if (up < 0.02) continue; const [x, y, z, a, tilt] = tools.seat(leg.p, s, 0.36 * big), g = c ? trip.cars[c - 1] : EMPTY;
        const put = (o: Herd, i: number) => o.put(i, x, y + 0.03, z, turned ? a + Math.PI : a, 1, up, turned ? -tilt : tilt), lies = c && g >= 0 ? this.loads.get(LIES[IDS[g]]) : undefined; if (!c) put(this.engines, (trip.pair.a * 3 + trip.pair.b) % LIVERY.length); else if (g === COACH) put(this.coaches, (trip.pair.a + trip.pair.b * 2) % COACHES.length); else if (g >= 0 && !lies) put(this.vans, g); else { put(this.trucks, 0); if (lies) put(lies, g); } if (!c && dark && up > 0.5) { const e = (turned ? -0.62 : 0.62) * big; if (lit >= this.lights.length) this.lights.push(this.stage.flock.light(0, 0, 0, 0, 0, 0)); this.stage.flock.carry(this.lights[lit++], x + Math.cos(a) * e, y / this.pic.U.uVy.value, z - Math.sin(a) * e, 0.42 * big, 1.5 * big); } if (!c) this.at.push({ x: x + W / 2 - 0.5, y: z + H / 2 - 0.5, a: trip.back ? trip.pair.b : trip.pair.a, b: trip.back ? trip.pair.a : trip.pair.b, now, left: trip.long - now, cars: trip.cars }); if (g >= 0) { const l = trip.pair.goods[trip.back].get(g); if (l) seen.push({ l: l[c % l.length], x: x + W / 2 - 0.5, y: z + H / 2 - 0.5 }); }
      }
      // each puff stays where the engine was when it left the chimney
      const on = ss(FOLD, FOLD * 2, now) * ss(FOLD, FOLD * 2, trip.long - now) * smoke; if (on > 0.004) for (let i = 0; i < 9; i++) { const g = (t * 0.42 + i / 9) % 1, [m, q] = place(Math.max(0, now - g / 0.42)), [x, y, z] = along(legs[m].p, car(m, q, 0) + (m % 2 ? -0.38 : 0.38) * big); tools.puff(x + g * 0.5 * big, y * this.pic.U.uVy.value + (0.75 + g * 1.7) * big, z - g * 0.3 * big, on * (0.12 + g * 0.42) * (1 - ss(0.55, 1, g))); }
    } for (let i = lit; i < this.lit; i++) this.stage.flock.carry(this.lights[i], 0, 0, 0, 0, 0); this.lit = lit; for (const o of [this.engines, this.coaches, this.trucks, this.vans, ...this.loads.values()]) o.done();
  }
}

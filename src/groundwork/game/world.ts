// The world as it runs: goods are dug, made and carried, villages live and grow, crews build. Nothing in here
// knows about the page; the player's hand and the test player in dev/play.ts use the same moves.
// Time is counted in hours of the big clock: ten of them are a year.
import { clamp } from '../paper';
import type { Pt } from '../types';
import { carry, LAYERS } from './carry';
import type { Board } from './net';
import { BOOSTS, BUILD, builtAs, BYHAND, CIVIC, DRIVES, FIRE, GOODS, GROWTH, HEALTH, INVENT, LEAST, LIGHT, NEEDS, NEWCOMERS, RATE, ROOM, SCHOOLED, SIZES, SMOKE, SOFAR, SPOIL, WAYS, WEAR, WORKS, type Build, type Civic, type Need, type Parts, type Works } from './rules';

export const IDS = [...Object.keys(GOODS).filter((g) => GOODS[g].age === 1), ...SOFAR.goods], G = IDS.length;
/** The number of a good; undefined for goods of later ages. */
export const GI: Record<string, number> = Object.fromEntries(IDS.map((g, i) => [g, i]));
export const MAKERS = WORKS.filter((w) => w.age === 1 || SOFAR.works.includes(w.id)), IDEAS = INVENT.filter((v) => v.age === 1 || SOFAR.inventions.includes(v.id)), works = (id: string): Works => MAKERS.find((w) => w.id === id)!, plan = (id: string): Build => BUILD.find((b) => b.id === id)!;
/** The goods that will do for one part: "fire" is coal or timber, and some parts name two or three. */
export const opts = (k: string): string[] => (k === FIRE ? ['coal', 'timber'] : k.split('|')).filter((g) => g in GI);
/** Outputs somebody has to want; the others never hold a works up. */
export const mains = (w: Works): string[] => Object.keys(w.out).filter((k) => !(w.by ?? []).includes(k));
const wear = (g: number): number => WEAR[GOODS[IDS[g]].w] * (GOODS[IDS[g]].fresh ? SPOIL : 1), bulk = (g: number): number => ROOM[GOODS[IDS[g]].w];

export type Way = 'track' | 'road' | 'rail'; export type Kind = 'none' | Way;
/** One stretch of way between two ends. It lies on a line, from s0 to s1 along it. */
export interface Edge { a: number; b: number; km: number; hard: number; hills: number; kind: Kind; busy: boolean; /** A road that has been made wider: twice as much fits on it. */ wide?: boolean; line: number; s0: number; s1: number; /** Room for this much more right now, from a to b and from b to a. */ left: number; back: number; /** Loads an hour, lately, the ones that suffer most on the way counting most. */ flow: number; /** What it carried lately in an hour, each way, as a part of its room. */ go: number; come: number }
export interface Shop { /** The number of the job that built it. */ id: number; /** Who began that job, in the shared world. */ by?: number; w: string; n: number; /** How much of the time it runs, what it lacks, and how often its store is full. */ util: number; lack: string; full: number; born: number; x: number; y: number; th: number; /** An old works that a steam engine turns now. */ steam?: true; /** The first engine works of the land. Its people came with it, it belongs to nobody, and it stays. */ first?: true }
/** Goods on their way. at: the ends it passes, via: the stretches between them (below zero: by sea), leg and f: how far it is. */
export interface Load { g: number; out: number; amt: number; at: number[]; via: number[]; leg: number; f: number }
export interface Part { k: string; need: number; got: number }
/** water, sewers, gas, school: what a town has to build before it can become a city. */
export type What = 'well' | 'site' | 'works' | 'store' | 'harbour' | 'found' | 'road' | 'invent' | 'big' | 'steam' | 'pump' | 'cranes' | 'water' | 'sewers' | 'gas' | 'school';
export interface Job {
  id: number; what: What; name: string; /** Where its goods go. */ n: number; h: number; did: number; parts: Part[]; first: boolean; born: number; /** At least this many hours, however many crews. */ least: number;
  /** Crews there now, what they make by hand because it is missing, and what it waits for. */ crews: number; hand: string; waits: string;
  /** Which site, works, invention or place it is about; for a steam engine the number of the works that gets it; for a waterworks 1 if the water comes from the hills by itself. */ i: number; w: string; edges: number[]; to: Kind; wide?: boolean; x: number; y: number; th: number;
  /** In the shared world: who began it, and whose crews are at it: how many now, and the hours they have put in. */ by?: number; team?: [who: number, now: number, hours: number][];
  /** The track settlers will lay to their first field or pit, and the numbers its lines will get. */ then?: Step[]; keep?: number[];
}
export interface Grow { to: number; got: Parts; did: number }
/** Something that was built. In the shared world it also says what it was, who began it, who helped most, and which lines a way took. */
export interface Built { hour: number; name: string; n: number; id?: number; what?: What; i?: number; w?: string; by?: number; help?: number[]; lines?: number[] }
/** What a job can do right now: how much of its goods is there, what is missing, how much can be done, how fast a crew is, and how many find work. */
export interface Turn { share: number; lack: string; left: number; kit: number; cold: boolean; fit: number }
export interface State {
  v: number; land: number; hour: number; home: number; next: number;
  ends: Pt[]; edges: Edge[]; /** Lines the player laid; the land's own come before them. rail: a railway. */ lines: { pts: Pt[]; at: number; rail?: true }[];
  stock: number[]; size: number[]; well: number[]; store: number[]; port: number[]; happy: number[]; tarred: number[]; dock: number[]; dockFlow: number[]; grow: (Grow | null)[];
  level: number[]; /** The hour a field or pit last got bigger. */ since: number[]; coming: number[]; door: number[]; pile: number[]; full: number[];
  shops: Shop[]; jobs: Job[]; loads: Load[]; inv: string[]; fed: Record<string, number>; made: number[]; pace: number[]; wait: number[]; waitAt: number[]; done: number; built: Built[];
  /** Buildings that are not works: where they stand. */ stands: { what: What; n: number; x: number; y: number; th: number }[];
  /** Fields and pits where a steam pump runs, and the hour the first train went from one place to another. */ pump: number[]; train: number;
  /** What every place has built for everybody, all in one number: see CIVIC. */ civic: number[]; /** Towns that have become cities, in their order, and the hour each did. */ cities: { n: number; hour: number }[];
}
/** An end of a new way: something that is there, or a point on a line where it joins. */
export type End = { v: number } | { line: number; s: number } | { site: number } | { x: number; y: number };
export type Step = { line: number; s0: number; s1: number } | { a: End; b: End; km: number; hard: number; hills: number; bridges?: number; pts?: Pt[] };
export type Action =
  | { do: 'well' | 'harbour' | /** Steam cranes for a harbour that is there. */ 'cranes'; n: number } | { do: 'site'; i: number; steps?: Step[] } | { do: 'works'; w: string; n: number; x?: number; y?: number; th?: number }
  | { do: 'store' | 'big'; n: number; x?: number; y?: number; th?: number } | { do: 'found'; n: number; /** What the settlers will dig or grow first, and the track they will lay to it. */ good?: string; steps?: Step[]; then?: Step[]; /** What it is to be called, in the shared world. */ name?: string } | { do: 'road'; to: Way; steps: Step[]; n?: number; /** Roads that are there become wider. */ wide?: boolean } | { do: 'invent'; id: string; n: number } | { do: 'first'; id: number } | /** A steam engine for the works with this number. */ { do: 'steam'; id: number } | /** A steam pump for a mine. */ { do: 'pump'; i: number }
  | /** hill: the water comes from a spring in the hills, by an aqueduct whose course the land gives. */ { do: 'water'; n: number; hill?: true; x?: number; y?: number; th?: number } | { do: 'sewers'; n: number } | { do: 'gas' | 'school'; n: number; x?: number; y?: number; th?: number };
/** What something would take. why: the reason it cannot be done now. */
export interface Quote { what: What; name: string; n: number; h: number; least: number; parts: Parts; most: number; why: string; /** km: what has to be laid. all: how long the whole way is, with what is there. */ km?: number; all?: number }
export type News = { t: 'done'; job: Job } | { t: 'grown'; n: number; size: number } | { t: 'end' } | /** The first train of the land goes from a to b. */ { t: 'train'; a: number; b: number };

/** What one hears of things that belong to the second age. */
const SOON = 'The first engine works has to stand first';
/** What may be missing of a good without anybody waiting for it. */
const CRUMB = 0.12;
/** So much of a good has to arrive at a works that will make more of it, or it does not get the first of it. */
const SEED = 0.4;
/** A cartful. No building site asks for less while something is scarce, or the last load of twenty would come in crumbs, for days. */
const CART = 1.5;
/** What is left of 1 after a slice, for things that fade by a tenth, a twentieth and so on in an hour. Written out, because browsers do not agree on the last digit of a power, and in the shared world everybody has to get the same. */
const L90 = 0.9895192582062144, L95 = 0.9948838031081763, L96 = 0.9959261213978506, L97 = 0.9969587133618938;
/** A half to the power of x, made of plain sums for the same reason. */
const HALF = Array.from({ length: 64 }, () => 1), TERM = [1]; for (let i = 1; i < 64; i++) HALF[i] = HALF[i - 1] / 2; for (let i = 1; i < 18; i++) TERM[i] = (TERM[i - 1] * -0.6931471805599453) / i;
export function half(x: number): number { const n = Math.floor(x); if (n > 60) return 0; const f = x - n; let s = 0; for (let i = 17; i >= 0; i--) s = s * f + TERM[i]; return s * HALF[n]; }
export const SLICE = 0.1, OLD = 1e6, SPEED = { track: 36, road: 60, sail: 75, rail: 150 };
const CRAFT: [string, number][] = [['planks', 0.35], ['stone', 0.4], ['tools', 0.07], ['bricks', 0.12], ['woollens', 0.05], ['saltfish', 0.15], ['tar', 0.02], ['leather', 0.03]];
const START: [string, number][] = [['planks', 30], ['stone', 30], ['tools', 8], ['saltfish', 12], ['bricks', 10], ['tar', 3]];
/** Crews a place sends out, by its size. */
export const POOL = [0, 0.3, 0.6, 1, 2];
/** Hands the first engine works brings along, engines that stand ready in it on its first day, how much more a pumped mine gives, and what a bridge of a railway takes. */
export const BROUGHT = 3, FIRST = 2, PUMPED = 0.5; const SPAN: Parts = { stone: 8, iron: 5 };
/** Mines run full of water, and a steam pump keeps them dry. */
export const deep = (good: string): boolean => GOODS[good].raw === 'dug' && GOODS[good].fam === 'metal';
export const ROMAN = SIZES.map((s) => s.name), /** Loads an hour that come in, and as many that go out: no landing, a landing, a harbour, one with steam cranes. */ DOCK = [0, 24, WAYS.sail.room, WAYS.sail.room * 3];

export class World {
  readonly b: Board; s: State; readonly P: number;
  /** Whether other people build here too: see commons.ts. */
  readonly many: boolean = false;
  /** The board's own lines come first; the player's start here. */
  readonly L0: number;
  /** Distance in halvings of what sets out, hours on the way, and the stretch one arrives by; from every place to every end. */
  D = new Float64Array(0); T = new Float64Array(0); VIA = new Int32Array(0); V = 0;
  /** The best share of each good that would arrive at a place, how long that takes, and where it comes from. */
  reach: Float64Array; lead: Float64Array; from: Int32Array;
  /** Who makes what where, and what is on its way. */
  /** Pairs of places between which nobody has found a way for rails, and places with no room for another building, with the hour when that came out. Only this page knows; the rules never ask. */ readonly barred = new Map<string, number>();
  makes: Uint8Array; onWay: Float64Array;
  /** What the works and houses of a place leave in its store, because a works that will make more of the same still waits for it. */
  private leave: Float64Array;
  news: News[] = []; stale = true; /** Hours that have passed since the last slice: what moves is drawn that much further on. */ rest = 0; protected turn = 0;

  constructor(b: Board, saved?: State, home = 0) {
    this.b = b; const P = (this.P = b.places.length), n = P * G; this.L0 = 1 + Math.max(0, ...b.old.map((o) => o.line)); this.reach = new Float64Array(n); this.lead = new Float64Array(n); this.from = new Int32Array(n).fill(-1); this.makes = new Uint8Array(n); this.onWay = new Float64Array(n); this.leave = new Float64Array(n);
    this.s = saved ? carry(saved, b, G) : World.fresh(b, home); for (const q of this.s.shops) q.id ??= this.s.next++; this.count(); this.refresh(); this.chart(); this.look();
  }
  /** Adds up what is on its way to whom. */
  protected count(): void { this.onWay.fill(0); for (const l of this.s.loads) this.onWay[l.at[l.at.length - 1] * G + l.g] += l.amt; }
  static fresh(b: Board, home: number): State {
    const P = b.places.length, S = b.sites.length, zero = (n: number) => Array.from({ length: n }, () => 0), stock = zero(P * G); b.places.forEach((p, n) => { if (p.town >= 0) for (const [g, q] of START) stock[n * G + GI[g]] = q; });
    return { v: LAYERS, land: b.land, hour: 0, home, next: 1, ends: [...b.places.map((p): Pt => [p.x, p.y]), ...b.cross.map((c): Pt => [c.x, c.y])], edges: b.old.map((o) => ({ ...o, kind: 'track' as Kind, busy: false, left: 0, back: 0, flow: 0, go: 0, come: 0 })), lines: [],
      stock, size: b.places.map((p) => (p.town >= 0 ? 1 : 0)), well: zero(P), store: zero(P), port: b.places.map((p) => (p.coast && p.town >= 0 ? 1 : 0)), happy: zero(P).map(() => 1), tarred: zero(P), dock: zero(P), dockFlow: zero(P), grow: zero(P).map(() => null),
      level: zero(S), since: zero(S), coming: zero(S), door: zero(S).map(() => -1), pile: zero(S), full: zero(S), shops: [], jobs: [], loads: [], inv: [], fed: {}, made: zero(G), pace: zero(G), wait: zero(G), waitAt: zero(G).map(() => -1), done: 0, built: [], stands: [], pump: zero(S), train: 0, civic: zero(P), cities: [] };
  }

  // ---------- small questions ----------
  at(n: number, g: string): number { return this.s.stock[n * G + GI[g]]; }
  has(id: string): boolean { return this.s.inv.includes(id); }
  /** The age the land is in: the first one ends when the first engine works stands. */
  get age(): number { return this.s.done ? 2 : 1; }
  year(h = this.s.hour): number { return Math.floor(1800 + h / 10); }
  /** Whether a town has built something for everybody. */
  civic(n: number, what: Civic): boolean { return (this.s.civic[n] & CIVIC[what]) > 0; }
  /** Whether a town has street lamps: from a gasworks, or because coke ovens stand there. And whether they burn right now. */
  gas(n: number): boolean { return this.civic(n, 'gas') || this.s.shops.some((q) => q.n === n && q.w === 'cokeovens'); }
  lit(n: number): boolean { return (this.civic(n, 'gas') && this.civic(n, 'lit')) || this.s.shops.some((q) => q.n === n && q.w === 'cokeovens' && q.util > 0.1); }
  /** What comes out of a works. In the first age nobody has a use for tallow yet. */
  gives(w: Works): string[] { return Object.keys(w.out).filter((k) => k in GI && GOODS[k].age <= this.age); }
  /** Hands of a place: how many it has, and how many are taken. A well keeps one more on their feet, water from the tap and sewers a few more each. */
  hands(n: number): number { const z = this.s.size[n]; return z ? SIZES[z - 1].hands + this.s.well[n] + (this.civic(n, 'water') ? HEALTH : 0) + (this.civic(n, 'sewers') ? HEALTH : 0) + (this.s.shops.some((q) => q.first && q.n === n) ? BROUGHT : 0) : 0; }
  used(n: number): number { const { shops, jobs, level, coming } = this.s; let u = 0; for (const q of shops) if (q.n === n) u += works(q.w).hands; for (const j of jobs) if (j.what === 'works' && j.n === n) u += works(j.w).hands; this.b.sites.forEach((q, i) => { if (q.node === n) u += level[i] + coming[i]; }); return u; }
  free(n: number): number { return this.hands(n) - this.used(n); }
  /** Who stands idle at a place because the store is full, the laziest first: a works or a site. */
  lazy(n: number): { shop: Shop | null; i: number; hands: number; full: number }[] { const { s } = this, l: { shop: Shop | null; i: number; hands: number; full: number }[] = []; for (const q of s.shops) if (q.n === n && q.full > 0.6 && s.hour - q.born > 30 && !q.first && !this.only(q)) l.push({ shop: q, i: -1, hands: works(q.w).hands, full: q.full }); this.b.sites.forEach((q, i) => { if (q.node === n && s.level[i] > 0 && s.full[i] > 0.6) for (let k = 0; k < s.level[i]; k++) l.push({ shop: null, i, hands: 1, full: s.full[i] - k * 0.01 }); }); return l.sort((a, b) => b.full - a.full); }
  spare(n: number): number { return this.free(n) + this.lazy(n).reduce((t, l) => t + l.hands, 0); }
  private clear(n: number, hands: number): void { for (const l of this.lazy(n)) { if (this.free(n) >= hands) return; if (l.shop) this.close(l.shop); else this.shrink(l.i); } }
  wheels(n: number): number { const { shops, jobs } = this.s; return this.b.places[n].wheels - shops.filter((q) => q.n === n && works(q.w).drive === 'wheel' && !q.steam).length - jobs.filter((j) => j.what === 'works' && j.n === n && works(j.w).drive === 'wheel').length; }
  smoke(n: number): number { return this.s.shops.filter((q) => q.n === n && works(q.w).smoke).length; }
  /** How many of them its people do not mind: water from the tap and sewers make up for one more each. */
  bears(n: number): number { return SMOKE.fine + (this.civic(n, 'water') ? 1 : 0) + (this.civic(n, 'sewers') ? 1 : 0); }
  /** Every city lets one more crew be called up. */
  crews(): number { let q = 0, c = 12; for (const z of this.s.size) { q += POOL[z]; if (z > 3) c++; } return Math.min(c, Math.floor(3 + q + 1e-6)); }
  busy(): number { return this.s.jobs.reduce((n, j) => n + j.crews, 0); }
  /** What has to happen before anybody can build a works, or a kind of way; nothing if it can be built now. */
  bars(name: string, age: number): string { const v = IDEAS.find((x) => x.opens.includes(name)); return age > this.age ? SOON : v && !this.has(v.id) ? `${v.name} must be invented first` : ''; }
  open(w: Works): boolean { return !this.bars(w.name, w.age); }
  /** How fast a works runs: twice as fast on steam. */
  fast(q: { w: string; steam?: true }): number { return works(q.w).drive === 'steam' || q.steam ? DRIVES.steam : 1; }
  /** Loads an hour of one field, pit or boat here. */
  rate(i: number): number { const q = this.b.sites[i], g = GOODS[q.good]; return g.rate! * (g.poor?.[this.b.places[q.node].kind] ?? 1) * (this.s.pump[i] ? 1 + PUMPED : 1); }
  /** What blasting, tar or crop rotation add. */
  boost(g: string): number { let m = this.has('fourfield') && ['grain', 'wool', 'cattle'].includes(g) ? 1.5 : 1; for (const b of BOOSTS) if (b.gain && b.age === 1 && b.on.includes(g) && this.s.hour - (this.s.fed[b.id] ?? -99) < 30) m += b.gain; return m; }
  someone(g: number): boolean { for (let n = 0; n < this.P; n++) if (this.makes[n * G + g]) return true; return false; }
  /** How much of a load arrives after a way of d halvings. */
  share(d: number, g: number): number { return LEAST + (1 - LEAST) * half(d * wear(g)); }
  /** How much of a load of g sent from a place arrives at an end; 0 where there is no way. */
  arrives(n: number, v: number, g: number): number { const d = v < this.V ? this.D[n * this.V + v] : 99; return d > 90 ? 0 : this.share(d, g); }
  /** How much fits on a stretch, in loads an hour each way. */
  room(e: Edge): number { return e.kind === 'none' ? 0 : WAYS[e.kind].room * (e.wide ? 2 : 1); }
  length(e: Pick<Edge, 'km' | 'hard'>, kind: Way): number { return (e.km * Math.sqrt(e.hard)) / WAYS[kind].half; }

  // ---------- ways ----------
  /** How well the ships of a place are tarred, from 0 to 1. */
  protected slick(n: number): number { return this.s.tarred[n]; }
  /** The nearest way from every place to everywhere. */
  chart(): void {
    const { s, P, b } = this, V = (this.V = s.ends.length), n = P * V; if (this.D.length !== n) { this.D = new Float64Array(n); this.T = new Float64Array(n); this.VIA = new Int32Array(n); } this.stale = false; const { D, T, VIA } = this, adj: [to: number, d: number, t: number, id: number][][] = s.ends.map(() => []);
    s.edges.forEach((e, i) => { if (e.kind === 'none') return; const d = this.length(e, e.kind), t = (e.km * Math.sqrt(e.hard)) / SPEED[e.kind]; adj[e.a].push([e.b, d, t, i]); adj[e.b].push([e.a, d, t, i]); });
    b.sea.forEach((l, i) => { if (!s.port[l.a] || !s.port[l.b]) return; const d = l.km / (WAYS.sail.half * (1 + 0.4 * Math.min(this.slick(l.a), this.slick(l.b)))) + 0.05, t = l.km / SPEED.sail + 0.15; adj[l.a].push([l.b, d, t, -1 - i]); adj[l.b].push([l.a, d, t, -1 - i]); });
    D.fill(99); T.fill(99); VIA.fill(OLD); const done = new Uint8Array(V); for (let a = 0; a < P; a++) { if (!s.size[a]) continue; done.fill(0); const o = a * V; D[o + a] = T[o + a] = 0; for (;;) { let c = -1, m = 98; for (let i = 0; i < V; i++) if (!done[i] && D[o + i] < m) { m = D[o + i]; c = i; } if (c < 0) break; done[c] = 1; for (const [to, d, t, id] of adj[c]) if (m + d < D[o + to] - 1e-9) { D[o + to] = m + d; T[o + to] = T[o + c] + t; VIA[o + to] = id; } } }
  }
  /** The way from a place to an end: the ends it passes and the stretches between. Null if none leads there, or if the end is so new that no way to it has been worked out yet. */
  path(n: number, v: number): { at: number[]; via: number[] } | null { const at = [v], via: number[] = [], o = n * this.V; let c = v; for (let k = 0; c !== n; k++) { if (c >= this.V) return null; const e = this.VIA[o + c]; if (e === OLD || k > 400) return null; const q = e >= 0 ? this.s.edges[e] : this.b.sea[-1 - e]; c = q.a === c ? q.b : q.a; at.unshift(c); via.unshift(e); } return { at, via }; }
  look(): void {
    const { s, P, V, D, T, reach, lead, from, makes } = this; reach.fill(0); from.fill(-1);
    for (let g = 0; g < G; g++) for (let a = 0; a < P; a++) { if (!s.size[a] || (s.stock[a * G + g] < 1.5 && !makes[a * G + g])) continue; for (let t = 0; t < P; t++) { const d = D[a * V + t]; if (d > 90) continue; const m = this.share(d, g), j = t * G + g; if (m > reach[j]) { reach[j] = m; lead[j] = T[a * V + t]; from[j] = a; } } }
  }
  refresh(): void { const { s, makes } = this; makes.fill(0); for (const q of s.shops) for (const k of this.gives(works(q.w))) makes[q.n * G + GI[k]] = 1; this.b.sites.forEach((q, i) => { if (s.level[i]) makes[q.node * G + GI[q.good]] = 1; }); }
  /** Goods leave a. Gives how much of amt found room on the way. keep: the part of the room of every stretch and harbour that is left for others. spare: what else is left for them, on every stretch, there and back, and in every harbour. */
  private send(at: number[], via: number[], g: number, amt: number, share: number, keep = 0, spare?: { go: number[]; come: number[]; dock: number[] }): number {
    const { s, b } = this, r = bulk(g), on = via.map((e, i) => e >= 0 && s.edges[e].a === at[i]); let can = amt * r; via.forEach((e, i) => { if (e >= 0) can = Math.min(can, (on[i] ? s.edges[e].left : s.edges[e].back) - keep * this.room(s.edges[e]) - (spare ? (on[i] ? spare.go : spare.come)[e] : 0)); else for (const n of [b.sea[-1 - e].a, b.sea[-1 - e].b]) can = Math.min(can, s.dock[n] - keep * DOCK[s.port[n]] - (spare?.dock[n] ?? 0)); }); if (can < 0.02) return 0;
    via.forEach((e, i) => { if (e >= 0) { const q = s.edges[e], part = (can / this.room(q)) * 0.04; if (on[i]) { q.left -= can; q.go += part; } else { q.back -= can; q.come += part; } q.flow += (can / r) * 0.04 * wear(g); } else { const l = b.sea[-1 - e]; s.dock[l.a] -= can; s.dock[l.b] -= can; s.dockFlow[l.a] += can * 0.04; s.dockFlow[l.b] += can * 0.04; } });
    const out = can / r; s.loads.push({ g, out, amt: out * share, at, via, leg: 0, f: 0 }); this.onWay[at[at.length - 1] * G + g] += out * share; return out;
  }

  // ---------- the hours pass ----------
  step(hours: number): void { for (this.rest += hours; this.rest >= SLICE - 1e-9; this.rest -= SLICE) this.slice(SLICE); }
  private slice(dt: number): void {
    const { s } = this; s.hour = Math.round((s.hour + dt) * 1e4) / 1e4; if (this.stale) { this.refresh(); this.chart(); this.look(); }
    this.rooms(dt); this.dig(dt); this.make(dt); this.carry(dt); if (++this.turn % 5 === 0) { this.look(); this.handOut(); } this.live(dt); this.build(dt);
  }
  protected rooms(dt: number): void {
    const { s } = this, k = L96; for (const e of s.edges) { if (e.kind === 'none') continue; const r = this.room(e); e.left = Math.min(r, e.left + r * dt); e.back = Math.min(r, e.back + r * dt); e.flow *= k; e.go *= k; e.come *= k; } for (let n = 0; n < this.P; n++) { const r = DOCK[s.port[n]]; s.dock[n] = Math.min(r, s.dock[n] + r * dt); s.dockFlow[n] *= k; }
    for (let g = 0; g < G; g++) { s.wait[g] *= L97; s.pace[g] *= L90; }
  }
  private yield(g: number, q: number): void { this.s.made[g] += q; this.s.pace[g] += q * 0.1; }
  /** Old crafts of the villages, then fields, pits and boats: what they give goes to their village by cart. */
  protected dig(dt: number): void {
    const { s, b } = this; b.places.forEach((p, n) => { if (p.town < 0) return; for (const [g, q] of CRAFT) { const k = n * G + GI[g]; if (s.stock[k] < 40) s.stock[k] += (g === 'tar' && p.kind === 'cold' ? 0.05 : q) * dt; } });
    const out: [wait: number, site: number][] = []; b.sites.forEach((q, i) => { if (!s.level[i]) return; const g = GI[q.good], n = q.node, k = n * G + g, r = this.rate(i) * s.level[i], top = (50 + 14 * r) * (s.store[n] ? 1.6 : 1), m = L96; s.full[i] *= m; if (s.stock[k] + this.onWay[k] + s.pile[i] > top) s.full[i] += 1 - m; else { const a = r * this.boost(q.good) * dt; s.pile[i] += a; this.yield(g, a); } if (s.pile[i] >= Math.min(4, r * 0.6)) out.push([s.pile[i] / r, i]); });
    // where a road or harbour is full, whoever has waited longest goes first, and a third of it stays free for what comes from further off
    for (const [, i] of out.sort((x, y) => y[0] - x[0])) { const q = b.sites[i], w = this.path(q.node, s.door[i]), g = GI[q.good]; if (w) s.pile[i] -= this.send([...w.at].reverse(), [...w.via].reverse(), g, s.pile[i], this.arrives(q.node, s.door[i], g), 0.33); }
    // powder in quarries and mines, tar on ships
    for (const x of BOOSTS) if (x.age === 1 && x.id === 'blasted') { let ask = 0, had = 0; const g = GI.powder; b.sites.forEach((q, i) => { if (!s.level[i] || !x.on.includes(q.good)) return; const a = s.level[i] * GOODS[q.good].rate! * x.per * dt, t = Math.min(a, s.stock[q.node * G + g]); if (!this.someone(g)) return; s.stock[q.node * G + g] -= t; ask += a; had += t; }); if (ask && had > ask * 0.5) s.fed[x.id] = s.hour; }
    for (let n = 0; n < this.P; n++) { if (!s.port[n] || !s.size[n]) continue; const a = this.tar(n) * dt, k = n * G + GI.tar, t = Math.min(a, s.stock[k]), v = s.tarred[n], m = L95; s.stock[k] -= t; s.tarred[n] = v * m + ((1 - m) * t) / a; if (Math.round(v * 4) !== Math.round(s.tarred[n] * 4)) this.stale = true; }
  }
  private tar(n: number): number { return Math.max(0.02, this.s.dockFlow[n] * 0.03); }
  protected make(dt: number): void {
    const { s } = this, lit = s.size.map((z, n) => z > 2 && this.lit(n)); for (const q of s.shops) {
      const w = works(q.w), kin = s.shops.filter((o) => o.n === q.n && works(o.w).fam === w.fam).length - 1, fast = this.fast(q), full = RATE * fast * (1 + 0.1 * Math.min(3, kin)) * (lit[q.n] ? 1 + LIGHT : 1) * dt, gives = this.gives(w), o = q.n * G, m = L95, main = mains(w), top = s.store[q.n] ? 1.6 : 1;
      if (main.every((k) => s.stock[o + GI[k]] > (GOODS[k].most ?? 50 + 12 * w.out[k] * RATE * fast) * top) && !(w.by ?? []).some((k) => gives.includes(k) && s.stock[o + GI[k]] < 6)) { q.util = q.util * m + 1 - m; q.full = q.full * m + 1 - m; q.lack = ''; continue; } q.full *= m;
      let c = full, lack = ''; for (const k in w.in) { let h = 0; for (const g of opts(k)) h += this.usable(o + GI[g]) / (k === FIRE && g === 'timber' ? 2 : 1); if (h / w.in[k] < c) { c = Math.max(0, h / w.in[k]); lack = k; } } if (lack || q.util > 0.9) q.lack = lack; q.util = q.util * m + ((1 - m) * c) / full; if (c <= 0) continue;
      for (const k in w.in) { let left = c * w.in[k]; for (const g of opts(k)) { const u = k === FIRE && g === 'timber' ? 2 : 1, t = Math.min(left, this.usable(o + GI[g]) / u); s.stock[o + GI[g]] -= t * u; left -= t; if (left < 1e-9) break; } } for (const k of gives) { const a = c * w.out[k]; s.stock[o + GI[k]] = Math.min(600, s.stock[o + GI[k]] + a); this.yield(GI[k], a); }
    }
  }
  /** Hours one stretch takes. */
  hoursOn(e: number): number { if (e < 0) return this.b.sea[-1 - e].km / SPEED.sail + 0.15; const q = this.s.edges[e]; return (q.km * Math.sqrt(q.hard)) / SPEED[q.kind === 'none' ? 'track' : q.kind]; }
  protected carry(dt: number): void {
    const { s } = this; let gone = false; for (const l of s.loads) { let t = dt; while (t > 0 && l.leg < l.via.length) { const T = Math.max(0.02, this.hoursOn(l.via[l.leg])), left = (1 - l.f) * T; if (t < left) { l.f += t / T; t = 0; } else { t -= left; l.leg++; l.f = 0; } } if (l.leg >= l.via.length) { const k = l.at[l.at.length - 1] * G + l.g; s.stock[k] += l.amt; this.onWay[k] = Math.max(0, this.onWay[k] - l.amt); l.amt = -1; gone = true; } } if (gone) s.loads = s.loads.filter((l) => l.amt >= 0);
  }

  // ---------- what everybody is waiting for ----------
  /** What people ask for: the things of the first age from the start, others once they are known, and coal for pumps and lamps where there are some. */
  needsOf(n: number, z = this.s.size[n]): Need[] { return z < 2 ? [] : NEEDS.filter((q) => (q.age === 1 || (q.idea ? this.has(q.idea) : q.where ? this.civic(n, q.where) : false)) && q.size <= z && (!q.only || q.only.includes(this.b.places[n].kind))); }
  /** Loads an hour. */
  eats(q: Need, n: number, z = this.s.size[n]): number { return SIZES[z - 1].eats * q.per * (q.id === 'warmth' ? { cold: 1.5, mild: 1, dry: 0.35, hot: 0.35 }[this.b.places[n].kind] : 1); }
  /** The kinds a town would take for a need, the ones that arrive best first. */
  pick(n: number, q: Need, z = this.s.size[n]): string[] { return q.any.filter((g) => g in GI).map((g) => [this.reach[n * G + GI[g]], g] as const).filter(([v]) => v > 0.12).sort((a, b) => b[0] - a[0]).slice(0, q.kinds ? q.kinds[z - 1] : 1).map((x) => x[1]); }
  /** The kind that is best for one part of a job or works. */
  best(n: number, k: string): string { let b = '', v = -1; for (const c of opts(k)) { const r = this.reach[n * G + GI[c]] / (k === FIRE && c === 'timber' ? 1.6 : 1); if (r > v) { v = r; b = c; } } return b; }
  /** Who wants how much where, in nine ranks: living, making what is missed, making more, all other making, building, comforts, growing, extras, and before all of them the few loads that make room in a full harbour. Then goods set out, from the nearest who has them; where a road is full, what is needed most goes first. Food and fuel leave a quarter of every way to the rest, or a harbour that is full of them would keep out for ever what everybody else waits for. */
  protected handOut(): void {
    this.feel(); const { s, P, V } = this, ranks = () => Array.from({ length: 9 }, () => new Float64Array(P * G)), R = ranks(), least = ranks(), quarter = (q: number) => Math.max(0, q) / 4, spare = { go: s.edges.map((e) => quarter(e.left)), come: s.edges.map((e) => quarter(e.back)), dock: s.dock.map(quarter) }, lead = (k: number) => Math.min(8, this.reach[k] ? this.lead[k] : 0);
    for (let n = 0; n < P; n++) { if (!s.size[n]) continue; for (const q of this.needsOf(n)) { const l = this.pick(n, q); for (const g of l) { const k = n * G + GI[g]; R[q.basic ? 0 : 5][k] += (this.eats(q, n) * (6 + lead(k))) / l.length; } } const u = s.grow[n]; if (u) { const p = GROWTH[u.to - 2].parts; for (const k in p) R[6][n * G + GI[k]] += p[k] - (u.got[k] ?? 0); } if (s.port[n]) R[7][n * G + GI.tar] += this.tar(n) * 8; }
    if (this.someone(GI.powder)) this.b.sites.forEach((q, i) => { if (s.level[i] && BOOSTS[0].on.includes(q.good)) R[7][q.node * G + GI.powder] += s.level[i] * GOODS[q.good].rate! * BOOSTS[0].per * 6; });
    const line = new Float64Array(G); for (let g = 0; g < G; g++) { for (let n = 0; n < P; n++) line[g] += s.stock[n * G + g] + this.onWay[n * G + g]; line[g] = line[g] * 0.6 + s.pace[g] * 3 + 3; }
    for (const j of this.queue()) { for (const p of j.parts) { if (p.got >= p.need) continue; const c = this.best(j.n, p.k), g = GI[c], seed = this.seeds.get(c) === j.id; const q = Math.min(p.need - p.got, j.what === 'big' ? 40 : 60); if (line[g] <= 0 && !seed && q > CART) continue; line[g] -= q / Math.max(0.3, this.reach[j.n * G + g]); const food = p.k === 'flour' || p.k.includes('saltfish'); const r = this.frees(j) ? 8 : food || seed ? 0 : j.first || j.what === 'invent' ? 1 : this.quick(j) ? 2 : 4, k = j.n * G + g; R[r][k] += food ? Math.min(12, q) : q; least[r][k] += Math.min(q, CART); } if (this.b.places[j.n].kind === 'cold') R[4][j.n * G + GI.woollens] += 1; }
    // what there is still plenty of when everybody has theirs is made last: tar kilns do not burn the timber a forge waits for
    for (const q of s.shops) { const w = works(q.w), fast = this.fast(q), out = Object.keys(w.out).filter((k) => k in GI), rank = mains(w).every((k) => line[GI[k]] > 6 * w.out[k] * fast || s.stock[q.n * G + GI[k]] > 6 * w.out[k] * RATE) ? 6 : out.some((k) => s.wait[GI[k]] > 0.1) ? 1 : 3; for (const k in w.in) { const g = this.best(q.n, k), j = q.n * G + GI[g]; R[rank][j] += w.in[k] * RATE * fast * (3.5 + lead(j)) * (k === FIRE && g === 'timber' ? 2 : 1); } }
    const turn = this.turn / 5; for (let o = 0; o < 9; o++) for (let z = 0; z < G; z++) {
      const p = (o + 8) % 9, g = (z + turn) % G, W = wear(g);
      let ask = 0, has = 0; for (let n = 0; n < P; n++) { if (!s.size[n]) continue; const k = n * G + g; let keep = 0; for (let y = 0; y < o; y++) keep += R[(y + 8) % 9][k]; ask += R[p][k]; has += Math.max(0, s.stock[k] + this.onWay[k] - keep); } if (!ask) continue; const part0 = clamp(has / ask, 0.12, 1);
      const need: [number, number][] = [], give: [number, number][] = []; for (let n = 0; n < P; n++) { if (!s.size[n]) continue; const k = n * G + g, mine = Math.max(R[p][k] * part0, least[p][k]); let keep = mine; for (let y = 0; y < o; y++) keep += R[(y + 8) % 9][k]; const v = s.stock[k] + this.onWay[k] - keep, out = s.stock[k] - keep; if (v < -0.01 && mine > 0) { const q = Math.min(-v, mine); if (q > Math.min(1.5, mine * 0.3)) need.push([n, q]); } else if (out > 0.25) give.push([n, out]); } if (!need.length || !give.length) continue;
      const pairs: [number, number, number][] = []; need.forEach(([n], a) => { let near = 1e9; for (const [m] of give) near = Math.min(near, this.D[m * V + n] * W); give.forEach(([m], c) => { const d = this.D[m * V + n] * W; if (m !== n && this.D[m * V + n] < 90 && (p === 2 || p === 4 || p === 8 || d < (p === 1 || p === 3 ? Math.max(2.6, near + 0.6) : 3.8))) pairs.push([d, a, c]); }); }); pairs.sort((a, c) => a[0] - c[0]);
      for (const [, a, c] of pairs) { if (need[a][1] < 0.05 || give[c][1] < 0.25) continue; const m = give[c][0], n = need[a][0], part = this.arrives(m, n, g), w = this.path(m, n); if (!w) continue; const out = this.send(w.at, w.via, g, Math.min(give[c][1], need[a][1] / part), part, 0, p ? undefined : spare); give[c][1] -= out; need[a][1] -= out * part; s.stock[m * G + g] -= out; }
    }
    this.sow();
  }
  /** Whether as many villages have been founded as there are people for. */
  settled(): boolean { const { s, b } = this; let n = 0; for (let i = 0; i < this.P; i++) if (b.places[i].town < 0 && (s.size[i] || s.jobs.some((j) => j.what === 'found' && j.i === i))) n++; return n >= NEWCOMERS; }
  /** Jobs that make more of something go before the rest. */
  quick(j: { what: What }): boolean { return j.what === 'site' || j.what === 'works' || j.what === 'steam' || j.what === 'pump' || j.what === 'cranes' || j.what === 'found' || j.what === 'well' || j.what === 'store'; }
  /** Whether a landing or harbour takes hardly any more. */
  packed(n: number): boolean { const { s } = this; return s.port[n] > 0 && s.dockFlow[n] > DOCK[s.port[n]] * 0.7; }
  /** Whether a job makes room where boats queue: its goods come in before others, or they would queue there as well. */
  private frees(j: Job): boolean { return (j.what === 'harbour' || j.what === 'cranes') && this.packed(j.n); }
  /** How badly each good is missed: by those who wait for it, and by works that stand still without it while somebody waits for what they make. */
  private press = new Float64Array(G);
  protected feel(): void { this.sow(); const { s, press } = this; press.set(s.wait); for (let t = 0; t < 3; t++) for (const q of s.shops) { if (!q.lack || q.util > 0.7) continue; const g = GI[this.best(q.n, q.lack) || opts(q.lack)[0]]; for (const k in works(q.w).out) if (k in GI) press[g] = Math.max(press[g], press[GI[k]] * (1 - q.util)); } }
  /** Which job gets the first of a good, because it will make more of it, as a blast furnace is built with iron. One at a time, or ten of them would keep it from everybody else. */
  private seeds = new Map<string, number>();
  /** Otherwise the rolling mill beside the only forge uses up all the iron there is, and the furnace that would end the shortage never gets any. Where most of it would be lost on the way, everybody goes on as usual. */
  private sow(): void {
    const { s, P, leave, seeds } = this; leave.fill(0); seeds.clear(); for (const j of s.jobs) { if (j.what !== 'works' && j.what !== 'steam') continue; const out = works(j.w).out; for (const p of j.parts) {
      const c = this.best(j.n, p.k), g = GI[c], k = j.n * G + g, q = p.need - p.got, far = q - this.onWay[k]; if (!(c in out) || q <= CRUMB || far <= CRUMB || seeds.has(c) || this.reach[k] < SEED) continue;
      seeds.set(c, j.id); for (let n = 0; n < P; n++) { const a = n === j.n ? 1 : s.size[n] ? this.arrives(n, j.n, g) : 0; if (a >= SEED) leave[n * G + g] = far / a; }
    } }
  }
  /** The place where more of a good will be made, if the works here leave it what they have. */
  leaves(n: number, k: string): number { const c = this.best(n, k); return this.leave[n * G + GI[c]] > 0 ? (this.s.jobs.find((j) => j.id === this.seeds.get(c))?.n ?? -1) : -1; }
  /** What the works of a place may use of what lies in its store. */
  private usable(k: number): number { return Math.max(0, this.s.stock[k] - this.leave[k]); }
  /** Whether a job will make what is missed most. */
  private relief(j: Job): boolean { const { press } = this; return j.what === 'site' || j.what === 'pump' ? press[GI[this.b.sites[j.i].good]] > 0.5 : j.what === 'works' || j.what === 'steam' ? Object.keys(works(j.w).out).some((k) => k in GI && press[GI[k]] > 0.5) : j.what === 'found' && press[GI[j.w]] > 0.5; }
  /** The jobs in the order in which they are served: what the player put first, what ends a shortage, what makes more of something, the rest. */
  queue(): Job[] { const r = (j: Job) => (j.first ? 0 : this.frees(j) ? 1 : this.quick(j) ? (this.relief(j) ? 1 : 2) : j.what === 'big' ? 4 : 3); return [...this.s.jobs].sort((a, b) => r(a) - r(b) || a.born - b.born || a.id - b.id); }

  // ---------- villages live and grow ----------
  /** Whether a road or a railway leads from here to another village. */
  joined(n: number): boolean { const seen = new Set([n]), l = [n]; for (const v of l) for (const e of this.s.edges) { if (e.kind !== 'road' && e.kind !== 'rail') continue; const o = e.a === v ? e.b : e.b === v ? e.a : -1; if (o < 0 || seen.has(o)) continue; if (o < this.P && this.s.size[o]) return true; seen.add(o); l.push(o); } return false; }
  /** What a place still wants before it grows, besides goods. */
  growth(n: number): { to: number; parts: Parts; hours: number; first: { name: string; ok: boolean }[] } | null {
    const { s } = this, z = s.size[n], u = GROWTH[z - 1]; if (!z || z > 3 || (z > 2 && this.age < 2)) return null; const glad = { name: 'Contented people', ok: s.happy[n] > 0.7 }; if (z > 2) return { to: 4, parts: u.parts, hours: u.hours, first: [{ name: 'Running water', ok: this.civic(n, 'water') }, { name: 'Sewers', ok: this.civic(n, 'sewers') }, { name: 'Street light', ok: this.gas(n) }, { name: 'A school', ok: this.civic(n, 'school') }, glad] }; const road = s.port[n] > 1 || this.joined(n);
    return { to: z + 1, parts: u.parts, hours: u.hours, first: z === 1 ? [{ name: 'Clean water', ok: !!s.well[n] }, { name: this.b.places[n].coast ? 'A road or a harbour' : 'A road', ok: road }] : [{ name: 'A storehouse', ok: !!s.store[n] }, glad] };
  }
  protected live(dt: number): void {
    const { s } = this, m = L95; for (let n = 0; n < this.P; n++) {
      const z = s.size[n]; if (!z) continue; let worst = 1; for (const q of this.needsOf(n)) { const k = q.kinds ? q.kinds[z - 1] : 1, l = this.pick(n, q), a = this.eats(q, n) * dt; let got = 0; for (const g of l) { const t = Math.min(a / l.length, s.stock[n * G + GI[g]]); s.stock[n * G + GI[g]] -= t; got += t / a; } const v = l.length < k ? got * (0.4 + (0.6 * l.length) / k) : got; if (q.where === 'gas') s.civic[n] = v > 0.5 ? s.civic[n] | CIVIC.lit : s.civic[n] & ~CIVIC.lit; else worst = Math.min(worst, q.idea ? 0.4 + 0.6 * v : v); if (v < 0.7) { const g = GI[l[0] ?? q.any.find((c) => c in GI)!]; s.wait[g] += (q.basic ? 0.02 : 0.006) * z * dt; if (s.waitAt[g] < 0 || q.basic) s.waitAt[g] = n; } }
      if (z > 1) worst *= Math.max(0.3, 1 - SMOKE.each * Math.max(0, this.smoke(n) - this.bears(n))); s.happy[n] = s.happy[n] * m + (1 - m) * worst;
      const u = s.grow[n], g = this.growth(n); if (!g) continue; if (!u) { if (g.first.every((f) => f.ok)) s.grow[n] = { to: g.to, got: {}, did: 0 }; continue; }
      let share = 1; for (const k in g.parts) { const i = n * G + GI[k], t = Math.min(g.parts[k] - (u.got[k] ?? 0), Math.max(0, s.stock[i] - Math.max(this.spoken(n, k), this.leave[i]))); s.stock[i] -= t; u.got[k] = (u.got[k] ?? 0) + t; if (u.got[k] < g.parts[k] - CRUMB) share = Math.min(share, u.got[k] / g.parts[k]); } if (u.did < g.hours * share) u.did += dt; if (u.did >= g.hours - 1e-6) { s.size[n] = g.to; s.grow[n] = null; if (g.to > 3) s.cities.push({ n, hour: s.hour }); this.stale = true; this.news.push({ t: 'grown', n, size: g.to }); }
    }
  }
  /** What jobs and works at a place still need of a good: houses wait until they have theirs. */
  private spoken(n: number, k: string): number { let q = 0; for (const j of this.s.jobs) if (j.n === n) for (const p of j.parts) if (opts(p.k).includes(k)) q += p.need - p.got; for (const o of this.s.shops) if (o.n === n) for (const i in works(o.w).in) if (opts(i).includes(k)) q += works(o.w).in[i] * RATE * this.fast(o); return q; }

  // ---------- crews ----------
  most(h: number): number { return Math.max(2, Math.ceil(h / 5)); }
  /** Which part a job waits for, and how much of the work the goods there allow. Nobody waits for the last crumbs, because no cart sets out for them. */
  ready(j: Job): [share: number, lack: string] { let a = 1, lack = ''; for (const p of j.parts) { const q = p.got < p.need - CRUMB ? p.got / p.need : 1; if (q < a) { a = q; lack = p.k; } } return [a, lack]; }
  protected build(dt: number): void {
    const { s } = this; let have = this.crews(); const cap = Math.max(2, Math.round(have * 0.6)), list = this.queue(), idle: Job[] = [];
    for (const j of list) { const q = this.ask(j, dt), c = Math.min(have, this.most(j.h), j.what === 'big' && list.length > 1 ? cap : 99, q.fit); if (s.hour - j.born > 0.25) this.work(j, q, c, dt); j.crews = c; have -= c; if (this.stuck(j, q, dt)) idle.push(j); }
    for (const j of idle) { if (have <= 0) break; const c = this.byHand(j, have, dt); have -= c; j.crews += c; }
    this.over(list);
  }
  /** A job takes what it needs out of the store of its village. */
  protected ask(j: Job, dt: number): Turn {
    const { s } = this; for (const p of j.parts) for (const c of opts(p.k)) { const k = j.n * G + GI[c], t = Math.min(p.need - p.got, s.stock[k]); if (t > 0) { s.stock[k] -= t; p.got += t; } }
    const [share, lack] = this.ready(j), age = s.hour - j.born, cold = this.b.places[j.n].kind === 'cold', kit = (cold && s.stock[j.n * G + GI.woollens] < 0.05 ? 0.5 : 1) * (this.civic(j.n, 'school') ? 1 + SCHOOLED : 1); j.waits = share < 0.999 ? lack : ''; j.hand = '';
    let left = j.h * share - j.did; if (j.least) left = Math.min(left, (j.h * Math.min(1, (age + dt) / j.least)) - j.did); return { share, lack, left, kit, cold, fit: left > 1e-6 ? Math.ceil(left / (dt * kit) - 1e-6) : 0 };
  }
  /** So many crews are at it for a while. In the cold they wear out woollens; with none to wear they are only half as quick, schooled or not. */
  protected work(j: Job, q: Turn, crews: number, dt: number): void { j.did += Math.min(Math.max(0, q.left), crews * dt * q.kit); if (q.cold && q.kit >= 1) { const { stock } = this.s, k = j.n * G + GI.woollens; stock[k] -= Math.min(stock[k], crews * dt * 0.04); } }
  /** Whether nothing more can be done before goods come. Everybody who makes them hears of it. */
  protected stuck(j: Job, q: Turn, dt: number): boolean {
    const { s } = this; if (!q.lack || j.did < j.h * q.share - 0.02) return false; for (const p of j.parts) { const g = GI[this.best(j.n, p.k) || opts(p.k)[0]]; if (p.k !== q.lack && p.got + this.onWay[j.n * G + g] >= p.need - CRUMB) continue; s.wait[g] += (p.k === q.lack ? 0.06 : 0.035) * (j.what === 'big' ? 2 : 1) * dt; s.waitAt[g] = j.n; } return true;
  }
  /** A crew that waits makes what it can by hand, so nothing ever gets stuck for good. Gives how many of them do. */
  protected byHand(j: Job, have: number, dt: number): number { let used = 0; for (const p of [...j.parts].sort((x, y) => x.got / x.need - y.got / y.need)) { const v = BYHAND[p.k]; if (!v || p.got >= p.need - CRUMB || have <= 0) continue; const c = Math.min(have, 2); p.got = Math.min(p.need, p.got + v * c * dt); have -= c; used += c; j.hand ||= p.k; } return used; }
  /** Whatever is done leaves the list. */
  protected over(list: Job[]): void { const { s } = this; for (const j of list) if (j.did >= j.h - 0.01 && this.ready(j)[0] >= 0.999 && s.hour - j.born >= j.least) { s.jobs.splice(s.jobs.indexOf(j), 1); this.finish(j); } }
  /** Settlers open their first field or pit. */
  protected move(_j: Job, site: number): void { this.chart(); this.act({ do: 'site', i: site, steps: this.firstSteps?.(site) }); }
  /** What will be remembered of a job. */
  protected plaque(j: Job): Built { return { hour: this.s.hour, name: j.name, n: j.what === 'found' ? j.i : j.n }; }
  protected finish(j: Job): void {
    const { s, b } = this; j.crews = 0; j.did = j.h; for (const e of j.edges) { const q = s.edges[e]; if (j.wide) q.wide = true; else if (j.to === 'road' || q.kind === 'none') q.kind = j.to; q.busy = false; }
    if (j.what === 'well') s.well[j.n] = 1; else if (j.what === 'store') s.store[j.n] = 1; else if (j.what === 'harbour') s.port[j.n] = 2; else if (j.what === 'cranes') s.port[j.n] = 3; else if (j.what === 'water') s.civic[j.n] |= CIVIC.water | (j.i ? 0 : CIVIC.pumped); else if (j.what === 'sewers' || j.what === 'school') s.civic[j.n] |= CIVIC[j.what]; else if (j.what === 'gas') s.civic[j.n] |= CIVIC.gas | CIVIC.lit; else if (j.what === 'invent') s.inv.push(j.w); else if (j.what === 'pump') s.pump[j.i] = 1; else if (j.what === 'steam') { const q = s.shops.find((x) => x.id === j.i); if (q) q.steam = true; }
    else if (j.what === 'site') { s.coming[j.i]--; s.level[j.i]++; s.since[j.i] = s.hour; } else if (j.what === 'works') s.shops.push({ id: j.id, w: j.w, n: j.n, util: 0.6, lack: '', full: 0, born: s.hour, x: j.x, y: j.y, th: j.th });
    else if (j.what === 'found') { s.size[j.i] = 1; if (b.places[j.i].coast) s.port[j.i] = 1; this.stale = true; const i = b.sites.findIndex((q) => q.node === j.i && q.good === j.w); if (i >= 0) this.move(j, i); } else if (j.what === 'big') { s.done = s.hour; s.shops.push({ id: j.id, w: 'engineworks', n: j.n, util: 0.6, lack: '', full: 0, born: s.hour, x: j.x, y: j.y, th: j.th, first: true }); s.stock[j.n * G + GI.engines] += FIRST; this.news.push({ t: 'end' }); }
    if (j.what === 'road' && j.to === 'rail' && !s.train) for (const e of j.edges) for (const v of [s.edges[e].a, s.edges[e].b]) { const l = !s.train && v < this.P ? this.line(v) : []; if (l.length > 1) { s.train = s.hour; this.news.push({ t: 'train', a: l[0], b: l[1] }); } }
    const eased = j.what === 'works' || j.what === 'steam' ? Object.keys(works(j.w).out) : j.what === 'site' || j.what === 'pump' ? [b.sites[j.i].good] : []; for (const g of eased) if (g in GI) s.wait[GI[g]] = 0; if (j.what === 'road' || j.what === 'harbour' || j.what === 'cranes') for (let g = 0; g < G; g++) s.wait[g] *= 0.5;
    if (j.what === 'store' || j.what === 'gas' || j.what === 'school' || (j.what === 'water' && !j.i)) s.stands.push({ what: j.what, n: j.n, x: j.x, y: j.y, th: j.th });
    s.built.push(this.plaque(j)); this.stale = true; this.refresh(); this.news.push({ t: 'done', job: j });
  }

  /** The places trains go to from one, that one first, the others the nearest first. soon: along railways that are still being laid as well. */
  line(n: number, soon = false): number[] { const far = new Map([[n, 0]]), l = [n]; for (const v of l) for (const e of this.s.edges) { const o = e.kind !== 'rail' && !(soon && e.busy && this.railed(e.line)) ? -1 : e.a === v ? e.b : e.b === v ? e.a : -1, d = far.get(v)! + e.km; if (o >= 0 && d < (far.get(o) ?? 1e9)) { far.set(o, d); l.push(o); } } return Array.from(far).filter(([v]) => v < this.P && this.s.size[v] > 0).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map((x) => x[0]); }

  // ---------- moves ----------
  /** Whether a line is a railway. */
  railed(line: number): boolean { return !!this.s.lines[line - this.L0]?.rail; }
  /** The stretch of a line at s. */
  protected on(line: number, s: number): number { return this.s.edges.findIndex((e) => e.line === line && s >= e.s0 - 1e-4 && s <= e.s1 + 1e-4); }
  /** Makes an end where a way joins a line, by cutting the stretch there in two. */
  protected cut(line: number, s: number): number {
    const S = this.s, i = this.on(line, s), e = S.edges[i]; if (s - e.s0 < 0.6) return e.a; if (e.s1 - s < 0.6) return e.b; const f = (s - e.s0) / (e.s1 - e.s0), v = S.ends.length, a = S.ends[e.a], z = S.ends[e.b]; S.ends.push(this.point?.(line, s) ?? [a[0] + (z[0] - a[0]) * f, a[1] + (z[1] - a[1]) * f]);
    const k = S.edges.length; S.edges.push({ ...e, a: v, s0: s, km: e.km * (1 - f) }); for (const l of S.loads) for (let n = l.via.length - 1; n >= 0; n--) if (l.via[n] === i) { const back = l.at[n] === e.b; l.via.splice(n, 1, ...(back ? [k, i] : [i, k])); l.at.splice(n + 1, 0, v); if (l.leg > n) l.leg++; else if (l.leg === n) { const g = back ? 1 - f : f; if (l.f < g) l.f /= g; else { l.leg++; l.f = (l.f - g) / (1 - g); } } }
    e.b = v; e.s1 = s; e.km *= f; for (const j of S.jobs) if (j.edges.includes(i)) j.edges.push(k); this.stale = true; return v;
  }
  /** The track settlers would lay to their first field or pit; the page finds it on the map. */
  firstSteps?: (site: number) => Step[] | undefined;
  /** Where a point of a line lies on the map; the page knows, a test player need not. */
  point?: (line: number, s: number) => Pt;
  private end(e: End): number { const S = this.s; if ('v' in e) return e.v; if ('site' in e) { const q = this.b.sites[e.site]; if (S.door[e.site] < 0) { S.door[e.site] = S.ends.length; S.ends.push([q.x, q.y]); } return S.door[e.site]; } if ('line' in e) return this.cut(e.line, e.s); S.ends.push([e.x, e.y]); return S.ends.length - 1; }
  /** Numbers of lines that were kept free for a way that is laid later. */
  protected kept: number[] = [];
  /** Puts a way on the board, not yet built. Gives its stretches that have to be worked on. */
  protected lay(steps: Step[], to: Kind, wide = false): number[] {
    const S = this.s, out: number[] = []; for (const q of steps) if (!('line' in q)) { const k = this.kept.shift() ?? S.lines.length, line = this.L0 + k, a = this.end(q.a), b = this.end(q.b); S.lines[k] = { pts: q.pts ?? [], at: S.hour, ...(to === 'rail' ? { rail: true as const } : {}) }; let L = 0; const p = q.pts ?? []; for (let i = 1; i < p.length; i++) { const x = p[i][0] - p[i - 1][0], y = p[i][1] - p[i - 1][1]; L += Math.sqrt(x * x + y * y); } out.push(S.edges.length); S.edges.push({ a, b, km: q.km, hard: q.hard, hills: q.hills, kind: 'none', busy: true, line, s0: 0, s1: L || q.km, left: 0, back: 0, flow: 0, go: 0, come: 0 }); }
    if (to === 'road') for (const q of steps) if ('line' in q) { const a = Math.min(q.s0, q.s1), b = Math.max(q.s0, q.s1); this.cut(q.line, a); this.cut(q.line, b); S.edges.forEach((e, i) => { if (e.line === q.line && e.s0 >= a - 0.7 && e.s1 <= b + 0.7 && this.poor(e, wide)) { e.busy = true; out.push(i); } }); } this.stale = true; return out;
  }
  /** Whether a stretch has yet to become a road, or a wide one. */
  private poor(e: Edge, wide: boolean): boolean { return !e.busy && (wide ? e.kind === 'road' && !e.wide : e.kind === 'track'); }
  /** What a way takes. Stretches that are roads already cost nothing. A railway goes along others for nothing, but never along a road. */
  way(steps: Step[], to: Way, wide = false): { parts: Parts; h: number; km: number; all: number } {
    let km = 0, h = 0, all = 0; const p: Parts = {}, add = (k: string, q: number) => { if (q > 0) p[k] = (p[k] ?? 0) + q; }, powder = this.someone(GI.powder), stretch = (l: number, hard: number, hills: number, bridges: number, ease: number) => { km += l; if (to === 'track') { h += l * 0.03 * hard + bridges; add('planks', bridges * 6); return; } if (to === 'rail') { for (const [x, f] of [[plan('railway'), 1 - hills], [plan('hillrailway'), hills]] as const) { for (const k in x.parts) if (k !== 'powder' || powder) add(k, (x.parts[k] * l * f) / 100); h += (x.h * (x === plan('railway') || powder ? 1 : 1.5) * l * f * hard) / 100; } for (const k in SPAN) add(k, SPAN[k] * bridges); h += 2 * bridges; return; } let w = l * 0.07 * hard * ease; add('stone', l * 0.4); if (hills > 0.15) { if (powder) add('powder', l * hills * 0.4); else w *= 1 + 1.5 * hills; } add('planks', bridges * 14); add('stone', bridges * 6); add('tar', bridges); h += w + bridges * 2; };
    for (const q of steps) if (!('line' in q)) { stretch(q.km, q.hard, q.hills, q.bridges ?? 0, 1); all += q.km; } const old = steps.flatMap((q) => ('line' in q ? [{ line: q.line, a: Math.min(q.s0, q.s1), b: Math.max(q.s0, q.s1) }] : [])).sort((x, y) => x.a - y.a);
    if (old.length) for (const e of this.s.edges) { if (!old.some((q) => q.line === e.line)) continue; let at = e.s0, l = 0; for (const q of old) if (q.line === e.line) { const v = Math.min(q.b, e.s1) - Math.max(at, q.a); if (v > 0) { l += v; at = Math.min(q.b, e.s1); } } const k = l > 0 ? (e.km * l) / (e.s1 - e.s0) : 0; all += k; if (l > 0.3 && to === 'road' && this.poor(e, wide)) stretch(k, e.hard, e.hills, 0, 0.8); } // each stretch counts once, even where the way goes along it there and back
    for (const k in p) p[k] = Math.max(1, Math.round(p[k])); return { parts: p, h, km, all };
  }
  /** What something takes, and whether it can be done. */
  quote(a: Action): Quote {
    const { s, b } = this, q = (what: What, name: string, n: number, h: number, parts: Parts, why = '', more: Partial<Quote> = {}): Quote => ({ what, name, n, h, least: 0, parts, most: this.most(h), why, ...more }), town = (n: number) => (s.size[n] ? '' : 'Nobody lives there yet'), idle = (n: number, h: number) => { const f = Math.max(0, this.spare(n)); return f >= h ? '' : f < 1 ? 'Every hand here is at work' : `It needs ${h} hands and only ${f} ${f === 1 ? 'is' : 'are'} free`; }, twice = (ok: boolean) => (ok ? 'It is being built already' : '');
    if (a.do === 'well') { const p = plan('well'); return q('well', 'Well', a.n, p.h, p.parts, town(a.n) || (s.well[a.n] ? 'There is a well already' : twice(s.jobs.some((j) => j.what === 'well' && j.n === a.n)))); }
    if (a.do === 'site') { const o = b.sites[a.i], g = GOODS[o.good], p = plan(g.raw === 'dug' ? 'pit' : 'field'), l = s.level[a.i] + s.coming[a.i], w = this.way(a.steps ?? [{ a: { v: o.node }, b: { site: a.i }, km: o.far, hard: 1.1, hills: 0 }], 'track'), first = l === 0 && s.door[a.i] < 0, parts = { ...p.parts }; if (first) for (const k in w.parts) parts[k] = (parts[k] ?? 0) + w.parts[k]; return q('site', siteName(o.good, l), o.node, p.h + (first ? w.h : 0), parts, (g.age > this.age ? SOON : '') || town(o.node) || (l >= o.rich ? 'There is no room for more' : idle(o.node, 1)), { km: first ? w.km : 0 }); }
    if (a.do === 'works') { const w = works(a.w), wheel = w.drive === 'wheel', p = plan(builtAs(w)); return q('works', w.name, a.n, p.h, p.parts, this.bars(w.name, w.age) || town(a.n) || (w.only && !w.only.includes(b.places[a.n].kind) ? 'Only in the cold north' : '') || (wheel && this.wheels(a.n) < 1 ? 'No stream left to turn a wheel' : '') || idle(a.n, w.hands)); }
    if (a.do === 'store') { const p = plan('storehouse'); return q('store', 'Storehouse', a.n, p.h, p.parts, town(a.n) || (s.store[a.n] ? 'There is one already' : twice(s.jobs.some((j) => j.what === 'store' && j.n === a.n)))); }
    if (a.do === 'harbour') { const p = plan('harbour'); return q('harbour', 'Harbour', a.n, p.h, p.parts, town(a.n) || (!b.places[a.n].coast ? 'It is not on the coast' : s.port[a.n] > 1 ? 'There is a harbour already' : twice(s.jobs.some((j) => j.what === 'harbour' && j.n === a.n)))); }
    if (a.do === 'cranes') { const p = plan('cranes'); return q('cranes', 'Steam cranes', a.n, p.h, p.parts, this.age < 2 ? SOON : town(a.n) || (s.port[a.n] < 2 ? 'There has to be a harbour first' : s.port[a.n] > 2 ? 'They stand there already' : twice(s.jobs.some((j) => j.what === 'cranes' && j.n === a.n)))); }
    if (a.do === 'found') { const p = plan('village'), steps = a.steps ?? this.nearestWay(a.n), w = steps?.length ? this.way(steps, 'track') : null, from = steps?.length ? this.homeOf(steps, a.n) : this.landing(a.n), parts = { ...p.parts }; if (w) for (const k in w.parts) parts[k] = (parts[k] ?? 0) + w.parts[k]; return q('found', 'New village', from < 0 ? s.home : from, p.h + (w?.h ?? 3), parts, s.size[a.n] ? 'People live there already' : twice(s.jobs.some((j) => j.what === 'found' && j.i === a.n)) || (this.settled() ? 'Nobody is looking for a new home any more' : '') || (from < 0 ? 'No way leads there' : ''), { km: w?.km }); }
    if (a.do === 'road') { const w = this.way(a.steps, a.to, a.wide); if (a.to === 'rail') return q('road', 'Railway', a.n ?? this.homeOf(a.steps, -1), w.h, w.parts, this.bars('Railway', 2) || this.halts(a.steps) || (w.km < 0.5 ? this.lies(a.steps, 'There is a railway already') : this.twin(a.steps, true)), { km: w.km, all: w.all }); return q('road', a.wide ? 'Wider road' : a.to === 'road' ? 'Road' : 'Track', a.n ?? this.homeOf(a.steps, -1), w.h, w.parts, a.steps.some((e) => 'line' in e && this.railed(e.line)) ? 'That is a railway' : w.km < 0.5 ? this.lies(a.steps, a.wide ? 'It is wide already' : `There is a ${a.to} already`) : this.twin(a.steps, false), { km: w.km, all: w.all }); }
    if (a.do === 'water' || a.do === 'sewers' || a.do === 'gas' || a.do === 'school') {
      const { n } = a, hill = a.do === 'water' && a.hill, from = hill ? b.places[n].spring : undefined, p = plan({ water: hill ? 'springwater' : 'waterworks', sewers: 'sewers', gas: 'gasworks', school: 'school' }[a.do]), l = plan('aqueduct'), km = from?.km ?? 0, parts = { ...p.parts }; if (km) for (const k in l.parts) parts[k] = (parts[k] ?? 0) + Math.round((l.parts[k] * km) / 10);
      return q(a.do, hill ? 'Aqueduct' : p.name, n, p.h + (l.h * km) / 10, parts, this.bars(a.do === 'water' ? 'Waterworks' : p.name, p.age) || town(n) || (s.size[n] < 3 ? 'Only a town can build that' : this.civic(n, a.do) ? 'It stands there already' : a.do === 'gas' && this.gas(n) ? 'The coke ovens there light the streets already' : hill && !from ? 'No water from the hills gets there' : twice(s.jobs.some((j) => j.what === a.do && j.n === n))), { km });
    }
    if (a.do === 'steam') { const o = s.shops.find((x) => x.id === a.id), p = plan('tosteam'), w = o && works(o.w); return q('steam', `Steam for the ${(w?.name ?? 'works').toLowerCase()}`, o?.n ?? s.home, p.h, p.parts, !o || !w ? 'It is gone' : this.age < 2 ? SOON : w.drive === 'steam' || o.steam ? 'Steam drives it already' : w.drive !== 'wheel' ? 'There is no wheel in it to turn' : twice(s.jobs.some((j) => j.what === 'steam' && j.i === a.id))); }
    if (a.do === 'pump') { const o = b.sites[a.i], p = plan('deepmine'); return q('pump', `Steam pump for the ${siteName(o.good).toLowerCase()}`, o.node, p.h, p.parts, this.age < 2 ? SOON : !deep(o.good) ? 'No water has to be kept out there' : !s.level[a.i] ? 'Nobody digs there' : s.pump[a.i] ? 'A pump runs there already' : twice(s.jobs.some((j) => j.what === 'pump' && j.i === a.i))); }
    if (a.do === 'invent') { const v = INVENT.find((x) => x.id === a.id)!; return q('invent', v.name, a.n, v.h, v.parts, (v.age > this.age ? SOON : '') || town(a.n) || (this.has(v.id) ? 'It is known already' : twice(s.jobs.some((j) => j.what === 'invent' && j.w === v.id))), { least: v.days * 12 }); }
    if (a.do === 'first') { const j = s.jobs.find((x) => x.id === a.id); return q(j?.what ?? 'road', j?.name ?? '', j?.n ?? s.home, 0, {}, !j ? 'It is finished' : j.first ? 'It is first already' : ''); }
    const p = plan('firstengine'), miss = INVENT.filter((v) => v.age === 1 && v.key && !this.has(v.id)); return q('big', p.name, a.n, p.h, p.parts, town(a.n) || (s.done ? 'It stands already' : twice(s.jobs.some((j) => j.what === 'big'))) || (s.size[a.n] < 3 ? 'It has to stand in a town' : '') || (miss.length ? `${miss.map((v) => v.name).join(' and ')} must be invented first` : ''));
  }
  /** What is said where nothing is left to lay: it is there, or crews are at it. */
  private lies(steps: Step[], what: string): string { return steps.some((q) => 'line' in q && this.s.edges.some((e) => e.busy && e.line === q.line && e.s1 > Math.min(q.s0, q.s1) + 0.3 && e.s0 < Math.max(q.s0, q.s1) - 0.3)) ? 'It is being built already' : what; }
  /** What is said about a new way that runs exactly where one of its kind lies, or is being built: two people may have the same idea in the same minute. */
  private twin(steps: Step[], rail: boolean): string {
    const { s, L0 } = this, near = (a: Pt, b: Pt, d: number) => Math.abs(a[0] - b[0]) < d && Math.abs(a[1] - b[1]) < d; for (const q of steps) {
      if ('line' in q || !q.pts || q.pts.length < 2) continue; const p = q.pts, n = p.length; for (let k = 0; k < s.lines.length; k++) { const r = s.lines[k].pts, m = r.length; if (!!s.lines[k].rail !== rail || m < 2 || Math.abs(m - n) > 2) continue; const same = near(p[0], r[0], 0.3) && near(p[n - 1], r[m - 1], 0.3), back = near(p[0], r[m - 1], 0.3) && near(p[n - 1], r[0], 0.3); if ((!same && !back) || !near(p[n >> 1], r[same ? m >> 1 : m - 1 - (m >> 1)], 1.2)) continue; const l = s.edges.filter((e) => e.line === L0 + k && (e.busy || e.kind !== 'none')); if (l.length) return l.some((e) => e.kind === 'none') ? 'It is being built already' : `There is a ${rail ? 'railway' : 'road'} already`; }
    } return '';
  }
  /** What speaks against the two ends of a railway: trains stop only where people live, or go on along other rails. */
  private halts(steps: Step[]): string { const { b } = this; for (const q of steps) for (const e of 'line' in q ? [] : [q.a, q.b]) if ('v' in e && e.v < this.P && !b.places[e.v].halt) return 'There is no room for trains there'; for (const q of steps) if ('line' in q) { if (!this.railed(q.line)) return 'Trains cannot go along a road'; } else for (const e of [q.a, q.b]) { if ('v' in e ? (e.v < this.P ? !this.s.size[e.v] : !this.s.edges.some((x) => (x.a === e.v || x.b === e.v) && this.railed(x.line))) : 'line' in e ? !this.railed(e.line) : true) return 'A railway has to begin and end where people live, or at another railway'; } return ''; }
  /** The place the goods for a way go to: the nearest one people live in. */
  private homeOf(steps: Step[], not: number): number { const v: number[] = []; for (const q of steps) if ('line' in q) { const e = this.s.edges[this.on(q.line, Math.min(q.s0, q.s1) + 0.01)]; if (e) v.push(e.a, e.b); } else for (const e of [q.a, q.b]) { if ('v' in e) v.push(e.v); else if ('line' in e) { const o = this.s.edges[this.on(e.line, e.s)]; if (o) v.push(o.a, o.b); } } let b = -1, d = 1e9; for (const n of v) if (n < this.P && n !== not && this.s.size[n]) return n; for (const x of v) for (let n = 0; n < this.P; n++) if (this.s.size[n] && x < this.V && this.D[n * this.V + x] < d) { d = this.D[n * this.V + x]; b = n; } return b; }
  /** For a player without a map: the easiest way from a place people live in; none is needed where a boat can land. */
  nearestWay(n: number): Step[] | null { const { s, b } = this; let w = -1, c = 1e9; b.ways.forEach((q, i) => { const m = q.a === n ? q.b : q.b === n ? q.a : -1; if (m >= 0 && s.size[m] && q.km * q.hard < c) { c = q.km * q.hard; w = i; } }); if (w >= 0) { const q = b.ways[w], m = q.a === n ? q.b : q.a; return [{ a: { v: m }, b: { v: n }, km: q.km, hard: q.hard, hills: q.hills }]; } return null; }
  /** The nearest village with boats, for places nobody can walk to. */
  landing(n: number): number { const { s, b } = this; let m = -1, d = 1e9; if (b.places[n].coast) for (const l of b.sea) { const o = l.a === n ? l.b : l.b === n ? l.a : -1; if (o >= 0 && s.port[o] && s.size[o] && l.km < d) { d = l.km; m = o; } } return m; }
  protected number(): number { return this.s.next++; }
  act(a: Action): Job | null {
    const q = this.quote(a); if (q.why) return null; if (a.do === 'first') { this.first(a.id); return this.s.jobs.find((j) => j.id === a.id) ?? null; } const { s, b } = this, spot = (n: number): [number, number] => ('x' in a && a.x !== undefined ? [a.x, a.y!] : [b.places[n].x, b.places[n].y]), [x, y] = a.do === 'site' ? [b.sites[a.i].x, b.sites[a.i].y] : a.do === 'found' ? [b.places[a.n].x, b.places[a.n].y] : a.do === 'pump' ? [b.sites[a.i].x, b.sites[a.i].y] : a.do === 'water' && a.hill ? [b.places[a.n].spring!.x, b.places[a.n].spring!.y] : spot(q.n), old = a.do === 'steam' ? s.shops.find((o) => o.id === a.id) : undefined;
    const j: Job = { id: this.number(), what: q.what, name: q.name, n: q.n, h: q.h, did: 0, parts: Object.entries(q.parts).map(([k, need]) => ({ k, need, got: 0 })), first: false, born: s.hour, least: q.least, crews: 0, hand: '', waits: '', i: a.do === 'site' || a.do === 'pump' ? a.i : a.do === 'found' ? a.n : a.do === 'steam' ? a.id : a.do === 'water' ? (a.hill ? 1 : 0) : -1, w: old ? old.w : a.do === 'works' ? a.w : a.do === 'invent' ? a.id : a.do === 'found' ? (a.good ?? '') : '', edges: [], to: a.do === 'road' ? a.to : 'track', ...(a.do === 'road' && a.wide ? { wide: true } : {}), x: old?.x ?? x, y: old?.y ?? y, th: old?.th ?? ('th' in a ? (a.th ?? 0) : 0) };
    if (a.do === 'site') this.clear(q.n, 1); else if (a.do === 'works') this.clear(q.n, works(a.w).hands);
    if (a.do === 'site') { if (s.door[a.i] < 0) j.edges = this.lay(a.steps ?? [{ a: { v: b.sites[a.i].node }, b: { site: a.i }, km: b.sites[a.i].far, hard: 1.1, hills: 0 }], 'track'); s.coming[a.i]++; } else if (a.do === 'found') j.edges = this.lay(a.steps ?? this.nearestWay(a.n) ?? [], 'track'); else if (a.do === 'road') j.edges = this.lay(a.steps, a.to, a.wide);
    s.jobs.push(j); return j;
  }
  /** Gives a job up. What was brought stays in the village's store. */
  stop(id: number): void { const { s } = this, k = s.jobs.findIndex((j) => j.id === id); if (k < 0) return; const j = s.jobs[k]; s.jobs.splice(k, 1); if (j.what === 'site') s.coming[j.i]--; for (const p of j.parts) { const g = GI[opts(p.k)[0]]; s.stock[j.n * G + g] += p.got; } for (const e of j.edges) s.edges[e].busy = false; if (j.what === 'site' && !s.level[j.i] && !s.coming[j.i]) s.door[j.i] = -1; this.stale = true; }
  first(id: number): void { for (const j of this.s.jobs) j.first = j.id === id && !j.first; }
  /** Closes a works or makes a site smaller, so that its hands can do something else. */
  close(shop: Shop): void { const { s } = this; if (shop.first) return; for (const j of s.jobs.filter((x) => x.what === 'steam' && x.i === shop.id)) this.stop(j.id); s.shops.splice(s.shops.indexOf(shop), 1); this.refresh(); }
  shrink(i: number): void { const { s } = this; if (s.level[i]) s.level[i]--; this.refresh(); }
  /** Whether nobody else makes what this works makes. */
  only(q: Shop): boolean { return mains(works(q.w)).some((k) => !this.s.shops.some((o) => o !== q && k in works(o.w).out)); }
}
/** What a site is called: the first time, and when it is made bigger. */
/** Whether a job is a building that stands where somebody has put it. An aqueduct is none: the land says where it runs. */
export const housed = (j: { what: What; i: number }): boolean => j.what === 'works' || j.what === 'store' || j.what === 'big' || j.what === 'gas' || j.what === 'school' || (j.what === 'water' && !j.i);
/** The same for orders. */
export type House = Extract<Action, { do: 'works' | 'store' | 'big' | 'water' | 'gas' | 'school' }>;
export const house = (a: Action): House | null => (a.do === 'works' || a.do === 'store' || a.do === 'big' || a.do === 'gas' || a.do === 'school' || (a.do === 'water' && !a.hill) ? a : null);
export function siteName(good: string, level = 0): string { const n: Record<string, string> = { timber: 'Forest camp', stone: 'Quarry', clay: 'Clay pit', grain: 'Farm', fish: 'Fishing boats', salt: 'Salt pans', cattle: 'Cattle pasture', wool: 'Sheep pasture', coal: 'Coal mine', ironore: 'Iron mine', nitrates: 'Nitrate pit', sulphur: 'Sulphur works', limestone: 'Limestone quarry', copperore: 'Copper mine', sand: 'Sand pit', cotton: 'Cotton farm' }; return (level ? 'Bigger ' + n[good][0].toLowerCase() + n[good].slice(1) : n[good]) ?? good; }

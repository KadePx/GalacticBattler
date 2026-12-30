// The shared world: the same rules, many hands. The server and everybody's browser run this code minute by minute
// on one list of orders, and get the same world to the last digit. So only orders travel, never the world.
// One step is a minute on the clock on the wall, and an hour of the rules is an hour.
import { carry } from './carry';
import type { Board } from './net';
import { CIVIC, type Parts } from './rules';
import { GI, G, opts, POOL, SLICE, World, type Action, type Built, type End, type Job, type Kind, type Quote, type State, type Step, type Turn, type What } from './world';

/** Goes up whenever the rules change, so that an old page never goes on with a new world. */
export const RULES = 3;
/** With this number the keeper ends a line because somebody has the land open in too many windows. */
export const CROWDED = 4001;
/** In minutes: how long somebody's crews stay after a visit, how long others may object, how long one can take something back, how long a village can be given another name. */
export const STAY = 5 * 24 * 60, OBJECT = 12 * 60, REGRET = 60, NAMING = 24 * 60;
/** Crews everybody has, and the most anybody gets; jobs one can have open; how much one has to have finished before founding a village, laying a road longer than LONG kilometres, starting the great work of an age, or having a say in what is taken away; and how many things of others one can want taken away at a time. */
export const CREWS = 3, MOST = 12, OPEN = 3, TRUST = { found: 3, long: 3, big: 5, tear: 3 }, LONG = 60, ASKS = 2;

/** seen: the minute of their last visit. pick: the job their crews go to first, or 0. done: what they began and is finished. gave: hours their crews have worked. */
export interface Person { name: string; seen: number; pick: number; done: number; gave: number }
/** What takes away something that was built or begun. */
export type Tear = { do: 'close'; id: number } | { do: 'shrink'; i: number } | { do: 'stop'; id: number };
/** Somebody wants to take away what another person built. of: whose it is. It goes once they agree, or after OBJECT minutes if nobody is against it. Nobody else can agree for them: two people of ill will would otherwise tear everything down within an evening. */
export interface Ask { id: number; by: number; of: number; act: Tear; at: number }
/** Finished so lately that it can be taken back. was: what the stretches of a road were before. */
export interface Young { id: number; by: number; at: number; what: What; n: number; i: number; parts: Parts; was: [edge: number, kind: Kind, wide: boolean][] }
export interface Crowd extends State { tick: number; who: Record<number, Person>; asks: Ask[]; young: Young[]; /** Villages that were named by whoever founded them. */ names: Record<number, string> }
export type Order = Exclude<Action, { do: 'first' }> | Tear | { do: 'join'; name: string } | { do: 'here' } | { do: 'pick'; id: number } | { do: 'yes'; id: number } | { do: 'no'; id: number } | { do: 'undo'; id: number } | { do: 'name'; n: number; name: string } | /** Only whoever looks after the world gives somebody another name. */ { do: 'call'; n: number; name: string };
/** An order with its place in the list. who: 0 is whoever looks after the world. off: whoever looks after the world has taken it back. */
export interface Entry { seq: number; tick: number; who: number; act: Order; off?: 1 }

const five = (x: number): number => Math.round(x * 1e5) / 1e5, trim = (l: number[]): void => { for (let i = 0; i < l.length; i++) l[i] = five(l[i]); };
const news = (l?: Step[]): number => (l ?? []).filter((q) => !('line' in q)).length;
/** How many new lines an order lays, now or later. It takes up that many numbers whatever becomes of it, so that the numbers in all later orders stay right. */
const lines = (a: Order): number => (a.do === 'site' || a.do === 'road' ? news(a.steps) : a.do === 'found' ? news(a.steps) + later(a) : 0), later = (a: { then?: Step[] }): number => (a.then ? Math.max(1, news(a.then)) : 0);
/** A short name for a whole world: two worlds that differ anywhere have different ones. */
export const print = (s: Crowd): string => printOf(JSON.stringify(s));
export function printOf(t: string): string { let a = 0x811c9dc5, b = 0x9e3779b9; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b); b ^= b >>> 13; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

export class Commons extends World {
  override readonly many: boolean = true; declare s: Crowd; private seq = 0;
  constructor(b: Board, saved?: Crowd, home = 0) { super(b, saved ?? { ...World.fresh(b, home), tick: 0, who: {}, asks: [], young: [], names: {} }, home); this.settle(); }

  /** Goes over to another state of the same land. */
  restore(s: Crowd): void { this.s = carry(s, this.b, G) as Crowd; this.kept = []; this.settle(); }

  // ---------- whose hands ----------
  /** Everybody whose crews are here. */
  folk(): number[] { const { who, tick } = this.s, l: number[] = []; for (const n in who) if (tick - who[n].seen < STAY) l.push(+n); return l; }
  /** Crews that villages and towns send out. */
  private pool(): number { let q = 1e-6; for (const z of this.s.size) q += POOL[z]; return q; }
  /** How many crews everybody has when there are so many people. */
  each(people: number): number { return Math.min(MOST, CREWS + Math.floor(this.pool() / Math.max(1, people))); }
  crewsOf(n: number): number { const l = this.folk(); return l.includes(n) ? this.each(l.length) : 0; }
  /** Crews that go with nobody: what cannot be shared out evenly. */
  land(): number { const n = this.folk().length, e = this.each(n); return !n ? Math.min(MOST, Math.floor(this.pool())) : e === MOST ? 0 : Math.floor(this.pool() - (e - CREWS) * n); }
  override crews(): number { const n = this.folk().length; return n * this.each(n) + this.land(); }
  override most(h: number): number { return Math.max(MOST, Math.ceil(h / 1.5)); }
  /** Jobs somebody has begun that are not finished yet, and how many they may have. */
  begun(n: number): number { return this.s.jobs.reduce((q, j) => q + (j.by === n ? 1 : 0), 0); }
  may(n: number): number { return Math.min(MOST, OPEN + (this.s.who[n]?.done ?? 0)); }

  // ---------- the minutes pass ----------
  /** One minute. */
  pass(): void {
    const { s } = this; s.tick++; s.hour = s.tick / 60; const ask = new Set<number>(); for (const n of this.folk()) ask.add(s.who[n].pick); for (const j of s.jobs) j.first = ask.has(j.id);
    if (s.tick % 6 === 0) { if (this.stale) this.renew(); this.turn = s.tick / 6; this.rooms(SLICE); this.dig(SLICE); this.make(SLICE); this.carry(SLICE); if (s.tick % 30 === 0) { this.look(); this.handOut(); } this.live(SLICE); }
    for (const q of [...s.asks]) if (s.tick - q.at >= OBJECT) this.grant(q); this.build(1 / 60); if (s.tick % 30 === 0) this.settle();
  }
  override step(hours: number): void { for (let i = Math.round(hours * 60); i > 0; i--) this.pass(); }
  /** Whether the world can be saved right now: only on the half hours, before anybody gives an order. */
  get round(): boolean { return this.s.tick % 30 === 0; }
  private renew(): void { this.refresh(); this.chart(); this.look(); }
  /** On every half hour whatever is only worked out from the state is worked out afresh, and numbers lose their long tails. A world read from a file at this moment goes on exactly like one that never stopped. */
  private settle(): void {
    const { s } = this; for (const l of [s.stock, s.happy, s.tarred, s.dock, s.dockFlow, s.pile, s.full, s.made, s.pace, s.wait]) trim(l); for (const e of s.edges) { e.left = five(e.left); e.back = five(e.back); e.flow = five(e.flow); e.go = five(e.go); e.come = five(e.come); } for (const l of s.loads) { l.out = five(l.out); l.amt = five(l.amt); l.f = five(l.f); }
    for (const q of s.shops) { q.util = five(q.util); q.full = five(q.full); } for (const j of s.jobs) { j.did = five(j.did); for (const p of j.parts) p.got = five(p.got); for (const t of j.team ?? []) t[2] = five(t[2]); } for (const g of s.grow) if (g) { g.did = five(g.did); for (const k in g.got) g.got[k] = five(g.got[k]); } for (const n in s.who) s.who[n].gave = five(s.who[n].gave);
    if (s.young.length) s.young = s.young.filter((q) => s.tick - q.at < REGRET); this.renew(); this.count(); this.feel();
  }
  /** Ships are as good as their tar, in quarters: so the ways only change when the map of ways is drawn again. */
  protected override slick(n: number): number { return Math.round(this.s.tarred[n] * 4) / 4; }

  // ---------- crews ----------
  /** Everybody's crews go where they were sent, then to what their people began, then to whatever comes next. */
  protected override build(dt: number): void {
    const { s } = this, list = this.queue(), q = list.map((j) => this.ask(j, dt)), room = list.map((j, i) => Math.min(q[i].fit, this.most(j.h))), at = list.map((): [who: number, crews: number][] => []), l = this.folk(), e = this.each(l.length), hands = [...l.map((n): [number, number] => [n, e]), [0, this.land()] as [number, number]], wants = (h: number, j: Job, round: number) => (round > 1 ? true : h > 0 && (round ? j.by === h : s.who[h].pick === j.id)), put = (i: number, h: number, c: number) => { const o = at[i].find((x) => x[0] === h); if (o) o[1] += c; else at[i].push([h, c]); };
    for (let round = 0; round < 3; round++) for (const h of hands) for (let i = 0; i < list.length && h[1]; i++) { if (!room[i] || !wants(h[0], list[i], round)) continue; const c = Math.min(h[1], room[i]); room[i] -= c; h[1] -= c; put(i, h[0], c); }
    const idle: number[] = []; list.forEach((j, i) => { const c = at[i].reduce((t, x) => t + x[1], 0), full = c * dt * q[i].kit, f = full > 0 ? Math.min(1, Math.max(0, q[i].left) / full) : 0; this.work(j, q[i], c, dt); j.crews = c; this.sign(j, at[i], dt * f); if (this.stuck(j, q[i], dt)) idle.push(i); });
    let left = hands.reduce((t, h) => t + h[1], 0); for (const i of idle) { if (!left) break; const j = list[i]; let c = this.byHand(j, left, dt); left -= c; j.crews += c; const by: [number, number][] = []; for (let round = 0; round < 3; round++) for (const h of hands) { if (!c || !h[1] || !wants(h[0], j, round)) continue; const k = Math.min(c, h[1]); h[1] -= k; c -= k; by.push([h[0], k]); } this.sign(j, by, dt, true); }
    this.over(list);
  }
  /** Who is at a job, and how long they have been. */
  private sign(j: Job, l: [who: number, crews: number][], dt: number, more = false): void { const team = (j.team ??= []); if (!more) for (const t of team) t[1] = 0; for (const [n, c] of l) { const t = team.find((x) => x[0] === n); if (t) { t[1] += c; t[2] += c * dt; } else team.push([n, c, c * dt]); } }
  protected override plaque(j: Job): Built {
    const help = (j.team ?? []).filter((t) => t[0] && t[0] !== j.by && t[2] > 0.02).sort((a, b) => b[2] - a[2]).slice(0, 5).map((t) => t[0]), on: number[] = []; for (const e of j.edges) { const { line } = this.s.edges[e]; if (!on.includes(line)) on.push(line); }
    return { ...super.plaque(j), id: j.id, what: j.what, i: j.i, w: j.w, by: j.by ?? 0, help, ...(on.length ? { lines: on } : {}) };
  }
  protected override finish(j: Job): void {
    const { s } = this, by = j.by ?? 0, was = j.edges.map((e): Young['was'][0] => [e, s.edges[e].kind, !!s.edges[e].wide]); super.finish(j); if (j.what === 'works') s.shops[s.shops.length - 1].by = by; if (s.who[by]) s.who[by].done++; for (const [n, , h] of j.team ?? []) if (s.who[n]) s.who[n].gave += h; this.forget(j.id);
    if (j.what !== 'found' && j.what !== 'invent' && j.what !== 'big') s.young.push({ id: j.id, by, at: s.tick, what: j.what, n: j.n, i: j.i, parts: Object.fromEntries(j.parts.map((p) => [p.k, p.need])), was: j.what === 'road' ? was : [] });
  }
  /** Settlers open their first field or pit. The numbers of its lines were kept for them. */
  protected override move(j: Job, site: number): void { this.chart(); this.seq = j.id + 0.5; this.kept = [...(j.keep ?? [])]; const a: Action = { do: 'site', i: site, steps: j.then }, q = this.act(this.sound(a) ? { ...a, steps: undefined } : a); this.kept = []; if (q) { q.by = j.by; q.team = []; } }
  /** Nobody goes to a job any more that is over. */
  private forget(id: number): void { const { who } = this.s; for (const n in who) if (who[n].pick === id) who[n].pick = 0; }

  // ---------- orders ----------
  protected override number(): number { return this.seq; }
  /** The page asks at any moment, so nothing may change here that the minutes go by. */
  private fair<T>(f: () => T): T { const old = this.stale; if (old) { this.refresh(); this.chart(); } const r = f(); this.stale = old; return r; }
  override quote(a: Action): Quote { return this.fair(() => super.quote(a)); }
  /** Whether anybody can get to an end of a way, now or once the way there is finished. */
  reaches(v: number): boolean { return this.fair(() => { for (let n = 0; n < this.P; n++) if (this.s.size[n] && this.D[n * this.V + v] < 90) return true; return this.s.edges.some((e) => e.busy && e.kind === 'none' && (e.a === v || e.b === v)); }); }
  /** What speaks against an order; nothing if it can be done. */
  why(who: number, a: Order): string {
    const { s } = this, p = s.who[who]; if (!who) return a.do === 'call' ? (s.who[a.n] ? '' : 'Nobody has that number') : a.do === 'name' ? (s.size[a.n] || s.names[a.n] ? '' : 'Nobody lives there') : a.do === 'close' || a.do === 'shrink' || a.do === 'stop' ? (this.there(a) ? '' : 'It is gone already') : 'Whoever looks after the world does not build';
    if (a.do === 'call') return 'Everybody chooses their own name'; if (a.do === 'join') return ''; if (!p) return 'Nobody knows you here yet'; if (a.do === 'here') return '';
    if (a.do === 'pick') return !a.id || s.jobs.some((j) => j.id === a.id) ? '' : 'It is finished';
    if (a.do === 'close' || a.do === 'shrink' || a.do === 'stop') return !this.there(a) ? 'It is gone already' : a.do === 'close' && s.shops.some((q) => q.id === a.id && q.first) ? 'The first engine works belongs to everybody, and it stays' : this.whose(a) === who ? '' : little(p, TRUST.tear) || (s.asks.some((q) => alike(q.act, a)) ? 'Somebody has asked for that already' : s.asks.filter((q) => q.by === who).length >= ASKS ? 'The others have not answered yet what you asked before' : '');
    if (a.do === 'yes' || a.do === 'no') { const q = s.asks.find((x) => x.id === a.id); return !q ? 'That is settled already' : a.do === 'yes' ? (q.of === who ? '' : 'Only whoever built it can agree') : q.by === who || q.of === who ? '' : little(p, TRUST.tear); }
    if (a.do === 'undo') { const q = s.young.find((x) => x.id === a.id); return !q || s.tick - q.at >= REGRET ? 'It has stood too long to be taken back' : q.by !== who ? 'Only whoever began it can take it back' : (q.what === 'works' && !s.shops.some((x) => x.id === q.id)) || (q.what === 'steam' && !s.shops.some((x) => x.id === q.i)) ? 'It is gone already' : q.what === 'steam' && this.wheels(q.n) < 1 ? 'Another works uses the stream by now' : q.what === 'harbour' && (s.port[q.n] > 2 || s.jobs.some((j) => j.what === 'cranes' && j.n === q.n)) ? 'Steam cranes belong to it by now' : CITY.has(q.what) && s.grow[q.n] ? 'The town is growing with it already' : q.what === 'road' && !this.loose(q) ? 'Others need it by now' : ''; }
    if (a.do === 'name') { const q = s.built.find((x) => x.what === 'found' && x.i === a.n), j = s.jobs.find((x) => x.what === 'found' && x.i === a.n); return (q ?? j)?.by !== who ? 'Whoever founded a village names it' : q && s.hour - q.hour > NAMING / 60 ? 'People have got used to its name' : ''; }
    return this.sound(a) || this.trust(who, a) || this.quote(a).why;
  }
  /** Why somebody cannot begin something just now, whatever the land says. -1 stands for somebody who has no name here yet. */
  trust(who: number, a: Action): string { const may = this.may(who); return this.begun(who) >= may ? `You can have ${COUNT[may]} jobs open for now, and all of them are` : this.early(who, a); }
  /** New people start with small things: what somebody has not built enough for yet. */
  early(who: number, a: Action): string {
    const need = a.do === 'found' ? TRUST.found : a.do === 'big' ? TRUST.big : a.do === 'road' && (a.to === 'rail' || this.way(a.steps, a.to, a.wide).km > LONG) ? TRUST.long : 0;
    return little(this.s.who[who] ?? { done: 0 }, need);
  }
  /** Whether an order speaks of things that are there. After somebody's work was rolled back, a line may be missing that a later way was to join. */
  private sound(a: Action): string {
    const { s, b } = this, end = (e: End): boolean => ('v' in e ? e.v >= 0 && e.v < s.ends.length : 'line' in e ? this.on(e.line, e.s) >= 0 : 'site' in e ? !!b.sites[e.site] : true), ways = (l: Step[]) => l.every((q) => ('line' in q ? this.on(q.line, q.s0) >= 0 && this.on(q.line, q.s1) >= 0 : end(q.a) && end(q.b))), lost = 'No way leads there';
    if (a.do === 'road') return a.steps.length && ways(a.steps) ? '' : lost; if (a.do === 'site') return s.door[a.i] >= 0 ? '' : a.steps && ways(a.steps) ? '' : lost;
    if (a.do === 'found') { const first = b.sites.some((q) => q.node === a.n && q.good === a.good); return !a.steps || !ways(a.steps) || (!a.steps.length && this.landing(a.n) < 0) || (first && (!a.then || !ways(a.then))) ? lost : ''; } return '';
  }
  /** Does what an order says; the time must have come to its minute. Gives what spoke against it. */
  apply(e: Entry): string {
    if (this.stale) this.renew(); const { s } = this, a = e.act, no = e.off ? 'Taken back' : this.why(e.who, a), end = s.lines.length + lines(a); if (!no) this.obey(e.seq, e.who, a); while (s.lines.length < end) s.lines.push({ pts: [], at: s.hour }); return no;
  }
  private obey(seq: number, who: number, a: Order): void {
    const { s } = this, p = s.who[who]; if (p) p.seen = s.tick;
    if (a.do === 'join') { if (p) p.name = a.name; else s.who[who] = { name: a.name, seen: s.tick, pick: 0, done: 0, gave: 0 }; } else if (a.do === 'here') return; else if (a.do === 'pick') p.pick = a.id;
    else if (a.do === 'close' || a.do === 'shrink' || a.do === 'stop') { const of = this.whose(a); if (of === who || !who) this.tear(a); else s.asks.push({ id: seq, by: who, of, act: a, at: s.tick }); }
    else if (a.do === 'yes') this.grant(s.asks.find((q) => q.id === a.id)!); else if (a.do === 'no') s.asks = s.asks.filter((q) => q.id !== a.id); else if (a.do === 'undo') this.undo(a.id); else if (a.do === 'name') s.names[a.n] = a.name; else if (a.do === 'call') s.who[a.n].name = a.name;
    else { this.seq = seq; const j = this.act(a); if (!j) return; j.by = who; j.team = []; if (a.do === 'found' && a.name) s.names[a.n] = a.name; if (a.do === 'found' && a.then) { j.then = a.then; j.keep = []; for (let i = later(a); i > 0; i--) j.keep.push(s.lines.push({ pts: [], at: s.hour }) - 1); } }
  }

  // ---------- taking away ----------
  /** Whether what is to be taken away is there. */
  private there(a: Tear): boolean { const { s } = this; return a.do === 'close' ? s.shops.some((q) => q.id === a.id) : a.do === 'shrink' ? s.level[a.i] > 0 : s.jobs.some((j) => j.id === a.id); }
  /** Who began it, or who made a field or pit as big as it is. */
  whose(a: Tear): number { const { s } = this; if (a.do === 'close') return s.shops.find((q) => q.id === a.id)?.by ?? 0; if (a.do === 'stop') return s.jobs.find((j) => j.id === a.id)?.by ?? 0; for (let i = s.built.length - 1; i >= 0; i--) if (s.built[i].what === 'site' && s.built[i].i === a.i) return s.built[i].by ?? 0; return 0; }
  private tear(a: Tear): void { if (a.do === 'close') { const q = this.s.shops.find((x) => x.id === a.id); if (q) this.close(q); } else if (a.do === 'shrink') this.shrink(a.i); else { this.stop(a.id); this.forget(a.id); } }
  private grant(q: Ask): void { const { s } = this; s.asks = s.asks.filter((x) => x !== q); if (this.there(q.act)) this.tear(q.act); }
  /** Whether everybody still gets everywhere without a road that has just been built. */
  private loose(q: Young): boolean {
    return this.fair(() => { const { s, P, V } = this, D = this.D.slice(), now = q.was.map(([e]): [Kind, boolean | undefined] => [s.edges[e].kind, s.edges[e].wide]); this.back(q); this.chart(); let ok = true; const stop = (v: number) => { for (let n = 0; n < P; n++) if (s.size[n] && D[n * V + v] < 90 && this.D[n * V + v] > 90) ok = false; }; for (let v = 0; v < P; v++) if (s.size[v]) stop(v); this.b.sites.forEach((_, i) => { if (s.door[i] >= 0 && s.level[i] + s.coming[i]) stop(s.door[i]); }); q.was.forEach(([e], i) => { s.edges[e].kind = now[i][0]; if (now[i][1] === undefined) delete s.edges[e].wide; else s.edges[e].wide = now[i][1]; }); this.chart(); return ok; });
  }
  private back(q: Young): void { for (const [e, kind, wide] of q.was) { const o = this.s.edges[e]; o.kind = kind; if (wide) o.wide = true; else delete o.wide; } }
  /** As if it had never been: whoever began it gets the goods back into the village's store. */
  private undo(id: number): void {
    const { s } = this, q = s.young.find((x) => x.id === id)!; s.young = s.young.filter((x) => x !== q); s.built = s.built.filter((x) => x.id !== id); for (const k in q.parts) s.stock[q.n * G + GI[opts(k)[0]]] += q.parts[k]; if (s.who[q.by]) s.who[q.by].done--;
    if (q.what === 'well') s.well[q.n] = 0; else if (q.what === 'store') { s.store[q.n] = 0; s.stands = s.stands.filter((x) => x.what !== 'store' || x.n !== q.n); } else if (q.what === 'harbour') s.port[q.n] = 1; else if (q.what === 'cranes') s.port[q.n] = 2; else if (q.what === 'site') this.shrink(q.i); else if (q.what === 'works') this.tear({ do: 'close', id }); else if (q.what === 'pump') s.pump[q.i] = 0; else if (q.what === 'steam') delete s.shops.find((x) => x.id === q.i)?.steam; else if (CITY.has(q.what)) { const c = q.what as 'water' | 'sewers' | 'gas' | 'school'; s.civic[q.n] &= ~(CIVIC[c] | (c === 'water' ? CIVIC.pumped : c === 'gas' ? CIVIC.lit : 0)); s.stands = s.stands.filter((x) => x.what !== q.what || x.n !== q.n); } else this.back(q); this.stale = true;
  }
  /** Where a way joins a road that can still be taken back, both halves can be. */
  protected override cut(line: number, at: number): number { const { s } = this, i = this.on(line, at), n = s.edges.length, v = super.cut(line, at); if (s.edges.length > n) for (const q of s.young) { const o = q.was.find((x) => x[0] === i); if (o) q.was.push([n, o[1], o[2]]); } return v; }
}
/** What only a town builds, for everybody in it. */
const CITY = new Set<What>(['water', 'sewers', 'gas', 'school']);
/** What somebody hears who has not built enough yet for what they want. */
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const little = (p: { done: number }, need: number): string => (p.done < need ? `This is for people who have built a little: finish ${COUNT[need - p.done]} more thing${need - p.done === 1 ? '' : 's'} first` : '');
const alike = (a: Tear, b: Tear): boolean => JSON.stringify(a) === JSON.stringify(b);
export type { Turn };

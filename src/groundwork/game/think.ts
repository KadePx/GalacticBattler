// What the land is short of, why, and what would help: the wanted list. A shortage is followed back to its cause,
// link by link, the way the test players of the chains study did it, and every want offers up to three things to do.
import { BOOSTS, BUILD, type Civic, FIRE, GOODS, GROWTH, type Invention, RATE, SPOIL, WAYS, WEAR, type Works } from './rules';
import { deep, DOCK, G, GI, IDEAS, IDS, MAKERS, mains, opts, PUMPED, works, type Action, type Edge, type Job, type Quote, type Step, type World } from './world';

/** none: nobody makes it. lacks: its makers wait for the next link. busy: they cannot make more. full: they lie ready, but the road or the landing is full. far: too little arrives. coming: somebody is building. young: it has only just opened. slow: they make enough, and still somebody waits. */
export type State = 'none' | 'lacks' | 'busy' | 'full' | 'far' | 'coming' | 'young' | 'slow';
/** One link of the chain behind a shortage: a good that is missing, and who makes it, or would. */
export interface Link { good: string; /** The works; empty for what is dug, grown or caught. */ w: string; /** Where, or -1. */ n: number; site: number; state: State; /** The village whose landing is full. */ dock?: number }
/** Something a player can do about it. gain: how much of a load that leaves a arrives at b now, and would arrive then. */
export interface Offer { act: Action; q: Quote; gain?: { good: string; a: number; b: number; before: number; after: number } }
export type Sort = 'water' | 'way' | 'worn' | 'full' | 'good' | 'first' | 'idea' | 'store' | 'harbour' | 'big' | /** Engines that lie ready. */ 'engine' | /** A railway worth building. */ 'rail' | /** Something a town still lacks before it can become a city. */ 'city';
export interface Want { id: string; sort: Sort; n: number; good: string; weight: number; chain: Link[]; offers: Offer[]; /** Jobs that will help. */ coming: number[]; /** What it is wanted for. */ why: string }
type Cause = { chain: Link[]; acts: { act: Action; gain?: Offer['gain'] }[]; coming: number[] };

const weigh = (g: string): number => WEAR[GOODS[g].w] * (GOODS[g].fresh ? SPOIL : 1), LOSS = 0.72, BIG = BUILD.find((b) => b.id === 'firstengine')!, KEYS = [1, 2].map((age) => IDEAS.filter((v) => v.age === age)), LATER = new Set(['cementinv', 'sodainv']);
/** What makes a city of a town, in the order one would build it. */
export const CITY: Extract<Civic, 'water' | 'sewers' | 'gas' | 'school'>[] = ['water', 'sewers', 'gas', 'school'];
const DEPTH = ((): number[] => { const d = MAKERS.map(() => 0); for (let t = 0; t < 6; t++) MAKERS.forEach((w, i) => { for (const k in w.in) for (const c of opts(k)) MAKERS.forEach((v, j) => { if (j !== i && c in v.out) d[i] = Math.max(d[i], Math.min(6, d[j] + 1)); }); }); return d; })(), LAST = MAKERS.map((_, i) => i).sort((a, b) => DEPTH[b] - DEPTH[a]);
/** The works that makes something, best the one that makes it on purpose. */
export const maker = (g: string): Works | undefined => MAKERS.find((w) => mains(w).includes(g)) ?? MAKERS.find((w) => g in w.out);
/** Works of a later age that make the same, only better. */
const BETTER: Record<string, Works[]> = {}; for (const g of IDS) { const l = MAKERS.filter((w) => mains(w).includes(g)); if (l.length > 1) BETTER[g] = l.slice(1).reverse(); }

export class Mind {
  /** Loads an hour that would be wanted, and that could be made. */
  want = new Float64Array(G); can = new Float64Array(G); /** What works stand idle for, less what has only just begun to help. */ idle = new Float64Array(G); batches: Record<string, number> = {}; speed: Record<string, number> = {};
  constructor(readonly w: World) {}

  /** What there is to invent in the age the land is in. Cement and soda have time until trains run. */
  get keys(): Invention[] { return KEYS[this.w.age - 1].filter((v) => !LATER.has(v.id) || this.rolling); }
  /** Whether it is time to think of cities: trains run, or the railway keeps everybody waiting. */
  get rolling(): boolean { const { s } = this.w; return this.w.age > 1 && (!!s.train || (this.w.has('railways') && s.hour - s.done > 150)); }
  /** The works one would build now to have more of something. */
  maker(g: string): Works | undefined { const { w } = this; return (w.age > 1 ? BETTER[g]?.find((m) => w.open(m) && (m.drive !== 'steam' || this.have('engines') >= 1 || w.someone(GI.engines))) : undefined) ?? maker(g); }
  /** How much of something lies about in all places together. */
  have(g: string): number { let q = 0; for (let n = 0; n < this.w.P; n++) q += this.w.s.stock[n * G + GI[g]]; return q; }

  // ---------- who has what ----------
  sources(g: string): number[] { const { s, b } = this.w, l: number[] = []; for (const q of s.shops) if (g in works(q.w).out) l.push(q.n); b.sites.forEach((q, i) => { if (q.good === g && s.level[i] > 0) l.push(q.node); }); return l; }
  /** Who uses it, and how much an hour. */
  users(g: string): [n: number, q: number][] {
    const { w } = this, { s } = w, l: [number, number][] = []; for (const q of s.shops) for (const k in works(q.w).in) if (opts(k).includes(g)) l.push([q.n, works(q.w).in[k] * RATE * w.fast(q)]); for (const j of s.jobs) { if (j.what === 'works') for (const k in works(j.w).in) if (opts(k).includes(g)) l.push([j.n, works(j.w).in[k] * RATE]); for (const p of j.parts) if (opts(p.k).includes(g) && p.got < p.need) l.push([j.n, Math.min(4, (p.need - p.got) / 12)]); }
    for (let n = 0; n < w.P; n++) for (const q of w.needsOf(n)) if (q.any.includes(g)) l.push([n, w.eats(q, n) / 2]); if (!l.length) l.push([s.home, 1]); return l;
  }
  near(n: number, l: number[]): number { let d = 6; for (const m of l) d = Math.min(d, this.w.D[m * this.w.V + n]); return d; }
  /** How far off everybody who uses it is, on average. */
  private mean(n: number, l: [number, number][]): number { let d = 0, q = 0; for (const [m, x] of l) { d += Math.min(8, this.w.D[n * this.w.V + m]) * x; q += x; } return q ? d / q : 0; }
  private helps(j: Job, g: string): boolean { return j.what === 'site' ? this.w.b.sites[j.i].good === g : j.what === 'works' || j.what === 'steam' ? g in works(j.w).out : j.what === 'pump' ? this.w.b.sites[j.i].good === g : j.what === 'found' && j.w === g; }
  /** What is there or being built, in loads an hour. */
  private balance(): void {
    const { w, want, can } = this, { s, b } = w, crews = w.crews(), some = (n: number, z: number) => Math.max(n, z); want.fill(0); can.fill(0); this.speed = {}; this.batches = {}; for (const q of s.shops) this.speed[q.w] = (this.speed[q.w] ?? 0) + RATE * w.fast(q); for (const j of s.jobs) if (j.what === 'works' || j.what === 'steam') this.speed[j.w] = (this.speed[j.w] ?? 0) + RATE * (j.what === 'works' ? w.fast(j) : 1);
    b.sites.forEach((q, i) => { can[GI[q.good]] += (s.level[i] + s.coming[i]) * w.rate(i) * w.boost(q.good) * (this.stuck(i) ? Math.max(0.3, 1 - s.full[i]) : 1) * 2 ** ((-q.far * weigh(q.good)) / WAYS.track.half / 2); });
    for (const j of s.jobs) if (j.what === 'found' && j.w) { const i = b.sites.findIndex((q) => q.node === j.i && q.good === j.w); if (i >= 0) can[GI[j.w]] += w.rate(i) * 0.8; } else if (j.what === 'pump') can[GI[b.sites[j.i].good]] += w.rate(j.i) * s.level[j.i] * PUMPED * 0.8;
    const comes = (n: number, k: string) => Math.max(0.3, Math.max(...opts(k).map((g) => w.reach[n * G + GI[g]])) || LOSS), ask = (k: string, q: number) => { const l = k === FIRE ? (can[GI.coal] > 0 ? ['coal'] : ['timber']) : opts(k).slice(0, 2); for (const g of l) want[GI[g]] += (q * (k === FIRE && g === 'timber' ? 2 : 1)) / l.length; }, far = this.far();
    for (let n = 0; n < w.P; n++) { if (!s.size[n]) continue; const z = some(s.size[n] + (s.grow[n] ? 1 : 0), n === s.home ? 2 : 1); if (z > 1) for (const q of w.needsOf(n, Math.min(4, z))) { const k = q.kinds ? q.kinds[z - 1] : 1, l = q.any.filter((g) => g in GI && (n === s.home || q.basic || this.sources(g).length || far > 1)).slice(0, q.id === 'food' ? Math.max(k, 2) : 1); for (const g of l) want[GI[g]] += w.eats(q, n, z) / LOSS / l.length; } const u = GROWTH[s.size[n] - 1]; if (u && u.to < 5 && (s.grow[n] || (n === s.home && s.size[n] === 1))) for (const k in u.parts) ask(k, (u.parts[k] - (s.grow[n]?.got[k] ?? 0)) / (u.hours * 1.2)); }
    for (const j of s.jobs) for (const p of j.parts) ask(p.k, (p.need - p.got) / comes(j.n, p.k) / (j.what === 'big' ? 50 : 20));
    if (far > 1) { if (!s.done && !s.jobs.some((j) => j.what === 'big')) for (const k in BIG.parts) ask(k, BIG.parts[k] / LOSS / 60); for (const v of this.keys) if (!w.has(v.id) && !s.jobs.some((j) => j.w === v.id)) for (const k in v.parts) ask(k, v.parts[k] / LOSS / 50); }
    ask('planks', 1 + crews * 0.12); ask('stone', 1.5 + crews * 0.15); ask('tools', 0.2 + crews * 0.03); if (far > 0) ask('bricks', 1); if (w.age > 1) { ask('engines', 0.3 + crews * 0.012); ask('bricks', 1.5 + crews * 0.1); if (w.has('railways')) { ask('rails', 4 + crews * 0.12); ask('planks', 2); ask('stone', 3); } const m = this.hopes().length; if (m) { ask('bricks', 2 * m); ask('cement', 0.9 * m); if (w.has('sodainv')) { ask('glass', 0.6 * m); ask('paper', 0.25 * m); } } } for (const x of BOOSTS) if (x.age === 1 && x.id === 'blasted' && w.has('blasting')) for (const g of x.on) if (g in GI) want[GI.powder] += can[GI[g]] * x.per;
    for (const i of LAST) { // old works go on beside better ones
      const v = MAKERS[i]; let q = 0, mine = false; for (const k in v.out) if (k in GI && this.maker(k) === v) { mine = true; let rest = want[GI[k]]; if (w.age > 1) for (const x of s.shops) if (x.w !== v.id && k in works(x.w).out) rest -= works(x.w).out[k] * RATE * w.fast(x) * (s.hour - x.born < 5 ? 0.7 : Math.min(0.85, x.util + 0.1)); q = Math.max(q, rest / v.out[k]); } if (!mine && w.age > 1) q = (this.speed[v.id] ?? 0) * 0.8; if (q <= 0) continue; this.batches[v.id] = q; const at = s.shops.filter((x) => x.w === v.id); for (const k in v.in) ask(k, (q * v.in[k]) / (at.length ? at.reduce((t, x) => t + comes(x.n, k), 0) / at.length : LOSS)); }
    // sums are one thing, idle works another: whatever they stand still for is wanted
    const { idle } = this; idle.fill(0); for (const q of s.shops) { if (!q.lack || q.util > 0.7 || s.hour - q.born < 5) continue; const g = w.best(q.n, q.lack) || opts(q.lack)[0]; idle[GI[g]] += (0.9 - q.util) * works(q.w).in[q.lack] * RATE * w.fast(q) * (q.lack === FIRE && g === 'timber' ? 2 : 1); }
    b.sites.forEach((q, i) => { const g = GI[q.good]; if (idle[g]) idle[g] = Math.max(0, idle[g] - (s.coming[i] + (s.level[i] && s.hour - s.since[i] < 6 ? 1 : 0)) * w.rate(i)); }); for (let g = 0; g < G; g++) if (GOODS[IDS[g]].raw && idle[g] > 0.4) want[g] = Math.max(want[g], can[g] + idle[g]);
  }
  /** How far the land has come: 0 one village and its first wishes, 1 it has grown, 2 what the engine works needs comes into sight. */
  far(): number { const { s } = this.w, z = s.size[s.home]; return z > 1 ? (s.shops.length > 5 || z > 2 ? 2 : 1) : s.hour > 60 && s.shops.length > 5 ? 2 : 0; }

  // ---------- where to put things ----------
  /** The best places to dig or grow more of something. */
  digs(good: string, to = -1): { act: Action; v: number }[] {
    const { w } = this, { s, b } = w, c: [number, number][] = to >= 0 ? [[to, 1]] : this.users(good), k = weigh(good), l: { act: Action; v: number }[] = [], new1 = new Map<number, number>(), full = w.settled();
    b.sites.forEach((q, i) => {
      if (q.good !== good || s.level[i] + s.coming[i] >= q.rich || this.stuck(i)) return; let d: number, act: Action, extra = 0;
      if (s.size[q.node]) { if (w.spare(q.node) < 1) return; d = this.mean(q.node, c); act = { do: 'site', i }; extra = w.free(q.node) < 1 ? 0.5 : s.level[i] ? -0.15 : 0; }
      else { if (full || s.jobs.some((j) => j.what === 'found' && j.i === q.node)) return; let e = 1e9; for (const y of b.ways) { const m = y.a === q.node ? y.b : y.b === q.node ? y.a : -1; if (m >= 0 && s.size[m]) e = Math.min(e, (y.km * y.hard) / WAYS.road.half + this.mean(m, c)); } if (b.places[q.node].coast) for (const y of b.sea) { const m = y.a === q.node ? y.b : y.b === q.node ? y.a : -1; if (m >= 0 && s.size[m] && s.port[m]) e = Math.min(e, y.km / WAYS.sail.half + 0.1 + this.mean(m, c)); } if (e > 1e8) return; d = e; act = { do: 'found', n: q.node, good }; extra = 0.7; }
      const v = Math.min(d, 6) * k + (q.far * k) / WAYS.road.half + extra - 0.08 * q.rich + (1 - w.rate(i) / GOODS[good].rate!) + 0.12 * Math.min(3, this.near(q.node, [s.home])); if (act.do === 'found') { if ((new1.get(q.node) ?? 1e9) <= v) return; new1.set(q.node, v); } l.push({ act, v });
    });
    return l.filter((x) => x.act.do !== 'found' || new1.get((x.act as { n: number }).n) === x.v).sort((x, y) => x.v - y.v);
  }
  /** Whether somebody has looked for room there lately and found none. */
  private full(n: number): boolean { return this.w.s.hour - (this.w.barred.get(`full ${n}`) ?? -1e9) < 60; }
  /** The best places for a works. */
  spots(id: string): { act: Action; n: number; v: number }[] {
    const { w } = this, { s, b } = w, m = works(id), ins = Object.entries(m.in).map(([k, q]) => { const o = opts(k), l = o.flatMap((g) => { const x = this.sources(g); return x.length ? x : b.sites.filter((y) => y.good === g && s.size[y.node]).map((y) => y.node); }); return [l, q * weigh(o[0])] as const; }), outs = mains(m).map((k) => [this.users(k), m.out[k] * weigh(k)] as const), l: { act: Action; n: number; v: number }[] = [];
    for (let n = 0; n < w.P; n++) { if (!s.size[n] || this.full(n) || w.spare(n) < m.hands || (m.only && !m.only.includes(b.places[n].kind)) || (m.drive === 'wheel' && w.wheels(n) < 1)) continue; let v = 0; for (const [x, q] of ins) v += q * this.near(n, x); for (const [x, q] of outs) v += q * Math.min(3, this.mean(n, x)); const kin = s.shops.filter((q) => q.n === n && works(q.w).fam === m.fam).length, soot = w.smoke(n); v += -0.35 * Math.min(3, kin) + (m.smoke ? 0.15 * soot + (s.size[n] > 2 ? 0.9 : 0.5) * Math.max(0, soot + 1 - w.bears(n)) : 0) + (w.free(n) < m.hands ? 0.5 : 0) - 0.15 * s.size[n] + 0.15 * Math.min(3, this.near(n, [s.home])); l.push({ act: { do: 'works', w: id, n }, n, v }); }
    return l.sort((x, y) => x.v - y.v);
  }
  /** A better way for a good: the stretch between two places that is worth most for its work, at most a day's walk of it. */
  link(a: number, n: number, good: string): Cause['acts'][number] | null {
    const { w } = this, { s, b } = w, p = w.path(a, n), k = weigh(good), before = w.arrives(a, n, GI[good]); let best: Step[] | null = null, gain = 0, save = 0;
    if (p) p.via.forEach((e, i) => { if (e < 0) return; const q = s.edges[e]; if (q.kind !== 'track' || q.busy) return; const cut = Math.min(1, 110 / q.km), km = q.km * cut, d = km * Math.sqrt(q.hard) * (1 / WAYS.track.half - 1 / WAYS.road.half), v = d / (6 + km * q.hard * (1 + q.hills)) + (i === p.via.length - 1 || i === 0 ? 1e-4 : 0); if (v > gain) { gain = v; save = d; const l = (q.s1 - q.s0) * cut, end = p.at[i + 1] === q.b; best = [{ line: q.line, s0: end ? q.s1 - l : q.s0, s1: end ? q.s1 : q.s0 + l }]; } });
    const D0 = w.D[a * w.V + n]; let direct = -1, bd = Math.min(D0 - save, D0 * 0.62); b.ways.forEach((y, i) => { if (!((y.a === a && y.b === n) || (y.a === n && y.b === a)) || y.km > 170) return; const d = (y.km * Math.sqrt(y.hard)) / WAYS.road.half; if (d < bd) { bd = d; direct = i; } });
    if (direct >= 0 && !s.jobs.some((j) => j.what === 'road')) { const y = b.ways[direct]; best = [{ a: { v: a }, b: { v: n }, km: y.km, hard: y.hard, hills: y.hills }]; save = D0 - bd; } if (!best) return null;
    return { act: { do: 'road', to: 'road', steps: best, n: w.at(a, 'stone') + (w.makes[a * G + GI.stone] ? 50 : 0) > w.at(n, 'stone') + (w.makes[n * G + GI.stone] ? 50 : 0) && direct >= 0 ? a : undefined }, gain: { good, a, b: n, before, after: w.share(Math.max(0, D0 - save), GI[good]) } };
  }

  /** A road out to a pit or field that most of the harvest does not get back from. */
  private toPit(good: string): Cause['acts'][number] | null {
    const { w } = this, { s, b } = w; let best: Cause['acts'][number] | null = null, worst = 0.62; b.sites.forEach((q, i) => { if (q.good !== good || !s.level[i] || s.door[i] < 0) return; const before = w.arrives(q.node, s.door[i], GI[good]); if (before >= worst) return; const p = w.path(q.node, s.door[i]); if (!p || p.via.some((e) => e < 0 || s.edges[e].busy)) return; const l = p.via.map((e) => s.edges[e]).filter((e) => e.kind === 'track'); if (!l.length) return; const save = l.reduce((t, e) => t + w.length(e, 'track') - w.length(e, 'road'), 0); worst = before; best = { act: { do: 'road', to: 'road', steps: l.map((e) => ({ line: e.line, s0: e.s0, s1: e.s1 })), n: q.node }, gain: { good, a: s.door[i], b: q.node, before, after: w.share(w.D[q.node * w.V + s.door[i]] - save, GI[good]) } }; }); return best;
  }

  /** Whether much of what a field or pit gives waits there, because its road is full. */
  stuck(i: number): boolean { const { s } = this.w, r = this.w.rate(i) * s.level[i]; return r > 0 && s.door[i] >= 0 && s.pile[i] > r * 2.5 && this.packed(this.w.path(this.w.b.sites[i].node, s.door[i])?.via ?? []).length > 0; }
  /** Whether so much of it lies about that more of it would not help. */
  private plenty(good: string): boolean { const { s } = this.w, g = GI[good]; let q = 0; for (let n = 0; n < this.w.P; n++) q += s.stock[n * G + g]; return q > s.pace[g] * 4 + 15; }
  /** What holds up goods on their way from one place to another, if it is something that can be helped: a full landing, or a full road. */
  private jam(a: number, n: number): { dock: number; act: Action } | null {
    const { s } = this.w, p = this.w.path(a, n); if (!p) return null; for (let i = 0; i < p.via.length; i++) if (p.via[i] < 0) for (const v of [p.at[i], p.at[i + 1]]) if (s.port[v] && s.port[v] < (this.w.age > 1 ? 3 : 2) && s.dockFlow[v] > 0.86 * DOCK[s.port[v]]) return { dock: v, act: { do: s.port[v] > 1 ? 'cranes' : 'harbour', n: v } };
    const e = this.packed(p.via)[0], act = e === undefined ? null : this.ease(e); return act && { dock: -1, act };
  }
  /** The stretches among these on which nothing more fits. */
  private packed(via: number[]): number[] { return via.filter((e) => { const q = this.w.s.edges[e]; return e >= 0 && q.kind !== 'none' && Math.max(q.go, q.come) > 0.86; }); }
  /** Makes a full stretch better, with the full ones next to it: a road of a track, a wide road of a road. */
  private ease(e: number): Action | null {
    const { edges } = this.w.s, q = edges[e]; if (!q || q.busy || q.wide || q.kind === 'none') return null; const run = [e], seen = new Set(run); for (const i of run) edges.forEach((o, k) => { if (!seen.has(k) && !o.busy && !o.wide && o.kind === q.kind && Math.max(o.go, o.come) > 0.8 && (o.a === edges[i].a || o.a === edges[i].b || o.b === edges[i].a || o.b === edges[i].b) && run.reduce((t, x) => t + edges[x].km, 0) + o.km < 70) { seen.add(k); run.push(k); } });
    return { do: 'road', to: 'road', steps: run.map((i) => ({ line: edges[i].line, s0: edges[i].s0, s1: edges[i].s1 })), ...(q.kind === 'road' ? { wide: true } : {}) };
  }

  // ---------- why ----------
  /** From something missing to the weakest link: who makes it, do they run, and if not, what do they lack? */
  cause(good: string, n: number, seen = new Set<string>()): Cause {
    const { w } = this, { s, b } = w, g = GI[good], soon = s.jobs.filter((j) => this.helps(j, good)), ids = soon.map((j) => j.id), src = this.sources(good); if (seen.has(good) || seen.size > 6) return { chain: [], acts: [], coming: [] }; seen.add(good);
    let a = -1; for (const m of src) if (a < 0 || w.D[m * w.V + n] < w.D[a * w.V + n]) a = m; const d = a < 0 ? 0 : w.D[a * w.V + n] * weigh(good), road = a >= 0 && a !== n && d > 0.7 && !s.jobs.some((j) => j.what === 'road' && j.edges.some((e) => w.path(a, n)?.via.includes(e))) ? (d > 1.4 && this.rail(a, n, good)) || this.link(a, n, good) : null;
    const jam = a >= 0 && a !== n && s.stock[a * G + g] > 10 ? this.jam(a, n) : null; if (jam) return { chain: [{ good, w: GOODS[good].raw ? '' : maker(good)?.id ?? '', n: a, site: -1, state: 'full', dock: jam.dock }], acts: [{ act: jam.act }], coming: s.jobs.filter((j) => (j.what === 'harbour' || j.what === 'cranes') && j.n === jam.dock).map((j) => j.id) };
    if (GOODS[good].raw) {
      const lost = !!road && d > 1; if (soon.length && !lost) return { chain: [{ good, w: '', n: soon[0].what === 'found' ? soon[0].i : soon[0].n, site: soon[0].what === 'site' ? soon[0].i : -1, state: 'coming' }], acts: [], coming: ids };
      const l = this.digs(good, seen.size > 1 ? n : -1), top = l[0]?.act, short = this.want[g] > this.can[g] * 1.02 + 0.05, pit = this.toPit(good), site = src.length ? b.sites.findIndex((q, i) => q.good === good && s.level[i] > 0 && q.node === a) : top?.do === 'site' ? top.i : -1, tight = site >= 0 && src.length && this.stuck(site) ? this.ease(this.packed(w.path(a, s.door[site])?.via ?? [])[0]) : null, state: State = !src.length ? 'none' : site >= 0 && this.stuck(site) ? 'full' : lost || (pit && !short) || (!short && d > 1.2) || (road && !short) ? 'far' : short ? 'busy' : 'slow', fresh = state === 'slow' ? b.sites.findIndex((q, i) => q.good === good && s.level[i] > 0 && s.hour - s.since[i] <= 5) : -1;
      const close = src.length && d > 0.7 ? this.digs(good, n).filter((x) => { const m = x.act.do === 'site' ? b.sites[x.act.i].node : -1; return m >= 0 && w.D[m * w.V + n] * weigh(good) < d * 0.6; })[0] : undefined;
      const acts = short || !src.length ? l.filter((x, i) => i < 2 && x.v < l[0].v + 1.2).map((x) => ({ act: x.act })) : close ? [{ act: close.act }] : [], ways = [pit, road].filter((x) => x !== null).filter((x) => x.gain!.after > x.gain!.before + 0.07).sort((x, y) => x.gain!.before - y.gain!.before); const pump = short && src.length ? this.pumps(good, n) : []; return { chain: [fresh >= 0 ? { good, w: '', n: b.sites[fresh].node, site: fresh, state: 'young' } : { good, w: '', n: src.length ? a : top?.do === 'site' ? b.sites[top.i].node : top?.do === 'found' ? top.n : -1, site, state }], acts: [...(tight ? [{ act: tight }] : []), ...(state === 'far' ? [...ways, ...(soon.length ? [] : acts)] : [...pump, ...acts, ...ways])], coming: ids };
    }
    const all = s.shops.filter((q) => good in works(q.w).out), m = this.maker(good); if (!m) return { chain: [], acts: [], coming: [] };
    if (!all.length) { // nobody makes it: what would its works need that nobody makes either?
      const l = soon.length ? [] : this.spots(m.id), at = soon[0]?.n ?? l[0]?.n ?? -1; let deep: Cause = { chain: [], acts: [], coming: [] }; for (const k in m.in) { if (opts(k).some((c) => this.sources(c).length)) continue; const c = k === FIRE ? 'timber' : opts(k)[0], sub = this.cause(c, at < 0 ? n : at, new Set(seen)); if (sub.chain.length > deep.chain.length || (sub.chain.length === deep.chain.length && sub.acts.length > deep.acts.length)) deep = sub; }
      const build = w.open(m) ? l.slice(0, 2).filter((x) => x.v < l[0].v + 0.8).map((x) => ({ act: x.act })) : []; return { chain: [{ good, w: m.id, n: at, site: -1, state: soon.length ? 'coming' : 'none' }, ...deep.chain], acts: [...deep.acts.slice(0, 2), ...build], coming: [...ids, ...deep.coming] };
    }
    const hungry = all.filter((q) => q.util < 0.65 && q.lack && s.hour - q.born > 5).sort((x, y) => Number(y.w === m.id) - Number(x.w === m.id) || x.util - y.util), young = all.find((q) => s.hour - q.born <= 5);
    if (hungry.length * 2 >= all.length && hungry.length) { const q = hungry[0], l = opts(q.lack).sort((x, y) => this.near(q.n, this.sources(x)) * weigh(x) - this.near(q.n, this.sources(y)) * weigh(y)), c = l.find((x) => this.sources(x).length) ?? l[0], sub = this.cause(c, q.n, seen); return { chain: [{ good, w: q.w, n: q.n, site: -1, state: 'lacks' }, ...sub.chain], acts: [...(q.w === m.id ? [] : this.better(good, m, n, seen)), ...(soon.length ? [] : this.closer(c, m, all)), ...sub.acts], coming: [...ids, ...sub.coming] }; }
    const more = this.batches[m.id] > (this.speed[m.id] ?? 0) * 1.02 + 0.03 || this.idle[g] > 0.4 || all.every((q) => q.util > 0.85), l = soon.length || !more ? [] : [...this.steam(good, n), ...(m !== maker(good) && !all.some((x) => x.w === m.id) ? this.better(good, m, n, seen) : w.open(m) ? this.spots(m.id).slice(0, 1).map((x) => ({ act: x.act })) : [])], q = all.reduce((x, y) => (w.D[x.n * w.V + n] <= w.D[y.n * w.V + n] ? x : y)), state: State = soon.length ? 'coming' : young ? 'young' : road && (!more || d > 1.2) ? 'far' : more ? 'busy' : 'slow', from = state === 'young' ? young! : q;
    return { chain: [{ good, w: from.w, n: soon[0]?.n ?? from.n, site: -1, state }], acts: road ? (state === 'far' ? [road, ...l] : [...l, road]) : l, coming: ids };
  }

  /** Works near what they use, when all there are stand so far from it that little of it arrives. */
  private closer(c: string, m: Works, all: { n: number }[]): Cause['acts'] {
    const src = this.sources(c), at = (n: number) => this.near(n, src) * weigh(c); if (!src.length || !this.w.open(m)) return []; const d = Math.min(...all.map((x) => at(x.n))); if (d < 1.5) return []; const x = this.spots(m.id).find((y) => at(y.n) < d * 0.5); return x ? [{ act: x.act }] : [];
  }
  /** Works of a newer kind beside old ones that cannot keep up, or first of all what it needs and nobody makes. */
  private better(good: string, m: Works, n: number, seen: Set<string>): Cause['acts'] {
    const { w } = this; if (!w.open(m) || w.s.jobs.some((j) => j.what === 'works' && j.w === m.id) || w.s.shops.some((q) => q.w === m.id && w.s.hour - q.born < 8)) return []; const l: Cause['acts'] = []; for (const k in m.in) if (k !== FIRE && !opts(k).some((c) => this.sources(c).length)) l.push(...this.cause(opts(k)[0], n, new Set([...Array.from(seen), good])).acts.slice(0, 1)); return l.length ? l.slice(0, 2) : this.spots(m.id).slice(0, 1).map((x) => ({ act: x.act }));
  }

  // ---------- steam ----------
  /** Whether there is an engine to spare: more of them than is waited for, or works that have been making some. */
  get spare(): boolean { const { w } = this, { s } = w; if (w.age < 2) return false; let q = this.have('engines') - (w.has('railways') ? 0 : 2); for (const j of s.jobs) for (const p of j.parts) if (p.k === 'engines') q -= p.need - p.got; return q >= 1 || (q > -3 && s.shops.some((x) => 'engines' in works(x.w).out && x.util > 0.12)); }
  /** An old works that could do with an engine: it makes what is short, and does nothing else all day. */
  private steam(good: string, n: number): Cause['acts'] {
    const { w } = this, { s } = w; if (!this.spare) return []; const l = s.shops.filter((q) => !q.steam && works(q.w).drive === 'wheel' && (!good || good in works(q.w).out) && q.util > 0.7 && !s.jobs.some((j) => j.what === 'steam' && j.i === q.id));
    const v = (q: (typeof l)[number]) => q.util + Math.min(1.5, (this.batches[q.w] ?? 0) / ((this.speed[q.w] ?? 0) + 0.1)) - (n < 0 ? 0 : 0.2 * Math.min(4, w.D[q.n * w.V + n])); return l.sort((x, y) => v(y) - v(x)).slice(0, 1).map((q) => ({ act: { do: 'steam', id: q.id } }));
  }
  /** A mine where a pump would help most. */
  private pumps(good: string, n: number): Cause['acts'] {
    const { w } = this, { s, b } = w; if ((good && !deep(good)) || !this.spare) return []; const l = b.sites.flatMap((q, i) => (deep(q.good) && (!good || q.good === good) && s.level[i] > (good ? 0 : 1) && !s.pump[i] && !this.stuck(i) && s.full[i] < 0.4 && !s.jobs.some((j) => j.what === 'pump' && j.i === i) ? [i] : []));
    const v = (i: number) => s.level[i] + (good ? 0 : 2 * Math.min(1.5, this.want[GI[b.sites[i].good]] / (this.can[GI[b.sites[i].good]] + 0.5))) - (n < 0 ? 0 : 0.5 * Math.min(4, w.D[b.sites[i].node * w.V + n])); return l.sort((x, y) => v(y) - v(x)).slice(0, 1).map((i) => ({ act: { do: 'pump', i } }));
  }

  // ---------- railways ----------
  /** Whether anybody can lay rails: they are known, and somebody makes them or some lie about. */
  get tracks(): boolean { return this.w.has('railways') && (this.w.someone(GI.rails) || this.have('rails') > 20); }
  /** A railway straight from a to b, where the board has a way between them and trains can stop at both ends. */
  private rail(a: number, n: number, good: string): Cause['acts'][number] | null {
    const { w } = this, { s, b } = w; if (!this.tracks || !b.places[a].halt || !b.places[n].halt || s.jobs.some((j) => j.what === 'road' && j.to === 'rail')) return null; const y = b.ways.find((q) => (q.a === a && q.b === n) || (q.a === n && q.b === a)); if (!y || y.km > 220 || w.line(a).includes(n)) return null;
    const d = (y.km * Math.sqrt(y.hard)) / WAYS.rail.half; return { act: { do: 'road', to: 'rail', steps: [{ a: { v: a }, b: { v: n }, km: y.km, hard: y.hard, hills: y.hills }], n: this.end(a, n) }, gain: { good, a, b: n, before: w.arrives(a, n, GI[good]), after: w.share(d, GI[good]) } };
  }
  /** The end of a railway that rails get to more easily. */
  private end(a: number, b: number): number { const { reach } = this.w; return reach[a * G + GI.rails] >= reach[b * G + GI.rails] ? a : b; }
  /** Places that trains can come to: people live there, there is room for them, and another such place can be reached by land. */
  stops(): number[] { const { w } = this, { s, b } = w, ok = (n: number) => s.size[n] > 0 && !!b.places[n].halt, l = new Set<number>(); for (const y of b.ways) if (ok(y.a) && ok(y.b)) { l.add(y.a); l.add(y.b); } for (let n = 0; n < w.P; n++) if (!l.has(n) && ok(n) && w.line(n).length > 1) l.add(n); return Array.from(l).sort((x, y) => x - y); }
  /** Railways worth building, the best first: where most is carried over bad ways, for the work it is. After them the rest, which are long, or beside a good way by water: people want trains there, too. */
  lines(): { a: number; n: number; v: number; good: string; last: boolean; act: Action }[] {
    const { w } = this, { s, b } = w, on = new Map<number, number>(), l: { a: number; n: number; v: number; good: string; last: boolean; act: Action }[] = []; for (let n = 0; n < w.P; n++) if (s.size[n] && !on.has(n)) for (const m of w.line(n, true)) on.set(m, n);
    for (const y of b.ways) {
      if (!s.size[y.a] || !s.size[y.b] || !b.places[y.a].halt || !b.places[y.b].halt || on.get(y.a) === on.get(y.b) || s.hour - (w.barred.get(`${Math.min(y.a, y.b)}-${Math.max(y.a, y.b)}`) ?? -1e9) < 80) continue; const p = w.path(y.a, y.b), via = p ? p.via.filter((e) => e >= 0) : [], km = via.reduce((t, e) => t + s.edges[e].km, 0), flow = via.reduce((t, e) => t + s.edges[e].flow * s.edges[e].km, 0) / (km || 1), gain = Math.min(4, w.D[y.a * w.V + y.b]) - (y.km * Math.sqrt(y.hard)) / WAYS.rail.half, last = gain < 0.05 || y.km > 220, save = Math.max(0.05, gain);
      const steps = [{ a: { v: y.a }, b: { v: y.b }, km: y.km, hard: y.hard, hills: y.hills }], { h } = w.way(steps, 'rail'), goes = (n: number) => (w.line(n).length > 1 ? 1 : 0), end = this.end(y.a, y.b), comes = Math.max(0.05, w.reach[end * G + GI.rails]), big = via.reduce((x, e) => (x < 0 || s.edges[e].flow > s.edges[x].flow ? e : x), -1); l.push({ a: y.a, n: y.b, v: (save * (flow + 2 * (s.size[y.a] + s.size[y.b]) + 3 * (goes(y.a) + goes(y.b)))) / (6 + h / comes) / (s.train ? 1 : 1 + h / comes / 15), good: big < 0 || last ? '' : this.most(big), last, act: { do: 'road', to: 'rail', steps, n: end } });
    }
    return l.sort((x, y) => Number(x.last) - Number(y.last) || y.v - x.v);
  }

  // ---------- the wanted list ----------
  /** Everything that is wanted, the most pressing first. */
  wants(): Want[] {
    const { w } = this, { s, b } = w, out: Want[] = [], home = s.home, stage = this.far(); this.balance();
    const add = (id: string, sort: Sort, n: number, weight: number, acts: Cause['acts'], more: Partial<Want> = {}) => { const offers: Offer[] = [], seen = new Set<string>(); for (const { act, gain } of acts) { const k = JSON.stringify(act), q = w.quote(act); if (q.why || seen.has(k) || offers.length > 2) continue; seen.add(k); offers.push({ act, q, gain }); } const chain = more.chain ?? [], coming = more.coming ?? []; if (offers.length || coming.length || more.why === 'now') out.push({ id, sort, n, good: '', weight, chain, offers, coming, why: '', ...more }); };
    const jobs = (what: string, n: number) => s.jobs.filter((j) => j.what === what && j.n === n).map((j) => j.id);
    // where people live: water, a way to the others, a storehouse
    for (let n = 0; n < w.P; n++) {
      const z = s.size[n]; if (!z) continue; const u = w.used(n), me = n === home, full = w.spare(n) < 1, busy = u >= 3 || full; if (b.places[n].coast && s.port[n] === 1 && s.dockFlow[n] > DOCK[1] * (me || busy ? 0.5 : 0.7)) add(`harbour:${n}`, 'harbour', n, 34, [{ act: { do: 'harbour', n } }], { coming: jobs('harbour', n) }); if (w.age > 1 && s.port[n] === 2 && w.packed(n)) add(`cranes:${n}`, 'harbour', n, 14 + (30 * s.dockFlow[n]) / DOCK[2], this.spare || !s.jobs.some((j) => j.what === 'cranes') ? [{ act: { do: 'cranes', n } }] : [], { coming: jobs('cranes', n) }); if (!me && !busy) { if (!s.well[n] && (stage > 0 || u)) add(`water:${n}`, 'water', n, 5 + u - Math.min(4, this.near(n, [home])), [{ act: { do: 'well', n } }], { coming: jobs('well', n) }); continue; } const pull = me ? 60 : (full ? 14 : 0) + u;
      if (!s.well[n]) add(`water:${n}`, 'water', n, 12 + pull * (me ? 1.5 : 1), [{ act: { do: 'well', n } }], { coming: jobs('well', n) });
      else if (z === 1 && s.port[n] < 2 && !w.joined(n)) { const l = this.toOthers(n), road = s.jobs.filter((j) => j.what === 'road' && j.edges.some((e) => s.edges[e].a === n || s.edges[e].b === n)).map((j) => j.id); add(`way:${n}`, 'way', n, 8 + pull * 1.2, road.length || jobs('harbour', n).length ? [] : [...l, ...(b.places[n].coast ? [{ act: { do: 'harbour', n } as Action }] : [])], { coming: [...road, ...jobs('harbour', n)] }); }
      if (z === 2 && !s.store[n] && (me || stage > 1)) add(`store:${n}`, 'store', n, 6 + pull * 0.6, [{ act: { do: 'store', n } }], { coming: jobs('store', n) });
    }
    // goods: what somebody waits for now, and what there will be too little of
    const next = new Set<string>(), key = this.keys.filter((v) => v.key && !w.has(v.id)).map((v) => v.parts), after = (k: string) => { const at = s.shops.filter((q) => opts(k).some((x) => x in works(q.w).out)); if (!opts(k).some((x) => this.sources(x).length)) next.add(opts(k)[0]); else if (w.age > 1 && at.length && at.every((q) => q.util < 0.3 && q.lack && !opts(q.lack).some((x) => this.sources(x).length))) next.add(opts(at[0].lack)[0]); }; if (stage > 1) for (const p of [...key, w.age < 2 ? BIG.parts : w.has('railways') ? { rails: 1 } : { engines: 1 }, ...(w.has('cementinv') ? [{ cement: 1 }] : []), ...(w.has('sodainv') ? [{ glass: 1, paper: 1 }] : [])]) for (const k in p) after(k);
    const miss: [g: number, v: number, n: number, why: string][] = []; for (let g = 0; g < G; g++) { const id = IDS[g], m = this.maker(id), gap = GOODS[id].raw ? this.want[g] / (this.can[g] + 0.5) : m ? (this.batches[m.id] ?? 0) / ((this.speed[m.id] ?? 0) + 0.12) : 0, short = GOODS[id].raw ? this.want[g] > this.can[g] * 1.02 + 0.05 : !!m && (this.batches[m.id] ?? 0) > (this.speed[m.id] ?? 0) * 1.02 + 0.03 && this.want[g] > 0; const v = (s.wait[g] > 0.5 ? 44 + 30 * Math.min(1, s.wait[g] - 0.25) : 0) + (short ? 10 + 22 * (1 - 2 ** (-gap / 3)) : 0) + (next.has(id) ? 30 : 0); if (v) miss.push([g, v, s.wait[g] > 0.25 && s.waitAt[g] >= 0 ? s.waitAt[g] : this.asks(id), s.wait[g] > 0.25 ? 'now' : 'soon']); }
    miss.sort((x, y) => y[1] - x[1]); const told = new Set<string>(); for (const [g, v, n, why] of miss) { const c = this.cause(IDS[g], n), key = c.chain.map((l) => l.good).pop() ?? ''; if (!c.chain.length || told.has(key)) continue; told.add(key); if (why === 'now' && !c.acts.length && !c.coming.length) { const l = c.chain[c.chain.length - 1]; if (l.state !== 'young' && !(l.state === 'slow' && this.plenty(l.good))) c.acts = GOODS[l.good].raw ? this.digs(l.good, l.n).slice(0, 2) : this.spots(l.w).slice(0, 1); } add(`good:${IDS[g]}`, 'good', n, v, c.acts, { good: IDS[g], chain: c.chain, coming: c.coming, why }); }
    // roads on which nothing more fits
    const wide = new Set<number>(); for (const e of s.edges.map((_, i) => i).filter((i) => s.edges[i].kind === 'road' && this.packed([i]).length).sort((x, y) => s.edges[y].flow - s.edges[x].flow)) { if (wide.has(e)) continue; const act = this.ease(e); if (act?.do !== 'road') continue; for (const q of act.steps) if ('line' in q) s.edges.forEach((o, i) => { if (o.line === q.line && o.s0 >= q.s0 - 0.1 && o.s1 <= q.s1 + 0.1) wide.add(i); }); add(`full:${e}`, 'full', s.edges[e].a < w.P ? s.edges[e].a : s.edges[e].b < w.P ? s.edges[e].b : w.quote(act).n, 30 + 12 * Math.min(1, s.edges[e].flow / 40), [{ act }], { good: this.most(e) }); }
    for (const x of this.worn().slice(0, 3)) add(`worn:${x.e}`, 'worn', x.a, x.v, [{ act: x.act }], { good: x.good });
    for (const j of s.jobs) { if (j.first || !j.waits || j.crews || s.hour - j.born < 6 || s.jobs.some((x) => x.first)) continue; const g = GI[w.best(j.n, j.waits) || opts(j.waits)[0]], p = j.parts.find((x) => x.k === j.waits)!; let q = s.hour - j.born > 12 ? s.pace[g] * 8 : 0; for (let n = 0; n < w.P; n++) q += s.stock[n * G + g] * w.arrives(n, j.n, g); if (q > (p.need - p.got) * 1.2) add(`first:${j.id}`, 'first', j.n, j.what === 'big' ? 60 : 47, [{ act: { do: 'first', id: j.id } }], { good: IDS[g] }); }
    // engines that lie ready, and railways
    if (this.spare && this.have('engines') >= 1 && !s.jobs.some((j) => j.what === 'steam' || j.what === 'pump')) { const none = !s.shops.some((q) => q.steam) && !s.pump.some((x) => x); add('engine', 'engine', s.shops.find((q) => q.first)?.n ?? home, none ? 46 : 16, [...this.steam('', -1), ...this.pumps('', -1)], { good: 'engines' }); }
    if (this.tracks) { const open = s.jobs.filter((j) => j.what === 'road' && j.to === 'rail').map((j) => j.id), l = this.lines(); if (!s.train) add('rail', 'rail', l[0]?.a ?? home, 66, open.length ? [] : l.slice(0, 3).map((x) => ({ act: x.act })), { good: l[0]?.good ?? '', coming: open }); else if (open.length < 2) for (const x of l.slice(0, 2)) add(`rail:${x.a}-${x.n}`, 'rail', x.a, x.last ? 4 : 10 + 26 * (1 - 2 ** (-x.v / 1.2)), [{ act: x.act }], { good: x.good, why: x.last ? 'last' : '' }); }
    // what towns lack before they can become cities; what nobody makes the goods for can wait a little
    this.hopes().forEach((n, i) => CITY.forEach((c, k) => { if (c === 'gas' ? w.gas(n) : w.civic(n, c)) return; const acts: Action[] = c === 'water' ? [...(b.places[n].spring ? [{ do: 'water' as const, n, hill: true as const }] : []), { do: 'water', n }] : [{ do: c, n }], { parts } = w.quote(acts[acts.length - 1]), poor = Object.keys(parts).some((p) => !opts(p).some((g) => w.someone(GI[g]) || this.have(g) > parts[p])); add(`city:${c}:${n}`, 'city', n, 42 - 3 * i - 2 * k - (poor ? 14 : 0), jobs(c, n).length ? [] : acts.map((act) => ({ act })), { coming: jobs(c, n) }); }));
    // ideas, and the big project
    if (stage > 0) for (const v of this.keys) { if (w.has(v.id)) continue; const on = s.jobs.filter((j) => j.w === v.id).map((j) => j.id), hub = this.hub(v.parts), ok = Object.keys(v.parts).every((k) => opts(k).some((g) => { let q = 0; for (let n = 0; n < w.P; n++) q += s.stock[n * G + GI[g]]; return q > v.parts[k] * 0.6 || w.someone(GI[g]); })); if (on.length || ok) add(`idea:${v.id}`, 'idea', hub, v.key ? 52 : 30, on.length ? [] : [{ act: { do: 'invent', id: v.id, n: hub } }], { coming: on }); }
    if (!s.done) { const on = s.jobs.filter((j) => j.what === 'big').map((j) => j.id); if (on.length || this.keys.every((v) => !v.key || w.has(v.id))) add('big', 'big', this.hub(), 90, on.length ? [] : [{ act: { do: 'big', n: this.hub() } }], { coming: on }); }
    const held = new Set(out.flatMap((q) => (q.sort === 'good' ? q.offers.flatMap((o) => (o.act.do === 'harbour' || o.act.do === 'cranes' ? [o.act.n] : [])) : []))); return out.filter((q) => q.sort !== 'harbour' || !held.has(q.n)).sort((x, y) => y.weight - x.weight);
  }
  /** Old tracks that much goes over: making a road of them saves most for its work. */
  worn(): { e: number; a: number; v: number; good: string; act: Action }[] {
    const { w } = this, { s } = w, l: { e: number; a: number; v: number; good: string; act: Action }[] = []; s.edges.forEach((e, i) => { if (e.kind !== 'track' || e.busy || e.flow < 0.4) return; const tight = Math.max(e.go, e.come) > 0.86 ? 14 : 0; const cut = Math.min(1, 110 / e.km), k = (e.flow * Math.sqrt(e.hard) * (1 / WAYS.track.half - 1 / WAYS.road.half)) / ((0.06 + 1.5 / (e.km * cut)) * e.hard * (1 + e.hills)); if (k < 0.12 && !tight) return; const a = e.a < w.P ? e.a : e.b < w.P ? e.b : w.quote({ do: 'road', to: 'road', steps: [{ line: e.line, s0: e.s0, s1: e.s1 }] }).n; l.push({ e: i, a, v: 10 + 24 * (1 - 2 ** (-k / 0.8)) + tight, good: this.most(i), act: { do: 'road', to: 'road', steps: [{ line: e.line, s0: e.s0, s1: e.s0 + (e.s1 - e.s0) * cut }] } }); }); return l.sort((x, y) => y.v - x.v);
  }
  /** What most of the carts on a stretch carry. */
  private most(e: number): string { const sum = new Float64Array(G); for (const q of this.w.s.loads) if (q.via.includes(e)) sum[q.g] += q.out; const g = sum.indexOf(Math.max(...sum)); return sum[g] > 0 ? IDS[g] : ''; }
  /** Towns that could be the next cities, the likeliest first: those with most of what it takes, then content ones that have trains, a spring in the hills above them or gas in their streets. Every climate gets its turn. */
  hopes(): number[] {
    const { w } = this, { s, b } = w; if (!this.rolling || !w.has('cementinv')) return []; const had: Record<string, number> = {}, l: { n: number; v: number }[] = [], out: number[] = [];
    for (let n = 0; n < w.P; n++) { const { kind, spring } = b.places[n]; if (s.size[n] > 3 || (s.size[n] === 3 && s.grow[n])) { had[kind] = (had[kind] ?? 0) + 1; continue; } if (s.size[n] < 3 || (this.full(n) && (!w.gas(n) || !w.civic(n, 'school')))) continue; let v = 2 * s.happy[n] - 1.2 * Math.max(0, w.smoke(n) - w.bears(n) - 1) + (w.line(n).length > 1 ? 1.2 : 0) + (spring && spring.km < 40 ? 0.6 : 0) + (n === s.home ? 0.8 : 0) + 0.3 * Math.min(3, w.used(n) / 4); for (const c of CITY) if (c === 'gas' ? w.gas(n) : w.civic(n, c)) v += 2.5; for (const j of s.jobs) if (j.n === n && CITY.some((c) => c === j.what)) v += 2.5; l.push({ n, v }); }
    for (let m = Math.min(3, 1 + Math.floor(w.crews() / 14)); m > 0 && l.length; m--) { let k = 0, top = -1e9; l.forEach((q, i) => { const { kind } = b.places[q.n], v = q.v - 1.8 * (had[kind] ?? 0); if (v > top) { top = v; k = i; } }); const [{ n }] = l.splice(k, 1), { kind } = b.places[n]; had[kind] = (had[kind] ?? 0) + 1; out.push(n); } return out;
  }
  /** The place that suits a big thing best: a grown one that most ways lead to. */
  hub(parts?: Record<string, number>): number { const { w } = this, { s } = w; let b = s.home, v = -1e9; if (parts) { for (let n = 0; n < w.P; n++) { if (!s.size[n]) continue; let x = n === s.home ? 0.8 : 0; for (const k in parts) x -= parts[k] * 0.1 * Math.min(6, Math.min(...opts(k).map((g) => this.near(n, this.sources(g)) * weigh(g)))); if (x > v) { v = x; b = n; } } return b; } for (let n = 0; n < w.P; n++) { if (!s.size[n]) continue; let d = 0, c = 0; for (const q of s.shops) { d += Math.min(4, w.D[q.n * w.V + n]); c++; } const x = s.size[n] * 1.5 - (c ? d / c : 0) + (n === s.home ? 0.6 : 0) + (s.port[n] > 1 ? 0.2 : 0); if (x > v) { v = x; b = n; } } return b; }
  /** Who asks for it most. */
  private asks(g: string): number { const l = this.users(g).sort((a, b) => b[1] - a[1]); return l[0]?.[0] ?? this.w.s.home; }
  /** Roads from a village to its neighbours, the quickest to build first. */
  private toOthers(n: number): Cause['acts'] {
    const { w } = this, { s, b } = w, l: { act: Action; v: number }[] = []; for (let m = 0; m < w.P; m++) { if (m === n || !s.size[m]) continue; const p = w.path(n, m); if (!p || p.via.some((e) => e < 0) || p.at.slice(1, -1).some((v) => v < w.P)) continue; const steps = p.via.map((e): Edge => s.edges[e]).filter((e) => e.kind === 'track').map((e) => ({ line: e.line, s0: e.s0, s1: e.s1 })), q = w.way(steps, 'road'); if (q.km > 230) continue; const act: Action = { do: 'road', to: 'road', steps, n }; l.push({ act, v: q.h - (b.places[m].town >= 0 ? 0 : -1) - 2 * this.worth(n, m) }); }
    if (!l.length) for (const y of b.ways) { const m = y.a === n ? y.b : y.b === n ? y.a : -1; if (m < 0 || !s.size[m] || y.km > 200) continue; const act: Action = { do: 'road', to: 'road', steps: [{ a: { v: n }, b: { v: m }, km: y.km, hard: y.hard, hills: y.hills }], n }; l.push({ act, v: w.quote(act).h }); }
    return l.sort((x, y) => x.v - y.v).slice(0, 2);
  }
  /** Whether one place has what the other lacks. */
  private worth(a: number, c: number): number { const has = (n: number) => new Set(this.w.b.sites.filter((q) => q.node === n).map((q) => q.good)), A = has(a), C = has(c); let v = 0; for (const g of ['timber', 'coal', 'ironore', 'stone']) if (C.has(g) && !A.has(g)) v++; return v; }
}

// What a player is about to do: one move, other ways of doing it, what it takes, and where it would lie on the land.
// Nothing is built before the button is pressed; until then all of it can be changed as often as one likes.
import { PLAN } from '../footprint';
import { hypot } from '../paper';
import type { Pt } from '../types';
import type { More } from './early';
import type { Finder, Goal, Mode } from './find';
import type { Hands } from './hands';
import type { Trace } from './marks';
import type { Moves } from './moves';
import type { Others } from './others';
import { lookOf, modelOf } from './place';
import { spotOf } from './plots';
import type { Stage } from './stage';
import type { Mind, Offer } from './think';
import { house, works, type Action, type Quote, type Way, type World } from './world';

/** A move with everything filled in: the way it takes, the ground it stands on, what it costs. */
export interface Worked { act: Action; q: Quote; fresh: Pt[][]; old: Pt[][]; bridges: number }
/** One way of doing it. done: worked out; null where the land has no way or no room for it. */
export interface Choice { act: Action; mode?: Mode; done?: Worked | null }
export interface Tools { world: World; mind: Mind; moves: Moves; finder: Finder; stage: Stage; more: More; hands: Hands; /** Everybody else, in the shared world. */ crowd?: Others }

const MODES: Mode[] = ['cheap', 'quick', 'flat'], ring = (x: number, y: number, r: number): Pt[] => Array.from({ length: 30 }, (_, i) => [x + Math.cos(i * 0.2094) * r, y + Math.sin(i * 0.2094) * r]);
const same = (a: Action, b: Action): boolean => JSON.stringify(a) === JSON.stringify(b);
/** Two ways that nobody could tell apart by what they take. */
const alike = (a: Choice, b: Choice): boolean => { const p = a.done, q = b.done; if (!p || !q) return !p && !q; const near = (x: number, y: number) => Math.abs(x - y) <= 0.02 * Math.max(x, y) + 0.05; return near(p.q.km ?? 0, q.q.km ?? 0) && near(p.q.h, q.q.h) && Object.keys(p.q.parts).every((k) => near(p.q.parts[k], q.q.parts[k] ?? 0)); };

export class Plan {
  choices: Choice[] = []; /** All ways of doing it; those that come out the same are shown once. */ private all: Choice[] = []; i = 0; /** Points a way is to go through. */ over: Pt[] = []; /** For a way between two things that are there: from where to where, and what it is to be. */ ends: [Goal, Goal] | null = null; to: Way = 'road'; /** What it was to be at first: what is promised about it holds only for that. */ private meant: Way = 'road'; private stamp = -1;
  /** acts: the move, and others to choose from. Without others the plan looks for some itself. */
  constructor(private t: Tools, acts: Action[], private hope?: Offer['gain'], ends?: [Goal, Goal]) {
    const [a] = acts, { mind, world } = t, { s, b } = world, others = (l: Action[]) => { this.choices = [a, ...l.filter((x) => !same(x, a))].slice(0, 3).map((act) => ({ act })); };
    if (ends || (a.do === 'road' && a.steps.length === 1 && !('line' in a.steps[0]) && !a.steps[0].pts)) { const q = a.do === 'road' ? a.steps[0] : undefined; this.ends = ends ?? (q && 'a' in q && 'v' in q.a && 'v' in q.b ? [{ place: q.a.v }, { place: q.b.v }] : null); if (a.do === 'road') this.to = this.meant = a.to; this.choices = MODES.map((mode) => ({ act: a, mode })); }
    else if (acts.length > 1) others(acts.slice(1));
    else if (a.do === 'site') others(mind.digs(b.sites[a.i].good).map((x) => x.act));
    else if (a.do === 'works') others(mind.spots(a.w).map((x) => x.act));
    else if (a.do === 'found' && a.good) others(mind.digs(a.good).map((x) => x.act));
    else if (a.do === 'big') others(s.size.flatMap((z, n) => (z > 2 ? [{ do: 'big', n } as Action] : [])));
    else if (a.do === 'water') others(a.hill ? [{ do: 'water', n: a.n }] : b.places[a.n].spring ? [{ do: 'water', n: a.n, hill: true }] : []);
    else this.choices = [{ act: a }];
    this.all = this.choices; this.renew(); if (this.ends) this.best();
  }
  /** Where nothing is left to do for the way that is shown first, the first one that can be laid is shown. */
  private best(): void { if (!this.done?.q.why) return; const k = this.choices.findIndex((c) => c.done && !c.done.q.why); if (k >= 0) this.i = k; }
  get now(): Choice { return this.choices[this.i]; }
  /** What it will be good for. */
  get gain(): Offer['gain'] { return this.to === this.meant ? this.hope : undefined; }
  /** What can be laid between the two: trains go only where people live, and not where they go already. */
  get kinds(): Way[] { const { world: w, mind } = this.t, [a, b] = this.ends ?? [], halt = (e?: Goal) => !!e && 'place' in e && !!w.b.places[e.place].halt, rail = this.to === 'rail' || (mind.tracks && halt(a) && halt(b) && !w.line((a as { place: number }).place, true).includes((b as { place: number }).place)); return rail ? ['track', 'road', 'rail'] : ['track', 'road']; }
  /** Makes it another kind of way. Points it was to go through count no more where trains run along other ground. */
  turn(to: Way): void { if (to === this.to) return; if (to === 'rail' || this.to === 'rail') this.over = []; this.to = to; this.renew(); this.best(); }
  get done(): Worked | null { return this.now.done ?? null; }
  /** Works out every choice anew, because the land has changed or because a way is to go somewhere else. */
  renew(): void {
    const was = this.choices[this.i]; this.stamp = this.t.world.s.hour; for (const c of this.all) c.done = this.work(c);
    if (this.ends) { const out: Choice[] = []; for (const c of this.all) if (!out.some((o) => alike(o, c))) out.push(c); this.choices = out; this.i = Math.max(0, out.findIndex((o) => o === was || alike(o, was))); }
    if (!this.done) { const k = this.choices.findIndex((c) => c.done && !c.done.q.why); if (k >= 0) this.i = k; }
  }
  /** What things cost and whether they can be done still changes while one thinks. The ways stay as they are, so nothing jumps about. */
  look(): boolean { const { world } = this.t; if (world.s.hour - this.stamp < (world.many ? 0.01 : 0.2)) return false; this.stamp = world.s.hour; for (const c of this.choices) if (c.done) c.done.q = world.quote(c.done.act); return true; }
  private work(c: Choice): Worked | null {
    const { world, moves, finder } = this.t; if (this.ends) { const r = finder.find(this.ends[0], this.ends[1], c.mode ?? 'cheap', this.to, this.over); if (!r || !r.steps.length) return null; const act: Action = { do: 'road', to: this.to, steps: r.steps, ...(c.act.do === 'road' && c.act.n !== undefined ? { n: c.act.n } : {}) }; return { act, q: world.quote(act), fresh: r.fresh, old: r.old, bridges: r.bridges }; }
    const act = moves.dress(c.act, c.mode ?? 'cheap', this.over); return act && { act, q: world.quote(act), fresh: moves.fresh.map((l) => [...l]), old: moves.old.map((l) => [...l]), bridges: moves.bridges };
  }
  /** Whether a tap on the land can move it. */
  get moves(): boolean { return !!this.ends || !!house(this.now.act); }
  /** The player points somewhere: a way goes through there, a building stands there. Gives false where that cannot be. */
  point(x: number, y: number): boolean {
    if (this.ends) { const q = this.snap(x, y), was = this.over; if (!q) return false; this.over = [...was, q].slice(-3); this.sort(); this.renew(); if (this.choices.some((c) => c.done)) return true; this.over = was; this.renew(); return false; }
    const { stage, world } = this.t, a = house(this.now.act); if (!a) return false; let n = a.n, d = 1e9; this.t.more.lots.towns.forEach((t, i) => { if (!t || !world.s.size[i]) return; const e = hypot(t.cx - x, t.cy - y) / (t.reach + 4); if (e < d) { d = e; n = i; } }); if (d > 1.7) return false;
    const q = stage.places.near(n, lookOf(a), x, y); if (!q) return false; const act = { ...a, n, x: q.x, y: q.y, th: q.th }, k = this.choices.findIndex((c) => 'n' in c.act && c.act.n === n && c !== this.now); if (n !== a.n && k >= 0) this.i = k; this.now.act = act; this.now.done = this.work(this.now); return true;
  }
  /** Where a way can go through that is wanted here. */
  private snap(x: number, y: number): Pt | null { const g = this.t.finder.near([x, y], this.to === 'rail'); return !g ? null : Array.isArray(g) ? g : this.spot(g); }
  /** Points to go through, in the order one comes past them. */
  private sort(): void { if (this.over.length < 2 || !this.ends) return; const [a] = this.ends.map((e) => this.spot(e)); if (a) this.over.sort((p, q) => hypot(p[0] - a[0], p[1] - a[1]) - hypot(q[0] - a[0], q[1] - a[1])); }
  private before: Pt[] | null = null;
  /** Drags a point along; let go of, it comes to rest where the way really passes, or goes back to where it was if none does. */
  steer(k: number, x: number, y: number, last = false): boolean {
    if (!this.over[k]) return false; this.before ??= [...this.over]; if (!last) { this.over[k] = [x, y]; this.now.done = this.work(this.now); return true; } // while it moves only the way that is chosen follows
    const was = this.before, q = this.snap(x, y); this.before = null; if (q) { this.over[k] = q; this.renew(); if (this.choices.some((c) => c.done)) return true; } this.over = was; this.renew(); return false;
  }
  /** Takes a point away. */
  forget(k: number): void { this.over.splice(k, 1); this.renew(); }
  /** Where an end of a way is. */
  spot(e: Goal): Pt | null { const { more, world } = this.t; if ('place' in e) { const t = more.lots.towns[e.place], h = this.to === 'rail' && world.b.places[e.place].halt; if (h) return [h.x, h.y]; return t ? [t.cx, t.cy] : [world.b.places[e.place].x, world.b.places[e.place].y]; } if ('site' in e) return more.lots.plots[e.site].gate; return this.t.moves.piece(e.line, e.s, e.s + 0.1)[0] ?? null; }

  /** What it looks like on the land. */
  shape(d = this.done): Trace[] {
    if (!d) return []; const { act: a } = d, { more, stage, world } = this.t, no = d.q.why ? ' no' : '', l: Trace[] = [...d.old.map((pts) => ({ pts, c: 'old' })), ...d.fresh.map((pts) => ({ pts, c: 'fresh' }))], area = (pts: Pt[], c = 'ground') => { l.push({ pts, c: c + no, shut: true }); };
    const plot = (m: string, at: { x: number; y: number; th: number }) => { const f = PLAN[m]; if (!f) return; const [w, z, ox, oz] = f; area([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => spotOf(at, ox + (u * w) / 2, oz + (v * z) / 2))); };
    const h = house(a); if (h && h.x !== undefined) plot(lookOf(h), { x: h.x, y: h.y!, th: h.th ?? 0 }); if (a.do === 'water' && a.hill) { const pts = world.b.places[a.n].spring?.pts ?? []; if (pts.length) { l.push({ pts, c: 'flow', tint: '#5fd0e6' }); area(ring(...pts[0], 1)); area(ring(...pts[pts.length - 1], 1.1)); } } if (a.do === 'sewers') for (const pts of stage.places.mains(a.n)) l.push({ pts, c: 'fresh' }); const shop = a.do === 'steam' ? world.s.shops.find((q) => q.id === a.id) : undefined; if (shop) plot(modelOf({ w: shop.w }), shop); if (a.do === 'pump') for (const h of more.lots.plots[a.i].pump?.things ?? []) plot(h.m, h);
    if (a.do === 'site') { const { parts } = more.lots.plots[a.i], p = parts[Math.min(parts.length - 1, world.s.level[a.i] + world.s.coming[a.i])]; for (const f of p?.fields ?? []) area(f.q, 'field'); for (const h of p?.things ?? []) if (PLAN[h.m] && !['cow', 'sheep', 'haystack', 'stump', 'skiff'].includes(h.m)) plot(h.m, h); for (const [x, y, r] of p?.fell ?? []) area(ring(x, y, r), 'field'); if (p && !p.fields.length && !p.fell.length) area(ring(more.lots.plots[a.i].x, more.lots.plots[a.i].y, 1.6), 'field'); }
    if (a.do === 'found') { const t = more.lots.towns[a.n]; if (t) area(ring(t.cx, t.cy, 5)); } if (a.do === 'well') { const v = stage.villages[a.n]; if (v) area(ring(...stage.wellAt(v), 0.7)); } if (a.do === 'harbour') { const b = more.lots.towns[a.n]?.bay; if (b) area(ring(b.x + Math.cos(b.a), b.y + Math.sin(b.a), 1.8)); } if (a.do === 'cranes') { const b = more.lots.towns[a.n]?.bay; if (b) plot('cranes', { x: b.x, y: b.y, th: -b.a }); }
    return l;
  }
  /** Everything that ought to be in sight while one thinks about it. */
  places(): Pt[] {
    const p: Pt[] = this.shape().flatMap((t) => t.pts), a = this.done?.act ?? this.now.act, { lots } = this.t.more; for (const e of this.ends ?? []) { const q = this.spot(e); if (q) p.push(q); } const n = a.do === 'site' || a.do === 'pump' ? this.t.world.b.sites[a.i].node : a.do === 'steam' ? this.t.world.s.shops.find((q) => q.id === a.id)?.n ?? -1 : 'n' in a && a.n !== undefined ? a.n : -1, t = n >= 0 && a.do !== 'road' ? lots.towns[n] : null; if (t) p.push([t.cx, t.cy]); return p;
  }
  /** Works and sites that will be closed to free the hands this needs: they have had next to nothing to do. */
  closes(): string[] {
    const { world } = this.t, d = this.done, a = d?.act; if (!a || (a.do !== 'site' && a.do !== 'works') || d.q.why) return []; const n = d.q.n, need = a.do === 'site' ? 1 : works(a.w).hands; let free = world.free(n); const out: string[] = []; for (const l of world.lazy(n)) { if (free >= need) break; free += l.hands; out.push(l.shop ? works(l.shop.w).name.toLowerCase() : `site:${world.b.sites[l.i].good}`); } return out;
  }
}

// What stands on the land, kept in step with the world: villages that grow a street at a time, farms and pits,
// works rising inside their scaffolding, and villages nobody had founded before. The world knows nothing of it;
// this looks at the world every frame and shows what has changed. A saved game is shown the same way, all at once.
import * as THREE from 'three';
import { type Foot, footprint, PLAN, touch } from '../footprint';
import type { Picture } from '../gfx/render';
import { meadow, NEVER } from '../gfx/shapes';
import { setTown, TOWNS } from '../gfx/uniforms';
import { pave, paveBlock, type Rect } from '../maps';
import { BD, BW, clamp, H, hypot, rng, ROUND, spotOn, TILE, toMap, toPlan, topY, W } from '../paper';
import type { Ready } from '../prepare';
import { STYLE } from '../style';
import type { Pt, Town } from '../types';
import { Aqueducts } from './arches';
import { bed, UNDER } from './bed';
import { Courses } from './course';
import { CITY } from './citymodels';
import type { More } from './early';
import { Flock, type Stood } from './flock';
import { platform } from './halts';
import { TINT } from './icons';
import { type Front, Lines } from './lines';
import { CHIMNEYS } from './models';
import { modelOf, Places, streets } from './place';
import { facing, type Part, row, spotOf, type Thing } from './plots';
import { type Piece, Pool } from './pool';
import { GOODS, GROWTH } from './rules';
import { sheet, wet } from './terrain';
import { type Home, Wild, within } from './wild';
import { GI, housed, IDS, type Job, opts, plan, type World } from './world';

/** Walls and roof of works, by what they belong to; the sheets of the kit have the same colours. */
export const DRESS: Record<string, [wall: string, roof: string]> = { sawmill: ['#f4dfc2', '#3f7d7c'], brickworks: ['#fbf3e4', '#c9443c'], forge: ['#e8dcc6', '#4a3f5e'], smithy: ['#fbf3e4', '#4a3f5e'], grainmill: ['#fff4e0', '#e9b949'], saltery: ['#dfe9e4', '#39708a'], stockyard: ['#f0c7a4', '#b63d45'], woolmill: ['#fbf3e4', '#8a4a6b'], powdermill: ['#f7e6b8', '#d9533f'], tarkiln: ['#f4dfc2', '#39505e'], storehouse: ['#f7e6b8', '#c9443c'], engineworks: ['#c65f48', '#3c3350'], cokeovens: ['#e9dcc4', '#c9443c'], blastfurnace: ['#c65f48', '#2f8f88'], rollingmill: ['#d3775c', '#3f7d7c'], coppersmelter: ['#c65f48', '#2f8f88'],
  cementworks: ['#eef0ee', '#5f7f9c'], sodaworks: ['#fbf3e4', '#d9733f'], glassworks: ['#f4dfc2', '#2f938b'], soapworks: ['#fff4e0', '#e0738c'], cottonmill: ['#c9695a', '#3d4f7a'], ragpaper: ['#fbf3e4', '#3f7f9c'], waterworks: ['#c65f48', '#2f6f8a'], gasworks: ['#b9523f', '#3c3350'], school: ['#c9614c', '#e9b949'] };
/** next: the next thing on its town's list. stand: blocks that are there; mine: those that something of the game stands on, shops: works among it, city: new blocks of a city. homes: the houses a founded village has on each. later: what comes to a founded village, and when. */
export interface Village { n: number; t: Town; y: number; next: number; stand: Set<number>; mine: Set<number>; shops: Set<number>; city: Set<number>; homes: Map<number, { q: Stood; lamp: number }[]>; later: { at: number; b: number; things: Thing[] }[]; port: number; jetty: Stood | null; moor: Stood[]; /** What it has by the water and on its square; null where there was no copy left to show it. */ has: Partial<Record<Own, Stood | null>>; /** Whether lamps stand along its streets, and whether they burn; those of a founded village. */ gas: boolean; lit: boolean; lamps: { b: number; post: Stood | null; x: number; y: number; gy: number; glow: number }[] }
type Own = 'well' | 'quay' | 'pier';
/** Things that come together while a farm or pit is laid out. */
interface Item { things: Thing[]; fields: number[]; fell: [x: number, y: number, r: number][] }
interface Level { items: Item[]; shown: number; stood: Stood[]; base: number; quads: Pt[][]; smoke: number[]; lamp: number; done: boolean }
/** A works, storehouse or engine works, or the place where one is being built. */
interface House { m: string; x: number; y: number; th: number; n: number; gy: number; body: Stood | null; frame: Stood[]; goods: (Stood | null)[]; smoke: number[]; lamp: number; done: boolean; seen: number; /** The boiler and chimney that an old works has got, and whether it is under steam. */ flue: Stood | null; hot: boolean }

/** How many pieces of street are dug open for the sewers, one after another. */
const DIGS = 5;
/** What comes later to something that stands already: a pump house beside a mine, steam cranes on a quay. */
interface Extra { stood: (Stood | null)[]; tall: number[]; smoke: number[] }

export class Stage {
  /** The clock of what appears: one unit is twenty seconds. It stands still while nothing comes or goes. */
  now = 1; /** How much of the present minute is over. The rules of the shared world look once a minute; until then what crews do glides from what it was to what it is. */ part = 1; private steps = new Map<number, [was: number, now: number]>(); private until = 1.2; private first = true; private round = 0; private wooded = false; private houses = false;
  /** Blocks that the streets of a town are just coming to. far: how far they still have to spread, from 1 to 0. */
  private reach: { t: Town; b: { i: number; j: number }; at: Pt; far: number }[] = [];
  readonly villages: (Village | null)[] = []; readonly places: Places; readonly ways: Courses; readonly lines: Lines; readonly wild: Wild; readonly flock: Flock;
  /** Where the crews of every job are. */
  readonly fronts = new Map<number, Front>(); /** A village has been founded: it wants a name. */ named: (n: number, t: Town) => void = () => {}; /** A place has become bigger. */ ranked: (n: number, t: Town) => void = () => {}; private ranks: number[] = [];
  private more: More; private refs: ((id: number, goes: boolean) => void)[]; private spot: ((id: number) => [x: number, y: number])[]; private levels = new Map<number, Level>(); private fields: Pool; private built = new Map<string, House>(); private camps = new Map<number, Stood[]>(); private heights = new Map<string, number>(); private numbers: number; private pumped = new Map<number, Extra>(); private lifts = new Map<number, Extra>(); private rails = -1; private founts = new Map<number, Extra>(); private towers = new Map<number, Extra>(); private springs = new Map<number, Extra>(); private digs = new Map<number, Extra>(); private outs = new Map<number, Extra>(); private blocks = new Map<number, Extra>(); private water: Aqueducts; private stops = new Map<number, { stood: (Stood | null)[]; ends: (Stood | null)[]; smoke: number[]; lamp: number }>(); private gates = new Map<string, Stood | null>();

  constructor(private pic: Picture, private ready: Ready, private world: World) {
    const { shapes: S, life: L } = ready, { tools } = pic.props, more = (this.more = ready.more as More), { clocks } = more; this.numbers = L.towns.length; let first = L.smoke.length; while (first > 0 && L.smoke[first - 1].on === 0) first--;
    this.flock = new Flock(S, L, tools, () => this.now, more.lamps, first); this.places = new Places(more, world, (n) => this.villages[n]?.y ?? 0); this.wild = new Wild(S, tools, () => this.gone(), (trees) => this.changed(trees));
    this.ways = new Courses(world, more); this.lines = new Lines(S, tools, pic.paints, pic.U, world, this.ways, this.wild, (x, y) => this.paved(x, y)); this.fields = new Pool(tools, pic.paints.field, meadow([]) as unknown as Piece, true, 4000); this.water = new Aqueducts(tools, pic.paints, world, more, this.ways, this.wild);
    // how each list of the clocks is changed: something comes, or it goes
    const ox = W / 2 - 0.5, oy = H / 2 - 0.5, send = (g: THREE.BufferGeometry, k: string, from: number, n: number) => { const q = g.getAttribute(k) as THREE.BufferAttribute; q.addUpdateRange(from, n); q.needsUpdate = true; }; this.spot = [];
    this.refs = clocks.keys.map((k, q) => {
      if (k[0] === 'h') { const c = S.houses[k.slice(1)]; this.spot[q] = (i) => [c.a[i * 4] + ox, c.a[i * 4 + 2] + oy]; return (i, goes) => { if (goes) c.b[i * 4 + 3] = Math.min(c.b[i * 4 + 3], this.gone()); else c.b[i * 4 + 2] = this.at(this.jig(i) * 0.05); this.changed(); }; }
      if (k[0] === 'w') { const p = S.woods[Number(k.slice(1))]; this.spot[q] = (i) => [p.aP[i * 4] + ox, p.aP[i * 4 + 2] + oy]; return (i, goes) => { if (goes) p.aR[i * 4 + 3] = Math.min(p.aR[i * 4 + 3], this.gone()); else p.aR[i * 4 + 2] = this.at(this.jig(i) * 0.05); this.changed(true); }; }
      if (k === 'field') { const { aT, aM } = S.fields; this.spot[q] = (i) => [aM[i * 60] + ox, aM[i * 60 + 2] + oy]; return (i, goes) => { const v = goes ? this.gone() : this.at(0.02); for (let c = i * 80; c < i * 80 + 80; c += 4) if (goes) aT[c + 1] = Math.min(aT[c + 1], v); else aT[c] = v; send(tools.fields, 'aT', i * 80, 80); this.changed(); }; }
      if (k === 'lamp') { const { position: P, aO } = S.lamps; this.spot[q] = (i) => [P[i * 3] + ox, P[i * 3 + 2] + oy]; return (i, goes) => { aO[i * 2] = goes ? -Math.max(0.001, this.gone()) : this.first ? 0 : this.now + 0.03; send(tools.lamps, 'aO', i * 2, 2); this.changed(); }; }
      if (k === 'post') { const { a, b } = S.posts; this.spot[q] = (i) => [a[i * 4] + ox, a[i * 4 + 2] + oy]; return (i) => { b[i * 4 + 2] = this.at(0); send(tools.posts, 'iB', i * 4, 4); this.changed(); }; }
      if (k === 'road') { const { position: P, aS } = S.lines; this.spot[q] = (i) => [P[i * 3] + ox, P[i * 3 + 2] + oy]; return (i) => { aS[i * 3 + 2] = this.gone(); send(tools.lines, 'aS', i * 3, 3); this.changed(); }; }
      if (k === 'smoke') { this.spot[q] = (i) => [L.smoke[i].x + ox, L.smoke[i].z + oy]; return (i) => { L.smoke[i].at = this.at(0); this.changed(); }; }
      this.spot[q] = () => [-99, -99]; return () => {};
    });
  }
  /** Hours of work that have gone into a job, as far as one can see. */
  private did(j: Job): number { if (!this.world.many) return j.did; const q = this.steps.get(j.id); if (!q) { this.steps.set(j.id, [j.did, j.did]); return j.did; } if (q[1] !== j.did) { q[0] = q[1]; q[1] = j.did; } return q[0] + (q[1] - q[0]) * this.part; }
  /** When something that comes now is there, and when something that goes now is gone. */
  private at(later = 0): number { if (this.first) return 0; const t = this.now + 0.06 + later; this.until = Math.max(this.until, t + 0.02); return t; }
  private gone(): number { if (this.first) return -9; this.until = Math.max(this.until, this.now + 0.08); return this.now; }
  private changed(trees = false): void { this.houses = true; if (trees) this.wooded = true; }
  private jig(i: number): number { return ((i * 0.618034) % 1 + 1) % 1; }

  /** Lets everything that is on its way in or out be there at once. */
  settle(): void { this.now = this.until + 0.1; }

  /** How many dots high the picture is, for what must stay visible from far away. */
  size(tall: number): void { this.lines.size(tall); this.water.size(tall); }

  /** Whether streets cover a point. */
  paved(x: number, y: number): boolean { for (const v of this.villages) { if (!v) continue; const { t } = v; if (Math.abs(x - t.cx) + Math.abs(y - t.cy) > t.reach * 1.5 + 8) continue; const [u, w] = toPlan(t, x, y); for (const b of v.stand) { const q = t.blocks[b]; if (Math.abs(u - q.i * BW) < BW / 2 + 0.3 && Math.abs(w - q.j * BD) < BD / 2 + 0.3) return true; } } return false; }
  /** Whether a way of the player's lies there. */
  private trodden(x: number, y: number): boolean { return this.more.busy[Math.round((y + 0.5) * 2 - 0.5) * W * 2 + Math.round((x + 0.5) * 2 - 0.5)] === 3; }

  /** Looks at the world and shows what is new. dt: seconds since the last time. */
  sync(dt: number): void {
    const { s } = this.world; if (this.now < this.until) this.now += dt / 20; this.round++;
    for (let n = 0; n < s.size.length; n++) if (s.size[n]) { const v = this.villages[n] ?? this.enter(n); this.grow(v, dt); if (this.ranks[n] !== s.size[n]) this.ranked(n, v.t); this.ranks[n] = s.size[n]; }
    this.lines.sync(); this.raise(); this.till(); this.pumps(); this.halts(); this.civics(dt); this.work(); this.spread(dt);
    if (this.houses || this.wooded) this.pic.props.touch(this.wooded); this.houses = this.wooded = this.first = false;
  }

  // ---------- villages ----------
  /** A village comes onto the map: one of the land's own at the start, or one that has just been founded. */
  private enter(n: number): Village {
    const t = this.more.lots.towns[n]!, v: Village = (this.villages[n] = { n, t, y: -1, next: 0, stand: new Set(), mine: new Set(), shops: new Set(), city: new Set(), homes: new Map(), later: [], port: 0, jetty: null, moor: [], has: {}, gas: false, lit: false, lamps: [] }); if (t.k >= 0 && t.k < this.ready.life.towns.length && this.ready.life.towns[t.k] === t) return v;
    if (this.numbers >= TOWNS) { t.k = TOWNS - 1; return v; } const { U } = this.pic, r = rng(n * 17 + 3), st = STYLE[t.kind], o = this.ready.blocks, k = (t.k = this.numbers++); setTown(U, k, t, Math.max(0, ...this.more.grid.doors[n].flatMap((d) => d.tail.map((p) => Math.abs(sheet(...p) - t.level))))); U.uTB.value[k].w = 0;
    t.blocks.forEach((b, i) => { o[k * 256 + (b.j + 8) * 16 + b.i + 8] = !i ? 1 : i < 3 ? 2 : 3 + Math.round(b.t * 200); }); this.ship('uBl', o, 256, 1, [0, k, 256, k + 1]); this.ship('uAux', this.ready.paving, W * 2, 4, pave(this.ready.paving, t, true));
    // the square, two rows of cottages, and what comes later
    const q = t.blocks[0], to = (u: number, w: number) => toMap(t, q.i * BW + u, q.j * BD + w), turn = (u: number, w: number) => facing(t, q.i * BW + u, q.j * BD + w), any = (l: string[]) => l[Math.floor(r() * l.length)], put = (m: string, u: number, w: number, more: Partial<Thing> = {}): Thing => { const [x, y] = to(u, w); return { m, x, y, th: turn(u, w), s: 1, ...more }; };
    const green = put('church', 0.72, -0.42, { s: 1.05, w: st.w[0], r: st.r[0], o: 0.01 }); if (sheet(green.x, green.y) === sheet(...to(0, 0))) v.later.push({ at: 0.2, b: 0, things: [green] }); v.later.push({ at: 0, b: 0, things: [[0.52, 0.42], [0.98, 0.42]].map(([u, w], i) => put('stall', u, w, { w: '#fff6e6', r: ['#d9533f', '#2f938b'][i], o: 0.5 })) }, { at: 0, b: 0, things: [put(t.kind === 'dry' ? 'flatroof' : t.kind === 'hot' ? 'veranda' : 'ell', -0.95, -0.3, { w: any(st.w), r: any(st.r), o: 0.05 })] }); if (t.blocks.length > 5) v.later.push({ at: 0.42, b: 0, things: [put('hall', -1.02, 0.55, { w: st.w[1], r: st.r[1], s: 0.8, o: 0.07 })] });
    t.blocks.forEach((b, i) => { if (!i) return; for (const h of row(t, b, r, i > 5 ? 0.4 : 0.1, i < 3 ? 0 : b.t)) v.later.push({ at: h.at ?? 0, b: i, things: [h] }); }); for (const h of this.more.climbs[n].homes) v.later.push({ ...h, b: -1 }); v.later.sort((a, b) => a.at - b.at);
    // people walk its streets
    const coat = this.ready.life.crowd; t.blocks.forEach((b, i) => { const many = i ? 5 : 9, y = topY(sheet(...toMap(t, b.i * BW, b.j * BD))); for (let e = 0; e < many; e++) coat.push({ t, b: i < 3 ? { ...b, t: 0 } : b, s0: 0, L: ROUND, all: true, s: r() * ROUND, v: (0.1 + r() * 0.1) * (r() < 0.5 ? 1 : -1), o: (r() - 0.5) * 0.36, y, w: '', r: '', h: 0.92 + r() * 0.22, old: i < 3 && e < 4 }); });
    this.named(n, t); return v;
  }
  /** Hands a part of a map to the graphics chip. */
  private ship(map: 'uBl' | 'uAux', px: Uint8Array, wide: number, ch: 1 | 4, [x0, y0, x1, y1]: Rect): void {
    const w = x1 - x0, h = y1 - y0, to = this.pic.U[map].value; if (!to || w <= 0 || h <= 0) return; const o = new Uint8Array(w * h * ch); for (let y = 0; y < h; y++) o.set(px.subarray(((y0 + y) * wide + x0) * ch, ((y0 + y) * wide + x1) * ch), y * w * ch);
    const t = new THREE.DataTexture(o, w, h, ch === 1 ? THREE.RedFormat : THREE.RGBAFormat); t.unpackAlignment = 1; this.pic.R.copyTextureToTexture(t, to, null, new THREE.Vector2(x0, y0)); t.dispose();
  }
  private grow(v: Village, dt: number): void {
    const { s } = this.world, { t, n } = v, had = v.y; let y = streets(this.world, n); if (!this.first && had >= 0) y = Math.min(y, had + dt * 0.02);
    if (y > had) {
      v.y = y; this.pic.U.uTB.value[t.k].w = y; const L = t.k < this.more.clocks.towns.length ? this.more.clocks.towns[t.k] : null; if (L) for (; v.next < L.t.length && L.t[v.next] <= y; v.next++) this.beat(v, L.key[v.next], L.id[v.next]); else for (; v.next < v.later.length && v.later[v.next].at <= y; v.next++) { this.settleIn(v, v.later[v.next]); }
      t.blocks.forEach((b, i) => { if ((i < 3 || b.t <= y) && !v.stand.has(i)) this.street(v, i); });
    }
    // water, and the harbour
    const { own } = this.more.clocks, S = this.ready.shapes, mine = (m: Own) => (t.k < this.more.clocks.towns.length ? own[m][t.k] : -1), wake = (m: Own, make: () => Thing) => { const i = mine(m); if (i < 0) v.has[m] = this.flock.add(make(), this.at()); else { const { b } = S.houses[m]; b[i * 4 + 2] = this.at(); b[i * 4 + 3] = NEVER; v.has[m] = { m, i }; } this.changed(); };
    const rest = (m: Own) => { const q = v.has[m]; if (q === undefined) return; delete v.has[m]; if (q && mine(m) >= 0) S.houses[m].b[q.i * 4 + 3] = this.gone(); else if (q) this.flock.off(q, this.gone()); this.changed(); }; // somebody has taken it back
    if (!s.well[n] || this.world.civic(n, 'water')) rest('well'); else if (v.has.well === undefined) { const [x, y2] = this.wellAt(v); wake('well', () => ({ m: 'well', x, y: y2, th: facing(t, t.blocks[0].i * BW, t.blocks[0].j * BD + 0.46), s: 1, w: '#e6dccb', r: STYLE[t.kind].r[0], o: 0.3 })); }
    const { bay } = t; if (!bay || !this.world.b.places[n].coast) return; const c = Math.cos(bay.a), q = Math.sin(bay.a), job = s.jobs.find((j) => j.what === 'harbour' && j.n === n), port = s.port[n];
    if (port === 1 && !v.jetty) { v.jetty = this.flock.add({ m: 'jetty', x: bay.x + c * 0.6, y: bay.y + q * 0.6, th: -bay.a, s: 1, gy: 0.2, o: 0.2 }, this.at()); this.changed(); }
    if (port < 2 && !(job && job.did > job.h * 0.3)) rest('quay'); else if (v.has.quay === undefined) wake('quay', () => ({ m: 'quay', x: bay.x, y: bay.y, th: -bay.a, s: 1, gy: bay.h ?? topY(1), o: 0.02 }));
    if (port < 2) rest('pier'); else if (v.port < 2) { if (v.jetty) { this.flock.off(v.jetty, this.gone()); v.jetty = null; } wake('pier', () => ({ m: 'pier', x: bay.x + c * 1.5, y: bay.y + q * 1.5, th: -bay.a, s: 1, gy: 0.2, o: 0.02 })); } v.port = port;
    const lift = port > 2 ? undefined : s.jobs.find((j) => j.what === 'cranes' && j.n === n), gy = bay.h ?? topY(1); this.extra(this.lifts, n, port > 2 ? 1 : lift ? Math.max(0.05, this.share(lift)) : 0, () => [{ m: 'cranes', x: bay.x, y: bay.y, th: -bay.a, s: 1, gy, o: 0.02 }], () => CHIMNEYS.cranes.map((h) => { const [x, y] = spotOf({ x: bay.x, y: bay.y, th: -bay.a }, h.x, h.z); return { x, y, gy, up: h.y, small: h.small }; }));
  }
  /** Where a village has its well. */
  wellAt(v: Village): Pt { const { t } = v, i = t.k < this.more.clocks.towns.length ? this.more.clocks.own.well[t.k] : -1, { a } = this.ready.shapes.houses.well; return i >= 0 ? [a[i * 4] + W / 2 - 0.5, a[i * 4 + 2] + H / 2 - 0.5] : toMap(t, t.blocks[0].i * BW, t.blocks[0].j * BD + 0.46); }
  /** One thing on a town's list has its moment. What would stand where works are now, or on a road, stays away. */
  private beat(v: Village, key: number, id: number): void {
    const q = key >> 1, goes = !!(key & 1), name = this.more.clocks.keys[q]; if (!goes && ((name === 'post' && !v.gas) || (name === 'lamp' && !v.lit))) return; if (!goes && name !== 'lamp' && name !== 'post') { const [x, y] = this.spot[q](id); if ((v.mine.size && v.mine.has(this.places.block(v.t, x, y))) || this.trodden(x, y)) return; } this.refs[q](id, goes);
  }
  /** A house with a lantern at its door, in a village that has been founded. */
  private settleIn(v: Village, { b, things }: Village['later'][number]): void {
    if (b < 0) { this.perch(things); return; } if (v.mine.has(b)) return; const l = v.homes.get(b) ?? []; v.homes.set(b, l); for (const h of things) { if (this.trodden(h.x, h.y)) continue; const at = this.at(this.jig(h.x * 97) * 0.05), q = this.flock.add(h, at); if (!q) continue; let lamp = -1; if (PLAN[h.m] && h.m !== 'stall' && h.m !== 'church') { const e = h.m === 'veranda' ? 0.46 : 0.38; lamp = this.flock.light(h.x + Math.sin(h.th) * e, h.y + Math.cos(h.th) * e, h.gy ?? topY(sheet(h.x, h.y)), 0.2, at); } l.push({ q, lamp }); this.changed(); }
  }
  /** A house on the terraces with the lane before it, or steps between two of them. They stand only where nothing else does; a new house takes the place of an old one. */
  private perch(things: Thing[]): void {
    const [h] = things, f = footprint(h.m, h.x, h.y, h.th, h.s), c = Math.sin(h.th), e = Math.cos(h.th); if (!this.places.ground.clear(f)) return; const at = this.at(this.jig(h.x * 97) * 0.05), house = this.flock.add(h, at); if (!house) return; this.evict(f, 0); const stood = [house, ...things.slice(1).map((q) => this.flock.add(q, at))], door = things.length < 2 ? -1 : this.flock.light(h.x + c * 0.4, h.y + e * 0.4, topY(sheet(h.x, h.y)), 0.2, at);
    this.wild.round(f.x + c * 0.15, f.y + e * 0.15, hypot(f.w, f.d) + 0.2); const home: Home = { foot: f, there: true, go: () => { if (!home.there) return; home.there = false; for (const q of stood) if (q) this.flock.off(q, this.gone()); if (door >= 0) this.flock.dark(door, this.now); this.changed(); } }; this.wild.homes.push(home); this.changed();
  }
  /** Houses on the terraces go where something is built. */
  private evict(f: Foot, more = 0.12): void { const room = { ...f, w: f.w + more, d: f.d + more }; for (const h of this.wild.homes) if (h.there && touch(h.foot, room)) h.go(); }
  /** Streets come round one more block: trees and roads there go. */
  private street(v: Village, i: number): void { const { t } = v, b = t.blocks[i], u = b.i * BW, w = b.j * BD, at = toMap(t, u, w); v.stand.add(i); if (i > 2) this.reach.push({ t, b, at, far: this.first ? 0 : 1 }); if (t.k >= this.more.clocks.towns.length) this.wild.block(t, u, w, BW / 2 + 0.3, BD / 2 + 0.3, at); if (!this.first) this.lines.cover(at[0], at[1], 4); }
  /** Paving spreads round the blocks that streets have come to, within a second. */
  private spread(dt: number): void {
    if (!this.reach.length) return; const all = new Map<Town, Rect>(), px = this.ready.paving;
    for (const q of this.reach) { q.far = Math.max(0, q.far - dt); const [a, b, c, d] = paveBlock(px, q.t, q.b, q.at, q.far * 2), o = all.get(q.t) ?? [a, b, c, d]; all.set(q.t, [Math.min(a, o[0]), Math.min(b, o[1]), Math.max(c, o[2]), Math.max(d, o[3])]); }
    for (const r of all.values()) this.ship('uAux', px, W * 2, 4, r); this.reach = this.reach.filter((q) => q.far > 0);
  }
  /** A block is taken for works, or for the new blocks of a city, before its time. A city paves its blocks from wall to wall. */
  private occupy(v: Village, i: number, paved = false): void {
    const { t } = v, b = t.blocks[i], u = b.i * BW, w = b.j * BD, at = toMap(t, u, w), o = this.ready.blocks, k = t.k * 256 + (b.j + 8) * 16 + b.i + 8; v.mine.add(i); o[k] = paved ? 1 : 2; this.ship('uBl', o, 256, 1, [0, t.k, 256, t.k + 1]); this.wild.block(t, u, w, BW / 2 + 0.25, BD / 2 + 0.25, at);
    const L = t.k < this.more.clocks.towns.length ? this.more.clocks.towns[t.k] : null; if (L) for (let p = 0; p < L.t.length; p++) { const key = L.key[p], goes = key & 1, name = this.more.clocks.keys[key >> 1]; if (p < v.next ? goes || name[0] !== 'h' : !goes) continue; const [x, y] = this.spot[key >> 1](L.id[p]); if (this.places.block(t, x, y) === i) this.refs[key >> 1](L.id[p], true); } // what was to go goes now, and houses that stand there already as well
    for (const { q, lamp } of v.homes.get(i) ?? []) { this.flock.off(q, this.gone()); if (lamp >= 0) this.flock.dark(lamp, this.now); this.changed(); } v.homes.delete(i);
    if (!v.stand.has(i)) this.street(v, i);
  }
  /** Works are gone: the block is free again for whatever the town had meant for it. */
  private release(v: Village, i: number): void { v.mine.delete(i); const { clocks } = this.more, L = v.t.k < clocks.towns.length ? clocks.towns[v.t.k] : null; if (L) for (let p = 0; p < v.next; p++) { const q = L.key[p] >> 1, name = clocks.keys[q], [x, y] = this.spot[q](L.id[p]); if (name[0] !== 'h' || this.places.block(v.t, x, y) !== i) continue; if (!(L.key[p] & 1)) this.ready.shapes.houses[name.slice(1)].b[L.id[p] * 4 + 3] = NEVER; this.beat(v, L.key[p], L.id[p]); } else for (let p = 0; p < v.next; p++) if (v.later[p].b === i) this.settleIn(v, v.later[p]); }

  // ---------- works, storehouses, the engine works ----------
  private raise(): void {
    const { s } = this.world, now = this.round; const see = (m: string, q: { n: number; x: number; y: number; th: number }, share: number, job: Job | null, on: number, steam = 0) => {
      if (!PLAN[m]) return; const key = `${m} ${q.n} ${q.x.toFixed(2)} ${q.y.toFixed(2)}`; let h = this.built.get(key); if (!h) { this.built.set(key, (h = { m, x: q.x, y: q.y, th: q.th, n: q.n, gy: topY(sheet(...this.middle(m, q))), body: null, frame: [], goods: [], smoke: [], lamp: -1, done: false, seen: 0, flue: null, hot: false })); this.ground(h); } h.seen = now; this.show(h, share, job, on); if (steam || h.flue) this.heat(h, steam);
    };
    for (const q of s.shops) { const j = q.steam ? null : s.jobs.find((x) => x.what === 'steam' && x.i === q.id); see(q.w, q, 1, null, q.util, q.steam ? 1 : j ? this.share(j) : 0); } for (const q of s.stands) see(modelOf(q), q, 1, null, q.what === 'gas' ? (this.world.lit(q.n) ? 1 : 0) : q.what === 'water' ? (s.stock[q.n * IDS.length + GI.coal] > 0.02 ? 1 : 0.1) : 1); for (const j of s.jobs) if (housed(j)) see(modelOf(j), j, this.share(j), j, 0);
    for (const [k, h] of this.built) if (h.seen !== now) { this.built.delete(k); const t = this.gone(); for (const q of [h.body, h.flue, ...h.frame, ...h.goods]) if (q) this.flock.off(q, t); for (const i of h.smoke) this.flock.clear(i); if (h.lamp >= 0) this.flock.dark(h.lamp, this.now); const v = this.villages[h.n], b = v ? this.places.block(v.t, ...this.middle(h.m, h)) : -1; if (v && b >= 0 && v.shops.delete(b)) this.release(v, b); this.changed(); }
  }
  /** How much of a job is done, as long as it is not finished. */
  private share(j: Job): number { return clamp(this.did(j) / j.h, 0, 0.995); }
  /** An old works gets a steam engine: its boiler and chimney rise beside the wheel. */
  private heat(h: House, steam: number): void {
    const { flock } = this; if (!steam) { if (h.flue) flock.off(h.flue, this.gone()); h.flue = null; this.changed(); return; } if (!h.flue) { h.flue = flock.add({ m: 'flue', x: h.x, y: h.y, th: h.th, s: 1, sy: 0.05, gy: h.gy, o: 0.03 }, this.at()); this.changed(); } if (h.flue && flock.rise(h.flue, steam >= 1 ? 1 : 0.05 + 0.95 * steam)) this.changed();
    if (steam >= 1 && !h.hot) { h.hot = true; for (const c of CHIMNEYS.flue) { const [X, Y] = spotOf(h, c.x, c.z); h.smoke.push(flock.smoke(X, Y, h.gy, c.y, c.small, this.at(0.02))); } }
  }
  /** The middle of the ground a building covers. */
  private middle(m: string, q: { x: number; y: number; th: number }): Pt { const f = footprint(m, q.x, q.y, q.th, 1); return [f.x, f.y]; }
  /** How high a model is. */
  private high(m: string): number { let h = this.heights.get(m); if (h === undefined) { h = 0; const p = this.ready.shapes.models[m].position; for (let i = 1; i < p.length; i += 3) h = Math.max(h, p[i]); this.heights.set(m, h); } return h; }
  /** Makes room for a building: a block of its village, or a piece of open land. */
  private ground(h: House): void { const v = this.villages[h.n], f = footprint(h.m, h.x, h.y, h.th, 1), b = v ? this.places.block(v.t, f.x, f.y) : -1; if (v && b >= 0) { v.shops.add(b); if (!v.mine.has(b) || v.city.has(b)) this.occupy(v, b); return; } this.places.ground.mark(f, 0.2); this.wild.round(f.x, f.y, hypot(f.w, f.d) + 0.4); this.evict(f); }
  private show(h: House, share: number, job: Job | null, on: number): void {
    const { flock } = this, [w, d, ox, oz] = PLAN[h.m], at = (a: number, b: number) => spotOf(h, ox + a, oz + b), many = Math.max(1, Math.round(w / d)), size = Math.max(w / many, d) + 0.1, sy = share >= 1 ? 1 : 0.05 + 0.95 * Math.min(1, share * 1.04), poles = (this.high(h.m) * sy + 0.25) / size;
    if (job) {
      if (!h.frame.length) for (let i = 0; i < many; i++) { const [x, y] = at((i - (many - 1) / 2) * size, 0), q = flock.add({ m: 'pegs', x, y, th: h.th, s: size, gy: h.gy, o: 0.04 }, this.at()); if (q) h.frame.push(q); this.changed(); }
      if (share > 0 && h.frame.length === many) for (let i = 0; i < many; i++) { const [x, y] = at((i - (many - 1) / 2) * size, 0), q = flock.add({ m: 'scaffold', x, y, th: h.th, s: size, sy: poles, gy: h.gy, w: '#fff4e0', r: '#d9503f', o: 0.04 }, this.at(0.02)); if (q) h.frame.push(q); this.changed(); }
      for (let i = many; i < h.frame.length; i++) if (flock.rise(h.frame[i], poles)) this.changed();
      // what has been brought lies in stacks in front of it, and gets less as it is built in
      job.parts.slice(0, 6).forEach((p, i, l) => { const lies = clamp(p.got / p.need - share, 0, 1) * Math.min(1, 0.4 + p.need / 60), q = h.goods[i]; if (lies > 0.04 && !q) { const [x, y] = at(((i + 0.5) / l.length - 0.5) * (w + 0.2), d / 2 + 0.2); h.goods[i] = flock.add({ m: 'stack', x, y, th: h.th + (this.jig(i + h.x) - 0.5) * 0.5, s: 0.8, sy: 0.3 + lies, gy: h.gy, w: TINT[opts(p.k)[0]] ?? '#e9b949', o: 0.4 }, this.at(i * 0.01)); this.changed(); } else if (q && lies <= 0.01) { flock.off(q, this.gone()); h.goods[i] = null; this.changed(); } else if (q && flock.rise(q, 0.3 + lies)) this.changed(); });
    }
    if (!h.body && share > 0) { const c = DRESS[h.m] ?? ['#fbf3e4', '#c9443c']; h.body = flock.add({ m: h.m, x: h.x, y: h.y, th: h.th, s: 1, sy, gy: h.gy, w: c[0], r: c[1], o: 0.015 }, this.at()); this.changed(); } if (h.body && flock.rise(h.body, sy)) this.changed();
    if (share >= 1 && !h.done) {
      h.done = true; const t = this.gone(); for (const q of [...h.frame, ...h.goods]) if (q) flock.off(q, t); h.frame = []; h.goods = []; const [x, y] = at(0, d / 2 + 0.06), a = this.at(0.02); h.lamp = flock.light(x, y, h.gy, 0.5, a, 1.05);
      for (const c of CHIMNEYS[h.m] ?? []) { const [X, Y] = spotOf(h, c.x, c.z); h.smoke.push(flock.smoke(X, Y, h.gy, c.y, c.small, a)); } this.changed();
    }
    if (h.done) for (const i of h.smoke) flock.puff(i, 0.15 + 0.85 * clamp(on * 1.3, 0, 1));
  }

  /** How many trees stand in front of a point: in a strip that leads from it in one direction, so long, and so wide on either side. */
  trees(x: number, y: number, [dx, dy]: Pt, long: number, wide: number): number {
    const ox = W / 2 - 0.5, oy = H / 2 - 0.5, reach = TILE * 0.71 + long + wide; let n = 0; for (const p of this.ready.shapes.woods) { if (hypot((p.x + 0.5) * TILE - x, (p.y + 0.5) * TILE - y) > reach) continue; for (let i = 0, j = 0; i < p.n; i++, j += 4) { const u = p.aP[j] + ox - x, v = p.aP[j + 2] + oy - y, a = u * dx + v * dy; if (a > 0 && a < long && Math.abs(u * dy - v * dx) < wide && p.aR[j + 2] <= this.now && p.aR[j + 3] > this.now) n++; } } return n;
  }

  // ---------- farms, pits, forest camps ----------
  /** The parts of a level in the order they come: the house first, then one patch after another with what belongs to it. */
  private items(p: Part): Level {
    const out: Item[] = [], small = new Set(['stump', 'haystack', 'cow', 'sheep', 'skiff']), main = p.things.filter((h) => !small.has(h.m)), rest = p.things.filter((h) => small.has(h.m)), quads: Pt[][] = p.fields.map((f) => f.q), base = p.fields.length ? this.fields.add(meadow(p.fields.map((f) => ({ ...f, at: 1e5, gone: 1e5 }))) as unknown as Piece) : -1;
    for (const h of main) out.push({ things: [h], fields: [], fell: [] }); const patch = p.fields.map((f, a) => ({ f, a })).filter((e) => e.f.kind !== 5).map((e) => { const q = e.f.q, it: Item & { x: number; y: number } = { things: [], fields: [e.a], fell: [], x: (q[0][0] + q[2][0]) / 2, y: (q[0][1] + q[2][1]) / 2 }; out.push(it); return it; }), near = (x: number, y: number) => patch.reduce((a, b) => (hypot(a.x - x, a.y - y) <= hypot(b.x - x, b.y - y) ? a : b));
    if (patch.length) { p.fields.forEach((f, a) => { if (f.kind === 5) near((f.q[0][0] + f.q[2][0]) / 2, (f.q[0][1] + f.q[2][1]) / 2).fields.push(a); }); for (const h of rest) near(h.x, h.y).things.push(h); } else for (const h of rest) out.push({ things: [h], fields: [], fell: h.m === 'stump' ? [[h.x, h.y, 0.75]] : [] }); if (p.fell.length) out.push({ things: [], fields: [], fell: p.fell });
    return { items: out, shown: 0, stood: [], base, quads, smoke: [], lamp: -1, done: false };
  }
  private till(): void {
    const { s } = this.world; for (let i = 0; i < s.level.length; i++) {
      const had = this.levels.has(i * 8); if (!s.level[i] && !s.coming[i] && !had) continue; const jobs = s.coming[i] ? s.jobs.filter((j) => j.what === 'site' && j.i === i) : [], { parts } = this.more.lots.plots[i];
      for (let k = 0; k < parts.length; k++) {
        const job = jobs[k - s.level[i]], share = k < s.level[i] ? 1 : job ? this.late(job) : 0; let l = this.levels.get(i * 8 + k); if (!l) { if (!share && !job) { if (k) break; continue; } this.levels.set(i * 8 + k, (l = this.items(parts[k]))); }
        const want = share >= 1 ? l.items.length : share > 0 ? Math.min(l.items.length, Math.floor(share * l.items.length + 0.4)) : 0; while (l.shown < want) this.lay(l, l.items[l.shown++]);
        if (l.shown > want && !job) { const t = this.gone(); for (const q of l.stood) this.flock.off(q, t); if (l.base >= 0) { const a = this.fields.at('aT'); for (let v = 0; v < l.quads.length * 20; v++) a[(l.base + v) * 4 + 1] = t; this.fields.mark('aT', l.base, l.quads.length * 20); } for (const q of l.smoke) this.flock.clear(q); if (l.lamp >= 0) this.flock.dark(l.lamp, this.now); this.levels.delete(i * 8 + k); this.changed(); continue; }
        if (share >= 1 && !l.done) { l.done = true; const at = this.at(0.02); for (const p of parts[k].smoke) l.smoke.push(this.flock.smoke(p.x, p.y, topY(sheet(p.x, p.y)), p.up, p.small, at)); const h = parts[k].things[0]; if (h && !k && PLAN[h.m] && h.m !== 'jetty') { const e = PLAN[h.m][1] / 2 + PLAN[h.m][3] + 0.05; l.lamp = this.flock.light(h.x + Math.sin(h.th) * e, h.y + Math.cos(h.th) * e, h.gy ?? topY(sheet(h.x, h.y)), 0.25, at); } this.changed(); }
      }
    }
  }
  /** Puts one part of a farm or pit on the land. What grew there goes. */
  private lay(l: Level, it: Item): void {
    let n = 0; for (const f of it.fell) this.wild.round(...f); const a = this.fields.n ? this.fields.at('aT') : null; for (const f of it.fields) { this.wild.quad(l.quads[f]); const t = this.at(0.01 + n++ * 0.006); for (let v = 0; v < 20; v++) { a![(l.base + f * 20 + v) * 4] = t; a![(l.base + f * 20 + v) * 4 + 1] = 1e5; } this.fields.mark('aT', l.base + f * 20, 20); }
    for (const h of it.things) { if (PLAN[h.m] && !['cow', 'sheep', 'haystack', 'stump', 'skiff', 'jetty'].includes(h.m)) { const f = footprint(h.m, h.x, h.y, h.th, h.s); this.wild.round(f.x, f.y, hypot(f.w, f.d) + 0.15); } const q = this.flock.add(h, this.at(0.02 + n++ * 0.01)); if (q) l.stood.push(q); } this.changed();
  }
  /** The part of a job that goes into its track, which is laid first. */
  private onWay(j: Job): number { if (j.what === 'road') return 1; if (!j.edges.length) return 0; return Math.max(0, 1 - plan(j.what === 'found' ? 'village' : GOODS[this.world.b.sites[j.i].good].raw === 'dug' ? 'pit' : 'field').h / j.h); }
  /** How far the rest of it has come. */
  private late(j: Job): number { const way = this.onWay(j); return clamp((this.did(j) / j.h - way) / (1 - way || 1), 0, 0.999); }

  // ---------- what steam brings to the mines, and railways to the places ----------
  /** Pump houses beside the mines. */
  private pumps(): void {
    const { s } = this.world; for (let i = 0; i < s.level.length; i++) {
      const p = this.more.lots.plots[i].pump; if (!p) continue; const job = s.pump[i] ? undefined : s.jobs.find((j) => j.what === 'pump' && j.i === i), share = s.pump[i] ? 1 : job ? Math.max(0.05, this.share(job)) : 0; if (share && !this.pumped.has(i)) for (const h of p.things) { const g = footprint(h.m, h.x, h.y, h.th, h.s); this.wild.round(g.x, g.y, hypot(g.w, g.d) + 0.15); }
      this.extra(this.pumped, i, share, () => p.things.map((h) => ({ w: '#fbf3e4', r: '#3c3350', ...h })), () => p.smoke.map((c) => ({ ...c, gy: topY(sheet(c.x, c.y)) })));
    }
  }
  /** Lets one of them rise as its crews get on, and smoke once it is finished. share: how much of it is built; none, and it goes again. */
  private extra(all: Map<number, Extra>, k: number, share: number, things: () => Thing[], smoke: () => { x: number; y: number; gy: number; up: number; small: 0 | 1 | 2 }[]): void {
    const { flock } = this; let q = all.get(k); if (!share) { if (q) { for (const h of q.stood) if (h) flock.off(h, this.gone()); for (const c of q.smoke) flock.clear(c); all.delete(k); this.changed(); } return; }
    if (!q) { const l = things(); all.set(k, (q = { stood: l.map((h) => flock.add({ ...h, sy: 0.05 }, this.at())), tall: l.map((h) => h.sy ?? 1), smoke: [] })); this.changed(); } const up = share >= 1 ? 1 : 0.05 + 0.95 * share, { tall } = q; q.stood.forEach((h, i) => { if (h && flock.rise(h, up * tall[i])) this.changed(); }); if (share >= 1 && !q.smoke.length) for (const c of smoke()) q.smoke.push(flock.smoke(c.x, c.y, c.gy, c.up, c.small, this.at(0.02)));
  }
  /** A platform wherever trains stop, a buffer wherever the rails end there, and gates wherever a road crosses them on the level. Looked at again whenever a way has come or gone. */
  private halts(): void {
    const { s, b, P } = this.world, { flock } = this; let k = 1; s.edges.forEach((e, i) => { if (e.kind !== 'none') k = (k * 31 + i * 2 + (e.kind === 'rail' ? 1 : 0)) % 1000003; }); if (k === this.rails) return; this.rails = k; const ends = new Map<number, Set<number>>(), gates = new Set<string>();
    for (const e of s.edges) {
      const r = e.kind === 'rail' ? this.ways.beds.get(e.line) : null; if (!r) continue; for (const [v, at] of [[e.a, e.s0 + 2.2], [e.b, e.s1 - 2.2]]) { const h = v < P ? b.places[v].halt : undefined; if (!h) continue; const q = spotOn(r, at), l = ends.get(v) ?? new Set<number>(); l.add((q.x - h.x) * h.tx + (q.y - h.y) * h.ty < 0 ? 0 : 1); ends.set(v, l); }
      for (const c of this.ways.met.get(e.line)!.ways) { const road = this.ways.roads[c.line]; if (!road || c.s < e.s0 || c.s > e.s1 || !s.edges.some((x) => x.line === c.line && x.kind !== 'none' && c.t >= x.s0 - 0.1 && c.t <= x.s1 + 0.1)) continue; const q = spotOn(r, c.s); if (q.h - spotOn(road, c.t).h >= UNDER || this.paved(q.x, q.y)) continue; const id = `${e.line} ${c.line} ${c.s.toFixed(1)}`; gates.add(id); if (!this.gates.has(id)) this.gates.set(id, flock.add({ m: 'crossing', x: q.x, y: q.y, th: Math.atan2(-q.ty, q.tx), s: 1, gy: q.h, o: 0.45 }, this.at())); }
    }
    for (const [id, q] of this.gates) if (!gates.has(id)) { if (q) flock.off(q, this.gone()); this.gates.delete(id); }
    for (const [n, q] of this.stops) if (!ends.has(n)) { for (const h of [...q.stood, ...q.ends]) if (h) flock.off(h, this.gone()); for (const i of q.smoke) flock.clear(i); if (q.lamp >= 0) flock.dark(q.lamp, this.now); this.lines.strip(n, null); this.stops.delete(n); }
    for (const [n, l] of ends) {
      const h = b.places[n].halt!, t = this.more.lots.towns[n]!, on = (d: number): Pt => [h.x + h.tx * d, h.y + h.ty * d]; let q = this.stops.get(n);
      if (!q) { const p = platform(t, h), gy = topY(sheet(p.x, p.y)); this.wild.round(p.x, p.y, 1.35); this.lines.strip(n, bed([-1.75, -1.4, -1, -0.5, 0, 0.5, 1, 1.4, 1.75].map(on), NaN, NaN, [], [])); this.stops.set(n, (q = { stood: [flock.add({ m: 'halt', x: p.x, y: p.y, th: p.th, s: 1, gy, w: '#fbf3e4', r: '#d9533f', o: 0.03 }, this.at())], ends: [null, null], smoke: CHIMNEYS.halt.map((c) => { const [X, Y] = spotOf(p, c.x, c.z); return flock.smoke(X, Y, gy, c.y, c.small, this.at(0.02)); }), lamp: flock.light(p.x, p.y, gy, 0.5, this.at(0.02), 1.05) })); }
      for (const e of [0, 1]) { const d = e ? 1 : -1, [x, y] = on(d * 1.5), was = q.ends[e]; if (l.has(e) && was) { flock.off(was, this.gone()); q.ends[e] = null; } else if (!l.has(e) && !was) q.ends[e] = flock.add({ m: 'stop', x, y, th: Math.atan2(-h.ty * d, h.tx * d), s: 1, gy: topY(sheet(h.x, h.y)) + 0.1, o: 0.4 }, this.at(0.01)); }
    } this.changed();
  }

  // ---------- what makes a city of a town ----------
  /** Water and its fountain, sewers under the streets, and lamps along them. */
  private civics(dt: number): void {
    const { s } = this.world, pipes = new Map<number, number>(); for (const v of this.villages) {
      if (!v) continue; const { n } = v, water = this.world.civic(n, 'water'), hill = water && !this.world.civic(n, 'pumped'), pipe = water ? undefined : s.jobs.find((j) => j.what === 'water' && j.i && j.n === n), dig = s.jobs.find((j) => j.what === 'sewers' && j.n === n); if (hill || pipe) pipes.set(n, pipe ? Math.max(0.002, this.share(pipe)) : 1);
      this.extra(this.founts, n, water ? 1 : 0, () => { const [x, y] = this.wellAt(v), { t } = v; return [{ m: 'fountain', x, y, th: facing(t, t.blocks[0].i * BW, t.blocks[0].j * BD + 0.46), s: 1.1, o: 0.25 }]; }, () => []);
      // the trench moves along the street: filled in behind, dug open in front
      const far = dig ? this.share(dig) * DIGS : -1; for (let k = 0; k < DIGS; k++) { const f = far - k * 0.8, on = far >= 0 && f > -0.05 && f < 1.7; if (on || this.digs.has(n * 8 + k)) this.extra(this.digs, n * 8 + k, on ? clamp(0.3 + f, 0.3, 1) : 0, () => { const [x, y] = this.dug(v, k, 0), [a, b] = this.dug(v, k + 0.1, 0); return [{ m: 'trench', x, y, th: -Math.atan2(b - y, a - x), s: 0.92, o: 0.2 }]; }, () => []); }
      this.extra(this.outs, n, this.world.civic(n, 'sewers') ? 1 : dig && far > DIGS - 1.5 ? 0.4 : 0, () => { const q = this.outfall(v); return q ? [q] : []; }, () => []); this.lamps(v); this.city(v);
    }
    this.water.sync(pipes, dt, this.first); for (const l of [this.towers, this.springs]) for (const n of l.keys()) if (!pipes.has(n)) this.extra(l, n, 0, () => [], () => []);
    for (const [n, f] of pipes) [this.towers, this.springs].forEach((l, i) => { const up = f >= 1 ? 1 : i ? (f - 0.92) * 12 : f * 10; if (up > 0) this.extra(l, n, clamp(up, 0.05, 1), () => { const q = this.water.ends(n)?.[i]; if (q) this.wild.round(q.x, q.y, 1); return q ? [q] : []; }, () => []); });
  }
  /** A town that is growing into a city pulls down the old houses round its square and builds anew, block after block, the nearest first. The first of all is what it is proud of. Works that stand there stay, and where new ones are built a block goes again. */
  private city(v: Village): void {
    const { s } = this.world, { t, n } = v, u = s.grow[n], share = s.size[n] > 3 ? 1 : s.size[n] === 3 && u ? clamp(u.did / GROWTH[2].hours, 0, 1) : 0, want = new Map<number, number>(); if (!share && !v.city.size) return;
    const o = t.blocks[0], far = (i: number) => hypot((t.blocks[i].i - o.i) * BW, (t.blocks[i].j - o.j) * BD), beside = (i: number) => (t.blocks[i].j === o.j ? 1 : 0), all = t.blocks.map((_, i) => i).slice(1), first = all.slice(0, 2).sort((a, b) => beside(a) - beside(b)), rank = [...first, ...all.slice(2).sort((a, b) => far(a) - far(b))].filter((i) => !v.shops.has(i)), many = clamp(Math.round(all.length * 0.42), 2, 9), c = CITY[t.kind];
    // where there are hardly any streets, new blocks stand on the terraces as well
    const id = (i: number) => n * 256 + 200 + i, { squares } = this.more.climbs[n], hills = squares.map((_, i) => i).filter((i) => this.blocks.has(id(i)) || this.places.ground.clear(footprint(c.pride, squares[i].x, squares[i].y, squares[i].th, 1))).slice(0, clamp(5 - rank.length, 0, 3)), here = Math.min(many, rank.length), up = (k: number) => clamp((share * (here + hills.length + 1.2) - k) / 2.2, 0, 1);
    if (share) rank.slice(0, many).forEach((i, k) => { if (up(k) > 0) want.set(i, up(k)); });
    for (const i of v.city) if (!want.has(i)) { v.city.delete(i); this.extra(this.blocks, n * 256 + i, 0, () => [], () => []); if (!v.shops.has(i)) this.release(v, i); }
    squares.forEach((q, i) => { const k = hills.indexOf(i), far = k < 0 ? 0 : up(here + k); this.extra(this.blocks, id(i), far, () => { const f = footprint(c.pride, q.x, q.y, q.th, 1), e = i * 3 + n; this.places.ground.mark(f, 0.2); this.wild.round(q.x, q.y, 1.9); this.evict(f, 0.3); return [{ ...q, m: c.blocks[(i + n + 1) % 2], gy: topY(sheet(q.x, q.y)), w: c.w[e % c.w.length], r: c.r[(e >> 1) % c.r.length], o: 0.1 + this.jig(e) * 0.8 }, ...[-1, 0, 1].flatMap((a) => [-1, 1].map((b): Thing => { const [x, y] = spotOf(q, a * 0.93, b * 1.0); return { m: 'lane', x, y, th: q.th, s: 0.95, o: 0.98 }; }))]; }, () => []); });
    for (const [i, up] of want) {
      if (!v.city.has(i)) { v.city.add(i); this.occupy(v, i, true); }
      this.extra(this.blocks, n * 256 + i, up, () => { const b = t.blocks[i], U = b.i * BW, V = b.j * BD, [x, y] = toMap(t, U, V), e = i * 5 + n * 3, best = i === rank[0]; return [{ m: best ? c.pride : c.blocks[(i + n) % 2], x, y, th: facing(t, U, V) + ((best ? b.j > o.j : e % 4 > 1) ? Math.PI : 0), s: -1, gy: topY(t.level), w: c.w[e % c.w.length], r: c.r[(e >> 1) % c.r.length], o: best ? 0.012 : 0.08 + this.jig(e) * 0.8 }]; }, () => []);
    }
  }
  /** A point of the street where sewers are dug, k pieces along it and so far to its side. */
  private dug(v: Village, k: number, aside: number): Pt { const { t } = v, q = t.blocks[0], a = -BW / 2 - 0.35 + (k + 0.5) * 1.12; return toMap(t, q.i * BW + a, q.j * BD + BD / 2 + aside); }
  /** Where the sewers of a village end: by the nearest water that is not in the middle of it, or else behind its last houses. */
  private outfall(v: Village): Thing | null {
    const { t, n } = v, { ground } = this.places, r = rng(n * 53 + 7); let best: Thing | null = null, top = 1e9;
    for (let d = 3; d < 20; d += 0.7) for (let k = 0, m = Math.ceil(d * 3), a0 = r() * 6.283; k < m; k++) {
      const a = a0 + (k / m) * 6.283, x = t.cx + Math.cos(a) * d, y = t.cy + Math.sin(a) * d, w = wet(x, y), v0 = d + Math.min(4, Math.max(0, w - 0.9)) * 5; if (v0 >= top || w < 0.62 || w > 4.5 || !ground.free(x, y)) continue; const dx = wet(x - 0.3, y) - wet(x + 0.3, y), dy = wet(x, y - 0.3) - wet(x, y + 0.3), th = hypot(dx, dy) > 0.1 ? Math.atan2(dx, dy) : Math.atan2(Math.cos(a), Math.sin(a)); if (this.places.block(t, x, y) >= 0 || !ground.fits(footprint('outfall', x, y, th, 0.8), 0.02)) continue; top = v0; best = { m: 'outfall', x, y, th, s: 1, o: 0.05 };
    }
    if (best) { const q = best, c = Math.sin(q.th), e = Math.cos(q.th); let far = 0; while (far < 1.5 && wet(q.x + c * (far + 0.46), q.y + e * (far + 0.46)) > 0.04) far += 0.04; if (far < 1.5) { q.x += c * far; q.y += e * far; } } // up to the very bank, so that it runs into the water
    if (best) { const f = footprint('outfall', best.x, best.y, best.th, 1); ground.mark(f, 0.05); this.wild.round(best.x, best.y, 0.9); this.evict(f); } return best;
  }
  /** Lamps come to the streets with the gas, and burn as long as there is coal for it. */
  private lamps(v: Village): void {
    const gas = this.world.gas(v.n), lit = gas && this.world.lit(v.n), { clocks } = this.more, { t } = v, L = t.k < clocks.towns.length ? clocks.towns[t.k] : null; if (!L) { this.poles(v, gas, lit); return; } if (gas === v.gas && lit === v.lit) return; const posts = gas !== v.gas; v.gas = gas; v.lit = lit;
    for (let p = 0; p < v.next; p++) { const q = L.key[p] >> 1, name = clocks.keys[q]; if (L.key[p] & 1) continue; if (name === 'lamp') this.refs[q](L.id[p], !lit); else if (name === 'post' && posts) { if (gas) this.refs[q](L.id[p], false); else { const { b } = this.ready.shapes.posts; b[L.id[p] * 4 + 2] = NEVER; const g = this.pic.props.tools.posts.getAttribute('iB') as THREE.BufferAttribute; g.addUpdateRange(L.id[p] * 4, 4); g.needsUpdate = true; this.changed(); } } }
  }
  /** The same for a village that is not among those of the land, street by street as they come. */
  private poles(v: Village, gas: boolean, lit: boolean): void {
    const { t, lamps, stand } = v, { flock } = this; if (!gas) { for (const q of lamps) { if (q.post) flock.off(q.post, this.gone()); if (q.glow >= 0) flock.dark(q.glow, this.now); } if (lamps.length) { v.lamps = []; this.changed(); } v.lit = false; return; }
    for (const i of stand) { if (lamps.some((q) => q.b === i)) continue; const b = t.blocks[i]; for (const [a, c] of [[0.5, 0.5], [0, 0.5]]) { const [x, y] = toMap(t, (b.i + a) * BW + 0.33, (b.j + c) * BD + 0.33), gy = topY(sheet(x, y)); if (sheet(x, y) !== t.level || wet(x, y) < 0.3) { lamps.push({ b: i, post: null, x, y, gy, glow: -2 }); continue; } lamps.push({ b: i, post: flock.add({ m: 'post', x, y, th: 0, s: 1, gy, o: 0.75 }, this.at(0.01)), x, y, gy, glow: -1 }); this.changed(); } }
    for (const q of lamps) if (q.glow > -2 && lit !== q.glow >= 0) { if (lit) q.glow = flock.light(q.x, q.y, q.gy, 0.4, this.at(0.01), 0.62, '#ffb04f', 4.2); else { flock.dark(q.glow, this.now); q.glow = -1; } } v.lit = lit;
  }

  // ---------- crews ----------
  /** Where everybody is at work, and the camps they live in meanwhile. */
  private work(): void {
    const { s } = this.world, seen = new Set<number>(), stand = (x: number, y: number, h = topY(Math.max(0, sheet(x, y)))): Front => ({ x, y, h, tx: 0, ty: 0 });
    for (const j of s.jobs) {
      seen.add(j.id); const v = this.villages[j.n], way = this.onWay(j), done = this.did(j) / j.h, laid = done >= way - 1e-6; let f: Front | null = j.edges.length ? this.lines.advance(j, way > 0 ? Math.min(1, done / way) : 1) : null;
      if (j.what === 'site' && laid) { const p = this.more.lots.plots[j.i]; f = stand(p.gate[0], p.gate[1]); this.camp(j, p.gate); } else if (j.what === 'found') { const t = this.more.lots.towns[j.i]!; if (laid) { f = stand(t.cx, t.cy); this.camp(j, [t.cx + 0.9, t.cy + 0.5]); } }
      else if (housed(j)) { const m = modelOf(j), [w, d, ox, oz] = PLAN[m] ?? [1, 1, 0, 0], [x, y] = spotOf(j, ox - w * 0.2, oz + d / 2 + 0.42); f = stand(x, y); } else if (j.what === 'well' && v) { const [x, y] = this.wellAt(v); f = stand(x + 0.25, y + 0.3); if (!this.camps.has(j.id)) { const q = this.flock.add({ m: 'pegs', x, y, th: 0, s: 0.45, o: 0.1 }, this.at()); this.camps.set(j.id, q ? [q] : []); this.changed(); } } else if ((j.what === 'harbour' || j.what === 'cranes') && v?.t.bay) { const { x, y, a } = v.t.bay; f = stand(x - Math.cos(a) * 0.7, y - Math.sin(a) * 0.7); } else if (j.what === 'steam') { const q = s.shops.find((x) => x.id === j.i); if (q && PLAN[q.w]) f = stand(...spotOf(q, -PLAN[q.w][0] * 0.3, PLAN[q.w][3] + PLAN[q.w][1] / 2 + 0.35)); } else if (j.what === 'pump') { const q = this.more.lots.plots[j.i].pump?.things[0]; if (q) f = stand(...spotOf(q, 0, 0.8)); } else if (j.what === 'invent' && v) f = stand(...toMap(v.t, v.t.blocks[0].i * BW - 0.2, v.t.blocks[0].j * BD + 0.9)); else if (j.what === 'water') f = this.water.front(j.n, this.share(j)); else if (j.what === 'sewers' && v) f = stand(...this.dug(v, this.share(j) * DIGS, 0.62));
      if (f) this.fronts.set(j.id, f);
    }
    for (const l of [this.fronts, this.steps]) for (const id of l.keys()) if (!seen.has(id)) l.delete(id); for (const [id, l] of this.camps) if (!seen.has(id)) { for (const q of l) this.flock.off(q, this.gone()); this.camps.delete(id); this.changed(); }
  }
  private camp(j: Job, [x, y]: Pt): void { if (this.camps.has(j.id)) return; const q = this.flock.add({ m: 'tent', x: x + 0.7, y: y + 0.35, th: 0.4, s: 0.9, w: '#e9b949', r: '#d9503f', o: 0.15 }, this.at()); this.camps.set(j.id, q ? [q] : []); this.changed(); }
  /** Whether a point lies on one of the fields a player has laid out. */
  field(x: number, y: number): number { for (const [k, l] of this.levels) if (l.quads.some((q) => within(q, x, y))) return Math.floor(k / 8); return -1; }
}

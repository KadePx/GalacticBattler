// The creator's pixel side: the art read straight from the iso view's packed sheets, the colonist's own body
// painted in the chosen colours (bodies.ts), a big stage where that body stands and walks a little square
// on real ground at a whole-number zoom, and a strip of town at game size where it walks its round among
// a couple of townsfolk. Also which trade a new colonist is likely to get (from the planner's pure profPlan
// on a shallow copy). Nothing here touches the colony.

import { TICKS_PER_DAY, dayOf } from '../../config';
import { pawnFromSpec, type PawnSpec } from '../../sim/create';
import { BACKS } from '../../sim/data/backstories';
import { PROFS, PROF_LIST } from '../../sim/data/professions';
import { profPlan } from '../../sim/planner';
import type { Colony, Pawn, RaceK } from '../../sim/types';
import { HH, HW, hash } from './art';
import { bodyOf, paintSig, repaint, type Body, type Paint } from './bodies';
import { cornerTile } from './ground';
import { RACE_SET } from './isoView';

// ---------- Which trade ----------

export interface TradeGuess {
  /** the trade they will most likely hold ('' none) */
  prof: string;
  /** from their first day (an open place they are best for), or only from the next weekly re-sort */
  soon: boolean;
  /** the trade they would hold before the re-sort, from an open place ('' none) */
  first: string;
  /** game days until the next weekly re-sort */
  days: number;
  /** the trade they are best suited to, whether or not there is a place for it */
  best: string;
}

const refuses = (p: Pick<Pawn, 'bc' | 'ba'>, w: string): boolean => !!BACKS[p.bc]?.no?.includes(w as never) || !!BACKS[p.ba]?.no?.includes(w as never);

/**
 * The trade a colonist made from this spec would get in this colony, from the sim's own profPlan (pure) on a
 * copy of the colony with them added: what the next midnight's planning gives them (a weekly re-sort, one a
 * player's wish forces, or the fill of open places), and what the next full re-sort gives them.
 */
export function likelyTrade(c: Colony | null, spec: PawnSpec): TradeGuess {
  if (!c) return { prof: '', soon: false, first: '', days: 7, best: '' };
  const cc: Colony = { ...c, pawns: c.pawns.slice() };
  const me = pawnFromSpec(cc, spec, 'me');
  cc.pawns.push(me);
  // the trade they suit best, place or no place (as the planner scores them, without the owner's edge)
  let best = '';
  let bf = 0.999;
  for (const def of PROF_LIST) {
    if (refuses(me, def.work)) continue;
    const f = me.sk[def.skill] + me.pas[def.skill] * 3;
    if (f > bf) { bf = f; best = def.k; }
  }
  // they walk in on the next tick; the planning runs at the next midnight
  const day = dayOf(c.tick) + 1;
  cc.tick = day * TICKS_PER_DAY;
  const first = profPlan(cc, false).next.get(me) ?? '';
  const weekly = profPlan(cc, true).next.get(me) ?? '';
  const days = 7 - (dayOf(c.tick) % 7);
  return { prof: weekly, soon: !!first && first === weekly, first, days, best };
}

/** "Farmer", "Baker" ... */
export const tradeName = (k: string): string => PROFS[k]?.name ?? k;
/** The skill a trade is given by. */
export const skillOf = (k: string): number => PROFS[k]?.skill ?? 0;

// ---------- The art (the iso view's packed sheets, read directly) ----------

export interface Spr { id: string; s: number; x: number; y: number; w: number; h: number; ax: number; ay: number }
export interface Sheet { imgs: HTMLImageElement[]; by: Map<string, Spr[]> }
let sheetP: Promise<Sheet> | null = null;

export function loadSheet(base = '/hollow-lands/art/'): Promise<Sheet> {
  if (sheetP) return sheetP;
  sheetP = (async () => {
    const man = (await (await fetch(base + 'manifest.json', { cache: 'no-cache' })).json()) as { sheets: { file: string }[]; sprites: (Spr & { kind: string; keys?: string[] })[] };
    const imgs = await Promise.all(man.sheets.map((s) => new Promise<HTMLImageElement>((ok, bad) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => bad(new Error('art sheet')); img.src = base + s.file; })));
    const by = new Map<string, Spr[]>();
    for (const e of man.sprites) {
      if (!(e.kind === 'person' || e.kind === 'ground' || e.kind === 'prop' || e.kind === 'base')) continue;
      for (const k of e.keys ?? []) { const key = `${e.kind}:${k}`; const l = by.get(key); if (l) l.push(e); else by.set(key, [e]); }
    }
    return { imgs, by };
  })();
  sheetP.catch(() => { sheetP = null; });
  return sheetP;
}

export function sprOf(sh: Sheet, kind: string, key: string, n = 0): Spr | undefined {
  const l = sh.by.get(`${kind}:${key}`);
  return l?.length ? l[((n % l.length) + l.length) % l.length] : undefined;
}
const countOf = (sh: Sheet, kind: string, key: string): number => sh.by.get(`${kind}:${key}`)?.length ?? 0;

/** A body's pictures in the sheet for a people, sex and body choice (null: no body art at all). */
export const sheetBody = (sh: Sheet, race: RaceK, sex: 0 | 1, kb: number): Body<Spr> | null =>
  bodyOf<Spr>((k, key, n) => sprOf(sh, k, key, n), (k, key) => countOf(sh, k, key), race, sex, kb);

/** Something to draw: a sheet frame, or a painted canvas (x = y = 0), with its anchor. */
export interface Fr { src: CanvasImageSource; x: number; y: number; w: number; h: number; ax: number; ay: number }
const frOf = (sh: Sheet, e: Spr | undefined): Fr | undefined => (e ? { src: sh.imgs[e.s], x: e.x, y: e.y, w: e.w, h: e.h, ax: e.ax, ay: e.ay } : undefined);

const painted = new Map<string, Fr>();
/** A sheet frame repainted in these colours (kept: the same few frames are asked for every animation frame). */
export function paintedFr(sh: Sheet, e: Spr, p: Paint): Fr {
  const key = `${e.id}|${paintSig(p)}`;
  let f = painted.get(key);
  if (!f) {
    if (painted.size > 600) painted.clear();
    const cv = repaint(sh.imgs[e.s], e.x, e.y, e.w, e.h, p);
    f = { src: cv, x: 0, y: 0, w: e.w, h: e.h, ax: e.ax, ay: e.ay };
    painted.set(key, f);
  }
  return f;
}

/** A colonist's body, painted, ready for the stage and the strip. */
export interface BodyFrames { animated: boolean; face(d: string): Fr | undefined; walk(se: boolean, n: number): Fr | undefined; idle(n: number): Fr | undefined; sit(n: number): Fr | undefined }
export function paintedBody(sh: Sheet, race: RaceK, sex: 0 | 1, kb: number, p: Paint): BodyFrames | null {
  const b = sheetBody(sh, race, sex, kb);
  if (!b) return null;
  const pf = (e: Spr | undefined): Fr | undefined => (e ? paintedFr(sh, e, p) : undefined);
  return { animated: b.animated, face: (d) => pf(b.face(d)), walk: (se, n) => pf(b.walk(se, n)), idle: (n) => pf(b.idle(n)), sit: (n) => pf(b.sit(n)) };
}

/** Draw a frame with its anchor at (sx, sy), mirrored if asked. */
function put(g: CanvasRenderingContext2D, f: Fr, sx: number, sy: number, flip: boolean): void {
  if (flip) {
    g.save();
    g.translate(sx, 0);
    g.scale(-1, 1);
    g.drawImage(f.src, f.x, f.y, f.w, f.h, -f.ax, sy - f.ay, f.w, f.h);
    g.restore();
  } else g.drawImage(f.src, f.x, f.y, f.w, f.h, sx - f.ax, sy - f.ay, f.w, f.h);
}

/** Where a body is in its walk and which frame it shows (8 walk frames over two tiles; static bodies hop). */
function bodyFrame(b: BodyFrames, moving: boolean, d: string, along: number, t: number, still: boolean): { f: Fr | undefined; flip: boolean; hop: number } {
  const west = d === 'south-west' || d === 'north-west';
  if (b.animated) {
    if (moving) { const f = b.walk(d === 'south-east' || d === 'south-west', Math.floor(along * 4) % 8); if (f) return { f, flip: west, hop: 0 }; }
    // (the idle loop is drawn on the front view: facing the viewer it breathes, turned another way it stands)
    else if (d === 'south') { const f = b.idle(still ? 0 : Math.floor(t * 7) % 8); if (f) return { f, flip: false, hop: 0 }; }
    return { f: b.face(d), flip: false, hop: 0 };
  }
  return { f: b.face('south'), flip: west, hop: moving && Math.floor(along * 2) % 2 === 1 ? 1 : 0 };
}

const screenDir = (dx: number, dy: number): string =>
  dy > 0 || (dy === 0 && dx > 0) ? (dx >= 0 ? 'south-east' : 'south-west') : dx >= 0 ? 'north-east' : 'north-west';

/** Lay real ground on a canvas: corner tiles on the dual grid, as the iso view lays them. */
function layGround(sh: Sheet, g: CanvasRenderingContext2D, lw: number, lh: number, ox: number, oy: number, street: (x: number, y: number) => boolean): void {
  g.fillStyle = '#80b48d';
  g.fillRect(0, 0, lw, lh);
  const cls = (x: number, y: number): string => (street(x, y) ? 'R' : 'G');
  const span = Math.ceil((lw + lh) / HW) + 4;
  for (let vy = -span; vy <= span; vy++) for (let vx = -span; vx <= span; vx++) {
    const sx = ox + (vx - vy) * HW;
    const sy = oy + (vx + vy) * HH;
    if (sx < -HW * 2 || sx > lw + HW * 2 || sy < -HH * 3 || sy > lh + HH * 3) continue;
    const [set, mask] = cornerTile([cls(vx - 1, vy - 1), cls(vx, vy - 1), cls(vx - 1, vy), cls(vx, vy)]);
    let e = sprOf(sh, 'ground', `${set}:${mask}`);
    if (set === 'grass-shallow' && mask === 15) { const h = hash(vx * 977 + vy, 41); if (h < 0.08) e = sprOf(sh, 'ground', 'base:grass', Math.floor(h * 60)) ?? e; }
    if (!e) continue;
    g.drawImage(sh.imgs[e.s], e.x, e.y, e.w, e.h, sx - (e.w >> 1), sy - (e.h >> 1), e.w, e.h);
  }
}

/** Fit a canvas to its box at a whole number of device pixels per art pixel; returns false while the box has no width. */
function fitCanvas(cv: HTMLCanvasElement, box: HTMLElement, lw: number, lh: number, z: number, size: { lw: number; lh: number; Z: number }): boolean {
  const dpr = window.devicePixelRatio || 1;
  const Z = Math.max(1, Math.round(z * dpr));
  if (lw === size.lw && lh === size.lh && Z === size.Z) return true;
  size.lw = lw; size.lh = lh; size.Z = Z;
  cv.width = lw * Z;
  cv.height = lh * Z;
  cv.style.width = `${(lw * Z) / dpr}px`;
  cv.style.height = `${(lh * Z) / dpr}px`;
  void box;
  return true;
}

/** Shared animation driver: one requestAnimationFrame loop per view while it is open; a still picture once per change. */
abstract class Anim {
  protected sheet: Sheet | null = null;
  protected body: BodyFrames | null = null;
  protected still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  protected failed = false;
  private raf = 0;
  private active = false;
  private t0 = performance.now();

  constructor(readonly el: HTMLElement) {
    void loadSheet().then((s) => { this.sheet = s; this.loaded(); this.kick(); }).catch(() => { this.failed = true; this.el.classList.add('noart'); });
    window.addEventListener('resize', () => this.kick());
  }
  protected loaded(): void {}
  setBody(b: BodyFrames | null): void { this.body = b; this.kick(); }
  start(): void { this.active = true; this.kick(); }
  stop(): void { this.active = false; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  kick(): void { if (this.active && !this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }
  private frame(now: number): void {
    this.raf = 0;
    if (!this.active || this.failed) return;
    const drew = !!this.sheet && this.el.isConnected && this.draw((now - this.t0) / 1000);
    if (!this.still || !drew) this.kick();
  }
  /** Draw at t seconds; false if it could not draw yet. */
  protected abstract draw(t: number): boolean;
}

// ---------- The stage: the colonist big, on a little patch of real ground ----------

/** The square the colonist walks on the stage (tile coords) and how long they stand at each corner. */
const SQ0 = 0.25;
const SQ1 = 1.75;
const STAGE_WALK = 1.1; // tiles a second
const STAGE_STAND = 1.4;
const CORNERS: [number, number][] = [[SQ0, SQ0], [SQ1, SQ0], [SQ1, SQ1], [SQ0, SQ1]];
/** The stage's ground: a little yard of street under the square, and a lane leading off it. */
const stageStreet = (x: number, y: number): boolean => ((x === 0 || x === 1) && (y === 0 || y === 1)) || (x === 1 && y >= 2 && y <= 6) || (y === 0 && x >= -6 && x <= -1);
const STAGE_LEGS = CORNERS.map((a, i) => {
  const b = CORNERS[(i + 1) % 4];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  return { x: a[0], y: a[1], dx, dy, d: screenDir(dx - dy, dx + dy), len: Math.abs(dx) + Math.abs(dy) };
});
const STAGE_LOOP = STAGE_LEGS.reduce((s, l) => s + STAGE_STAND + l.len / STAGE_WALK, 0);

export class BodyStage extends Anim {
  private cv: HTMLCanvasElement;
  private ground: HTMLCanvasElement | null = null;
  private scene = document.createElement('canvas');
  private size = { lw: 0, lh: 0, Z: 0 };
  /** the logical size of the stage, in art pixels */
  private readonly LW = 68;
  private readonly LH = 54;
  /** 0 walking the square, 1 standing facing the viewer, 2 sitting down (a tap goes round them) */
  private mode = 0;
  private modeAt = 0;

  constructor() {
    const el = document.createElement('div');
    el.className = 'pestage';
    el.innerHTML = '<canvas role="img" aria-label="Your colonist"></canvas>';
    super(el);
    this.cv = el.querySelector('canvas') as HTMLCanvasElement;
    this.scene.width = this.LW;
    this.scene.height = this.LH;
    el.addEventListener('click', () => { this.mode = (this.mode + 1) % (this.body?.sit(0) ? 3 : 2); this.modeAt = performance.now(); this.kick(); });
  }

  protected loaded(): void { this.ground = null; }

  /** Zoom: as big as the box allows for the least the stage needs, a whole number, 2 to 7; the ground fills the rest of the box. */
  private fit(): boolean {
    const cw = this.el.clientWidth;
    const ch = this.el.clientHeight || 9999;
    if (!cw) return false;
    const z = Math.max(2, Math.min(7, Math.floor(Math.min(cw / this.LW, ch / this.LH))));
    const lw = Math.floor(cw / z);
    const lh = Math.min(Math.floor(ch / z), this.LH * 2);
    if (lw !== this.scene.width || lh !== this.scene.height) { this.scene.width = lw; this.scene.height = lh; this.ground = null; }
    return fitCanvas(this.cv, this.el, lw, lh, z, this.size);
  }

  private ox(): number { return this.scene.width >> 1; }
  private oy(): number { return (this.scene.height >> 1) + 2; }

  protected draw(t: number): boolean {
    const sh = this.sheet as Sheet;
    if (!this.fit()) return false;
    const g = this.scene.getContext('2d') as CanvasRenderingContext2D;
    g.imageSmoothingEnabled = false;
    // the patch: grass with a crossing of streets under the square they walk
    if (!this.ground) {
      this.ground = document.createElement('canvas');
      this.ground.width = this.scene.width;
      this.ground.height = this.scene.height;
      const gg = this.ground.getContext('2d') as CanvasRenderingContext2D;
      gg.imageSmoothingEnabled = false;
      layGround(sh, gg, this.scene.width, this.scene.height, this.ox(), this.oy(), stageStreet);
    }
    g.drawImage(this.ground, 0, 0);
    const b = this.body;
    if (b) {
      // where on the square: stand at a corner turned the way they will go, then walk the side
      let X = 0, Y = 0, moving = false, d = 'south-east', along = 0;
      if (this.mode === 0 && !this.still) {
        let u = t % STAGE_LOOP;
        let walked = 0;
        for (const l of STAGE_LEGS) {
          if (u < STAGE_STAND) { X = l.x; Y = l.y; d = l.d; break; }
          u -= STAGE_STAND;
          const tw = l.len / STAGE_WALK;
          if (u < tw) { const k = u / tw; X = l.x + l.dx * k; Y = l.y + l.dy * k; d = l.d; moving = true; along = walked + k * l.len; break; }
          u -= tw;
          walked += l.len;
        }
      } else { X = 1; Y = 1; d = 'south'; }
      const fr = bodyFrame(b, moving, d, along, t, this.still);
      if (this.mode === 2) { const s = b.sit(Math.min(7, Math.floor(((performance.now() - this.modeAt) / 1000) * 8))); if (s) { fr.f = s; fr.flip = false; fr.hop = 0; } }
      if (fr.f) {
        const sx = Math.round(this.ox() + (X - Y) * HW);
        const sy = Math.round(this.oy() + (X + Y) * HH);
        // a soft shadow under the feet
        g.fillStyle = 'rgba(30, 24, 40, 0.22)';
        g.fillRect(sx - 5, sy - 1, 11, 2);
        g.fillRect(sx - 3, sy + 1, 7, 1);
        put(g, fr.f, sx, sy - fr.hop, fr.flip);
      }
    }
    const out = this.cv.getContext('2d') as CanvasRenderingContext2D;
    out.imageSmoothingEnabled = false;
    out.drawImage(this.scene, 0, 0, this.cv.width, this.cv.height);
    return true;
  }
}

// ---------- The strip: at game size, among townsfolk ----------

/** Tiles of street in the little patch: a ring the colonist walks, and a lane across it. */
const RING = { x0: 0, x1: 4, y0: 0, y1: 2 };
const isStreet = (x: number, y: number): boolean =>
  (x >= RING.x0 && x <= RING.x1 && (y === RING.y0 || y === RING.y1)) || (y >= RING.y0 && y <= RING.y1 && (x === RING.x0 || x === RING.x1)) || (x === 2 && y >= -2 && y <= 4);
/** The colonist's round (tile centres) and where they stop a while. */
const ROUND: [number, number, boolean][] = [[0.5, 2.5, false], [4.5, 2.5, true], [4.5, 0.5, false], [0.5, 0.5, true]];
const WALK = 1.7; // tiles a second
const STOP_S = 3;
/** Townsfolk in their trade figures. */
const FOLK: [string, string][] = [['guard', ''], ['farmer', 'work-hoeing'], ['smith', 'work-hammering'], ['woodcutter', 'work-chopping'], ['herder', 'work-tending'], ['bard', 'work-playing']];
/** The same, from the figures every other people has a version of. */
const RACE_FOLK: [string, string][] = [['guard', ''], ['farmer', 'work-hoeing'], ['carpenter-builder', 'work-hammering'], ['woodcutter', 'work-chopping'], ['hunter', 'work-drawing'], ['miner-mason', 'work-mining']];

const LEGS = ROUND.map((a, i) => {
  const b = ROUND[(i + 1) % ROUND.length];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.abs(dx) + Math.abs(dy);
  return { x: a[0], y: a[1], bx: b[0], by: b[1], dx, dy, len, tw: len / WALK, stop: b[2], d: screenDir(dx - dy, dx + dy) };
});
const ROUND_S = LEGS.reduce((sum, l) => sum + l.tw + (l.stop ? STOP_S : 0), 0);

interface Put { X: number; Y: number; f: Fr | undefined; flip: boolean; hop: number; mine: boolean }
const byDepth = (a: Put, b: Put): number => a.X + a.Y - (b.X + b.Y);

export class TownStrip extends Anim {
  private cv: HTMLCanvasElement;
  private scene = document.createElement('canvas');
  private ground: HTMLCanvasElement | null = null;
  private size = { lw: 0, lh: 0, Z: 0 };
  private folk: [[string, string], [string, string]] = [FOLK[0], FOLK[1]];
  private puts: Put[] = [0, 1, 2, 3, 4].map(() => ({ X: 0, Y: 0, f: undefined, flip: false, hop: 0, mine: false }));
  private order: Put[] = this.puts.slice();

  constructor() {
    const el = document.createElement('div');
    el.className = 'pestrip';
    el.innerHTML = '<div class="pestripwin"><canvas aria-hidden="true"></canvas></div><div class="pestripcap"></div>';
    super(el);
    this.cv = el.querySelector('canvas') as HTMLCanvasElement;
  }

  /** The line under the strip (HTML), a seed for which townsfolk stand by, and the colonist's people (townsfolk of it, in its own figures). */
  caption(html: string, seed: number, race: RaceK): void {
    (this.el.querySelector('.pestripcap') as HTMLElement).innerHTML = html;
    const set = RACE_SET[race];
    const list = set ? RACE_FOLK.map(([f, v]): [string, string] => [`${set}/${f}`, v]) : FOLK;
    const h = Math.floor(hash(seed, 7) * list.length);
    this.folk = [list[h % list.length], list[(h + 2) % list.length]];
  }

  private fit(): boolean {
    const box = this.el.querySelector('.pestripwin') as HTMLElement;
    const cw = box.clientWidth;
    if (!cw) return false;
    const zoom = Math.max(2, Math.floor(cw / 140));
    const dpr = window.devicePixelRatio || 1;
    const Z = Math.max(1, Math.round(zoom * dpr));
    const lw = Math.floor((cw * dpr) / Z);
    const lh = 64;
    const was = this.size.lw;
    fitCanvas(this.cv, box, lw, lh, zoom, this.size);
    if (was !== lw) { this.scene.width = lw; this.scene.height = lh; this.ground = null; }
    return true;
  }

  private ox(): number { return Math.round(this.size.lw / 2 - HW); }
  private oy(): number { return Math.round(this.size.lh / 2 + 8 - 4 * HH); }

  private onRound(t: number, b: BodyFrames, out: Put): void {
    let u = this.still ? LEGS[0].tw + 1 : t % ROUND_S;
    let walked = 0;
    for (const l of LEGS) {
      if (u < l.tw) {
        const k = u / l.tw;
        out.X = l.x + l.dx * k;
        out.Y = l.y + l.dy * k;
        const fr = bodyFrame(b, true, l.d, walked + k * l.len, t, this.still);
        out.f = fr.f; out.flip = fr.flip; out.hop = fr.hop;
        return;
      }
      u -= l.tw;
      walked += l.len;
      if (l.stop) {
        if (u < STOP_S) { out.X = l.bx; out.Y = l.by; const fr = bodyFrame(b, false, l.d, 0, t, this.still); out.f = fr.f; out.flip = fr.flip; out.hop = 0; return; }
        u -= STOP_S;
      }
    }
    out.X = LEGS[0].x; out.Y = LEGS[0].y; out.f = b.face('south'); out.flip = false; out.hop = 0;
  }

  protected draw(t: number): boolean {
    const sh = this.sheet as Sheet;
    if (!this.el.isConnected || !this.fit()) return false;
    const { lw, lh } = this.size;
    if (!this.ground) {
      this.ground = document.createElement('canvas');
      this.ground.width = lw;
      this.ground.height = lh;
      const gg = this.ground.getContext('2d') as CanvasRenderingContext2D;
      gg.imageSmoothingEnabled = false;
      layGround(sh, gg, lw, lh, this.ox(), this.oy(), isStreet);
    }
    const g = this.scene.getContext('2d') as CanvasRenderingContext2D;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.ground, 0, 0);
    const ox = this.ox();
    const oy = this.oy();
    const [bush, lamp, me, walker, worker] = this.puts;
    const fr = (kind: string, key: string, n = 0): Fr | undefined => frOf(sh, sprOf(sh, kind, key, n));
    bush.X = -0.9; bush.Y = 1.6; bush.f = fr('prop', 'bush'); bush.flip = false; bush.mine = false; bush.hop = 0;
    lamp.X = 5.4; lamp.Y = -0.6; lamp.f = fr('prop', 'lamp'); lamp.flip = false; lamp.mine = false; lamp.hop = 0;
    me.mine = true;
    if (this.body) this.onRound(t, this.body, me);
    else me.f = undefined;
    // a townsperson walking the lane across the round, there and back
    const [wf] = this.folk[0];
    const span = 6;
    const ph = this.still ? 1 : (t * WALK * 0.8) % (span * 2);
    const back = ph >= span;
    walker.X = 2.5; walker.Y = -1.5 + (back ? span * 2 - ph : ph);
    walker.f = fr('person', `${wf}/${back ? 'walk-ne' : 'walk-se'}/${Math.floor(ph * 4) % 8}`) ?? fr('person', `${wf}/face/south`);
    walker.flip = !back; walker.mine = false; walker.hop = 0;
    // and one at their own work by the lamp
    const [kf, verb] = this.folk[1];
    worker.X = 5.9; worker.Y = 1.2; worker.f = (verb && fr('person', `${kf}/${verb}/${this.still ? 0 : Math.floor(t * 7 + 3) % 8}`)) || fr('person', `${kf}/face/south`);
    worker.flip = false; worker.mine = false; worker.hop = 0;
    this.order.sort(byDepth);
    for (const p of this.order) {
      if (!p.f) continue;
      const sx = Math.round(ox + (p.X - p.Y) * HW);
      const sy = Math.round(oy + (p.X + p.Y) * HH);
      put(g, p.f, sx, sy - p.hop, p.flip);
      if (p.mine) {
        // the own-colonist marker: a small pointer over the head
        const top = sy - p.f.ay - 6 - p.hop + (this.still ? 0 : Math.round(Math.sin(t * 4)));
        g.fillStyle = '#1b1f33';
        g.fillRect(sx - 3, top - 1, 7, 3);
        g.fillRect(sx - 2, top + 2, 5, 1);
        g.fillRect(sx - 1, top + 3, 3, 1);
        g.fillStyle = '#a5b0ff';
        g.fillRect(sx - 2, top, 5, 1);
        g.fillRect(sx - 1, top + 1, 3, 1);
        g.fillRect(sx, top + 2, 1, 1);
      }
    }
    const out = this.cv.getContext('2d') as CanvasRenderingContext2D;
    out.imageSmoothingEnabled = false;
    out.drawImage(this.scene, 0, 0, this.cv.width, this.cv.height);
    return true;
  }
}

/** Draw a body standing (painted) into a small canvas for a button: whole-number zoom, anchored at the bottom middle. */
export function thumb(cv: HTMLCanvasElement, b: BodyFrames | null, z: number): void {
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, cv.width, cv.height);
  const f = b?.face('south-east') ?? b?.face('south');
  if (!f) return;
  const lw = Math.floor(cv.width / z), lh = Math.floor(cv.height / z);
  const sc = document.createElement('canvas');
  sc.width = lw;
  sc.height = lh;
  const sg = sc.getContext('2d') as CanvasRenderingContext2D;
  put(sg, f, lw >> 1, lh - 2, false);
  g.drawImage(sc, 0, 0, lw * z, lh * z);
}

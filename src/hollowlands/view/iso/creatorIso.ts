// The creator's pixel side: the art read straight from the iso view's packed sheets, and a small stage where
// the colonist stands and walks down a lane exactly as they will look in town (the same figure, figs.ts).
// Also which trade a new colonist is likely to get (from the planner's pure profPlan on a shallow copy).
// Nothing here touches the colony.

import { TICKS_PER_DAY, dayOf } from '../../config';
import { pawnFromSpec, type PawnSpec } from '../../sim/create';
import { BACKS } from '../../sim/data/backstories';
import { PROFS, PROF_LIST } from '../../sim/data/professions';
import { STAGE } from '../../sim/pawn';
import { profPlan } from '../../sim/planner';
import type { Colony, Pawn, RaceK } from '../../sim/types';
import { HH, HW, hash } from './art';
import { figureFor } from './figs';
import { cornerTile } from './ground';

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
/** The figure a new colonist of this people and sex walks in as, and is known by until they have a look of their own. */
export const newcomerFig = (sh: Sheet, race: RaceK, sex: 0 | 1): string =>
  figureFor((f) => !!sprOf(sh, 'person', `${f}/face/south`), { race, sex, stage: STAGE.ADULT, player: true });

/** Draw a frame with its anchor at (sx, sy). */
function put(g: CanvasRenderingContext2D, sh: Sheet, e: Spr, sx: number, sy: number): void {
  g.drawImage(sh.imgs[e.s], e.x, e.y, e.w, e.h, sx - e.ax, sy - e.ay, e.w, e.h);
}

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
    if (set === 'grass-shallow' && mask === 15) { const h = hash((((vx % LAP) + LAP) % LAP) * 977 + vy, 41); if (h < 0.08) e = sprOf(sh, 'ground', 'base:grass', Math.floor(h * 60)) ?? e; }
    if (!e) continue;
    g.drawImage(sh.imgs[e.s], e.x, e.y, e.w, e.h, sx - (e.w >> 1), sy - (e.h >> 1), e.w, e.h);
  }
}

/** Seconds standing, then walking; tiles a second; the ground's pattern repeats after this many tiles. */
const STAND = 2.4;
const WALK_TILES = 8;
const SPEED = 1.5;
const LAP = 8;

/**
 * The colonist, always in the middle: they stand facing you, then walk down the lane (the ground slides by
 * under them), and stand again. The canvas is laid over its box and never affects the page's layout.
 */
export class FigStage {
  readonly el = document.createElement('div');
  private cv = document.createElement('canvas');
  private scene = document.createElement('canvas');
  private ground: HTMLCanvasElement | null = null;
  private sheet: Sheet | null = null;
  private fig = '';
  private still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private raf = 0;
  private active = false;
  private t0 = performance.now();
  private lw = 0;
  private lh = 0;

  constructor() {
    this.el.className = 'pestage';
    this.cv.setAttribute('role', 'img');
    this.cv.setAttribute('aria-label', 'Your colonist');
    this.el.append(this.cv);
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => this.kick()).observe(this.el);
  }

  show(sh: Sheet, fig: string): void {
    if (this.sheet === sh && this.fig === fig) return;
    this.sheet = sh;
    this.fig = fig;
    this.t0 = performance.now();
    this.kick();
  }
  start(): void { this.active = true; this.kick(); }
  stop(): void { this.active = false; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  private kick(): void { if (this.active && !this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  private frame(now: number): void {
    this.raf = 0;
    if (!this.active) return;
    this.draw(Math.max(0, (now - this.t0) / 1000));
    if (!this.still && this.sheet) this.kick();
  }

  /** Size the canvas to its box, a whole number of device pixels to each art pixel. */
  private fit(): boolean {
    const dpr = window.devicePixelRatio || 1;
    const w = this.el.clientWidth * dpr;
    const h = this.el.clientHeight * dpr;
    if (w < 8 || h < 8) return false;
    const Z = Math.max(1, Math.floor(h / 50));
    const lw = Math.ceil(w / Z);
    const lh = Math.ceil(h / Z);
    if (lw !== this.lw || lh !== this.lh || this.cv.width !== lw * Z) {
      this.lw = this.scene.width = lw;
      this.lh = this.scene.height = lh;
      this.cv.width = lw * Z;
      this.cv.height = lh * Z;
      this.cv.style.width = `${(lw * Z) / dpr}px`;
      this.cv.style.height = `${(lh * Z) / dpr}px`;
      this.ground = null;
    }
    return true;
  }

  private draw(t: number): void {
    const sh = this.sheet;
    if (!sh || !this.fit()) return;
    const { lw, lh } = this;
    // the ground is drawn once, one lap larger than the stage, and slid along under the walker
    const lapX = LAP * HW, lapY = LAP * HH;
    const fx = lw >> 1, fy = Math.round(lh * 0.5) + 13;
    if (!this.ground) {
      this.ground = document.createElement('canvas');
      this.ground.width = lw + lapX;
      this.ground.height = lh + lapY;
      const gg = this.ground.getContext('2d') as CanvasRenderingContext2D;
      gg.imageSmoothingEnabled = false;
      layGround(sh, gg, lw + lapX, lh + lapY, fx, fy - HH, (_x, y) => y === 0);
    }
    const loop = STAND + WALK_TILES / SPEED;
    const u = this.still ? 0 : t % loop;
    const moving = u >= STAND;
    const along = moving ? (u - STAND) * SPEED : 0;
    const k = Math.round((along % LAP) * HH);
    const g = this.scene.getContext('2d') as CanvasRenderingContext2D;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.ground, -k * 2, -k);
    const e = (moving ? sprOf(sh, 'person', `${this.fig}/walk-se/${Math.floor(along * 4) % 8}`) : undefined) ?? sprOf(sh, 'person', `${this.fig}/face/${moving ? 'south-east' : 'south'}`) ?? sprOf(sh, 'person', `${this.fig}/face/south`);
    if (e) {
      g.fillStyle = 'rgba(30, 24, 40, 0.22)';
      g.fillRect(fx - 5, fy - 1, 11, 2);
      g.fillRect(fx - 3, fy + 1, 7, 1);
      put(g, sh, e, fx, fy);
    }
    const out = this.cv.getContext('2d') as CanvasRenderingContext2D;
    out.imageSmoothingEnabled = false;
    out.drawImage(this.scene, 0, 0, this.cv.width, this.cv.height);
  }
}

/** A figure standing, drawn into a small canvas for a button (1 canvas pixel to an art pixel; the page scales it whole). */
export function thumb(cv: HTMLCanvasElement, sh: Sheet, fig: string): void {
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, cv.width, cv.height);
  const e = sprOf(sh, 'person', `${fig}/face/south`);
  if (e) put(g, sh, e, cv.width >> 1, cv.height - 2);
}

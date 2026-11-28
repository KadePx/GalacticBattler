// The creator's pixel side: which animated figure a new colonist will be once they are in town
// (picked the way the iso view picks it), and a small live scene of real ground tiles where that
// figure walks its rounds and does its work among a couple of townsfolk, at a whole-number zoom.
// Nothing here touches the colony: trades come from the planner's pure profPlan on a shallow copy.

import { TICKS_PER_DAY, dayOf } from '../../config';
import { pawnFromSpec, type PawnSpec } from '../../sim/create';
import { BACKS } from '../../sim/data/backstories';
import { PROFS, PROF_LIST } from '../../sim/data/professions';
import { profPlan } from '../../sim/planner';
import type { Colony, Pawn } from '../../sim/types';
import { HH, HW, hash } from './art';
import { cornerTile } from './ground';
import { FIG_OF, WORK_VERB } from './isoView';

// ---------- Which trade, which figure ----------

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

/** The animated figure a newly arrived (adult, not ruling) colonist is drawn as: their trade's body, else the unskilled one. */
export function figureFor(sex: 0 | 1, prof: string): string {
  return prof ? FIG_OF[prof] ?? prof : `unskilled-${sex ? 'man' : 'woman'}`;
}

/** The work loop a figure plays at its own work. */
const verbOf = (fig: string, prof: string): string => WORK_VERB[`${fig}:${prof}`] ?? WORK_VERB[fig] ?? '';

/** "Farmer", "Baker" ... */
export const tradeName = (k: string): string => PROFS[k]?.name ?? k;
/** The skill a trade is given by. */
export const skillOf = (k: string): number => PROFS[k]?.skill ?? 0;

// ---------- The art (the iso view's packed sheet, read directly) ----------

interface Spr { s: number; x: number; y: number; w: number; h: number; ax: number; ay: number }
interface Sheet { img: HTMLImageElement; by: Map<string, Spr[]> }
let sheetP: Promise<Sheet> | null = null;

function loadSheet(base = '/hollow-lands/art/'): Promise<Sheet> {
  if (sheetP) return sheetP;
  sheetP = (async () => {
    const man = (await (await fetch(base + 'manifest.json')).json()) as { sheets: { file: string }[]; sprites: (Spr & { kind: string; keys?: string[] })[] };
    // (all the people, props and ground are on the first sheet today; a later sheet would need its own image)
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('art sheet')); img.src = base + man.sheets[0].file; });
    const by = new Map<string, Spr[]>();
    for (const e of man.sprites) {
      if (e.s !== 0 || !(e.kind === 'person' || e.kind === 'ground' || e.kind === 'prop')) continue;
      for (const k of e.keys ?? []) { const key = `${e.kind}:${k}`; const l = by.get(key); if (l) l.push(e); else by.set(key, [e]); }
    }
    return { img, by };
  })();
  sheetP.catch(() => { sheetP = null; });
  return sheetP;
}

// ---------- The scene ----------

/** Tiles of street in the little patch: a ring the colonist walks, and a lane across it. */
const RING = { x0: 0, x1: 4, y0: 0, y1: 2 };
const isStreet = (x: number, y: number): boolean =>
  (x >= RING.x0 && x <= RING.x1 && (y === RING.y0 || y === RING.y1)) || (y >= RING.y0 && y <= RING.y1 && (x === RING.x0 || x === RING.x1)) || (x === 2 && y >= -2 && y <= 4);
/** The colonist's round (tile centres) and where they stop to work. */
const ROUND: [number, number, boolean][] = [[0.5, 2.5, false], [4.5, 2.5, true], [4.5, 0.5, false], [0.5, 0.5, true]];
const WALK = 1.7; // tiles a second
const WORK_S = 4.2;
/** Townsfolk drawn from the same set, picked so they differ from the colonist. */
const FOLK = ['guard', 'farmer', 'unskilled-woman', 'herder', 'woodcutter', 'unskilled-man', 'bard', 'smith'];

const screenDir = (dx: number, dy: number): string =>
  dy > 0 || (dy === 0 && dx > 0) ? (dx >= 0 ? 'south-east' : 'south-west') : dx >= 0 ? 'north-east' : 'north-west';

/** The legs of the round, worked out once: where each starts, which way it goes, how long it takes. */
const LEGS = ROUND.map((a, i) => {
  const b = ROUND[(i + 1) % ROUND.length];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const d = screenDir(dx - dy, dx + dy);
  const len = Math.abs(dx) + Math.abs(dy);
  return { x: a[0], y: a[1], bx: b[0], by: b[1], dx, dy, len, tw: len / WALK, work: b[2], se: d === 'south-east' || d === 'south-west', flip: d === 'south-west' || d === 'north-west' };
});
const ROUND_S = LEGS.reduce((sum, l) => sum + l.tw + (l.work ? WORK_S : 0), 0);

/** A figure's frames, looked up once when the figure is chosen. */
interface Frames { face: Spr | undefined; se: (Spr | undefined)[]; ne: (Spr | undefined)[]; work: (Spr | undefined)[] }
/** One thing to draw this frame (the same few objects are reused every frame). */
interface Put { X: number; Y: number; e: Spr | undefined; flip: boolean; mine: boolean }
const byDepth = (a: Put, b: Put): number => a.X + a.Y - (b.X + b.Y);

export class CreatorPreview {
  readonly el: HTMLElement;
  private cv: HTMLCanvasElement;
  private scene = document.createElement('canvas');
  private ground: HTMLCanvasElement | null = null;
  private sheet: Sheet | null = null;
  private fig = '';
  private prof = '';
  private folk: [string, string] = ['guard', 'farmer'];
  private fr: [Frames, Frames, Frames] | null = null;
  private puts: Put[] = [0, 1, 2, 3, 4].map(() => ({ X: 0, Y: 0, e: undefined, flip: false, mine: false }));
  private order: Put[] = this.puts.slice();
  private raf = 0;
  /** open and wanting frames (start() until stop()) */
  private active = false;
  private t0 = performance.now();
  private size = { lw: 0, lh: 0, Z: 0 };
  private still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private failed = false;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'crpx';
    this.el.innerHTML = '<div class="crpxwin"><canvas aria-hidden="true"></canvas></div><div class="crpxcap"></div>';
    this.cv = this.el.querySelector('canvas') as HTMLCanvasElement;
    void loadSheet().then((s) => { this.sheet = s; this.ground = null; this.fr = null; this.kick(); }).catch(() => { this.failed = true; this.el.classList.add('noart'); });
    // a new size (a turned phone, a resized window) needs the window fitted again and, when still, a fresh picture
    window.addEventListener('resize', () => this.kick());
  }

  /** Who to show: the figure and the trade it works at, plus the line under the picture (HTML). */
  set(fig: string, prof: string, cap: string): void {
    (this.el.querySelector('.crpxcap') as HTMLElement).innerHTML = cap;
    this.el.dataset.fig = fig;
    if (fig === this.fig && prof === this.prof && this.fr) return;
    this.fig = fig;
    this.prof = prof;
    const pool = FOLK.filter((f) => f !== fig);
    const h = Math.floor(hash(fig.length * 31 + fig.charCodeAt(0), 7) * pool.length);
    this.folk = [pool[h % pool.length], pool[(h + 3) % pool.length]];
    this.fr = null;
    this.kick();
  }

  start(): void {
    this.active = true;
    this.kick();
  }

  stop(): void {
    this.active = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Ask for a frame (the loop keeps going while animated; a still picture is drawn once per change). */
  private kick(): void {
    if (this.active && !this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private spr(key: string, n = 0): Spr | undefined {
    const l = this.sheet?.by.get(key);
    return l?.length ? l[((n % l.length) + l.length) % l.length] : undefined;
  }

  /** A figure's frames for the poses the scene uses: walks, its work loop (at `prof`'s work), standing. */
  private frames(fig: string, prof: string): Frames {
    const face = this.spr(`person:${fig}/face/south`);
    const verb = verbOf(fig, prof);
    const eight = (pose: string): (Spr | undefined)[] => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => this.spr(`person:${fig}/${pose}/${n}`) ?? face);
    return { face, se: eight('walk-se'), ne: eight('walk-ne'), work: verb ? eight(verb) : eight('face-none') };
  }

  /** Fit the window to the space it has: a whole number of device pixels per art pixel. */
  private fit(): boolean {
    const box = this.el.querySelector('.crpxwin') as HTMLElement;
    const cw = box.clientWidth;
    if (!cw) return false;
    const phone = window.innerWidth <= 760;
    const zoom = Math.max(2, Math.floor(cw / 128));
    const dpr = window.devicePixelRatio || 1;
    const Z = Math.max(1, Math.round(zoom * dpr));
    const lw = Math.floor((cw * dpr) / Z);
    const lh = phone ? 72 : 92;
    if (lw === this.size.lw && lh === this.size.lh && Z === this.size.Z) return true;
    this.size = { lw, lh, Z };
    this.scene.width = lw;
    this.scene.height = lh;
    this.cv.width = lw * Z;
    this.cv.height = lh * Z;
    this.cv.style.width = `${(lw * Z) / dpr}px`;
    this.cv.style.height = `${(lh * Z) / dpr}px`;
    this.ground = null;
    return true;
  }

  /** Screen offset of the patch: the round's middle a little below the window's middle. */
  private ox(): number { return Math.round(this.size.lw / 2 - ((2.5 - 1.5) * HW)); }
  private oy(): number { return Math.round(this.size.lh / 2 + 8 - ((2.5 + 1.5) * HH)); }

  /** The ground, laid once per size: corner tiles on the dual grid, as the iso view lays them. */
  private paintGround(): HTMLCanvasElement {
    const sh = this.sheet as Sheet;
    const { lw, lh } = this.size;
    const cv = document.createElement('canvas');
    cv.width = lw;
    cv.height = lh;
    const g = cv.getContext('2d') as CanvasRenderingContext2D;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#80b48d';
    g.fillRect(0, 0, lw, lh);
    const ox = this.ox();
    const oy = this.oy();
    const cls = (x: number, y: number): string => (isStreet(x, y) ? 'R' : 'G');
    for (let vy = -10; vy <= 12; vy++) for (let vx = -10; vx <= 14; vx++) {
      const sx = ox + (vx - vy) * HW;
      const sy = oy + (vx + vy) * HH;
      if (sx < -HW * 2 || sx > lw + HW * 2 || sy < -HH * 3 || sy > lh + HH * 3) continue;
      const [set, mask] = cornerTile([cls(vx - 1, vy - 1), cls(vx, vy - 1), cls(vx - 1, vy), cls(vx, vy)]);
      let e = this.spr(`ground:${set}:${mask}`);
      if (set === 'grass-shallow' && mask === 15) { const h = hash(vx * 977 + vy, 41); if (h < 0.08) e = this.spr('ground:base:grass', Math.floor(h * 60)) ?? e; }
      if (!e) continue;
      g.drawImage(sh.img, e.x, e.y, e.w, e.h, sx - (e.w >> 1), sy - (e.h >> 1), e.w, e.h);
    }
    return cv;
  }

  /** Put the colonist where they are on their round at time t (seconds), in the frame they show. */
  private onRound(t: number, f: Frames, out: Put): void {
    let u = this.still ? LEGS[0].tw + 1 : t % ROUND_S;
    let walked = 0;
    for (const l of LEGS) {
      if (u < l.tw) {
        const k = u / l.tw;
        out.X = l.x + l.dx * k;
        out.Y = l.y + l.dy * k;
        out.flip = l.flip;
        out.e = (l.se ? f.se : f.ne)[Math.floor((walked + k * l.len) * 4) % 8];
        return;
      }
      u -= l.tw;
      walked += l.len;
      if (l.work) {
        if (u < WORK_S) { out.X = l.bx; out.Y = l.by; out.flip = false; out.e = f.work[this.still ? 2 : Math.floor(u * 8) % 8]; return; }
        u -= WORK_S;
      }
    }
    out.X = LEGS[0].x; out.Y = LEGS[0].y; out.flip = false; out.e = f.face;
  }

  private frame(now: number): void {
    this.raf = 0;
    if (!this.active || this.failed) return;
    let drew = false;
    if (this.sheet && this.el.isConnected && this.fit()) { this.draw((now - this.t0) / 1000); drew = true; }
    // (still: one picture per change; until it can be drawn, e.g. the art loading or no width yet, keep asking)
    if (!this.still || !drew) this.kick();
  }

  private draw(t: number): void {
    const sh = this.sheet as Sheet;
    if (!this.ground) this.ground = this.paintGround();
    if (!this.fr) {
      const fig = this.spr(`person:${this.fig}/face/south`) ? this.fig : 'unskilled-man';
      this.fr = [this.frames(fig, this.prof), this.frames(this.folk[0], ''), this.frames(this.folk[1], this.folk[1])];
    }
    const [fm, fa, fb] = this.fr;
    const g = this.scene.getContext('2d') as CanvasRenderingContext2D;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.ground, 0, 0);
    const ox = this.ox();
    const oy = this.oy();
    const [bush, lamp, me, walker, worker] = this.puts;
    // props at the edges of the round
    bush.X = -0.9; bush.Y = 1.6; bush.e = this.spr('prop:bush'); bush.flip = false; bush.mine = false;
    lamp.X = 5.4; lamp.Y = -0.6; lamp.e = this.spr('prop:lamp'); lamp.flip = false; lamp.mine = false;
    // the colonist
    this.onRound(t, fm, me);
    me.mine = true;
    // a townsperson walking the lane across the round, there and back
    // (down the lane is south-west on screen: the south-east walk mirrored; back up is north-east)
    const span = 6;
    const ph = this.still ? 1 : (t * WALK * 0.8) % (span * 2);
    const back = ph >= span;
    walker.X = 2.5; walker.Y = -1.5 + (back ? span * 2 - ph : ph);
    walker.e = (back ? fa.ne : fa.se)[Math.floor(ph * 4) % 8];
    walker.flip = !back; walker.mine = false;
    // and one at their own work by the lamp
    worker.X = 5.9; worker.Y = 1.2; worker.e = fb.work[this.still ? 0 : Math.floor(t * 7 + 3) % 8]; worker.flip = false; worker.mine = false;
    const order = this.order;
    order.sort(byDepth);
    for (const p of order) {
      const e = p.e;
      if (!e) continue;
      const sx = Math.round(ox + (p.X - p.Y) * HW);
      const sy = Math.round(oy + (p.X + p.Y) * HH);
      if (p.flip) {
        g.save();
        g.translate(sx, 0);
        g.scale(-1, 1);
        g.drawImage(sh.img, e.x, e.y, e.w, e.h, -e.ax, sy - e.ay, e.w, e.h);
        g.restore();
      } else g.drawImage(sh.img, e.x, e.y, e.w, e.h, sx - e.ax, sy - e.ay, e.w, e.h);
      if (p.mine) {
        // the own-colonist marker: a small pointer over the head
        const top = sy - e.ay - 6 + (this.still ? 0 : Math.round(Math.sin(t * 4)));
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
    // up to the window at the whole-number zoom
    const out = this.cv.getContext('2d') as CanvasRenderingContext2D;
    out.imageSmoothingEnabled = false;
    out.drawImage(this.scene, 0, 0, this.cv.width, this.cv.height);
  }
}

// ---------- The creator's pixel styling (only with the pixel view; ?look=classic keeps the old look) ----------

let styled = false;
/** Add the pixel styling once. Everything is scoped under #creator.px. */
export function pixelStyle(): void {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.id = 'creator-px';
  st.textContent = CSS;
  document.head.appendChild(st);
}

// Hard edges and stepped frames in the game's own colours and font: a pixel-art frame is a 2px line with the
// corners knocked out (box-shadows), buttons press down a pixel, nothing is rounded.
const CSS = `
#creator.px { --pxl: rgba(255,255,255,0.10); --pxl2: rgba(255,255,255,0.2); --pxsh: #05070c; background: rgba(6, 8, 13, 0.9); }
#creator.px .cr { grid-template-columns: 304px minmax(0, 1fr); }
#creator.px .crsum, #creator.px .crmain { border-radius: 0; border: 0; box-shadow: 0 -2px 0 0 var(--pxl2), 0 2px 0 0 var(--pxl2), -2px 0 0 0 var(--pxl2), 2px 0 0 0 var(--pxl2), 4px 4px 0 0 var(--pxsh); }
#creator.px .btn, #creator.px .icon, #creator.px .opt, #creator.px .chip, #creator.px .seg, #creator.px .seg button, #creator.px .now, #creator.px .sw button,
#creator.px input[type='text'], #creator.px .meter, #creator.px .state, #creator.px .crroom { border-radius: 0 !important; }
#creator.px .btn, #creator.px .icon { box-shadow: inset 0 -2px 0 0 rgba(0,0,0,0.35); }
#creator.px .btn:active:not(:disabled), #creator.px .icon:active:not(:disabled) { transform: translateY(1px); box-shadow: none; }
#creator.px .btn.go { box-shadow: inset 0 -2px 0 0 rgba(0,0,0,0.3), 2px 2px 0 0 var(--pxsh); }
#creator.px .opt { border-width: 2px; padding: 9px 11px; }
#creator.px .opt.on { box-shadow: 3px 3px 0 0 var(--pxsh); }
#creator.px .chip { border-width: 1px; }
#creator.px .sw button { width: 30px; height: 30px; border-width: 3px; image-rendering: pixelated; }
#creator.px .sw button.on { border-color: #fff; box-shadow: 0 0 0 2px var(--pxsh); }
#creator.px .crrail button { border-top-width: 4px; border-radius: 0; }
#creator.px .bar, #creator.px .bar i { border-radius: 0; }
#creator.px .pips i { border-radius: 0; }
#creator.px h3 { letter-spacing: 0.12em; }
#creator.px .meter span { display: block; margin-left: 0; white-space: normal; }
#creator.px :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
#creator.px .crsum .who svg.pt { width: 112px; height: 112px; }
.crpx { display: flex; flex-direction: column; gap: 6px; }
.crpxwin { position: relative; width: 100%; line-height: 0; background: #80b48d; box-shadow: 0 -2px 0 0 #2a3a33, 0 2px 0 0 #2a3a33, -2px 0 0 0 #2a3a33, 2px 0 0 0 #2a3a33, 3px 4px 0 0 var(--pxsh, #05070c); overflow: hidden; }
.crpxwin canvas { display: block; image-rendering: pixelated; image-rendering: crisp-edges; }
.crpx.noart .crpxwin { display: none; }
.crpxcap { font-size: 12px; line-height: 1.4; color: var(--dim); }
.crpxcap b { color: var(--ink); font-weight: 600; }
.crpxcap small { display: block; color: var(--faint); font-size: 11.5px; }
.crpxnote { display: flex; gap: 12px; align-items: center; margin: 0 0 14px; padding: 8px 10px; background: var(--raise); box-shadow: inset 3px 0 0 0 var(--accent); font-size: 12.5px; color: var(--dim); }
.crpxnote .crpx { flex: none; width: 132px; }
.crpxnote .crpx .crpxcap { display: none; }
@media (max-width: 760px) {
  #creator.px .cr { grid-template-columns: minmax(0, 1fr); }
  #creator.px .crsum, #creator.px .crmain { box-shadow: none; }
  #creator.px .crsum .who svg.pt { width: 52px; height: 52px; }
  #creator.px .crsum .crpx { flex: 1 1 100%; order: 2; }
  #creator.px .crsum .meters { order: 3; min-width: 0; }
  #creator.px .meter b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .crpxcap small { display: none; }
  #creator.px .meter span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}
`;

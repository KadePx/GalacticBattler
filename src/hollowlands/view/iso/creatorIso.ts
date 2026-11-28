// The creator's pixel side: which animated figure a new colonist will be once they are in town
// (picked the way the iso view picks it), and a small live scene of real ground tiles where that
// figure walks its rounds and does its work among a couple of townsfolk, at a whole-number zoom.
// Nothing here touches the colony: trades are worked out on a shallow copy.

import { dayOf } from '../../config';
import { pawnFromSpec, type PawnSpec } from '../../sim/create';
import { BACKS } from '../../sim/data/backstories';
import { PROFS, PROF_LIST } from '../../sim/data/professions';
import { STAGE, stage } from '../../sim/pawn';
import { assignProfs, tradeSlots } from '../../sim/planner';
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
 * The trade a colonist made from this spec would get in this colony. The weekly re-sort is the sim's own
 * assignProfs run on a shallow copy of the colony with them added (only `prof` is written, and only on the
 * copies). The first-day answer mirrors assignProfs' daily branch: open places go, trade by trade, to the best
 * fit among those without a trade.
 */
export function likelyTrade(c: Colony | null, spec: PawnSpec): TradeGuess {
  const none: TradeGuess = { prof: '', soon: false, first: '', days: 7, best: '' };
  if (!c) return none;
  const cc: Colony = { ...c, pawns: c.pawns.map((p) => ({ ...p })) };
  const me = pawnFromSpec(cc, spec, 'me');
  cc.pawns.push(me);
  // (fit as planner.ts has it; the owner's edge included)
  const fit = (p: Pawn, k: string, cur: string): number => {
    const def = PROFS[k];
    if (refuses(p, def.work)) return -99;
    let f = p.sk[def.skill] + p.pas[def.skill] * 3 - (stage(cc, p) === STAGE.ELDER ? 2 : 0);
    if (cur === k) f += 2;
    if (p.owner) f += p.wantProf === k ? 100 : 1.5;
    return f;
  };
  let best = '';
  let bf = 0.999;
  for (const def of PROF_LIST) { const f = fit(me, def.k, ''); if (f > bf) { bf = f; best = def.k; } }
  // the daily fill of open places (others keep theirs)
  const adults = cc.pawns.filter((p) => stage(cc, p) >= STAGE.ADULT && !p.gone);
  const want = tradeSlots(cc);
  const left: Record<string, number> = { ...want };
  const taken = new Set<Pawn>();
  for (const p of adults) if (p !== me && p.prof && (left[p.prof] ?? 0) > 0) { taken.add(p); left[p.prof]--; }
  let first = '';
  for (const def of PROF_LIST) {
    while ((left[def.k] ?? 0) > 0) {
      let who: Pawn | undefined;
      let score = 0.999;
      for (const p of adults) { if (taken.has(p)) continue; const f = fit(p, def.k, p.prof); if (f > score) { score = f; who = p; } }
      if (!who) break;
      taken.add(who);
      left[def.k]--;
      if (who === me) first = def.k;
    }
    if (first) break;
  }
  // the weekly re-sort: the sim's own code
  assignProfs(cc, true);
  const weekly = me.prof;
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

interface Put { X: number; Y: number; key: string; flip: boolean; mine?: boolean }

export class CreatorPreview {
  readonly el: HTMLElement;
  private cv: HTMLCanvasElement;
  private scene = document.createElement('canvas');
  private ground: HTMLCanvasElement | null = null;
  private sheet: Sheet | null = null;
  private fig = '';
  private prof = '';
  private folk: [string, string] = ['guard', 'farmer'];
  private raf = 0;
  private t0 = performance.now();
  private size = { lw: 0, lh: 0, Z: 0 };
  private still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private failed = false;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'crpx';
    this.el.innerHTML = '<div class="crpxwin"><canvas aria-hidden="true"></canvas></div><div class="crpxcap"></div>';
    this.cv = this.el.querySelector('canvas') as HTMLCanvasElement;
    void loadSheet().then((s) => { this.sheet = s; this.ground = null; }).catch(() => { this.failed = true; this.el.classList.add('noart'); });
  }

  /** Who to show: the figure and the trade it works at, plus the line under the picture (HTML). */
  set(fig: string, prof: string, cap: string): void {
    this.fig = fig;
    this.prof = prof;
    this.el.dataset.fig = fig;
    const pool = FOLK.filter((f) => f !== fig);
    const h = Math.floor(hash(fig.length * 31 + fig.charCodeAt(0), 7) * pool.length);
    this.folk = [pool[h % pool.length], pool[(h + 3) % pool.length]];
    (this.el.querySelector('.crpxcap') as HTMLElement).innerHTML = cap;
  }

  start(): void {
    if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private has(key: string): boolean { return !!this.sheet?.by.has(key); }
  private spr(key: string, n = 0): Spr | undefined {
    const l = this.sheet?.by.get(key);
    return l?.length ? l[((n % l.length) + l.length) % l.length] : undefined;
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

  /** Where the colonist is on their round at time t (seconds), and what they are doing. */
  private onRound(t: number): Put & { pose: string; n: number } {
    const legs = ROUND.map((a, i) => { const b = ROUND[(i + 1) % ROUND.length]; return { a, b, len: Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) }; });
    const total = legs.reduce((s, l) => s + l.len / WALK + (l.b[2] ? WORK_S : 0), 0);
    let u = this.still ? legs[0].len / WALK + 1 : t % total;
    let walked = 0;
    for (const l of legs) {
      const tw = l.len / WALK;
      if (u < tw) {
        const f = u / tw;
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1];
        const d = screenDir(dx - dy, dx + dy);
        const along = walked + f * l.len;
        const se = d === 'south-east' || d === 'south-west';
        return { X: l.a[0] + dx * f, Y: l.a[1] + dy * f, key: '', flip: d === 'south-west' || d === 'north-west', pose: se ? 'walk-se' : 'walk-ne', n: Math.floor(along * 4) % 8 };
      }
      u -= tw;
      walked += l.len;
      if (l.b[2]) {
        if (u < WORK_S) return { X: l.b[0], Y: l.b[1], key: '', flip: false, pose: 'work', n: this.still ? 2 : Math.floor(u * 8) % 8 };
        u -= WORK_S;
      }
    }
    return { X: ROUND[0][0], Y: ROUND[0][1], key: '', flip: false, pose: 'face', n: 0 };
  }

  /** The frame key for a figure in a pose, falling back to standing facing the viewer. */
  private frameKey(fig: string, pose: string, n: number, verb: string): string {
    const k = pose === 'work' ? `person:${fig}/${verb}/${n}` : pose === 'face' ? `person:${fig}/face/south` : `person:${fig}/${pose}/${n}`;
    return this.has(k) ? k : `person:${fig}/face/south`;
  }

  private frame(now: number): void {
    this.raf = 0;
    if (!this.el.isConnected || this.failed) return;
    if (this.sheet && this.fit()) this.draw((now - this.t0) / 1000);
    if (!this.still || !this.sheet) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private draw(t: number): void {
    const sh = this.sheet as Sheet;
    if (!this.ground) this.ground = this.paintGround();
    const g = this.scene.getContext('2d') as CanvasRenderingContext2D;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.ground, 0, 0);
    const ox = this.ox();
    const oy = this.oy();
    const puts: Put[] = [];
    // props at the edges of the round
    puts.push({ X: -0.9, Y: 1.6, key: 'prop:bush', flip: false }, { X: 5.4, Y: -0.6, key: 'prop:lamp', flip: false });
    // the colonist
    const fig = this.has(`person:${this.fig}/face/south`) ? this.fig : 'unskilled-man';
    const me = this.onRound(t);
    puts.push({ ...me, key: this.frameKey(fig, me.pose, me.n, verbOf(fig, this.prof)), mine: true });
    // a townsperson walking the lane across the round, there and back
    const [fa, fb] = this.folk;
    const span = 6;
    const ph = this.still ? 1 : (t * WALK * 0.8) % (span * 2);
    const back = ph >= span;
    const yy = -1.5 + (back ? span * 2 - ph : ph);
    // (down the lane is south-west on screen: the south-east walk mirrored; back up is north-east)
    puts.push({ X: 2.5, Y: yy, key: this.frameKey(fa, back ? 'walk-ne' : 'walk-se', Math.floor(ph * 4) % 8, ''), flip: !back });
    // and one at their own work by the lamp
    puts.push({ X: 5.9, Y: 1.2, key: this.frameKey(fb, 'work', this.still ? 0 : Math.floor(t * 7 + 3) % 8, verbOf(fb, fb)), flip: false });
    puts.sort((a, b) => a.X + a.Y - (b.X + b.Y));
    for (const p of puts) {
      const e = this.spr(p.key);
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

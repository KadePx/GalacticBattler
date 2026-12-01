// The pixel art the isometric view draws with: the packed sheets and manifest made by
// `npm run hl:art` (public/hollow-lands/art), plus placeholder pictures painted at run time for
// whatever has no art yet. Every picture carries its anchor (the point that stands on a tile centre,
// or for a building the footprint's front corner) and keeps its pixels on the CPU for click tests.

import { CanvasSource, Rectangle, Texture } from 'pixi.js';

/** One tile is a 24x12 diamond: screen x = (x - y) * HW, screen y = (x + y) * HH. */
export const HW = 12;
export const HH = 6;

/** A picture ready to draw: texture, size, anchor, and its pixels for picking. */
export interface Pic {
  tex: Texture;
  w: number;
  h: number;
  ax: number;
  ay: number;
  /** pixels (RGBA) and where this picture sits in them */
  px: Uint8ClampedArray;
  pw: number;
  fx: number;
  fy: number;
  /** a building's footprint, when the picture is one */
  fp?: [number, number];
  /** a building picture's door face: 'S' lower left, 'E' lower right */
  door?: 'S' | 'E';
  /** vertical slices along tile columns, made on first use (buildings and interiors) */
  strips?: { tex: Texture; k: number; x0: number; w: number }[];
  id: string;
}

interface ManEntry { id: string; kind: string; keys?: string[]; tiles?: number[]; feats?: number[]; fp?: [number, number]; door?: 'S' | 'E'; s: number; x: number; y: number; w: number; h: number; ax: number; ay: number }
interface Manifest { v: number; sheets: { file: string; w: number; h: number }[]; sprites: ManEntry[] }

export const opaque = (p: Pic, x: number, y: number): boolean => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= p.w || iy >= p.h) return false;
  return p.px[((p.fy + iy) * p.pw + p.fx + ix) * 4 + 3] > 0;
};

/** A picture from a canvas painted here (placeholders, mirrored art, interiors). */
export function picFromCanvas(cv: HTMLCanvasElement, ax: number, ay: number, id: string, fp?: [number, number]): Pic {
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  const px = g.getImageData(0, 0, cv.width, cv.height).data;
  const src = new CanvasSource({ resource: cv, scaleMode: 'nearest' });
  return { tex: new Texture({ source: src }), w: cv.width, h: cv.height, ax, ay, px, pw: cv.width, fx: 0, fy: 0, fp, id };
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w));
  cv.height = Math.max(1, Math.ceil(h));
  const g = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  return [cv, g];
}

/** Cut a picture into slices one tile column (12 px) wide, counted from its anchor. */
export function stripsOf(p: Pic): NonNullable<Pic['strips']> {
  if (p.strips) return p.strips;
  const out: NonNullable<Pic['strips']> = [];
  const k0 = Math.floor(-p.ax / HW);
  const k1 = Math.floor((p.w - 1 - p.ax) / HW);
  for (let k = k0; k <= k1; k++) {
    const x0 = Math.max(0, p.ax + k * HW);
    const x1 = Math.min(p.w, p.ax + (k + 1) * HW);
    if (x1 <= x0) continue;
    const f = p.tex.frame;
    out.push({ tex: new Texture({ source: p.tex.source, frame: new Rectangle(f.x + x0, f.y, x1 - x0, p.h) }), k, x0, w: x1 - x0 });
  }
  p.strips = out;
  return out;
}

export class Art {
  ready = false;
  /** buildings by sim key: [footprint w, h] -> variants */
  private blds = new Map<string, Pic[]>();
  private byKey = new Map<string, Pic[]>();
  private byTile = new Map<number, Pic[]>();
  private furnByTile = new Map<number, Pic[]>();
  private byFeat = new Map<number, Pic[]>();
  private mirrored = new Map<Pic, Pic>();
  /** pictures painted here, by a key that says what they show */
  private painted = new Map<string, Pic>();

  async load(base = '/hollow-lands/art/'): Promise<void> {
    const man = (await (await fetch(base + 'manifest.json', { cache: 'no-cache' })).json()) as Manifest;
    const sheets = await Promise.all(man.sheets.map(async (s) => {
      // (onload rather than decode(): decode() can wait indefinitely in a background tab)
      const im = new Image();
      await new Promise<void>((ok, bad) => { im.onload = () => ok(); im.onerror = () => bad(new Error(s.file)); im.src = base + s.file; });
      const [cv, g] = canvas(im.width, im.height);
      g.drawImage(im, 0, 0);
      return { src: new CanvasSource({ resource: cv, scaleMode: 'nearest' }), px: g.getImageData(0, 0, cv.width, cv.height).data, w: cv.width };
    }));
    for (const e of man.sprites) {
      const sh = sheets[e.s];
      const p: Pic = { tex: new Texture({ source: sh.src, frame: new Rectangle(e.x, e.y, e.w, e.h) }), w: e.w, h: e.h, ax: e.ax, ay: e.ay, px: sh.px, pw: sh.w, fx: e.x, fy: e.y, fp: e.fp, door: e.door, id: e.id };
      const push = <K>(m: Map<K, Pic[]>, k: K): void => { const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); };
      if (e.kind === 'building') { for (const k of e.keys ?? []) push(this.blds, k); continue; }
      for (const k of e.keys ?? []) push(this.byKey, `${e.kind}:${k}`);
      for (const t of e.tiles ?? []) push(e.kind === 'furniture' ? this.furnByTile : this.byTile, t);
      for (const f of e.feats ?? []) push(this.byFeat, f);
    }
    this.ready = true;
  }

  private pick(list: Pic[] | undefined, n: number): Pic | undefined {
    return list?.length ? list[((n % list.length) + list.length) % list.length] : undefined;
  }

  /**
   * A building's picture for a w x h footprint whose door is on `door` ('S' lower left, 'E' lower right, '' out of
   * sight). The picture or its mirror (which swaps both the footprint and the door face) must fit the footprint;
   * among those, ones that put the door on the sim's door face win. `doorOk` says whether it landed right.
   */
  building(k: string, w: number, h: number, n: number, door: '' | 'S' | 'E' = 'S', stone = false): { pic: Pic; flip: boolean; doorOk: boolean } | undefined {
    // ('v:' pictures are the view's own: newer art, and stone-built versions; the rest are known to the planner too)
    const fits = (l: Pic[] | undefined): Pic[] | undefined => { const f = l?.filter((p) => p.fp && ((p.fp[0] === w && p.fp[1] === h) || (p.fp[0] === h && p.fp[1] === w))); return f?.length ? f : undefined; };
    const all = (stone ? fits(this.blds.get(`v:${k}#stone`)) : undefined) ?? fits(this.blds.get(`v:${k}`)) ?? this.blds.get(k);
    if (!all) return undefined;
    const opts: { pic: Pic; flip: boolean; doorOk: boolean }[] = [];
    for (const p of all) {
      if (!p.fp) continue;
      const d = p.door ?? 'S';
      if (p.fp[0] === w && p.fp[1] === h) opts.push({ pic: p, flip: false, doorOk: d === door });
      if (p.fp[0] === h && p.fp[1] === w) opts.push({ pic: p, flip: true, doorOk: (d === 'S' ? 'E' : 'S') === door });
    }
    if (!opts.length) return undefined;
    const good = opts.filter((o) => o.doorOk);
    const from = good.length ? good : opts;
    const pickO = from[((n % from.length) + from.length) % from.length];
    return { pic: pickO.flip ? this.mirror(pickO.pic) : pickO.pic, flip: pickO.flip, doorOk: pickO.doorOk };
  }

  /** The same picture flipped left to right (a footprint turned a quarter). */
  mirror(p: Pic): Pic {
    let m = this.mirrored.get(p);
    if (m) return m;
    const [cv, g] = canvas(p.w, p.h);
    g.translate(p.w, 0);
    g.scale(-1, 1);
    this.drawPic(g, p, 0, 0);
    m = picFromCanvas(cv, p.w - p.ax, p.ay, p.id + '~m', p.fp ? [p.fp[1], p.fp[0]] : undefined);
    if (p.door) m.door = p.door === 'S' ? 'E' : 'S';
    this.mirrored.set(p, m);
    return m;
  }

  /** Copy a picture's pixels onto a canvas at (x, y) (its top-left corner). */
  drawPic(g: CanvasRenderingContext2D, p: Pic, x: number, y: number): void {
    const res = p.tex.source.resource as CanvasImageSource;
    g.drawImage(res, p.fx, p.fy, p.w, p.h, x, y, p.w, p.h);
  }

  key(kind: string, k: string, n = 0): Pic | undefined { return this.pick(this.byKey.get(`${kind}:${k}`), n); }
  has(kind: string, k: string): boolean { return this.byKey.has(`${kind}:${k}`); }
  /** How many pictures stand for a key (a body's choices). */
  count(kind: string, k: string): number { return this.byKey.get(`${kind}:${k}`)?.length ?? 0; }
  tile(code: number, n = 0): Pic | undefined { return this.pick(this.byTile.get(code), n); }
  furniture(code: number, n = 0): Pic | undefined { return this.pick(this.furnByTile.get(code), n); }
  feat(code: number, n = 0): Pic | undefined { return this.pick(this.byFeat.get(code), n); }

  /** A picture painted here, made once per key. */
  paint(key: string, make: () => Pic): Pic {
    let p = this.painted.get(key);
    if (!p) { p = make(); this.painted.set(key, p); }
    return p;
  }

  /** Forget painted pictures whose key starts with this (an interior that changed, say). */
  forget(prefix: string): void {
    for (const [k, p] of this.painted) if (k.startsWith(prefix)) { p.tex.destroy(true); this.painted.delete(k); }
  }
}

/** Steady 0..1 from two numbers. */
export function hash(a: number, b = 0): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

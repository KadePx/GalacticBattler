// Hollow Lands art pipeline: raw PixelLab downloads -> cleaned, measured, packed sheets + manifest.
//
//   npm run hl:art                         re-pack everything listed in art/hollow-lands/art.json
//   npm run hl:art -- <folder> [--set s] [--only a,b]   import a folder of downloads (or only the named
//                                          pictures: the accepted ones from the set's NOTES), then re-pack
//
// Import copies each PNG (one level of sub-folders is kept, e.g. building/house-0.png) into
// art/hollow-lands/src/<set>/ and adds a line to art.json for every new file, guessing what it
// stands for from its folder and name (building/house-0.png -> building "house" at the footprint
// the sim's template has, or the footprint a NOTES.md beside it gives as "house ... 5x5").
// Lines already in art.json are never overwritten, so hand edits (keys, tiles, anchor, skip) stay.
//
// Pack reads every line, cleans the picture (PROMPT-NOTES section 4: alpha under 40 cleared,
// groups of pixels smaller than 10% of the largest dropped, 6% for buildings), measures its
// bounding box, works out its anchor (the point that stands on a tile centre, or for a building
// the footprint's front corner), and packs all of them into 2048-wide sheets in
// public/hollow-lands/art/ with manifest.json beside them. The game reads only that manifest.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { TPL } from '../../src/hollowlands/sim/data/buildings';
import { B, F } from '../../src/hollowlands/sim/types';
import { blank, readPng, writePng, type Img } from './png';
import { artFitSource, sameText } from '../../src/hollowlands/dev/artfitGen';

const ROOT = resolve(process.cwd());
const ART = join(ROOT, 'art/hollow-lands');
const SRC = join(ART, 'src');
const LIST = join(ART, 'art.json');
const OUT = join(ROOT, 'public/hollow-lands/art');
const SHEET_W = 2048;
const SHEET_MAX_H = 2048;

/** One line of art.json: a source picture and what it stands for. */
export interface Item {
  file: string;
  kind: 'building' | 'prop' | 'furniture' | 'folk' | 'person' | 'base' | 'ground' | 'wall' | 'misc';
  /** sim building keys, trade keys ("smith", "farmer/f", "child/m"), herd keys ("herd:cow") or named props */
  keys?: string[];
  /** sim tile codes (names in B) this picture stands for */
  tiles?: string[];
  /** natural features (names in F) */
  feats?: string[];
  /** footprint in tiles, buildings only: [w, h] with w along x (the lower-left face) */
  fp?: [number, number];
  /** buildings: which face the picture's door is on, 'S' (lower left, the default) or 'E' (lower right) */
  door?: 'S' | 'E';
  /** the footprint was checked by eye: never turn it from the base line */
  fpFixed?: boolean;
  /** override of the anchor, in source-canvas pixels */
  anchor?: [number, number];
  /** buildings drawn smaller than their plot: stand them in its middle rather than at its front corner */
  centre?: boolean;
  /** override of the smallest group kept, as a share of the largest */
  cut?: number;
  /** keep in the source folder but leave out of the game */
  skip?: boolean;
  note?: string;
}
interface ListFile { _doc?: string[]; items: Item[] }

/** What the game reads for each sprite. */
export interface Entry {
  id: string;
  kind: Item['kind'];
  keys?: string[];
  tiles?: number[];
  feats?: number[];
  fp?: [number, number];
  door?: 'S' | 'E';
  /** sheet index and the trimmed frame on it */
  s: number; x: number; y: number; w: number; h: number;
  /** anchor inside the frame */
  ax: number; ay: number;
}

const KIND_OF: Record<string, Item['kind']> = {
  building: 'building', buildings: 'building', props: 'prop', prop: 'prop', nature: 'prop', street: 'prop', furniture: 'furniture',
  villagers: 'folk', people: 'folk', folk: 'folk', animals: 'folk', bases: 'base', ground: 'ground', tiles: 'ground', walls: 'wall', wall: 'wall', castle: 'wall',
};
/** How far below the anchor the picture's lowest pixel sits, per kind (the prototype's "lift"). */
const DROP: Record<string, number> = { building: 2, prop: 3, folk: 2, base: 2, furniture: 4, wall: 3, ground: 0, misc: 2 };

function loadList(): ListFile {
  return existsSync(LIST) ? (JSON.parse(readFileSync(LIST, 'utf8')) as ListFile) : { items: [] };
}
const DOC = [
  'Every picture the game may use, one per line. Edit by hand: keys/tiles/feats say what it stands for, fp is a building footprint [w, h]',
  '(w along x, the lower-left face), anchor [x, y] overrides the measured anchor (source pixels), cut the stray-pixel threshold, skip leaves it out.',
  'Then run: npm run hl:art   (or npm run hl:art -- <folder of downloads> --set <name> to add new pictures first)',
];
function saveList(l: ListFile): void {
  l.items.sort((a, b) => a.file.localeCompare(b.file, 'en', { numeric: true }));
  writeFileSync(LIST, `{\n "_doc": ${JSON.stringify(l._doc ?? DOC, null, 2).replace(/\n/g, '\n ')},\n "items": [\n${l.items.map((i) => '  ' + JSON.stringify(i)).join(',\n')}\n ]\n}\n`);
}

function tplSize(k: string): [number, number] | undefined {
  const t = TPL[k];
  if (!t) return undefined;
  return [Math.max(...t.rows.map((r) => r.length)), t.rows.length];
}

/** Footprints a set's NOTES.md gives, as "<name> ... 7x5". */
function notesSizes(dir: string): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  const f = join(dir, 'NOTES.md');
  if (!existsSync(f)) return out;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = /(\d+)\s*[x×]\s*(\d+)/.exec(line);
    if (!m) continue;
    // the size goes to the building keys named on that line (not to every word on it)
    for (const w of line.toLowerCase().match(/[a-z][a-z0-9_~-]*/g) ?? []) if (TPL[w] && !out.has(w)) out.set(w, [Number(m[1]), Number(m[2])]);
  }
  return out;
}

function importDir(dir: string, set: string, list: ListFile, only: Set<string> | null): void {
  const have = new Set(list.items.map((i) => i.file));
  const sizes = notesSizes(dir);
  let added = 0;
  const walk = (d: string, depth: number): void => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (depth < 4) { for (const [k, v] of notesSizes(p)) if (!sizes.has(k)) sizes.set(k, v); walk(p, depth + 1); } continue; }
      if (extname(n).toLowerCase() !== '.png' || /^check|^sheet|^contact/i.test(n)) continue;
      if (only && !only.has(basename(n, '.png')) && !only.has(n)) continue;
      const rel = relative(dir, p).replace(/\\/g, '/');
      const file = `${set}/${rel}`;
      const dest = join(SRC, file);
      mkdirSync(dirname(dest), { recursive: true });
      if (existsSync(dest) && !readFileSync(dest).equals(readFileSync(p))) console.log(`  ! ${file}: replaced by a different picture of the same name`);
      copyFileSync(p, dest);
      if (have.has(file)) continue;
      // the kind is the first folder on the way that names one (raw/, mirrored/ and the like are skipped)
      const segs = [basename(dir), ...rel.split('/').slice(0, -1)].map((q) => q.toLowerCase());
      const kind = segs.reverse().map((q) => KIND_OF[q]).find(Boolean) ?? 'misc';
      const stem = basename(n, '.png').replace(/[-_]\d+$/, '');
      const it: Item = { file, kind, keys: [stem] };
      if (kind === 'building') {
        const fp = sizes.get(stem) ?? tplSize(stem);
        if (fp) it.fp = fp;
        else it.note = 'no footprint known: set fp by hand';
      }
      list.items.push(it);
      have.add(file);
      added++;
    }
  };
  walk(dir, 0);
  console.log(`import ${dir} -> src/${set}: ${added} new line(s) in art.json`);
}

// ---------- clean and measure ----------

interface Clean { img: Img; x0: number; y0: number; x1: number; y1: number; dropped: number }

function clean(src: Img, cut: number, edges: boolean): Clean {
  const { w, h } = src;
  const d = new Uint8Array(src.d);
  for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] < 40) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = d[i * 4 + 3] = 0;
  // label 8-connected groups of opaque pixels
  const lab = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!d[i * 4 + 3] || lab[i] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    lab[i] = id;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop()!;
      n++;
      const x = j % w;
      const y = (j - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const k = yy * w + xx;
        if (d[k * 4 + 3] && lab[k] < 0) { lab[k] = id; stack.push(k); }
      }
    }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes);
  // pictures cut from a generated sheet carry scraps of their neighbours along the canvas edge: any group
  // but the largest that touches the edge goes too
  if (edges) {
    const edge = new Set<number>();
    for (let x = 0; x < w; x++) { if (lab[x] >= 0) edge.add(lab[x]); if (lab[(h - 1) * w + x] >= 0) edge.add(lab[(h - 1) * w + x]); }
    for (let y = 0; y < h; y++) { if (lab[y * w] >= 0) edge.add(lab[y * w]); if (lab[y * w + w - 1] >= 0) edge.add(lab[y * w + w - 1]); }
    for (const id of edge) if (sizes[id] < big) sizes[id] = -1;
  }
  let dropped = 0;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < w * h; i++) {
    if (lab[i] < 0) continue;
    if (sizes[lab[i]] < big * cut) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = d[i * 4 + 3] = 0; dropped++; continue; }
    const x = i % w;
    const y = (i - x) / w;
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x + 1 > x1) x1 = x + 1;
    if (y + 1 > y1) y1 = y + 1;
  }
  if (x1 <= x0) { x0 = y0 = 0; x1 = y1 = 1; }
  return { img: { w, h, d }, x0, y0, x1, y1, dropped };
}

function anchorOf(it: Item, c: Clean): [number, number] {
  if (it.anchor) return it.anchor;
  const drop = DROP[it.kind] ?? 2;
  if (it.kind === 'building' && it.fp) { const [x, y] = baseCorner(c, it.fp, drop);
    if (!it.centre) return [x, y];
    const wl = it.fp[0] * 12, wr = it.fp[1] * 12, L = x - c.x0, R = c.x1 - x;
    return [x + Math.round((R - L - (wr - wl)) / 2), y + Math.max(0, Math.round((wl + wr - L - R) / 4))];
  }
  return [Math.round((c.x0 + c.x1) / 2), c.y1 - drop];
}

/**
 * A building's front corner, found from its base line rather than its bounding box (an anvil or a cart
 * beside the building widens the box): the point from which the two front wall feet, running up-left
 * for w tiles and up-right for h tiles at the 2:1 slope, best follow the picture's lower outline
 * (opaque just above the line, clear just below it).
 */
function baseCorner(c: Clean, fp: [number, number], drop: number): [number, number, number] {
  const { w: W, h: H, d } = c.img;
  const op = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 0;
  const [w, h] = fp;
  let best = -1;
  let bx = c.x0 + Math.round(((c.x1 - c.x0) * w) / (w + h));
  let by = c.y1 - drop;
  for (let fy = c.y1 - 40; fy <= c.y1 + 1; fy++) {
    for (let fx = c.x0; fx <= c.x1; fx++) {
      let n = 0;
      for (let t = 0; t <= w * 12 * 0.95; t++) { const x = fx - t, y = Math.round(fy - t / 2); if (op(x, y - 1) && !op(x, y + 2)) n++; }
      for (let t = 1; t <= h * 12 * 0.95; t++) { const x = fx + t, y = Math.round(fy - t / 2); if (op(x, y - 1) && !op(x, y + 2)) n++; }
      if (n > best) { best = n; bx = fx; by = fy; }
    }
  }
  return [bx, by, best];
}

function codes(names: string[] | undefined, table: Record<string, number>, what: string, file: string): number[] | undefined {
  if (!names?.length) return undefined;
  return names.map((n) => {
    const v = table[n];
    if (v === undefined) throw new Error(`${file}: unknown ${what} "${n}"`);
    return v;
  });
}

// ---------- pack ----------

function pack(list: ListFile): void {
  type Sprite = { it: Item; c: Clean; ax: number; ay: number; w: number; h: number; s: number; x: number; y: number };
  const sprites: Sprite[] = [];
  let dropped = 0;
  const warn: string[] = [];
  let turnedAny = false;
  for (const it of list.items) {
    if (it.skip) continue;
    const path = join(SRC, it.file);
    if (!existsSync(path)) { warn.push(`missing ${it.file}`); continue; }
    const c = clean(readPng(readFileSync(path)), it.cut ?? (it.kind === 'building' || it.kind === 'wall' ? 0.06 : 0.1), it.kind === 'furniture' || it.kind === 'folk' || it.kind === 'prop' || it.kind === 'base');
    if (c.dropped) dropped++;
    // a building drawn the other way round from its listed footprint (long side lower right instead of lower
    // left, say) is found from its base line, and listed the way it is drawn
    if (it.kind === 'building' && it.fp && it.fp[0] !== it.fp[1] && !it.anchor && !it.fpFixed) {
      const a = baseCorner(c, it.fp, 2)[2];
      const turned: [number, number] = [it.fp[1], it.fp[0]];
      const b = baseCorner(c, turned, 2)[2];
      if (b > a * 1.1) { warn.push(`${it.file}: drawn ${turned[0]}x${turned[1]}, not ${it.fp[0]}x${it.fp[1]} (base fit ${b} vs ${a}); listed as drawn`); it.fp = turned; turnedAny = true; }
    }
    const [ax, ay] = anchorOf(it, c);
    if (it.kind === 'building') {
      if (!it.fp) warn.push(`${it.file}: building without a footprint`);
      else {
        const want = (it.fp[0] + it.fp[1]) * 12;
        const got = c.x1 - c.x0;
        if (Math.abs(got - want) > want * 0.1) warn.push(`${it.file}: base ${got}px for a ${it.fp[0]}x${it.fp[1]} footprint (wants ${want}px)`);
      }
    }
    sprites.push({ it, c, ax, ay, w: c.x1 - c.x0, h: c.y1 - c.y0, s: 0, x: 0, y: 0 });
  }
  // shelves, tallest first; 1px of clear space round every frame
  const order = sprites.slice().sort((a, b) => b.h - a.h || b.w - a.w || a.it.file.localeCompare(b.it.file));
  const heights: number[] = [];
  let s = 0, x = 1, y = 1, shelf = 0;
  for (const sp of order) {
    if (x + sp.w + 1 > SHEET_W) { x = 1; y += shelf + 1; shelf = 0; }
    if (y + sp.h + 1 > SHEET_MAX_H) { heights[s] = y + shelf + 1; s++; x = 1; y = 1; shelf = 0; }
    sp.s = s; sp.x = x; sp.y = y;
    x += sp.w + 1;
    shelf = Math.max(shelf, sp.h);
  }
  heights[s] = y + shelf + 1;
  mkdirSync(OUT, { recursive: true });
  const sheets = heights.map((hh) => blank(SHEET_W, Math.ceil(hh / 4) * 4));
  for (const sp of sprites) {
    const dst = sheets[sp.s];
    const src = sp.c.img;
    for (let yy = 0; yy < sp.h; yy++) {
      const so = ((sp.c.y0 + yy) * src.w + sp.c.x0) * 4;
      dst.d.set(src.d.subarray(so, so + sp.w * 4), ((sp.y + yy) * dst.w + sp.x) * 4);
    }
  }
  const names: string[] = [];
  // each sheet's address carries a hash of its bytes, so a browser never pairs a cached old sheet with a new manifest
  sheets.forEach((im, i) => { const n = `sheet-${i}.png`; const png = writePng(im); writeFileSync(join(OUT, n), png); names.push(`${n}?v=${createHash('sha1').update(png).digest('hex').slice(0, 12)}`); });
  const entries: Entry[] = sprites.map((sp) => {
    const it = sp.it;
    const e: Entry = { id: it.file.replace(/\.png$/i, ''), kind: it.kind, s: sp.s, x: sp.x, y: sp.y, w: sp.w, h: sp.h, ax: sp.ax - sp.c.x0, ay: sp.ay - sp.c.y0 };
    if (it.keys?.length) e.keys = it.keys;
    const t = codes(it.tiles, B as unknown as Record<string, number>, 'tile', it.file);
    if (t) e.tiles = t;
    const f = codes(it.feats, F as unknown as Record<string, number>, 'feature', it.file);
    if (f) e.feats = f;
    if (it.fp) e.fp = it.fp;
    if (it.kind === 'building') e.door = it.door ?? 'S';
    return e;
  });
  entries.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  const man = { v: 1, sheets: names.map((n, i) => ({ file: n, w: SHEET_W, h: sheets[i].h })), sprites: entries };
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(man).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  const kinds: Record<string, number> = {};
  for (const e of entries) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
  console.log(`packed ${entries.length} sprites (${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')}) into ${names.length} sheet(s) of ${SHEET_W}x[${sheets.map((q) => q.h).join(', ')}]; stray pixels removed from ${dropped}`);
  for (const w of warn) console.log('  ! ' + w);
  if (turnedAny) {
    saveList(list);
    console.log('  ! art.json changed: building footprints were turned to match their pictures');
  }
}

/** The sim's table of pictured footprints (sim/data/artfit.ts) is not rewritten here: say when it no longer agrees. */
function checkFit(): void {
  const fit = join(ROOT, 'src/hollowlands/sim/data/artfit.ts');
  if (existsSync(fit) && sameText(readFileSync(fit, 'utf8'), artFitSource(readFileSync(LIST, 'utf8')))) return;
  console.log('  ! art.json and the sim\'s picture table (src/hollowlands/sim/data/artfit.ts) no longer agree. That table steers');
  console.log('    where new buildings go: run npm run hl:artfit, bump SIM_V and update the golden on purpose.');
}

// ---------- main ----------

const args = process.argv.slice(2);
const list = loadList();
const setAt = args.indexOf('--set');
const set = setAt >= 0 ? args[setAt + 1] : '';
const onlyAt = args.indexOf('--only');
const dirs = args.filter((a, i) => !a.startsWith('--') && (setAt < 0 || i !== setAt + 1) && (onlyAt < 0 || i !== onlyAt + 1));
for (const d of dirs) {
  const abs = resolve(d);
  if (!existsSync(abs)) throw new Error(`no such folder: ${abs}`);
  importDir(abs, set || basename(abs), list, onlyAt >= 0 ? new Set(args[onlyAt + 1].split(',')) : null);
}
mkdirSync(ART, { recursive: true });
if (dirs.length || !existsSync(LIST)) saveList(list);
pack(list);
checkFit();

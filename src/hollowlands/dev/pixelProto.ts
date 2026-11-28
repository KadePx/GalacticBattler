// Pixel-art look prototype (dev only, not part of the build). Runs a local colony from a seed and
// draws it with generated sprite art instead of the game's own drawing code, to judge the style.
//   /hollow-lands/pixel-proto/?seed=8&pop=60&pre=120
// Reads colony state only; never writes to it.
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../config';
import { createColony, step, type Colony } from '../sim/index';
import { STAGE, stage } from '../sim/pawn';
import { B, F, T, type Bld, type Pawn } from '../sim/types';
import { dateText } from '../text';

// one sim tile is half an art tile: a 7-tile house is then about one 96 px building sprite wide
const TS = 16;
const U = TS / 32;
const A = '/hollow-lands/pixel-proto/assets/';
const q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };

const img = (src: string): Promise<HTMLImageElement> => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error(src)); i.src = A + src; });
const hash = (a: number, b = 0): number => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const BK = ['cottage', 'hall', 'wizard', 'boat', 'forge', 'windmill'] as const;
type BKind = (typeof BK)[number];

interface Art {
  props: HTMLImageElement[];
  folk: HTMLImageElement[];
  blds: Record<BKind, HTMLImageElement[]>;
  wang: Map<string, [number, number]>;
  sheet: HTMLImageElement;
}

async function loadArt(): Promise<Art> {
  const [props, folk, sheet, meta] = await Promise.all([
    Promise.all(Array.from({ length: 16 }, (_, i) => img(`props/prop-${i}.png`))),
    Promise.all(Array.from({ length: 64 }, (_, i) => img(`villagers/v-${i}.png`))),
    img('road-grass-tiles.png'),
    fetch(A + 'road-grass-tiles.json').then((r) => r.json()),
  ]);
  const blds = {} as Record<BKind, HTMLImageElement[]>;
  for (const k of BK) blds[k] = await Promise.all([0, 1, 2, 3].map((i) => img(`buildings/${k}-${i}.png`)));
  const wang = new Map<string, [number, number]>();
  for (const t of meta.tileset_data.tiles) {
    const c = t.corners;
    const bit = (s: string): string => (s === 'lower' ? '1' : '0');
    wang.set(bit(c.NW) + bit(c.NE) + bit(c.SW) + bit(c.SE), [t.bounding_box.x, t.bounding_box.y]);
  }
  return { props, folk, blds, wang, sheet };
}

// prop sheet order (see the study's props-sheet.png)
const P = { WELL: 0, STALL: 1, BARREL: 2, CRATES: 3, OAK: 4, PINE: 5, BUSH: 6, HAY: 7, PICKET: 8, PALISADE: 9, STONE: 10, GATE: 11, LAMP: 12, BENCH: 13, CART: 14, SIGN: 15 };

const FLAT: Record<number, string> = { [T.SAND]: '#e3cf8f', [T.MARSH]: '#5f8f4a', [T.SHALLOW]: '#4a9ec0', [T.DEEP]: '#2f76a3', [T.ROCK]: '#7b7f8a' };

function bldKind(b: Bld): [BKind, number] {
  const k = b.k;
  const pick = (n: number[]): number => n[Math.floor(hash(b.id, 11) * n.length)];
  if (/smith|forge|kiln|foundry/.test(k)) return ['forge', pick([0, 1, 2, 3])];
  if (/mill/.test(k)) return ['windmill', pick([0, 1, 2])];
  if (/tavern|inn|brew/.test(k)) return ['boat', pick([1, 2])];
  if (/shrine|temple|school|herbal|infirm|tower/.test(k)) return ['wizard', pick([0, 1, 2])];
  if (/hall|manor|longhouse|guard|bath|granary|town/.test(k)) return ['hall', pick([0, 1, 2, 3])];
  if (/bighouse|store|workshop|tanner/.test(k)) return ['cottage', 2];
  if (/shack|kitchen/.test(k)) return ['cottage', 1];
  return ['cottage', pick([0, 3])];
}

function folkIndex(c: Colony, p: Pawn): number {
  const s = stage(c, p);
  if (s === STAGE.BABY) return -1;
  if (s === STAGE.CHILD || s === STAGE.TEEN) return p.sex ? 15 : 16;
  if (c.gov?.ruler === p.id) return p.sex ? 5 : 6;
  const k = p.prof ?? '';
  if (/farm/.test(k)) return p.sex ? 0 : 1;
  if (/smith/.test(k)) return 2;
  if (/guard|warden|soldier|militia/.test(k)) return 3;
  if (/knight/.test(k)) return 4;
  if (/priest|cleric/.test(k)) return 7;
  if (/scholar|mage|scribe/.test(k)) return 8;
  if (/merchant|trader/.test(k)) return 9;
  if (/baker|cook/.test(k)) return 10;
  if (/wood|lumber/.test(k)) return 11;
  if (/mine|mason|quarry/.test(k)) return 12;
  if (/fish/.test(k)) return 13;
  if (/hunt/.test(k)) return 14;
  if (/brew|tavern/.test(k)) return 18;
  if (/bard|minstrel/.test(k)) return 19;
  if (/herd|shepherd/.test(k)) return 20;
  if (/cart|haul/.test(k)) return 21;
  if (s === STAGE.ELDER) return p.sex ? 42 : 17;
  const pool = p.sex ? [32, 35, 38, 41, 44, 46, 48, 51] : [33, 34, 39, 49, 1, 33];
  return pool[Math.floor(hash(p.id, 3) * pool.length)];
}

const HERD: Record<string, number> = { chicken: 25, cow: 29, dog: 24, goat: 52, sheep: 27, pig: 28, horse: 31, cat: 26 };

async function main(): Promise<void> {
  const hud = document.getElementById('hud') as HTMLDivElement;
  const cv = document.getElementById('c') as HTMLCanvasElement;
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  const art = await loadArt();
  const c = createColony({ seed: num('seed', 8), pop: num('pop', 60) });
  const pre = num('pre', 60) * TICKS_PER_DAY;
  for (let i = 0; i < pre; ) {
    const t0 = performance.now();
    while (i < pre && performance.now() - t0 < 40) { step(c); i++; }
    hud.textContent = `growing the town… day ${Math.floor(i / TICKS_PER_DAY)} of ${pre / TICKS_PER_DAY}`;
    await new Promise((r) => setTimeout(r, 0));
  }
  (window as unknown as { __px: unknown }).__px = { c };
  const W = c.w;
  const H = c.h;

  // ---- ground: grass and road from the Wang set, flat colour for what has no art yet ----
  const ground = document.createElement('canvas');
  ground.width = W * TS;
  ground.height = H * TS;
  const gg = ground.getContext('2d') as CanvasRenderingContext2D;
  const covered = new Uint8Array(W * H);
  let facades: { b: Bld; kind: BKind; v: number }[] = [];
  // Streets: where feet have worn the ground, tidied so a street is a clean band and a square is whole.
  let roadMask = new Uint8Array(W * H);
  const road = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && roadMask[y * W + x] === 1;
  const buildRoads = (): void => {
    let m = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) m[i] = !covered[i] && (c.wear[i] > 150 || c.st[i] === B.PAVING) && c.ter[i] !== T.SHALLOW && c.ter[i] !== T.DEEP ? 1 : 0;
    for (let pass = 0; pass < 3; pass++) {
      const n = new Uint8Array(W * H);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (covered[i]) continue;
        let k = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) k += m[i + dy * W + dx];
        // keep a street that runs straight through even when it is one tile wide
        const line = (m[i - 1] && m[i + 1]) || (m[i - W] && m[i + W]);
        n[i] = k >= 5 || (m[i] && line && k >= 3) ? 1 : 0;
      }
      m = n;
    }
    roadMask = m;
  };
  const buildStatic = (): void => {
    covered.fill(0);
    facades = [];
    for (const b of c.blds) {
      if (!b.built || b.crop) continue;
      let walls = 0;
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
        const i = y * W + x;
        if (c.sb[i] === b.id && (c.st[i] === B.WALL_WOOD || c.st[i] === B.WALL_STONE)) walls++;
      }
      if (walls < 4 || b.w > 14 || b.h > 14) continue;
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) covered[y * W + x] = 1;
      const [kind, v] = bldKind(b);
      facades.push({ b, kind, v });
    }
    gg.imageSmoothingEnabled = false;
    const fr = (x: number, y: number, ax: number, ay: number, w: number, h: number): void => gg.fillRect(x * TS + ax * U, y * TS + ay * U, Math.max(1, w * U), Math.max(1, h * U));
    buildRoads();
    const [gx, gy] = art.wang.get('0000') as [number, number];
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) gg.drawImage(art.sheet, gx, gy, 32, 32, x * TS, y * TS, 32, 32);
    for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
      const key = (road(x, y) ? '1' : '0') + (road(x + 1, y) ? '1' : '0') + (road(x, y + 1) ? '1' : '0') + (road(x + 1, y + 1) ? '1' : '0');
      if (key === '0000') continue;
      const [sx, sy] = art.wang.get(key) as [number, number];
      gg.drawImage(art.sheet, sx, sy, 32, 32, x * TS + TS / 2, y * TS + TS / 2, TS, TS);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const flat = FLAT[c.ter[i]];
      if (flat) {
        gg.fillStyle = flat;
        gg.fillRect(x * TS, y * TS, TS, TS);
        if ((c.ter[i] === T.SHALLOW || c.ter[i] === T.DEEP) && hash(i, 5) < 0.2) { gg.fillStyle = '#bfe6f0'; fr(x, y, 6 + Math.floor(hash(i, 6) * 12), 8 + Math.floor(hash(i, 8) * 14), 10, 2); }
        if (c.ter[i] === T.ROCK && hash(i, 5) < 0.3) { gg.fillStyle = '#5c6070'; fr(x, y, 4 + Math.floor(hash(i, 6) * 16), 6 + Math.floor(hash(i, 8) * 16), 8, 6); }
      }
      if (c.st[i] === B.TILLED) {
        gg.fillStyle = '#9b6b3d';
        gg.fillRect(x * TS, y * TS, TS, TS);
        gg.fillStyle = '#7d5430';
        gg.fillRect(x * TS, y * TS + 3, TS, 1);
        gg.fillRect(x * TS, y * TS + 11, TS, 1);
        if (c.crop[i] > 0) {
          gg.fillStyle = c.crop[i] > 180 ? '#f2c94c' : '#4fa63a';
          const hgt = 2 + Math.floor((c.crop[i] / 255) * 4);
          for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) gg.fillRect(x * TS + 2 + k * 5, y * TS + r * 8 + 7 - hgt, 2, hgt);
        }
      }
    }
  };
  buildStatic();

  // ---- camera ----
  let zoom = 3;
  let camX = (c.cx + 0.5) * TS;
  let camY = (c.cy + 0.5) * TS;
  let speed = 20;
  let drag: { x: number; y: number } | null = null;
  const fit = (): void => { cv.width = Math.ceil(innerWidth); cv.height = Math.ceil(innerHeight); };
  fit();
  addEventListener('resize', fit);
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointerup', () => { drag = null; });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    camX -= (e.clientX - drag.x) / zoom;
    camY -= (e.clientY - drag.y) / zoom;
    drag = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(1, Math.min(6, zoom + (e.deltaY < 0 ? 1 : -1))); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.key === '1') speed = 1;
    if (e.key === '2') speed = 20;
    if (e.key === '3') speed = 120;
    if (e.key === ' ') speed = speed ? 0 : 20;
  });

  // ---- per-frame drawing: everything standing up is sorted by its foot line ----
  type Draw = { y: number; f: () => void };
  const sprite = (list: Draw[], im: HTMLImageElement, cx: number, foot: number, scale = 1, sx = 0, sw = im.width): void => {
    const w = sw * scale;
    const h = im.height * scale;
    list.push({ y: foot, f: () => g.drawImage(im, sx, 0, sw, im.height, Math.round(cx - w / 2), Math.round(foot - h), w, h) });
  };
  const pos = (p: Pawn, tf: number): [number, number] => {
    const a = p.act;
    if (a.path && a.path.length > 1 && tf < a.ta && a.ta > a.t0) {
      const f = Math.max(0, (tf - a.t0) / (a.ta - a.t0)) * (a.path.length - 1);
      const i = Math.min(a.path.length - 2, Math.floor(f));
      const u = f - i;
      const x0 = a.path[i] % W;
      const y0 = (a.path[i] - x0) / W;
      const x1 = a.path[i + 1] % W;
      const y1 = (a.path[i + 1] - x1) / W;
      return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
    }
    return [a.tx, a.ty];
  };

  let acc = 0;
  let last = performance.now();
  let lastStatic = c.tick;
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += (dt * speed * TICKS_PER_DAY) / 1440; // speed 1 = the live game's pace (a day in 24 minutes)
    while (acc >= 1) { step(c); acc -= 1; }
    if (c.tick - lastStatic >= TICKS_PER_HOUR * 3) { buildStatic(); lastStatic = c.tick; }
    const tf = c.tick + acc;

    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#0a0d14';
    g.fillRect(0, 0, cv.width, cv.height);
    const ox = Math.round(cv.width / 2 - camX * zoom);
    const oy = Math.round(cv.height / 2 - camY * zoom);
    g.setTransform(zoom, 0, 0, zoom, ox, oy);
    g.drawImage(ground, 0, 0);

    const x0 = Math.max(0, Math.floor(-ox / zoom / TS) - 4);
    const y0 = Math.max(0, Math.floor(-oy / zoom / TS) - 3);
    const x1 = Math.min(W, Math.ceil((cv.width - ox) / zoom / TS) + 4);
    const y1 = Math.min(H, Math.ceil((cv.height - oy) / zoom / TS) + 8);
    const list: Draw[] = [];
    const pr = art.props;
    const fr = (x: number, y: number, ax: number, ay: number, w: number, h: number): void => g.fillRect(x * TS + ax * U, y * TS + ay * U, Math.max(1, w * U), Math.max(1, h * U));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * W + x;
      const mx = (x + 0.5) * TS;
      const foot = (y + 1) * TS;
      const f = c.feat[i];
      if (f === F.TREE) sprite(list, pr[P.OAK], mx, foot + 4);
      else if (f === F.PINE) sprite(list, pr[P.PINE], mx, foot + 4);
      else if (f === F.BUSH || f === F.SAPLING) sprite(list, pr[P.BUSH], mx, foot + 2, 0.5);
      else if (f === F.BOULDER || f === F.ORE) list.push({ y: foot, f: () => { g.fillStyle = '#3c3f4c'; fr(x, y, 5, 11, 22, 17); g.fillStyle = f === F.ORE ? '#b9773c' : '#8d909b'; fr(x, y, 7, 12, 18, 13); g.fillStyle = '#b9bcc6'; fr(x, y, 9, 13, 8, 4); } });
      else if (f === F.STUMP || f === F.LOG) list.push({ y: foot, f: () => { g.fillStyle = '#3d2a1c'; fr(x, y, 9, 17, 14, 11); g.fillStyle = '#c99c62'; fr(x, y, 11, 18, 10, 5); } });
      else if (f === F.FLOWERS || f === F.HERB || f === F.MUSHROOM) list.push({ y: foot - TS, f: () => { g.fillStyle = f === F.MUSHROOM ? '#e04b3c' : f === F.HERB ? '#2f7d3a' : '#f6e05e'; for (let k = 0; k < 3; k++) fr(x, y, 4 + Math.floor(hash(i, k) * 22), 6 + Math.floor(hash(i, k + 9) * 20), 4, 4); } });
      else if (f === F.REEDS) list.push({ y: foot, f: () => { g.fillStyle = '#3c7a35'; for (let k = 0; k < 4; k++) fr(x, y, 4 + k * 7, 8 + Math.floor(hash(i, k) * 8), 3, 18); } });
      if (covered[i]) continue;
      const s = c.st[i];
      if (s === B.PALISADE || s === B.WALL_WOOD) sprite(list, pr[P.PALISADE], mx, foot + 6, 1, 24, TS);
      else if (s === B.CWALL || s === B.CTOWER || s === B.WALL_STONE || f === F.RUIN) sprite(list, pr[P.STONE], mx, foot + 6, 1, 24, TS);
      else if (s === B.FENCE || s === B.LOWWALL) sprite(list, pr[P.PICKET], mx, foot + 6, 1, 24, TS);
      else if (s === B.WELL || s === B.PUMP || s === B.FOUNTAIN) sprite(list, pr[P.WELL], mx, foot + 8);
      else if (s === B.LAMPPOST) sprite(list, pr[P.LAMP], mx + 4, foot + 2);
      else if (s === B.SEAT) sprite(list, pr[P.BENCH], mx, foot + 6, 0.5);
      else if (s === B.SIGNPOST || s === B.WAYSHRINE) sprite(list, pr[P.SIGN], mx, foot + 2, 0.5);
      else if (s === B.HAY) sprite(list, pr[P.HAY], mx, foot + 4, 0.5);
      else if (s === B.CRATE || s === B.BIN) sprite(list, pr[P.CRATES], mx, foot + 4, 0.5);
      else if (s === B.BARREL || s === B.VAT) sprite(list, pr[P.BARREL], mx, foot + 4, 0.5);
      else if (s === B.GRAVE) list.push({ y: foot, f: () => { g.fillStyle = '#2b2d38'; fr(x, y, 8, 4, 16, 24); g.fillStyle = '#a9acb6'; fr(x, y, 10, 6, 12, 20); } });
      else if (s === B.RUBBLE) list.push({ y: foot - TS / 2, f: () => { g.fillStyle = '#6d7080'; for (let k = 0; k < 4; k++) fr(x, y, 3 + Math.floor(hash(i, k) * 22), 6 + Math.floor(hash(i, k + 4) * 20), 8, 6); } });
    }
    for (const fc of facades) {
      const b = fc.b;
      if (b.x + b.w < x0 - 8 || b.x > x1 + 8 || b.y + b.h < y0 - 8 || b.y > y1 + 12) continue;
      const im = art.blds[fc.kind][fc.v];
      const scale = Math.max(b.w, b.h) >= 11 ? 2 : 1; // whole-number scales only, so every pixel is the same size
      sprite(list, im, (b.x + b.w / 2) * TS, (b.y + b.h) * TS + 3, scale);
    }
    for (const p of c.pawns) {
      const [px, py] = pos(p, tf);
      const ti = Math.round(py) * W + Math.round(px);
      if (covered[ti]) continue; // indoors: behind the building's face
      const k = folkIndex(c, p);
      if (k < 0) continue;
      const kid = stage(c, p) <= STAGE.TEEN;
      sprite(list, art.folk[k], (px + 0.5) * TS, (py + 1) * TS, kid ? 0.75 : 1);
    }
    for (const a of c.herd ?? []) {
      if (covered[Math.round(a.y) * W + Math.round(a.x)]) continue;
      sprite(list, art.folk[HERD[a.k] ?? 27], (a.x + 0.5) * TS, (a.y + 1) * TS, a.k === 'chicken' ? 0.75 : 1);
    }
    list.sort((u, v) => u.y - v.y);
    for (const d of list) d.f();

    // night
    const hr = ((c.tick % TICKS_PER_DAY) + acc) / TICKS_PER_HOUR;
    const dark = hr < 5 || hr > 21 ? 0.55 : hr < 7 ? (0.55 * (7 - hr)) / 2 : hr > 19 ? (0.55 * (hr - 19)) / 2 : 0;
    if (dark > 0) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = `rgba(14, 18, 60, ${dark})`;
      g.fillRect(0, 0, cv.width, cv.height);
    }
    hud.textContent = `${c.name} · ${dateText(c.tick, true)} · ${c.pawns.length} people\nzoom ${zoom}× (wheel) · drag to move · speed ${speed}× (keys 1 2 3, space pauses)\npixel-art look test: generated art, sim unchanged`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void main().catch((e) => { (document.getElementById('hud') as HTMLDivElement).textContent = 'failed: ' + String(e); });

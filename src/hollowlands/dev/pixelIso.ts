// Isometric pixel-art look prototype (dev only, not part of the build). Runs a local colony from a
// seed and draws it on a diamond grid with generated sprite art, to judge the style.
//   /hollow-lands/pixel-proto/iso.html?seed=8&pop=60&pre=120
// Reads colony state only; never writes to it.
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../config';
import { createColony, step, type Colony } from '../sim/index';
import { STAGE, stage } from '../sim/pawn';
import { B, F, T, type Bld, type Pawn } from '../sim/types';
import { dateText } from '../text';

// One sim tile is a 24x12 diamond, so a 7x5 house is about one 128 px building sprite wide.
const HW = 12;
const HH = 6;
const A = '/hollow-lands/pixel-proto/iso-assets/';
const q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
const img = (src: string): Promise<HTMLImageElement> => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error(src)); i.src = A + src; });
const hash = (a: number, b = 0): number => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const BK = ['cottage', 'hall', 'forge', 'tavern', 'windmill', 'chapel'] as const;
type BKind = (typeof BK)[number];
const P = { WELL: 0, STALL: 1, BARREL: 2, CRATES: 3, TREE: 4, PINE: 5, BUSH: 6, HAY: 7, PICKET: 8, PALISADE: 10, LAMP: 12, BENCH: 13, CART: 14, SIGN: 15 };
// furniture sheet order (see the study's iso/sheet-furniture.png)
const FURN: Record<number, number> = {
  [B.BED]: 0, [B.TABLE]: 1, [B.CHAIR]: 2, [B.HEARTH]: 3, [B.STOVE]: 4, [B.BENCH]: 5, [B.ANVIL]: 6, [B.CRATE]: 7, [B.BARREL]: 8, [B.ALTAR]: 9,
  [B.PEW]: 10, [B.LOOM]: 11, [B.SHELF]: 12, [B.COT]: 13, [B.STATUE]: 14, [B.TORCH]: 15, [B.RUG]: 16, [B.WARDROBE]: 17, [B.LAMP]: 18, [B.BOOKS]: 19,
  [B.DESK]: 20, [B.RACK]: 21, [B.CAULDRON]: 22, [B.VAT]: 23, [B.BIN]: 24, [B.BATH]: 25, [B.CHESS]: 26, [B.DARTS]: 27, [B.MUSIC]: 28, [B.DRYRACK]: 29,
  [B.BRAZIER]: 30, [B.TROUGH]: 31, [B.STRAW]: 32, [B.THRONE]: 33, [B.BANNER]: 34, [B.TAPESTRY]: 34, [B.HAY]: 35, [B.FORGE]: 36,
};
const HERD: Record<string, number> = { chicken: 25, cow: 29, dog: 24, goat: 56, sheep: 27, pig: 28, horse: 31, cat: 26 };

function bldKind(b: Bld): [BKind, number] {
  const k = b.k;
  const pick = (n: number[]): number => n[Math.floor(hash(b.id, 11) * n.length)];
  if (/smith|forge|kiln|foundry|workshop|tanner/.test(k)) return ['forge', pick([0, 1, 2, 3])];
  if (/mill/.test(k)) return ['windmill', pick([0, 1, 2, 3])];
  if (/tavern|inn|brew|gamehall|bath/.test(k)) return ['tavern', pick([1, 2, 3])];
  if (/shrine|temple|school|herbal|infirm|tower/.test(k)) return ['chapel', pick([0, 1, 2, 3])];
  if (/hall|manor|longhouse|guard|granary|store/.test(k)) return ['hall', pick([0, 1, 2, 3])];
  if (/bighouse|town/.test(k)) return ['tavern', 0];
  return ['cottage', pick([0, 1, 2, 3])];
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
  if (/scholar|mage|scribe/.test(k)) return 47;
  if (/merchant|trader/.test(k)) return 9;
  if (/baker|cook/.test(k)) return 10;
  if (/wood|lumber/.test(k)) return 11;
  if (/mine|mason|quarry/.test(k)) return 12;
  if (/fish/.test(k)) return 13;
  if (/hunt/.test(k)) return 14;
  if (/brew|tavern/.test(k)) return 18;
  if (/bard|minstrel/.test(k)) return 19;
  if (/herd|shepherd/.test(k)) return 20;
  if (/butcher/.test(k)) return 37;
  if (s === STAGE.ELDER) return p.sex ? 39 : 17;
  const pool = p.sex ? [36, 49, 50, 52, 54, 22, 38, 9] : [43, 45, 51, 23, 60, 1];
  return pool[Math.floor(hash(p.id, 3) * pool.length)];
}

async function main(): Promise<void> {
  const hud = document.getElementById('hud') as HTMLDivElement;
  const cv = document.getElementById('c') as HTMLCanvasElement;
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  const props = await Promise.all(Array.from({ length: 16 }, (_, i) => img(`props/prop-${i}.png`)));
  const folk = await Promise.all(Array.from({ length: 64 }, (_, i) => img(`villagers/v-${i}.png`)));
  const furn = await Promise.all(Array.from({ length: 40 }, (_, i) => img(`furniture/f-${i}.png`)));
  const blds = {} as Record<BKind, HTMLImageElement[]>;
  // where the drawn pixels sit inside each picture, so things stand on their feet rather than on a guessed offset
  type Box = { cx: number; y1: number; w: number };
  const boxes = new Map<HTMLImageElement, Box>();
  const boxOf = (im: HTMLImageElement): Box => {
    let b = boxes.get(im);
    if (b) return b;
    const cvs = document.createElement('canvas');
    cvs.width = im.width;
    cvs.height = im.height;
    const x = cvs.getContext('2d') as CanvasRenderingContext2D;
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, im.width, im.height).data;
    let x0 = im.width, x1 = 0, y1 = 0;
    for (let yy = 0; yy < im.height; yy++) for (let xx = 0; xx < im.width; xx++) if (d[(yy * im.width + xx) * 4 + 3] > 40) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy > y1) y1 = yy; }
    b = { cx: (x0 + x1 + 1) / 2, y1: y1 + 1, w: Math.max(1, x1 - x0 + 1) };
    boxes.set(im, b);
    return b;
  };
  for (const k of BK) blds[k] = await Promise.all([0, 1, 2, 3].map((i) => img(`buildings/${k}-${i}.png`)));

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
  const OX = H * HW; // so the west corner of the map sits at x = 0
  const sx = (x: number, y: number): number => (x - y) * HW + OX;
  const sy = (x: number, y: number): number => (x + y) * HH;

  // ---- ground, painted once in a while: flat diamonds, no art tiles (so no grid lines) ----
  const ground = document.createElement('canvas');
  ground.width = (W + H) * HW;
  ground.height = (W + H) * HH + HH;
  const gg = ground.getContext('2d') as CanvasRenderingContext2D;
  const covered = new Uint8Array(W * H);
  let facades: { b: Bld; kind: BKind; v: number }[] = [];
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
        const line = (m[i - 1] && m[i + 1]) || (m[i - W] && m[i + W]);
        n[i] = k >= 5 || (m[i] && line && k >= 3) ? 1 : 0;
      }
      m = n;
    }
    roadMask = m;
  };
  const diamond = (ctx: CanvasRenderingContext2D, x: number, y: number, col: string): void => {
    const px = sx(x, y);
    const py = sy(x, y);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + HW, py + HH);
    ctx.lineTo(px, py + 2 * HH);
    ctx.lineTo(px - HW, py + HH);
    ctx.closePath();
    ctx.fill();
  };
  const GRASS = ['#80b48d', '#7ab689', '#84b891'];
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
    buildRoads();
    gg.clearRect(0, 0, ground.width, ground.height);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = c.ter[i];
      const px = sx(x, y);
      const py = sy(x, y);
      let col = GRASS[Math.floor(hash(i, 2) * 3)];
      if (roadMask[i]) col = hash(i, 4) < 0.5 ? '#e4e1c4' : '#dcd9bb';
      else if (t === T.SHALLOW) col = '#6fb3c4';
      else if (t === T.DEEP) col = '#4c93ad';
      else if (t === T.ROCK) col = hash(i, 4) < 0.5 ? '#9e919a' : '#958790';
      else if (t === T.SAND) col = '#e0d3a4';
      else if (t === T.MARSH) col = '#6fa07a';
      if (c.st[i] === B.TILLED) col = (x + y) % 2 ? '#a9795a' : '#9d6f52';
      diamond(gg, x, y, col);
      if (roadMask[i]) {
        // a darker kerb where the street meets the grass, and a few cobbles
        gg.strokeStyle = '#b9ad8f';
        gg.lineWidth = 1;
        gg.beginPath();
        if (!road(x, y - 1)) { gg.moveTo(px, py + 0.5); gg.lineTo(px + HW, py + HH + 0.5); }
        if (!road(x - 1, y)) { gg.moveTo(px, py + 0.5); gg.lineTo(px - HW, py + HH + 0.5); }
        gg.stroke();
        if (hash(i, 6) < 0.35) { gg.fillStyle = '#cfcaa9'; gg.fillRect(px - 3 + Math.floor(hash(i, 7) * 6), py + 3 + Math.floor(hash(i, 8) * 4), 3, 1); }
      } else if (c.st[i] === B.TILLED) {
        if (c.crop[i] > 0) {
          gg.fillStyle = c.crop[i] > 180 ? '#e9c45a' : '#4f9a52';
          const hgt = 1 + Math.floor((c.crop[i] / 255) * 4);
          gg.fillRect(px - 4, py + HH - hgt, 2, hgt);
          gg.fillRect(px + 2, py + HH + 1 - hgt, 2, hgt);
        }
      } else if (t === T.SHALLOW || t === T.DEEP) {
        if (hash(i, 5) < 0.18) { gg.fillStyle = '#c8e8ee'; gg.fillRect(px - 4, py + HH, 6, 1); }
      } else if (t === T.GRASS || t === T.DIRT || t === T.SOIL || t === T.PATH || t === T.STONE) {
        if (hash(i, 5) < 0.1) { gg.fillStyle = '#9a7fb0'; gg.fillRect(px - 2 + Math.floor(hash(i, 6) * 5), py + 3 + Math.floor(hash(i, 7) * 4), 2, 1); }
        else if (hash(i, 9) < 0.12) { gg.fillStyle = '#518960'; gg.fillRect(px - 3 + Math.floor(hash(i, 6) * 6), py + 4 + Math.floor(hash(i, 7) * 3), 1, 2); }
      }
    }
  };
  buildStatic();

  // ---- camera ----
  let zoom = 2;
  let camX = sx(c.cx, c.cy);
  let camY = sy(c.cx, c.cy);
  let speed = 20;
  let drag: { x: number; y: number } | null = null;
  const fit = (): void => { cv.width = Math.ceil(innerWidth); cv.height = Math.ceil(innerHeight); };
  fit();
  addEventListener('resize', fit);
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  // A building's picture is sized so its base is as wide as the room it stands for (in half steps, so
  // pixels stay close to one size), and stands with its front corner on the footprint's front corner.
  const placeOf = (fc: { b: Bld; kind: BKind; v: number }): { x: number; y: number; w: number; h: number } => {
    const b = fc.b;
    const im = blds[fc.kind][fc.v];
    const bx = boxOf(im);
    const scale = Math.max(1, Math.min(3, Math.round((((b.w + b.h) * HW) / bx.w) * 2) / 2));
    const px = sx(b.x + b.w / 2, b.y + b.h / 2);
    const py = sy(b.x + b.w, b.y + b.h);
    return { x: Math.round(px - bx.cx * scale), y: Math.round(py + 2 - bx.y1 * scale), w: im.width * scale, h: im.height * scale };
  };
  // ---- focus: click a building to lift its roof, click a person to follow them (their building opens by itself) ----
  let focusId = 0;
  let followId = 0;
  const openAmt = new Map<number, number>();
  let downAt: { x: number; y: number } | null = null;
  (window as unknown as { __px: unknown }).__px = { c, follow: (id: number) => { followId = id; focusId = 0; }, focus: (id: number) => { focusId = id; followId = 0; }, at: (x: number, y: number) => { camX = sx(x, y); camY = sy(x, y); }, hour: (h: number) => { while (c.tick % TICKS_PER_DAY !== h * TICKS_PER_HOUR) step(c); } };
  let lastTf = 0;
  cv.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('pointerup', (e) => {
    drag = null;
    if (!downAt || Math.abs(e.clientX - downAt.x) + Math.abs(e.clientY - downAt.y) > 5) return;
    const mx = (e.clientX - Math.round(cv.width / 2 - camX * zoom)) / zoom;
    const my = (e.clientY - Math.round(cv.height / 2 - camY * zoom)) / zoom;
    let best = 0;
    let bd = 14;
    for (const p of c.pawns) {
      const [x, y] = pos(p, lastTf);
      const ti = Math.round(y) * W + Math.round(x);
      if (covered[ti] && (openAmt.get(c.sb[ti]) ?? 0) < 0.5) continue;
      const d = Math.abs(sx(x, y) - mx) + Math.abs(sy(x, y) + HH - 12 - my);
      if (d < bd) { bd = d; best = p.id; }
    }
    if (best) { followId = best; focusId = 0; return; }
    followId = 0;
    // the building whose picture is under the pointer, nearest the camera first
    let hit = 0;
    let hd = -1;
    for (const fc of facades) {
      const b = fc.b;
      const r = placeOf(fc);
      const d = b.x + b.w + b.y + b.h;
      if (mx > r.x + r.w * 0.08 && mx < r.x + r.w * 0.92 && my < r.y + r.h && my > r.y + r.h * 0.1 && d > hd) { hd = d; hit = b.id; }
    }
    focusId = hit === focusId ? 0 : hit;
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    camX -= (e.clientX - drag.x) / zoom;
    camY -= (e.clientY - drag.y) / zoom;
    drag = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(1, Math.min(5, zoom + (e.deltaY < 0 ? 1 : -1))); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.key === '1') speed = 1;
    if (e.key === '2') speed = 20;
    if (e.key === '3') speed = 120;
    if (e.key === ' ') speed = speed ? 0 : 20;
  });

  type Draw = { d: number; f: () => void };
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
  const isWall = (s: number): boolean => s === B.PALISADE || s === B.WALL_WOOD || s === B.FENCE || s === B.LOWWALL;
  const isStone = (s: number): boolean => s === B.CWALL || s === B.CTOWER || s === B.WALL_STONE;

  let acc = 0;
  let last = performance.now();
  let lastStatic = c.tick;
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += (dt * speed * TICKS_PER_DAY) / 1440;
    while (acc >= 1) { step(c); acc -= 1; }
    if (c.tick - lastStatic >= TICKS_PER_HOUR * 3) { buildStatic(); lastStatic = c.tick; }
    const tf = c.tick + acc;
    lastTf = tf;
    // which buildings stand open: the one clicked, and the one the followed person is in
    const want = new Set<number>();
    if (focusId) want.add(focusId);
    const fol = followId ? c.pawns.find((p) => p.id === followId) : undefined;
    if (followId && !fol) followId = 0;
    if (fol) {
      const [fx, fy] = pos(fol, tf);
      const ti = Math.round(fy) * W + Math.round(fx);
      if (covered[ti]) want.add(c.sb[ti]);
      camX += (sx(fx, fy) - camX) * Math.min(1, dt * 4);
      camY += (sy(fx, fy) - camY) * Math.min(1, dt * 4);
    }
    for (const fc of facades) {
      const id = fc.b.id;
      const a = openAmt.get(id) ?? 0;
      const t = want.has(id) ? 1 : 0;
      if (a !== t) openAmt.set(id, Math.max(0, Math.min(1, a + (t > a ? 1 : -1) * dt * 4)));
    }

    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#243b3a';
    g.fillRect(0, 0, cv.width, cv.height);
    const ox = Math.round(cv.width / 2 - camX * zoom);
    const oy = Math.round(cv.height / 2 - camY * zoom);
    g.setTransform(zoom, 0, 0, zoom, ox, oy);
    g.drawImage(ground, 0, 0);

    // what is on screen, in map pixels, with room for tall sprites
    const vx0 = -ox / zoom - 80;
    const vx1 = (cv.width - ox) / zoom + 80;
    const vy0 = -oy / zoom - 20;
    const vy1 = (cv.height - oy) / zoom + 150;
    const list: Draw[] = [];
    // a sprite standing on the middle of tile (x, y): its foot is `lift` px above the image's bottom edge
    const stand = (im: HTMLImageElement, x: number, y: number, lift: number, scale = 1, flip = false, bias = 0): void => {
      const px = sx(x, y);
      const py = sy(x, y) + HH;
      if (px < vx0 || px > vx1 || py < vy0 || py > vy1) return;
      const w = im.width * scale;
      const h = im.height * scale;
      const bx = boxOf(im);
      const top = Math.round(py + lift - bx.y1 * scale);
      list.push({ d: x + y + bias, f: () => {
        if (flip) { g.save(); g.translate(Math.round(px), 0); g.scale(-1, 1); g.drawImage(im, -(im.width - bx.cx) * scale, top, w, h); g.restore(); }
        else g.drawImage(im, Math.round(px - bx.cx * scale), top, w, h);
      } });
    };
    const tx0 = 0;
    for (let y = tx0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = sx(x, y);
      const py = sy(x, y);
      if (px < vx0 || px > vx1 || py < vy0 || py > vy1) continue;
      const i = y * W + x;
      const f = c.feat[i];
      if (f === F.TREE) stand(props[P.TREE], x, y, 3);
      else if (f === F.PINE) stand(props[P.PINE], x, y, 3);
      else if (f === F.BUSH || f === F.SAPLING) stand(props[P.BUSH], x, y, 3, 0.5);
      else if (f === F.BOULDER || f === F.ORE) list.push({ d: x + y, f: () => { g.fillStyle = '#5b4452'; g.fillRect(px - 5, py + 1, 10, 8); g.fillStyle = f === F.ORE ? '#b2756b' : '#9e919a'; g.fillRect(px - 4, py + 1, 8, 6); g.fillStyle = '#d7d7bd'; g.fillRect(px - 3, py + 2, 3, 2); } });
      else if (f === F.STUMP || f === F.LOG) list.push({ d: x + y, f: () => { g.fillStyle = '#532a41'; g.fillRect(px - 3, py + 3, 6, 5); g.fillStyle = '#b2756b'; g.fillRect(px - 2, py + 3, 4, 2); } });
      if (covered[i]) continue;
      const s = c.st[i];
      if (isWall(s)) {
        const alongX = isWall(c.st[i - 1] ?? 0) || isWall(c.st[i + 1] ?? 0);
        const n = alongX ? x : y;
        const endOfRun = alongX ? !isWall(c.st[i + 1] ?? 0) : !isWall(c.st[i + W] ?? 0);
        if (n % 2 === 0 || endOfRun) {
          const im = props[s === B.FENCE || s === B.LOWWALL ? P.PICKET : P.PALISADE];
          stand(im, x, y, 5, 1, !alongX);
        }
      } else if (isStone(s) || f === F.RUIN) {
        const tall = s === B.CTOWER ? 26 : 16;
        list.push({ d: x + y, f: () => {
          g.fillStyle = '#705f6a';
          g.beginPath(); g.moveTo(px - HW, py + HH); g.lineTo(px, py + 2 * HH); g.lineTo(px, py + 2 * HH - tall); g.lineTo(px - HW, py + HH - tall); g.closePath(); g.fill();
          g.fillStyle = '#5b4452';
          g.beginPath(); g.moveTo(px + HW, py + HH); g.lineTo(px, py + 2 * HH); g.lineTo(px, py + 2 * HH - tall); g.lineTo(px + HW, py + HH - tall); g.closePath(); g.fill();
          g.fillStyle = '#9e919a';
          g.beginPath(); g.moveTo(px, py - tall); g.lineTo(px + HW, py + HH - tall); g.lineTo(px, py + 2 * HH - tall); g.lineTo(px - HW, py + HH - tall); g.closePath(); g.fill();
        } });
      } else if (s === B.WELL || s === B.PUMP || s === B.FOUNTAIN) stand(props[P.WELL], x, y, 3);
      else if (s === B.LAMPPOST) stand(props[P.LAMP], x, y, 3);
      else if (s === B.SEAT) stand(props[P.BENCH], x, y, 3, 0.5);
      else if (s === B.SIGNPOST || s === B.WAYSHRINE) stand(props[P.SIGN], x, y, 3, 0.5);
      else if (s === B.HAY) stand(props[P.HAY], x, y, 3, 0.5);
      else if (s === B.CRATE || s === B.BIN) stand(props[P.CRATES], x, y, 3, 0.5);
      else if (s === B.BARREL || s === B.VAT) stand(props[P.BARREL], x, y, 3, 0.5);
      else if (s === B.GRAVE) list.push({ d: x + y, f: () => { g.fillStyle = '#5b4452'; g.fillRect(px - 3, py - 3, 6, 10); g.fillStyle = '#9e919a'; g.fillRect(px - 2, py - 2, 4, 8); } });
    }
    const prism = (px: number, py: number, tall: number, top: string, left: string, right: string): void => {
      g.fillStyle = left;
      g.beginPath(); g.moveTo(px - HW, py + HH); g.lineTo(px, py + 2 * HH); g.lineTo(px, py + 2 * HH - tall); g.lineTo(px - HW, py + HH - tall); g.closePath(); g.fill();
      g.fillStyle = right;
      g.beginPath(); g.moveTo(px + HW, py + HH); g.lineTo(px, py + 2 * HH); g.lineTo(px, py + 2 * HH - tall); g.lineTo(px + HW, py + HH - tall); g.closePath(); g.fill();
      g.fillStyle = top;
      g.beginPath(); g.moveTo(px, py - tall); g.lineTo(px + HW, py + HH - tall); g.lineTo(px, py + 2 * HH - tall); g.lineTo(px - HW, py + HH - tall); g.closePath(); g.fill();
    };
    const openRects: { id: number; d: number; a: number; x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const fc of facades) {
      const a = openAmt.get(fc.b.id) ?? 0;
      if (a <= 0) continue;
      const b = fc.b;
      openRects.push({ id: b.id, a, d: b.x + b.w / 2 + b.y + b.h / 2, x0: sx(b.x, b.y + b.h), x1: sx(b.x + b.w, b.y), y0: sy(b.x, b.y) - 24, y1: sy(b.x + b.w, b.y + b.h) });
    }
    for (const fc of facades) {
      const b = fc.b;
      const im = blds[fc.kind][fc.v];
      const r = placeOf(fc);
      const px = sx(b.x + b.w / 2, b.y + b.h / 2);
      const py = sy(b.x + b.w, b.y + b.h); // the footprint's front corner
      if (r.x + r.w < vx0 - 40 || r.x > vx1 + 40 || py < vy0 || r.y > vy1 + 40) continue;
      const open = openAmt.get(b.id) ?? 0;
      const dep = b.x + b.w / 2 + b.y + b.h / 2 + Math.min(b.w, b.h) / 2;
      // a building standing in front of an open one goes thin, so it never hides the room being looked at
      let ghost = 0;
      for (const o of openRects) if (o.id !== b.id && dep > o.d && r.x + r.w * 0.2 < o.x1 && r.x + r.w * 0.8 > o.x0 && r.y + r.h * 0.3 < o.y1 && r.y + r.h > o.y0) ghost = Math.max(ghost, o.a);
      const alpha = (1 - open) * (1 - 0.65 * ghost);
      if (alpha > 0.01) list.push({ d: dep, f: () => { g.globalAlpha = alpha; g.drawImage(im, r.x, r.y, r.w, r.h); g.globalAlpha = 1; } });
      if (open <= 0) continue;
      // the inside, built from the room the sim really has: floor, far walls standing, near walls cut low
      const stone = b.mat === 1;
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
        const i = y * W + x;
        if (c.sb[i] !== b.id) continue;
        const tx = sx(x, y);
        const ty = sy(x, y);
        const st = c.st[i];
        const wall = st === B.WALL_WOOD || st === B.WALL_STONE;
        const floorCol = st === B.FLOOR_STONE ? '#b9b2a8' : st === B.FLOOR_FINE ? '#b98a5e' : st === B.FLOOR_BARE ? '#b79f7a' : (x + y) % 2 ? '#c49a6c' : '#bb9164';
        list.push({ d: x + y - 0.45, f: () => { g.globalAlpha = open; diamond(g, x, y, wall || st === B.DOOR ? '#8c6764' : floorCol); g.globalAlpha = 1; } });
        const far = x === b.x || y === b.y;
        if (wall || (st === B.DOOR && far)) {
          const tall = Math.round((far ? 24 : 4) * open);
          const door = st === B.DOOR;
          list.push({ d: x + y - (far ? 0.2 : 0), f: () => {
            g.globalAlpha = open;
            if (door) prism(tx, ty, tall, '#532a41', '#8c4a54', '#8c4a54');
            else prism(tx, ty, tall, stone ? '#9e919a' : '#8c6764', stone ? '#705f6a' : '#d7d7bd', stone ? '#5b4452' : '#ebefd0');
            if (far && tall > 16) {
              // the face that looks into the room: along the back row it is the left face, along the side row the right
              const backRow = y === b.y && x !== b.x;
              const fx = backRow ? tx - HW : tx;
              const top = ty + (backRow ? HH : 2 * HH) - tall;
              if (door) { g.fillStyle = '#302436'; g.fillRect(fx + 3, top + 6, HW - 6, 1); g.fillStyle = '#e9c45a'; g.fillRect(fx + HW - 4, top + 14, 1, 2); }
              else if (stone) { g.fillStyle = '#5b4452'; g.fillRect(fx, top + 8, HW, 1); g.fillRect(fx, top + 16, HW, 1); g.fillRect(fx + ((x + y) % 2 ? 3 : 7), top + 8, 1, 8); }
              else {
                g.fillStyle = '#693b4e';
                g.fillRect(fx, top, 1, tall); // timber post
                g.fillRect(fx, top + 12, HW, 1); // rail
                if ((x + y) % 3 === 0) { g.fillRect(fx + 3, top + 3, 6, 7); g.fillStyle = '#9fd3de'; g.fillRect(fx + 4, top + 4, 4, 5); g.fillStyle = '#693b4e'; g.fillRect(fx + 6, top + 4, 1, 5); }
              }
            }
            g.globalAlpha = 1;
          } });
        } else if (FURN[st] !== undefined) {
          const fi = furn[FURN[st]];
          const fb = boxOf(fi);
          list.push({ d: x + y + 0.1, f: () => { g.globalAlpha = open; g.drawImage(fi, Math.round(tx - fb.cx), Math.round(ty + HH + 4 - fb.y1)); g.globalAlpha = 1; } });
        }
      }
    }
    for (const p of c.pawns) {
      const [x, y] = pos(p, tf);
      const ti = Math.round(y) * W + Math.round(x);
      if (covered[ti] && (openAmt.get(c.sb[ti]) ?? 0) < 0.5) continue; // indoors, behind a closed roof
      const k = folkIndex(c, p);
      if (k < 0) continue;
      stand(folk[k], x, y, 2, stage(c, p) <= STAGE.TEEN ? 0.75 : 1, false, 0.4);
      if (p.id === followId) list.push({ d: x + y + 0.41, f: () => { g.fillStyle = '#ffe48a'; g.fillRect(Math.round(sx(x, y)) - 2, Math.round(sy(x, y)) - 26, 4, 4); } });
    }
    for (const a of c.herd ?? []) {
      if (covered[Math.round(a.y) * W + Math.round(a.x)]) continue;
      stand(folk[HERD[a.k] ?? 27], a.x, a.y, 2, a.k === 'chicken' ? 0.75 : 1, false, 0.4);
    }
    list.sort((u, v) => u.d - v.d);
    for (const d of list) d.f();

    const hr = ((c.tick % TICKS_PER_DAY) + acc) / TICKS_PER_HOUR;
    const dark = hr < 5 || hr > 21 ? 0.5 : hr < 7 ? (0.5 * (7 - hr)) / 2 : hr > 19 ? (0.5 * (hr - 19)) / 2 : 0;
    if (dark > 0) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = `rgba(14, 18, 60, ${dark})`;
      g.fillRect(0, 0, cv.width, cv.height);
    }
    hud.textContent = `${c.name} · ${dateText(c.tick, true)} · ${c.pawns.length} people\nzoom ${zoom}× (wheel) · drag to move · speed ${speed}× (keys 1 2 3, space pauses)\nclick a building to look inside · click a person to follow them${fol ? ` · following ${fol.first} ${fol.fam} (${fol.prof}, ${fol.act.k})` : ''}`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void main().catch((e) => { (document.getElementById('hud') as HTMLDivElement).textContent = 'failed: ' + String(e); });

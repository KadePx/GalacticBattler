// Placeholder pictures for the isometric view, painted at run time in the art's palette for
// everything that has no generated picture yet: building blocks at their real footprint, building
// sites, interiors with the roof lifted, stone walls and towers, graves, rocks and the like.
// Each comes out as a Pic, so it is drawn, sorted and clicked exactly like real art.

import { B, type Bld, type Colony } from '../../sim/types';
import { HH, HW, canvas, hash, picFromCanvas, type Art, type Pic } from './art';

/** The art's palette (style 07). */
export const PAL = {
  ink: '#302436', plum: '#532a41', wood: '#693b4e', woodL: '#8c6764', plaster: '#ebe3cc', plasterD: '#cfc3a8',
  stone: '#9e919a', stoneD: '#705f6a', stoneDD: '#5b4452', light: '#d7d7bd', roof: '#b5463c', roofD: '#8c3a3a', roofL: '#c95a45',
  glass: '#9fd3de', glassD: '#4c6f86', gold: '#e9c45a', grass: '#80b48d', dirt: '#b79f7a', floor: '#c49a6c', floorB: '#bb9164',
};

/** Roof colours by building family: [main, dark, light]. */
function roofOf(k: string): [string, string, string] {
  // (a watchtower gets a flat stone top in the wall colours, not slate: slate read as a blue glass box at night)
  if (/^tower/.test(k)) return [PAL.stone, PAL.stoneD, PAL.light];
  if (/shrine|school|keep|gatehouse|barracks|motte|infirmary|printer/.test(k)) return ['#5d6a87', '#444d66', '#7482a0'];
  if (/hall|manor|townhouse|guard|gamehall/.test(k)) return ['#8c3a3a', '#6b2c34', '#a84a45'];
  if (/shack|stables|tannery|kiln|workshop|granary|store|pen|brewery/.test(k)) return ['#b58a4a', '#8c6738', '#cfa45c'];
  return [PAL.roof, PAL.roofD, PAL.roofL];
}

/** Clear half-see-through edge pixels so painted shapes stay crisp. */
function crisp(g: CanvasRenderingContext2D, w: number, h: number): void {
  const im = g.getImageData(0, 0, w, h);
  const d = im.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 110 ? 0 : 255;
  g.putImageData(im, 0, 0);
}

type P3 = [number, number, number];

/** A painter in footprint space: u along x and v along y (tiles, from the front corner, both <= 0), z up in pixels. */
function space(g: CanvasRenderingContext2D, ax: number, ay: number) {
  const at = (p: P3): [number, number] => [ax + (p[0] - p[1]) * HW, ay + (p[0] + p[1]) * HH - p[2]];
  const poly = (pts: P3[], fill: string, line?: string): void => {
    g.beginPath();
    pts.forEach((p, i) => { const [x, y] = at(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (line) { g.strokeStyle = line; g.lineWidth = 1; g.stroke(); }
  };
  const line = (a: P3, b: P3, col: string, wd = 1): void => {
    const [x0, y0] = at(a);
    const [x1, y1] = at(b);
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.strokeStyle = col;
    g.lineWidth = wd;
    g.stroke();
  };
  return { at, poly, line };
}

/** Which face of a building its door is on: 'S' (lower left), 'E' (lower right), or '' (out of sight), and where along it. */
export function doorOf(c: Colony, b: Bld): { face: '' | 'S' | 'E'; at: number } {
  for (let x = b.x; x < b.x + b.w; x++) if (c.st[(b.y + b.h - 1) * c.w + x] === B.DOOR) return { face: 'S', at: x - b.x };
  for (let y = b.y; y < b.y + b.h; y++) if (c.st[y * c.w + b.x + b.w - 1] === B.DOOR) return { face: 'E', at: y - b.y };
  return { face: '', at: 0 };
}

const WALL = 30;
const DOOR = 24;

/** A closed building of footprint w x h: walls, a gabled roof along its long side, a door at human scale, windows. */
export function paintBlock(k: string, w: number, h: number, stone: boolean, door: { face: string; at: number }, home: boolean, seed: number): Pic {
  const rise = Math.min(w, h) * 6 + 4;
  const cw = (w + h) * HW + 4;
  const chh = (w + h) * HH + WALL + rise + 10;
  const [cv, g] = canvas(cw, chh);
  const ax = w * HW + 2;
  const ay = chh - 2;
  const { at, poly, line } = space(g, ax, ay);
  const [rf, rd, rl] = roofOf(k);
  const wallL = stone ? PAL.stone : PAL.plaster;
  const wallR = stone ? PAL.stoneD : PAL.plasterD;
  // walls
  poly([[-w, 0, 0], [0, 0, 0], [0, 0, WALL], [-w, 0, WALL]], wallL);
  poly([[0, 0, 0], [0, -h, 0], [0, -h, WALL], [0, 0, WALL]], wallR);
  if (stone) {
    for (let z = 6; z < WALL; z += 6) { line([-w, 0, z], [0, 0, z], PAL.stoneD); line([0, 0, z], [0, -h, z], PAL.stoneDD); }
  } else {
    // a timber frame: sill, top beam, posts every tile or two
    for (const z of [1, WALL - 1, 14]) { line([-w, 0, z], [0, 0, z], PAL.wood); line([0, 0, z], [0, -h, z], PAL.wood); }
    for (let u = -w; u <= 0; u += w > 4 ? 2 : 1) line([u, 0, 0], [u, 0, WALL], PAL.wood);
    for (let v = -h; v <= 0; v += h > 4 ? 2 : 1) line([0, v, 0], [0, v, WALL], PAL.wood);
  }
  // windows between the posts, a door where the sim has one
  const win = (pts: (t: number) => P3[], t: number): void => { poly(pts(t), PAL.glassD, PAL.ink); };
  for (let i = 0; i < w; i++) {
    if (door.face === 'S' && Math.abs(i - door.at) < 1) continue;
    if ((i + seed) % 2) win((t) => [[t - w + 0.35, 0, 17], [t - w + 0.65, 0, 17], [t - w + 0.65, 0, 25], [t - w + 0.35, 0, 25]], i);
  }
  for (let j = 0; j < h; j++) {
    if (door.face === 'E' && Math.abs(j - door.at) < 1) continue;
    if ((j + seed) % 2) win((t) => [[0, t - h + 0.35, 17], [0, t - h + 0.65, 17], [0, t - h + 0.65, 25], [0, t - h + 0.35, 25]], j);
  }
  if (door.face === 'S') { const u = door.at - w + 0.5; poly([[u - 0.3, 0, 0], [u + 0.3, 0, 0], [u + 0.3, 0, DOOR], [u - 0.3, 0, DOOR]], PAL.plum, PAL.ink); }
  if (door.face === 'E') { const v = door.at - h + 0.5; poly([[0, v - 0.3, 0], [0, v + 0.3, 0], [0, v + 0.3, DOOR], [0, v - 0.3, DOOR]], PAL.plum, PAL.ink); }
  // the roof: far slope, near slope, and the gable end that faces us
  const o = 0.35;
  const top = WALL + rise;
  if (w >= h) {
    const m = -h / 2;
    poly([[-w - o, m, top], [o, m, top], [o, -h - o, WALL - 3], [-w - o, -h - o, WALL - 3]], rd);
    poly([[0, 0, WALL], [0, -h, WALL], [0, m, top]], wallR);
    poly([[-w - o, o, WALL - 3], [o, o, WALL - 3], [o, m, top], [-w - o, m, top]], rf, PAL.ink);
    for (let s = 0.2; s < 1; s += 0.2) line([-w - o, o + (m - o) * s, WALL - 3 + (top - WALL + 3) * s], [o, o + (m - o) * s, WALL - 3 + (top - WALL + 3) * s], rd);
    line([o, o, WALL - 3], [o, m, top], rl, 2);
    line([o, m, top], [o, -h - o, WALL - 3], rl, 2);
    if (home) { const u = -w * 0.7; poly([[u, m - 0.6, top - 8], [u + 0.6, m - 0.6, top - 8], [u + 0.6, m - 0.6, top + 8], [u, m - 0.6, top + 8]], stone ? PAL.stoneD : '#8c4a44', PAL.ink); }
  } else {
    const m = -w / 2;
    poly([[m, -h - o, top], [m, o, top], [-w - o, o, WALL - 3], [-w - o, -h - o, WALL - 3]], rd);
    poly([[-w, 0, WALL], [0, 0, WALL], [m, 0, top]], wallL);
    poly([[o, -h - o, WALL - 3], [o, o, WALL - 3], [m, o, top], [m, -h - o, top]], rf, PAL.ink);
    for (let s = 0.2; s < 1; s += 0.2) line([o + (m - o) * s, -h - o, WALL - 3 + (top - WALL + 3) * s], [o + (m - o) * s, o, WALL - 3 + (top - WALL + 3) * s], rd);
    line([-w - o, o, WALL - 3], [m, o, top], rl, 2);
    line([m, o, top], [o, o, WALL - 3], rl, 2);
    if (home) { const v = -h * 0.7; poly([[m + 0.6, v, top - 8], [m + 0.6, v + 0.6, top - 8], [m + 0.6, v + 0.6, top + 8], [m + 0.6, v, top + 8]], stone ? PAL.stoneD : '#8c4a44', PAL.ink); }
  }
  // an outline down the front corner
  line([0, 0, 0], [0, 0, WALL], PAL.ink);
  void at;
  crisp(g, cw, chh);
  return picFromCanvas(cv, ax, ay, `block:${k}`, [w, h]);
}

/** The inside of a building with its roof lifted (or a building still going up): floor, far walls standing, near walls cut low. */
export function paintInside(c: Colony, b: Bld, site: boolean): Pic {
  const { w, h } = b;
  const tall = site ? Math.round(6 + b.prog * 20) : 24;
  const cw = (w + h) * HW + 4;
  const chh = (w + h) * HH + tall + 6;
  const [cv, g] = canvas(cw, chh);
  const ax = w * HW + 2;
  const ay = chh - 2;
  const { poly, line } = space(g, ax, ay);
  const stone = b.mat === 1;
  const W = c.w;
  const prism = (u: number, v: number, z: number, top: string, left: string, right: string): void => {
    poly([[u, v + 1, 0], [u + 1, v + 1, 0], [u + 1, v + 1, z], [u, v + 1, z]], left);
    poly([[u + 1, v + 1, 0], [u + 1, v, 0], [u + 1, v, z], [u + 1, v + 1, z]], right);
    poly([[u, v, z], [u + 1, v, z], [u + 1, v + 1, z], [u, v + 1, z]], top);
  };
  const tiles: [number, number][] = [];
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) tiles.push([x, y]);
  tiles.sort((p, q) => p[0] + p[1] - q[0] - q[1]);
  for (const [x, y] of tiles) {
    const i = y * W + x;
    const mine = c.sb[i] === b.id;
    const st = c.st[i];
    const u = x - (b.x + b.w);
    const v = y - (b.y + b.h);
    if (!mine && !site) continue;
    const wall = st === B.WALL_WOOD || st === B.WALL_STONE || st === B.DOOR;
    const floor = st === B.FLOOR_STONE ? '#b9b2a8' : st === B.FLOOR_FINE ? '#b98a5e' : st === B.FLOOR_BARE || site ? '#b79f7a' : (x + y) % 2 ? PAL.floor : PAL.floorB;
    if (!wall) {
      poly([[u, v, 0], [u + 1, v, 0], [u + 1, v + 1, 0], [u, v + 1, 0]], floor);
      if (!site) {
        // planks run along the room; flags are laid in a broken bond
        if (st === B.FLOOR_STONE) { line([u, v + 0.5, 0], [u + 1, v + 0.5, 0], '#a39b93'); line([u + (y % 2 ? 0.25 : 0.75), v, 0], [u + (y % 2 ? 0.25 : 0.75), v + 0.5, 0], '#a39b93'); }
        else if (st !== B.FLOOR_BARE) { line([u, v + 0.5, 0], [u + 1, v + 0.5, 0], '#a97f55'); line([u, v, 0], [u + 1, v, 0], '#9c744d'); if (hash(i, 3) < 0.5) line([u + 0.5, v + (hash(i, 4) < 0.5 ? 0 : 0.5), 0], [u + 0.5, v + (hash(i, 4) < 0.5 ? 0.5 : 1), 0], '#9c744d'); }
      }
      continue;
    }
    const far = x === b.x || y === b.y;
    const z = site ? tall : far ? tall : 4;
    if (st === B.DOOR && !far) {
      // the way in: a worn threshold between two jambs
      prism(u, v, 1, '#8a5f45', '#693b4e', '#532a41');
      continue;
    }
    if (st === B.DOOR) prism(u, v, z, PAL.wood, '#8c4a54', '#6b3440');
    else prism(u, v, z, stone ? PAL.stone : PAL.woodL, stone ? PAL.stoneD : '#d9cfb2', stone ? PAL.stoneDD : '#ebe3cc');
    if (st === B.DOOR) continue;
    // the faces into the room: courses of stone, or plaster between posts over a skirting
    const L = c.st[i + W] !== B.WALL_WOOD && c.st[i + W] !== B.WALL_STONE;
    const R = c.st[i + 1] !== B.WALL_WOOD && c.st[i + 1] !== B.WALL_STONE;
    if (far && !site) {
      if (stone) {
        for (let k = 1, q = 6; q < z; q += 6, k++) {
          if (L) { line([u, v + 1, q], [u + 1, v + 1, q], PAL.stoneDD); line([u + ((k + x) % 2 ? 0.3 : 0.8), v + 1, q - 6], [u + ((k + x) % 2 ? 0.3 : 0.8), v + 1, q], PAL.stoneDD); }
          if (R) { line([u + 1, v, q], [u + 1, v + 1, q], '#49343f'); line([u + 1, v + ((k + y) % 2 ? 0.3 : 0.8), q - 6], [u + 1, v + ((k + y) % 2 ? 0.3 : 0.8), q], '#49343f'); }
        }
      } else {
        const beam = PAL.wood;
        if (L) { line([u, v + 1, 1], [u + 1, v + 1, 1], beam, 2); line([u, v + 1, z - 1], [u + 1, v + 1, z - 1], beam, 2); if ((x - b.x) % 2 === 0) line([u, v + 1, 0], [u, v + 1, z], beam, 2); }
        if (R) { line([u + 1, v, 1], [u + 1, v + 1, 1], beam, 2); line([u + 1, v, z - 1], [u + 1, v + 1, z - 1], beam, 2); if ((y - b.y) % 2 === 0) line([u + 1, v, 0], [u + 1, v, z], beam, 2); }
      }
    }
    // dark edges, as the rest of the art has
    if (!site) {
      const wallAt = (dx: number, dy: number): boolean => { const j = i + dy * W + dx; const q = c.st[j]; return c.sb[j] === b.id && (q === B.WALL_WOOD || q === B.WALL_STONE) && (x + dx === b.x || y + dy === b.y) === far; };
      if (!wallAt(0, -1)) line([u, v, z], [u + 1, v, z], PAL.ink);
      if (!wallAt(-1, 0)) line([u, v, z], [u, v + 1, z], PAL.ink);
      if (!wallAt(0, 1)) line([u, v + 1, z], [u + 1, v + 1, z], PAL.ink);
      if (!wallAt(1, 0)) line([u + 1, v, z], [u + 1, v + 1, z], PAL.ink);
      if (y === b.y + b.h - 1) line([u, v + 1, 0], [u + 1, v + 1, 0], PAL.ink);
      if (x === b.x + b.w - 1) line([u + 1, v, 0], [u + 1, v + 1, 0], PAL.ink);
    }
  }
  if (site) {
    // scaffold poles at the corners of a building going up
    for (const [u, v] of [[-w, 0], [0, 0], [0, -h], [-w, -h]] as const) poly([[u, v, 0], [u + 0.08, v, 0], [u + 0.08, v, tall + 8], [u, v, tall + 8]], PAL.wood);
  }
  crisp(g, cw, chh);
  return picFromCanvas(cv, ax, ay, `inside:${b.id}`, [w, h]);
}

/** One tile of heavy wall, tower, gate or rubble, standing on its tile. */
export function paintWallTile(code: number, shut: boolean, stone: boolean): Pic {
  const H = code === B.CTOWER ? 36 : code === B.RUBBLE ? 5 : code === B.GATE ? 26 : code === B.LOWWALL ? 7 : 22;
  const [cv, g] = canvas(26, H + 20);
  const ax = 13;
  const ay = H + 6 + HH;
  // footprint space centred on the tile: corner (0,0) is the tile's front corner
  const { poly } = space(g, ax, ay + HH);
  const top = stone ? PAL.stone : PAL.woodL;
  const left = stone ? PAL.stoneD : PAL.wood;
  const right = stone ? PAL.stoneDD : PAL.plum;
  if (code === B.RUBBLE) {
    poly([[-1, 0, 0], [0, 0, 0], [0, 0, 3], [-0.5, -0.2, H], [-1, 0, 3]], PAL.stoneD, PAL.ink);
    poly([[0, 0, 0], [0, -1, 0], [0, -1, 2], [-0.3, -0.6, H], [0, 0, 3]], PAL.stoneDD);
  } else {
    poly([[-1, 0, 0], [0, 0, 0], [0, 0, H], [-1, 0, H]], left);
    poly([[0, 0, 0], [0, -1, 0], [0, -1, H], [0, 0, H]], right);
    poly([[-1, -1, H], [0, -1, H], [0, 0, H], [-1, 0, H]], top);
    if (code === B.CWALL || code === B.CTOWER || code === B.WALL_STONE) {
      // battlements along the top
      for (const s of [-0.85, -0.35]) poly([[s, 0, H], [s + 0.25, 0, H], [s + 0.25, 0, H + 3], [s, 0, H + 3]], top);
      for (const s of [-0.65, -0.15]) poly([[0, s, H], [0, s + 0.25, H], [0, s + 0.25, H + 3], [0, s, H + 3]], top);
    }
    if (code === B.GATE) {
      poly([[-0.75, 0, 0], [-0.25, 0, 0], [-0.25, 0, 18], [-0.75, 0, 18]], shut ? PAL.wood : PAL.ink);
      poly([[0, -0.75, 0], [0, -0.25, 0], [0, -0.25, 18], [0, -0.75, 18]], shut ? PAL.wood : PAL.ink);
    }
  }
  crisp(g, 26, H + 20);
  return picFromCanvas(cv, ax, ay, `wall:${code}:${shut ? 1 : 0}:${stone ? 1 : 0}`);
}

/** Small things with no art yet: a grave, a boulder, ore, a stump, a log, a ruin, a machine of the trades, a relic. */
export function paintSmall(kind: string, n = 0): Pic {
  const [cv, g] = canvas(24, 26);
  const ax = 12;
  const ay = 20;
  const { poly } = space(g, ax, ay + 3);
  const box = (s: number, z: number, top: string, l: string, r: string): void => {
    poly([[-s, 0, 0], [0, 0, 0], [0, 0, z], [-s, 0, z]], l);
    poly([[0, 0, 0], [0, -s, 0], [0, -s, z], [0, 0, z]], r);
    poly([[-s, -s, z], [0, -s, z], [0, 0, z], [-s, 0, z]], top, PAL.ink);
  };
  g.translate(0, 0);
  if (kind === 'grave') { poly([[-0.6, -0.2, 0], [-0.2, -0.2, 0], [-0.2, -0.2, 12], [-0.6, -0.2, 12]], PAL.stone, PAL.ink); poly([[-0.9, 0.1, 0], [-0.1, 0.1, 0], [-0.1, -0.1, 0], [-0.9, -0.1, 0]], '#7d6a55'); }
  else if (kind === 'boulder' || kind === 'ore') { poly([[-0.8, -0.1, 0], [-0.1, 0, 0], [-0.1, -0.7, 0], [-0.3, -0.5, 9], [-0.7, -0.4, 8]], PAL.stoneD, PAL.ink); poly([[-0.7, -0.4, 8], [-0.3, -0.5, 9], [-0.5, -0.7, 6]], kind === 'ore' ? '#b2756b' : PAL.stone); }
  else if (kind === 'stump') box(0.35, 5, '#b2756b', PAL.wood, PAL.plum);
  else if (kind === 'log') { poly([[-0.9, -0.3, 0], [-0.1, -0.3, 0], [-0.1, -0.3, 4], [-0.9, -0.3, 4]], PAL.wood, PAL.ink); poly([[-0.1, -0.3, 0], [-0.1, -0.6, 0], [-0.1, -0.6, 4], [-0.1, -0.3, 4]], '#b2756b'); }
  else if (kind === 'ruin') { box(0.8, 10 + (n % 3) * 3, PAL.stone, PAL.stoneD, PAL.stoneDD); }
  else if (kind === 'pump') {
    // a village pump: a stone trough, a post with a spout and a handle
    poly([[-0.85, -0.25, 0], [-0.15, -0.25, 0], [-0.15, -0.25, 4], [-0.85, -0.25, 4]], PAL.stoneD, PAL.ink);
    poly([[-0.8, -0.65, 4], [-0.2, -0.65, 4], [-0.2, -0.3, 4], [-0.8, -0.3, 4]], '#6cc0d0');
    poly([[-0.55, -0.75, 0], [-0.4, -0.75, 0], [-0.4, -0.75, 15], [-0.55, -0.75, 15]], PAL.wood, PAL.ink);
    poly([[-0.4, -0.75, 13], [-0.15, -0.75, 15], [-0.15, -0.75, 16], [-0.4, -0.75, 14]], PAL.ink);
  } else if (kind === 'fountain') {
    // a round stone basin with a column and water
    g.fillStyle = PAL.ink; g.beginPath(); g.ellipse(ax, ay + 1, 11, 6, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = PAL.stone; g.beginPath(); g.ellipse(ax, ay, 10, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#6cc0d0'; g.beginPath(); g.ellipse(ax, ay - 1, 8, 3.5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = PAL.stoneD; g.fillRect(ax - 1, ay - 12, 3, 11);
    g.fillStyle = '#9fdde0'; g.fillRect(ax - 3, ay - 13, 7, 2); g.fillRect(ax - 4, ay - 11, 1, 6); g.fillRect(ax + 4, ay - 11, 1, 6);
  } else if (kind === 'relic') { box(0.4, 6, PAL.light, PAL.stoneD, PAL.stoneDD); poly([[-0.3, -0.2, 6], [-0.1, -0.2, 6], [-0.1, -0.2, 12], [-0.3, -0.2, 12]], PAL.gold, PAL.ink); }
  else {
    // a machine of the trades: a box with its own top colour
    const tops = ['#d7d7bd', '#b5463c', '#8c6764', '#9fd3de', '#5d6a87', '#6fa07a', '#e9c45a', '#9e919a'];
    box(0.7, 8, tops[n % tops.length], PAL.stoneD, PAL.stoneDD);
  }
  crisp(g, 24, 26);
  return picFromCanvas(cv, ax, ay, `small:${kind}:${n}`);
}

/** A colonist with no art for their trade or kind: a small figure in the palette. */
export function paintFigure(body: string, n: number): Pic {
  const [cv, g] = canvas(12, 24);
  const skin = ['#f0c8a0', '#d9a07a', '#a8704f', '#7a4a32'][n % 4];
  g.fillStyle = PAL.ink;
  g.fillRect(3, 1, 6, 22);
  g.fillRect(2, 8, 8, 12);
  g.fillStyle = skin;
  g.fillRect(4, 2, 4, 5);
  g.fillStyle = body;
  g.fillRect(3, 8, 6, 10);
  g.fillStyle = PAL.plum;
  g.fillRect(4, 18, 2, 4);
  g.fillRect(6, 18, 2, 4);
  return picFromCanvas(cv, 6, 22, `fig:${body}:${n}`);
}

export const seedOf = (b: Bld): number => Math.floor(hash(b.id, 5) * 1000);

const hex = (n: number): string => '#' + n.toString(16).padStart(6, '0');

/**
 * Upright parts of scenes with no art yet (siege camp, tournament lists, fires, a sleeping baby), painted in
 * the palette as small standing pictures. `n` picks a frame where the part moves (a flame).
 */
export function paintPart(kind: string, hue: number, n = 0): Pic {
  const [cv, g] = canvas(34, 40);
  const ax = 17;
  const ay = 34;
  const { poly } = space(g, ax, ay + HH);
  const c = hex(hue);
  const ink = PAL.ink;
  if (kind === 'tent' || kind === 'pavilion') {
    // a ridge tent across the tile (a pavilion: round-topped, striped, with a pennon)
    const z = kind === 'pavilion' ? 22 : 16;
    poly([[-1, -0.5, 0], [0, -0.5, 0], [-0.5, -0.5, z]], kind === 'pavilion' ? PAL.plaster : c, ink);
    poly([[0, -0.5, 0], [0, -0.9, 0], [-0.5, -0.9, z], [-0.5, -0.5, z]], kind === 'pavilion' ? c : '#5a4430', ink);
    poly([[-0.65, -0.5, 0], [-0.35, -0.5, 0], [-0.5, -0.5, 9]], ink);
    if (kind === 'pavilion') {
      for (const u of [-0.85, -0.25]) poly([[u, -0.5, 0], [u + 0.1, -0.5, 0], [u + 0.1, -0.5, 6], [u, -0.5, 6]], c);
      g.fillStyle = PAL.wood; g.fillRect(ax - 4, 2, 1, 10); g.fillStyle = c; g.fillRect(ax - 3, 2, 6, 3);
    }
  } else if (kind === 'fire') {
    // a ring of stones, logs and a flickering flame (four frames)
    g.fillStyle = PAL.stoneD; for (let k = 0; k < 8; k++) g.fillRect(Math.round(ax + Math.cos(k * 0.785) * 7) - 1, Math.round(ay + Math.sin(k * 0.785) * 3.5) - 1, 3, 2);
    g.fillStyle = PAL.wood; g.fillRect(ax - 5, ay - 1, 10, 2);
    const h = [12, 14, 11, 15][n % 4];
    g.fillStyle = '#f0702a'; g.beginPath(); g.moveTo(ax - 5, ay); g.lineTo(ax + ((n % 2) ? 1 : -1), ay - h); g.lineTo(ax + 5, ay); g.fill();
    g.fillStyle = '#ffd25a'; g.beginPath(); g.moveTo(ax - 2, ay); g.lineTo(ax, ay - h * 0.6); g.lineTo(ax + 2, ay); g.fill();
  } else if (kind === 'banner') {
    g.fillStyle = PAL.plum; g.fillRect(ax, 2, 2, ay - 2);
    g.fillStyle = c; g.fillRect(ax + 2, 3, 9, 7); g.fillRect(ax + 2, 10, 6, 2);
    g.fillStyle = ink; g.fillRect(ax + 2, 3, 9, 1);
  } else if (kind === 'post') {
    g.fillStyle = PAL.wood; g.fillRect(ax - 1, ay - 10, 3, 10); g.fillStyle = ink; g.fillRect(ax - 1, ay - 10, 3, 1);
  } else if (kind === 'ladder') {
    g.fillStyle = '#8a6440';
    for (let k = 0; k < 22; k++) { g.fillRect(ax - 4 + Math.round(k / 6), ay - k, 1, 1); g.fillRect(ax + 2 + Math.round(k / 6), ay - k, 1, 1); }
    for (let k = 4; k < 22; k += 5) g.fillRect(ax - 4 + Math.round(k / 6), ay - k, 7, 1);
  } else if (kind === 'ram') {
    poly([[-1, -0.3, 6], [0, -0.3, 6], [0, -0.3, 14], [-1, -0.3, 14]], '#7a5a3a', ink);
    poly([[-1.2, -0.45, 5], [0.2, -0.45, 5], [0.2, -0.45, 8], [-1.2, -0.45, 8]], '#6a4426', ink);
    g.fillStyle = ink; g.fillRect(ax - 12, ay - 3, 4, 4); g.fillRect(ax + 6, ay - 3, 4, 4);
  } else if (kind === 'bundle') {
    // a swaddled baby
    g.fillStyle = ink; g.fillRect(ax - 5, ay - 5, 10, 5);
    g.fillStyle = PAL.plaster; g.fillRect(ax - 4, ay - 4, 8, 3);
    g.fillStyle = '#f0c8a0'; g.fillRect(ax + 1, ay - 4, 3, 3);
  }
  crisp(g, 34, 40);
  return picFromCanvas(cv, ax, ay, `part:${kind}:${hue}:${n}`);
}

// ---------- pictures made from pictures ----------

/** Copy a picture to a canvas of its own and change its pixels. */
function remade(art: Art, p: Pic, id: string, change: (d: Uint8ClampedArray, w: number, h: number) => void): Pic {
  const [cv, g] = canvas(p.w, p.h);
  art.drawPic(g, p, 0, 0);
  const im = g.getImageData(0, 0, p.w, p.h);
  change(im.data, p.w, p.h);
  g.putImageData(im, 0, 0);
  return picFromCanvas(cv, p.ax, p.ay, id, p.fp);
}

/** Leaves by season: [dark, light] ramps for autumn. */
const LEAF: [number, number, number][][] = [
  [[96, 48, 40], [232, 170, 70]],
  [[92, 40, 44], [222, 118, 62]],
  [[88, 56, 34], [214, 190, 92]],
];

/** A tree, pine or bush in its season's colours (the art is summer's): gold and rust in autumn, snow-laden in winter. */
export function seasonPlant(art: Art, p: Pic, season: number, leafy: boolean, n: number): Pic {
  if (season === 1 || (season === 2 && !leafy)) return p;
  return art.paint(`plant:${p.id}:${season}:${n % 3}`, () => remade(art, p, `${p.id}~s${season}`, (d, w, h) => {
    const [a, b] = LEAF[n % 3];
    const src = d.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!d[o + 3]) continue;
      const r = d[o], g = d[o + 1], bl = d[o + 2];
      const green = g > r + 6 && g >= bl - 14;
      if (season === 2 && green) {
        const t = Math.min(1, Math.max(0, (g - 45) / 120));
        for (let k = 0; k < 3; k++) d[o + k] = a[k] + (b[k] - a[k]) * t;
      } else if (season === 0 && green) { d[o] = Math.min(255, r + 14); d[o + 1] = Math.min(255, g + 12); }
      else if (season === 3) {
        // snow lies on what catches the light, and thickest where nothing is above
        const bright = g > 92;
        let open = 9;
        for (let q = 1; q <= 5; q++) { const u = o - q * w * 4; if (u < 0 || !src[u + 3]) { open = q; break; } }
        const dk = src[o] + src[o + 1] + src[o + 2] < 110;
        if (dk) { /* (the dark lines stay) */ }
        else if (open <= 3 || (bright && green)) { const v = open <= 2 ? 238 : bright ? 222 : 206; d[o] = v; d[o + 1] = v + 6; d[o + 2] = Math.min(255, v + 12); }
        else if (green) { d[o] = (r * 3 + 170) >> 2; d[o + 1] = (g * 3 + 188) >> 2; d[o + 2] = (bl * 3 + 200) >> 2; }
      }
    }
  }));
}

/** Any standing thing with a little snow on its top edges (rocks, reeds, stumps, props). */
export function snowy(art: Art, p: Pic): Pic {
  return art.paint(`snowy:${p.id}`, () => remade(art, p, `${p.id}~w`, (d, w, h) => {
    const src = d.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!src[o + 3]) continue;
      const dk = src[o] + src[o + 1] + src[o + 2] < 100;
      let open = 9;
      for (let q = 1; q <= 4; q++) { const u = o - q * w * 4; if (u < 0 || !src[u + 3]) { open = q; break; } }
      if (open <= 3 && !dk) { const v = open <= 2 ? 240 : 222; d[o] = v; d[o + 1] = v + 5; d[o + 2] = Math.min(255, v + 12); }
    }
  }));
}

/** A building with snow on its roof: the tiles go white, the lines between them stay. */
export function snowRoof(art: Art, p: Pic): Pic {
  return art.paint(`roof:${p.id}`, () => remade(art, p, `${p.id}~w`, (d, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!d[o + 3] || p.ay - Math.abs(x - p.ax) / 2 - y < 24) continue;
      const r = d[o], g = d[o + 1], b = d[o + 2];
      const red = r > g * 1.7 && r > b * 1.35 && r > 122;
      const slate = b > r + 12 && b >= g && b > 70;
      const moss = /-mo/.test(p.id) && g > r + 2 && g > b + 14 && g > 60;
      const brown = /-br|shack/.test(p.id) && r > 92 && r > g * 1.22 && g > b && y < h * 0.62;
      if (!red && !slate && !moss && !brown) continue;
      const lum = (r + g + b) / 3;
      const t = lum > 84 ? 0.93 : 0.6;
      d[o] = r + (232 - r) * t; d[o + 1] = g + (238 - g) * t; d[o + 2] = b + (246 - b) * t;
    }
  }));
}

/**
 * A wall piece for a run straight across the screen (the sim's down-left diagonal): the kit's wall, whose courses
 * climb with the slope, with each column slid back down so the wall faces us square on. One tile is 24 px wide.
 * Its foot is cut level and lined; `door` sets a small door in it.
 */
export function flatWall(art: Art, a: Pic, b: Pic, cols = 24, door: boolean | 'arch' = false): Pic {
  return art.paint(`flat:${a.id}:${b.id}:${cols}:${door === 'arch' ? 2 : door ? 1 : 0}`, () => {
    const h = Math.max(a.h, b.h) + 14;
    const [src, sg] = canvas(24, h);
    art.drawPic(sg, a, 0, 4);
    art.drawPic(sg, b, 12, 4 + a.ay - b.ay);
    const [cv, g] = canvas(cols, h);
    for (let x = 0; x < cols; x++) g.drawImage(src, (x + (24 - cols) / 2) % 24, 0, 1, h, x, Math.floor(((x + (24 - cols) / 2) % 12) / 2) - 3, 1, h);
    // a level foot with a dark line along it
    const im = g.getImageData(0, 0, cols, h);
    const d = im.data;
    let foot = h;
    for (let x = 0; x < cols; x++) { let y = h - 1; while (y > 0 && !d[(y * cols + x) * 4 + 3]) y--; if (y < foot) foot = y; }
    for (let x = 0; x < cols; x++) {
      for (let y = foot + 1; y < h; y++) d[(y * cols + x) * 4 + 3] = 0;
      const o = (foot * cols + x) * 4;
      d[o] = 0x19; d[o + 1] = 0x0f; d[o + 2] = 0x1b; d[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    if (door === 'arch' && cols >= 20) {
      // a low arch where the wall stands in the water, barred against boats
      const x0 = (cols >> 1) - 7;
      g.fillStyle = PAL.ink; g.fillRect(x0, foot - 8, 15, 9); g.fillRect(x0 + 2, foot - 10, 11, 2); g.fillRect(x0 + 4, foot - 11, 7, 1);
      g.fillStyle = '#2f5f86'; g.fillRect(x0 + 1, foot - 3, 13, 3);
      g.fillStyle = '#16303f'; g.fillRect(x0 + 1, foot - 8, 13, 5); g.fillRect(x0 + 3, foot - 9, 9, 1);
      g.fillStyle = '#6b5d68'; for (let q = 3; q < 14; q += 3) g.fillRect(x0 + q, foot - 9, 1, 8);
    } else if (door && cols >= 20) {
      const x0 = (cols >> 1) - 4;
      g.fillStyle = PAL.ink; g.fillRect(x0, foot - 13, 9, 13); g.fillRect(x0 + 1, foot - 14, 7, 1);
      g.fillStyle = PAL.wood; g.fillRect(x0 + 1, foot - 12, 7, 12);
      g.fillStyle = PAL.woodL; g.fillRect(x0 + 2, foot - 12, 2, 12); g.fillRect(x0 + 5, foot - 12, 2, 12);
      g.fillStyle = PAL.gold; g.fillRect(x0 + 6, foot - 6, 1, 1);
    }
    return picFromCanvas(cv, cols >> 1, Math.round(a.ay) + 4, `flat:${a.id}`);
  });
}

const STONE = { out: '#190f1b', top: '#a6938c', topL: '#b5a196', topD: '#826d73', mid: '#826d73', face: '#79626a', faceD: '#715655', dark: '#564048', low: '#4e3943' };

/**
 * A stone wall seen along its length (a run straight down the screen): a paved walk between two battlements, and
 * under it the wall's end face, which the next tile's walk covers. One tile, standing on its centre.
 */
export function endWall(H: number, n: number): Pic {
  // (drawn a tile and a half wide: at one tile a wall running straight away from the eye is a thin strip that reads as a post)
  const WD = 36;
  const [cv, g] = canvas(WD, H + 26);
  const top = 8;
  const box = (x: number, y: number, w: number, h: number, c: string): void => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // the end face (the next tile's walk covers all but the last one's)
  box(0, top + 8, WD, H + 6, STONE.out);
  box(1, top + 8, WD - 2, H + 5, STONE.face);
  for (let y = 0, r = 0; y < H + 4; y += 7, r++) {
    box(1, top + 9 + y, WD - 2, 1, STONE.dark);
    for (let x = (r % 2) * 5 + 2 + (n % 3); x < WD - 2; x += 10) box(1 + x, top + 9 + y, 1, 7, STONE.dark);
    box(3 + ((r * 7 + n * 5) % 20), top + 11 + y, 6, 4, r % 2 ? STONE.faceD : STONE.mid);
  }
  box(WD - 9, top + 9, 8, H + 4, STONE.faceD);
  for (let y = 0; y < H + 4; y += 7) box(WD - 9, top + 9 + y, 8, 1, STONE.low);
  // the walk: broad worn flags between two battlements
  box(0, top - 1, WD, 14, STONE.out);
  box(1, top, WD - 2, 12, '#9a8789');
  for (let x = 8 + (n % 2) * 5; x < WD - 8; x += 10) box(x, top, 1, 12, '#85727a');
  box(7, top + 5 + (n % 2) * 3, WD - 14, 1, '#85727a');
  for (const x of [1, WD - 7]) {
    box(x, top, 6, 12, STONE.mid);
    box(x - 1, top - 4, 8, 10, STONE.out);
    box(x, top - 3, 6, 4, STONE.topL);
    box(x, top + 1, 6, 4, STONE.faceD);
  }
  return picFromCanvas(cv, WD >> 1, top + H + 8, `endwall:${H}:${n}`);
}

/**
 * The front of a building going up: its finished picture's two front walls as high as they have got, scaffold
 * poles and planks before them, and near the end the lines of the roof.
 */
export function paintSite(art: Art, p: Pic, b: Bld): Pic {
  const up = 4 + Math.round(b.prog * 40);
  const [cv, g] = canvas(p.w, p.h);
  art.drawPic(g, p, 0, 0);
  const im = g.getImageData(0, 0, p.w, p.h);
  const d = im.data;
  const foot = (x: number): number => p.ay - Math.abs(x - p.ax) / 2;
  const x0 = p.ax - b.w * HW, x1 = p.ax + b.h * HW;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const o = (y * p.w + x) * 4;
    if (!d[o + 3]) continue;
    const z = foot(x) - y;
    if (x >= x0 && x < x1 && z <= up) continue;
    const ink = d[o] + d[o + 1] + d[o + 2] < 150;
    if (b.prog > 0.7 && ink && z > 0) continue;
    d[o + 3] = 0;
  }
  // the top course of the wall so far
  for (let x = Math.max(0, x0); x < Math.min(p.w, x1); x++) {
    const y = Math.round(foot(x) - up);
    const o = (y * p.w + x) * 4;
    if (y >= 0 && y < p.h && d[o + 3]) { d[o] = 0x30; d[o + 1] = 0x24; d[o + 2] = 0x36; }
  }
  g.putImageData(im, 0, 0);
  const tall = up + 14;
  for (let x = x0 + 3; x < x1; x += 18) {
    const y = Math.round(foot(x));
    g.fillStyle = PAL.ink; g.fillRect(x - 1, y - tall, 4, tall + 2);
    g.fillStyle = PAL.woodL; g.fillRect(x, y - tall + 1, 2, tall);
  }
  for (const z of tall > 34 ? [tall - 6, Math.round(tall / 2)] : [tall - 6]) for (let x = Math.max(0, x0 + 1); x < Math.min(p.w, x1 - 1); x++) {
    const y = Math.round(foot(x) - z);
    g.fillStyle = PAL.ink; g.fillRect(x, y - 1, 1, 4);
    g.fillStyle = PAL.wood; g.fillRect(x, y, 1, 2);
  }
  return picFromCanvas(cv, p.ax, p.ay, `site:${b.id}`, [b.w, b.h]);
}

export interface Pane { x: number; y: number; runs: [number, number, number][] }
const PANES = new WeakMap<Pic, Pane[]>();
/**
 * The windows of a building's picture: blocks of dark panes in its front walls (lines and shadows are too thin to
 * count). Positions are in the picture; a run is x, y and length.
 */
export function windowsOf(p: Pic): Pane[] {
  const have = PANES.get(p);
  if (have) return have;
  const W = p.w, H = p.h;
  const sum = (x: number, y: number): number => { if (x < 0 || y < 0 || x >= W || y >= H) return 999; const o = ((p.fy + y) * p.pw + p.fx + x) * 4; return p.px[o + 3] ? p.px[o] + p.px[o + 1] + p.px[o + 2] : 999; };
  const dark = new Uint8Array(W * H), core = new Uint8Array(W * H), seen = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dark[y * W + x] = sum(x, y) < 175 ? 1 : 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const z = p.ay - Math.abs(x - p.ax) / 2 - y;
    if (z < 5 || z > 66) continue;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += dark[(y + dy) * W + x + dx];
    core[y * W + x] = n === 9 ? 1 : 0;
  }
  const out: Pane[] = [];
  // a picture whose windows are drawn lit already: those are its windows
  const gold = new Uint8Array(W * H);
  let golds = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = ((p.fy + y) * p.pw + p.fx + x) * 4;
    const z = p.ay - Math.abs(x - p.ax) / 2 - y;
    if (p.px[o + 3] && p.px[o] > 195 && p.px[o + 1] > 130 && p.px[o + 2] < 125 && z > 6 && z < 70) { gold[y * W + x] = 1; golds++; }
  }
  if (golds > 24) {
    for (let i = 0; i < W * H; i++) {
      if (gold[i] !== 1) continue;
      const pts = [i];
      gold[i] = 2;
      for (let q = 0; q < pts.length; q++) { const x = pts[q] % W, y = (pts[q] - x) / W; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = (y + dy) * W + x + dx; if (x + dx >= 0 && x + dx < W && j >= 0 && j < W * H && gold[j] === 1) { gold[j] = 2; pts.push(j); } } }
      if (pts.length < 6) continue;
      let sx = 0, sy = 0;
      for (const j of pts) { sx += j % W; sy += Math.floor(j / W); }
      out.push({ x: Math.round(sx / pts.length), y: Math.round(sy / pts.length), runs: pts.map((j) => [j % W, Math.floor(j / W), 1] as [number, number, number]) });
    }
    PANES.set(p, out);
    return out;
  }
  for (let i = 0; i < W * H; i++) {
    if (!core[i] || seen[i]) continue;
    const pts: number[] = [i];
    seen[i] = 1;
    for (let q = 0; q < pts.length; q++) {
      const x = pts[q] % W, y = (pts[q] - x) / W;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = (y + dy) * W + x + dx; if (x + dx >= 0 && x + dx < W && j >= 0 && j < W * H && core[j] && !seen[j]) { seen[j] = 1; pts.push(j); } }
    }
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (const j of pts) { const x = j % W, y = (j - x) / W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (pts.length < 5 || w > 11 || h > 17 || h < 3 || w < 2 || pts.length < w * h * 0.42) continue;
    // the panes: what is dark but not a line, within the block
    const on = new Set<number>();
    for (const j of pts) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) on.add(j + dy * W + dx);
    // (most windows are drawn as near-black panes behind lighter bars; a few as dark glass between black lines)
    let black = 0;
    for (const j of on) if (sum(j % W, Math.floor(j / W)) < 80) black++;
    const panes = black > on.size * 0.35;
    const runs: [number, number, number][] = [];
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      if (!on.has(y * W + x)) continue;
      const s = sum(x, y);
      if (panes ? s >= 80 : s < 60) continue;
      const last = runs[runs.length - 1];
      if (last && last[1] === y && last[0] + last[2] === x) last[2]++;
      else runs.push([x, y, 1]);
    }
    if (runs.length) out.push({ x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2), runs });
  }
  PANES.set(p, out);
  return out;
}

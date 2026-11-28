// Placeholder pictures for the isometric view, painted at run time in the art's palette for
// everything that has no generated picture yet: building blocks at their real footprint, building
// sites, interiors with the roof lifted, stone walls and towers, graves, rocks and the like.
// Each comes out as a Pic, so it is drawn, sorted and clicked exactly like real art.

import { B, type Bld, type Colony } from '../../sim/types';
import { HH, HW, canvas, hash, picFromCanvas, type Pic } from './art';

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
  const { poly } = space(g, ax, ay);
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
    if (!wall) { poly([[u, v, 0], [u + 1, v, 0], [u + 1, v + 1, 0], [u, v + 1, 0]], floor); continue; }
    const far = x === b.x || y === b.y;
    const z = site ? tall : far ? tall : 4;
    if (st === B.DOOR) prism(u, v, z, PAL.plum, '#8c4a54', '#8c4a54');
    else prism(u, v, z, stone ? PAL.stone : PAL.woodL, stone ? PAL.stoneD : PAL.light, stone ? PAL.stoneDD : '#ebefd0');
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

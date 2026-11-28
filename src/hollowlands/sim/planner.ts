// The colony decides what to build and where, who sleeps where, and who holds which trade.
// (Later the ruler and council will steer this; for now it is common sense.)

import { DAYS_PER_YEAR, dayOf, seasonOf } from '../config';
import { cacheOf, dropFeat, touch, touchAt } from './cache';
import { BACKS } from './data/backstories';
import { CASTLE_KINDS, CROPS, HOMES, MILL_TURNS, NEW_PLANS, TPL, WALL_KINDS, cellCode, cells, isDecor, shapeOf, spots, wallCost, yardOf } from './data/buildings';
import { firstBuilt, techWants } from './tech';
import { PROFS, PROF_LIST } from './data/professions';
import { mouths } from './econ';
import { OUTSIDE, WALL_W, Z, frame, lotScore, nearSquare, octo, onKeep, passableThing, pave } from './town';
import { TIER, household, prosper, raze, upkeep } from './homes';
import { TECH_BLDS } from './data/tech';
import { chooseCrop } from './farm';
import { bump, log, note } from './events';
import { bury } from './life';
import { think } from './mood';
import { STAGE, awayById, pawnById, stage } from './pawn';
import { hash32, S } from './rng';
import { gateWays } from './walls';
import { B, F, T, type Bld, type Colony, type Pawn } from './types';

/** Lay out a template's tiles as far as it has been built. */
export function syncTiles(c: Colony, b: Bld): void {
  const list = cells(shapeOf(b));
  const n = b.built ? list.length : Math.floor(b.prog * list.length);
  for (let i = 0; i < n; i++) {
    const cell = list[i];
    // a breach in the town wall lies in rubble until it is mended
    const code = b.br && b.br.includes(i) ? B.RUBBLE : cellCode(b.k, cell.ch, b.mat);
    if (code === B.NONE) continue;
    const ti = (b.y + cell.dy) * c.w + b.x + cell.dx;
    if (c.st[ti] !== code && c.st[ti] !== B.GRAVE && !(cell.ch === '.' && isDecor(c.st[ti]))) { c.st[ti] = code; touchAt(c, ti, false); }
  }
}

export function placeBuilding(c: Colony, k: string, x: number, y: number, instant: boolean, mat = 0, shape = k): Bld {
  const t = TPL[shape];
  // a piece of the town wall costs what its own plan does
  const wall = WALL_KINDS.has(k);
  const cost = wall ? t : TPL[k];
  const w = t.rows[0].length;
  const h = t.rows.length;
  const wood = mat ? Math.round(cost.wood * 0.3) : cost.wood;
  const stone = mat ? Math.round(cost.stone + cost.wood * 0.7) : cost.stone;
  const b: Bld = {
    id: c.nextBld++, k, x, y, w, h, prog: instant ? 1 : 0, built: instant, q: instant ? 42 : 0, mat,
    beds: spots(shape, 'b').map(() => 0), need: { wood: instant ? 0 : wood, stone: instant ? 0 : stone }, made: c.tick, dmg: 0,
  };
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const i = (y + dy) * c.w + x + dx;
      // a space in the plan is outside: the land there stays the colony's, not the building's
      if (t.rows[dy][dx] !== ' ') c.sb[i] = b.id;
      else if (wall) continue;
      const f = c.feat[i];
      if (f === F.TREE || f === F.PINE) c.stock.wood += 4;
      else if (f === F.BOULDER) c.stock.stone += 4;
      c.feat[i] = F.NONE;
      c.fg[i] = 0;
      if (c.ter[i] === T.MARSH) c.ter[i] = T.DIRT;
    }
  }
  if (shape !== k) b.s = shape;
  c.blds.push(b);
  touch(c);
  syncTiles(c, b);
  return b;
}

const OPEN = new Set<number>([T.GRASS, T.DIRT, T.SOIL, T.SAND, T.STONE, T.MARSH]);
/** What a new building may stand flush against: another's wall, fence or garden wall. */
const PARTY = new Set<number>([B.WALL_WOOD, B.WALL_STONE, B.FENCE, B.LOWWALL, B.CWALL, B.CTOWER, B.PALISADE]);

/** Best free plot for a building, or null if the land is full. */
export function findSite(c: Colony, k: string, shape = k, far = false, planned = false): [number, number] | null {
  const s = siteOf(c, k, shape, far, planned);
  return s ? [s[0], s[1]] : null;
}

/** Kinds with no roof, that may stand on the near side of a square. */
const LOW = new Set(['field', 'well', 'pen', 'graveyard']);
const yards = new WeakMap<Colony, { n: number; id: number; m: Uint8Array }>();
/** Ground in front of the town's doors (yardOf), which a new building leaves free. */
function yardMask(c: Colony): Uint8Array {
  const got = yards.get(c);
  if (got && got.n === c.blds.length && got.id === c.nextBld && got.m.length === c.w * c.h) return got.m;
  const m = new Uint8Array(c.w * c.h);
  for (const b of c.blds) {
    if (b.k === 'field' || WALL_KINDS.has(b.k) || CASTLE_KINDS.has(b.k)) continue;
    for (const q of yardOf(shapeOf(b))) {
      const x = b.x + q.dx;
      const y = b.y + q.dy;
      if (x >= 0 && y >= 0 && x < c.w && y < c.h) m[y * c.w + x] = 1;
    }
  }
  yards.set(c, { n: c.blds.length, id: c.nextBld, m });
  return m;
}

/**
 * The best of several plans for a building and the best plot for it: [x, y, plan], or null. The
 * plans are each looked at in turn and the plot that scores best wins (the first plan on a tie).
 */
function bestSite(c: Colony, k: string, plans: string[], far: boolean, planned: boolean, relax = false, inWall = false): [number, number, string] | null {
  let best: [number, number, string] | null = null;
  let bs = 0;
  for (const shape of plans) {
    const s = siteOf(c, k, shape, far, planned, relax, inWall);
    if (s && (!best || s[2] > bs)) { best = [s[0], s[1], shape]; bs = s[2]; }
  }
  return best;
}

/** Best free plot for a building and how well it scores, or null if the land is full. */
function siteOf(c: Colony, k: string, shape: string, far: boolean, planned: boolean, relax = false, inWall = false): [number, number, number] | null {
  const t = TPL[shape];
  const w = t.rows[0].length;
  const h = t.rows.length;
  const field = k === 'field';
  const fr = frame(c);
  const zone = fr.zone;
  const WALL = fr.wall;
  // farms, pens and the graveyard go outside the wall's line; everything else inside it
  const out = OUTSIDE.has(k);
  const minR = planned ? (out ? WALL : 0) : field ? 14 : k === 'graveyard' ? 24 : k === 'tower' ? 20 : k === 'hall' ? 0 : 3;
  // a crowded colony builds further out, almost to the edge of its land
  const edge = Math.min(c.w, c.h) / 2 - 6;
  const maxR = field ? (far ? edge : WALL + 18) : far ? edge - 2 : planned ? (out ? WALL + 14 : WALL + 2) : WALL + 9;
  const TOP = 24;
  const top: [number, number, number][] = [];
  const keep = gateWays(c);
  const doors = cells(shape).filter((q) => q.ch === '+' || q.ch === 'g');
  // (port plan 5.1: the yards in front of doors stay open, and so does the near side of the squares)
  // (relaxed, when nothing in the plan fits otherwise: they are niceties, the town's shape is not)
  const ym = relax ? null : yardMask(c);
  const yard = relax ? [] : yardOf(shape);
  const tall = !relax && !LOW.has(k);
  // a watermill's wheel must hang over the river: the ground beside it is water, not open land
  const wheel = k === 'watermill' ? cells(shape).find((q) => q.ch === 'U') : undefined;
  // only the ground within reach of the plan is looked at, not the whole map
  const y0 = Math.max(3, Math.floor(c.cy - maxR - h));
  const y1 = Math.min(c.h - h - 3, Math.ceil(c.cy + maxR));
  const x0 = Math.max(3, Math.floor(c.cx - maxR - w));
  const x1 = Math.min(c.w - w - 3, Math.ceil(c.cx + maxR));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const mx = x + w / 2 - c.cx;
      const my = y + h / 2 - c.cy;
      const d = Math.sqrt(mx * mx + my * my);
      if (d < minR || d > maxR) continue;
      // (a town building that only fits beyond the wall's line is not built there)
      if (inWall && octo(mx, my) >= WALL) continue;
      let ok = true;
      let soil = 0;
      let wet = 0;
      for (let yy = y - 1; yy <= y + h && ok; yy++) {
        for (let xx = x - 1; xx <= x + w; xx++) {
          const i = yy * c.w + xx;
          const inside = xx >= x && xx < x + w && yy >= y && yy < y + h;
          const ter = c.ter[i];
          // (the whole of the wheel's side may be river; the water must reach the wheel itself)
          if (wheel && !inside && ((wheel.dx === w - 1 && xx === x + w) || (wheel.dx === 0 && xx === x - 1) || (wheel.dy === h - 1 && yy === y + h) || (wheel.dy === 0 && yy === y - 1))) {
            const water = (ter === T.SHALLOW || ter === T.DEEP) && !c.sb[i] && !c.st[i];
            if (Math.abs(xx - x - wheel.dx) + Math.abs(yy - y - wheel.dy) === 1) {
              if (!water) { ok = false; break; }
              wet++;
              continue;
            }
            if (water) continue;
          }
          // town buildings may share a wall with a neighbour (a row of houses), but never stand in
          // front of its door; a lamp or a bench may stand beside a building, not in it
          if (!inside && c.sb[i]) { if (out || !PARTY.has(c.st[i])) { ok = false; break; } continue; }
          if (c.sb[i] || (c.st[i] && (inside || !passableThing(c.st[i]))) || c.feat[i] === F.RUIN || c.feat[i] === F.ORE) { ok = false; break; }
          // the plan builds on open ground, and on paths worn across the lots inside the wall (not
          // on the road out); when nothing fits it, any worn path will do
          if (inside ? !OPEN.has(ter) && (ter !== T.PATH || (planned && (zone[i] !== Z.NONE || octo(xx - c.cx, yy - c.cy) >= WALL))) : !OPEN.has(ter) && ter !== T.PATH) { ok = false; break; }
          if (Math.abs(xx - c.cx) <= 1 && Math.abs(yy - c.cy) <= 1 && inside) { ok = false; break; }
          // the rise is kept for the keep
          if (inside && onKeep(c, xx, yy)) { ok = false; break; }
          if (inside && ter === T.SOIL) soil++;
          if (!inside || t.rows[yy - y][xx - x] === ' ') continue;
          // the avenue and the ways through the town wall's gates are never built over
          if (zone[i] === Z.AVENUE || (keep && keep[i])) { ok = false; break; }
          if ((ym && ym[i]) || (tall && nearSquare(c, xx, yy))) { ok = false; break; }
          const od = octo(xx - c.cx, yy - c.cy);
          // the line where the town wall will stand is kept clear, whatever else gives
          if (od >= WALL && od < WALL + WALL_W) { ok = false; break; }
          if (!planned) continue;
          // the plan keeps the streets and the squares open
          if (zone[i] !== Z.NONE) { ok = false; break; }
          if (out ? od < WALL + WALL_W : !far && od >= WALL) { ok = false; break; }
        }
      }
      if (!ok || (wheel && (!wet || !narrow(c, x + wheel.dx, y + wheel.dy, wheel.dx === w - 1 ? 1 : wheel.dx === 0 ? -1 : 0, wheel.dy === h - 1 ? 1 : wheel.dy === 0 ? -1 : 0)))) continue;
      // its own yard: no other building along the door wall, not even wall to wall
      for (const q of yard) {
        const xx = x + q.dx;
        const yy = y + q.dy;
        if (xx < 0 || yy < 0 || xx >= c.w || yy >= c.h || c.sb[yy * c.w + xx]) { ok = false; break; }
      }
      if (!ok) continue;
      // every way in opens onto ground that can be walked
      for (const dc of doors) {
        let open = false;
        let edge = false;
        for (const [ox, oy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const nx = dc.dx + ox;
          const ny = dc.dy + oy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && t.rows[ny][nx] !== ' ') continue;
          edge = true;
          const n = (y + ny) * c.w + x + nx;
          // (not onto the town wall's line, unless it is the way through one of its gates)
          const nod = octo(x + nx - c.cx, y + ny - c.cy);
          if (nod >= WALL && nod < WALL + WALL_W && !(keep && keep[n])) continue;
          if (!c.sb[n] && c.ter[n] !== T.DEEP && c.ter[n] !== T.ROCK && (!c.st[n] || passableThing(c.st[n]))) open = true;
        }
        if (edge && !open) { ok = false; break; }
      }
      if (!ok) continue;
      // a tower stands out along the road, where trouble comes from
      const rdx = x + w / 2 - (c.cx + (c.gx - c.cx) * 0.45);
      const rdy = y + h / 2 - (c.cy + (c.gy - c.cy) * 0.45);
      const road = k === 'tower' ? Math.sqrt(rdx * rdx + rdy * rdy) : 0;
      let score = planned
        ? lotScore(c, k, x, y, w, h, t.rows) + (field ? soil * 0.3 : 0) - (k === 'tower' ? road * 0.5 : 0)
        : field ? soil * 0.3 - d * 0.55 : k === 'graveyard' ? -Math.abs(d - WALL) : k === 'tower' ? -road : -d;
      score += (hash32(c.seed, S.PLAN, x, y, c.nextBld) / 4294967296) * 1.6;
      // the best plots are kept, in case the very best would wall someone in
      if (top.length < TOP || score > top[top.length - 1][0]) {
        top.push([score, x, y]);
        top.sort((a, b) => b[0] - a[0] || a[2] - b[2] || a[1] - b[1]);
        if (top.length > TOP) top.pop();
      }
    }
  }
  if (field) return top.length ? [top[0][1], top[0][2], top[0][0]] : null;
  for (const [s, x, y] of top) if (keepsWays(c, shape, x, y)) return [x, y, s];
  return null;
}

/** Is the water beyond a mill's wheel a river (land again within a few paces), not the open sea or a lake? */
function narrow(c: Colony, x: number, y: number, ox: number, oy: number): boolean {
  for (let k = 1; k <= 8; k++) {
    const xx = x + ox * k;
    const yy = y + oy * k;
    if (xx < 0 || yy < 0 || xx >= c.w || yy >= c.h) return false;
    const t = c.ter[yy * c.w + xx];
    if (t !== T.SHALLOW && t !== T.DEEP) return k >= 3;
  }
  return false;
}

/**
 * Would a building here still leave every door nearby (its own and its neighbours') a way out to
 * the streets? A row of houses wall to wall must not close a yard that someone's door opens into.
 */
function keepsWays(c: Colony, shape: string, x: number, y: number): boolean {
  const t = TPL[shape];
  const w = t.rows[0].length;
  const h = t.rows.length;
  const M = 14;
  const x0 = Math.max(1, x - M);
  const y0 = Math.max(1, y - M);
  const x1 = Math.min(c.w - 2, x + w + M);
  const y1 = Math.min(c.h - 2, y + h + M);
  const RW = x1 - x0 + 1;
  const RH = y1 - y0 + 1;
  const k = cacheOf(c);
  const mine = (xx: number, yy: number): boolean => xx >= x && yy >= y && xx < x + w && yy < y + h && t.rows[yy - y][xx - x] !== ' ';
  const seen = new Uint8Array(RW * RH);
  const q: number[] = [];
  // the edge of the patch looked at, and the heart of the colony, count as ways out if they can be
  // reached now (a stretch of the plan's street that the new building would shut in against a crag
  // is no way out, so the streets themselves are not counted)
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const i = yy * c.w + xx;
      if (!k.walk[i] || !k.reach[i] || mine(xx, yy)) continue;
      const edge = xx === x0 || yy === y0 || xx === x1 || yy === y1;
      if (!edge && (xx !== c.cx || yy !== c.cy)) continue;
      seen[(yy - y0) * RW + xx - x0] = 1;
      q.push(xx, yy);
    }
  }
  for (let h0 = 0; h0 < q.length; h0 += 2) {
    const qx = q[h0];
    const qy = q[h0 + 1];
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = qx + ox;
      const ny = qy + oy;
      if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
      const r = (ny - y0) * RW + nx - x0;
      if (seen[r] || !k.walk[ny * c.w + nx] || mine(nx, ny)) continue;
      seen[r] = 1;
      q.push(nx, ny);
    }
  }
  const out = (xx: number, yy: number): boolean => xx >= x0 && yy >= y0 && xx <= x1 && yy <= y1 && seen[(yy - y0) * RW + xx - x0] === 1;
  // a door is fine if some tile in front of it (not in its own building) is still on a way out
  const doorOk = (dx: number, dy: number, id: number): boolean => {
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = dx + ox;
      const ny = dy + oy;
      if (id ? c.sb[ny * c.w + nx] === id : mine(nx, ny)) continue;
      if (out(nx, ny)) return true;
    }
    return false;
  };
  for (const cell of cells(shape)) if ((cell.ch === '+' || cell.ch === 'g') && !doorOk(x + cell.dx, y + cell.dy, 0)) {
    // an inner door (a manor's front door inside its garden) leads through its own floor
    let inner = true;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!mine(x + cell.dx + ox, y + cell.dy + oy)) inner = false;
    if (!inner) return false;
  }
  for (const b of c.blds) {
    if (b.k === 'field' || b.x > x1 || b.y > y1 || b.x + b.w < x0 || b.y + b.h < y0) continue;
    for (const cell of cells(shapeOf(b))) {
      if (cell.ch !== '+' && cell.ch !== 'g') continue;
      const dx = b.x + cell.dx;
      const dy = b.y + cell.dy;
      if (dx <= x0 || dy <= y0 || dx >= x1 || dy >= y1) continue;
      let had = false;
      let inner = true;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (dy + oy) * c.w + dx + ox;
        if (c.sb[n] === b.id) continue;
        inner = false;
        if (k.reach[n]) had = true;
      }
      // only a door that has a way out now can be shut in by the new building
      if (!inner && had && !doorOk(dx, dy, b.id)) return false;
    }
  }
  return true;
}


/** A watermill, turned so its wheel hangs over the river: the first way round that fits the town plan. */
function buildMill(c: Colony): Bld | null {
  if (c.nosite.watermill && c.tick - c.nosite.watermill < 240 * 12) return null;
  const n = MILL_TURNS.length;
  const start = hash32(c.seed, S.PLAN, 78, c.nextBld) % n;
  // (only where the town plan allows: with no such bank, the colony builds a windmill instead)
  for (const pass of [0, 1]) {
    for (let j = 0; j < n; j++) {
      const shape = MILL_TURNS[(start + j) % n];
      const site = pass === 0 ? findSite(c, 'watermill', shape, false, true) : findSite(c, 'watermill', shape, true, true);
      if (!site) continue;
      delete c.nosite.watermill;
      const b = placeBuilding(c, 'watermill', site[0], site[1], false, 0, shape);
      log(c, 'plan', undefined, undefined, 'watermill', b.id);
      return b;
    }
  }
  c.nosite.watermill = c.tick;
  return null;
}

export function build(c: Colony, k: string, instant = false, crop?: string): Bld | null {
  // no point measuring the same crowded ground every morning
  // homes are looked for more often: someone is sleeping on the floor
  if (c.nosite[k] && c.tick - c.nosite[k] < 240 * (HOMES.includes(k) ? 3 : 12)) return null;
  // a new building takes whichever of its kind's plans has a picture at its size and door face (the
  // door toward the camera, south or east) and finds the better plot; the kind's own plan only where
  // none of those fits (port plan 5.2, 5.3)
  const { plans, plain } = NEW_PLANS[k] ?? { plans: [k], plain: [] };
  const pick = (far: boolean, planned: boolean, relax = false, inWall = false): [number, number, string] | null =>
    bestSite(c, k, plans, far, planned, relax, inWall) ?? (plain.length ? bestSite(c, k, plain, far, planned, relax, inWall) : null);
  // the town plan first (with its yards and open squares, then without them)
  const inPlan = (): [number, number, string] | null => pick(false, true) ?? pick(false, true, true);
  // the workshops of the colony's discoveries stand inside the town, in the plan: if there is no lot,
  // a poor home is cleared for one, or the colony waits and looks again later
  if (TECH_BLDS.has(k) && k !== 'windmill' && k !== 'watermill' && !instant) {
    const at = inPlan() ?? makeRoom(c, k, inPlan);
    if (!at) { c.nosite[k] = c.tick; return null; }
    delete c.nosite[k];
    const b = placeBuilding(c, k, at[0], at[1], false, 0, at[2]);
    log(c, 'plan', undefined, undefined, k, b.id);
    return b;
  }
  // if nothing fits the plan, wherever there is room; but a town building only inside the wall's line
  // (a home may go beyond it when someone has no roof at all)
  const inWall = !OUTSIDE.has(k);
  const rest = (w: boolean): [number, number, string] | null => pick(true, true, true, w) ?? pick(false, false, true, w) ?? pick(true, false, true, w);
  const site = inPlan() ?? rest(inWall) ?? (inWall && HOMES.includes(k) && c.pawns.some((p) => !p.home && !p.gone) ? rest(false) : null);
  if (!site) { c.nosite[k] = c.tick; return null; }
  const use = site[2];
  delete c.nosite[k];
  let dwarves = 0;
  for (const p of c.pawns) if (p.race === 'dwarf') dwarves++;
  const stoneLover = c.pawns.length > 0 && dwarves / c.pawns.length > 0.4;
  const mat = k !== 'field' && k !== 'well' && k !== 'graveyard' && (stoneLover || (k === 'shrine' && c.stock.stone > 60)) ? 1 : 0;
  const b = placeBuilding(c, k, site[0], site[1], instant, mat, use);
  if (k === 'field') { b.crop = crop ?? 'veg'; b.tend = 40; }
  // a home is not left waiting on stone the colony does not have: it goes up in timber
  if (!instant && HOMES.includes(k) && b.need.stone > c.stock.stone + c.stock.brick) { b.need.wood += b.need.stone * 1.5; b.need.stone = 0; }
  if (!instant) log(c, 'plan', undefined, undefined, k, b.id);
  return b;
}

/**
 * No lot in the town for a new workshop: pull down a poor home inside the wall to make one (an
 * empty one first, else one whose people have beds to go to elsewhere). Each candidate is tried by
 * clearing its ground for a moment; the first that leaves room is pulled down for real.
 */
function makeRoom(c: Colony, k: string, inPlan: () => [number, number, string] | null): [number, number, string] | null {
  const wall = frame(c).wall;
  let spare = 0;
  for (const b of c.blds) if (b.built && HOMES.includes(b.k)) for (const id of b.beds) if (!id) spare++;
  const live = (b: Bld): number => b.beds.filter((x) => x).length;
  const cand = c.blds.filter((b) => b.built && (b.k === 'shack' || b.k === 'cottage' || b.k === 'house') && !b.own && octo(b.x + b.w / 2 - c.cx, b.y + b.h / 2 - c.cy) < wall - 2 && spare - (b.beds.length - live(b)) >= live(b))
    .sort((a, b) => live(a) - live(b) || (TIER[a.k] ?? 2) - (TIER[b.k] ?? 2) || a.q - b.q || a.id - b.id)
    .slice(0, 6);
  for (const b of cand) {
    const saved: [number, number, number][] = [];
    for (let dy = 0; dy < b.h; dy++) for (let dx = 0; dx < b.w; dx++) {
      const i = (b.y + dy) * c.w + b.x + dx;
      if (c.sb[i] !== b.id) continue;
      saved.push([i, c.sb[i], c.st[i]]);
      c.sb[i] = 0;
      c.st[i] = 0;
    }
    const site = inPlan();
    for (const [i, sb, st] of saved) { c.sb[i] = sb; c.st[i] = st; }
    if (!site) continue;
    log(c, 'cleared', undefined, undefined, b.k + ':' + k);
    c.stock.wood += 4;
    raze(c, b);
    assignBeds(c, false);
    return site;
  }
  return null;
}

/** Put work into a building. Returns false if it is stalled for want of materials. */
export function advanceBuild(c: Colony, b: Bld, hours: number, p: Pawn): boolean {
  if (b.built) return false;
  const wall = WALL_KINDS.has(b.k);
  const t = wall ? wallCost(b) : TPL[b.k];
  // rebuilding a stretch of the town wall in stone is slow, heavy work
  let dp = hours / (t.work * (wall && b.mat ? 2.5 : 1) * 1.6);
  if (b.prog + dp > 1) dp = 1 - b.prog;
  const left = 1 - b.prog;
  // a home may be built of the kiln's bricks where it would have taken stone, and anything but the
  // castle may when there is no stone to be had
  const brick = HOMES.includes(b.k) || (c.stock.stone < 1 && !CASTLE_KINDS.has(b.k)) ? c.stock.brick : 0;
  const have = (res: 'wood' | 'stone'): number => (res === 'stone' ? c.stock.stone + brick : c.stock.wood);
  for (const res of ['wood', 'stone'] as const) {
    if (b.need[res] <= 0) continue;
    const want = (b.need[res] * dp) / left;
    if (have(res) < want) dp = Math.min(dp, (have(res) / b.need[res]) * left);
  }
  if (dp <= 0.0005) return false;
  for (const res of ['wood', 'stone'] as const) {
    if (b.need[res] <= 0) continue;
    const use = Math.min(have(res), (b.need[res] * dp) / left);
    if (res === 'stone' && brick > 0) {
      const br = Math.min(c.stock.brick, use);
      c.stock.brick -= br;
      c.stock.stone -= use - br;
    } else c.stock[res] -= use;
    b.need[res] -= use;
  }
  b.q += (20 + p.sk[2] * 5.5) * dp;
  b.prog += dp;
  if (b.prog >= 0.999) {
    b.prog = 1;
    b.built = true;
    if (b.nr !== undefined) delete b.nr;
    b.need.wood = 0;
    b.need.stone = 0;
    b.q = Math.max(5, Math.min(100, Math.round(b.q)));
    think(c, p, 'builtit');
    p.built = (p.built ?? 0) + 1;
    log(c, 'built', p.id, undefined, b.k, b.id);
    bump(c, 'buildings');
    if (b.own) b.got = c.tick;
    if (b.beds.length) assignBeds(c, false);
    if (b.k === 'graveyard') bury(c);
    firstBuilt(c, b, p);
  }
  syncTiles(c, b);
  return true;
}

export const canBuild = (c: Colony, b: Bld): boolean => !b.built && (b.need.wood <= 0.01 || c.stock.wood >= 1) && (b.need.stone <= 0.01 || c.stock.stone >= 1 || (c.stock.brick >= 1 && !CASTLE_KINDS.has(b.k)));

export function assignBeds(c: Colony, quiet: boolean): void {
  const homes = c.blds.filter((b) => b.built && b.beds.length > 0);
  for (const b of homes) for (let i = 0; i < b.beds.length; i++) if (b.beds[i] && !pawnById(c, b.beds[i]) && !awayById(c, b.beds[i])) b.beds[i] = 0;
  for (const p of c.pawns) {
    if (!p.home) continue;
    const b = homes.find((x) => x.id === p.home);
    if (!b || !b.beds.includes(p.id)) p.home = 0;
  }
  const free = (b: Bld): number => b.beds.filter((x) => !x).length;
  const move = (p: Pawn, b: Bld): void => {
    const old = homes.find((x) => x.id === p.home);
    if (old) old.beds[old.beds.indexOf(p.id)] = 0;
    b.beds[b.beds.indexOf(0)] = p.id;
    const was = p.home;
    p.home = b.id;
    if (!quiet && (!was || b.own) && stage(c, p) >= STAGE.TEEN) think(c, p, 'newhome');
  };
  // a family's own home is theirs first: anyone else living there makes room for them
  for (const b of homes) {
    if (!b.own) continue;
    const head = pawnById(c, b.own);
    if (!head || head.gone) continue;
    // a couple who each hold a home live in one of them, not moved back and forth
    const cur = head.home ? homes.find((x) => x.id === head.home) : undefined;
    // (the castle's hall comes before any house: a ruler lives in their castle)
    if (cur && cur !== b && cur.own && (cur.own === head.sp || cur.own === head.id) && (CASTLE_KINDS.has(cur.k) || (!CASTLE_KINDS.has(b.k) && (b.got ?? 0) <= (cur.got ?? 0)))) continue;
    const fam = household(c, head);
    for (const p of fam) {
      if (p.home === b.id || p.gone || awayById(c, p.id)) continue;
      if (b.beds.indexOf(0) < 0) {
        // (nobody away with an expedition loses their bed while they are gone)
        const j = b.beds.findIndex((id) => id && !fam.some((f) => f.id === id) && !awayById(c, id));
        if (j < 0) break;
        const out = pawnById(c, b.beds[j]);
        if (out) out.home = 0;
        b.beds[j] = 0;
      }
      move(p, b);
    }
  }
  // the castle's barracks are for its wardens: guards and scouts without a family of their own
  for (const b of homes) {
    if (b.k !== 'barracks') continue;
    for (let i = 0; i < b.beds.length; i++) {
      const o = b.beds[i] ? pawnById(c, b.beds[i]) : undefined;
      if (o && (!isWardenProf(o) || o.sp || hasYoung(c, o))) { o.home = 0; b.beds[i] = 0; }
    }
    for (const p of c.pawns) {
      if (b.beds.indexOf(0) < 0) break;
      // (not a widowed guard with children still at home: they stay with their young)
      if (p.gone || p.home === b.id || !isWardenProf(p) || p.sp || stage(c, p) < STAGE.ADULT || hasYoung(c, p)) continue;
      const cur = p.home ? homes.find((x) => x.id === p.home) : undefined;
      if (cur?.own === p.id) continue;
      move(p, b);
    }
  }
  for (const p of c.pawns) {
    if (p.home || p.gone) continue;
    let pick: Bld | undefined;
    const kin = [p.sp, stage(c, p) < STAGE.ADULT ? p.mo : 0, stage(c, p) < STAGE.ADULT ? p.fa : 0];
    for (const id of kin) {
      const o = id ? pawnById(c, id) : undefined;
      const b = o?.home ? homes.find((x) => x.id === o.home) : undefined;
      if (b && free(b) > 0) { pick = b; break; }
    }
    if (!pick) {
      // the emptiest home, but not a family's own while there is room elsewhere
      let bestN = 999;
      for (const b of homes) {
        const f = free(b);
        if (f <= 0 || b.k === 'barracks' || b.k === 'keep' || b.k === 'motte') continue;
        const n = b.beds.length - f + (b.own ? 100 : 0);
        if (n < bestN) { bestN = n; pick = b; }
      }
    }
    if (pick) move(p, pick);
  }
  rehouse(c, homes, move);
  // couples under one roof
  for (const p of c.pawns) {
    if (!p.sp || p.id > p.sp || !p.home) continue;
    const o = pawnById(c, p.sp);
    if (!o || !o.home || o.home === p.home) continue;
    const a = homes.find((x) => x.id === p.home);
    const b = homes.find((x) => x.id === o.home);
    if (a && free(a) > 0 && a.k !== 'barracks') move(o, a);
    else if (b && free(b) > 0 && b.k !== 'barracks') move(p, b);
  }
}

const isWardenProf = (p: Pawn): boolean => p.prof === 'guard' || p.prof === 'scout';

/** Has this colonist children not yet grown? */
const hasYoung = (c: Colony, p: Pawn): boolean => c.pawns.some((o) => (o.mo === p.id || o.fa === p.id) && !o.gone && stage(c, o) < STAGE.ADULT);

const isKin = (a: Pawn, b: Pawn): boolean => a.sp === b.id || a.mo === b.id || a.fa === b.id || b.mo === a.id || b.fa === a.id || (!!a.mo && a.mo === b.mo);

/** Does this colonist share their home with someone who is not family? */
export function sharesWithStrangers(c: Colony, p: Pawn): boolean {
  const b = p.home ? c.blds.find((x) => x.id === p.home) : undefined;
  if (!b) return false;
  for (const id of b.beds) {
    if (!id || id === p.id) continue;
    const o = pawnById(c, id);
    if (o && !isKin(p, o)) return true;
  }
  return false;
}

/** When a home stands empty, the people who most need a place of their own move in. */
function rehouse(c: Colony, homes: Bld[], move: (p: Pawn, b: Bld) => void): void {
  for (const b of homes) {
    if (b.own || b.beds.some((x) => x) || CASTLE_KINDS.has(b.k)) continue;
    let done = false;
    if (b.beds.length >= 2) {
      for (const p of c.pawns) {
        if (!p.sp || p.id > p.sp || stage(c, p) < STAGE.ADULT) continue;
        const o = pawnById(c, p.sp);
        if (!o) continue;
        if (p.home === o.home && !sharesWithStrangers(c, p)) continue;
        const kids = c.pawns.filter((k) => (k.mo === p.id || k.mo === o.id) && stage(c, k) < STAGE.ADULT);
        if (2 + kids.length > b.beds.length) continue;
        move(p, b);
        move(o, b);
        for (const k of kids) move(k, b);
        done = true;
        break;
      }
    }
    if (done) continue;
    if (b.beds.length > 2) continue;
    for (const p of c.pawns) {
      if (stage(c, p) < STAGE.ADULT || p.sp || !sharesWithStrangers(c, p)) continue;
      if (c.pawns.some((k) => k.mo === p.id && stage(c, k) < STAGE.ADULT)) continue;
      move(p, b);
      break;
    }
  }
}

function slots(c: Colony, adults: number, kids: number): Record<string, number> {
  const has = (k: string): boolean => c.blds.some((b) => b.k === k && b.built);
  return {
    // the fields lie outside the wall now, a longer walk: a few more hands for them
    farmer: Math.max(1, Math.round(adults * 0.3)),
    cook: adults >= 16 ? 2 : 1,
    builder: adults >= 12 ? 2 : 1,
    woodcutter: adults >= 14 ? 2 : adults >= 4 ? 1 : 0,
    miner: adults >= 6 ? 1 : 0,
    hunter: adults >= 14 ? 2 : adults >= 4 ? 1 : 0,
    fisher: adults >= 8 ? 1 : 0,
    brewer: adults >= 8 && (has('tavern') || has('hall')) ? 1 : 0,
    smith: has('smithy') ? 1 : 0,
    weaver: has('workshop') ? 1 : 0,
    healer: adults >= 8 ? 1 : 0,
    // a castle keeps a small garrison of its own in its barracks
    guard: (adults >= 20 ? 2 : adults >= 10 ? 1 : 0) + (has('barracks') ? 2 : 0),
    priest: has('shrine') ? 1 : 0,
    lorekeeper: kids >= 3 && adults >= 8 ? 1 : 0,
    herbalist: adults >= 14 ? 1 : 0,
    midwife: adults >= 18 ? 1 : 0,
    mason: adults >= 16 ? 1 : 0,
    carpenter: adults >= 20 ? 1 : 0,
    scout: adults >= 22 ? 1 : 0,
    tavernkeeper: has('tavern') ? 1 : 0,
    bard: adults >= 16 ? 1 : 0,
    gravedigger: has('graveyard') && adults >= 12 ? 1 : 0,
    ratcatcher: adults >= 18 ? 1 : 0,
    quartermaster: adults >= 20 ? 1 : 0,
    herder: has('pen') ? (c.herd && c.herd.length > 12 ? 2 : 1) : 0,
    // the market's trades, once the town is big enough to keep a market
    baker: has('bakery') || (has('kitchen') && adults >= 22) ? 1 : 0,
    butcher: has('pen') && adults >= 26 ? 1 : 0,
    potter: has('kiln') || (has('workshop') && adults >= 24) ? 1 : 0,
    // the trades of the colony's discoveries, once their buildings stand
    miller: has('windmill') || has('watermill') ? 1 : 0,
    tanner: has('tannery') ? 1 : 0,
    dyer: has('dyeworks') ? 1 : 0,
    glazier: has('glassworks') ? 1 : 0,
    jeweller: has('jeweller') && adults >= 20 ? 1 : 0,
    printer: has('printer') ? 1 : 0,
  };
}

/** Trades filled only after all the others: the market's bakers, butchers and potters. */
const LATE = new Set(['baker', 'butcher', 'potter', 'jeweller', 'tanner', 'dyer', 'glazier', 'printer', 'miller']);

/** How many of each trade this colony has room for. */
export function tradeSlots(c: Colony): Record<string, number> {
  let adults = 0;
  let kids = 0;
  for (const p of c.pawns) { if (stage(c, p) >= STAGE.ADULT) adults++; else kids++; }
  return slots(c, adults, kids);
}

/**
 * Trades go to whoever is best at them. Players' colonists are placed first (and get the trade
 * they asked for if there is room for it); everyone else fills in behind. A colonist already in
 * a trade keeps a small edge, so nobody is moved for a hair's difference. The whole colony is
 * re-sorted once a week (or when a player asks); on other days only empty places are filled.
 */
export function assignProfs(c: Colony, quiet: boolean): void {
  const { adults, next } = profPlan(c, quiet);
  for (const p of adults) {
    const k = next.get(p) ?? '';
    if (k === p.prof) continue;
    const had = p.prof;
    p.prof = k;
    if (quiet) continue;
    if (k) {
      think(c, p, 'newtrade');
      log(c, 'trade', p.id, undefined, k);
      note(c, p, 'trade', undefined, k);
    } else if (had) think(c, p, 'losttrade');
  }
}

/**
 * Who would hold which trade after this planning (assignProfs applies it): the whole re-sort when `quiet`,
 * on every seventh day or when a player's wish forces one, else only the open places filled. Pure: it reads
 * the colony and changes nothing, so the creator can ask it what a newcomer would get.
 */
export function profPlan(c: Colony, quiet: boolean): { adults: Pawn[]; next: Map<Pawn, string>; replan: boolean } {
  const adults = c.pawns.filter((p) => stage(c, p) >= STAGE.ADULT && !p.gone);
  const kids = c.pawns.length - adults.length;
  const want = slots(c, adults.length, kids);
  const refuses = (p: Pawn, w: string): boolean => !!BACKS[p.bc]?.no?.includes(w as never) || !!BACKS[p.ba]?.no?.includes(w as never);
  const fit = (p: Pawn, k: string): number => {
    const def = PROFS[k];
    if (refuses(p, def.work)) return -99;
    let f = p.sk[def.skill] + p.pas[def.skill] * 3 - (stage(c, p) === STAGE.ELDER ? 2 : 0);
    if (p.prof === k) f += 2;
    if (p.owner) f += p.wantProf === k ? 100 : 1.5;
    return f;
  };
  // (a trade with no place left, the smithy burned or the colony shrank, is given up: it gets no place below)
  const replan = quiet || dayOf(c.tick) % 7 === 0 || adults.some((p) => p.owner && p.wantProf && p.wantProf !== p.prof && (want[p.wantProf] ?? 0) > 0);
  const next = new Map<Pawn, string>();
  if (replan) {
    const pairs: [Pawn, string, number][] = [];
    for (const p of adults) for (const def of PROF_LIST) if ((want[def.k] ?? 0) > 0) { const f = fit(p, def.k); if (f >= 1) pairs.push([p, def.k, f]); }
    // (the market's own trades come last: they take whoever the fields, kitchens and building sites can spare)
    pairs.sort((x, y) => (LATE.has(x[1]) ? 1 : 0) - (LATE.has(y[1]) ? 1 : 0) || y[2] - x[2] || x[0].id - y[0].id || PROF_LIST.indexOf(PROFS[x[1]]) - PROF_LIST.indexOf(PROFS[y[1]]));
    const left: Record<string, number> = { ...want };
    for (const [p, k] of pairs) {
      if (next.has(p) || (left[k] ?? 0) <= 0) continue;
      next.set(p, k);
      left[k]--;
    }
  } else {
    // keep everyone where they are; fill empty places with the best of those without a trade
    const left: Record<string, number> = { ...want };
    for (const p of adults) if (p.prof && (left[p.prof] ?? 0) > 0) { next.set(p, p.prof); left[p.prof]--; }
    for (const def of PROF_LIST) {
      while ((left[def.k] ?? 0) > 0) {
        let best: Pawn | undefined;
        let score = 0.999;
        for (const p of adults) { if (next.has(p)) continue; const f = fit(p, def.k); if (f > score) { score = f; best = p; } }
        if (!best) break;
        next.set(best, def.k);
        left[def.k]--;
      }
    }
  }
  return { adults, next, replan };
}

/** Once a day: beds, trades, and the next thing worth building. */
export function plan(c: Colony): void {
  pave(c, 8);
  upkeep(c);
  assignBeds(c, false);
  assignProfs(c, false);
  const pop = c.pawns.length;
  if (!pop) return;
  // (the castle goes up alongside the town, at its own pace: it does not hold up the town's building)
  const pending = c.blds.filter((b) => !b.built && !CASTLE_KINDS.has(b.k) && !WALL_KINDS.has(b.k));
  // no stone to be had for weeks: build it in timber instead
  for (const b of pending) {
    if (b.need.stone > 0.01 && c.stock.stone < 1 && c.stock.brick < 1 && c.tick - b.made > 240 * 5) {
      b.need.wood += b.need.stone * 1.5;
      b.need.stone = 0;
    }
  }
  const pendingFields = pending.filter((b) => b.k === 'field').length;
  if (pending.length - pendingFields >= (pop >= 14 ? 2 : 1)) return;
  const count = (k: string): number => c.blds.filter((b) => b.k === k).length;
  const season = seasonOf(c.tick);
  const doy = dayOf(c.tick) % DAYS_PER_YEAR;

  // Fields first, while there is still time to plant
  const fields = c.blds.filter((b) => b.k === 'field');
  const wantFields = Math.ceil(mouths(c) * 0.28);
  if (fields.length < wantFields && pendingFields === 0 && (season === 0 || season === 3 || (season === 1 && doy < 22))) {
    if (build(c, 'field', false, chooseCrop(c, null))) return;
  }
  if (pending.length - pendingFields >= 1 && pop < 14) return;

  if (!count('hall')) { build(c, 'hall'); return; }
  if (!count('store')) { build(c, 'store'); return; }
  let homeless = 0;
  for (const p of c.pawns) if (!p.home) homeless++;
  let beds = 0;
  for (const b of c.blds) if (!b.built && b.beds.length) beds += b.beds.length;
  if (homeless > beds) {
    let rough = 0;
    for (const p of c.pawns) if (p.race === 'orc' || p.race === 'goblin') rough++;
    const need = homeless - beds;
    // whoever is left without a roof and has nothing to pay with gets a shack on the edge of town
    let purse = 0;
    for (const p of c.pawns) if (!p.home && stage(c, p) >= STAGE.ADULT) purse = Math.max(purse, p.coin);
    const poor = purse < 12 || c.stock.wood < 26;
    const k = need >= 4 ? (rough / pop > 0.5 ? 'longhouse' : 'bighouse') : need >= 2 ? (poor ? 'shack' : 'house') : poor ? 'shack' : 'cottage';
    if (build(c, k)) return;
    // no room for that: something smaller may still fit
    for (const smaller of ['house', 'cottage', 'shack']) if (smaller !== k && build(c, smaller)) return;
  }
  // the graveyard's plot is claimed early, before the land fills up
  if ((c.dead.some((d) => !d.left) || pop >= 12) && !count('graveyard')) { if (build(c, 'graveyard')) return; }
  if (pop >= 4 && !count('well')) { if (build(c, 'well')) return; }
  if (pop >= 7 && !count('workshop')) { if (build(c, 'workshop')) return; }
  if (pop >= 9 && !count('tavern')) { if (build(c, 'tavern')) return; }
  if (pop >= 7 && !count('shrine')) { if (build(c, 'shrine')) return; }
  if (pop >= 10 && !count('smithy')) { if (build(c, 'smithy')) return; }
  if (pop >= 12 && !count('infirmary')) { if (build(c, 'infirmary')) return; }
  if (pop >= 24 && count('store') < 2) { if (build(c, 'store')) return; }
  // as the colony grows, work moves into buildings made for it
  let kids = 0;
  for (const p of c.pawns) if (stage(c, p) < STAGE.ADULT && stage(c, p) > STAGE.BABY) kids++;
  const want: [string, boolean][] = [
    ['kitchen', pop >= 12],
    ['granary', pop >= 14],
    ['pen', pop >= 10],
    ['brewery', pop >= 15 && count('tavern') > 0],
    ['school', pop >= 14 && kids >= 4],
    ['herbalist', pop >= 16],
    ['guardhouse', pop >= 18],
    ['gamehall', pop >= 19],
    ['bathhouse', pop >= 21],
    // after the first real fight, or once the colony is big enough to be worth robbing
    ['tower', pop >= 18 || (pop >= 12 && (c.stats.raids ?? 0) >= 2)],
  ];
  for (const [k, ok] of want) if (ok && !count(k)) { if (build(c, k)) return; }
  // what the colony has discovered wants a building of its own (a mill on the river if one fits, else a windmill)
  for (const k of techWants(c)) {
    if (k === 'watermill') { if (!count('watermill') && !count('windmill') && (buildMill(c) || build(c, 'windmill'))) return; continue; }
    if (!count(k)) { if (build(c, k)) return; }
  }

  // With the needs met, people want homes of their own
  if (!pending.length && c.stock.wood >= 30) {
    let beds = 0;
    for (const b of c.blds) beds += b.beds.length;
    if (beds < pop + 4) {
      let couple = false;
      let single = false;
      for (const p of c.pawns) {
        if (stage(c, p) < STAGE.ADULT) continue;
        const o = p.sp ? pawnById(c, p.sp) : undefined;
        if (o && (o.home !== p.home || sharesWithStrangers(c, p))) couple = true;
        else if (!o && sharesWithStrangers(c, p)) single = true;
      }
      if (couple) { if (build(c, 'house')) return; }
      else if (single) { if (build(c, 'cottage')) return; }
    }
  }
  // families with silver to spare build homes of their own
  if (dayOf(c.tick) % 3 === 0) prosper(c);
  void HOMES;
  void CROPS;
  void dropFeat;
}

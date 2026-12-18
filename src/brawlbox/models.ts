// Brawlbox: a low-poly model for every unit, built from boxes out of its `look`.
// Each model is one geometry with a colour per vertex. Vertices flagged `aTeam` take the owner's
// team colour (see the material in main.ts), so one geometry serves every team.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look, UnitDef } from './units';

interface Part { geo: THREE.BufferGeometry; color: number; team?: boolean }
const T = 0xffffff; // a team part: drawn in the owner's colour

function place(geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0) {
  if (rx) geo.rotateX(rx);
  if (rz) geo.rotateZ(rz);
  if (ry) geo.rotateY(ry);
  geo.translate(x, y, z);
  return geo;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, rz = 0, ry = 0): Part => ({ geo: place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, rz, ry), color });
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, color: number, seg = 6, rx = 0, rz = 0): Part => ({ geo: place(new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, rz), color });
const cone = (r: number, h: number, x: number, y: number, z: number, color: number, seg = 5, rx = 0, rz = 0): Part => ({ geo: place(new THREE.ConeGeometry(r, h, seg), x, y, z, rx, rz), color });
const ball = (r: number, x: number, y: number, z: number, color: number, sy = 1, sz = 1): Part => { const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, sy, sz); g.translate(x, y, z); return { geo: g, color }; };
const team = (p: Part): Part => ({ ...p, color: T, team: true });

const SKIN = 0xe0b089, WOOD = 0x7a5a36, DARKWOOD = 0x4a3520, STEEL = 0xb8bcc2, IRON = 0x55585c, LEATHER = 0x5b4636, GOLD = 0xe0b03c, BLACK = 0x1c1c22;

function hat(h: Look['h'], y: number, s = 1): Part[] {
  switch (h) {
    case 'helm': return [box(0.52 * s, 0.3 * s, 0.52 * s, 0, y + 0.12 * s, 0, STEEL), box(0.08 * s, 0.24 * s, 0.1 * s, 0, y - 0.1 * s, 0.24 * s, STEEL)];
    case 'hood': return [team(box(0.54 * s, 0.34 * s, 0.54 * s, 0, y + 0.1 * s, -0.03 * s, T)), team(cone(0.2 * s, 0.3 * s, 0, y + 0.3 * s, -0.2 * s, T, 4, -0.6))];
    case 'crown': return [cyl(0.28 * s, 0.24 * s, 0.22 * s, 0, y + 0.2 * s, 0, GOLD, 6), ...[-0.2, 0, 0.2].map((x) => cone(0.07 * s, 0.18 * s, x * s, y + 0.38 * s, 0.18 * s, GOLD, 4))];
    case 'wizard': return [team(cyl(0.42 * s, 0.42 * s, 0.05 * s, 0, y + 0.2 * s, 0, T, 7)), team(cone(0.26 * s, 0.75 * s, 0, y + 0.58 * s, 0, T, 6))];
    case 'horns': return [cone(0.08 * s, 0.4 * s, -0.24 * s, y + 0.25 * s, 0, 0xe8e2d0, 4, 0, 0.5), cone(0.08 * s, 0.4 * s, 0.24 * s, y + 0.25 * s, 0, 0xe8e2d0, 4, 0, -0.5)];
    case 'cap': return [team(box(0.5 * s, 0.16 * s, 0.5 * s, 0, y + 0.2 * s, 0, T)), team(box(0.4 * s, 0.05 * s, 0.2 * s, 0, y + 0.14 * s, 0.32 * s, T))];
    case 'tophat': return [cyl(0.36 * s, 0.36 * s, 0.05 * s, 0, y + 0.2 * s, 0, BLACK, 8), cyl(0.22 * s, 0.22 * s, 0.42 * s, 0, y + 0.42 * s, 0, BLACK, 8), team(cyl(0.23 * s, 0.23 * s, 0.08 * s, 0, y + 0.28 * s, 0, T, 8))];
    case 'skull': return [box(0.1 * s, 0.1 * s, 0.05 * s, -0.11 * s, y - 0.02 * s, 0.23 * s, BLACK), box(0.1 * s, 0.1 * s, 0.05 * s, 0.11 * s, y - 0.02 * s, 0.23 * s, BLACK)];
    case 'bucket': return [cyl(0.3 * s, 0.34 * s, 0.5 * s, 0, y + 0.04 * s, 0, STEEL, 7), box(0.36 * s, 0.1 * s, 0.05 * s, 0, y + 0.02 * s, 0.3 * s, 0x3fd0ff)];
    case 'feather': return [team(box(0.52 * s, 0.14 * s, 0.52 * s, 0, y + 0.2 * s, 0, T)), box(0.05 * s, 0.5 * s, 0.14 * s, 0.2 * s, y + 0.48 * s, -0.1 * s, 0xf2f2f2, -0.3)];
    case 'halo': return [{ geo: place(new THREE.TorusGeometry(0.26 * s, 0.045 * s, 4, 10), 0, y + 0.48 * s, 0, Math.PI / 2), color: 0xffe9a0 }];
    case 'mohawk': return [team(box(0.1 * s, 0.3 * s, 0.5 * s, 0, y + 0.3 * s, 0, T))];
    case 'antenna': return [cyl(0.02 * s, 0.02 * s, 0.5 * s, 0.15 * s, y + 0.45 * s, 0, IRON, 4), ball(0.07 * s, 0.15 * s, y + 0.72 * s, 0, 0xff4a3a)];
    case 'straw': return [cyl(0.46 * s, 0.5 * s, 0.05 * s, 0, y + 0.2 * s, 0, 0xd8c070, 8), cone(0.26 * s, 0.24 * s, 0, y + 0.34 * s, 0, 0xd8c070, 7)];
    case 'chef': return [cyl(0.22 * s, 0.22 * s, 0.3 * s, 0, y + 0.3 * s, 0, 0xf6f6f6, 7), ball(0.3 * s, 0, y + 0.55 * s, 0, 0xf6f6f6, 0.7)];
    default: return [];
  }
}

/** Something in the right hand, at (x, y) with the fist at z in front. */
function weapon(w: Look['w'], x: number, y: number, s = 1): Part[] {
  const z = 0.3 * s;
  switch (w) {
    case 'sword': return [box(0.08 * s, 1.0 * s, 0.05 * s, x, y + 0.45 * s, z, STEEL, 0.5), box(0.3 * s, 0.07 * s, 0.07 * s, x, y + 0.0 * s, z - 0.2 * s, GOLD, 0.5)];
    case 'dagger': return [box(0.07 * s, 0.5 * s, 0.04 * s, x, y + 0.2 * s, z, STEEL, 0.6)];
    case 'axe': return [cyl(0.04 * s, 0.04 * s, 1.1 * s, x, y + 0.35 * s, z, WOOD, 4, 0.4), box(0.06 * s, 0.34 * s, 0.4 * s, x, y + 0.82 * s, z + 0.3 * s, STEEL, 0.4)];
    case 'spear': return [cyl(0.035 * s, 0.035 * s, 2.6 * s, x, y + 0.5 * s, z, DARKWOOD, 4, 0.25), cone(0.09 * s, 0.34 * s, x, y + 1.92 * s, z + 0.36 * s, STEEL, 4, 0.25)];
    case 'fork': return [cyl(0.035 * s, 0.035 * s, 1.9 * s, x, y + 0.4 * s, z, WOOD, 4, 0.2), box(0.34 * s, 0.05 * s, 0.05 * s, x, y + 1.3 * s, z + 0.19 * s, IRON), box(0.04 * s, 0.3 * s, 0.04 * s, x - 0.15 * s, y + 1.45 * s, z + 0.22 * s, IRON), box(0.04 * s, 0.3 * s, 0.04 * s, x + 0.15 * s, y + 1.45 * s, z + 0.22 * s, IRON)];
    case 'club': return [cyl(0.14 * s, 0.06 * s, 1.1 * s, x, y + 0.4 * s, z, WOOD, 5, 0.5)];
    case 'hammer': return [cyl(0.045 * s, 0.045 * s, 1.2 * s, x, y + 0.4 * s, z, WOOD, 4, 0.4), box(0.3 * s, 0.3 * s, 0.5 * s, x, y + 0.92 * s, z + 0.24 * s, IRON, 0.4)];
    case 'scythe': return [cyl(0.035 * s, 0.035 * s, 2.3 * s, x, y + 0.5 * s, z, DARKWOOD, 4, 0.2), box(0.05 * s, 0.14 * s, 0.9 * s, x, y + 1.6 * s, z + 0.6 * s, STEEL, 0.5)];
    case 'bow': { const g = new THREE.TorusGeometry(0.55 * s, 0.045 * s, 4, 8, Math.PI); g.rotateZ(-Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(x, y + 0.2 * s, z + 0.1 * s); return [{ geo: g, color: DARKWOOD }]; }
    case 'xbow': return [box(0.1 * s, 0.1 * s, 0.9 * s, x, y + 0.2 * s, z + 0.2 * s, DARKWOOD), box(0.8 * s, 0.06 * s, 0.08 * s, x, y + 0.22 * s, z + 0.55 * s, IRON)];
    case 'staff': return [cyl(0.04 * s, 0.04 * s, 2.0 * s, x, y + 0.4 * s, z, DARKWOOD, 4), team(ball(0.16 * s, x, y + 1.5 * s, z, T))];
    case 'gun': return [box(0.08 * s, 0.12 * s, 1.0 * s, x, y + 0.25 * s, z + 0.3 * s, BLACK), box(0.08 * s, 0.26 * s, 0.12 * s, x, y + 0.1 * s, z, DARKWOOD)];
    case 'biggun': return [cyl(0.13 * s, 0.13 * s, 1.3 * s, x, y + 0.3 * s, z + 0.35 * s, IRON, 6, Math.PI / 2), box(0.2 * s, 0.3 * s, 0.4 * s, x, y + 0.2 * s, z - 0.1 * s, BLACK)];
    case 'shield': return [box(0.08 * s, 0.9 * s, 0.05 * s, x, y + 0.4 * s, z, STEEL, 0.5), team(box(0.1 * s, 0.9 * s, 0.7 * s, -x - 0.08 * s, y + 0.15 * s, 0.12 * s, T)), box(0.12 * s, 0.26 * s, 0.26 * s, -x - 0.1 * s, y + 0.2 * s, 0.12 * s, GOLD)];
    case 'bomb': return [ball(0.24 * s, x, y + 0.15 * s, z + 0.1 * s, BLACK), cyl(0.03 * s, 0.03 * s, 0.2 * s, x, y + 0.45 * s, z + 0.1 * s, 0xf2902a, 4)];
    case 'banner': return [cyl(0.035 * s, 0.035 * s, 2.2 * s, x, y + 0.6 * s, z, WOOD, 4), team(box(0.05 * s, 0.6 * s, 0.9 * s, x, y + 1.4 * s, z - 0.45 * s, T))];
    case 'lute': return [ball(0.24 * s, x - 0.2 * s, y + 0.1 * s, z + 0.15 * s, 0xb07a3a, 1, 0.5), box(0.07 * s, 0.07 * s, 0.6 * s, x - 0.2 * s, y + 0.3 * s, z + 0.15 * s, DARKWOOD, 0, 0, 0.9)];
    case 'saw': return [cyl(0.5 * s, 0.5 * s, 0.05 * s, x, y + 0.2 * s, z + 0.4 * s, STEEL, 10, 0, Math.PI / 2)];
    case 'drill': return [cone(0.4 * s, 1.2 * s, 0, y + 0.1 * s, 1.5 * s, STEEL, 6, Math.PI / 2)];
    default: return [];
  }
}

function man(l: Look): Part[] {
  const skin = l.skin ?? SKIN, c2 = l.c ?? LEATHER;
  const p: Part[] = [
    box(0.26, 0.72, 0.28, -0.16, 0.36, 0, c2), box(0.26, 0.72, 0.28, 0.16, 0.36, 0, c2),
    team(box(0.74, 0.8, 0.44, 0, 1.12, 0, T)), box(0.76, 0.13, 0.46, 0, 0.8, 0, c2),
    team(box(0.2, 0.66, 0.22, -0.48, 1.16, 0.02, T)), team(box(0.2, 0.66, 0.22, 0.48, 1.16, 0.02, T)),
    box(0.2, 0.16, 0.22, -0.48, 0.78, 0.04, skin), box(0.2, 0.16, 0.22, 0.48, 0.78, 0.04, skin),
    box(0.44, 0.44, 0.44, 0, 1.78, 0, skin),
    box(0.07, 0.07, 0.03, -0.1, 1.82, 0.23, BLACK), box(0.07, 0.07, 0.03, 0.1, 1.82, 0.23, BLACK),
  ];
  return [...p, ...hat(l.h, 1.9), ...weapon(l.w, 0.52, 0.85)];
}
function horse(c: number): Part[] {
  return [
    box(0.6, 0.62, 1.5, 0, 1.0, 0, c), box(0.34, 0.7, 0.4, 0, 1.5, 0.82, c, 0.5), box(0.3, 0.34, 0.62, 0, 1.86, 1.16, c),
    ...[[-0.2, 0.55], [0.2, 0.55], [-0.2, -0.55], [0.2, -0.55]].map(([x, z]) => box(0.16, 0.74, 0.18, x, 0.37, z, c)),
    box(0.1, 0.5, 0.12, 0, 1.0, -0.82, BLACK, -0.4),
    team(box(0.66, 0.1, 0.8, 0, 1.34, -0.05, T)),
  ];
}
function rider(l: Look): Part[] {
  const up = man({ ...l }).filter((_, i) => i > 1); // no legs: they're either side of the horse
  for (const p of up) p.geo.translate(0, 0.72, -0.05);
  return [...horse(0x6a4a2c), ...up, box(0.2, 0.5, 0.26, -0.38, 1.18, 0, l.c ?? LEATHER), box(0.2, 0.5, 0.26, 0.38, 1.18, 0, l.c ?? LEATHER)];
}
function beast(l: Look): Part[] {
  const c = l.c ?? 0x6a4a2c;
  const p: Part[] = [
    box(0.62, 0.6, 1.3, 0, 0.78, 0, c), box(0.46, 0.46, 0.5, 0, 0.98, 0.82, c), box(0.26, 0.22, 0.3, 0, 0.88, 1.16, c),
    ...[[-0.2, 0.45], [0.2, 0.45], [-0.2, -0.45], [0.2, -0.45]].map(([x, z]) => box(0.18, 0.5, 0.2, x, 0.25, z, c)),
    box(0.1, 0.1, 0.5, 0, 0.95, -0.85, c, 0.5),
    box(0.07, 0.07, 0.03, -0.13, 1.06, 1.08, BLACK), box(0.07, 0.07, 0.03, 0.13, 1.06, 1.08, BLACK),
    team(box(0.66, 0.2, 0.5, 0, 1.02, -0.1, T)),
  ];
  if (l.h === 'horns') p.push(cone(0.06, 0.34, -0.2, 1.3, 0.9, 0xe8e2d0, 4, 0.4), cone(0.06, 0.34, 0.2, 1.3, 0.9, 0xe8e2d0, 4, 0.4));
  else if (l.h) p.push(...hat(l.h, 1.15).map((q) => { q.geo.translate(0, 0, 0.82); return q; }));
  return p;
}
function bird(l: Look): Part[] {
  const c = l.c ?? 0x7a5a36;
  return [
    box(0.5, 0.5, 0.9, 0, 0.7, 0, c), box(0.36, 0.36, 0.36, 0, 1.0, 0.5, c), cone(0.1, 0.3, 0, 0.98, 0.8, 0xf2a531, 4, Math.PI / 2),
    box(1.0, 0.06, 0.5, -0.7, 0.86, 0, c, 0, 0.25), box(1.0, 0.06, 0.5, 0.7, 0.86, 0, c, 0, -0.25),
    box(0.3, 0.05, 0.4, 0, 0.72, -0.6, c), box(0.07, 0.07, 0.03, -0.1, 1.06, 0.68, BLACK), box(0.07, 0.07, 0.03, 0.1, 1.06, 0.68, BLACK),
    box(0.08, 0.4, 0.08, -0.12, 0.25, 0, 0xf2a531), box(0.08, 0.4, 0.08, 0.12, 0.25, 0, 0xf2a531),
    team(box(0.54, 0.16, 0.3, 0, 0.74, 0.05, T)),
  ];
}
function blob(l: Look): Part[] {
  const c = l.c ?? 0x6fd65a;
  return [ball(0.6, 0, 0.5, 0, c, 0.85), ball(0.1, -0.2, 0.7, 0.48, 0xffffff), ball(0.1, 0.2, 0.7, 0.48, 0xffffff), ball(0.05, -0.2, 0.7, 0.56, BLACK), ball(0.05, 0.2, 0.7, 0.56, BLACK),
    team(cyl(0.62, 0.66, 0.14, 0, 0.12, 0, T, 8)), ...hat(l.h, 1.0)];
}
function cart(l: Look): Part[] {
  const c = l.c ?? WOOD;
  const p: Part[] = [
    box(1.3, 0.3, 2.0, 0, 0.55, 0, c), ...[[-0.72, 0.65], [0.72, 0.65], [-0.72, -0.65], [0.72, -0.65]].map(([x, z]) => cyl(0.4, 0.4, 0.14, x, 0.4, z, DARKWOOD, 8, 0, Math.PI / 2)),
    team(box(1.34, 0.34, 0.5, 0, 0.6, -0.76, T)), cyl(0.04, 0.04, 1.3, -0.55, 1.3, -0.85, DARKWOOD, 4), team(box(0.05, 0.4, 0.6, -0.55, 1.72, -0.55, T)),
  ];
  if (l.w === 'catapult') p.push(box(0.14, 0.9, 0.14, -0.4, 1.1, 0.2, DARKWOOD), box(0.14, 0.9, 0.14, 0.4, 1.1, 0.2, DARKWOOD), box(1.0, 0.12, 0.12, 0, 1.5, 0.2, DARKWOOD), box(0.14, 0.14, 2.2, 0, 1.6, -0.2, WOOD, -0.45), box(0.44, 0.2, 0.44, 0, 2.1, -1.15, LEATHER), box(0.4, 0.4, 0.4, 0, 1.2, 0.7, IRON));
  else if (l.w === 'cannon') p.push(cyl(0.26, 0.32, 1.7, 0, 1.05, 0.35, IRON, 7, Math.PI / 2 - 0.2), cyl(0.3, 0.3, 0.12, 0, 1.22, 1.15, BLACK, 7, Math.PI / 2 - 0.2));
  else if (l.w === 'ballista') p.push(box(0.16, 0.16, 2.0, 0, 1.05, 0.2, DARKWOOD, -0.15), box(1.9, 0.08, 0.1, 0, 1.2, 0.9, WOOD), cone(0.08, 0.5, 0, 1.3, 1.35, STEEL, 4, Math.PI / 2 - 0.15), box(0.3, 0.5, 0.3, 0, 0.9, 0, DARKWOOD));
  else if (l.w === 'drill') p.push(box(1.1, 0.7, 1.6, 0, 1.05, -0.1, c), ...weapon('drill', 0, 0.9), cone(0.9, 0.5, 0, 1.6, -0.1, DARKWOOD, 4, 0, 0));
  return p;
}
function bot(l: Look): Part[] {
  const c = l.c ?? STEEL;
  return [
    box(0.28, 0.7, 0.3, -0.2, 0.35, 0, IRON), box(0.28, 0.7, 0.3, 0.2, 0.35, 0, IRON),
    box(0.84, 0.8, 0.5, 0, 1.12, 0, c), team(box(0.5, 0.4, 0.06, 0, 1.2, 0.26, T)),
    box(0.22, 0.74, 0.26, -0.56, 1.1, 0, c), box(0.22, 0.74, 0.26, 0.56, 1.1, 0, c),
    box(0.5, 0.42, 0.46, 0, 1.76, 0, c), box(0.36, 0.1, 0.05, 0, 1.8, 0.24, 0xff4a3a),
    team(box(0.26, 0.2, 0.3, -0.56, 1.52, 0, T)), team(box(0.26, 0.2, 0.3, 0.56, 1.52, 0, T)),
    ...hat(l.h, 1.88), ...weapon(l.w, 0.6, 0.85),
  ];
}
function drake(l: Look): Part[] {
  const c = l.c ?? 0xb2302a, belly = 0xe8d9a0;
  return [
    box(0.9, 0.8, 1.8, 0, 1.2, 0, c), box(0.7, 0.2, 1.6, 0, 0.82, 0, belly),
    box(0.44, 0.44, 1.0, 0, 1.7, 1.1, c, -0.6), box(0.5, 0.42, 0.8, 0, 2.1, 1.7, c), box(0.4, 0.14, 0.4, 0, 1.92, 2.0, c),
    cone(0.07, 0.3, -0.16, 2.44, 1.5, belly, 4, -0.4), cone(0.07, 0.3, 0.16, 2.44, 1.5, belly, 4, -0.4),
    box(0.08, 0.08, 0.04, -0.2, 2.2, 2.08, 0xffe04a), box(0.08, 0.08, 0.04, 0.2, 2.2, 2.08, 0xffe04a),
    box(0.4, 0.4, 1.2, 0, 1.1, -1.4, c, 0.3), box(0.22, 0.22, 0.9, 0, 0.8, -2.3, c, 0.2),
    box(1.7, 0.07, 1.1, -1.25, 1.75, 0, c, 0, 0.3), box(1.7, 0.07, 1.1, 1.25, 1.75, 0, c, 0, -0.3),
    ...[[-0.36, 0.55], [0.36, 0.55], [-0.36, -0.55], [0.36, -0.55]].map(([x, z]) => box(0.26, 0.8, 0.3, x, 0.4, z, c)),
    team(box(0.96, 0.24, 0.6, 0, 1.56, -0.1, T)),
  ];
}
function tree(l: Look): Part[] {
  return [cyl(0.34, 0.5, 1.5, 0, 0.75, 0, WOOD, 6), ball(0.9, 0, 1.9, 0, l.c ?? 0x4f8a45), ball(0.6, 0.5, 1.5, 0.2, l.c ?? 0x4f8a45), ball(0.6, -0.5, 1.6, -0.1, 0x3f7a3a),
    box(0.9, 0.2, 0.22, -0.6, 1.15, 0.2, WOOD, 0, 0.5), box(0.9, 0.2, 0.22, 0.6, 1.15, 0.2, WOOD, 0, -0.5),
    box(0.1, 0.1, 0.04, -0.14, 1.1, 0.4, 0xffe04a), box(0.1, 0.1, 0.04, 0.14, 1.1, 0.4, 0xffe04a), team(cyl(0.44, 0.5, 0.2, 0, 0.5, 0, T, 6))];
}
function ghost(l: Look): Part[] {
  const c = l.c ?? 0xdfe9f2;
  return [cone(0.5, 1.5, 0, 0.95, 0, c, 6, Math.PI), ball(0.36, 0, 1.75, 0, c), box(0.09, 0.12, 0.04, -0.13, 1.8, 0.32, BLACK), box(0.09, 0.12, 0.04, 0.13, 1.8, 0.32, BLACK),
    box(0.16, 0.5, 0.16, -0.5, 1.3, 0.15, c, -0.6), box(0.16, 0.5, 0.16, 0.5, 1.3, 0.15, c, -0.6), team(cyl(0.42, 0.34, 0.18, 0, 1.36, 0, T, 6)), ...weapon(l.w, 0.55, 0.9)];
}
function spider(l: Look): Part[] {
  const c = l.c ?? 0x2c2530, p: Part[] = [ball(0.5, 0, 0.75, -0.3, c, 0.8), ball(0.32, 0, 0.7, 0.35, c), team(cyl(0.44, 0.44, 0.16, 0, 0.82, -0.3, T, 7)),
    box(0.07, 0.07, 0.04, -0.1, 0.78, 0.64, 0xff3a2a), box(0.07, 0.07, 0.04, 0.1, 0.78, 0.64, 0xff3a2a)];
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const z = 0.4 - i * 0.3;
    p.push(box(0.6, 0.07, 0.07, side * 0.55, 0.85, z, c, 0, side * -0.5), box(0.07, 0.7, 0.07, side * 0.85, 0.42, z, c, 0, side * -0.15));
  }
  return p;
}
function ballBody(l: Look): Part[] {
  return [ball(0.6, 0, 0.6, 0, l.c ?? 0x7d756a), team(cyl(0.62, 0.62, 0.16, 0, 0.6, 0, T, 8, 0, Math.PI / 2))];
}
function ufo(l: Look): Part[] {
  const c = l.c ?? 0xc8d2d8;
  return [cyl(0.4, 1.0, 0.22, 0, 0.72, 0, c, 10), cyl(1.0, 0.5, 0.2, 0, 0.5, 0, c, 10), team(ball(0.44, 0, 0.95, 0, T, 0.75)),
    ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2; return ball(0.08, Math.cos(a) * 0.8, 0.56, Math.sin(a) * 0.8, 0xffe04a); }), cyl(0.1, 0.1, 0.3, 0, 0.3, 0.5, IRON, 5)];
}
function tank(l: Look): Part[] {
  const c = l.c ?? 0x55633a;
  const p: Part[] = [box(1.5, 0.5, 2.4, 0, 0.75, 0, c), box(0.36, 0.5, 2.6, -0.8, 0.3, 0, BLACK), box(0.36, 0.5, 2.6, 0.8, 0.3, 0, BLACK), team(box(1.0, 0.44, 1.1, 0, 1.22, -0.15, T))];
  if (l.w === 'drill') p.push(...weapon('drill', 0, 0.7), box(1.3, 0.5, 0.7, 0, 0.8, 1.0, c));
  else p.push(cyl(0.11, 0.13, 1.7, 0, 1.25, 1.1, IRON, 6, Math.PI / 2), box(0.3, 0.14, 0.3, 0.25, 1.5, -0.3, IRON));
  return p;
}
function snake(l: Look): Part[] {
  const c = l.c ?? 0x5c9a3c, p: Part[] = [];
  for (let i = 0; i < 6; i++) p.push(box(0.3 - i * 0.02, 0.26, 0.42, Math.sin(i * 1.3) * 0.2, 0.16, 0.6 - i * 0.36, i === 2 ? T : c));
  p[2] = team(p[2]);
  p.push(box(0.34, 0.26, 0.4, 0.1, 0.42, 0.95, c, -0.5), box(0.06, 0.06, 0.03, 0.0, 0.56, 1.14, 0xffe04a), box(0.06, 0.06, 0.03, 0.2, 0.56, 1.14, 0xffe04a));
  return p;
}
function fort(): Part[] {
  const stone = 0x9a927f, p: Part[] = [cyl(3.2, 3.8, 5, 0, 2.5, 0, stone, 8), cyl(3.5, 3.5, 0.6, 0, 5.3, 0, 0x8a8270, 8), team(cone(3.0, 2.6, 0, 6.9, 0, T, 8)),
    box(1.2, 1.8, 0.3, 0, 0.9, 3.5, DARKWOOD), cyl(0.07, 0.07, 2.4, 0, 9.2, 0, DARKWOOD, 4), team(box(0.06, 0.8, 1.3, 0, 9.9, 0.7, T))];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; p.push(box(0.9, 0.7, 0.7, Math.cos(a) * 3.3, 5.9, Math.sin(a) * 3.3, stone, 0, 0, -a)); }
  return p;
}

const BODIES: Record<Look['b'], (l: Look) => Part[]> = { man, rider, beast, bird, blob, cart, bot, drake, tree, ghost, spider, ball: ballBody, ufo, tank, snake };

/** The model for a unit: +z is forwards, feet on y = 0. */
export function unitGeo(d: UnitDef): THREE.BufferGeometry {
  const parts = d.id === 'base' ? fort() : BODIES[d.look.b](d.look);
  const s = d.id === 'base' ? 1 : d.look.s ?? 1;
  // a team-coloured disc underfoot, so sides read at a glance from above
  if (!d.fly && d.id !== 'base') parts.push(team(cyl(d.r / s, d.r / s, 0.04, 0, 0.03, 0, T, 10)));
  const c = new THREE.Color();
  const list = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    g.deleteAttribute('uv');
    c.setHex(p.color);
    const n = g.attributes.position.count, cols = new Float32Array(n * 3), tm = new Float32Array(n).fill(p.team ? 1 : 0);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('aTeam', new THREE.BufferAttribute(tm, 1));
    return g;
  });
  const out = mergeGeometries(list)!;
  out.scale(s, s, s);
  out.computeVertexNormals();
  return out;
}

/** One material for every unit: vertex colours, with the instance colour applied only where aTeam is set. */
export function unitMaterial(): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTeam;')
      .replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\nvColor *= mix(vec3(1.0), instanceColor.xyz, aTeam);\n#endif');
  };
  return m;
}

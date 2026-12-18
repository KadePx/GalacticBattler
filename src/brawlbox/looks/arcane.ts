// Brawlbox looks: Arcane. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import * as THREE from 'three';
import { ball, box, cone, cyl, place, team, T, BLACK, DARKWOOD, IRON, SKIN, STEEL, WOOD, type ModelSet, type Part } from '../parts';

type P3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0), HALF = Math.PI / 2;
const FIRE = 0xff7a1a, FIRE2 = 0xffd04a, ICE = 0xbfeaff, ICE2 = 0x7fc4e8, WATER = 0x35b6c8, FOAM = 0xe6fbff, ROCK = 0x7d756a, ROCK2 = 0x5e574e, ARC = 0xb07ae0, GLOW = 0xf0d0ff,
  CREAM = 0xf2ecd8, WHITE = 0xf4f1ea, BOLT = 0xfff6b0, BONE = 0xe8e2d0, MOSS = 0x6f8a4a, GOO = 0x9be04a, NIGHT = 0x2a2a4a, BRASS = 0xb8a05a;

/** A rod from a to b, r0 thick at a and r1 at b. */
function rod(a: P3, b: P3, r0: number, color: number, r1 = r0, seg = 5): Part {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return { geo: g, color };
}
/** A flat two-sided sheet through the points (a fan from the first): capes, wings, feathers. */
function fan(pts: P3[], color: number): Part {
  const v: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) v.push(...pts[0], ...pts[i], ...pts[i + 1], ...pts[0], ...pts[i + 1], ...pts[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return { geo: g, color };
}
/** A ring (flat on the ground by default) or part of one. */
const ring = (R: number, t: number, x: number, y: number, z: number, color: number, rx = HALF, rz = 0, arc = Math.PI * 2, ry = 0): Part =>
  ({ geo: place(new THREE.TorusGeometry(R, t, 4, 10, arc), x, y, z, rx, rz, ry), color });
/** A box that tapers: wTop wide at the top, wBot at the bottom, d deep at its widest. */
function taper(wTop: number, wBot: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, rz = 0): Part {
  const g = new THREE.CylinderGeometry(wTop / Math.SQRT2, wBot / Math.SQRT2, h, 4);
  g.rotateY(Math.PI / 4); g.scale(1, 1, d / Math.max(wTop, wBot));
  return { geo: place(g, x, y, z, rx, rz), color };
}
/** The top half of a ball. */
const dome = (r: number, x: number, y: number, z: number, color: number, sy = 1, rx = 0): Part => {
  const g = new THREE.SphereGeometry(r, 8, 3, 0, Math.PI * 2, 0, HALF); g.scale(1, sy, 1);
  return { geo: place(g, x, y, z, rx), color };
};
const sides = (f: (s: number) => Part[]): Part[] => [...f(-1), ...f(1)];
const eyes = (y: number, z: number, c = BLACK, dx = 0.1, s = 0.07): Part[] => [box(s, s, 0.03, -dx, y, z, c), box(s, s, 0.03, dx, y, z, c)];
/** A flame: an orange cone with a yellow heart poking out of the top. */
const flame = (x: number, y: number, z: number, r: number, h: number): Part[] => [cone(r, h, x, y + h / 2, z, FIRE, 5), cone(r * 0.55, h * 1.15, x, y + h * 0.62, z, FIRE2, 4)];
/** A crystal: two cones base to base. */
const gem = (x: number, y: number, z: number, r: number, h: number, c: number): Part[] => [cone(r, h * 0.7, x, y + h * 0.35, z, c, 4), cone(r, h * 0.3, x, y - h * 0.15, z, c, 4, Math.PI)];
/** A robed mage from the neck down: team robe, arms, a head. 6 parts. */
const robe = (c2: number, skin = SKIN): Part[] => [
  team(taper(0.52, 1.0, 1.4, 0.8, 0, 0.7, 0, T)), box(0.8, 0.14, 0.5, 0, 1.36, 0, c2),
  box(0.2, 0.6, 0.22, -0.46, 1.1, 0.12, c2, -0.5), box(0.2, 0.6, 0.22, 0.46, 1.1, 0.12, c2, -0.5),
  box(0.42, 0.42, 0.42, 0, 1.66, 0, skin), box(0.3, 0.06, 0.03, 0, 1.7, 0.22, BLACK),
];
/** A horse built a little large: 11 parts. Legs tucked for fliers. */
const steed = (c: number, hoof: number, tucked = false): Part[] => [
  box(0.7, 0.72, 1.7, 0, 1.2, 0, c), box(0.38, 0.86, 0.46, 0, 1.78, 0.95, c, 0.5), box(0.32, 0.36, 0.72, 0, 2.2, 1.36, c, 0.3), ...eyes(2.3, 1.2, BLACK, 0.17).map((q) => { q.geo.scale(1, 1, 3); q.geo.translate(0, 0, -2.3); return q; }),
  ...[[-0.24, 0.62], [0.24, 0.62], [-0.24, -0.62], [0.24, -0.62]].flatMap(([x, z]) => tucked
    ? [box(0.18, 0.6, 0.2, x, 0.72, z + 0.16, c, z > 0 ? -0.9 : 0.9), box(0.2, 0.14, 0.22, x, 0.5, z + (z > 0 ? 0.45 : -0.1), hoof)]
    : [box(0.18, 0.86, 0.2, x, 0.43, z, c), box(0.22, 0.14, 0.24, x, 0.07, z, hoof)]),
];

export const MODELS: ModelSet = {
  // a small student under a huge floppy team hat, nose in a book
  apprentice: () => [
    taper(0.4, 0.8, 1.0, 0.6, 0, 0.5, 0, 0xb9b3d6), team(box(0.52, 0.14, 0.46, 0, 0.98, 0, T)), team(box(0.14, 0.6, 0.06, 0.14, 0.7, -0.3, T)),
    box(0.4, 0.4, 0.4, 0, 1.24, 0, SKIN), ...eyes(1.26, 0.21),
    team(cyl(0.66, 0.66, 0.07, 0, 1.46, 0, T, 8)), team(cone(0.36, 0.8, 0, 1.86, -0.06, T, 6, -0.25)), team(cone(0.17, 0.6, 0, 2.2, -0.42, T, 5, -1.3)), ball(0.09, 0, 2.12, -0.74, BOLT),
    box(0.16, 0.5, 0.16, -0.36, 0.8, 0.14, 0xb9b3d6, -0.7), box(0.16, 0.5, 0.16, 0.36, 0.8, 0.14, 0xb9b3d6, -0.7),
    box(0.34, 0.05, 0.44, -0.17, 0.86, 0.52, CREAM, 0, 0.3), box(0.34, 0.05, 0.44, 0.15, 0.86, 0.52, CREAM, 0, -0.3), box(0.7, 0.04, 0.48, 0, 0.78, 0.52, 0x6a3a2a),
    rod([0.4, 0.9, 0.4], [0.6, 1.5, 0.7], 0.03, DARKWOOD), ball(0.11, 0.62, 1.56, 0.72, BOLT),
  ],
  // hair of fire, burning shoulders, a brazier on a pole
  firemage: () => [
    ...robe(0x3a2a2a, 0xd8a070), ...[-0.36, -0.12, 0.12, 0.36].flatMap((x) => [cone(0.13, 0.44, x, 0.24, 0.4 - Math.abs(x) * 0.2, FIRE, 4), cone(0.13, 0.44, x, 0.24, -0.4 + Math.abs(x) * 0.2, FIRE, 4)]),
    ...flame(0, 1.82, -0.04, 0.24, 0.8), cone(0.14, 0.5, -0.18, 2.06, -0.1, FIRE, 4, 0, 0.4), cone(0.14, 0.5, 0.18, 2.06, -0.1, FIRE, 4, 0, -0.4),
    ...sides((s) => [cone(0.17, 0.5, s * 0.46, 1.66, 0, FIRE, 4, 0, -s * 0.3)]),
    cyl(0.045, 0.045, 2.6, 0.62, 1.3, 0.36, IRON, 5), cyl(0.36, 0.16, 0.3, 0.62, 2.7, 0.36, IRON, 7), ...flame(0.62, 2.8, 0.36, 0.32, 1.0),
    ball(0.2, -0.56, 1.1, 0.5, FIRE2), cone(0.16, 0.5, -0.56, 1.44, 0.5, FIRE, 4),
  ],
  // a crown of ice, a fur collar, shards of ice thrusting up around the feet
  icemage: () => [
    ...robe(ICE2, 0xcfe6f2), ball(0.5, 0, 1.44, 0, 0xf4f8ff, 0.4), box(0.3, 0.3, 0.06, 0, 1.4, 0.24, 0xf4f8ff, 0, 0.78),
    ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2; return cone(0.09, i % 2 ? 0.44 : 0.7, Math.sin(a) * 0.24, 2.0 + (i % 2 ? 0 : 0.12), Math.cos(a) * 0.24, ICE, 4, Math.cos(a) * 0.3, -Math.sin(a) * 0.3); }),
    cyl(0.045, 0.045, 2.5, 0.62, 1.25, 0.36, 0xdfe9f2, 5), ...gem(0.62, 2.7, 0.36, 0.26, 1.1, ICE), cone(0.12, 0.6, 0.4, 2.7, 0.36, ICE2, 4, 0, 0.7), cone(0.12, 0.6, 0.84, 2.7, 0.36, ICE2, 4, 0, -0.7),
    cone(0.26, 1.3, -0.75, 0.6, 0.3, ICE, 4, 0, 0.3), cone(0.2, 0.9, -0.5, 0.42, 0.75, ICE2, 4, 0.35, 0.1), cone(0.24, 1.1, 0.3, 0.5, -0.75, ICE, 4, -0.35), cone(0.16, 0.7, 0.8, 0.33, -0.4, ICE2, 4, -0.2, -0.3), cone(0.18, 0.8, -0.55, 0.38, -0.6, ICE2, 4, -0.3, 0.25),
  ],
  // a storm cloud overhead, a bolt down to the raised rod
  stormmage: () => {
    const CL = 0x5a6270;
    return [
      ...robe(NIGHT), team(taper(1.0, 0.56, 0.3, 0.6, 0, 1.5, 0, T)), team(cyl(0.6, 0.6, 0.06, 0, 1.92, 0, T, 8)), team(cyl(0.26, 0.3, 0.2, 0, 2.04, 0, T, 7)), cone(0.05, 0.5, 0, 2.36, 0, STEEL, 4),
      rod([0.46, 1.36, 0.1], [0.66, 2.0, 0.3], 0.1, NIGHT), cyl(0.04, 0.04, 2.0, 0.66, 2.1, 0.3, IRON, 5), ball(0.12, 0.66, 3.14, 0.3, BOLT),
      ball(0.62, 0.0, 4.0, 0.1, CL, 0.7), ball(0.56, 0.7, 3.9, 0.3, CL, 0.7), ball(0.5, -0.68, 3.95, 0.0, CL, 0.7), ball(0.44, 0.3, 4.3, -0.3, 0x7a8290, 0.7), ball(0.4, -0.2, 3.8, 0.6, 0x7a8290, 0.7),
      rod([0.5, 3.8, 0.3], [0.9, 3.5, 0.3], 0.06, BOLT), rod([0.9, 3.5, 0.3], [0.5, 3.36, 0.3], 0.06, BOLT), rod([0.5, 3.36, 0.3], [0.66, 3.14, 0.3], 0.06, BOLT, 0.02),
      rod([-0.6, 3.7, 0.3], [-1.0, 3.0, 0.5], 0.06, BOLT), rod([-1.0, 3.0, 0.5], [-0.66, 2.8, 0.5], 0.06, BOLT), rod([-0.66, 2.8, 0.5], [-1.1, 2.0, 0.7], 0.06, BOLT, 0.01),
    ];
  },
  // white robes, a tall team mitre, a sunburst on a pole
  priest: () => [
    taper(0.52, 1.0, 1.4, 0.8, 0, 0.7, 0, CREAM), team(box(0.16, 1.3, 0.05, -0.16, 0.76, 0.36, T, -0.17)), team(box(0.16, 1.3, 0.05, 0.16, 0.76, 0.36, T, -0.17)),
    team(fan([[-0.42, 1.44, -0.24], [0.42, 1.44, -0.24], [0.6, 0.05, -0.7], [-0.6, 0.05, -0.7]], T)), team(taper(0.9, 0.56, 0.24, 0.6, 0, 1.4, 0, T)),
    box(0.2, 0.6, 0.22, -0.46, 1.1, 0.12, CREAM, -0.5), box(0.2, 0.6, 0.22, 0.46, 1.1, 0.12, CREAM, -0.5),
    box(0.42, 0.42, 0.42, 0, 1.66, 0, SKIN), ...eyes(1.7, 0.22), box(0.3, 0.3, 0.1, 0, 1.46, 0.2, WHITE),
    team(taper(0.56, 0.44, 0.5, 0.4, 0, 2.12, 0, T)), team(taper(0.04, 0.56, 0.4, 0.4, 0, 2.56, 0, T)), box(0.08, 0.86, 0.42, 0, 2.3, 0, BOLT),
    ring(0.44, 0.04, 0, 1.9, -0.26, 0xffe9a0, 0),
    cyl(0.045, 0.045, 2.9, 0.64, 1.45, 0.36, WOOD, 5), cyl(0.34, 0.34, 0.08, 0.64, 3.2, 0.36, 0xffe9a0, 8, HALF),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * Math.PI * 2; return cone(0.09, 0.4, 0.64 - Math.sin(a) * 0.54, 3.2 + Math.cos(a) * 0.54, 0.36, 0xffe9a0, 4, 0, a); }),
  ],
  // a rising flame in a team brazier, with arms of fire
  fireelem: () => [
    team(cyl(0.78, 0.5, 0.44, 0, 0.22, 0, T, 8)), cyl(0.82, 0.82, 0.08, 0, 0.46, 0, IRON, 8),
    cone(0.7, 2.6, 0, 1.75, 0, FIRE, 6, 0.08), cone(0.5, 3.0, 0.05, 2.0, 0.12, FIRE2, 5, 0, 0.06), team(ring(0.56, 0.1, 0, 1.2, 0, T)),
    cone(0.3, 1.3, -0.5, 1.5, -0.2, FIRE, 5, 0, 0.45), cone(0.3, 1.5, 0.45, 1.7, -0.25, FIRE, 5, 0, -0.4), cone(0.3, 1.4, 0, 1.6, -0.5, 0xe8501a, 5, -0.45),
    ...sides((s) => [rod([s * 0.4, 2.0, 0], [s * 1.1, 1.7, 0.5], 0.2, FIRE, 0.14), cone(0.2, 0.7, s * 1.2, 1.9, 0.7, FIRE2, 4, 0.6, -s * 0.3), team(ring(0.22, 0.07, s * 0.8, 1.83, 0.28, T, 0, 0, Math.PI * 2, s * 1.0)),
      box(0.16, 0.08, 0.05, s * 0.14, 2.3, 0.3, 0xfffbe0, 0, s * 0.4)]),
    ball(0.08, 0.3, 3.6, 0.1, FIRE2), ball(0.06, -0.25, 3.3, -0.2, FIRE), ball(0.07, 0.1, 3.95, -0.1, FIRE),
  ],
  // a breaking wave: a wall of water curling forward under a white crest
  waterelem: () => {
    const W2 = 0x4cc4d4, WH = 0xffffff;
    return [
      cyl(0.86, 0.96, 0.24, 0, 0.12, 0, WATER, 8), box(1.3, 1.0, 0.8, 0, 0.6, -0.25, WATER), box(1.24, 1.0, 0.66, 0, 1.4, -0.2, WATER, 0.2), box(1.16, 0.95, 0.54, 0, 2.1, 0.1, W2, 0.65), box(1.08, 0.85, 0.44, 0, 2.6, 0.66, W2, 1.25),
      box(1.0, 0.6, 0.36, 0, 2.58, 1.22, WH, 2.1), ball(0.26, -0.4, 2.3, 1.42, WH), ball(0.26, 0.4, 2.3, 1.42, WH), ball(0.22, 0, 2.2, 1.5, WH), ball(0.24, -0.5, 2.95, 0.7, WH), ball(0.24, 0.5, 2.95, 0.7, WH), ball(0.22, 0, 3.0, 0.5, WH),
      team(box(1.4, 0.26, 0.9, 0, 1.0, -0.24, T)), team(fan([[0, 2.7, -0.1], [0, 3.1, -0.9], [0, 2.0, -1.5], [0, 0.9, -1.1], [0, 0.9, -0.6]], T)), team(box(0.3, 0.1, 1.1, 0, 2.45, -0.02, T, -0.9)),
      ...sides((s) => [rod([s * 0.6, 1.7, -0.1], [s * 1.2, 1.3, 0.7], 0.22, WATER, 0.16), ball(0.26, s * 1.24, 1.26, 0.76, WH), team(ring(0.22, 0.07, s * 0.9, 1.5, 0.3, T, 0, 0, Math.PI * 2, s * 0.9)),
        box(0.14, 0.16, 0.05, s * 0.2, 1.75, 0.2, WH), cone(0.16, 0.5, s * 0.75, 0.45, 0.45, WH, 4), fan([[s * 0.62, 0.3, -0.6], [s * 1.0, 1.3, -0.5], [s * 0.6, 2.2, 0.2]], W2)]),
    ];
  },
  // a heap of boulders with fists like millstones and team crystals growing from its back
  earthelem: () => [
    ...sides((s) => [ball(0.6, s * 0.55, 0.55, 0, ROCK2), box(0.7, 0.3, 0.9, s * 0.55, 0.15, 0.1, ROCK), ball(0.72, s * 1.15, 2.75, 0, ROCK2), ball(0.5, s * 1.5, 1.9, 0.2, ROCK), ball(0.72, s * 1.6, 0.85, 0.45, ROCK2),
      ball(0.4, s * 1.1, 3.25, -0.05, MOSS, 0.4)]),
    ball(1.15, 0, 2.0, 0, ROCK, 0.95), ball(0.7, 0, 1.2, 0, ROCK2), box(0.64, 0.5, 0.6, 0, 3.1, 0.35, ROCK2), ...eyes(3.14, 0.66, FIRE2, 0.15, 0.12),
    team(box(0.7, 0.7, 0.1, 0, 2.1, 1.04, T, 0, 0.78)),
    team(cone(0.3, 1.6, 0, 3.4, -0.7, T, 5, -0.4)), team(cone(0.24, 1.2, -0.5, 3.1, -0.75, T, 5, -0.5, 0.3)), team(cone(0.24, 1.3, 0.5, 3.1, -0.75, T, 5, -0.5, -0.3)), team(cone(0.2, 1.0, 0.1, 2.4, -1.15, T, 5, -0.9)), team(cone(0.2, 0.9, -0.3, 2.6, -1.1, T, 5, -0.8, 0.2)),
  ],
  // a little whirlwind, wide at the top, with team bands
  airelem: () => {
    const p: Part[] = [cone(0.2, 0.5, 0, -0.05, 0, 0xcfe8ee, 6, Math.PI)];
    for (let i = 0; i < 5; i++) { const c = cyl(0.3 + i * 0.2, 0.16 + i * 0.2, 0.42, Math.sin(i * 1.6) * 0.1 * i, 0.4 + i * 0.44, Math.cos(i * 1.6) * 0.1 * i, i % 2 ? T : 0xcfe8ee, 8); p.push(i % 2 ? team(c) : c); }
    return [...p, ring(1.25, 0.06, 0.05, 2.5, -0.1, FOAM), ring(0.8, 0.05, -0.1, 1.5, 0.1, FOAM, HALF + 0.2), box(0.14, 0.2, 0.05, -0.24, 2.14, 0.92, NIGHT, 0, 0.3), box(0.14, 0.2, 0.05, 0.3, 2.14, 0.9, NIGHT, 0, -0.3),
      box(0.2, 0.04, 0.12, 1.0, 2.7, 0.4, MOSS, 0.4, 0.5), box(0.16, 0.04, 0.1, -0.8, 1.4, -0.5, MOSS, 0.2, -0.6), ...sides((s) => [cone(0.14, 0.9, s * 1.2, 1.7, 0.3, 0xcfe8ee, 4, 0.5, -s * 1.3)])];
  },
  // six metres of riveted iron: a furnace in its belly, a hammer for a fist, chimneys on its back
  golem: () => {
    const DI = 0x3e4044;
    return [
      ...sides((s) => [box(1.0, 1.8, 1.2, s * 0.8, 0.9, 0, IRON), box(1.2, 0.4, 1.7, s * 0.8, 0.2, 0.15, DI), team(box(1.1, 0.6, 0.2, s * 0.8, 1.3, 0.62, T)),
        team(dome(1.05, s * 2.0, 4.5, 0, T, 0.8)), ...[-0.5, 0, 0.5].map((z) => ball(0.12, s * 2.0, 5.34 - Math.abs(z) * 0.3, z, STEEL)), rod([s * 2.0, 4.5, 0], [s * 2.5, 3.1, 0.3], 0.44, DI), box(0.95, 1.6, 0.95, s * 2.55, 2.4, 0.5, IRON, -0.3),
        cyl(0.28, 0.28, 2.2, s * 0.7, 5.6, -1.2, DI, 7), cyl(0.36, 0.36, 0.2, s * 0.7, 6.7, -1.2, IRON, 7)]),
      box(2.5, 0.6, 1.5, 0, 2.0, 0, DI), cyl(1.75, 1.35, 2.5, 0, 3.5, 0, IRON, 8), cyl(1.8, 1.8, 0.2, 0, 4.7, 0, DI, 8), cyl(1.4, 1.4, 0.16, 0, 2.5, 0, DI, 8),
      box(1.0, 0.8, 0.2, 0, 3.0, 1.36, FIRE), box(0.7, 0.5, 0.22, 0, 3.0, 1.38, FIRE2), ...[-0.3, 0, 0.3].map((x) => box(0.08, 0.86, 0.26, x, 3.0, 1.4, BLACK)),
      team(box(1.9, 0.8, 0.16, 0, 4.1, 1.5, T, -0.16)), team(box(2.0, 1.6, 0.16, 0, 3.6, -1.46, T, 0.16)), ...[-0.8, 0.8].flatMap((x) => [ball(0.1, x, 4.36, 1.6, STEEL), ball(0.1, x, 3.86, 1.52, STEEL)]),
      cyl(0.5, 0.56, 0.7, 0, 5.15, 0.2, IRON, 8), dome(0.5, 0, 5.5, 0.2, DI), box(0.6, 0.12, 0.1, 0, 5.2, 0.72, FIRE), cyl(0.1, 0.1, 0.3, 0, 6.1, 0.2, DI, 5),
      // hammer fist and plain fist
      box(1.5, 1.3, 1.9, 2.6, 1.2, 0.8, DI), box(1.6, 0.3, 2.0, 2.6, 1.2, 0.8, STEEL), team(box(1.0, 0.4, 1.0, 2.55, 2.5, 0.48, T, -0.3)),
      ball(0.8, -2.6, 1.3, 0.8, DI), ...[-0.3, 0, 0.3].map((x) => cone(0.14, 0.4, -2.6 + x, 1.1, 1.6, STEEL, 4, HALF)), team(box(1.0, 0.4, 1.0, -2.55, 2.5, 0.48, T, -0.3)),
      ball(0.4, 0.7, 7.2, -1.3, 0x4a4a50), ball(0.5, 0.8, 7.9, -1.6, 0x5a5a60), ball(0.36, -0.7, 7.1, -1.3, 0x4a4a50), ball(0.44, -0.6, 7.7, -1.7, 0x5a5a60),
    ];
  },
  // side-saddle on a broom, crooked hat, a cat on the bristles and a pot of brew slung beneath
  witch: () => {
    const HAT = 0x3f2a4f, GS = 0x9fc48a;
    return [
      rod([0, 0.5, -1.3], [0, 0.62, 1.7], 0.05, WOOD), cone(0.34, 1.0, 0, 0.48, -1.75, 0xc8a050, 6, HALF), cyl(0.12, 0.12, 0.12, 0, 0.5, -1.3, 0x6a3a2a, 6, HALF),
      team(taper(0.44, 0.84, 0.9, 0.64, 0, 1.0, 0, T)), box(0.16, 0.5, 0.18, -0.16, 0.5, 0.3, BLACK, -0.6), box(0.16, 0.5, 0.18, 0.16, 0.5, 0.3, BLACK, -0.6),
      team(fan([[-0.3, 1.44, -0.16], [0.3, 1.44, -0.16], [0.6, 1.1, -1.4], [0.2, 0.9, -1.9], [0, 1.1, -1.5], [-0.2, 0.9, -1.9], [-0.6, 1.1, -1.4]], T)),
      rod([-0.3, 1.3, 0.1], [-0.1, 0.7, 0.7], 0.07, BLACK), rod([0.3, 1.3, 0.1], [0.1, 0.7, 0.7], 0.07, BLACK),
      box(0.38, 0.4, 0.38, 0, 1.66, 0.04, GS), cone(0.07, 0.36, 0, 1.62, 0.36, GS, 4, HALF + 0.3), ...eyes(1.72, 0.24), box(0.44, 0.5, 0.1, 0, 1.5, -0.2, 0xd0602a),
      cyl(0.66, 0.66, 0.06, 0, 1.88, 0.02, HAT, 8), cone(0.3, 0.8, 0, 2.26, -0.04, HAT, 6, -0.3), cone(0.14, 0.56, 0, 2.6, -0.4, HAT, 5, -1.3), team(cyl(0.31, 0.33, 0.14, 0, 1.98, 0.02, T, 6)),
      ball(0.32, 0, 0.06, 1.1, BLACK), cyl(0.3, 0.3, 0.06, 0, 0.26, 1.1, GOO, 7), rod([0, 0.6, 1.1], [0, 0.3, 1.1], 0.02, IRON), ball(0.1, 0.1, 0.4, 1.1, GOO),
      box(0.2, 0.2, 0.4, 0, 0.72, -1.0, BLACK), box(0.2, 0.2, 0.2, 0, 0.9, -0.8, BLACK), cone(0.05, 0.14, -0.07, 1.06, -0.8, BLACK, 3), cone(0.05, 0.14, 0.07, 1.06, -0.8, BLACK, 3), rod([0, 0.76, -1.2], [0, 1.2, -1.36], 0.03, BLACK), ...eyes(0.92, -0.69, GOO, 0.05, 0.04),
    ];
  },
  // a horned cultist before a standing portal, an imp climbing out, candles round a circle
  summoner: () => {
    const MAR = 0x4a1a2e, POR = 0xd44adf, IMP = 0xd0602a;
    return [
      ...robe(MAR, 0xc8a890), team(ball(0.36, 0, 1.74, -0.06, T)), team(taper(1.0, 0.56, 0.3, 0.6, 0, 1.46, 0, T)),
      ...sides((s) => [ring(0.3, 0.07, s * 0.36, 2.02, -0.05, BONE, 0, 0, Math.PI * 1.2, s * HALF), rod([s * 0.46, 1.36, 0.1], [s * 0.9, 1.9, 0.4], 0.09, MAR), ball(0.1, s * 0.92, 1.96, 0.42, 0xc8a890)]),
      // the portal
      ring(1.3, 0.2, 0, 1.6, -1.5, ROCK, 0), cyl(1.2, 1.2, 0.06, 0, 1.6, -1.5, POR, 10, HALF), cyl(0.7, 0.7, 0.1, 0, 1.6, -1.5, 0x7a1a9a, 8, HALF), cyl(0.3, 0.3, 0.14, 0, 1.6, -1.5, BLACK, 6, HALF),
      box(0.8, 0.4, 0.6, -1.0, 0.2, -1.5, ROCK2), box(0.8, 0.4, 0.6, 1.0, 0.2, -1.5, ROCK2), ...[0, 1, 2, 3, 4].map((i) => { const a = -0.5 + i * 1.05; return cone(0.12, 0.4, Math.cos(a) * 1.5, 1.6 + Math.sin(a) * 1.5, -1.5, POR, 4, 0, a - HALF); }),
      box(0.36, 0.34, 0.3, 0.5, 1.5, -1.3, IMP), cone(0.06, 0.26, 0.36, 1.78, -1.3, BONE, 4, 0, 0.4), cone(0.06, 0.26, 0.64, 1.78, -1.3, BONE, 4, 0, -0.4), rod([0.5, 1.3, -1.3], [0.9, 1.1, -1.0], 0.05, IMP), ...eyes(1.54, -1.14, FIRE2, 0.08, 0.06).map((q) => { q.geo.translate(0.5, 0, 0); return q; }),
      // the circle
      ring(1.25, 0.04, 0, 0.05, 0.1, FIRE), ...[0, 1, 2, 3, 4].flatMap((i) => { const a = (i / 5) * Math.PI * 2, b = ((i + 2) / 5) * Math.PI * 2, x = Math.sin(a) * 1.25, z = Math.cos(a) * 1.25 + 0.1;
        return [rod([x, 0.05, z], [Math.sin(b) * 1.25, 0.05, Math.cos(b) * 1.25 + 0.1], 0.025, FIRE, 0.025, 3), cyl(0.07, 0.08, 0.3, x, 0.15, z, CREAM, 5), cone(0.06, 0.2, x, 0.4, z, FIRE2, 4)]; }),
    ];
  },
  // a knee-high devil: big head, big horns, team wings, a barbed tail and a toasting fork
  imp: () => {
    const IMP = 0xd0602a, IMP2 = 0x9a3a1e;
    return [
      box(0.14, 0.3, 0.16, -0.12, 0.15, 0, IMP2), box(0.14, 0.3, 0.16, 0.12, 0.15, 0, IMP2), box(0.4, 0.4, 0.32, 0, 0.5, 0, IMP), team(box(0.42, 0.16, 0.34, 0, 0.34, 0, T)),
      box(0.5, 0.44, 0.44, 0, 0.94, 0.04, IMP), ...eyes(0.98, 0.27, FIRE2, 0.12, 0.1), box(0.3, 0.06, 0.03, 0, 0.82, 0.27, WHITE),
      ...sides((s) => [cone(0.09, 0.46, s * 0.26, 1.3, 0, BONE, 4, 0, -s * 0.5), cone(0.08, 0.3, s * 0.34, 0.96, 0, IMP2, 3, 0, -s * 1.4), rod([s * 0.2, 0.6, 0.05], [s * 0.42, 0.44, 0.3], 0.05, IMP),
        team(fan([[s * 0.08, 0.66, -0.17], [s * 0.5, 1.4, -0.5], [s * 0.95, 1.1, -0.6], [s * 0.7, 0.8, -0.5], [s * 0.75, 0.5, -0.5], [s * 0.4, 0.5, -0.36]], T))]),
      rod([0, 0.36, -0.16], [0, 0.3, -0.6], 0.04, IMP2), rod([0, 0.3, -0.6], [0, 0.8, -0.85], 0.035, IMP2), cone(0.09, 0.22, 0, 0.92, -0.9, IMP2, 4, -0.4),
      rod([0.42, 0.1, 0.3], [0.42, 1.3, 0.36], 0.025, DARKWOOD), box(0.3, 0.04, 0.04, 0.42, 1.3, 0.36, IRON), ...[-0.14, 0, 0.14].map((k) => cone(0.035, 0.26, 0.42 + k, 1.44, 0.36, IRON, 4)),
    ];
  },
  // three metres of wizard: a hat like a steeple, a beard to the belt, four elements circling
  archmage: () => {
    const orb = (i: number): P3 => { const a = i * HALF + 0.8; return [Math.sin(a) * 1.7, 2.1, Math.cos(a) * 1.7]; };
    const [o1, o2, o3, o4] = [orb(0), orb(1), orb(2), orb(3)];
    return [
      team(taper(0.76, 1.5, 2.1, 1.2, 0, 1.05, 0, T)), taper(1.5, 1.6, 0.22, 1.28, 0, 0.11, 0, ARC), ...[[-0.3, 0.9], [0.25, 1.4], [-0.1, 1.8], [0.4, 0.6]].map(([x, y]) => box(0.12, 0.12, 0.05, x, y, 0.62 - y * 0.16, BOLT, 0, 0.78)),
      team(fan([[-0.7, 2.3, -0.36], [0.7, 2.3, -0.36], [1.3, 0.06, -2.3], [0.45, 0.06, -2.9], [0, 0.06, -2.5], [-0.45, 0.06, -2.9], [-1.3, 0.06, -2.3]], T)),
      taper(1.8, 1.0, 0.44, 1.0, 0, 2.3, 0, ARC), ball(0.26, -0.9, 2.56, 0, GLOW), ball(0.26, 0.9, 2.56, 0, GLOW),
      box(0.5, 0.5, 0.5, 0, 2.78, 0.02, SKIN), ...eyes(2.84, 0.28, BLACK, 0.12), box(0.5, 0.08, 0.06, 0, 2.94, 0.28, WHITE), taper(0.46, 0.08, 1.3, 0.2, 0, 2.0, 0.36, WHITE), box(0.56, 0.3, 0.3, 0, 2.6, 0.2, WHITE),
      team(cyl(0.96, 0.96, 0.08, 0, 3.06, 0, T, 9)), team(cone(0.52, 1.9, 0, 4.0, 0, T, 7)), cyl(0.5, 0.54, 0.2, 0, 3.2, 0, ARC, 7), ball(0.16, 0, 5.0, 0, BOLT), ...[[0.2, 3.6, 0.34], [-0.2, 4.0, 0.24], [0.1, 4.4, 0.12]].map(([x, y, z]) => box(0.1, 0.1, 0.05, x, y, z, BOLT, 0, 0.78)),
      // staff
      rod([0.7, 2.2, 0.1], [1.15, 1.9, 0.5], 0.13, ARC), cyl(0.06, 0.06, 4.2, 1.15, 2.1, 0.55, DARKWOOD, 5), ring(0.44, 0.07, 1.15, 4.5, 0.55, BRASS, 0, Math.PI, Math.PI * 1.3), ball(0.3, 1.15, 4.56, 0.55, GLOW), cone(0.1, 0.4, 1.15, 5.0, 0.55, GLOW, 4),
      rod([-0.7, 2.2, 0.1], [-1.2, 2.6, 0.5], 0.13, ARC), ball(0.12, -1.24, 2.66, 0.54, SKIN),
      // the four elements
      ring(1.7, 0.03, 0, 2.1, 0, GLOW), ball(0.3, ...o1, FIRE), cone(0.22, 0.6, o1[0], o1[1] + 0.4, o1[2], FIRE2, 4), ...gem(...o2, 0.26, 0.8, ICE), ball(0.28, ...o3, BOLT), box(0.08, 0.5, 0.08, o3[0], o3[1] + 0.4, o3[2], BOLT, 0, 0.5), ball(0.3, ...o4, ARC), ring(0.4, 0.04, ...o4, GLOW),
      ring(1.5, 0.05, 0, 0.06, 0, GLOW),
    ];
  },
  // wide wings layered in flame colours, a crest, and tail feathers three times its length
  phoenix: () => {
    const O = 0xf2702a, R2 = 0xd8401a, p: Part[] = [
      ball(0.72, 0, 0.72, 0, O, 0.88, 1.6), ball(0.5, 0, 0.6, 0.6, FIRE2, 0.9, 1.1), team(box(0.6, 0.12, 1.5, 0, 1.34, -0.1, T)),
      rod([0, 0.95, 0.9], [0, 1.75, 1.7], 0.32, O, 0.22, 6), ball(0.36, 0, 1.86, 1.86, O), cone(0.14, 0.56, 0, 1.8, 2.3, FIRE2, 4, HALF + 0.25), ...eyes(1.94, 2.0, 0xffffff, 0.28, 0.1).map((q) => { q.geo.scale(1, 1, 4); q.geo.translate(0, 0, -6.0); return q; }),
      ...[-0.25, 0, 0.25].map((x) => rod([x * 0.5, 2.1, 1.7], [x * 2, 2.9 - Math.abs(x), 0.9], 0.07, FIRE2, 0.02)), ...[-0.25, 0, 0.25].map((x) => ball(0.12, x * 2, 2.9 - Math.abs(x), 0.9, R2)),
      box(0.1, 0.5, 0.1, -0.25, 0.1, 0.1, FIRE2, 0.8), box(0.1, 0.5, 0.1, 0.25, 0.1, 0.1, FIRE2, 0.8),
    ];
    p.push(...sides((s) => {
      const a: P3 = [s * 0.4, 1.1, 0.7], b: P3 = [s * 2.4, 1.9, 1.1], c: P3 = [s * 2.5, 1.6, -0.6], d: P3 = [s * 0.4, 0.95, -0.8];
      const tips: P3[] = [[s * 5.6, 2.6, 0.4], [s * 5.5, 2.3, -0.7], [s * 4.8, 2.1, -1.5], [s * 3.8, 1.9, -2.0], [s * 2.8, 1.7, -1.9]];
      return [team(fan([a, b, c, d], T)), fan([b, [s * 4.6, 2.4, 0.8], [s * 4.5, 2.1, -0.5], [s * 3.4, 1.8, -1.2], c], O), rod(a, b, 0.14, R2, 0.1), rod(b, tips[0], 0.1, R2, 0.03),
        ...tips.map((t, i) => fan([[s * (4.5 - i * 0.5), 2.25 - i * 0.1, 0.5 - i * 0.45], t, [s * (4.3 - i * 0.55), 2.15 - i * 0.1, -0.1 - i * 0.4]], i % 2 ? FIRE : FIRE2)),
        fan([d, c, [s * 1.6, 1.2, -1.5]], R2)];
    }));
    for (let i = -2; i <= 2; i++) {
      const x = i * 1.5, z = -6.4 + Math.abs(i) * 0.9, y = 0.3 - Math.abs(i) * 0.1, f = fan([[i * 0.2 - 0.22, 0.75, -1.0], [i * 0.2 + 0.22, 0.75, -1.0], [x + 0.6, y, z + 0.9], [x, y, z], [x - 0.6, y, z + 0.9]], i === 0 ? T : i % 2 ? FIRE : R2);
      p.push(i === 0 ? team(f) : f, ball(0.42, x, y, z + 0.5, FIRE2, 0.4));
    }
    return p;
  },

  // ---------------------------------------------------------------- new units
  // a tall crystal needle hanging over broken rock, team rings turning round it
  obelisk: () => {
    const CR = 0xc9a8ff;
    return [
      taper(0.7, 1.15, 3.6, 1.15, 0, 3.1, 0, CR), taper(1.15, 0.1, 0.9, 1.15, 0, 0.85, 0, 0xa888e0), team(taper(0.04, 0.7, 0.9, 0.7, 0, 5.35, 0, T)),
      ...[0, 1, 2, 3].map((i) => box(0.14, 2.6, 0.05, Math.sin(i * HALF) * 0.49, 3.1, Math.cos(i * HALF) * 0.49, GLOW, -0.062, 0, i * HALF)),
      ball(0.3, 0, 4.0, 0.44, 0xff6ad5), team(ring(1.6, 0.1, 0, 3.0, 0, T, HALF + 0.35)), team(ring(1.3, 0.09, 0, 4.0, 0, T, HALF, 0.4)),
      ...[0, 1, 2].flatMap((i) => { const a = i * 2.1 + 0.5; return gem(Math.sin(a) * 1.5, 2.0 + i * 0.9, Math.cos(a) * 1.5, 0.18, 0.7, CR); }),
      ball(0.6, 0.5, 0.25, 0.3, ROCK, 0.6), ball(0.5, -0.6, 0.3, -0.2, ROCK2, 0.6), ball(0.4, 0.1, 0.2, -0.7, ROCK, 0.6), ball(0.3, -0.3, 0.7, 0.7, ROCK2, 0.7), ball(0.26, 0.8, 0.8, -0.4, ROCK, 0.7),
      ring(1.0, 0.04, 0, 0.05, 0, GLOW),
    ];
  },
  // out of a lamp on a tail of smoke: broad shoulders, team turban and vest, a scimitar
  genie: () => {
    const G = 0xa070e0, SM = 0xc9a8f0;
    return [
      ball(0.42, 0, -0.3, 0, BRASS, 0.6, 1.5), cone(0.12, 0.6, 0, -0.2, 0.8, BRASS, 5, HALF - 0.4), ring(0.2, 0.05, 0, -0.25, -0.7, BRASS, 0, 0, Math.PI * 2, HALF), cyl(0.2, 0.3, 0.14, 0, 0.0, 0, BRASS, 6),
      ball(0.26, 0, 0.25, 0, SM), ball(0.42, 0.16, 0.75, 0, SM), ball(0.56, -0.1, 1.35, 0, SM), ball(0.74, 0, 2.0, 0, G), team(cyl(0.9, 0.74, 0.44, 0, 2.5, 0, T, 8)), team(box(0.3, 0.8, 0.1, 0.4, 2.1, 0.72, T, 0, -0.2)),
      taper(2.0, 1.2, 1.4, 1.0, 0, 3.4, 0, G), team(box(0.56, 1.2, 0.12, -0.6, 3.4, 0.46, T)), team(box(0.56, 1.2, 0.12, 0.6, 3.4, 0.46, T)), team(box(1.7, 1.2, 0.12, 0, 3.45, -0.46, T)),
      ...sides((s) => [ball(0.52, s * 1.15, 3.95, 0, G), cyl(0.3, 0.3, 0.3, s * 1.75, 2.95, 0.45, BRASS, 6)]),
      // left fist on hip, right arm up with the blade
      rod([-1.15, 3.95, 0], [-1.8, 3.1, 0.2], 0.34, G, 0.3), rod([-1.8, 3.1, 0.2], [-1.0, 2.6, 0.5], 0.3, G, 0.26), ball(0.34, -0.95, 2.6, 0.5, G),
      rod([1.15, 3.95, 0], [1.8, 3.1, 0.4], 0.34, G, 0.3), rod([1.8, 3.1, 0.4], [1.9, 4.2, 1.0], 0.3, G, 0.26), ball(0.34, 1.9, 4.3, 1.05, G),
      rod([1.9, 4.0, 0.9], [1.9, 4.7, 1.25], 0.07, BRASS), box(0.5, 0.1, 0.14, 1.9, 4.7, 1.25, BRASS, 0.45),
      ...[0, 1, 2, 3].map((i) => box(0.08, 0.8, 0.5 - i * 0.07, 1.9, 5.05 + i * 0.66, 1.42 + i * 0.36 - i * i * 0.08, STEEL, 0.5 - i * 0.22)),
      // head
      box(0.74, 0.74, 0.7, 0, 4.5, 0.06, G), ...eyes(4.58, 0.42, 0xffffff, 0.18, 0.14), cone(0.14, 0.5, 0, 3.96, 0.4, BLACK, 4, Math.PI), box(0.5, 0.06, 0.05, 0, 4.3, 0.42, BLACK),
      ...sides((s) => [cone(0.1, 0.4, s * 0.46, 4.56, 0, G, 3, 0, -s * 1.0), ring(0.12, 0.03, s * 0.44, 4.2, 0.06, BRASS, 0)]),
      team(ball(0.62, 0, 5.02, 0, T, 0.7)), team(ball(0.4, 0, 5.4, -0.1, T, 0.7)), ball(0.14, 0, 5.06, 0.56, 0xff6ad5), cone(0.1, 0.9, 0, 5.7, 0.4, WHITE, 4, -0.2),
    ];
  },
  // an open book on the wing: team covers spread, pages fluttering behind
  spellbooks: () => [
    team(box(0.14, 0.12, 0.92, 0, 0.74, 0, T)),
    ...sides((s) => [team(box(0.7, 0.07, 0.9, s * 0.3, 0.55, 0, T, 0, -s * 0.6)), box(0.62, 0.12, 0.82, s * 0.27, 0.46, 0, CREAM, 0, -s * 0.6), box(0.4, 0.02, 0.06, s * 0.3, 0.36, 0.42, 0x6a5a8a, 0, -s * 0.6)]),
    ball(0.13, 0, 0.56, 0.44, GLOW), ball(0.06, 0, 0.56, 0.54, BLACK),
    fan([[-0.05, 0.7, -0.4], [0.05, 0.7, -0.4], [0.16, 0.3, -1.1], [-0.02, 0.36, -1.0]], 0xd44adf),
    box(0.3, 0.02, 0.4, 0.3, 0.2, -0.8, CREAM, 0.4, 0.3), box(0.26, 0.02, 0.36, -0.36, 0.0, -1.3, CREAM, -0.3, -0.4), ball(0.06, 0.2, 0.9, 0.3, BOLT), ball(0.05, -0.3, 0.2, 0.5, BOLT),
  ],
  // a white horse with a long pearl horn and a mane and tail in team colour
  unicorn: () => [
    ...steed(WHITE, 0xe8d49a), cone(0.09, 1.1, 0, 2.86, 1.5, 0xffe9a0, 6, 0.45), ring(0.07, 0.02, 0, 2.6, 1.37, BRASS, HALF + 0.45), ring(0.05, 0.02, 0, 2.9, 1.52, BRASS, HALF + 0.45),
    ...[0, 1, 2, 3, 4].map((i) => team(box(0.16, 0.6 + (i % 2) * 0.14, 0.34, 0.08 - (i % 2) * 0.16, 2.3 - i * 0.2, 1.0 - i * 0.2, T, -0.4))), team(box(0.14, 0.3, 0.2, 0, 2.5, 1.3, T, 0.6)),
    team(fan([[0, 1.5, -0.85], [0.3, 1.5, -1.3], [0.2, 0.3, -1.7], [0, 0.15, -1.5], [-0.2, 0.3, -1.7], [-0.3, 1.5, -1.3]], T)), team(cone(0.26, 1.5, 0, 0.95, -1.36, T, 5, 2.9)),
    team(box(0.36, 0.06, 1.3, 0, 1.58, -0.05, T)), ...[[-0.24, 0.62], [0.24, 0.62], [-0.24, -0.62], [0.24, -0.62]].map(([x, z]) => team(box(0.22, 0.12, 0.24, x, 0.3, z, T))),
  ],
  // a winged white horse, feathers tipped in team colour, a lancer on its back
  pegarider: () => [
    ...steed(CREAM, 0x8a7a50, true), box(0.12, 0.5, 0.5, 0, 2.0, 0.8, WHITE, -0.6), cone(0.16, 1.0, 0, 1.0, -1.2, WHITE, 5, 2.5), team(box(0.76, 0.1, 0.8, 0, 1.6, -0.2, T)),
    ...sides((s) => {
      const a: P3 = [s * 0.36, 1.5, 0.5], b: P3 = [s * 1.9, 2.5, 0.7], c: P3 = [s * 2.1, 2.1, -0.7], d: P3 = [s * 0.36, 1.4, -0.4];
      return [fan([a, b, c, d], WHITE), rod(a, b, 0.09, WHITE), rod(b, [s * 3.5, 2.9, 0.2], 0.07, WHITE, 0.03),
        team(fan([b, [s * 3.5, 2.9, 0.2], [s * 3.7, 2.6, -0.6], [s * 3.2, 2.3, -1.3], [s * 2.6, 2.15, -1.5], c], T)), fan([d, c, [s * 1.4, 1.7, -1.3]], WHITE)];
    }),
    // the rider
    team(box(0.6, 0.7, 0.4, 0, 2.1, -0.15, T)), box(0.2, 0.6, 0.26, -0.42, 1.5, 0, STEEL), box(0.2, 0.6, 0.26, 0.42, 1.5, 0, STEEL), box(0.4, 0.4, 0.4, 0, 2.66, -0.15, STEEL), box(0.3, 0.06, 0.03, 0, 2.68, 0.06, BLACK),
    team(cone(0.14, 0.7, 0, 3.1, -0.3, T, 4, -0.5)), team(fan([[-0.3, 2.4, -0.36], [0.3, 2.4, -0.36], [0.5, 1.9, -1.5], [-0.5, 1.9, -1.5]], T)),
    rod([0.4, 2.2, -0.1], [0.56, 1.9, 0.4], 0.08, STEEL), rod([0.56, 1.6, -1.0], [0.56, 2.4, 3.2], 0.045, WOOD), cone(0.1, 0.5, 0.56, 2.46, 3.4, STEEL, 4, HALF - 0.2), team(fan([[0.56, 2.3, 2.8], [0.56, 2.2, 2.2], [0.56, 1.7, 2.3]], T)),
  ],
  // a crooked wizard's tower striding about on two enormous bird legs
  walktower: () => {
    const LEG = 0xb8763a, ST = 0x9a927f, p: Part[] = [];
    p.push(...sides((s) => {
      const hip: P3 = [s * 1.0, 3.7, 0], knee: P3 = [s * 2.0, 2.1, 1.0], ank: P3 = [s * 1.8, 0.3, -0.2];
      return [rod(hip, knee, 0.5, LEG, 0.36, 6), ball(0.44, ...knee, LEG), rod(knee, ank, 0.34, LEG, 0.26, 6), ball(0.36, ...ank, LEG),
        ...[[-0.7, 1.6], [0, 1.9], [0.7, 1.6], [0, -1.1]].flatMap(([dx, dz]) => [rod(ank, [ank[0] + dx, 0.12, ank[2] + dz], 0.2, LEG, 0.12), cone(0.12, 0.44, ank[0] + dx * 1.14, 0.12, ank[2] + dz * 1.14, BLACK, 4, dz > 0 ? HALF : -HALF)])];
    }));
    p.push(
      cyl(1.8, 1.2, 0.9, 0, 3.7, 0, ROCK2, 8), cyl(1.5, 1.75, 3.7, 0, 6.0, 0, ST, 8), cyl(2.1, 1.6, 0.5, 0, 8.1, 0, ROCK2, 8), cyl(1.75, 1.85, 1.5, 0, 9.1, 0.0, ST, 8),
      team(cone(2.3, 3.0, 0, 11.35, 0, T, 8)), team(cone(0.6, 1.5, 0.3, 13.1, 0, T, 6, 0, -0.5)), ball(0.36, 0.9, 13.7, 0, GLOW), ring(0.5, 0.05, 0.9, 13.7, 0, ARC, HALF + 0.4),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * Math.PI * 2 + 0.39; return box(0.6, 0.5, 0.4, Math.sin(a) * 1.95, 8.55, Math.cos(a) * 1.95, ST, 0, 0, a); }),
      ...[0, 1, 2, 3].map((i) => { const a = i * HALF; return box(0.5, 0.8, 0.12, Math.sin(a) * 1.78, 9.2, Math.cos(a) * 1.78, FIRE2, 0, 0, a); }),
      box(0.5, 0.8, 0.12, 0, 6.6, 1.6, FIRE2), box(0.5, 0.8, 0.12, 0, 6.2, -1.62, FIRE2), box(0.8, 1.3, 0.14, 0, 4.9, 1.7, DARKWOOD), rod([-0.3, 4.3, 1.8], [-0.3, 1.8, 1.9], 0.03, WOOD), rod([0.3, 4.3, 1.8], [0.3, 1.8, 1.9], 0.03, WOOD), ...[0, 1, 2, 3, 4].map((i) => box(0.6, 0.05, 0.05, 0, 2.1 + i * 0.5, 1.88, WOOD)),
      team(box(1.0, 2.2, 0.08, 1.0, 6.7, 1.42, T, 0, 0, 0.6)), team(box(1.0, 2.2, 0.08, -1.0, 6.7, -1.42, T, 0, 0, 0.6)), team(box(1.0, 2.2, 0.08, -1.0, 6.7, 1.42, T, 0, 0, -0.6)), team(box(1.0, 2.2, 0.08, 1.0, 6.7, -1.42, T, 0, 0, -0.6)),
      // side turret and chimney
      cyl(0.6, 0.4, 2.0, 1.9, 6.8, -0.3, ST, 7), team(cone(0.8, 1.3, 1.9, 8.45, -0.3, T, 7)), box(0.3, 0.4, 0.1, 2.46, 7.0, -0.3, FIRE2, 0, 0, HALF),
      box(0.5, 1.6, 0.5, -1.2, 11.0, -0.6, ROCK2), ball(0.4, -1.2, 12.2, -0.7, 0xb0b0b8), ball(0.5, -1.3, 12.9, -1.0, 0xc8c8d0), ball(0.36, -1.1, 13.6, -1.3, 0xd8d8e0),
      box(1.0, 0.16, 1.0, 0, 3.3, 0, MOSS, 0, 0, 0.78),
    );
    return p;
  },
  // one enormous eye under a team shell, small eyes on stalks, tentacles trailing
  floateye: () => {
    const FL = 0x7a4a8a;
    return [
      ball(1.2, 0, 1.3, 0, WHITE), ball(0.64, 0, 1.2, 0.76, 0xd44adf, 1, 0.6), ball(0.3, 0, 1.2, 1.1, BLACK, 1.7, 0.4), team(dome(1.34, 0, 1.3, -0.1, T, 1, -0.35)), ring(1.3, 0.1, 0, 1.36, -0.08, FL, HALF - 0.35),
      box(0.9, 0.2, 0.2, 0, 0.36, 0.86, BLACK, 0.5), ...[-0.3, -0.1, 0.1, 0.3].map((x) => cone(0.07, 0.22, x, 0.42, 0.98, WHITE, 3, 0.5 + Math.PI)),
      ...[0, 1, 2, 3, 4, 5].flatMap((i) => { const a = (i / 6) * Math.PI * 2 + 0.5, x = Math.sin(a), z = Math.cos(a) - 0.3, y = 3.3 + (i % 2) * 0.4;
        return [rod([x * 0.7, 2.3, z * 0.7], [x * 1.3, y, z * 1.3], 0.1, FL, 0.06), ball(0.22, x * 1.3, y + 0.1, z * 1.3, WHITE), ball(0.11, x * 1.3 + 0.0, y + 0.1, z * 1.3 + 0.17, 0xd44adf)]; }),
      ...[0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2; return rod([Math.sin(a) * 0.5, 0.3, Math.cos(a) * 0.5 - 0.1], [Math.sin(a) * 0.8, -1.3 - (i % 2) * 0.5, Math.cos(a) * 0.8 - 0.8], 0.14, FL, 0.03); }),
    ];
  },
  // arms raised to a burning rock the size of a cottage hanging in the sky above
  meteorcaller: () => {
    const MR = 0x4a3a34;
    return [
      ...robe(NIGHT), team(taper(1.0, 0.56, 0.3, 0.6, 0, 1.5, 0, T)), team(ball(0.36, 0, 1.74, -0.06, T)), team(cone(0.22, 0.6, 0, 2.06, -0.26, T, 5, -0.7)),
      ...sides((s) => [rod([s * 0.46, 1.4, 0], [s * 0.7, 2.3, 0.2], 0.09, NIGHT), ball(0.1, s * 0.72, 2.38, 0.22, SKIN)]),
      ...[[-0.2, 0.5], [0.24, 0.8], [0, 1.1]].map(([x, y]) => box(0.1, 0.1, 0.04, x, y, 0.4 - y * 0.1, BOLT, 0, 0.78)),
      cyl(0.04, 0.04, 2.6, -0.8, 1.3, -0.3, BRASS, 5), ring(0.34, 0.035, -0.8, 2.9, -0.3, BRASS, 0), ring(0.34, 0.035, -0.8, 2.9, -0.3, BRASS), ball(0.12, -0.8, 2.9, -0.3, FIRE2),
      ring(0.9, 0.04, 0, 0.05, 0, FIRE),
      // the meteor and its tail
      ball(1.1, 0, 6.2, 0.9, MR), ball(0.6, 0.6, 6.6, 0.5, 0x5e4a40), ball(0.5, -0.7, 5.9, 1.2, 0x5e4a40), ball(0.3, 0.2, 5.4, 1.6, FIRE), ball(0.26, -0.5, 6.6, 1.6, FIRE2), ball(0.24, 0.8, 5.8, 1.5, FIRE),
      cone(1.05, 3.6, 0, 7.9, -0.1, FIRE, 6, -0.55), cone(0.66, 3.0, 0, 7.5, 0.15, FIRE2, 5, -0.55), cone(0.4, 1.6, -0.8, 7.4, 0.0, FIRE, 4, -0.5, 0.3), cone(0.4, 1.8, 0.8, 7.5, 0.0, FIRE, 4, -0.5, -0.3),
      ball(0.2, 0.3, 9.9, -1.4, FIRE2), ball(0.14, -0.3, 10.4, -1.7, FIRE),
    ];
  },
};

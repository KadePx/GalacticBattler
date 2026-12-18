// Brawlbox looks: Undead. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import * as THREE from 'three';
import { ball, box, cone, cyl, place, team, T, BLACK, DARKWOOD, IRON, STEEL, WOOD, type ModelSet, type Part } from '../parts';

type P3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0), HALF = Math.PI / 2;
const BONE = 0xe8e2d0, BONE2 = 0xc4bba0, ROT = 0x7fa06a, ROT2 = 0x9a9a80, SHROUD = 0x3a2c4f, SOUL = 0x8ef5d6, DARK = 0x26232b, PALE = 0xdfe9f2, GUTS = 0xd98a9a, STONE = 0x8c8a86, MOSS = 0x6f8a4a;

/** A rod from a to b, r0 thick at a and r1 at b. */
function rod(a: P3, b: P3, r0: number, color: number, r1 = r0, seg = 5): Part {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return { geo: g, color };
}
/** A flat two-sided sheet through the points (a fan from the first): capes, sails, wing skin. */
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
const sides = (f: (s: number) => Part[]): Part[] => [...f(-1), ...f(1)];
const shift = (ps: Part[], x: number, y: number, z: number): Part[] => { for (const p of ps) p.geo.translate(x, y, z); return ps; };
const grow = (ps: Part[], s: number): Part[] => { for (const p of ps) p.geo.scale(s, s, s); return ps; };

/** A skull, centred on the cranium: 4 parts. */
const skull = (x: number, y: number, z: number, s = 1, eye = BLACK): Part[] => [
  ball(0.27 * s, x, y, z, BONE, 0.95, 1.1), box(0.3 * s, 0.16 * s, 0.3 * s, x, y - 0.24 * s, z + 0.1 * s, BONE2),
  box(0.11 * s, 0.12 * s, 0.06 * s, x - 0.11 * s, y - 0.02 * s, z + 0.27 * s, eye), box(0.11 * s, 0.12 * s, 0.06 * s, x + 0.11 * s, y - 0.02 * s, z + 0.27 * s, eye),
];
/** A rib cage: a dark core with n pale hoops round it, wider at the top. */
function ribs(x: number, y: number, z: number, w: number, h: number, d: number, n: number, core = DARK): Part[] {
  const p = [box(w * 0.62, h, d * 0.62, x, y, z, core)];
  for (let i = 0; i < n; i++) { const k = 0.78 + 0.22 * (i / Math.max(1, n - 1)); p.push(box(w * k, h / (n * 1.9), d * k, x, y - h / 2 + (i + 0.5) * h / n, z, BONE)); }
  return p;
}
/** Bony legs and a pelvis for a man-sized skeleton: 5 parts. */
const boneLegs = (): Part[] => [
  ...sides((s) => [box(0.1, 0.8, 0.1, s * 0.15, 0.42, 0, BONE), box(0.14, 0.08, 0.28, s * 0.15, 0.04, 0.06, BONE)]),
  box(0.46, 0.14, 0.22, 0, 0.86, 0, BONE),
];
function bowArc(R: number, t: number, x: number, y: number, z: number, color: number): Part {
  const g = new THREE.TorusGeometry(R, t, 4, 8, Math.PI); g.rotateZ(-HALF); g.rotateY(-HALF); g.translate(x, y, z);
  return { geo: g, color };
}
/** A small bat, wings out: 5 parts. */
const bat = (x: number, y: number, z: number, s: number, wing: number, isTeam = false): Part[] => {
  const w = (sd: number) => { const f = fan([[sd * 0.08 * s, 0.05 * s, 0.12 * s], [sd * 0.5 * s, 0.3 * s, 0.2 * s], [sd * 0.95 * s, 0.12 * s, 0], [sd * 0.6 * s, 0.02 * s, -0.2 * s], [sd * 0.3 * s, 0.1 * s, -0.12 * s], [sd * 0.08 * s, 0, -0.2 * s]], wing); return isTeam ? team(f) : f; };
  return shift([ball(0.17 * s, 0, 0, 0, DARK, 0.9, 1.4), w(-1), w(1), cone(0.05 * s, 0.16 * s, -0.08 * s, 0.16 * s, 0.14 * s, DARK, 4), cone(0.05 * s, 0.16 * s, 0.08 * s, 0.16 * s, 0.14 * s, DARK, 4)], x, y, z);
};

export const MODELS: ModelSet = {
  // shambling, arms out, brain showing
  zombie: () => [
    box(0.24, 0.7, 0.26, -0.17, 0.35, 0, 0x4a4438), box(0.24, 0.42, 0.26, 0.17, 0.5, 0, 0x4a4438), box(0.1, 0.32, 0.1, 0.17, 0.16, 0, BONE),
    team(box(0.72, 0.74, 0.42, 0, 1.08, 0.1, T, 0.28)), box(0.3, 0.26, 0.06, 0.12, 0.98, 0.34, ROT, 0.28),
    team(box(0.22, 0.22, 0.34, -0.44, 1.34, 0.32, T)), team(box(0.22, 0.22, 0.34, 0.44, 1.28, 0.32, T)),
    box(0.17, 0.17, 0.66, -0.44, 1.34, 0.78, ROT), box(0.17, 0.17, 0.66, 0.44, 1.2, 0.76, ROT, 0.25),
    box(0.44, 0.42, 0.42, 0.05, 1.62, 0.34, ROT, 0, -0.3), ball(0.18, 0.1, 1.88, 0.3, GUTS),
    ball(0.09, -0.06, 1.68, 0.55, 0xf4f4e0), box(0.08, 0.08, 0.04, 0.2, 1.6, 0.55, BLACK), box(0.22, 0.08, 0.04, 0.08, 1.48, 0.55, 0x3a1a1a),
  ],
  // all bone: ribs, a team helm and a round team shield
  skeleton: () => [
    ...boneLegs(), team(box(0.3, 0.44, 0.05, 0, 0.64, 0.13, T)), team(box(0.3, 0.44, 0.05, 0, 0.64, -0.13, T)),
    box(0.1, 0.3, 0.1, 0, 1.0, -0.02, BONE), ...ribs(0, 1.3, 0, 0.66, 0.5, 0.4, 3), box(0.84, 0.1, 0.14, 0, 1.6, 0, BONE),
    rod([0.4, 1.6, 0], [0.5, 1.15, 0.3], 0.05, BONE), rod([-0.4, 1.6, 0], [-0.52, 1.2, 0.25], 0.05, BONE),
    ...skull(0, 1.86, 0.02), team(cyl(0.31, 0.35, 0.14, 0, 2.04, 0, T, 7)), team(cone(0.11, 0.3, 0, 2.24, 0, T, 5)),
    team(cyl(0.46, 0.46, 0.07, -0.56, 1.2, 0.36, T, 8, HALF)), ball(0.12, -0.56, 1.2, 0.42, BONE2),
    box(0.07, 1.1, 0.14, 0.52, 1.6, 0.56, 0x9c9a8c, 0.5), box(0.26, 0.06, 0.08, 0.52, 1.16, 0.32, DARK, 0.5),
  ],
  // hooded, with a bow taller than itself and a quiver
  bonearcher: () => [
    ...boneLegs(), box(0.1, 0.3, 0.1, 0, 1.0, -0.02, BONE), ...ribs(0, 1.28, 0, 0.6, 0.46, 0.36, 3),
    team(taper(0.5, 0.96, 0.34, 0.62, 0, 1.64, -0.02, T)), team(ball(0.36, 0, 1.92, -0.06, T)), team(cone(0.2, 0.56, 0, 2.02, -0.4, T, 4, -1.2)),
    box(0.3, 0.32, 0.14, 0, 1.86, 0.24, BONE), box(0.09, 0.1, 0.05, -0.08, 1.9, 0.32, BLACK), box(0.09, 0.1, 0.05, 0.08, 1.9, 0.32, BLACK), box(0.2, 0.1, 0.12, 0, 1.68, 0.24, BONE2),
    rod([-0.42, 1.52, 0], [-0.3, 1.42, 0.72], 0.05, BONE), rod([0.42, 1.52, 0], [0.05, 1.46, 0.2], 0.05, BONE),
    bowArc(1.15, 0.05, -0.3, 1.42, 0.72, BONE2), box(0.02, 2.3, 0.02, -0.3, 1.42, 0.72, 0x55504a),
    rod([-0.3, 1.42, 0.2], [-0.3, 1.42, 1.9], 0.02, DARKWOOD), cone(0.06, 0.22, -0.3, 1.42, 1.95, STEEL, 4, HALF),
    team(cyl(0.14, 0.11, 0.7, 0.22, 1.3, -0.3, T, 6, 0, -0.4)), box(0.2, 0.16, 0.06, 0.4, 1.7, -0.3, PALE, 0, -0.4),
  ],
  // on all fours, long arms, spines down its back
  ghoul: () => {
    const G = 0x9aa3a8, G2 = 0x6e777c;
    return [
      box(0.62, 0.5, 1.05, 0, 0.92, 0, G, -0.4), team(box(0.66, 0.1, 0.7, 0, 1.2, 0.02, T, -0.4)), team(box(0.5, 0.5, 0.06, 0, 0.5, -0.56, T, 0.3)),
      ...[0, 1, 2, 3].map((i) => cone(0.09, 0.4 - i * 0.04, 0, 1.52 - i * 0.16, 0.34 - i * 0.3, BONE, 4, -0.5)),
      ...sides((s) => [
        rod([s * 0.38, 1.12, 0.4], [s * 0.5, 0.08, 0.86], 0.1, G, 0.07), box(0.2, 0.1, 0.26, s * 0.5, 0.05, 0.94, G2),
        cone(0.04, 0.26, s * 0.44, 0.06, 1.16, BONE, 4, HALF), cone(0.04, 0.26, s * 0.56, 0.06, 1.16, BONE, 4, HALF),
        rod([s * 0.28, 0.72, -0.4], [s * 0.46, 0.46, 0.0], 0.11, G), rod([s * 0.46, 0.46, 0.0], [s * 0.42, 0.04, -0.4], 0.08, G2),
        cone(0.07, 0.3, s * 0.2, 1.48, 0.62, G, 4, -0.5, -s * 0.5), box(0.08, 0.08, 0.05, s * 0.12, 1.24, 1.0, 0xffe04a),
      ]),
      box(0.42, 0.34, 0.5, 0, 1.22, 0.78, G), box(0.36, 0.1, 0.44, 0, 0.96, 0.84, G2, 0.3), box(0.34, 0.07, 0.3, 0, 1.03, 0.9, BONE),
    ];
  },
  // the classic sheet: round head, flared team hem, arms up
  ghost: () => [
    cyl(0.34, 0.6, 1.0, 0, 0.75, 0, PALE, 7), ball(0.44, 0, 1.38, 0, PALE),
    team(cyl(0.6, 0.76, 0.28, 0, 0.14, 0, T, 7)), team(cone(0.3, 0.9, 0, 0.1, -0.7, T, 5, -1.9)),
    ball(0.1, -0.16, 1.44, 0.36, BLACK, 1.5, 0.5), ball(0.1, 0.16, 1.44, 0.36, BLACK, 1.5, 0.5), ball(0.1, 0, 1.16, 0.4, BLACK, 1.6, 0.5),
    ...sides((s) => [rod([s * 0.3, 1.0, 0.1], [s * 0.78, 1.5, 0.3], 0.14, PALE, 0.1), team(cone(0.14, 0.34, s * 0.82, 1.34, 0.32, T, 4, Math.PI))]),
  ],
  // a dark hood with nothing in it but two lights, long claws, a streaming robe
  wraith: () => [
    cone(0.6, 2.6, 0, 0.75, -0.9, SHROUD, 6, -2.0), team(cone(0.84, 0.8, 0, 1.5, 0.1, T, 6)), team(fan([[-0.7, 1.4, -0.1], [0.7, 1.4, -0.1], [1.0, 0.5, -2.2], [0, 0.2, -3.0], [-1.0, 0.5, -2.2]], T)),
    ball(0.42, 0, 2.0, 0.12, SHROUD, 1.1), cone(0.3, 0.7, 0, 2.3, -0.3, SHROUD, 5, -1.0), ball(0.26, 0, 1.96, 0.3, BLACK),
    box(0.09, 0.06, 0.05, -0.1, 2.0, 0.54, SOUL), box(0.09, 0.06, 0.05, 0.1, 2.0, 0.54, SOUL),
    ...sides((s) => [
      rod([s * 0.5, 1.5, 0.1], [s * 0.95, 1.2, 0.9], 0.1, SHROUD, 0.06), rod([s * 0.95, 1.2, 0.9], [s * 0.8, 1.5, 1.6], 0.04, BONE),
      ...[-0.2, 0, 0.2].map((k) => rod([s * 0.8, 1.5, 1.6], [s * 0.8 + k, 1.3 + Math.abs(k), 2.15], 0.035, BONE, 0.01)),
      rod([s * 0.4, 0.5, -1.6], [s * 0.7, -0.1, -3.2], 0.12, SHROUD, 0.02),
    ]),
    rod([0, 0.3, -2.0], [0, -0.3, -3.6], 0.14, SHROUD, 0.02),
  ],
  // ram-skull headdress, skull staff, three skulls circling
  necro: () => [
    team(taper(0.5, 1.1, 1.5, 0.9, 0, 0.75, 0, T)), taper(0.56, 1.0, 1.3, 0.5, 0, 0.75, -0.24, SHROUD), team(taper(1.1, 0.6, 0.3, 0.6, 0, 1.6, 0, T)),
    ...[-0.36, -0.12, 0.12, 0.36].map((x) => cone(0.07, 0.3, x, 1.86, -0.2, BONE, 4)),
    box(0.4, 0.42, 0.4, 0, 1.92, 0, 0xb8c4a8), box(0.5, 0.3, 0.5, 0, 2.2, -0.02, BONE), box(0.3, 0.3, 0.4, 0, 2.02, 0.3, BONE, 0.3),
    box(0.09, 0.09, 0.05, -0.12, 2.2, 0.26, SOUL), box(0.09, 0.09, 0.05, 0.12, 2.2, 0.26, SOUL),
    ...sides((s) => [ring(0.26, 0.08, s * 0.36, 2.3, -0.05, BONE2, 0, 0, Math.PI * 1.4, s * HALF), box(0.2, 0.6, 0.22, s * 0.56, 1.3, 0.1, SHROUD, -0.5)]),
    cyl(0.05, 0.05, 3.0, 0.72, 1.5, 0.4, DARKWOOD, 5), ...skull(0.72, 3.1, 0.4, 1.0, SOUL), cone(0.2, 0.6, 0.72, 3.6, 0.4, SOUL, 5),
    cone(0.06, 0.4, 0.5, 3.3, 0.4, BONE2, 4, 0, 0.7), cone(0.06, 0.4, 0.94, 3.3, 0.4, BONE2, 4, 0, -0.7),
    ball(0.16, -0.6, 1.3, 0.4, SOUL), cone(0.14, 0.44, -0.6, 1.6, 0.4, SOUL, 5),
    ...[0, 1, 2].flatMap((i) => { const a = i * 2.1 + 2.2, x = Math.cos(a) * 1.15, z = Math.sin(a) * 1.15, y = 1.1 + i * 0.5; return [...skull(x, y, z, 0.8, SOUL), cone(0.16, 0.5, x, y + 0.36, z, SOUL, 5)]; }),
    ring(1.15, 0.03, 0, 0.06, 0, SOUL),
  ],
  // a cape held wide like bat wings, tall collar, widow's peak
  vampire: () => [
    box(0.22, 0.8, 0.24, -0.15, 0.4, 0, BLACK), box(0.22, 0.8, 0.24, 0.15, 0.4, 0, BLACK), box(0.6, 0.8, 0.36, 0, 1.2, 0, BLACK),
    box(0.2, 0.5, 0.06, 0, 1.3, 0.19, 0xf2f2f2), box(0.12, 0.12, 0.08, 0, 1.5, 0.2, 0x8a1020),
    box(0.4, 0.44, 0.4, 0, 1.84, 0, 0xe4dcd6), box(0.44, 0.14, 0.44, 0, 2.06, -0.03, BLACK), cone(0.12, 0.2, 0, 1.98, 0.21, BLACK, 3, Math.PI),
    box(0.08, 0.06, 0.04, -0.1, 1.86, 0.21, 0xff4a3a), box(0.08, 0.06, 0.04, 0.1, 1.86, 0.21, 0xff4a3a),
    cone(0.03, 0.12, -0.07, 1.66, 0.2, 0xffffff, 3, Math.PI), cone(0.03, 0.12, 0.07, 1.66, 0.2, 0xffffff, 3, Math.PI),
    team(fan([[0, 2.2, -0.28], [0.5, 2.3, -0.1], [0.34, 1.6, -0.2], [-0.34, 1.6, -0.2], [-0.5, 2.3, -0.1]], T)),
    ...sides((s) => [
      rod([s * 0.34, 1.52, 0], [s * 1.25, 1.75, 0.1], 0.09, BLACK), box(0.14, 0.14, 0.14, s * 1.3, 1.76, 0.1, 0xe4dcd6),
      team(fan([[s * 0.2, 1.6, -0.2], [s * 1.3, 1.8, 0.05], [s * 1.45, 1.0, -0.1], [s * 1.05, 0.5, -0.3], [s * 0.75, 0.75, -0.35], [s * 0.45, 0.2, -0.45], [0, 0.4, -0.5]], T)),
    ]),
    team(fan([[0, 1.6, -0.22], [0.5, 1.5, -0.22], [0.45, 0.2, -0.46], [-0.45, 0.2, -0.46], [-0.5, 1.5, -0.22]], T)),
  ],
  // stiff and banded, with a striped team headcloth and trailing wraps
  mummy: () => {
    const L1 = 0xd6cba6, L2 = 0xa89c78, p: Part[] = [];
    for (let i = 0; i < 4; i++) p.push(box(0.26, 0.2, 0.28, -0.16, 0.1 + i * 0.2, 0, i % 2 ? L2 : L1), box(0.26, 0.2, 0.28, 0.16, 0.1 + i * 0.2, 0, i % 2 ? L1 : L2));
    for (let i = 0; i < 4; i++) p.push(box(0.72 - (i % 2) * 0.04, 0.2, 0.42, 0, 0.9 + i * 0.2, 0, i % 2 ? L2 : L1));
    return [
      ...p, team(box(0.4, 0.5, 0.06, 0, 0.62, 0.17, T)),
      box(0.42, 0.42, 0.42, 0, 1.86, 0, L1), box(0.44, 0.1, 0.44, 0, 1.78, 0, L2), box(0.3, 0.08, 0.04, 0, 1.92, 0.22, BLACK), box(0.08, 0.06, 0.05, -0.08, 1.92, 0.23, 0xffe04a), box(0.08, 0.06, 0.05, 0.08, 1.92, 0.23, 0xffe04a),
      team(taper(0.56, 0.5, 0.3, 0.56, 0, 2.06, -0.02, T)), ...sides((s) => [team(taper(0.14, 0.34, 0.74, 0.3, s * 0.38, 1.66, -0.04, T, 0, s * 0.18))]), team(box(0.5, 0.7, 0.08, 0, 1.6, -0.26, T)),
      cone(0.06, 0.24, 0, 2.2, 0.26, 0x3fb0a0, 4, 0.6), team(box(0.8, 0.12, 0.46, 0, 1.62, 0.02, T)),
      box(0.2, 0.2, 0.9, -0.46, 1.42, 0.45, L1), box(0.22, 0.1, 0.22, -0.46, 1.42, 0.5, L2), box(0.2, 0.22, 0.22, -0.46, 1.42, 0.98, L2),
      box(0.2, 0.7, 0.22, 0.46, 1.2, 0.04, L1), box(0.22, 0.1, 0.24, 0.46, 1.2, 0.04, L2),
      fan([[0.5, 0.9, 0.0], [0.56, 0.9, 0.1], [0.75, 0.15, -0.5], [0.6, 0.1, -0.6]], L1), fan([[-0.46, 1.34, 0.9], [-0.46, 1.34, 0.7], [-0.6, 0.5, 0.5]], L1),
    ];
  },
  // black armour on a skeleton horse, great horns, a rune blade and a team cape
  deathknight: () => {
    const AR = 0x2e2e36;
    return [
      box(0.2, 0.2, 1.8, 0, 1.62, 0, BONE), box(0.44, 0.6, 1.0, 0, 1.24, 0.15, DARK),
      ...[-0.25, 0.05, 0.35, 0.65].map((z) => box(0.66, 0.74, 0.1, 0, 1.26, z, BONE)),
      box(0.5, 0.3, 0.3, 0, 1.5, -0.8, BONE), team(box(0.74, 0.6, 0.62, 0, 1.4, -0.62, T)), team(box(0.7, 0.5, 0.1, 0, 1.3, 0.92, T)),
      ...[[-0.24, 0.72], [0.24, 0.72], [-0.24, -0.8], [0.24, -0.8]].flatMap(([x, z]) => [rod([x, 1.4, z], [x, 0.12, z + 0.08], 0.08, BONE, 0.06), box(0.2, 0.14, 0.24, x, 0.07, z + 0.1, BLACK)]),
      rod([0, 1.6, 0.85], [0, 2.4, 1.45], 0.13, BONE), team(box(0.08, 0.5, 0.7, 0, 2.2, 1.05, T, -0.65)),
      box(0.32, 0.36, 0.78, 0, 2.36, 1.78, BONE, 0.5), box(0.24, 0.1, 0.5, 0, 2.08, 1.74, BONE2, 0.7),
      box(0.36, 0.1, 0.06, 0, 2.5, 1.62, SOUL, 0.5), rod([0, 1.6, -0.95], [0, 0.9, -1.4], 0.07, BONE, 0.02),
      // the knight
      box(0.72, 0.8, 0.5, 0, 2.42, -0.1, AR), box(0.22, 0.7, 0.3, -0.44, 1.7, 0.05, AR), box(0.22, 0.7, 0.3, 0.44, 1.7, 0.05, AR),
      ...sides((s) => [box(0.44, 0.3, 0.5, s * 0.52, 2.84, -0.1, IRON), cone(0.1, 0.44, s * 0.62, 3.14, -0.1, IRON, 4, 0, -s * 0.4), rod([s * 0.24, 3.3, -0.1], [s * 0.66, 3.5, -0.1], 0.08, BONE2), rod([s * 0.66, 3.5, -0.1], [s * 0.74, 4.0, 0], 0.07, BONE2, 0.01)]),
      box(0.46, 0.5, 0.46, 0, 3.14, -0.08, AR), box(0.34, 0.08, 0.05, 0, 3.18, 0.16, SOUL),
      team(fan([[-0.42, 2.82, -0.36], [0.42, 2.82, -0.36], [0.8, 1.5, -1.5], [0.3, 1.3, -1.9], [0, 1.5, -1.6], [-0.3, 1.3, -1.9], [-0.8, 1.5, -1.5]], T)),
      rod([0.5, 2.7, 0], [0.74, 2.1, 0.5], 0.1, AR), box(0.4, 0.08, 0.1, 0.74, 2.3, 0.6, IRON), box(0.2, 2.4, 0.07, 0.74, 3.5, 0.6, 0x484852), box(0.07, 2.2, 0.09, 0.74, 3.5, 0.6, SOUL),
      rod([-0.5, 2.7, 0], [-0.5, 2.1, 0.5], 0.1, AR),
    ];
  },
  // a screaming spirit: streaming hair, gaping mouth, rings of sound in front
  banshee: () => {
    const H = 0x9fd6c6, SK = 0xd8efe8;
    return [
      team(cone(0.56, 2.4, 0, 0.6, -0.8, T, 6, -2.0)), team(taper(0.4, 0.7, 0.7, 0.5, 0, 1.25, 0.1, T, 0.4)),
      ball(0.34, 0, 1.9, 0.38, SK), ball(0.16, 0, 1.76, 0.64, BLACK, 1.5, 0.6), box(0.09, 0.05, 0.05, -0.13, 1.98, 0.66, BLACK, 0, 0.4), box(0.09, 0.05, 0.05, 0.13, 1.98, 0.66, BLACK, 0, -0.4),
      ...[-0.34, -0.17, 0, 0.17, 0.34].map((x, i) => rod([x * 0.8, 2.12, 0.3], [x * 2.6, 2.0 + (i % 2) * 0.4, -2.0 - (i % 2) * 0.5], 0.2, H, 0.03)),
      ...sides((s) => [rod([s * 0.34, 1.5, 0.2], [s * 0.9, 1.4, 0.9], 0.08, SK, 0.05), rod([s * 0.9, 1.4, 0.9], [s * 0.7, 1.9, 1.3], 0.05, SK, 0.03), fan([[s * 0.36, 1.5, 0.2], [s * 0.9, 1.4, 0.9], [s * 0.7, 0.6, 0.2]], H)]),
      ring(0.4, 0.05, 0, 1.76, 1.2, 0xeafff8, 0), ring(0.7, 0.06, 0, 1.76, 1.8, 0xeafff8, 0), ring(1.05, 0.07, 0, 1.76, 2.5, 0xeafff8, 0),
    ];
  },
  // a stitched hulk five metres tall: cleaver, meat hook on a chain, a third arm, guts showing
  abomination: () => {
    const A = 0x8fa77a, B = 0xb49a8c, C = 0x6f8468, ST = 0x2a2420;
    const p: Part[] = [
      box(0.95, 1.5, 1.05, -0.75, 0.75, 0, C), box(0.95, 1.5, 1.05, 0.75, 0.75, 0, B), box(1.05, 0.3, 1.3, -0.75, 0.15, 0.15, C), box(1.05, 0.3, 1.3, 0.75, 0.15, 0.15, B),
      team(box(1.5, 1.3, 0.12, 0, 1.2, 0.95, T, -0.1)), team(box(1.5, 1.2, 0.12, 0, 1.2, -0.85, T, 0.1)), box(2.6, 0.24, 1.9, 0, 1.75, 0, 0x4a3520),
      ball(1.6, 0, 2.7, 0.25, A, 0.92, 0.95), box(3.3, 1.3, 1.9, 0, 3.95, -0.05, A, -0.15), ball(1.0, 0.5, 4.6, -0.6, C),
      box(1.0, 1.1, 0.5, -0.75, 2.9, 1.42, B, -0.2), box(0.9, 0.7, 0.4, 0.9, 3.9, 0.85, B, -0.15),
      box(0.09, 2.4, 0.09, -0.2, 2.7, 1.74, ST), ...[0, 1, 2, 3, 4, 5].map((i) => box(0.4, 0.07, 0.09, -0.2, 1.8 + i * 0.4, 1.76 - Math.abs(i - 2.5) * 0.06, ST)),
      ball(0.36, 0.7, 2.1, 1.5, GUTS), ball(0.3, 1.05, 2.4, 1.3, GUTS), ball(0.26, 0.5, 1.75, 1.4, 0xc06a80), rod([0.6, 1.9, 1.6], [0.9, 1.0, 1.7], 0.1, GUTS),
      // head, sunk between the shoulders
      box(0.9, 0.8, 0.9, -0.2, 4.8, 0.7, A, 0, 0.15), box(0.8, 0.3, 0.6, -0.2, 4.36, 0.98, C), ...[-0.5, -0.3, -0.1, 0.1].map((x) => cone(0.07, 0.24, x, 4.6, 1.26, BONE, 4)),
      ball(0.2, -0.45, 4.95, 1.12, 0xf4f4c0), ball(0.09, -0.45, 4.95, 1.28, BLACK), box(0.3, 0.06, 0.06, 0.1, 4.9, 1.16, ST), box(0.06, 0.2, 0.06, 0.02, 4.9, 1.16, ST), box(0.06, 0.2, 0.06, 0.18, 4.9, 1.16, ST),
      box(0.6, 0.12, 0.7, -0.05, 5.24, 0.62, IRON, 0, 0.15), cyl(0.07, 0.07, 0.4, -0.75, 4.5, 0.6, IRON, 5, 0, HALF), cyl(0.07, 0.07, 0.4, 0.38, 4.6, 0.6, IRON, 5, 0, HALF),
      // team shoulder plates and straps
      team(box(1.5, 0.4, 1.9, -1.55, 4.72, -0.05, T, 0, 0.25)), team(box(1.3, 0.4, 1.9, 1.6, 4.66, -0.05, T, 0, -0.25)), ...[-0.6, 0, 0.6].map((z) => cone(0.16, 0.6, -1.7, 5.2, z - 0.05, IRON, 4, 0, 0.25)),
      team(box(0.4, 0.14, 2.4, -0.5, 4.7, -0.5, T, 0.3, 0, 0.6)),
      // right arm and cleaver
      rod([1.7, 4.2, 0], [2.4, 2.7, 0.4], 0.56, A, 0.48), rod([2.4, 2.7, 0.4], [2.35, 1.6, 1.5], 0.5, B, 0.44), ball(0.6, 2.35, 1.5, 1.6, A),
      box(0.4, 0.09, 0.09, 2.4, 2.72, 0.9, ST, 0, 0, 0.2), box(0.4, 0.09, 0.09, 2.4, 2.6, 0.5, ST),
      rod([2.35, 1.2, 1.4], [2.35, 2.5, 2.1], 0.11, DARKWOOD), box(0.14, 1.7, 2.5, 2.35, 3.5, 2.75, STEEL, -0.5), box(0.16, 0.3, 2.5, 2.35, 2.86, 3.14, 0x7a2030, -0.5), cyl(0.2, 0.2, 0.18, 2.35, 4.0, 3.5, DARK, 6, 0, HALF),
      // left arm, chain and hook
      rod([-1.7, 4.2, 0], [-2.5, 2.9, 0.3], 0.5, C, 0.42), rod([-2.5, 2.9, 0.3], [-2.5, 2.0, 1.2], 0.42, A, 0.36), ball(0.5, -2.5, 1.9, 1.3, C),
      ...[0, 1, 2, 3].map((i) => ring(0.16, 0.05, -2.5, 1.35 - i * 0.24, 1.4 + i * 0.12, IRON, i % 2 ? 0 : HALF, 0, Math.PI * 2, i % 2 ? HALF : 0)),
      rod([-2.5, 0.6, 1.76], [-2.5, 0.1, 1.84], 0.07, IRON), ring(0.42, 0.08, -2.5, 0.2, 2.26, STEEL, 0, 0, Math.PI * 1.25, HALF),
      // the spare arm
      rod([1.0, 4.9, -0.8], [1.7, 5.7, -1.2], 0.18, B, 0.14), rod([1.7, 5.7, -1.2], [1.5, 6.4, -0.8], 0.14, B, 0.1), ball(0.2, 1.5, 6.5, -0.76, B),
    ];
    return p;
  },
  // a crowned skeleton king in open robes, frost staff, shards circling the crown
  lich: () => {
    const ROBE = 0x2c3f5f, ICE = 0x9fe0ff;
    return [
      team(taper(0.7, 1.3, 1.7, 1.1, 0, 0.85, 0, T)), taper(0.3, 0.5, 1.6, 0.1, 0, 0.9, 0.5, ROBE), ...[-0.5, -0.17, 0.17, 0.5].map((x) => cone(0.16, 0.4, x, 0.2, 0.3, ROBE, 4, Math.PI)),
      ...ribs(0, 2.05, 0.05, 0.8, 0.6, 0.5, 3), ball(0.16, 0, 2.05, 0.1, ICE),
      team(fan([[-0.6, 2.5, -0.3], [0.6, 2.5, -0.3], [0.9, 0.1, -1.0], [0, 0.3, -1.3], [-0.9, 0.1, -1.0]], T)),
      ...sides((s) => [team(taper(0.9, 0.5, 0.36, 0.8, s * 0.62, 2.52, 0, T, 0, -s * 0.35)), cone(0.1, 0.5, s * 0.98, 2.92, 0, ICE, 4, 0, -s * 0.5), box(0.3, 0.8, 0.34, s * 0.72, 1.95, 0.1, ROBE, -0.4)]),
      ...skull(0, 2.92, 0.05, 1.25, ICE), cyl(0.36, 0.32, 0.2, 0, 3.24, 0.03, 0xb8a05a, 7), ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2; return cone(0.07, i % 2 ? 0.4 : 0.7, Math.sin(a) * 0.32, 3.5 + (i % 2 ? 0 : 0.12), Math.cos(a) * 0.32 + 0.03, 0xb8a05a, 4); }),
      ...[0, 1, 2, 3].map((i) => { const a = i * 1.57 + 0.6; return cone(0.1, 0.4, Math.cos(a) * 0.8, 3.7, Math.sin(a) * 0.8, ICE, 4, 0.5, 0.4); }),
      rod([0.8, 1.7, 0.4], [0.95, 2.0, 0.7], 0.05, BONE), cyl(0.05, 0.06, 3.6, 0.95, 1.8, 0.7, BONE2, 5),
      cone(0.24, 0.9, 0.95, 4.1, 0.7, ICE, 4), cone(0.24, 0.4, 0.95, 3.45, 0.7, ICE, 4, Math.PI), cone(0.1, 0.5, 0.7, 3.8, 0.7, ICE, 4, 0, 0.6), cone(0.1, 0.5, 1.2, 3.8, 0.7, ICE, 4, 0, -0.6),
      rod([-0.8, 1.7, 0.4], [-0.9, 1.9, 0.8], 0.05, BONE), box(0.3, 0.4, 0.3, -0.9, 2.3, 0.85, 0x4a2a6a), ball(0.12, -0.9, 2.3, 1.0, ICE), ring(0.3, 0.03, -0.9, 2.3, 0.85, ICE),
    ];
  },
  // a real skeletal dragon: spine, rib cage with a soul fire inside, bone wings with torn team skin
  bonedragon: () => {
    const FIRE = 0x8fd8ff, p: Part[] = [];
    // spine and ribs
    for (let i = 0; i < 6; i++) { const z = -1.6 + i * 0.64; p.push(box(0.46, 0.4, 0.5, 0, 1.6, z, BONE), cone(0.12, 0.6, 0, 2.05, z, BONE2, 4, -0.3)); }
    for (let i = 0; i < 5; i++) { const z = -1.2 + i * 0.6, w = 1.05 - Math.abs(i - 2) * 0.1; p.push(...sides((s) => [rod([0, 1.6, z], [s * w, 1.0, z], 0.09, BONE), rod([s * w, 1.0, z], [s * w * 0.5, 0.05, z], 0.09, BONE, 0.04)])); }
    p.push(ball(0.62, 0, 0.85, 0, FIRE, 0.8, 1.9), box(0.3, 0.16, 2.6, 0, 0.05, 0, BONE2), box(1.2, 0.5, 0.6, 0, 1.5, 1.9, BONE), box(1.0, 0.5, 0.6, 0, 1.5, -1.9, BONE));
    // neck and skull
    for (let i = 0; i < 5; i++) p.push(box(0.44 - i * 0.02, 0.44, 0.5, 0, 1.9 + i * 0.5, 2.3 + i * 0.52, BONE, -0.75), cone(0.09, 0.4, 0, 2.2 + i * 0.5, 2.1 + i * 0.52, BONE2, 4, -0.75));
    const hy = 4.3, hz = 5.0;
    p.push(box(0.95, 0.7, 1.0, 0, hy, hz, BONE), taper(0.5, 0.8, 1.3, 0.5, 0, hy - 0.06, hz + 1.1, BONE, HALF), box(0.6, 0.16, 1.9, 0, hy - 0.62, hz + 0.75, BONE2, 0.28),
      box(0.2, 0.2, 0.1, -0.3, hy + 0.1, hz + 0.5, FIRE), box(0.2, 0.2, 0.1, 0.3, hy + 0.1, hz + 0.5, FIRE), ball(0.3, 0, hy - 0.2, hz + 0.3, FIRE),
      ...sides((s) => [rod([s * 0.34, hy + 0.3, hz - 0.3], [s * 0.7, hy + 1.0, hz - 1.3], 0.14, BONE2, 0.03), rod([s * 0.42, hy, hz - 0.4], [s * 0.95, hy + 0.2, hz - 1.0], 0.1, BONE2, 0.02),
        ...[0, 1, 2].flatMap((i) => [cone(0.07, 0.3, s * 0.2, hy - 0.42, hz + 0.9 + i * 0.36, BONE, 4, Math.PI), cone(0.07, 0.28, s * 0.22, hy - 0.5 - i * 0.1, hz + 0.9 + i * 0.36, BONE, 4)])]));
    // tail
    for (let i = 0; i < 8; i++) { const k = 1 - i * 0.1; p.push(box(0.4 * k, 0.36 * k, 0.56, Math.sin(i * 0.7) * 0.3, 1.5 - i * 0.12, -2.4 - i * 0.6, BONE)); if (i % 2 === 0) p.push(cone(0.09 * k, 0.46 * k, Math.sin(i * 0.7) * 0.3, 1.86 - i * 0.12, -2.4 - i * 0.6, BONE2, 4, -0.3)); }
    p.push(cone(0.3, 1.0, Math.sin(5.6) * 0.3, 0.5, -7.5, BONE2, 4, -HALF), box(0.9, 0.08, 0.5, Math.sin(5.6) * 0.3, 0.5, -7.2, BONE2));
    // legs
    for (const [x, z] of [[1, 1.7], [-1, 1.7], [1, -1.8], [-1, -1.8]]) p.push(rod([x * 0.6, 1.4, z], [x * 1.2, 0.5, z + 0.3], 0.13, BONE), rod([x * 1.2, 0.5, z + 0.3], [x * 1.1, -0.6, z - 0.2], 0.1, BONE),
      box(0.4, 0.14, 0.5, x * 1.1, -0.66, z, BONE2), cone(0.06, 0.4, x * 1.0, -0.72, z + 0.4, BONE, 4, HALF + 0.4), cone(0.06, 0.4, x * 1.22, -0.72, z + 0.4, BONE, 4, HALF + 0.4));
    // wings
    p.push(...sides((s) => {
      const sh: P3 = [s * 0.5, 1.8, 1.4], el: P3 = [s * 2.6, 3.3, 0.8], wr: P3 = [s * 4.6, 2.7, 1.8];
      const t1: P3 = [s * 7.2, 2.3, 1.0], t2: P3 = [s * 6.4, 1.9, -1.8], t3: P3 = [s * 4.4, 1.7, -3.2], t4: P3 = [s * 2.0, 1.6, -2.8];
      const mid = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      return [rod(sh, el, 0.17, BONE, 0.13), rod(el, wr, 0.13, BONE, 0.1), rod(wr, t1, 0.09, BONE, 0.03), rod(wr, t2, 0.09, BONE, 0.03), rod(wr, t3, 0.09, BONE, 0.03), rod(el, t4, 0.09, BONE, 0.03),
        cone(0.1, 0.6, wr[0], wr[1] + 0.2, wr[2] + 0.3, BONE2, 4, 0.9),
        team(fan([wr, mid(wr, t1, 0.85), mid(wr, t2, 0.7)], T)), team(fan([wr, mid(wr, t2, 0.9), mid(wr, t3, 0.72)], T)), team(fan([el, wr, mid(wr, t3, 0.8), mid(el, t4, 0.75)], T)), team(fan([sh, el, mid(el, t4, 0.6), [s * 0.5, 1.6, -0.8]], T))];
    }));
    return p;
  },

  // ---------------------------------------------------------------- new units
  // a horned skeleton eight metres tall with a thighbone club and a team war banner on its back
  bonegiant: () => {
    const p: Part[] = [
      ...sides((s) => [rod([s * 0.8, 3.3, 0], [s * 0.9, 1.7, 0.2], 0.22, BONE, 0.2), ball(0.3, s * 0.9, 1.7, 0.2, BONE2), rod([s * 0.9, 1.7, 0.2], [s * 0.9, 0.2, 0], 0.2, BONE, 0.16), box(0.6, 0.26, 1.2, s * 0.9, 0.13, 0.25, BONE)]),
      box(2.2, 0.6, 1.0, 0, 3.5, 0, BONE), ball(0.5, -0.9, 3.5, 0, BONE2), ball(0.5, 0.9, 3.5, 0, BONE2),
      team(box(1.3, 1.9, 0.1, 0, 2.5, 0.55, T)), team(box(1.3, 1.7, 0.1, 0, 2.6, -0.55, T)),
      ...[0, 1, 2].map((i) => box(0.44, 0.4, 0.44, 0, 4.0 + i * 0.44, -0.1, BONE)),
      ...ribs(0, 5.6, 0, 2.9, 1.9, 1.7, 5), ball(0.6, 0, 5.5, 0, SOUL, 1.3),
      box(3.6, 0.4, 0.6, 0, 6.6, 0, BONE), ball(0.44, -1.85, 6.6, 0, BONE2), ball(0.44, 1.85, 6.6, 0, BONE2),
      // right arm raised with the club
      rod([1.85, 6.6, 0], [2.7, 5.0, 0.4], 0.2, BONE), rod([2.7, 5.0, 0.4], [2.6, 5.6, 1.8], 0.18, BONE), team(cyl(0.3, 0.3, 0.5, 2.62, 5.45, 1.5, T, 6, 1.2)),
      rod([2.6, 5.2, 1.6], [2.6, 8.6, 3.0], 0.22, BONE, 0.3, 6), ball(0.5, 2.3, 8.7, 3.05, BONE), ball(0.5, 2.9, 8.7, 3.05, BONE), ball(0.3, 2.6, 5.1, 1.55, BONE2),
      // left arm hanging
      rod([-1.85, 6.6, 0], [-2.5, 4.8, 0.1], 0.2, BONE), rod([-2.5, 4.8, 0.1], [-2.4, 3.2, 0.8], 0.18, BONE), team(cyl(0.3, 0.3, 0.5, -2.45, 3.9, 0.5, T, 6, 0.4)), box(0.5, 0.6, 0.4, -2.4, 2.9, 0.9, BONE2),
      ...[-0.18, 0, 0.18].map((k) => rod([-2.4 + k, 2.7, 0.95], [-2.4 + k * 1.4, 2.1, 1.2], 0.06, BONE, 0.03)),
      // skull with horns
      ...grow(skull(0, 0, 0, 1), 3.4).map((q) => { q.geo.translate(0, 7.7, 0.25); return q; }),
      ...[-0.4, -0.13, 0.13, 0.4].map((x) => cone(0.1, 0.34, x, 7.2, 1.1, BONE, 4, Math.PI)), box(0.2, 0.2, 0.12, -0.38, 7.66, 1.14, SOUL), box(0.2, 0.2, 0.12, 0.38, 7.66, 1.14, SOUL),
      ...sides((s) => [rod([s * 0.8, 8.0, 0.2], [s * 1.7, 8.3, 0.2], 0.24, BONE2, 0.2), rod([s * 1.7, 8.3, 0.2], [s * 2.0, 9.4, 0.5], 0.2, BONE2, 0.03)]),
      // banner on the back
      cyl(0.08, 0.08, 5.2, 0, 7.2, -0.95, DARKWOOD, 5), box(1.8, 0.1, 0.1, 0, 9.6, -0.95, DARKWOOD), team(box(1.7, 2.6, 0.06, 0, 8.25, -0.98, T)), ...skull(0, 8.5, -0.9, 1.4), cone(0.14, 0.5, 0, 10.0, -0.95, BONE, 4),
    ];
    return p;
  },
  // a hunched digger with a coffin on his back, a huge shovel and a ghost-light lantern
  gravedigger: () => [
    box(0.26, 0.7, 0.28, -0.17, 0.35, 0, 0x3a342c), box(0.26, 0.7, 0.28, 0.17, 0.35, 0, 0x3a342c),
    team(box(0.78, 0.8, 0.5, 0, 1.08, 0.12, T, 0.3)), team(box(0.8, 0.4, 0.5, 0, 0.62, 0, T)),
    box(0.42, 0.4, 0.42, 0, 1.56, 0.42, 0xb8c4a8), box(0.3, 0.2, 0.1, 0, 1.44, 0.62, 0x8a8a80), box(0.08, 0.06, 0.04, -0.1, 1.62, 0.64, BLACK), box(0.08, 0.06, 0.04, 0.1, 1.62, 0.64, BLACK),
    team(cyl(0.62, 0.66, 0.06, 0, 1.78, 0.42, T, 8)), team(cyl(0.26, 0.3, 0.3, 0, 1.94, 0.42, T, 7)),
    // the coffin on his back
    taper(0.5, 0.86, 0.6, 0.4, 0, 2.2, -0.5, DARKWOOD, -0.25), taper(0.86, 0.5, 1.5, 0.4, 0, 1.18, -0.24, DARKWOOD, -0.25), box(0.12, 1.2, 0.06, 0, 1.6, -0.6, BONE2, -0.25), box(0.5, 0.12, 0.06, 0, 1.9, -0.68, BONE2, -0.25),
    box(0.9, 0.08, 0.5, 0, 1.3, -0.1, 0x8a7a50),
    // shovel
    rod([0.5, 1.3, 0.2], [0.56, 0.85, 0.5], 0.1, 0x3a342c), cyl(0.05, 0.05, 2.8, 0.6, 1.5, 0.56, WOOD, 5), taper(0.6, 0.5, 0.8, 0.1, 0.6, 3.2, 0.56, IRON), box(0.3, 0.08, 0.08, 0.6, 0.1, 0.56, WOOD),
    // lantern
    rod([-0.5, 1.3, 0.2], [-0.62, 1.2, 0.8], 0.1, 0x3a342c), box(0.03, 0.4, 0.03, -0.62, 1.0, 0.86, IRON), box(0.3, 0.36, 0.3, -0.62, 0.66, 0.86, SOUL), box(0.36, 0.06, 0.36, -0.62, 0.86, 0.86, IRON), box(0.36, 0.06, 0.36, -0.62, 0.46, 0.86, IRON),
  ],
  // a corpse cart with a bubbling vat, a tolling bell and a beaked plague doctor pushing
  plaguecart: () => {
    const GOO = 0x9be04a;
    return [
      box(2.0, 0.3, 2.8, 0, 1.0, 0.3, WOOD), box(0.14, 0.7, 2.8, -1.0, 1.4, 0.3, DARKWOOD), box(0.14, 0.7, 2.8, 1.0, 1.4, 0.3, DARKWOOD), box(2.0, 0.7, 0.14, 0, 1.4, 1.7, DARKWOOD),
      ...sides((s) => [cyl(0.9, 0.9, 0.18, s * 1.18, 0.9, 0.3, DARKWOOD, 10, 0, HALF), cyl(0.2, 0.2, 0.24, s * 1.2, 0.9, 0.3, IRON, 6, 0, HALF), team(box(0.08, 0.6, 2.4, s * 1.1, 1.44, 0.3, T)), rod([s * 0.8, 1.0, -1.1], [s * 0.8, 1.2, -2.3], 0.07, WOOD)]),
      // the vat
      cyl(0.95, 0.75, 1.1, 0, 1.7, 0.75, BLACK, 8), cyl(1.0, 1.0, 0.14, 0, 2.26, 0.75, IRON, 8), cyl(0.86, 0.86, 0.1, 0, 2.3, 0.75, GOO, 8),
      ball(0.3, 0.3, 2.4, 0.6, GOO), ball(0.2, -0.36, 2.4, 1.0, GOO), ball(0.26, -0.1, 3.0, 0.7, GOO), ball(0.18, 0.2, 3.6, 0.8, GOO), ball(0.12, 0, 4.1, 0.75, GOO),
      rod([0.9, 2.2, 0.75], [1.3, 1.2, 0.75], 0.1, GOO, 0.05),
      // bodies and skulls on the back
      box(0.5, 0.3, 1.2, -0.45, 1.3, -0.5, ROT, 0, 0, 0.3), box(0.5, 0.3, 1.1, 0.4, 1.4, -0.55, ROT2, 0, 0, -0.4), ...skull(0.1, 1.66, -0.3, 1), ...skull(-0.6, 1.5, -0.9, 0.9), rod([0.5, 1.5, -0.8], [0.9, 2.1, -1.2], 0.07, ROT),
      // bell post and team awning
      cyl(0.08, 0.08, 3.4, -0.85, 2.7, 1.6, DARKWOOD, 5), cyl(0.08, 0.08, 3.4, 0.85, 2.7, 1.6, DARKWOOD, 5), box(2.1, 0.14, 0.14, 0, 4.4, 1.6, DARKWOOD),
      cyl(0.16, 0.4, 0.6, 0, 3.95, 1.6, 0xa08a4a, 7), ball(0.1, 0, 3.6, 1.6, IRON),
      team(fan([[-1.0, 4.4, 1.6], [1.0, 4.4, 1.6], [1.1, 3.4, -0.9], [-1.1, 3.4, -0.9]], T)), cyl(0.06, 0.06, 2.4, -1.0, 2.2, -0.9, DARKWOOD, 5), cyl(0.06, 0.06, 2.4, 1.0, 2.2, -0.9, DARKWOOD, 5),
      // the plague doctor
      team(taper(0.5, 0.9, 1.5, 0.7, 0, 0.75, -2.2, T)), box(0.4, 0.4, 0.4, 0, 1.74, -2.2, 0xd8d0b8), cone(0.12, 0.6, 0, 1.68, -1.8, 0xd8d0b8, 4, HALF + 0.2),
      box(0.1, 0.1, 0.05, -0.1, 1.8, -1.98, BLACK), box(0.1, 0.1, 0.05, 0.1, 1.8, -1.98, BLACK), cyl(0.44, 0.44, 0.05, 0, 1.96, -2.2, BLACK, 8), cyl(0.24, 0.26, 0.3, 0, 2.12, -2.2, BLACK, 7),
      rod([-0.34, 1.4, -2.2], [-0.8, 1.2, -1.9], 0.08, BLACK), rod([0.34, 1.4, -2.2], [0.8, 1.2, -1.9], 0.08, BLACK),
    ];
  },
  // an upright coffin that hops, lid ajar, an arm reaching out
  coffin: () => [
    taper(0.56, 0.96, 0.6, 0.5, 0, 1.9, 0, DARKWOOD), taper(0.96, 0.56, 1.5, 0.5, 0, 0.85, 0, DARKWOOD),
    taper(0.5, 0.9, 0.56, 0.08, 0.12, 1.9, 0.32, WOOD, 0, 0), taper(0.9, 0.5, 1.44, 0.08, 0.12, 0.86, 0.32, WOOD),
    team(box(0.16, 1.5, 0.05, 0.12, 1.3, 0.38, T)), team(box(0.6, 0.16, 0.05, 0.12, 1.66, 0.38, T)), team(box(0.6, 0.06, 0.54, 0, 2.22, 0, T)), team(box(1.0, 0.14, 0.54, 0, 1.6, 0, T)),
    box(0.1, 1.9, 0.2, -0.42, 1.1, 0.26, BLACK), box(0.08, 0.06, 0.05, -0.4, 1.8, 0.3, SOUL), box(0.08, 0.06, 0.05, -0.4, 1.66, 0.3, SOUL),
    rod([-0.4, 1.2, 0.26], [-0.6, 1.3, 0.8], 0.04, BONE), ...[-0.1, 0, 0.1].map((k) => rod([-0.6, 1.3, 0.8], [-0.62 + k, 1.36 + Math.abs(k), 1.0], 0.025, BONE)),
    box(0.16, 0.1, 0.3, -0.16, 0.05, 0.08, BONE), box(0.16, 0.1, 0.3, 0.16, 0.05, 0.08, BONE), box(0.08, 0.14, 0.08, 0.5, 1.2, 0.3, 0xa08a4a),
  ],
  // a headless rider on a black horse with a mane of fire, holding a blazing pumpkin high
  horseman: () => {
    const H = 0x1e1c24, FL = 0xff8a2a, PK = 0xe8781a;
    return [
      box(0.8, 0.8, 2.0, 0, 1.4, 0, H), box(0.44, 0.9, 0.5, 0, 2.05, 1.1, H, 0.5), box(0.38, 0.42, 0.84, 0, 2.5, 1.56, H, 0.3),
      box(0.1, 0.08, 0.05, -0.16, 2.62, 1.86, FL), box(0.1, 0.08, 0.05, 0.16, 2.62, 1.86, FL), cone(0.07, 0.2, -0.13, 2.84, 1.3, H, 4), cone(0.07, 0.2, 0.13, 2.84, 1.3, H, 4),
      ...[0, 1, 2, 3].map((i) => cone(0.16, 0.6 + (i % 2) * 0.2, 0, 2.86 - i * 0.26, 1.06 - i * 0.2, FL, 4, -0.5)),
      ...[[-0.27, 0.75], [0.27, 0.75], [-0.27, -0.75], [0.27, -0.75]].flatMap(([x, z]) => [box(0.2, 1.0, 0.24, x, 0.5, z, H), box(0.26, 0.14, 0.3, x, 0.07, z, FL)]),
      cone(0.16, 1.0, 0, 1.4, -1.3, FL, 4, -2.2), team(box(0.86, 0.5, 1.0, 0, 1.62, -0.1, T)),
      // the rider
      box(0.24, 0.7, 0.3, -0.5, 1.6, 0.1, H), box(0.24, 0.7, 0.3, 0.5, 1.6, 0.1, H), team(box(0.84, 0.9, 0.5, 0, 2.5, -0.05, T)),
      box(0.3, 0.14, 0.3, 0, 3.0, -0.05, 0x5a1a1a), ...sides((s) => [fan([[s * 0.1, 2.9, -0.3], [s * 0.6, 3.0, -0.1], [s * 0.6, 3.5, -0.2], [s * 0.2, 3.3, -0.36]], H)]),
      team(fan([[-0.44, 2.92, -0.3], [0.44, 2.92, -0.3], [1.0, 2.0, -2.2], [0.3, 1.7, -2.7], [0, 2.0, -2.3], [-0.3, 1.7, -2.7], [-1.0, 2.0, -2.2]], T)),
      // the pumpkin, held up
      rod([0.5, 2.8, 0], [0.9, 3.5, 0.4], 0.12, H), ball(0.56, 0.95, 4.1, 0.45, PK, 0.85), cyl(0.06, 0.08, 0.2, 0.95, 4.6, 0.45, 0x4a6a2a, 5),
      box(0.16, 0.16, 0.06, 0.78, 4.2, 0.95, 0xfff07a), box(0.16, 0.16, 0.06, 1.12, 4.2, 0.95, 0xfff07a), box(0.5, 0.1, 0.06, 0.95, 3.94, 0.95, 0xfff07a),
      cone(0.3, 0.9, 0.95, 4.9, 0.3, FL, 5, -0.3), cone(0.16, 0.6, 0.7, 4.8, 0.2, 0xffd04a, 4, -0.4),
      // sword arm
      rod([-0.5, 2.8, 0], [-0.8, 2.2, 0.5], 0.12, H), box(0.1, 1.6, 0.05, -0.8, 2.9, 1.0, STEEL, 0.7), box(0.36, 0.08, 0.1, -0.8, 2.36, 0.56, IRON, 0.7),
    ];
  },
  // three bats to a body, the big one with team wings
  batswarm: () => [...bat(0, 0.6, 0, 1.5, T, true), ...bat(-0.7, 1.3, -0.6, 0.9, 0x4a3a5a), ...bat(0.65, 0.15, 0.6, 0.9, 0x4a3a5a), ...bat(0.4, 1.7, 0.4, 0.7, 0x4a3a5a),
    box(0.08, 0.06, 0.04, -0.09, 0.63, 0.33, 0xff4a3a), box(0.08, 0.06, 0.04, 0.09, 0.63, 0.33, 0xff4a3a)],
  // a floating skull as big as a hut, jaw hanging open, soul fire behind the eyes, a team crown
  giantskull: () => [
    ball(1.15, 0, 1.5, 0, BONE, 0.9, 1.05), box(1.5, 0.7, 1.0, 0, 0.9, 0.55, BONE), box(1.3, 0.4, 0.5, 0, 0.45, 0.85, BONE2),
    ball(0.34, -0.42, 1.5, 0.92, BLACK), ball(0.34, 0.42, 1.5, 0.92, BLACK), ball(0.16, -0.42, 1.5, 1.14, SOUL), ball(0.16, 0.42, 1.5, 1.14, SOUL), cone(0.14, 0.34, 0, 1.06, 1.1, BLACK, 3),
    ...[-0.5, -0.25, 0, 0.25, 0.5].map((x) => cone(0.11, 0.4, x, 0.12, 1.02, BONE, 4, Math.PI)),
    // lower jaw, dropped
    box(1.3, 0.26, 1.2, 0, -0.5, 0.5, BONE2, 0.3), ...sides((s) => [box(0.2, 0.9, 0.3, s * 0.66, 0.05, -0.05, BONE2, -0.3)]),
    ...[-0.48, -0.24, 0, 0.24, 0.48].map((x) => cone(0.11, 0.4, x, -0.42, 1.0, BONE, 4)),
    // team crown and war stripe
    team(cyl(0.9, 0.98, 0.34, 0, 2.3, -0.05, T, 8)), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * Math.PI * 2; return team(cone(0.16, 0.6, Math.sin(a) * 0.9, 2.74, Math.cos(a) * 0.9 - 0.05, T, 4)); }),
    team(box(0.4, 0.1, 1.5, 0, 1.92, -0.72, T, 0.8)),
    // soul fire out of the back
    cone(0.5, 1.6, 0, 1.6, -1.6, SOUL, 5, -HALF - 0.3), cone(0.26, 1.0, -0.5, 1.2, -1.4, SOUL, 4, -HALF), cone(0.26, 1.0, 0.5, 1.2, -1.4, SOUL, 4, -HALF),
    box(0.06, 0.5, 0.06, 0.5, 2.0, 0.6, BONE2, 0.3, 0.4), box(0.06, 0.3, 0.06, 0.62, 1.9, 0.7, BONE2, 0.3, -0.6),
  ],
  // a walking graveyard: a headstone for a chest, crosses for shoulders, slab arms, iron railings
  tombgolem: () => {
    const S2 = 0x6e6c6a;
    return [
      ...sides((s) => [box(0.9, 1.4, 1.0, s * 0.75, 0.7, 0, S2), box(1.0, 0.3, 1.3, s * 0.75, 0.15, 0.1, STONE), box(1.0, 0.14, 1.05, s * 0.75, 1.1, 0, MOSS)]),
      // the big headstone
      box(2.6, 2.4, 1.1, 0, 2.6, 0, STONE), cyl(1.3, 1.3, 1.1, 0, 3.8, 0, STONE, 10, HALF), team(box(1.7, 1.9, 0.1, 0, 2.8, 0.56, T)), team(box(1.7, 1.9, 0.1, 0, 2.8, -0.56, T)),
      box(0.26, 1.4, 0.1, 0, 2.9, 0.6, S2), box(0.9, 0.26, 0.1, 0, 3.2, 0.6, S2), box(2.7, 0.3, 1.2, 0, 1.5, 0, S2), box(1.2, 0.16, 1.14, -0.5, 4.4, 0, MOSS, 0, 0.5),
      // head: a small stone with eyes
      box(0.8, 0.7, 0.5, 0, 5.2, 0.1, S2), cyl(0.4, 0.4, 0.5, 0, 5.55, 0.1, S2, 8, HALF), box(0.18, 0.14, 0.06, -0.18, 5.3, 0.36, SOUL), box(0.18, 0.14, 0.06, 0.18, 5.3, 0.36, SOUL),
      // stone crosses for shoulders
      ...sides((s) => [box(0.4, 1.9, 0.4, s * 1.75, 4.5, -0.1, STONE), box(1.2, 0.4, 0.4, s * 1.75, 4.9, -0.1, STONE), team(ring(0.44, 0.1, s * 1.75, 4.9, 0.12, T, 0)),
        box(0.8, 1.5, 0.9, s * 2.0, 3.0, 0.1, S2, 0, s * 0.15), team(box(0.9, 0.3, 1.0, s * 2.05, 2.5, 0.1, T, 0, s * 0.15)),
        box(1.0, 1.5, 0.5, s * 2.2, 1.5, 0.4, STONE, -0.3), cyl(0.5, 0.5, 0.5, s * 2.2, 2.2, 0.62, STONE, 8, HALF - 0.3), box(1.1, 0.9, 1.1, s * 2.2, 0.6, 0.7, S2)]),
      // railings on the back
      ...[-1.0, -0.5, 0, 0.5, 1.0].flatMap((x) => [cyl(0.05, 0.05, 1.6, x, 4.5, -0.7, BLACK, 4), cone(0.1, 0.3, x, 5.4, -0.7, BLACK, 4)]), box(2.3, 0.08, 0.08, 0, 4.9, -0.7, BLACK),
      box(0.5, 0.14, 0.5, 0.9, 5.06, 0.2, MOSS), ...skull(-0.9, 1.9, 0.7, 1.2),
    ];
  },
  // death itself: four metres of black robe, a skull in the hood, a scythe wider than a house
  grimreaper: () => {
    const R = 0x1e1c24;
    return [
      taper(0.9, 1.7, 3.0, 1.3, 0, 1.5, 0, R), ...[-0.6, -0.2, 0.2, 0.6].map((x) => cone(0.22, 0.6, x, 0.26, 0.5, R, 4, Math.PI)),
      team(fan([[-0.7, 3.5, -0.4], [0.7, 3.5, -0.4], [1.5, 0.6, -1.6], [0.6, 0.1, -2.2], [0, 0.6, -1.8], [-0.6, 0.1, -2.2], [-1.5, 0.6, -1.6]], T)),
      team(box(0.44, 2.6, 0.08, 0, 1.9, 0.6, T, -0.13)), team(taper(1.3, 1.7, 0.4, 1.3, 0, 3.2, 0, T)),
      ball(0.62, 0, 3.9, 0, R, 1.1), cone(0.44, 1.0, 0, 4.3, -0.5, R, 5, -1.0), ...grow(skull(0, 0, 0, 1, SOUL), 1.5).map((q) => { q.geo.translate(0, 3.84, 0.3); return q; }),
      // scythe
      rod([1.0, 3.2, 0.2], [1.5, 2.6, 0.8], 0.2, R, 0.14), rod([1.5, 0.1, 0.9], [1.5, 5.9, 0.6], 0.07, DARKWOOD, 0.07, 6), ...[0, 1, 2].map((i) => rod([1.5, 2.6, 0.84], [1.42 + i * 0.08, 2.45, 1.02], 0.03, BONE)),
      ...[0, 1, 2, 3, 4].map((i) => { const a = i * 0.32; return box(0.8, 0.5 - i * 0.08, 0.08, 1.5 - 0.4 - Math.sin(a + 0.16) * 2.2 + 0.2, 5.9 - (1 - Math.cos(a + 0.16)) * 2.4, 0.6, i === 0 ? IRON : STEEL, 0, a + 0.16); }),
      // hourglass
      rod([-1.0, 3.2, 0.2], [-1.3, 2.6, 0.9], 0.2, R, 0.14), rod([-1.3, 2.6, 0.9], [-1.3, 2.56, 1.1], 0.04, BONE),
      cone(0.26, 0.4, -1.3, 2.0, 1.1, 0xbfe8f0, 6, Math.PI), cone(0.26, 0.4, -1.3, 1.6, 1.1, 0xe8d49a, 6), cyl(0.3, 0.3, 0.06, -1.3, 2.22, 1.1, DARKWOOD, 6), cyl(0.3, 0.3, 0.06, -1.3, 1.38, 1.1, DARKWOOD, 6),
      rod([-0.9, 0.2, -1.0], [-1.6, -0.0, -2.4], 0.2, R, 0.02), rod([0.9, 0.2, -1.0], [1.6, 0.0, -2.4], 0.2, R, 0.02),
    ];
  },
  // a ghost galleon sailing the air: pale hull with its ribs showing, torn team sails, a skull at the prow
  spectralship: () => {
    const HULL = 0x7fc8b8, HULL2 = 0x4f8f88, p: Part[] = [
      box(2.4, 1.3, 5.6, 0, 0.75, 0, HULL), taper(2.4, 1.4, 0.5, 5.6, 0, -0.15, 0, HULL2), box(0.3, 0.6, 6.4, 0, -0.4, 0.2, HULL2),
      cone(1.5, 2.6, 0, 0.9, 3.9, HULL, 4, HALF), box(2.6, 1.3, 1.8, 0, 2.0, -2.1, HULL), box(2.8, 0.16, 2.0, 0, 2.7, -2.1, HULL2), box(2.5, 0.14, 5.7, 0, 1.44, 0, HULL2),
      rod([0, 1.6, 4.6], [0, 2.6, 7.2], 0.1, DARKWOOD, 0.05), ...shift(grow(skull(0, 0, 0, 1, SOUL), 2.2), 0, 1.4, 5.2),
      box(0.5, 0.5, 0.5, 0, 3.3, -3.0, SOUL), box(0.6, 0.1, 0.6, 0, 3.6, -3.0, IRON), cyl(0.05, 0.05, 0.6, 0, 2.95, -3.0, IRON, 4),
    ];
    // ribs showing through the hull, and cannon
    for (let i = 0; i < 5; i++) p.push(...sides((s) => [box(0.1, 1.2, 0.3, s * 1.22, 0.7, -1.2 + i * 0.9, BLACK), ...(i % 2 ? [] : [box(0.06, 1.1, 0.12, s * 1.26, 0.7, -1.2 + i * 0.9, BONE)]), ...(i % 2 ? [cyl(0.16, 0.2, 0.9, s * 1.5, 1.0, -1.2 + i * 0.9, IRON, 6, 0, HALF)] : [])]));
    // masts and sails
    for (const [z, h, w] of [[1.4, 7.6, 3.4], [-1.0, 6.6, 3.0]]) {
      p.push(cyl(0.12, 0.16, h, 0, 1.4 + h / 2, z, DARKWOOD, 6), box(w, 0.12, 0.12, 0, h + 0.6, z, DARKWOOD), box(w * 0.8, 0.1, 0.1, 0, h - 2.4, z, DARKWOOD),
        team(fan([[-w / 2, h + 0.6, z], [w / 2, h + 0.6, z], [w * 0.42, h - 0.9, z + 0.6], [w * 0.3, h - 2.4, z + 0.2], [0, h - 1.9, z + 0.7], [-w * 0.2, h - 2.5, z + 0.3], [-w * 0.42, h - 1.4, z + 0.6]], T)),
        team(fan([[-w * 0.4, h - 2.4, z], [w * 0.4, h - 2.4, z], [w * 0.36, h - 4.2, z + 0.5], [0, h - 3.8, z + 0.6], [-w * 0.3, h - 4.4, z + 0.4]], T)));
    }
    p.push(team(fan([[0, 9.0, 1.4], [0, 8.4, 1.4], [0, 8.6, 0.0], [0, 8.9, 0.3]], T)), team(fan([[0, 7.4, 1.6], [0, 2.4, 6.6], [0, 2.4, 1.8]], T)),
      ball(0.7, -1.0, -0.9, -1.5, PALE, 0.5), ball(0.9, 0.8, -1.0, 0.5, PALE, 0.5), ball(0.6, -0.4, -0.9, 2.6, PALE, 0.5), ball(0.5, 0.6, -0.8, -3.0, PALE, 0.5));
    return p;
  },
};

// Brawlbox looks: Wild. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import * as THREE from 'three';
import { ball, box, cone, cyl, team, T, BLACK, DARKWOOD, GOLD, SKIN, WOOD, type ModelSet, type Part } from '../parts';

type V = [number, number, number];
const PI = Math.PI;
const UP = new THREE.Vector3(0, 1, 0);
const IVORY = 0xe8e2d0, PINK = 0xe0a0a0, EYE = 0xffe04a;

/** A round bar from a to b: radius r0 at a, r1 at b. */
function bar(a: V, b: V, r0: number, color: number, r1 = r0, seg = 5): Part {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return { geo: g, color };
}
/** Bars through a run of points, tapering from r0 to r1; `joints` rounds off the bends. */
function chain(pts: V[], r0: number, r1: number, color: number, seg = 5, joints = false): Part[] {
  const out: Part[] = [], n = pts.length - 1, r = (i: number) => r0 + ((r1 - r0) * i) / n;
  for (let i = 0; i < n; i++) {
    out.push(bar(pts[i], pts[i + 1], r(i), color, r(i + 1), seg));
    if (joints && i > 0) out.push(ball(r(i) * 1.08, pts[i][0], pts[i][1], pts[i][2], color));
  }
  return out;
}
/** A low-poly ellipsoid. */
function ell(rx: number, ry: number, rz: number, x: number, y: number, z: number, color: number, detail = 0): Part {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.scale(rx, ry, rz); g.translate(x, y, z);
  return { geo: g, color };
}
/** A hull-like solid through cross-sections along z: [z, half width on top, bottom y, top y, half width below, centre x]. */
type Sec = [z: number, w: number, y0: number, y1: number, wb?: number, cx?: number];
function loft(secs: Sec[], color: number): Part {
  const v: number[] = [];
  const quad = (a: V, b: V, c: V, d: V) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  const pt = ([z, w, y0, y1, wb = w, cx = 0]: Sec) => ({ tl: [cx - w, y1, z] as V, tr: [cx + w, y1, z] as V, br: [cx + wb, y0, z] as V, bl: [cx - wb, y0, z] as V });
  for (let i = 0; i < secs.length - 1; i++) {
    const a = pt(secs[i]), b = pt(secs[i + 1]);
    quad(a.tr, b.tr, b.br, a.br); quad(a.tl, a.bl, b.bl, b.tl); quad(a.tl, b.tl, b.tr, a.tr); quad(a.bl, a.br, b.br, b.bl);
  }
  const f = pt(secs[0]), l = pt(secs[secs.length - 1]);
  quad(f.tl, f.tr, f.br, f.bl); quad(l.tr, l.tl, l.bl, l.br);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return { geo: g, color };
}
/** A flat wing out to one side (s = -1 left, 1 right): sections of [x out from the body, front z, back z, y]. */
function wing(s: number, secs: [x: number, zf: number, zb: number, y: number][], th: number, color: number): Part {
  const p = loft(secs.map(([x, zf, zb, y]) => [x, (zf - zb) / 2, y, y + th, (zf - zb) / 2, (-s * (zf + zb)) / 2] as Sec), color);
  p.geo.rotateY((s * PI) / 2);
  return p;
}
const sides = (f: (s: number) => Part | Part[]): Part[] => [-1, 1].flatMap((s) => f(s));
const sc = (ps: Part[], s: number) => { for (const p of ps) p.geo.scale(s, s, s); return ps; };

export const MODELS: ModelSet = {
  // a fat rat with big pink ears and a long tail
  rat: () => {
    const F = 0x6b5d52;
    return sc([
      ell(0.17, 0.15, 0.3, 0, 0.2, 0, F),
      team(box(0.18, 0.06, 0.38, 0, 0.33, -0.02, T)),
      cone(0.11, 0.28, 0, 0.19, 0.38, F, 5, PI / 2),
      ball(0.04, 0, 0.19, 0.53, PINK),
      ...sides((s) => [
        cyl(0.1, 0.1, 0.025, s * 0.12, 0.37, 0.22, PINK, 6, PI / 2),
        box(0.04, 0.04, 0.03, s * 0.07, 0.26, 0.4, BLACK),
        box(0.07, 0.1, 0.1, s * 0.12, 0.05, 0.14, F), box(0.07, 0.1, 0.1, s * 0.12, 0.05, -0.16, F),
      ]),
      ...chain([[0, 0.17, -0.27], [0.1, 0.1, -0.5], [-0.06, 0.07, -0.74], [0.04, 0.12, -0.95]], 0.035, 0.012, PINK, 4),
    ], 1.15);
  },

  // lean and grey: pointed ears, long snout, bushy tail
  wolf: () => {
    const G = 0x7c7f86, D = 0x4e5158, L = 0xd0d2d6;
    return [
      box(0.46, 0.5, 1.15, 0, 0.88, -0.05, G),
      ell(0.34, 0.4, 0.42, 0, 0.98, 0.42, D),
      box(0.3, 0.2, 0.9, 0, 0.66, -0.05, L),
      bar([0, 1.0, 0.5], [0, 1.28, 0.86], 0.2, G, 0.17),
      box(0.36, 0.32, 0.38, 0, 1.36, 0.98, G), box(0.18, 0.17, 0.4, 0, 1.29, 1.3, L), box(0.1, 0.08, 0.08, 0, 1.36, 1.5, BLACK),
      ...sides((s) => [
        cone(0.09, 0.3, s * 0.13, 1.66, 0.9, D, 4), box(0.06, 0.05, 0.03, s * 0.1, 1.42, 1.18, EYE),
        bar([s * 0.17, 0.8, 0.4], [s * 0.17, 0, 0.46], 0.08, G, 0.06, 4),
        bar([s * 0.17, 0.8, -0.5], [s * 0.19, 0.4, -0.62], 0.1, G, 0.07, 4), bar([s * 0.19, 0.4, -0.62], [s * 0.19, 0, -0.5], 0.07, G, 0.055, 4),
      ]),
      bar([0, 1.05, -0.6], [0, 0.85, -1.0], 0.1, G, 0.17), bar([0, 0.85, -1.0], [0, 0.5, -1.45], 0.17, D, 0.03),
      team(box(0.5, 0.1, 0.66, 0, 1.15, -0.12, T)), team(cyl(0.24, 0.24, 0.14, 0, 1.12, 0.66, T, 6, 0.9)),
    ];
  },

  // front-heavy hump, big tusks, a ridge of bristles in team colour
  boar: () => {
    const B = 0x5b4636, D = 0x33261d;
    return [
      ell(0.52, 0.52, 0.62, 0, 0.85, 0.3, B),
      ell(0.42, 0.4, 0.6, 0, 0.74, -0.45, B),
      box(0.5, 0.48, 0.5, 0, 0.66, 0.98, B, 0.25),
      cyl(0.13, 0.2, 0.4, 0, 0.5, 1.34, D, 6, PI / 2 + 0.25), ball(0.12, 0, 0.44, 1.54, PINK, 1, 0.5),
      ...sides((s) => [
        bar([s * 0.2, 0.46, 1.3], [s * 0.38, 0.62, 1.52], 0.07, IVORY, 0.06, 4), bar([s * 0.38, 0.62, 1.52], [s * 0.36, 1.0, 1.5], 0.06, IVORY, 0.01, 4),
        cone(0.1, 0.24, s * 0.24, 1.02, 0.86, D, 4), box(0.06, 0.06, 0.04, s * 0.2, 0.8, 1.2, 0xff8a3a),
        box(0.16, 0.5, 0.18, s * 0.28, 0.25, 0.4, D), box(0.16, 0.5, 0.18, s * 0.24, 0.25, -0.6, D),
      ]),
      bar([0, 0.9, -1.0], [0, 1.15, -1.2], 0.03, D),
      ...[0, 1, 2, 3, 4].map((i) => team(cone(0.13, 0.42, 0, 1.5 - i * 0.07, 0.62 - i * 0.32, T, 4, -0.35))),
      team(box(1.08, 0.5, 0.2, 0, 0.98, 0.3, T)),
    ];
  },

  // reared up on its hind legs, claws out
  bear: () => {
    const B = 0x6a4a2c, D = 0x4a321c, L = 0xb08a5a;
    return [
      ...sides((s) => [
        bar([s * 0.42, 1.2, -0.1], [s * 0.46, 0.2, 0.05], 0.34, B, 0.26, 6),
        box(0.44, 0.22, 0.7, s * 0.46, 0.11, 0.2, D),
        ell(0.4, 0.4, 0.4, s * 0.78, 2.45, 0.1, B),
        team(ell(0.43, 0.2, 0.43, s * 0.78, 2.72, 0.1, T)),
        bar([s * 0.8, 2.45, 0.1], [s * 1.0, 2.9, 0.75], 0.26, B, 0.22, 6),
        bar([s * 1.0, 2.9, 0.75], [s * 0.85, 3.35, 1.15], 0.22, B, 0.24, 6),
        ...[-0.14, 0, 0.14].map((dx) => cone(0.05, 0.3, s * 0.85 + dx, 3.5, 1.32, IVORY, 4, 0.9)),
        ball(0.13, s * 0.3, 3.36, 0.2, D),
        box(0.07, 0.07, 0.04, s * 0.16, 3.08, 0.68, BLACK),
      ]),
      ell(0.78, 1.0, 0.7, 0, 1.85, 0, B, 1),
      ell(0.5, 0.6, 0.3, 0, 1.75, 0.5, L),
      ell(0.44, 0.42, 0.44, 0, 3.0, 0.3, B),
      box(0.3, 0.24, 0.34, 0, 2.9, 0.72, L), box(0.14, 0.1, 0.08, 0, 2.98, 0.9, BLACK), box(0.22, 0.05, 0.1, 0, 2.78, 0.84, 0x7a2a2a),
      ball(0.16, 0, 1.3, -0.7, B),
      team(box(1.3, 1.5, 0.12, 0, 2.0, -0.66, T, -0.08)), team(cyl(0.5, 0.6, 0.2, 0, 2.66, 0.1, T, 7)),
    ];
  },

  // wide dark wings, white head and tail, hooked beak
  eagle: () => {
    const B = 0x5a4028, D = 0x3a2a1a, W = 0xf2f0e8, Y = 0xf2a531;
    return [
      ell(0.24, 0.22, 0.55, 0, 0.3, 0, B),
      ball(0.2, 0, 0.42, 0.55, W), cone(0.08, 0.28, 0, 0.36, 0.8, Y, 4, PI / 2 + 0.5),
      ...sides((s) => [
        box(0.06, 0.05, 0.03, s * 0.12, 0.47, 0.68, BLACK),
        wing(s, [[0.15, 0.38, -0.36, 0.34], [1.0, 0.45, -0.32, 0.56], [1.8, 0.25, -0.4, 0.58], [2.2, -0.1, -0.42, 0.5]], 0.05, B),
        team(wing(s, [[0.45, 0.42, -0.36, 0.44], [1.0, 0.47, -0.34, 0.585]], 0.05, T)),
        ...[0, 1, 2].map((i) => box(0.5, 0.04, 0.12, s * 2.2, 0.54, 0.1 - i * 0.17, D, 0, 0, s * (0.15 + i * 0.25))),
        box(0.05, 0.2, 0.05, s * 0.1, 0.06, -0.1, Y),
      ]),
      box(0.5, 0.05, 0.5, 0, 0.3, -0.72, W),
      team(box(0.3, 0.08, 0.5, 0, 0.5, -0.05, T)),
    ];
  },

  // a striped bee with glassy wings and a sting
  bees: () => {
    const Y = 0xf2c531;
    return sc([
      ell(0.17, 0.16, 0.26, 0, 0.2, -0.05, Y),
      cyl(0.165, 0.15, 0.07, 0, 0.2, -0.14, BLACK, 7, PI / 2), team(cyl(0.18, 0.18, 0.09, 0, 0.2, 0.02, T, 7, PI / 2)),
      ball(0.12, 0, 0.22, 0.26, BLACK), cone(0.05, 0.18, 0, 0.18, -0.38, BLACK, 4, -PI / 2),
      ...sides((s) => [box(0.4, 0.02, 0.2, s * 0.26, 0.42, -0.05, 0xeaf4ff, 0, s * 0.5), box(0.02, 0.14, 0.02, s * 0.06, 0.36, 0.32, BLACK, 0.5)]),
    ], 1.2);
  },

  // a cobra reared up from its coils, hood spread in team colour
  snake: () => {
    const G = 0x6a4a7a, D = 0x4a3258, Y = 0xe6d890;
    return [
      cyl(0.34, 0.36, 0.16, 0, 0.08, -0.05, G, 8), cyl(0.26, 0.3, 0.15, 0.03, 0.23, -0.05, D, 8),
      ...chain([[0.05, 0.3, 0], [0, 0.7, 0.12], [0, 1.1, 0.05], [0, 1.34, 0.2]], 0.12, 0.1, G, 5),
      team(cyl(0.34, 0.34, 0.07, 0, 1.0, 0.03, T, 6, PI / 2 - 0.1)),
      box(0.2, 0.42, 0.05, 0, 0.98, 0.09, Y, 0.1),
      box(0.22, 0.14, 0.32, 0, 1.38, 0.3, G),
      box(0.05, 0.05, 0.03, -0.08, 1.42, 0.46, EYE), box(0.05, 0.05, 0.03, 0.08, 1.42, 0.46, EYE),
      box(0.03, 0.02, 0.2, 0, 1.34, 0.54, 0xd0405a),
      bar([-0.3, 0.1, -0.2], [-0.55, 0.25, -0.45], 0.06, G, 0.02, 4),
    ];
  },

  // trunk, great ears, tusks, and a howdah with a banner
  elephant: () => {
    const G = 0x8d8f96, D = 0x6e7078;
    return [
      ell(1.2, 1.2, 2.0, 0, 2.35, -0.3, G, 1),
      ell(0.85, 0.95, 0.85, 0, 2.85, 1.75, G, 1),
      ...chain([[0, 2.6, 2.4], [0, 1.9, 2.95], [0, 1.1, 3.1], [0, 0.55, 3.0], [0, 0.4, 3.45]], 0.36, 0.14, G, 6, true),
      ...sides((s) => [
        box(0.12, 1.6, 1.25, s * 1.02, 2.8, 1.35, D, 0, 0, s * -0.55),
        ...chain([[s * 0.42, 2.45, 2.3], [s * 0.6, 1.7, 2.9], [s * 0.62, 1.45, 3.6], [s * 0.5, 1.8, 4.2]], 0.15, 0.03, IVORY, 5, true),
        cyl(0.4, 0.44, 1.6, s * 0.72, 0.8, 0.95, G, 7), cyl(0.4, 0.44, 1.6, s * 0.72, 0.8, -1.5, G, 7),
        box(0.1, 0.1, 0.06, s * 0.6, 3.05, 2.42, BLACK),
        cyl(0.06, 0.06, 1.2, s * 0.7, 4.6, 0.4, DARKWOOD, 4), cyl(0.06, 0.06, 1.2, s * 0.7, 4.6, -1.0, DARKWOOD, 4),
      ]),
      bar([0, 2.9, -2.2], [0, 1.6, -2.5], 0.07, D, 0.04, 4), ball(0.12, 0, 1.55, -2.5, BLACK),
      team(ell(1.27, 1.26, 1.25, 0, 2.36, -0.3, T, 1)),
      box(1.8, 0.6, 1.8, 0, 3.85, -0.3, WOOD), box(1.9, 0.1, 1.9, 0, 4.15, -0.3, GOLD),
      team(cone(1.5, 1.0, 0, 5.7, -0.3, T, 6)),
      cyl(0.05, 0.05, 2.6, 0, 5.3, -1.25, DARKWOOD, 4), team(box(0.06, 0.8, 1.3, 0, 6.2, -1.95, T)),
      team(box(0.8, 0.1, 0.9, 0, 3.56, 2.36, T, 0.78)),
    ];
  },

  // low and heavy, with one huge horn
  rhino: () => {
    const G = 0x77797f, D = 0x5a5c62;
    return [
      ell(0.85, 0.82, 1.1, 0, 1.3, -0.6, G, 1),
      ell(0.92, 0.95, 1.0, 0, 1.42, 0.45, G, 1),
      box(0.75, 0.75, 1.3, 0, 1.0, 1.7, G, 0.3),
      cone(0.2, 1.2, 0, 1.62, 2.45, IVORY, 6, 0.6),
      cone(0.13, 0.5, 0, 1.54, 1.87, IVORY, 5, 0.3),
      ...sides((s) => [
        cone(0.12, 0.3, s * 0.3, 1.75, 1.25, D, 4), box(0.07, 0.07, 0.05, s * 0.38, 1.2, 1.9, BLACK),
        cyl(0.3, 0.34, 0.9, s * 0.55, 0.45, 0.6, D, 6), cyl(0.3, 0.34, 0.9, s * 0.55, 0.45, -0.9, D, 6),
      ]),
      bar([0, 1.5, -1.65], [0, 0.9, -1.85], 0.05, D, 0.03, 4),
      team(ell(0.97, 0.99, 0.55, 0, 1.4, 0.05, T, 1)),
      team(box(0.6, 0.08, 0.7, 0, 1.44, 1.5, T, 0.3)),
    ];
  },

  // knuckle-walking, all shoulders and arms
  gorilla: () => {
    const B = 0x2e2e33, D = 0x1e1e22, F = 0x4a4a52;
    return [
      bar([0, 0.85, -0.45], [0, 1.55, 0.3], 0.5, B, 0.62, 7),
      ell(0.85, 0.5, 0.55, 0, 1.7, 0.35, B),
      ...sides((s) => [
        bar([s * 0.78, 1.7, 0.4], [s * 0.9, 0.9, 0.6], 0.26, B, 0.22, 6),
        bar([s * 0.9, 0.9, 0.6], [s * 0.82, 0.18, 0.85], 0.24, B, 0.28, 6),
        ball(0.27, s * 0.82, 0.2, 0.9, D),
        team(cyl(0.3, 0.3, 0.16, s * 0.85, 0.5, 0.75, T, 6)),
        bar([s * 0.35, 0.85, -0.5], [s * 0.45, 0.1, -0.4], 0.24, B, 0.18, 6),
        box(0.3, 0.14, 0.45, s * 0.45, 0.07, -0.3, D),
        box(0.06, 0.06, 0.04, s * 0.1, 2.06, 1.1, 0xffb03a),
      ]),
      ell(0.36, 0.4, 0.38, 0, 2.05, 0.7, B), cone(0.26, 0.4, 0, 2.45, 0.6, B, 5),
      box(0.36, 0.3, 0.14, 0, 1.98, 1.02, F), box(0.44, 0.08, 0.16, 0, 2.14, 1.0, D), box(0.2, 0.04, 0.05, 0, 1.9, 1.1, BLACK),
      team(box(0.95, 0.1, 0.95, 0, 1.7, -0.5, T, -0.75)),
    ];
  },

  // long, flat, and mostly jaws
  croc: () => {
    const G = 0x5a5c36, D = 0x3c3e24, Y = 0xc8c890;
    return [
      box(0.95, 0.4, 1.7, 0, 0.42, 0, G), box(0.8, 0.1, 1.6, 0, 0.2, 0, Y),
      ...chain([[0, 0.42, -0.8], [0.15, 0.36, -1.6], [0.05, 0.3, -2.3], [-0.25, 0.25, -2.9]], 0.38, 0.06, G, 5),
      box(0.7, 0.36, 0.5, 0, 0.5, 1.05, G),
      box(0.44, 0.14, 1.1, 0, 0.72, 1.78, G, -0.28),
      box(0.4, 0.1, 1.05, 0, 0.33, 1.78, D, 0.05),
      box(0.34, 0.03, 0.95, 0, 0.4, 1.78, 0xd98a8a, 0.05),
      ...sides((s) => [
        ...[0, 1, 2, 3].map((i) => cone(0.04, 0.14, s * 0.17, 0.45 - i * 0.012, 1.4 + i * 0.25, IVORY, 4)),
        ball(0.1, s * 0.22, 0.74, 1.0, D), box(0.05, 0.06, 0.06, s * 0.3, 0.76, 1.04, EYE),
        box(0.4, 0.16, 0.24, s * 0.62, 0.16, 0.55, D), box(0.4, 0.16, 0.24, s * 0.62, 0.16, -0.6, D),
        ...[0, 1, 2, 3, 4].map((i) => team(cone(0.1, 0.22, s * 0.24, 0.72, 0.62 - i * 0.32, T, 4))),
      ]),
      team(box(0.3, 0.06, 1.6, 0, 0.64, 0, T)),
    ];
  },

  // fat abdomen with a team mark, eight arched legs
  spider: () => {
    const B = 0x2c2530, L = 0x4a3a50;
    const p: Part[] = [
      ell(0.58, 0.5, 0.72, 0, 0.95, -0.6, B, 1), ell(0.36, 0.3, 0.4, 0, 0.75, 0.25, L),
      team(ell(0.42, 0.16, 0.56, 0, 1.36, -0.6, T)),
    ];
    for (const s of [-1, 1]) {
      p.push(cone(0.06, 0.26, s * 0.12, 0.5, 0.6, IVORY, 4, PI), box(0.08, 0.08, 0.04, s * 0.1, 0.84, 0.62, 0xff5a3a), box(0.05, 0.05, 0.04, s * 0.22, 0.9, 0.56, 0xff5a3a));
      for (let i = 0; i < 4; i++) {
        const a = 0.6 + i * 0.65, dx = s * Math.sin(a), dz = Math.cos(a);
        const hip: V = [s * 0.3, 0.75, 0.25], knee: V = [s * 0.3 + dx * 0.6, 1.5, 0.25 + dz * 0.6], foot: V = [s * 0.3 + dx * 1.1, 0, 0.25 + dz * 1.1];
        p.push(bar(hip, knee, 0.07, B, 0.06, 4), bar(knee, foot, 0.06, L, 0.03, 4));
      }
    }
    return p;
  },

  // a sprinting two-legged hunter: stiff tail, sickle claws, feather crest
  raptor: () => {
    const O = 0xc98a3a, D = 0x6a3f1c, Y = 0xe8d9a0;
    return [
      ell(0.3, 0.36, 0.72, 0, 1.2, 0, O), ell(0.22, 0.2, 0.6, 0, 1.0, 0.05, Y),
      ...chain([[0, 1.25, -0.55], [0, 1.35, -1.3], [0, 1.42, -2.1]], 0.2, 0.04, O, 5),
      ...chain([[0, 1.3, 0.5], [0, 1.75, 0.8], [0, 2.0, 1.05]], 0.17, 0.13, O, 5),
      box(0.26, 0.26, 0.4, 0, 2.08, 1.15, O), box(0.2, 0.12, 0.5, 0, 2.1, 1.55, O), box(0.17, 0.07, 0.45, 0, 1.9, 1.5, D, 0.25),
      box(0.18, 0.05, 0.4, 0, 2.02, 1.56, IVORY),
      ...sides((s) => [
        box(0.05, 0.07, 0.06, s * 0.13, 2.14, 1.25, EYE),
        bar([s * 0.26, 1.15, -0.1], [s * 0.3, 0.7, 0.25], 0.17, O, 0.11, 5),
        bar([s * 0.3, 0.7, 0.25], [s * 0.3, 0.28, -0.15], 0.09, O, 0.07, 4),
        bar([s * 0.3, 0.28, -0.15], [s * 0.3, 0.06, 0.15], 0.07, D, 0.06, 4),
        box(0.16, 0.07, 0.34, s * 0.3, 0.04, 0.28, D), cone(0.05, 0.26, s * 0.22, 0.2, 0.4, BLACK, 4, 0.5),
        bar([s * 0.24, 1.1, 0.5], [s * 0.26, 0.85, 0.8], 0.05, O, 0.04, 4),
        team(box(0.05, 0.22, 0.42, s * 0.3, 1.02, 0.6, T)),
      ]),
      ...[-0.42, 0.36].map((z) => box(0.5, 0.06, 0.14, 0, 1.5, z, D)),
      team(box(0.08, 0.36, 0.55, 0, 2.38, 1.0, T, -0.3)), team(box(0.55, 0.06, 0.55, 0, 1.44, -2.0, T)),
      team(ell(0.33, 0.39, 0.3, 0, 1.2, -0.03, T)),
    ];
  },

  // the tyrant: a head the size of a cart, tiny arms, a tail like a tree trunk
  trex: () => {
    const G = 0x7a6a44, D = 0x4e4228, Y = 0xd9cf9a, M = 0x8a2f3a;
    const tail: V[] = [[0, 3.9, -1.6], [0, 3.6, -3.4], [0, 3.3, -5.0], [0, 3.2, -6.4], [0, 3.3, -7.4]];
    const p: Part[] = [
      ell(1.05, 1.25, 2.3, 0, 3.8, 0.2, G, 1),
      ell(0.8, 0.7, 2.0, 0, 3.0, 0.3, Y, 1),
      ...chain(tail, 0.95, 0.08, G, 7, true),
      ...chain([[0, 4.2, 1.9], [0, 4.9, 2.8], [0, 5.4, 3.4]], 0.85, 0.7, G, 7, true),
      loft([[3.0, 0.75, 4.9, 6.3, 0.7], [4.2, 0.72, 5.1, 6.4, 0.6], [5.6, 0.5, 5.2, 6.0, 0.45], [6.1, 0.42, 5.25, 5.8, 0.38]], G),
      loft([[3.1, 0.62, 4.5, 4.95], [4.4, 0.55, 4.2, 4.6], [5.8, 0.36, 3.9, 4.2]], D),
      loft([[3.2, 0.5, 4.9, 5.0], [5.6, 0.3, 4.2, 5.2]], M),
      ...sides((s) => [
        ...[0, 1, 2, 3, 4, 5].map((i) => cone(0.09, 0.4, s * (0.62 - i * 0.045), 4.95 + i * 0.03, 3.9 + i * 0.4, IVORY, 4, PI)),
        ...[0, 1, 2, 3, 4].map((i) => cone(0.08, 0.32, s * (0.5 - i * 0.04), 4.7 - i * 0.1, 3.9 + i * 0.42, IVORY, 4)),
        box(0.3, 0.25, 0.7, s * 0.55, 6.45, 3.8, D), box(0.06, 0.2, 0.28, s * 0.76, 6.0, 3.9, EYE), box(0.06, 0.12, 0.12, s * 0.45, 5.75, 6.0, BLACK),
        bar([s * 0.8, 3.5, 2.0], [s * 0.85, 2.9, 2.4], 0.16, G, 0.12), bar([s * 0.85, 2.9, 2.4], [s * 0.85, 2.7, 2.9], 0.11, G, 0.08),
        cone(0.05, 0.25, s * 0.78, 2.62, 3.0, BLACK, 4, 2.2), cone(0.05, 0.25, s * 0.92, 2.62, 3.0, BLACK, 4, 2.2),
        bar([s * 0.85, 3.7, -0.2], [s * 1.0, 2.1, 0.7], 0.7, G, 0.45, 7),
        bar([s * 1.0, 2.1, 0.7], [s * 1.0, 0.9, -0.3], 0.42, G, 0.28, 6),
        bar([s * 1.0, 0.9, -0.3], [s * 1.0, 0.25, 0.3], 0.28, D, 0.25, 5),
        box(0.6, 0.3, 1.1, s * 1.0, 0.15, 0.75, D),
        ...[-0.2, 0, 0.2].map((dx) => cone(0.09, 0.4, s * 1.0 + dx, 0.15, 1.45, BLACK, 4, PI / 2)),
      ]),
    ];
    // war paint: team rings round the body and down the tail
    for (const z of [-0.9, 0.2, 1.3]) { const k = Math.sqrt(1 - ((z - 0.2) / 2.3) ** 2); p.push(team(ell(1.09 * k, 1.29 * k, 0.26, 0, 3.8, z, T, 1))); }
    for (let i = 0; i < 4; i++) {
      const a = tail[i], b = tail[i + 1], r = 0.95 - (0.87 * (i + 0.5)) / 4;
      p.push(team(ell(r * 1.12, r * 1.12, 0.22, 0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, T)));
      if (i < 3) p.push(team(bar([0, a[1] + r * 0.9, a[2]], [0, b[1] + r * 0.75, b[2]], r * 0.5, T, r * 0.36, 4)));
    }
    p.push(team(ell(0.7, 0.3, 2.0, 0, 4.92, 0.2, T, 1)), team(ell(0.9, 0.9, 0.24, 0, 4.6, 2.4, T)), team(box(0.5, 0.1, 1.6, 0, 6.4, 4.5, T, 0.1)));
    return sc(p, 0.8);
  },

  // robed, antlered, with a gnarled staff
  druid: () => {
    const M = 0x4f7a3a, D = 0x35552a, BARK = 0x6a4a2c;
    return [
      team(cyl(0.3, 0.55, 1.25, 0, 0.63, 0, T, 7)),
      team(box(0.7, 0.6, 0.42, 0, 1.4, 0, T)),
      ell(0.6, 0.3, 0.45, 0, 1.62, -0.05, M),
      box(0.8, 1.1, 0.1, 0, 1.05, -0.32, D, -0.15),
      ...sides((s) => [
        team(bar([s * 0.42, 1.55, 0], [s * 0.55, 1.0, 0.3], 0.11, T, 0.13, 5)), ball(0.09, s * 0.55, 0.97, 0.32, SKIN),
        ...chain([[s * 0.14, 2.05, 0], [s * 0.4, 2.5, -0.05], [s * 0.5, 3.0, 0.05]], 0.05, 0.025, IVORY, 4),
        bar([s * 0.4, 2.5, -0.05], [s * 0.74, 2.75, 0.1], 0.035, IVORY, 0.015, 4), bar([s * 0.27, 2.28, -0.03], [s * 0.3, 2.6, 0.25], 0.035, IVORY, 0.015, 4),
        box(0.07, 0.07, 0.03, s * 0.1, 1.94, 0.21, BLACK),
      ]),
      box(0.4, 0.4, 0.4, 0, 1.9, 0, SKIN), cone(0.2, 0.6, 0, 1.5, 0.24, 0xe8e8e0, 5, PI),
      box(0.46, 0.2, 0.46, 0, 2.08, -0.02, M),
      bar([0.6, 0, 0.35], [0.6, 2.6, 0.35], 0.07, BARK, 0.05, 5), bar([0.6, 2.6, 0.35], [0.38, 2.9, 0.35], 0.05, BARK, 0.04, 5),
      ball(0.2, 0.52, 2.72, 0.35, 0x9aff6a), ball(0.12, 0.72, 2.3, 0.35, M),
    ];
  },

  // a walking oak: trunk legs, branch arms, a crown of leaves and team blossom
  treant: () => {
    const BARK = 0x6a4a2c, DB = 0x4a3520, L1 = 0x4f8a45, L2 = 0x3f7a3a, L3 = 0x6aa04a;
    const p: Part[] = [
      cyl(0.85, 1.15, 3.2, 0, 3.4, 0, BARK, 8),
      cyl(0.6, 0.85, 1.0, 0, 5.4, 0, BARK, 7),
      box(0.8, 0.34, 0.2, 0, 3.4, 1.02, BLACK), bar([0, 4.1, 0.95], [0, 3.85, 1.5], 0.14, DB, 0.06, 4),
      ell(1.9, 1.3, 1.9, 0, 6.7, 0, L1, 1), ball(1.2, 1.3, 6.2, 0.6, L2), ball(1.1, -1.3, 6.4, -0.5, L3), ball(1.0, 0.2, 7.6, -0.3, L3), ball(0.9, -0.6, 6.1, 1.1, L2), ball(0.9, 0.5, 6.0, -1.3, L1),
      bar([0.8, 7.2, 0.5], [1.9, 8.3, 0.9], 0.1, DB, 0.03, 4), bar([-0.9, 7.2, -0.2], [-1.8, 8.4, -0.8], 0.1, DB, 0.03, 4),
      team(cyl(1.02, 1.1, 0.5, 0, 2.9, 0, T, 8)),
      ...([[0, 8.0, 0.6], [1.5, 7.3, 0.3], [-1.3, 7.5, 0.4], [0.3, 7.7, -1.3], [-0.6, 7.0, 1.6], [1.2, 7.0, -1.2], [-1.5, 7.0, -1.2]] as V[]).map(([x, y, z]) => team(ball(0.5, x, y, z, T))),
      ball(0.2, 0.7, 2.3, 0.85, 0xe8d0b0, 0.5), ball(0.16, 0.9, 2.0, 0.7, 0xe8d0b0, 0.5),
    ];
    for (const s of [-1, 1]) {
      p.push(
        box(0.34, 0.24, 0.1, s * 0.38, 4.35, 0.98, 0xffc83a), box(0.5, 0.12, 0.16, s * 0.4, 4.62, 1.0, DB, 0, s * -0.3),
        bar([s * 0.55, 2.0, 0], [s * 0.9, 0, 0.1], 0.5, BARK, 0.65, 7),
        ...[[0.9, 0.7], [0.2, 1.1], [0.6, -0.8]].map(([dx, dz]) => bar([s * 0.9, 0.3, 0.1], [s * (0.9 + dx), 0, 0.1 + dz], 0.24, DB, 0.06, 5)),
        bar([s * 0.9, 4.6, 0], [s * 2.0, 3.6, 0.4], 0.38, BARK, 0.3, 6), bar([s * 2.0, 3.6, 0.4], [s * 2.3, 1.9, 1.2], 0.3, BARK, 0.24, 6),
        ball(0.34, s * 2.0, 3.6, 0.4, BARK), ball(0.5, s * 2.1, 4.1, 0.2, L2),
        ...[[-0.3, 0.3], [0.1, 0.6], [0.4, 0.2]].map(([dx, dz]) => bar([s * 2.3, 1.9, 1.2], [s * (2.3 + dx), 1.0, 1.2 + dz], 0.1, DB, 0.03, 4)),
        team(box(0.08, 1.1, 0.7, s * 1.5, 3.4, 0.25, T)),
      );
    }
    return p;
  },

  // bigger and shaggier than the elephant, with a hump and tusks that sweep right round
  mammoth: () => {
    const F = 0x6a4630, D = 0x4a2f20;
    return [
      ell(1.6, 1.7, 1.6, 0, 3.4, 0.7, F, 1),
      ell(1.4, 1.35, 1.7, 0, 2.7, -1.3, F, 1),
      ell(1.05, 1.25, 1.0, 0, 4.3, 2.5, F, 1),
      ell(0.6, 0.5, 0.6, 0, 5.45, 2.3, D),
      ...chain([[0, 3.7, 3.3], [0, 2.6, 3.8], [0, 1.4, 3.9], [0, 0.6, 3.7], [0, 0.45, 4.2]], 0.45, 0.16, F, 6, true),
      ...sides((s) => [
        ...chain([[s * 0.5, 3.3, 3.2], [s * 1.1, 2.2, 4.2], [s * 1.5, 1.9, 5.4], [s * 1.2, 2.6, 6.4], [s * 0.5, 3.6, 6.6]], 0.28, 0.05, IVORY, 6, true),
        team(ball(0.36, s * 1.1, 2.2, 4.2, T)),
        box(0.1, 0.7, 0.6, s * 1.08, 4.4, 2.0, D, 0, 0, s * -0.5),
        cyl(0.5, 0.6, 2.2, s * 0.95, 1.1, 1.3, D, 7), cyl(0.48, 0.56, 1.8, s * 0.9, 0.9, -1.9, D, 7),
        box(0.25, 1.2, 2.8, s * 1.42, 2.0, -0.2, D),
        box(0.1, 0.1, 0.06, s * 0.75, 4.5, 3.3, BLACK),
        cyl(0.06, 0.06, 2.6, s * 0.9, 5.6, 0.2, DARKWOOD, 4), team(box(0.06, 0.9, 1.2, s * 0.9, 6.4, -0.45, T)), ball(0.18, s * 0.9, 7.0, 0.2, IVORY),
      ]),
      box(1.7, 0.7, 3.0, 0, 1.55, -0.3, D),
      bar([0, 3.2, -2.9], [0, 1.9, -3.2], 0.1, D, 0.05, 4),
      team(ell(1.68, 1.78, 0.95, 0, 3.4, 0.6, T, 1)),
      team(box(0.9, 0.1, 1.0, 0, 5.3, 3.1, T, 0.85)),
    ];
  },

  // a hill of shell on four stumps; the plates on the shell are team colour
  tortoise: () => {
    const SH = 0x6a5a34, SD = 0x4a4026, SK = 0x7a8a52, SKD = 0x5a6a3c;
    const p: Part[] = [
      ell(2.0, 1.7, 2.4, 0, 1.3, -0.2, SH, 1),
      ell(2.12, 0.35, 2.52, 0, 1.1, -0.2, SD, 1),
      ell(1.7, 0.5, 2.0, 0, 0.8, -0.2, 0xb8a86a),
      team(ell(0.8, 0.3, 0.95, 0, 2.9, -0.2, T)),
      ...chain([[0, 1.0, 2.0], [0, 1.5, 2.9], [0, 2.2, 3.5]], 0.5, 0.42, SK, 7, true),
      ell(0.55, 0.5, 0.75, 0, 2.45, 4.0, SK, 1), box(0.5, 0.25, 0.3, 0, 2.3, 4.6, SKD),
      cone(0.3, 0.9, 0, 0.8, -2.9, SK, 5, -PI / 2),
      cyl(0.05, 0.05, 2.2, 0, 4.0, -0.2, DARKWOOD, 4), team(box(0.06, 0.8, 1.2, 0, 4.7, -0.85, T)),
    ];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2 + PI / 6; p.push(team(ell(0.62, 0.26, 0.72, 1.29 * Math.cos(a), 2.55, -0.2 + 1.54 * Math.sin(a), T))); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; p.push(ell(0.5, 0.22, 0.56, 1.86 * Math.cos(a), 1.9, -0.2 + 2.23 * Math.sin(a), SD)); }
    for (const s of [-1, 1]) {
      p.push(cyl(0.5, 0.6, 1.1, s * 1.5, 0.55, 1.3, SK, 7), cyl(0.5, 0.6, 1.1, s * 1.5, 0.55, -1.6, SK, 7),
        box(0.9, 0.2, 0.5, s * 1.55, 0.1, 1.7, SKD), box(0.9, 0.2, 0.5, s * 1.55, 0.1, -1.9, SKD),
        box(0.08, 0.1, 0.1, s * 0.5, 2.6, 4.25, BLACK));
    }
    return p;
  },

  // slender, with a great rack of antlers
  stag: () => {
    const B = 0xa8743c, D = 0x6a4424, W = 0xf0e8d8;
    return [
      ell(0.34, 0.38, 0.75, 0, 1.35, 0, B),
      ell(0.3, 0.36, 0.3, 0, 1.4, 0.55, D),
      bar([0, 1.5, 0.6], [0, 2.2, 0.95], 0.2, B, 0.14, 5),
      box(0.24, 0.26, 0.36, 0, 2.3, 1.05, B), box(0.16, 0.15, 0.3, 0, 2.22, 1.33, D), box(0.1, 0.07, 0.05, 0, 2.26, 1.5, BLACK),
      box(0.14, 0.24, 0.1, 0, 1.5, -0.78, W),
      ...sides((s) => [
        box(0.2, 0.1, 0.06, s * 0.22, 2.4, 0.92, B, 0, s * 0.4),
        ...chain([[s * 0.09, 2.42, 0.95], [s * 0.5, 2.9, 0.75], [s * 0.75, 3.4, 0.9]], 0.06, 0.035, IVORY, 4),
        bar([s * 0.3, 2.66, 0.85], [s * 0.35, 3.0, 1.2], 0.04, IVORY, 0.012, 4),
        bar([s * 0.5, 2.9, 0.75], [s * 0.88, 3.05, 1.0], 0.04, IVORY, 0.012, 4),
        bar([s * 0.62, 3.15, 0.82], [s * 0.5, 3.55, 1.15], 0.04, IVORY, 0.012, 4),
        bar([s * 0.2, 1.2, 0.5], [s * 0.2, 0, 0.55], 0.075, B, 0.05, 4),
        bar([s * 0.22, 1.25, -0.5], [s * 0.24, 0.6, -0.7], 0.1, B, 0.06, 4), bar([s * 0.24, 0.6, -0.7], [s * 0.22, 0, -0.55], 0.06, D, 0.05, 4),
        box(0.04, 0.06, 0.06, s * 0.125, 2.34, 1.12, BLACK),
      ]),
      team(ell(0.37, 0.41, 0.42, 0, 1.36, -0.05, T)), team(cyl(0.2, 0.23, 0.16, 0, 1.75, 0.72, T, 6, 0.45)),
    ];
  },

  // a small dark bat with ragged team-coloured wings
  bats: () => {
    const B = 0x2c2230;
    return sc([
      ell(0.12, 0.12, 0.18, 0, 0.15, 0, B), ball(0.1, 0, 0.2, 0.2, B),
      ...sides((s) => [
        cone(0.05, 0.18, s * 0.07, 0.35, 0.2, B, 4), box(0.03, 0.03, 0.02, s * 0.05, 0.22, 0.29, 0xff8a3a),
        team(wing(s, [[0.08, 0.14, -0.2, 0.16], [0.45, 0.2, -0.1, 0.3]], 0.02, T)),
        team(wing(s, [[0.45, 0.2, -0.22, 0.3], [0.85, 0.02, -0.08, 0.2]], 0.02, T)),
        box(0.03, 0.03, 0.42, s * 0.45, 0.31, 0.0, B),
      ]),
    ], 1.3);
  },

  // armoured, pincers out front, the sting arched high over its back
  wildscorpion: () => {
    const A = 0x8a5a2a, D = 0x4a2f18;
    const p: Part[] = [
      ell(0.75, 0.35, 1.0, 0, 0.7, 0.2, A, 1),
      team(box(0.9, 0.1, 0.9, 0, 1.0, 0.2, T)),
      box(1.2, 0.4, 0.42, 0, 0.72, -0.55, D), team(box(1.0, 0.42, 0.42, 0, 0.74, -0.97, T)), box(0.8, 0.4, 0.42, 0, 0.72, -1.39, D),
      ...chain([[0, 0.8, -1.5], [0, 1.6, -2.1], [0, 2.6, -2.0], [0, 3.2, -1.2], [0, 3.1, -0.2]], 0.26, 0.18, A, 6, true),
      team(ball(0.34, 0, 3.0, 0.1, T)), cone(0.11, 0.7, 0, 2.62, 0.46, BLACK, 5, 2.5),
    ];
    for (const s of [-1, 1]) {
      p.push(
        bar([s * 0.5, 0.7, 1.0], [s * 1.1, 0.8, 1.7], 0.14, A, 0.12, 5), bar([s * 1.1, 0.8, 1.7], [s * 0.9, 0.85, 2.4], 0.13, A, 0.2, 5),
        team(ell(0.32, 0.22, 0.5, s * 0.85, 0.85, 2.8, T)),
        cone(0.12, 0.7, s * 1.0, 0.85, 3.35, D, 4, PI / 2), cone(0.1, 0.6, s * 0.66, 0.85, 3.3, D, 4, PI / 2),
        box(0.07, 0.07, 0.05, s * 0.2, 0.95, 1.1, BLACK),
      );
      for (let i = 0; i < 4; i++) {
        const hip: V = [s * 0.6, 0.7, 0.6 - i * 0.4], knee: V = [s * 1.15, 1.1, 0.7 - i * 0.5], foot: V = [s * 1.4, 0, 0.75 - i * 0.6];
        p.push(bar(hip, knee, 0.08, A, 0.07, 4), bar(knee, foot, 0.07, D, 0.03, 4));
      }
    }
    return p;
  },

  // a round body under a fan of long quills
  porcupine: () => {
    const B = 0x4a3a2c, D = 0x2e241c;
    const p: Part[] = [
      ell(0.42, 0.38, 0.55, 0, 0.48, 0, B), ell(0.22, 0.2, 0.28, 0, 0.42, 0.62, D), ball(0.06, 0, 0.42, 0.9, PINK),
      box(0.04, 0.04, 0.03, -0.1, 0.5, 0.82, BLACK), box(0.04, 0.04, 0.03, 0.1, 0.5, 0.82, BLACK),
      box(0.6, 0.12, 0.16, 0, 0.06, 0.3, D), box(0.6, 0.12, 0.16, 0, 0.06, -0.3, D),
    ];
    for (let row = 0; row < 3; row++) for (let k = -2; k <= 2; k++) {
      const a = k * 0.5, b = 0.35 + row * 0.45, dx = Math.sin(a), dy = Math.cos(a) * Math.cos(b), dz = -Math.cos(a) * Math.sin(b);
      const z = 0.25 - row * 0.28, len = 0.95, q = bar([dx * 0.3, 0.5 + dy * 0.3, z + dz * 0.3], [dx * len, 0.5 + dy * len, z + dz * len], 0.06, IVORY, 0.008, 4);
      p.push((row + k) % 2 === 0 ? team(q) : q);
    }
    return p;
  },

  // leathery wings seven metres across, a long beak and a head crest
  pterodactyl: () => {
    const B = 0xb07a4a, D = 0x7a4a2a, Y = 0xe8d9a0;
    return [
      ell(0.4, 0.36, 0.9, 0, 0.4, 0, B),
      bar([0, 0.5, 0.7], [0, 0.9, 1.4], 0.18, B, 0.14, 5),
      box(0.3, 0.32, 0.5, 0, 1.0, 1.6, B),
      cone(0.14, 1.5, 0, 0.94, 2.55, Y, 4, PI / 2 + 0.08), cone(0.09, 1.1, 0, 0.8, 2.3, D, 4, PI / 2 + 0.2),
      team(cone(0.18, 1.5, 0, 1.44, 0.8, T, 4, -1.1)),
      ...sides((s) => [
        box(0.05, 0.08, 0.08, s * 0.15, 1.08, 1.72, EYE),
        bar([s * 0.3, 0.55, 0.4], [s * 1.6, 0.92, 0.75], 0.09, D, 0.07, 4), bar([s * 1.6, 0.92, 0.75], [s * 3.6, 0.72, -0.3], 0.07, D, 0.03, 4),
        team(wing(s, [[0.3, 0.7, -0.9, 0.5], [1.6, 0.8, -0.5, 0.85], [3.6, -0.2, -0.45, 0.65]], 0.05, T)),
        ...[0.9, 2.2].map((x) => wing(s, [[x, 0.7, -0.75, 0.57 + x * 0.12], [x + 0.25, 0.7, -0.7, 0.6 + x * 0.12]], 0.05, D)),
        bar([s * 0.2, 0.3, -0.7], [s * 0.3, 0.2, -1.5], 0.07, B, 0.04, 4),
        cone(0.06, 0.22, s * 1.6, 0.92, 0.95, BLACK, 4, PI / 2),
      ]),
      cone(0.1, 0.7, 0, 0.4, -1.2, B, 4, -PI / 2),
    ];
  },
};

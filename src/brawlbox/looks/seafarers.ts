// Brawlbox looks: Seafarers. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import * as THREE from 'three';
import { ball, box, cone, cyl, place, team, T, BLACK, DARKWOOD, GOLD, IRON, SKIN, STEEL, WOOD, type ModelSet, type Part } from '../parts';

type V = [number, number, number];
const PI = Math.PI;
const UP = new THREE.Vector3(0, 1, 0);
const IVORY = 0xe8e2d0, SHIRT = 0xf0ece0, NAVY = 0x2a2a3a, BRASS = 0xb8863a, FOAM = 0xe6f2f6, ROPE = 0xc8b078, GUN = 0x2e2e34;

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
/** The cross-section of a loft at z: [half width on top, bottom y, top y, half width below]. */
function at(secs: Sec[], z: number): [number, number, number, number] {
  let i = 0;
  while (i < secs.length - 2 && z > secs[i + 1][0]) i++;
  const a = secs[i], b = secs[i + 1], t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  const m = (k: 1 | 2 | 3 | 4) => { const av = a[k] ?? a[1], bv = b[k] ?? b[1]; return av + (bv - av) * t; };
  return [m(1), m(2), m(3), m(4)];
}
/** A band round a hull, `out` proud of it, from `down0` to `down1` below its top edge. */
function strip(secs: Sec[], down0: number, down1: number, out: number, color: number): Part {
  return loft(secs.map(([z, w, y0, y1, wb = w]) => {
    const f = (y: number) => wb + (w - wb) * ((y - y0) / (y1 - y0)), ya = y1 - down0, yb = y1 - down1;
    return [z, f(yb) + out, ya, yb, f(ya) + out] as Sec;
  }), color);
}
/** A flat wing out to one side (s = -1 left, 1 right): sections of [x out from the body, front z, back z, y]. */
function wing(s: number, secs: [x: number, zf: number, zb: number, y: number][], th: number, color: number): Part {
  const p = loft(secs.map(([x, zf, zb, y]) => [x, (zf - zb) / 2, y, y + th, (zf - zb) / 2, (-s * (zf + zb)) / 2] as Sec), color);
  p.geo.rotateY((s * PI) / 2);
  return p;
}
/** A four-sided pyramid roof, square to the axes. */
function pyr(r: number, h: number, x: number, y: number, z: number, color: number): Part {
  const g = new THREE.ConeGeometry(r, h, 4); g.rotateY(PI / 4); g.translate(x, y, z);
  return { geo: g, color };
}
const sides = (f: (s: number) => Part | Part[]): Part[] => [-1, 1].flatMap((s) => f(s));
const sc = (ps: Part[], s: number) => { for (const p of ps) p.geo.scale(s, s, s); return ps; };
const mv = (ps: Part[], x: number, y: number, z: number) => { for (const p of ps) p.geo.translate(x, y, z); return ps; };

/** A plain sailor, 1.9 m: [0,1] legs, [2] chest, [3,4] arms (left, right), [5,6] hands, [7] head. `top` T makes the shirt team colour. */
function fig(top: number, pants: number, skin = SKIN): Part[] {
  const tc = (p: Part) => (top === T ? team(p) : p);
  return [
    box(0.26, 0.72, 0.28, -0.16, 0.36, 0, pants), box(0.26, 0.72, 0.28, 0.16, 0.36, 0, pants),
    tc(box(0.74, 0.8, 0.44, 0, 1.12, 0, top)),
    tc(box(0.2, 0.66, 0.22, -0.48, 1.16, 0.02, top)), tc(box(0.2, 0.66, 0.22, 0.48, 1.16, 0.02, top)),
    box(0.2, 0.16, 0.22, -0.48, 0.78, 0.04, skin), box(0.2, 0.16, 0.22, 0.48, 0.78, 0.04, skin),
    box(0.44, 0.44, 0.44, 0, 1.78, 0, skin),
  ];
}
const eyes = (y = 1.82, z = 0.23) => [box(0.07, 0.07, 0.03, -0.1, y, z, BLACK), box(0.07, 0.07, 0.03, 0.1, y, z, BLACK)];

export const MODELS: ModelSet = {
  // striped shirt, team bandana, eyepatch and a broad cutlass
  deckhand: () => [
    ...fig(SHIRT, NAVY),
    team(box(0.76, 0.13, 0.46, 0, 1.0, 0, T)), team(box(0.76, 0.13, 0.46, 0, 1.3, 0, T)),
    team(box(0.78, 0.14, 0.48, 0, 0.78, 0, T)),
    team(box(0.5, 0.2, 0.5, 0, 1.96, 0, T)), team(box(0.12, 0.34, 0.12, 0.22, 1.82, -0.3, T, 0, -0.3)),
    box(0.16, 0.1, 0.03, -0.1, 1.82, 0.23, BLACK), box(0.07, 0.07, 0.03, 0.1, 1.82, 0.23, BLACK),
    box(0.07, 0.8, 0.2, 0.52, 1.3, 0.38, STEEL, 0.5), box(0.07, 0.34, 0.16, 0.52, 1.72, 0.68, STEEL, 0.9),
    ball(0.13, 0.52, 0.92, 0.16, BRASS),
  ],

  // long team coat, black tricorn, a musket nearly as tall as he is
  buccaneer: () => [
    ...fig(T, 0x2a2a32),
    team(box(0.84, 0.55, 0.54, 0, 0.6, -0.02, T)),
    box(0.14, 0.86, 0.47, 0, 1.12, 0, SHIRT, 0, 0.7),
    cyl(0.58, 0.58, 0.08, 0, 2.05, 0, BLACK, 3), cyl(0.22, 0.27, 0.22, 0, 2.14, 0, BLACK, 6),
    team(bar([-0.2, 2.1, -0.1], [-0.36, 2.6, -0.42], 0.08, T, 0.02, 4)),
    ...eyes(),
    bar([0.5, 0.9, -0.1], [0.42, 2.0, 1.5], 0.05, DARKWOOD, 0.04, 4), bar([0.44, 1.72, 1.12], [0.41, 2.12, 1.66], 0.035, IRON, 0.035, 4),
    box(0.1, 0.34, 0.16, 0.5, 0.86, -0.16, DARKWOOD, 0.9),
  ],

  // oilskins and a sou'wester in team colour, a huge harpoon held overhead
  harpooner: () => {
    const f = fig(T, 0x4a3a28);
    f.splice(4, 1); f.splice(5, 1);
    return sc([
      ...f,
      team(box(0.86, 0.6, 0.56, 0, 0.62, -0.02, T)),
      team(bar([0.48, 1.45, 0], [0.56, 2.15, 0.1], 0.12, T, 0.11, 5)), ball(0.11, 0.56, 2.24, 0.1, SKIN),
      team(cyl(0.3, 0.34, 0.2, 0, 2.08, 0, T, 7)), team(cyl(0.58, 0.62, 0.06, 0, 1.99, -0.08, T, 8)),
      box(0.42, 0.3, 0.1, 0, 1.62, 0.22, 0xd8d8d0),
      ...eyes(),
      bar([0.56, 2.18, -1.5], [0.56, 2.42, 1.5], 0.055, DARKWOOD, 0.055, 4), cone(0.13, 0.6, 0.56, 2.44, 1.78, STEEL, 4, PI / 2 - 0.08),
      box(0.34, 0.04, 0.14, 0.56, 2.41, 1.45, STEEL),
      cyl(0.26, 0.26, 0.1, -0.2, 1.2, -0.28, ROPE, 7, PI / 2),
    ], 1.1);
  },

  // a ship's boy running with a powder keg over his head, fuse lit
  powdermonkey: () => {
    const f = fig(SHIRT, 0x5b4636).filter((_, i) => i < 3 || i === 7);
    return sc([
      ...f,
      ...sides((s) => bar([s * 0.42, 1.45, 0], [s * 0.4, 2.2, 0.05], 0.1, SKIN, 0.09, 4)),
      cyl(0.52, 0.4, 0.5, 0, 2.5, 0.05, WOOD, 8), cyl(0.4, 0.52, 0.5, 0, 3.0, 0.05, WOOD, 8),
      team(cyl(0.48, 0.44, 0.12, 0, 2.38, 0.05, T, 8)), team(cyl(0.44, 0.48, 0.12, 0, 3.12, 0.05, T, 8)), team(cyl(0.54, 0.54, 0.1, 0, 2.75, 0.05, T, 8)),
      cyl(0.3, 0.3, 0.04, 0, 3.27, 0.05, DARKWOOD, 8),
      bar([0.1, 3.25, 0.05], [0.3, 3.6, 0.15], 0.03, ROPE, 0.03, 4), ball(0.13, 0.32, 3.68, 0.16, 0xffb03a), ball(0.07, 0.38, 3.84, 0.2, 0xfff0a0),
      team(box(0.48, 0.18, 0.48, 0, 1.96, 0, T)),
      ...eyes(),
    ], 0.7);
  },

  // canvas suit, a great copper helmet, lead boots and an air hose
  diver: () => {
    const C = 0xb8a070, CU = 0xb87a3a, GL = 0x1c3a4a;
    return sc([
      box(0.32, 0.7, 0.34, -0.2, 0.45, 0, C), box(0.32, 0.7, 0.34, 0.2, 0.45, 0, C),
      box(0.38, 0.2, 0.5, -0.2, 0.1, 0.05, IRON), box(0.38, 0.2, 0.5, 0.2, 0.1, 0.05, IRON),
      box(0.9, 0.8, 0.56, 0, 1.15, 0, C),
      team(box(1.0, 0.36, 0.66, 0, 1.5, 0, T)), team(box(0.5, 0.4, 0.08, 0, 1.15, 0.3, T)),
      team(box(0.94, 0.14, 0.6, 0, 0.8, 0, T)),
      ...sides((s) => [box(0.26, 0.7, 0.28, s * 0.6, 1.15, 0.02, C), ball(0.16, s * 0.6, 0.74, 0.04, 0x5a4a3a), cyl(0.12, 0.12, 0.1, s * 0.44, 2.04, 0.05, GL, 6, 0, PI / 2)]),
      ell(0.5, 0.5, 0.5, 0, 2.04, 0, CU, 1),
      cyl(0.26, 0.26, 0.1, 0, 2.04, 0.44, BRASS, 8, PI / 2), cyl(0.19, 0.19, 0.12, 0, 2.04, 0.46, GL, 8, PI / 2),
      cyl(0.1, 0.12, 0.14, 0, 2.56, 0, BRASS, 6),
      ...chain([[0, 2.45, -0.2], [0, 2.3, -0.7], [0.2, 1.0, -0.8], [0.3, 0.1, -1.0]], 0.05, 0.05, BLACK, 4),
      bar([0.62, 0.7, 0.2], [0.62, 2.1, 0.7], 0.06, STEEL, 0.06, 4), box(0.1, 0.34, 0.12, 0.62, 2.22, 0.62, STEEL, 0.35), box(0.1, 0.34, 0.12, 0.62, 2.12, 0.88, STEEL, 0.35),
    ], 1.2);
  },

  // a giant of a man with a ship's anchor over his shoulder
  bosun: () => {
    const SK = 0xd9a06a;
    const top: V = [0.9, 4.3, -0.7], d: V = [0, 0.84, -0.54];
    return [
      ...sides((s) => [
        team(bar([s * 0.4, 1.5, 0], [s * 0.45, 0.25, 0], 0.36, T, 0.26, 6)),
        box(0.5, 0.25, 0.75, s * 0.45, 0.12, 0.12, BLACK),
        ell(0.42, 0.42, 0.42, s * 0.95, 2.75, 0, SK),
        box(0.07, 0.07, 0.04, s * 0.12, 3.36, 0.3, BLACK),
        // the anchor's flukes
        ...chain([top, [top[0] + s * 0.6, top[1] - d[1] * 0.1, top[2] - d[2] * 0.1], [top[0] + s * 1.05, top[1] - d[1] * 0.45, top[2] - d[2] * 0.45], [top[0] + s * 1.3, top[1] - d[1] * 1.0, top[2] - d[2] * 1.0]], 0.14, 0.09, IRON, 5, true),
        ell(0.12, 0.3, 0.26, top[0] + s * 1.34, top[1] - d[1] * 1.05, top[2] - d[2] * 1.05, IRON),
      ]),
      ell(0.95, 0.85, 0.8, 0, 2.0, 0.1, SK, 1),
      ell(0.9, 0.6, 0.6, 0, 2.7, 0, SK, 1),
      team(cyl(0.88, 0.94, 0.34, 0, 1.5, 0.05, T, 8)), box(0.3, 0.3, 0.1, 0, 1.5, 0.92, BRASS),
      team(box(0.3, 1.5, 0.08, -0.25, 2.3, 0.72, T, 0.05, -0.6)),
      box(0.5, 0.5, 0.5, 0, 3.3, 0.05, SK), box(0.52, 0.4, 0.3, 0, 3.08, 0.2, BLACK),
      team(box(0.56, 0.22, 0.56, 0, 3.52, 0.05, T)), team(box(0.14, 0.4, 0.14, 0.26, 3.36, -0.3, T, 0, -0.3)),
      bar([0.95, 2.75, 0], [1.25, 2.0, 0.3], 0.3, SK, 0.26, 6), bar([1.25, 2.0, 0.3], [0.9, 1.9, 0.85], 0.26, SK, 0.24, 6), ball(0.26, 0.9, 1.9, 0.9, SK),
      bar([-0.95, 2.75, 0], [-1.2, 1.9, 0.2], 0.3, SK, 0.26, 6), bar([-1.2, 1.9, 0.2], [-1.0, 1.4, 0.7], 0.26, SK, 0.24, 6), ball(0.26, -1.0, 1.36, 0.74, SK),
      team(cyl(0.28, 0.28, 0.16, -1.08, 1.6, 0.5, T, 6, 0.6)),
      bar([0.9, 1.5, 1.1], top, 0.11, IRON, 0.11, 5), ball(0.2, top[0], top[1], top[2], IRON),
      bar([0.3, 2.25, 0.62], [1.5, 2.25, 0.62], 0.06, IRON, 0.06, 4),
      { geo: place(new THREE.TorusGeometry(0.2, 0.05, 4, 8), 0.9, 1.34, 1.2, 0, 0, PI / 2), color: IRON },
    ];
  },

  // twice the size of his crew: a tricorn like a sail, a plume, a hook, a peg leg and a parrot
  piratecaptain: () => {
    const f = fig(T, 0x2a2a32).slice(1);
    return sc([
      ...f,
      bar([-0.16, 0.72, 0], [-0.16, 0, 0], 0.07, WOOD, 0.05, 5),
      box(0.3, 0.3, 0.36, 0.16, 0.15, 0.04, BLACK),
      team(box(0.9, 0.75, 0.3, 0, 0.5, -0.22, T, 0.12)),
      ...sides((s) => [team(box(0.2, 0.7, 0.42, s * 0.4, 0.52, -0.02, T)), box(0.08, 0.8, 0.05, s * 0.2, 1.12, 0.23, GOLD), box(0.3, 0.1, 0.32, s * 0.48, 1.54, 0.02, GOLD)]),
      box(0.3, 0.2, 0.08, 0, 1.42, 0.23, SHIRT),
      box(0.8, 0.14, 0.48, 0, 0.8, 0, BLACK), box(0.16, 0.16, 0.05, 0, 0.8, 0.25, GOLD),
      box(0.46, 0.34, 0.2, 0, 1.6, 0.2, BLACK), cone(0.2, 0.4, 0, 1.3, 0.26, BLACK, 4, PI),
      box(0.16, 0.1, 0.03, -0.1, 1.84, 0.23, BLACK), box(0.07, 0.07, 0.03, 0.1, 1.84, 0.23, BLACK),
      cyl(0.95, 0.95, 0.1, 0, 2.06, 0, BLACK, 3), cyl(0.3, 0.36, 0.34, 0, 2.22, 0, BLACK, 6),
      team(cyl(0.37, 0.37, 0.1, 0, 2.14, 0, T, 6)),
      ball(0.14, 0, 2.22, 0.36, IVORY), box(0.34, 0.05, 0.05, 0, 2.12, 0.42, IVORY, 0, 0.5), box(0.34, 0.05, 0.05, 0, 2.12, 0.42, IVORY, 0, -0.5),
      ...chain([[0.25, 2.25, -0.1], [0.55, 2.8, -0.4], [0.5, 3.15, -0.9], [0.2, 3.0, -1.4]], 0.17, 0.06, T, 5, true).map(team),
      cyl(0.1, 0.12, 0.14, -0.48, 0.72, 0.04, STEEL, 6), bar([-0.48, 0.66, 0.04], [-0.48, 0.45, 0.2], 0.03, STEEL), bar([-0.48, 0.45, 0.2], [-0.48, 0.58, 0.38], 0.03, STEEL, 0.01),
      box(0.08, 1.1, 0.24, 0.52, 1.45, 0.45, STEEL, 0.5), box(0.08, 0.44, 0.2, 0.52, 2.0, 0.84, STEEL, 0.9), ball(0.15, 0.52, 0.95, 0.16, GOLD),
      ell(0.1, 0.14, 0.12, -0.5, 1.78, 0, 0x3aa86a), ball(0.08, -0.5, 1.95, 0.05, 0x3aa86a), cone(0.04, 0.1, -0.5, 1.93, 0.15, 0xf2c531, 4, PI / 2 + 0.5), box(0.05, 0.3, 0.04, -0.5, 1.62, -0.12, 0xd0405a, -0.3),
    ], 1.7);
  },

  // sat in a giant clam shell, a team-coloured tail curling out front, a glowing pearl held high
  mermaid: () => {
    const SH = 0xf2d0d0, SHD = 0xd9a8b0, HAIR = 0xf08aa8;
    return [
      ell(0.62, 0.2, 0.58, 0, 0.22, 0, SH), ell(0.5, 0.08, 0.46, 0, 0.37, 0, 0x9ad8e8),
      ...[-2, -1, 0, 1, 2].map((k) => bar([k * 0.1, 0.3, -0.42], [k * 0.36, 1.4 - Math.abs(k) * 0.14, -0.66], 0.1, k % 2 ? SHD : SH, 0.22, 4)),
      bar([0, 0.42, 0.0], [0, 1.1, -0.08], 0.17, SKIN, 0.15, 5),
      team(box(0.36, 0.14, 0.26, 0, 0.98, -0.05, T)),
      ball(0.19, 0, 1.36, -0.08, SKIN), ...eyes(1.38, 0.08).map((e) => { e.geo.scale(0.7, 0.7, 1); e.geo.translate(0, 0.41, 0); return e; }),
      ell(0.24, 0.2, 0.22, 0, 1.46, -0.14, HAIR), box(0.36, 0.7, 0.12, 0, 1.05, -0.24, HAIR),
      ...chain([[0, 0.45, 0.05], [0.12, 0.42, 0.55], [0.32, 0.6, 0.9], [0.4, 1.0, 1.02]], 0.19, 0.07, T, 5, true).map(team),
      ...sides((s) => team(box(0.36, 0.04, 0.24, 0.4 + s * 0.17, 1.1, 1.04, T, 0, s * 0.5))),
      bar([0.2, 1.12, -0.06], [0.45, 1.5, 0.15], 0.05, SKIN), ball(0.15, 0.48, 1.66, 0.18, 0xbff5ff),
      bar([-0.2, 1.12, -0.06], [-0.4, 0.8, 0.15], 0.05, SKIN),
    ];
  },

  // a small bright parrot: team body and wings, yellow wing tips, long tail feathers
  parrots: () => sc([
    team(ell(0.13, 0.13, 0.26, 0, 0.18, 0, T)), team(ball(0.13, 0, 0.27, 0.24, T)),
    cone(0.07, 0.2, 0, 0.22, 0.4, 0x2a2a2e, 4, PI / 2 + 0.7),
    ...sides((s) => [
      ball(0.05, s * 0.09, 0.3, 0.3, 0xf4f0e6),
      team(wing(s, [[0.08, 0.2, -0.16, 0.2], [0.5, 0.16, -0.2, 0.32]], 0.03, T)),
      wing(s, [[0.5, 0.16, -0.2, 0.32], [0.9, -0.02, -0.24, 0.26]], 0.03, 0xf2d24a),
    ]),
    box(0.07, 0.03, 0.6, 0, 0.16, -0.5, 0xf2903a), box(0.06, 0.03, 0.5, -0.08, 0.15, -0.42, 0x2ab8c8, 0, 0, 0.2), box(0.06, 0.03, 0.5, 0.08, 0.15, -0.42, 0x2ab8c8, 0, 0, -0.2),
  ], 1.2),

  // a wide flat shell and two raised claws in team colour, one much bigger than the other
  crab: () => {
    const C = 0xd9643a, D = 0xa8442a, L = 0xf0c8a0;
    const p: Part[] = [
      ell(0.8, 0.3, 0.55, 0, 0.62, 0, C, 1), ell(0.7, 0.16, 0.48, 0, 0.48, 0, L),
      team(ell(0.52, 0.12, 0.36, 0, 0.87, -0.03, T)),
    ];
    for (const s of [-1, 1]) {
      const k = s > 0 ? 1.4 : 1, cx = s * 0.95, cy = 1.3, cz = 1.05;
      p.push(
        bar([s * 0.2, 0.8, 0.4], [s * 0.24, 1.1, 0.55], 0.03, D), ball(0.07, s * 0.24, 1.14, 0.56, BLACK),
        bar([s * 0.6, 0.62, 0.35], [cx, 0.95, 0.85], 0.1, C, 0.12), bar([cx, 0.95, 0.85], [cx, cy, cz], 0.12, C, 0.14),
        team(ell(0.26 * k, 0.26 * k, 0.4 * k, cx, cy, cz, T)),
        team(cone(0.13 * k, 0.6 * k, cx, cy + 0.26 * k, cz + 0.45 * k, T, 4, 1.1)),
        cone(0.1 * k, 0.5 * k, cx, cy - 0.12 * k, cz + 0.5 * k, D, 4, PI / 2 + 0.15),
      );
      for (let i = 0; i < 4; i++) {
        const z = 0.3 - i * 0.22;
        const hip: V = [s * 0.65, 0.6, z], knee: V = [s * 1.1, 0.95, z * 1.5 - 0.05], foot: V = [s * 1.3, 0, z * 1.8 - 0.1];
        p.push(bar(hip, knee, 0.07, C, 0.06, 4), bar(knee, foot, 0.06, D, 0.02, 4));
      }
    }
    return p;
  },

  // swims through the ground: only the back, a tall team-coloured fin and the tail tip show
  landshark: () => {
    const G = 0x6a7a8a, D = 0x4a5868, DIRT = 0x6a4a2c, DIRT2 = 0x8a6a44;
    return [
      ell(0.5, 0.42, 1.6, 0, 0.06, 0, G, 1),
      ell(0.42, 0.36, 0.6, 0, 0.12, 1.3, G),
      team(loft([[-0.75, 0.05, 0.3, 0.5], [-0.65, 0.07, 0.3, 1.85], [-0.3, 0.09, 0.3, 1.5], [0.6, 0.07, 0.3, 0.42]], T)),
      loft([[-2.45, 0.03, 0.0, 0.2], [-2.35, 0.05, 0.0, 1.05], [-1.8, 0.06, 0.0, 0.2]], D),
      team(ell(0.36, 0.12, 0.45, 0, 0.42, 0.95, T)),
      box(0.56, 0.07, 0.06, 0, 0.14, 1.84, IVORY),
      ...sides((s) => [
        box(0.05, 0.07, 0.09, s * 0.33, 0.3, 1.45, BLACK),
        ell(0.5, 0.22, 0.4, s * 0.6, 0.05, 1.4, DIRT), ell(0.45, 0.2, 0.5, s * 0.66, 0.05, 0.4, DIRT2), ell(0.35, 0.15, 0.4, s * 0.55, 0.04, -0.9, DIRT),
        ball(0.1, s * 0.9, 0.3, 1.0, DIRT2),
      ]),
    ];
  },

  // a longboat full of rowers that charges over the ground
  rowboat: () => {
    const H: Sec[] = [[-2.1, 0.5, 0.35, 0.95, 0.3], [-1.5, 0.72, 0.15, 0.9, 0.45], [0.5, 0.75, 0.1, 0.9, 0.5], [1.8, 0.4, 0.25, 1.0, 0.2], [2.5, 0.04, 0.7, 1.15, 0.02]];
    const p: Part[] = [
      loft(H, WOOD),
      team(strip(H, 0.22, -0.03, 0.05, T)),
      loft(H.slice(0, 4).map(([z, w, , y1]) => [z, w - 0.1, y1, y1 + 0.05] as Sec), DARKWOOD),
      cone(0.1, 0.6, 0, 1.12, 2.75, STEEL, 4, PI / 2 - 0.2),
      cyl(0.035, 0.035, 1.8, 0, 1.8, -1.95, DARKWOOD, 4), team(box(0.05, 0.55, 0.9, 0, 2.4, -2.45, T)),
    ];
    for (const z of [1.0, 0.2, -0.6, -1.4]) p.push(box(0.5, 0.55, 0.3, 0, 1.25, z, SHIRT), box(0.3, 0.3, 0.3, 0, 1.68, z, SKIN), team(box(0.34, 0.13, 0.34, 0, 1.87, z, T)));
    for (const s of [-1, 1]) for (const z of [0.7, -0.9]) p.push(bar([s * 0.3, 1.3, z], [s * 2.0, 0.3, z - 0.5], 0.035, DARKWOOD), ell(0.14, 0.04, 0.3, s * 2.05, 0.26, z - 0.52, WOOD));
    return p;
  },

  // a fat naval gun on a stepped truck, with its gunner behind
  deckcannon: () => [
    box(1.0, 0.3, 1.7, 0, 0.5, 0.3, WOOD),
    ...sides((s) => [
      box(0.16, 0.5, 1.5, s * 0.45, 0.85, 0.35, DARKWOOD), box(0.16, 0.3, 0.7, s * 0.45, 1.2, 0.7, DARKWOOD),
      cyl(0.3, 0.3, 0.14, s * 0.62, 0.3, 0.85, DARKWOOD, 8, 0, PI / 2), cyl(0.24, 0.24, 0.14, s * 0.62, 0.24, -0.3, DARKWOOD, 8, 0, PI / 2),
    ]),
    bar([0, 1.15, -0.7], [0, 1.5, 2.1], 0.34, GUN, 0.24, 8),
    bar([0, 1.5, 2.1], [0, 1.53, 2.3], 0.3, GUN, 0.3, 8), ball(0.2, 0, 1.1, -0.85, GUN),
    team(bar([0, 1.26, 0.2], [0, 1.32, 0.7], 0.345, T, 0.31, 8)),
    team(bar([0, 1.44, 1.6], [0, 1.47, 1.85], 0.275, T, 0.265, 8)),
    ball(0.16, 0.5, 0.16, -0.9, GUN), ball(0.16, 0.74, 0.16, -1.05, GUN), ball(0.16, 0.6, 0.4, -1.0, GUN),
    ...mv([
      ...fig(SHIRT, NAVY),
      team(box(0.5, 0.2, 0.5, 0, 1.96, 0, T)), team(box(0.78, 0.14, 0.48, 0, 0.78, 0, T)), team(box(0.76, 0.13, 0.46, 0, 1.25, 0, T)),
      bar([-0.5, 0.4, 0.3], [-0.5, 2.4, 0.1], 0.04, DARKWOOD), ball(0.12, -0.5, 2.44, 0.1, ROPE),
    ], -0.1, 0, -1.5),
  ],

  // arches of its body break the ground like waves; the head rears six metres up
  seaserpent: () => {
    const C = 0x2a8a8a, D = 0x1c5e66, W = 0xbfe4ee;
    const neck: V[] = [[0, -0.3, 1.6], [0, 1.8, 1.5], [0, 3.6, 1.9], [0, 4.9, 2.8], [0, 5.5, 3.9]];
    const a1: V[] = [[0.9, -0.4, 0.4], [1.0, 1.4, 0.0], [0.9, 2.3, -0.9], [0.6, 1.6, -1.9], [0.4, -0.4, -2.4]];
    const a2: V[] = [[-0.5, -0.4, -3.0], [-0.7, 1.0, -3.4], [-0.6, 1.6, -4.1], [-0.3, 0.9, -4.9], [-0.1, -0.4, -5.3]];
    const tl: V[] = [[0.2, -0.3, -5.9], [0.3, 1.2, -6.3], [0.2, 2.4, -6.9]];
    const p: Part[] = [
      ...chain(neck, 0.8, 0.55, C, 7, true), ...chain(a1, 0.7, 0.6, C, 7, true), ...chain(a2, 0.52, 0.4, C, 6, true), ...chain(tl, 0.3, 0.12, C, 5, true),
      loft([[3.6, 0.6, 5.1, 6.2, 0.5], [4.6, 0.66, 5.2, 6.3, 0.5], [5.9, 0.34, 5.35, 5.9, 0.3]], C),
      loft([[3.8, 0.5, 4.7, 5.1], [5.7, 0.26, 4.3, 4.6]], D),
      loft([[3.9, 0.4, 5.0, 5.1], [5.5, 0.24, 4.6, 5.3]], 0x8a2f4a),
      team(box(0.12, 0.55, 1.6, 0, 6.5, 4.3, T)),
      team(loft([[-7.6, 0.04, 2.0, 3.5], [-6.7, 0.07, 2.2, 2.7]], T)),
      ...([[0, 1.6, 1.3], [0.9, 0.4, 1.1], [0.4, -2.4, 1.0], [-0.5, -3.0, 0.85], [-0.1, -5.3, 0.7], [0.2, -5.9, 0.5]] as V[]).map(([x, z, r]) => cyl(r, r + 0.15, 0.1, x, 0.05, z, W, 8)),
      ...neck.slice(1, 4).map(([x, y, z]) => team(cone(0.28, 1.1, x, y + 0.35, z - 0.85, T, 4, -0.9))),
      ...a1.slice(1, 4).map(([x, y, z]) => team(cone(0.28, 1.0, x, y + 1.0, z, T, 4))),
      ...a2.slice(1, 4).map(([x, y, z]) => team(cone(0.22, 0.8, x, y + 0.75, z, T, 4))),
    ];
    for (const s of [-1, 1]) {
      p.push(
        team(box(0.08, 1.4, 1.2, s * 0.8, 6.0, 3.55, T, 0, 0, s * -0.5)),
        box(0.08, 0.22, 0.3, s * 0.64, 5.95, 4.7, 0xffe04a),
        bar([s * 0.3, 6.25, 4.0], [s * 0.5, 7.2, 3.2], 0.1, IVORY, 0.02, 4),
        ...[0, 1, 2, 3].map((i) => cone(0.07, 0.3, s * (0.48 - i * 0.05), 5.05 + i * 0.03, 4.2 + i * 0.42, IVORY, 4, PI)),
        ...[0, 1, 2].map((i) => cone(0.06, 0.26, s * (0.4 - i * 0.05), 5.0 - i * 0.1, 4.3 + i * 0.45, IVORY, 4)),
      );
    }
    return mv(p, 0, 0, 0.6);
  },

  // a tall arrow of a body, eyes like dinner plates, arms sprawled all round and two long tentacles raised
  giantsquid: () => {
    const C = 0xd9785a, L = 0xf0b89a, D = 0xa8503a;
    const m0: V = [0, 2.0, -0.2], m1: V = [0, 7.4, -1.6];
    const on = (t: number): V => [0, m0[1] + (m1[1] - m0[1]) * t, m0[2] + (m1[2] - m0[2]) * t], rad = (t: number) => 1.3 - 0.85 * t;
    const fin = new THREE.ConeGeometry(2.0, 3.0, 4); fin.scale(1, 1, 0.07); fin.rotateX(-0.25); fin.translate(0, 6.9, -1.5);
    const p: Part[] = [
      bar(m0, m1, 1.3, C, 0.45, 8), cone(0.45, 1.2, 0, 7.95, -1.74, C, 8, -0.25),
      team(bar(on(0.2), on(0.36), rad(0.2) + 0.05, T, rad(0.36) + 0.05, 8)),
      team({ geo: fin, color: T }),
      ell(1.15, 0.95, 1.15, 0, 1.7, 0, C, 1),
      ...[0.08, 0.5, 0.66].map((t, i) => ell(0.3, 0.34, 0.12, i % 2 ? 0.4 : -0.4, on(t)[1] + 0.2, on(t)[2] + rad(t) * 0.9, L)),
    ];
    for (const s of [-1, 1]) {
      p.push(
        ball(0.5, s * 0.85, 1.95, 0.6, 0xf8f4e0), ball(0.26, s * 1.04, 1.98, 0.94, BLACK),
        ...chain([[s * 0.5, 1.4, 0.8], [s * 1.4, 3.2, 1.8], [s * 1.8, 5.0, 3.0], [s * 1.3, 5.6, 4.2]], 0.22, 0.1, D, 5, true),
        team(ell(0.32, 0.26, 0.75, s * 1.15, 5.72, 4.7, T)),
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * PI * 2, at2 = (r: number, y: number, da: number): V => [Math.cos(a + da) * r, y, Math.sin(a + da) * r];
      p.push(...chain([at2(0.8, 1.0, 0), at2(1.9, 0.35, 0), at2(2.6, 0.3, 0.3), at2(2.9, 1.0, 0.65)], 0.34, 0.06, i % 2 ? C : D, 5));
    }
    return p;
  },

  // a sperm whale hauling itself over land: blunt head, spout, flukes high, and a fishing shack strapped to its back
  whale: () => {
    const B = 0x4a6a8a, D = 0x36506a, L = 0xd8dde0, W = 0xd8f0f8;
    const body: Sec[] = [[-6.0, 0.35, 1.5, 2.3, 0.25], [-4.0, 1.1, 0.7, 2.9, 0.7], [-1.0, 2.1, 0.1, 3.5, 1.5], [2.5, 2.3, 0.0, 3.7, 1.7], [5.5, 2.1, 0.5, 3.8, 1.6], [6.8, 1.7, 1.1, 3.6, 1.3]];
    const top: Sec[] = [[-6.0, 0.15, 2.3, 2.4, 0.35], [-4.0, 0.6, 2.9, 3.2, 1.1], [-1.0, 1.3, 3.5, 3.95, 2.1], [2.5, 1.5, 3.7, 4.2, 2.3], [5.5, 1.4, 3.8, 4.25, 2.1], [6.8, 1.0, 3.6, 3.9, 1.7]];
    const band = (z0: number, z1: number): Part[] => {
      const o = 0.07, b = (z: number): Sec => { const [w, y0, y1, wb] = at(body, z); return [z, w + o, y0 + 0.4, y1, wb + o + (w - wb) * (0.4 / (y1 - y0))]; };
      const t = (z: number): Sec => { const [w, y0, y1, wb] = at(top, z); return [z, w + o, y0, y1 + o, wb + o]; };
      return [team(loft([b(z0), b(z1)], T)), team(loft([t(z0), t(z1)], T))];
    };
    const p: Part[] = [
      loft(body, B), loft(top, B),
      ell(1.75, 1.3, 0.8, 0, 2.45, 6.7, B, 1),
      loft([[3.0, 0.5, 0.0, 0.3], [6.6, 0.28, 0.25, 0.6]], L),
      ...band(-2.7, -1.9), ...band(2.7, 3.5),
      ...chain([[0, 1.9, -5.8], [0, 2.9, -7.2], [0, 4.3, -8.0]], 0.55, 0.3, B, 6, true),
      cyl(0.14, 0.22, 1.8, 0, 5.1, 5.0, W, 6),
      ...([[0, 6.2, 5.0, 0.45], [0.5, 6.0, 5.3, 0.32], [-0.5, 6.0, 4.8, 0.32], [0.2, 5.7, 4.3, 0.28], [-0.2, 5.8, 5.7, 0.28]] as number[][]).map(([x, y, z, r]) => ball(r, x, y, z, W)),
      // the shack
      box(2.8, 0.2, 3.4, 0, 4.3, 0.4, WOOD),
      box(1.7, 1.3, 1.7, 0, 5.05, -0.2, 0x9a7a4a), team(pyr(1.6, 1.0, 0, 6.2, -0.2, T)), box(0.5, 0.8, 0.08, 0, 4.8, 0.66, DARKWOOD),
      cyl(0.08, 0.08, 4.6, 0, 6.6, 1.6, DARKWOOD, 5), team(box(2.6, 2.2, 0.1, 0, 7.4, 1.72, T)), bar([-1.4, 8.5, 1.66], [1.4, 8.5, 1.66], 0.06, DARKWOOD),
      team(box(0.06, 0.5, 1.2, 0, 8.75, 1.0, T)),
      ...([[1.9, 3.0, 6.2], [-1.8, 2.2, 6.4], [1.6, 1.6, 6.6], [-2.1, 3.2, 4.6], [2.2, 2.6, 3.9]] as V[]).map(([x, y, z]) => ball(0.2, x, y, z, L)),
    ];
    for (const s of [-1, 1]) {
      p.push(
        ball(0.16, s * 1.92, 1.5, 4.2, BLACK),
        wing(s, [[1.6, 2.4, 1.0, 0.6], [3.4, 1.6, 0.4, 0.12]], 0.22, D),
        wing(s, [[0, -7.4, -8.5, 4.2], [1.7, -7.7, -9.3, 4.45], [2.8, -8.8, -9.5, 4.4]], 0.24, D),
        ...[0, 1, 2, 3].map((i) => cone(0.07, 0.24, s * (0.4 - i * 0.04), 0.48 + i * 0.07, 3.6 + i * 0.8, IVORY, 4)),
      );
    }
    return mv(p, 0, 0, 1.2);
  },

  // the flagship: a three-masted galleon under full team-coloured sail, a broadside down each flank
  galleon: () => {
    const HULL = 0x5a3f26, PLANK = 0x8a6238, DECK = 0xb8935a, GLASS = 0xf2d98a, RIG = 0x3a2c1c;
    const H: Sec[] = [[-6.2, 1.5, 1.6, 3.0, 1.0], [-5.0, 1.9, 0.5, 3.0, 1.2], [-2.0, 2.2, 0.0, 2.8, 1.4], [2.5, 2.2, 0.0, 2.8, 1.4], [4.8, 1.6, 0.2, 3.0, 0.9], [6.0, 0.7, 0.8, 3.2, 0.3], [6.8, 0.06, 1.8, 3.4, 0.04]];
    const ST: Sec[] = [[-6.3, 1.6, 3.1, 4.8, 1.55], [-3.2, 2.0, 3.0, 4.5, 2.0]];
    const FO: Sec[] = [[3.4, 2.0, 3.0, 3.8, 2.0], [5.4, 1.2, 3.15, 4.0, 1.1], [6.3, 0.5, 3.3, 4.1, 0.45]];
    const lid = (S: Sec[], c: number) => loft(S.map(([z, w, , y1]) => [z, Math.max(0.02, w - 0.2), y1 + 0.06, y1 + 0.11] as Sec), c);
    const p: Part[] = [
      loft(H, HULL), strip(H, 0.5, -0.2, 0.04, PLANK), team(strip(H, 1.1, 0.6, 0.08, T)),
      loft(H.map(([z, w, , y1]) => [z, Math.max(0.02, w - 0.2), y1 + 0.2, y1 + 0.25] as Sec), DECK),
      loft(ST, PLANK), team(strip(ST, 0.4, -0.06, 0.06, T)), lid(ST, DECK),
      loft(FO, PLANK), team(strip(FO, 0.3, -0.06, 0.06, T)), lid(FO, DECK),
      box(2.2, 0.6, 0.1, 0, 4.0, -6.33, GLASS), box(0.08, 0.6, 0.12, -0.4, 4.0, -6.34, HULL), box(0.08, 0.6, 0.12, 0.4, 4.0, -6.34, HULL), box(1.8, 0.5, 0.1, 0, 2.5, -6.22, GLASS),
      box(0.16, 2.4, 0.8, 0, 1.4, -6.5, HULL),
      bar([0, 3.9, 5.6], [0, 5.8, 10.0], 0.18, PLANK, 0.08, 6), ell(0.25, 0.5, 0.4, 0, 3.2, 7.0, BRASS),
      // masts
      bar([0, 2.9, -0.2], [0, 16, -0.2], 0.24, PLANK, 0.1, 6), bar([0, 3.9, 3.9], [0, 13.5, 3.9], 0.2, PLANK, 0.09, 6), bar([0, 4.6, -4.6], [0, 11.5, -4.6], 0.18, PLANK, 0.08, 6),
      cyl(0.55, 0.45, 0.5, 0, 12.0, -0.2, PLANK, 8), cyl(0.5, 0.4, 0.45, 0, 11.55, 3.9, PLANK, 8),
      // fore-and-aft sails
      team(box(0.12, 2.8, 2.8, 0, 6.7, -6.2, T)), bar([0, 5.25, -4.6], [0, 5.25, -7.8], 0.07, PLANK), bar([0, 8.15, -4.6], [0, 8.6, -7.7], 0.06, PLANK),
      team(loft([[4.2, 0.05, 4.9, 11.5], [9.6, 0.05, 5.7, 5.9]], T)),
      // skull on the main course, both faces
      ...[0.16, -0.06].flatMap((z) => [ell(0.75, 0.8, 0.07, 0, 6.7, z, IVORY), box(0.6, 0.45, 0.07, 0, 6.0, z, IVORY), box(0.3, 0.3, 0.1, -0.3, 6.8, z, BLACK), box(0.3, 0.3, 0.1, 0.3, 6.8, z, BLACK)]),
      // flags
      team(box(0.06, 0.7, 2.0, 0, 16.2, -1.3, T)), team(box(0.06, 0.5, 1.4, 0, 13.9, 3.1, T)),
      box(0.06, 0.9, 1.4, 0, 11.7, -5.4, BLACK), ball(0.2, 0.06, 11.7, -5.4, IVORY), ball(0.2, -0.06, 11.7, -5.4, IVORY),
      // stays
      bar([0, 5.8, 10.0], [0, 13.5, 3.9], 0.035, RIG), bar([0, 13.5, 3.9], [0, 16, -0.2], 0.035, RIG), bar([0, 16, -0.2], [0, 11.5, -4.6], 0.035, RIG),
      // on deck
      cyl(0.42, 0.42, 0.08, 0, 5.35, -3.7, DARKWOOD, 8, PI / 2), box(0.12, 0.7, 0.12, 0, 4.9, -3.8, DARKWOOD),
      box(1.2, 0.14, 1.2, 0, 3.1, 1.7, HULL), cyl(0.3, 0.3, 0.6, 1.3, 3.35, 2.6, WOOD, 7), cyl(0.3, 0.3, 0.6, -1.2, 3.35, -1.4, WOOD, 7),
      // bow wave and wake
      ell(1.2, 0.3, 1.0, 0, 0.1, 6.6, FOAM), ell(1.5, 0.2, 1.3, 0, 0.08, -6.9, FOAM),
    ];
    const sq = (w: number, h: number, y: number, z: number) => p.push(team(box(w, h, 0.14, 0, y, z + 0.25, T, 0.06)), bar([-w / 2 - 0.25, y + h / 2, z + 0.2], [w / 2 + 0.25, y + h / 2, z + 0.2], 0.08, PLANK));
    sq(6.2, 3.6, 6.4, -0.2); sq(5.0, 3.2, 10.2, -0.2); sq(3.6, 2.2, 13.3, -0.2);
    sq(5.4, 3.2, 6.6, 3.9); sq(4.4, 2.8, 10.0, 3.9); sq(3.0, 1.8, 12.6, 3.9);
    sq(3.6, 2.4, 9.8, -4.6);
    for (const s of [-1, 1]) {
      for (const z of [-3.8, -2.2, -0.6, 1.0, 2.6, 4.0]) {
        const [w, y0, y1, wb] = at(H, z), y = 1.75, x = wb + (w - wb) * ((y - y0) / (y1 - y0));
        p.push(box(0.12, 0.44, 0.5, s * (x + 0.03), y, z, BLACK), bar([s * (x - 0.2), y, z], [s * (x + 0.9), y + 0.05, z], 0.15, GUN, 0.12, 6), team(box(0.5, 0.06, 0.5, s * (x + 0.3), y + 0.4, z, T, 0, s * 0.5)));
      }
      p.push(
        cyl(0.04, 0.04, 0.8, s * 1.2, 5.2, -6.2, DARKWOOD, 4), ball(0.24, s * 1.2, 5.7, -6.2, 0xffd870),
        bar([s * 2.2, 3.0, -0.2], [0, 12.0, -0.2], 0.035, RIG), bar([s * 1.9, 3.9, 3.9], [0, 11.5, 3.9], 0.035, RIG), bar([s * 1.8, 4.7, -4.6], [0, 10.0, -4.6], 0.035, RIG),
        ell(0.9, 0.25, 1.4, s * 1.7, 0.1, 5.0, FOAM), ell(0.7, 0.2, 1.6, s * 1.75, 0.08, 1.5, FOAM), ell(0.6, 0.18, 1.4, s * 1.6, 0.08, -3.0, FOAM),
        // crew
        ...mv([box(0.5, 0.6, 0.3, 0, 0.3, 0, SHIRT), box(0.3, 0.3, 0.3, 0, 0.75, 0, SKIN), team(box(0.34, 0.13, 0.34, 0, 0.95, 0, T))], s * 1.3, 3.05, s * 0.9 - 0.3),
      );
    }
    p.push(...mv([box(0.5, 0.6, 0.3, 0, 0.3, 0, SHIRT), box(0.3, 0.3, 0.3, 0, 0.75, 0, SKIN), team(box(0.34, 0.13, 0.34, 0, 0.95, 0, T))], 0.9, 4.62, -3.9));
    return p;
  },

  // a rotten wreck that sails the air on a bed of ghost-light, sails in tatters
  ghostship: () => {
    const HU = 0x3a5a52, HD = 0x24403a, GLOW = 0xa8ffd8, MIST = 0xd0fff0;
    const H: Sec[] = [[-4.4, 1.1, 1.4, 2.9, 0.7], [-3.2, 1.45, 0.4, 2.5, 0.9], [0, 1.6, 0.0, 2.2, 1.0], [2.6, 1.25, 0.2, 2.4, 0.6], [3.8, 0.6, 0.9, 2.7, 0.25], [4.6, 0.05, 1.7, 3.0, 0.03]];
    const p: Part[] = [
      loft(H, HU),
      loft(H.map(([z, w, , y1]) => [z, Math.max(0.02, w - 0.18), y1, y1 + 0.05] as Sec), HD),
      loft([[-4.5, 1.2, 2.9, 4.0, 1.15], [-2.6, 1.5, 2.5, 3.7, 1.5]], HU),
      box(1.6, 0.45, 0.1, 0, 3.4, -4.52, GLOW),
      bar([0, 2.2, 0.2], [0.3, 9.5, -0.2], 0.16, HD, 0.1, 6), bar([0, 2.4, 2.6], [-0.2, 6.5, 2.9], 0.13, HD, 0.1, 6), bar([-0.2, 6.5, 2.9], [-1.3, 7.0, 3.7], 0.1, HD, 0.04, 5),
      bar([-2.4, 8.0, -0.1], [2.6, 8.3, -0.1], 0.07, HD), bar([-2.0, 5.4, 0.1], [2.2, 5.2, 0.1], 0.07, HD), bar([-1.5, 5.8, 2.85], [1.3, 5.9, 2.85], 0.06, HD),
      ...[2.2, 1.5, 2.5, 1.2, 2.0].map((len, k) => team(box(0.85, len, 0.08, -1.8 + k * 0.95, 8.1 + (k - 2) * 0.06 - len / 2, -0.02, T))),
      ...[1.8, 2.4, 1.3, 2.2].map((len, k) => team(box(0.9, len, 0.08, -1.5 + k * 1.0, 5.3 - len / 2, 0.18, T))),
      ...[1.6, 2.3, 1.4].map((len, k) => team(box(0.8, len, 0.08, -0.95 + k * 0.9, 5.82 - len / 2, 2.93, T))),
      team(box(0.06, 0.7, 1.3, 0.3, 9.6, -0.9, T)),
      ball(0.42, 0, 2.75, 4.7, IVORY), box(0.14, 0.16, 0.1, -0.15, 2.82, 5.0, BLACK), box(0.14, 0.16, 0.1, 0.15, 2.82, 5.0, BLACK),
      bar([0, 2.9, 4.2], [0, 4.2, 6.8], 0.1, HD, 0.04),
      ball(0.3, 0.3, 9.75, -0.2, GLOW),
      ell(1.4, 0.5, 1.6, 0, -0.3, -1.5, MIST), ell(1.2, 0.45, 1.3, 0.3, -0.2, 1.5, GLOW), ell(0.9, 0.4, 1.0, -0.2, 0.2, 3.6, MIST),
      ell(1.5, 0.5, 1.4, 0, -0.1, -4.2, GLOW), ell(1.0, 0.4, 1.2, 0.4, 0.3, -5.8, MIST), ell(0.6, 0.3, 0.8, -0.3, 0.6, -7.0, GLOW),
      bar([0.95, 2.6, 3.3], [1.05, 0.4, 3.2], 0.05, IVORY), bar([0.7, 0.5, 3.2], [1.4, 0.5, 3.2], 0.06, IVORY), cone(0.1, 0.3, 1.05, 0.2, 3.2, IVORY, 4, PI),
    ];
    for (const s of [-1, 1]) {
      p.push(box(0.1, 0.4, 0.5, s * 1.38, 3.25, -3.4, GLOW), cyl(0.04, 0.04, 0.7, s * 1.0, 4.3, -4.3, HD, 4), ball(0.28, s * 1.0, 4.75, -4.3, GLOW));
      for (const z of [-1.4, 1.2]) {
        const [w, y0, y1, wb] = at(H, z), y = 1.2, x = wb + (w - wb) * ((y - y0) / (y1 - y0));
        p.push(box(0.1, 0.7, 0.9, s * (x + 0.01), y, z, BLACK), box(0.12, 0.7, 0.08, s * (x + 0.03), y, z - 0.2, IVORY), box(0.12, 0.7, 0.08, s * (x + 0.03), y, z + 0.2, IVORY));
      }
    }
    for (const q of p) { q.geo.rotateX(-0.08); q.geo.rotateZ(0.05); }
    return p;
  },

  // a striped tower on a rock, twelve metres tall, with a great lamp that throws its beam ahead
  lighthouse: () => {
    const WH = 0xf0ede4, ROCK = 0x7d7a74, ROCK2 = 0x66635e, LAMP = 0xfff2a8;
    const p: Part[] = [
      ell(1.9, 0.9, 1.9, 0, 0.3, 0, ROCK), ell(1.0, 0.7, 0.9, 1.3, 0.3, 0.9, ROCK2), ell(0.9, 0.6, 1.0, -1.3, 0.25, -0.8, ROCK2), ell(0.8, 0.5, 0.8, -0.9, 0.25, 1.3, ROCK), ell(0.7, 0.5, 0.7, 1.0, 0.2, -1.3, ROCK),
      cyl(1.4, 1.2, 0.25, 0, 9.5, 0, IRON, 10),
      { geo: place(new THREE.TorusGeometry(1.32, 0.05, 4, 10), 0, 10.2, 0, PI / 2), color: IRON },
      cyl(0.75, 0.75, 1.5, 0, 10.4, 0, LAMP, 8),
      team(cone(1.1, 1.2, 0, 11.75, 0, T, 8)), ball(0.16, 0, 12.45, 0, BRASS),
      cone(0.95, 5, 0, 10.4, 3.2, 0xfff7c8, 6, -PI / 2),
      box(0.7, 1.3, 0.2, 0, 1.55, 1.3, DARKWOOD), box(0.3, 0.5, 0.15, 0, 4.4, 1.16, BLACK), box(0.3, 0.5, 0.15, 0, 7.4, 0.98, BLACK),
    ];
    for (let i = 0; i < 5; i++) { const r0 = 1.4 - i * 0.1, c = cyl(r0 - 0.1, r0, 1.7, 0, 1.75 + i * 1.7, 0, WH, 10); p.push(i % 2 ? c : team(c)); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; p.push(cyl(0.04, 0.04, 0.6, Math.cos(a) * 1.32, 9.9, Math.sin(a) * 1.32, IRON, 4)); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * PI * 2 + PI / 4; p.push(cyl(0.05, 0.05, 1.5, Math.cos(a) * 0.75, 10.4, Math.sin(a) * 0.75, IRON, 4)); }
    return p;
  },
};

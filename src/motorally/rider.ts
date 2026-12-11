import * as THREE from 'three';
import { paint, place } from '../rotwave/models';

// The dirt bike and its rider, built from code. Everything faces +z with the wheels on the ground at y = 0;
// the rider's right is -x. Rounded parts keep their smooth normals (the bike's material isn't flat-shaded).
// The fork (bars, plate, fender, front wheel) turns around FORK_PIVOT; the rider's top half leans around HIPS.

type V3 = [number, number, number];
const HALF = Math.PI / 2;
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, s: number) => new THREE.CylinderGeometry(a, b, h, s);
const ico = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);
const dome = (r: number, seg = 8) => new THREE.SphereGeometry(r, seg, 4, 0, Math.PI * 2, 0, HALF);

export const FORK_PIVOT: V3 = [0, 1.05, 0.62];
export const REAR_AXLE: V3 = [0, 0.36, -0.72];
/** Front axle relative to the fork pivot. */
export const FRONT_AXLE: V3 = [0, 0.36 - FORK_PIVOT[1], 0.8 - FORK_PIVOT[2]];
/** Where the boost flame comes out: the end of the muffler. */
export const FLAME_POS: V3 = [-0.215, 1.0, -0.98];
/** The rider's upper body pivots here to lean into bends and tuck at speed. */
export const HIPS: V3 = [0, 1.14, -0.14];

const UP = new THREE.Vector3(0, 1, 0);
const tq = new THREE.Quaternion(), tm = new THREE.Matrix4(), ta = new THREE.Vector3(), tb = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
/** A part stretched between two points: a box (w x d section) or a round tube. */
function span(geo: (len: number) => THREE.BufferGeometry, a: V3, b: V3) {
  ta.set(...a); tb.set(...b);
  const len = ta.distanceTo(tb);
  const g = geo(len);
  tq.setFromUnitVectors(UP, tb.clone().sub(ta).normalize());
  g.applyMatrix4(tm.compose(ta.add(tb).multiplyScalar(0.5), tq, one));
  return g;
}
const seg = (a: V3, b: V3, w: number, d: number, color: number, jit = 0.06) => paint(span((l) => box(w, l, d), a, b), color, jit);
const tube = (a: V3, b: V3, r: number, color: number, sides = 6, jit = 0.05) => paint(span((l) => cyl(r, r, l, sides), a, b), color, jit);
const mir = (p: V3): V3 => [-p[0], p[1], p[2]];
const both = (make: (s: number) => THREE.BufferGeometry) => [make(1), make(-1)];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const v3 = (p: V3) => new THREE.Vector3(...p);
/** A smooth part in one colour. */
const sm = (g: THREE.BufferGeometry, color: number) => paint(g, color, 0);
/** A limb: a round-ended capsule from a to b. */
const cap = (a: V3, b: V3, r: number, color: number, sides = 12) => sm(span((l) => new THREE.CapsuleGeometry(r, l, 5, sides), a, b), color);
/** A round bar from a to b whose radius changes along it. */
const taper = (a: V3, b: V3, ra: number, rb: number, color: number, sides = 12) => sm(span((l) => cyl(rb, ra, l, sides), a, b), color);
/** A bent tube through the given points. */
const pipe = (pts: V3[], r: number, color: number, sides = 8) => sm(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(v3)), pts.length * 7, r, sides, false), color);
/** An ellipsoid. */
const blob = (at: V3, size: V3, color: number, rot: V3 = [0, 0, 0], detail = 2) => sm(place(ico(1, detail), at, rot, size), color);
/**
 * A body panel: a side-view outline (z, y pairs) given thickness across the bike, edges bevelled.
 * `x` moves it sideways, `yaw` toes it in or out, `curved` runs a smooth curve through the points.
 */
function slab(outline: [number, number][], width: number, color: number, o: { bevel?: number; x?: number; yaw?: number; curved?: boolean } = {}) {
  const bevel = Math.min(o.bevel ?? 0.012, width / 2 - 0.001);
  const sh = new THREE.Shape();
  sh.moveTo(outline[0][0], outline[0][1]);
  if (o.curved) sh.splineThru(outline.slice(1).concat([outline[0]]).map(([a, b]) => new THREE.Vector2(a, b)));
  else { for (const [a, b] of outline.slice(1)) sh.lineTo(a, b); sh.closePath(); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(width - 2 * bevel) / 2);
  g.rotateY(-HALF); // outline x becomes the bike's z, thickness runs across
  if (o.yaw) { const cz = outline.reduce((t, q) => t + q[0], 0) / outline.length; g.translate(0, 0, -cz); g.rotateY(o.yaw); g.translate(0, 0, cz); }
  if (o.x) g.translate(o.x, 0, 0);
  return paint(g, color, 0.03);
}
/** A flat plate facing forward: outline in (x, y), thickness along z. */
function plate(outline: [number, number][], depth: number, color: number) {
  const sh = new THREE.Shape();
  sh.moveTo(outline[0][0], outline[0][1]);
  sh.splineThru(outline.slice(1).concat([outline[0]]).map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: depth * 0.5, bevelEnabled: true, bevelThickness: depth * 0.25, bevelSize: 0.008, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -depth * 0.25);
  return paint(g, color, 0.02);
}
/** A coil spring from a to b. */
function coil(a: V3, b: V3, r: number, wire: number, turns: number, color: number) {
  class Helix extends THREE.Curve<THREE.Vector3> {
    constructor() { super(); }
    getPoint(t: number, out = new THREE.Vector3()) { return out.set(Math.cos(t * turns * Math.PI * 2) * r, t, Math.sin(t * turns * Math.PI * 2) * r); }
  }
  const len = v3(a).distanceTo(v3(b));
  const g = new THREE.TubeGeometry(new Helix(), turns * 14, wire, 5, false);
  g.scale(1, len, 1);
  g.translate(0, -len / 2, 0);
  tq.setFromUnitVectors(UP, v3(b).sub(v3(a)).normalize());
  g.applyMatrix4(tm.compose(v3(a).add(v3(b)).multiplyScalar(0.5), tq, one));
  return sm(g, color);
}

// ---------------------------------------------------------------- looks

export const HATS = ['Helmet', 'Cap', 'Beanie', 'Cowboy', 'Viking', 'Top hat', 'No hat'];
export const HAIRS = ['Short', 'Long', 'Mohawk', 'Curly', 'Ponytail', 'Bald'];
export const HAIR_COLORS = [0x2a1f1a, 0x6b4126, 0xe8c25a, 0xc8562a, 0xe8e4dc, 0xff6fb5, 0x4aa8ff];
export const SKINS = [0xf2d0b5, 0xe0ac88, 0xc68a5e, 0x8d5a3b, 0x5c3a26];
export interface Look { hat: number; hair: number; hairColor: number; skin: number }
/** The server (functions/api/moto.ts) accepts colour codes below 12 * LOOKS: adding options here needs a matching change there. */
export const LOOKS = HATS.length * HAIRS.length * HAIR_COLORS.length * SKINS.length;

export function packLook(l: Look) {
  return l.hat + HATS.length * (l.hair + HAIRS.length * (l.hairColor + HAIR_COLORS.length * l.skin));
}
export function unpackLook(n: number): Look {
  n = Number.isInteger(n) && n >= 0 && n < LOOKS ? n : 0;
  const hat = n % HATS.length; n = Math.floor(n / HATS.length);
  const hair = n % HAIRS.length; n = Math.floor(n / HAIRS.length);
  const hairColor = n % HAIR_COLORS.length;
  return { hat, hair, hairColor, skin: Math.floor(n / HAIR_COLORS.length) };
}

// ---------------------------------------------------------------- wheel

const TYRE = 0x1b1a20, RIM = 0xc8ccd6, STEEL = 0x8e929c, ALU = 0xb9bdc8, DARK = 0x2a2930, BLACK = 0x15141a, WHITE = 0xf4f1e8, SEAT = 0x1d1c22, GOLD = 0xd9a93a;

/** Knobbly tyre, spoked rim, hub and brake disc, spinning around x, centred on the axle. */
export function wheelGeo() {
  const parts = [
    sm(place(new THREE.TorusGeometry(0.283, 0.074, 10, 30), [0, 0, 0], [0, HALF, 0]), TYRE),
    sm(place(new THREE.TorusGeometry(0.212, 0.02, 6, 30), [0, 0, 0], [0, HALF, 0]), RIM),
    sm(place(cyl(0.045, 0.045, 0.21, 12), [0, 0, 0], [0, 0, HALF]), STEEL),
    ...both((s) => sm(place(cyl(0.06, 0.045, 0.03, 12), [0.07 * s, 0, 0], [0, 0, HALF * s]), STEEL)),
    // brake disc: a bright ring with a dark carrier
    sm(place(new THREE.TorusGeometry(0.115, 0.012, 4, 24), [-0.085, 0, 0], [0, HALF, 0], [1, 1, 0.35]), 0xd4d7de),
    sm(place(cyl(0.1, 0.1, 0.008, 20), [-0.085, 0, 0], [0, 0, HALF]), 0x4a4a54),
  ];
  // two staggered rows of knobs, and a row down the middle
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2, b = a + Math.PI / 26;
    parts.push(paint(place(box(0.045, 0.045, 0.06), [0, Math.cos(a) * 0.355, Math.sin(a) * 0.355], [a, 0, 0]), TYRE, 0.1));
    for (const s of [-1, 1]) parts.push(paint(place(box(0.04, 0.04, 0.05), [0.05 * s, Math.cos(b) * 0.343, Math.sin(b) * 0.343], [b, 0, -0.5 * s]), 0x222128, 0.1));
  }
  // laced spokes: each leaves the hub flange on one side and crosses to the rim
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2, x = k % 2 ? 0.07 : -0.07, tw = (k % 4 < 2 ? 1 : -1) * 0.5;
    parts.push(tube([x, Math.cos(a) * 0.05, Math.sin(a) * 0.05], [x * 0.12, Math.cos(a + tw) * 0.205, Math.sin(a + tw) * 0.205], 0.005, 0xe2e4ea, 4, 0));
  }
  return parts;
}

// ---------------------------------------------------------------- bike

function bikeParts(color: number) {
  const shade = new THREE.Color(color).multiplyScalar(0.72).getHex();
  return [
    // --- engine: cases, covers, a finned cylinder leaning forward, head and plug
    slab([[-0.16, 0.41], [0.22, 0.4], [0.3, 0.5], [0.27, 0.62], [0.02, 0.66], [-0.14, 0.6]], 0.25, 0x3b3a42, { bevel: 0.025 }),
    sm(place(cyl(0.115, 0.115, 0.05, 20), [-0.14, 0.52, 0.06], [0, 0, HALF]), ALU), // clutch cover
    sm(place(cyl(0.06, 0.06, 0.02, 14), [-0.17, 0.52, 0.06], [0, 0, HALF]), 0x7a7d88),
    sm(place(cyl(0.085, 0.085, 0.05, 16), [0.14, 0.53, 0.1], [0, 0, HALF]), 0x55545e), // ignition cover
    sm(place(cyl(0.09, 0.1, 0.2, 14), [0, 0.74, 0.14], [-0.3, 0, 0]), 0x4a4952),
    ...[0, 1, 2, 3, 4].map((n) => sm(place(cyl(0.128, 0.128, 0.012, 16), [0, 0.67 + n * 0.035, 0.16 - n * 0.011], [-0.3, 0, 0], [1, 1, 0.92]), 0x77767f)),
    sm(place(cyl(0.105, 0.11, 0.06, 14), [0, 0.86, 0.1], [-0.3, 0, 0]), ALU),
    sm(place(cyl(0.014, 0.014, 0.07, 6), [0, 0.91, 0.085], [-0.3, 0, 0]), WHITE),
    // carb and air boot back to the airbox under the seat
    pipe([[0, 0.76, 0.04], [0, 0.82, -0.08], [0, 0.88, -0.22]], 0.05, DARK),
    paint(place(box(0.2, 0.2, 0.26), [0, 0.9, -0.36]), BLACK, 0.04),
    // radiators tucked behind the shrouds
    ...both((s) => paint(place(box(0.035, 0.27, 0.11), [0.115 * s, 0.93, 0.4], [-0.2, 0, 0]), 0x2c2c33, 0.05)),
    ...both((s) => pipe([[0.1 * s, 0.82, 0.36], [0.07 * s, 0.78, 0.26], [0.03 * s, 0.84, 0.14]], 0.016, BLACK, 6)),

    // --- frame: twin aluminium spars from the steering head, a steel cradle under the engine, the subframe
    ...both((s) => seg([0.045 * s, 1.03, 0.56], [0.125 * s, 0.63, -0.1], 0.04, 0.09, ALU, 0.03)),
    ...both((s) => seg([0.125 * s, 0.66, -0.1], [0.125 * s, 0.44, -0.13], 0.045, 0.1, ALU, 0.03)),
    sm(place(cyl(0.045, 0.045, 0.16, 12), [0, 1.0, 0.585], [0.26, 0, 0]), ALU), // steering head
    pipe([[0, 0.98, 0.58], [0, 0.66, 0.44], [0, 0.44, 0.33]], 0.026, DARK),
    ...both((s) => pipe([[0.03 * s, 0.45, 0.33], [0.08 * s, 0.37, 0.14], [0.1 * s, 0.37, -0.02], [0.125 * s, 0.44, -0.13]], 0.022, DARK)),
    ...both((s) => pipe([[0.1 * s, 0.98, -0.06], [0.115 * s, 1.0, -0.4], [0.11 * s, 1.03, -0.74]], 0.018, ALU, 6)),
    ...both((s) => tube([0.125 * s, 0.64, -0.12], [0.112 * s, 1.0, -0.62], 0.016, ALU, 6, 0)),
    sm(place(cyl(0.11, 0.11, 0.012, 14), [0, 0.385, 0.12], [0, 0, 0], [1, 1, 1.5]), 0x33323a), // skid plate

    // --- swingarm, chain and sprockets (left side), rear brake caliper (right)
    ...both((s) => seg([0.128 * s, 0.5, -0.12], [0.132 * s, 0.365, -0.74], 0.042, 0.085, ALU, 0.03)),
    ...both((s) => paint(place(box(0.05, 0.07, 0.1), [0.132 * s, 0.36, -0.73]), 0x7b7e88, 0.03)),
    sm(place(cyl(0.02, 0.02, 0.3, 8), [0, 0.5, -0.12], [0, 0, HALF]), STEEL),
    sm(place(cyl(0.118, 0.118, 0.008, 22), [0.168, 0.36, -0.72], [0, 0, HALF]), 0xa8abb4),
    sm(place(cyl(0.09, 0.09, 0.01, 18), [0.168, 0.36, -0.72], [0, 0, HALF]), 0x3a3a42),
    sm(place(cyl(0.04, 0.04, 0.012, 12), [0.168, 0.5, -0.02], [0, 0, HALF]), STEEL),
    seg([0.168, 0.54, -0.02], [0.168, 0.478, -0.72], 0.014, 0.022, 0x2b2b32, 0.08),
    seg([0.168, 0.46, -0.02], [0.168, 0.242, -0.72], 0.014, 0.022, 0x2b2b32, 0.08),
    paint(place(box(0.03, 0.05, 0.16), [0.168, 0.3, -0.5], [0.33, 0, 0]), BLACK, 0.03), // chain guide
    paint(place(box(0.04, 0.07, 0.09), [-0.125, 0.44, -0.66]), GOLD, 0.04),

    // --- rear shock: damper, coil spring, piggyback reservoir
    tube([0, 0.99, -0.1], [0, 0.5, -0.31], 0.028, 0x8a8d96, 10, 0),
    coil([0, 0.93, -0.125], [0, 0.6, -0.27], 0.052, 0.012, 7, 0xffc83c),
    sm(place(cyl(0.03, 0.03, 0.14, 10), [0.07, 0.9, -0.2], [0.4, 0, 0]), GOLD),

    // --- foot controls
    ...both((s) => paint(place(box(0.11, 0.022, 0.07), [0.235 * s, 0.5, -0.02]), STEEL, 0.06)),
    ...both((s) => tube([0.14 * s, 0.47, -0.04], [0.19 * s, 0.5, -0.02], 0.014, STEEL, 6, 0)),
    pipe([[-0.15, 0.46, -0.06], [-0.2, 0.44, 0.06], [-0.22, 0.47, 0.16]], 0.011, STEEL, 5), // brake pedal
    pipe([[0.15, 0.48, 0.0], [0.2, 0.5, 0.1], [0.22, 0.52, 0.17]], 0.01, STEEL, 5), // gear lever

    // --- exhaust (right): header out of the front of the cylinder, a fat expansion chamber, a high silencer
    pipe([[0, 0.74, 0.24], [-0.07, 0.66, 0.36], [-0.15, 0.52, 0.3], [-0.185, 0.48, 0.12]], 0.03, 0xa9a59a),
    taper([-0.185, 0.48, 0.12], [-0.2, 0.56, -0.14], 0.03, 0.072, 0xb4b0a6),
    taper([-0.2, 0.56, -0.14], [-0.2, 0.72, -0.36], 0.072, 0.066, 0xb9b5ab),
    taper([-0.2, 0.72, -0.36], [-0.205, 0.83, -0.5], 0.066, 0.026, 0xb4b0a6),
    sm(span((l) => cyl(0.052, 0.058, l, 14), [-0.205, 0.84, -0.5], [-0.215, 0.99, -0.94]), ALU),
    sm(span((l) => cyl(0.056, 0.06, l, 14), [-0.213, 0.975, -0.9], [-0.216, 0.995, -0.96]), 0x2a2a30),
    sm(span((l) => cyl(0.03, 0.03, l, 10), [-0.216, 0.995, -0.955], [-0.217, 1.0, -0.975]), BLACK),
    paint(place(box(0.03, 0.05, 0.03), [-0.16, 0.99, -0.7]), DARK, 0.03),

    // --- plastics: tank, shrouds with a stripe, seat, number panels, rear mudguard
    slab([[-0.03, 1.08], [0.08, 1.2], [0.33, 1.21], [0.5, 1.1], [0.46, 0.99], [0.0, 0.98]], 0.25, color, { bevel: 0.04, curved: true }),
    sm(place(cyl(0.038, 0.042, 0.03, 12), [0, 1.235, 0.2]), BLACK),
    ...both((s) => slab([[0.0, 1.15], [0.3, 1.19], [0.52, 1.11], [0.68, 0.97], [0.57, 0.82], [0.4, 0.75], [0.22, 0.86], [0.08, 1.0]], 0.05, color, { x: 0.175 * s, yaw: 0.16 * s, curved: true, bevel: 0.015 })),
    ...both((s) => slab([[0.2, 1.06], [0.46, 1.04], [0.6, 0.93], [0.5, 0.86], [0.3, 0.92]], 0.012, WHITE, { x: 0.212 * s, yaw: 0.16 * s, bevel: 0.004 })),
    ...both((s) => slab([[0.32, 0.9], [0.5, 0.84], [0.42, 0.79], [0.3, 0.84]], 0.012, shade, { x: 0.214 * s, yaw: 0.16 * s, bevel: 0.004 })),
    slab([[-0.8, 1.08], [-0.6, 1.125], [-0.3, 1.115], [-0.06, 1.125], [0.1, 1.2], [0.2, 1.215], [0.17, 1.12], [-0.04, 1.03], [-0.74, 1.0]], 0.23, SEAT, { bevel: 0.035, curved: true }),
    ...both((s) => slab([[-0.64, 1.05], [-0.2, 1.07], [-0.1, 0.9], [-0.3, 0.72], [-0.56, 0.8], [-0.71, 0.95]], 0.035, WHITE, { x: 0.15 * s, yaw: -0.05 * s, curved: true, bevel: 0.012 })),
    ...both((s) => slab([[-0.56, 1.0], [-0.3, 1.01], [-0.24, 0.9], [-0.36, 0.82], [-0.54, 0.86]], 0.01, color, { x: 0.171 * s, yaw: -0.05 * s, bevel: 0.003 })),
    slab([[-0.58, 1.05], [-0.8, 1.085], [-1.0, 1.135], [-1.17, 1.2], [-1.165, 1.165], [-0.99, 1.09], [-0.8, 1.04], [-0.58, 1.0]], 0.2, color, { bevel: 0.03, curved: true }),
    paint(place(box(0.12, 0.04, 0.02), [0, 1.085, -1.02], [-0.5, 0, 0]), 0xff3b2e, 0.02), // tail light
  ];
}

/** Fork, triple clamps, bars and controls, number plate and front mudguard, around the steering pivot. */
export function forkParts(color: number) {
  const ax = FRONT_AXLE;
  const P = FORK_PIVOT;
  const loc = (z: number, y: number): [number, number] => [z - P[2], y - P[1]];
  return [
    // upside-down fork: fat anodised uppers, chrome sliders, plastic guards down to the axle lugs
    ...both((s) => tube([0.125 * s, 0.1, -0.022], [0.125 * s, -0.3, 0.078], 0.034, 0x9da1ab, 12, 0)),
    ...both((s) => tube([0.125 * s, -0.3, 0.078], [0.125 * s, ax[1] + 0.06, ax[2] - 0.015], 0.024, 0xe2e5ec, 10, 0)),
    ...both((s) => seg([0.15 * s, -0.36, 0.105], [0.15 * s, ax[1] + 0.05, ax[2] + 0.005], 0.035, 0.07, WHITE, 0.02)),
    ...both((s) => paint(place(box(0.05, 0.1, 0.07), [0.125 * s, ax[1] + 0.01, ax[2]]), 0x55565f, 0.03)),
    sm(place(cyl(0.016, 0.016, 0.3, 8), [0, ax[1], ax[2]], [0, 0, HALF]), STEEL),
    paint(place(box(0.03, 0.09, 0.06), [-0.1, ax[1] + 0.09, ax[2] - 0.07]), GOLD, 0.04), // front caliper
    pipe([[-0.1, ax[1] + 0.13, ax[2] - 0.07], [-0.17, -0.3, 0.05], [-0.14, 0.02, 0.0], [-0.24, 0.2, -0.1]], 0.007, BLACK, 5), // brake hose
    // triple clamps
    slab([[-0.07, 0.035], [0.035, 0.035], [0.045, 0.085], [-0.06, 0.085]], 0.33, 0x4d4c56, { bevel: 0.012 }),
    slab([[-0.03, -0.15], [0.07, -0.15], [0.08, -0.1], [-0.02, -0.1]], 0.33, 0x4d4c56, { bevel: 0.012 }),
    // bars with a crossbar and pad, grips, levers, throttle and kill switch
    ...both((s) => tube([0.06 * s, 0.08, -0.03], [0.07 * s, 0.17, -0.07], 0.022, 0x2c2c33, 8, 0)),
    pipe([[-0.39, 0.215, -0.14], [-0.22, 0.225, -0.1], [-0.08, 0.175, -0.07], [0.08, 0.175, -0.07], [0.22, 0.225, -0.1], [0.39, 0.215, -0.14]], 0.014, 0x8f939c, 8),
    tube([-0.17, 0.225, -0.095], [0.17, 0.225, -0.095], 0.01, 0x8f939c, 6, 0),
    sm(place(new THREE.CapsuleGeometry(0.035, 0.16, 4, 10), [0, 0.228, -0.095], [0, 0, HALF]), color),
    ...both((s) => sm(span((l) => cyl(0.021, 0.021, l, 10), [0.3 * s, 0.22, -0.118], [0.41 * s, 0.214, -0.145]), BLACK)),
    ...both((s) => sm(place(cyl(0.026, 0.026, 0.012, 10), [0.412 * s, 0.214, -0.146], [0, 0, HALF]), DARK)),
    ...both((s) => pipe([[0.27 * s, 0.215, -0.09], [0.31 * s, 0.205, -0.045], [0.4 * s, 0.2, -0.06]], 0.006, 0xb9bdc8, 5)),
    ...both((s) => paint(place(box(0.035, 0.035, 0.04), [0.275 * s, 0.218, -0.105]), DARK, 0.03)),
    // hand guards
    ...both((s) => slab([[-0.18, 0.165], [-0.06, 0.17], [-0.03, 0.215], [-0.05, 0.26], [-0.16, 0.25]], 0.1, color, { x: 0.345 * s, bevel: 0.012, curved: true })),
    // front number plate and mudguard
    place(plate([[-0.14, 0.12], [0.14, 0.12], [0.16, -0.02], [0.1, -0.2], [-0.1, -0.2], [-0.16, -0.02]], 0.03, WHITE), [0, -0.02, 0.135], [-0.32, 0, 0]),
    place(plate([[-0.09, 0.07], [0.09, 0.07], [0.1, -0.02], [0.06, -0.12], [-0.06, -0.12], [-0.1, -0.02]], 0.012, color), [0, -0.02, 0.152], [-0.32, 0, 0]),
    slab([loc(0.42, 0.83), loc(0.7, 0.875), loc(1.0, 0.86), loc(1.24, 0.76), loc(1.23, 0.73), loc(1.0, 0.815), loc(0.7, 0.83), loc(0.42, 0.79)], 0.2, color, { bevel: 0.03, curved: true }),
  ];
}

// ---------------------------------------------------------------- rider

const HEAD: V3 = [0, 1.85, 0.2];
const at = (o: V3) => add(HEAD, o);

function hairParts(l: Look, helmet: boolean, hatOn: boolean) {
  const c = HAIR_COLORS[l.hairColor] ?? HAIR_COLORS[0];
  const top = () => paint(place(dome(0.164), at([0, 0.02, -0.01]), [0, 0, 0], [1, 0.9, 1.06]), c, 0.08);
  const out: THREE.BufferGeometry[] = [];
  switch (HAIRS[l.hair]) {
    case 'Short':
      if (!helmet) out.push(paint(place(box(0.27, 0.12, 0.06), at([0, -0.01, -0.13])), c, 0.08));
      if (!hatOn) out.push(top());
      break;
    case 'Long':
      out.push(paint(place(box(0.3, 0.34, 0.08), at([0, helmet ? -0.2 : -0.12, -0.15])), c, 0.1));
      if (!helmet) out.push(...both((s) => paint(place(box(0.04, 0.26, 0.17), at([0.155 * s, -0.06, -0.04])), c, 0.1)));
      if (!hatOn) out.push(top());
      break;
    case 'Mohawk':
      if (!hatOn) {
        out.push(paint(place(box(0.06, 0.1, 0.3), at([0, 0.16, -0.02])), c, 0.08));
        for (const z of [-0.12, -0.02, 0.08]) out.push(paint(place(new THREE.ConeGeometry(0.035, 0.12, 4), at([0, 0.25, z])), c, 0.1));
      }
      break;
    case 'Curly':
      // a cloud of little curls rather than one smooth ball
      if (!hatOn) {
        out.push(paint(place(ico(0.17, 2), at([0, 0.05, -0.03])), c, 0.06));
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * Math.PI * 2;
          out.push(paint(place(ico(0.085, 0), at([Math.sin(a) * 0.15, 0.1 + Math.cos(a * 2) * 0.04, -0.03 + Math.cos(a) * 0.13])), c, 0.18));
        }
        out.push(paint(place(ico(0.1, 0), at([0, 0.2, -0.04])), c, 0.18));
      }
      else if (!helmet) out.push(...[-1, 0, 1].map((s) => paint(place(ico(0.08, 0), at([0.1 * s, -0.04, -0.13])), c, 0.14)));
      break;
    case 'Ponytail': {
      const base = helmet ? at([0, -0.08, -0.2]) : at([0, 0.02, -0.15]);
      out.push(tube(base, at([0, -0.27, -0.31]), 0.05, c, 6, 0.1));
      out.push(paint(place(cyl(0.056, 0.056, 0.04, 6), add(base, [0, -0.04, -0.02]), [0.6, 0, 0]), 0xff5a3c));
      if (!hatOn) out.push(top());
      break;
    }
  }
  return out;
}

function hatParts(l: Look, color: number) {
  switch (HATS[l.hat]) {
    case 'Helmet': {
      // motocross lid: round shell, a chin bar pushed forward, a peak, goggles on a strap
      const shade = new THREE.Color(color).multiplyScalar(0.72).getHex();
      return [
        blob(at([0, 0.03, -0.01]), [0.212, 0.215, 0.24], color),
        blob(at([0, -0.1, 0.11]), [0.165, 0.105, 0.19], color),
        paint(place(box(0.13, 0.05, 0.03), at([0, -0.115, 0.29]), [-0.15, 0, 0]), 0x17161b, 0.02), // mouth vent
        ...both((s) => paint(place(box(0.02, 0.035, 0.09), at([0.135 * s, -0.11, 0.2]), [0, 0.5 * s, 0]), shade, 0.02)),
        blob(at([0, 0.03, 0.115]), [0.158, 0.075, 0.12], 0x17161b, [0, 0, 0], 1), // eye port
        place(plate([[-0.115, 0.045], [0.115, 0.045], [0.125, -0.01], [0.06, -0.05], [0, -0.035], [-0.06, -0.05], [-0.125, -0.01]], 0.03, 0xffa63c), at([0, 0.03, 0.222])),
        sm(place(new THREE.TorusGeometry(0.2, 0.022, 4, 22), at([0, 0.03, 0.0]), [HALF, 0, 0], [1.06, 1.2, 0.9]), 0x26252c), // strap
        // the peak, tipped up, with a stripe
        place(slab([[0, 0], [0.26, 0.03], [0.27, 0.05], [0, 0.03]], 0.27, color, { bevel: 0.008 }), at([0, 0.14, 0.13]), [0, 0, 0]),
        place(slab([[0.02, 0.032], [0.25, 0.058], [0.25, 0.066], [0.02, 0.04]], 0.07, WHITE, { bevel: 0.002 }), at([0, 0.14, 0.13]), [0, 0, 0]),
        // stripes over the crown
        sm(place(new THREE.TorusGeometry(0.2, 0.012, 4, 18, Math.PI * 0.9), at([0, 0.035, -0.01]), [0, HALF, 0], [1.2, 1.09, 1]), WHITE),
        ...both((s) => paint(place(box(0.012, 0.03, 0.1), at([0.07 * s, 0.215, 0.03]), [0.2, 0, 0]), 0x17161b, 0.02)), // vents
      ];
    }
    case 'Cap': return [
      paint(place(dome(0.168), at([0, 0.03, 0])), color, 0.08),
      paint(place(box(0.22, 0.025, 0.17), at([0, 0.05, 0.2]), [-0.1, 0, 0]), color, 0.05),
      paint(place(cyl(0.025, 0.025, 0.02, 6), at([0, 0.2, 0])), WHITE),
    ];
    case 'Beanie': return [
      paint(place(dome(0.172), at([0, 0.03, 0]), [0, 0, 0], [1, 1.15, 1]), color, 0.08),
      paint(place(cyl(0.175, 0.175, 0.07, 8), at([0, 0.05, 0])), 0x2a2733, 0.06),
      paint(place(ico(0.055, 0), at([0, 0.24, 0])), WHITE, 0.08),
    ];
    case 'Cowboy': return [
      paint(place(cyl(0.3, 0.3, 0.025, 10), at([0, 0.08, 0])), 0x8a5a32, 0.06),
      paint(place(cyl(0.13, 0.155, 0.17, 8), at([0, 0.17, 0])), 0x8a5a32, 0.06),
      paint(place(cyl(0.157, 0.157, 0.04, 8), at([0, 0.11, 0])), 0x3a2416),
    ];
    case 'Viking': return [
      paint(place(dome(0.176), at([0, 0.02, 0])), 0x9a9aa6, 0.08),
      paint(place(cyl(0.18, 0.18, 0.045, 8), at([0, 0.035, 0])), 0x6e6e78, 0.05),
      ...both((s) => paint(place(new THREE.ConeGeometry(0.06, 0.32, 5), at([0.24 * s, 0.17, 0]), [0, 0, -0.8 * s]), 0xf1e6c8, 0.06)),
      paint(place(box(0.03, 0.11, 0.02), at([0, -0.02, 0.178])), 0x6e6e78),
    ];
    case 'Top hat': return [
      paint(place(cyl(0.22, 0.22, 0.02, 10), at([0, 0.1, 0])), 0x1c1a20, 0.05),
      paint(place(cyl(0.13, 0.13, 0.27, 10), at([0, 0.24, 0])), 0x1c1a20, 0.05),
      paint(place(cyl(0.134, 0.134, 0.05, 10), at([0, 0.14, 0])), color, 0.04),
    ];
  }
  return [];
}

function riderLower(color: number) {
  const pants = 0x2b2a34, boot = 0xf1eee6, sole = 0x17161b;
  const shade = new THREE.Color(color).multiplyScalar(0.8).getHex();
  const hip = (s: number): V3 => [0.11 * s, 1.13, -0.1], knee = (s: number): V3 => [0.205 * s, 1.04, 0.27], ankle = (s: number): V3 => [0.225 * s, 0.63, 0.04];
  return [
    blob([0, 1.14, -0.14], [0.2, 0.13, 0.17], pants),
    ...both((s) => cap(hip(s), knee(s), 0.088, pants)),
    ...both((s) => cap([0.185 * s, 1.1, 0.0], [0.24 * s, 1.055, 0.19], 0.052, color)), // stripe down the outside of the thigh
    ...both((s) => blob(add(knee(s), [0.005 * s, 0, 0.02]), [0.1, 0.1, 0.11], 0x3d3c47)), // knee guard
    ...both((s) => cap(knee(s), [0.225 * s, 0.84, 0.13], 0.075, pants)),
    // motocross boots: tall shaft, buckles, a chunky foot on the peg
    ...both((s) => cap([0.225 * s, 0.86, 0.135], ankle(s), 0.083, boot)),
    ...both((s) => cap([0.225 * s, 0.57, -0.07], [0.225 * s, 0.555, 0.15], 0.066, boot)),
    ...both((s) => paint(place(box(0.135, 0.035, 0.31), [0.225 * s, 0.497, 0.04]), sole, 0.03)),
    ...both((s) => paint(place(box(0.14, 0.04, 0.09), [0.225 * s, 0.515, -0.085]), sole, 0.03)),
    ...both((s) => paint(place(box(0.03, 0.035, 0.1), [0.3 * s, 0.8, 0.1], [0.38, 0, 0]), shade, 0.03)),
    ...both((s) => paint(place(box(0.03, 0.035, 0.1), [0.3 * s, 0.7, 0.065], [0.38, 0, 0]), shade, 0.03)),
    ...both((s) => paint(place(box(0.025, 0.07, 0.09), [0.14 * s, 0.76, 0.1], [0.38, 0, 0]), 0x3d3c47, 0.03)), // inner shin plate
  ];
}

const NECK: V3 = [0, 1.72, 0.15];
function bigHead(parts: THREE.BufferGeometry[]) {
  for (const g of parts) g.translate(-NECK[0], -NECK[1], -NECK[2]).scale(1.32, 1.32, 1.32).translate(NECK[0], NECK[1], NECK[2]);
  return parts;
}

function riderUpper(color: number, l: Look) {
  const glove = 0x1b1a20, skin = SKINS[l.skin] ?? SKINS[0];
  const shade = new THREE.Color(color).multiplyScalar(0.75).getHex();
  const helmet = HATS[l.hat] === 'Helmet', hatOn = HATS[l.hat] !== 'No hat';
  const sh = (s: number): V3 => [0.225 * s, 1.565, 0.09], el = (s: number): V3 => [0.375 * s, 1.405, 0.285], wr = (s: number): V3 => [0.34 * s, 1.262, 0.455];
  return [
    // jersey: waist, chest, shoulders, a white band and number on the back
    sm(place(new THREE.CapsuleGeometry(0.128, 0.2, 5, 14), [0, 1.3, -0.045], [0.5, 0, 0], [1.28, 1, 1]), color),
    blob([0, 1.5, 0.065], [0.235, 0.17, 0.155], color, [0.5, 0, 0]),
    ...both((s) => blob(sh(s), [0.09, 0.085, 0.09], color)),
    sm(place(new THREE.TorusGeometry(0.066, 0.022, 6, 14), [0, 1.625, 0.1], [HALF + 0.3, 0, 0]), shade), // collar
    place(plate([[-0.11, 0.1], [0.11, 0.1], [0.12, -0.08], [0, -0.13], [-0.12, -0.08]], 0.02, WHITE), [0, 1.47, -0.105], [0.5, Math.PI, 0]),
    sm(place(new THREE.TorusGeometry(0.15, 0.02, 5, 18), [0, 1.21, -0.1], [HALF + 0.5, 0, 0], [1.25, 1, 1]), WHITE), // waistband
    // arms: elbows up and out, hands on the grips
    ...both((s) => cap(sh(s), el(s), 0.062, color)),
    ...both((s) => cap(el(s), wr(s), 0.054, color)),
    ...both((s) => cap([0.356 * s, 1.33, 0.375], [0.347 * s, 1.292, 0.42], 0.059, WHITE)), // cuff band
    ...both((s) => blob(add(el(s), [0.012 * s, 0, 0]), [0.066, 0.066, 0.066], 0x3d3c47)), // elbow guard
    ...both((s) => blob([0.335 * s, 1.235, 0.49], [0.058, 0.05, 0.07], glove, [0.4, 0, 0])),
    ...both((s) => cap([0.3 * s, 1.222, 0.505], [0.375 * s, 1.218, 0.495], 0.03, glove, 8)),
    cap([0, 1.6, 0.1], [0, 1.73, 0.16], 0.052, skin),
    // the head: cartoon-big, grown from the top of the neck
    ...bigHead([...(helmet ? [] : [
      blob(HEAD, [0.152, 0.168, 0.158], skin),
      ...both((s) => blob(at([0.056 * s, 0.015, 0.14]), [0.022, 0.026, 0.014], 0x18141c, [0, 0, 0], 1)),
      blob(at([0, -0.03, 0.155]), [0.022, 0.03, 0.03], skin, [0, 0, 0], 1),
      ...both((s) => blob(at([0.152 * s, -0.01, 0]), [0.018, 0.04, 0.03], skin, [0, 0, 0], 1)),
      paint(place(box(0.07, 0.012, 0.01), at([0, -0.085, 0.142])), 0x8a4a3a, 0),
    ]),
    ...hairParts(l, helmet, hatOn),
    ...hatParts(l, color)]),
  ];
}

/** The bike and the rider's legs: everything that neither steers, spins nor leans. */
export function bodyParts(color: number) {
  return [...bikeParts(color), ...riderLower(color)];
}
/** The rider from the waist up, in bike space: the game hangs it on a pivot at HIPS. */
export function upperParts(color: number, look: Look) {
  return riderUpper(color, look);
}
/** Bike and whole rider in one piece, for ghosts. */
export function frameParts(color: number, look: Look) {
  return [...bodyParts(color), ...upperParts(color, look)];
}

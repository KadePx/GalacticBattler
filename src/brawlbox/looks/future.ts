// Brawlbox looks: Far Future. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import * as THREE from 'three';
import { ball, box, cone, cyl, man, place, team, BLACK, IRON, STEEL, T, type ModelSet, type Part } from '../parts';

const PI = Math.PI;
const HULL = 0x3a4250, WHITE = 0xe8e8ee, CYAN = 0x3fd0ff, VIOLET = 0xb060ff, COPPER = 0xc87a3a, HOT = 0xff5a3a, FLAME = 0xffa030;
const GREY = 0x9aa89a, CHITIN = 0x4a2038, LIME = 0xb8e04a, BONE = 0xe8e2d0, CRYS = 0x6ae0d8, CRYS2 = 0xb090ff, MINT = 0x8affc0, SPARK = 0xa8f0ff;

const UP = new THREE.Vector3(0, 1, 0);
function aim(geo: THREE.BufferGeometry, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize();
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d));
  geo.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return geo;
}
const dist = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => Math.hypot(x1 - x0, y1 - y0, z1 - z0);
/** A square bar from one point to another. */
const beam = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t: number, color: number): Part =>
  ({ geo: aim(new THREE.BoxGeometry(t, dist(x0, y0, z0, x1, y1, z1), t), x0, y0, z0, x1, y1, z1), color });
/** A spike with its base at the first point and its tip at the second. */
const spike = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, color: number, seg = 4): Part =>
  ({ geo: aim(new THREE.ConeGeometry(r, dist(x0, y0, z0, x1, y1, z1), seg), x0, y0, z0, x1, y1, z1), color });
/** A ring. Upright and facing forwards as made; rx = PI / 2 lays it flat. */
const tor = (R: number, tube: number, x: number, y: number, z: number, color: number, rx = 0, rz = 0, seg = 10): Part =>
  ({ geo: place(new THREE.TorusGeometry(R, tube, 4, seg), x, y, z, rx, rz), color });
/** A crystal: two pyramids base to base, the girdle at (x, y, z). */
function gem(r: number, h: number, x: number, y: number, z: number, color: number, seg = 4, rx = 0, rz = 0): Part[] {
  const a = new THREE.ConeGeometry(r, h * 0.68, seg).translate(0, h * 0.34, 0), b = new THREE.ConeGeometry(r, h * 0.32, seg).rotateX(PI).translate(0, -h * 0.16, 0);
  return [{ geo: place(a, x, y, z, rx, rz), color }, { geo: place(b, x, y, z, rx, rz), color }];
}
/** n things in a circle of radius R: f gets the spot, the unit direction and the turn that faces a box outwards. */
function ring(n: number, R: number, f: (x: number, z: number, cx: number, cz: number, ry: number, i: number) => Part | Part[], a0 = 0): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * PI * 2, cx = Math.cos(a), cz = Math.sin(a); out.push(...[f(cx * R, cz * R, cx, cz, PI / 2 - a, i)].flat()); }
  return out;
}
const SIDES = [-1, 1];
const body = (c: number, skin: number) => man({ b: 'man', c, skin }).slice(0, 8); // legs, team tunic, belt, team arms, hands: no head

export const MODELS: ModelSet = {
  // a quad-rotor: an X of arms with four team-coloured rotor discs
  drone: () => [
    box(0.26, 0.18, 0.4, 0, 0.26, 0, HULL), team(box(0.22, 0.06, 0.32, 0, 0.38, 0, T)),
    box(0.9, 0.05, 0.08, 0, 0.3, 0, IRON, 0, 0, PI / 4), box(0.9, 0.05, 0.08, 0, 0.3, 0, IRON, 0, 0, -PI / 4),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => team(cyl(0.19, 0.19, 0.03, sx * 0.32, 0.36, sz * 0.32, T, 8))),
    ball(0.08, 0, 0.24, 0.22, HOT), box(0.06, 0.06, 0.34, 0, 0.14, 0.12, BLACK),
  ],

  // white armour, a dome helmet with a T visor, a long rifle
  trooper: () => [
    ...body(WHITE, WHITE),
    ball(0.34, 0, 1.8, 0, WHITE, 1, 1.05), box(0.42, 0.1, 0.08, 0, 1.84, 0.28, BLACK), box(0.1, 0.26, 0.08, 0, 1.72, 0.28, BLACK),
    team(box(0.5, 0.6, 0.24, 0, 1.2, -0.32, T)), cyl(0.02, 0.02, 0.8, 0.2, 1.85, -0.36, IRON, 4),
    team(box(0.32, 0.14, 0.36, -0.48, 1.56, 0, T)), team(box(0.32, 0.14, 0.36, 0.48, 1.56, 0, T)),
    box(0.1, 0.14, 1.5, 0.5, 1.02, 0.6, BLACK), box(0.14, 0.22, 0.4, 0.5, 0.98, 0.15, WHITE), ball(0.1, 0.5, 1.02, 1.38, CYAN),
  ],

  // a hunched brawler: barrel chest, tiny head, a team-coloured back fin and wrecking-ball fists down to its knees
  robot: () => {
    const c = 0xb4bcc2, p: Part[] = [
      box(0.34, 0.7, 0.4, -0.28, 0.35, 0, IRON), box(0.34, 0.7, 0.4, 0.28, 0.35, 0, IRON), box(0.8, 0.25, 0.5, 0, 0.8, 0, HULL),
      box(1.3, 0.95, 0.85, 0, 1.45, 0.08, c, 0.2), team(box(0.8, 0.55, 0.1, 0, 1.5, 0.55, T, 0.2)),
      team(box(0.16, 0.9, 1.0, 0, 2.1, -0.3, T, 0.2)),
      box(0.36, 0.3, 0.36, 0, 2.02, 0.34, HULL), box(0.28, 0.1, 0.05, 0, 2.04, 0.53, HOT),
      cyl(0.02, 0.02, 0.8, 0.4, 2.3, 0, IRON, 4), ball(0.08, 0.4, 2.72, 0, HOT),
    ];
    for (const s of SIDES) p.push(
      box(0.4, 0.4, 0.5, s * 0.82, 1.8, 0.08, c), box(0.24, 0.8, 0.28, s * 0.88, 1.25, 0.18, IRON),
      team(ball(0.42, s * 0.9, 0.62, 0.32, T)), box(0.2, 0.2, 0.2, s * 0.9, 0.62, 0.74, STEEL, 0.8, 0.8),
    );
    return p;
  },

  // a huge shoulder cannon with a glowing orb at the muzzle and a fuel tank on the back
  plasma: () => [
    ...body(0x3a3048, 0x2a2230),
    box(0.46, 0.44, 0.46, 0, 1.78, 0, 0x3a3048), box(0.38, 0.14, 0.06, 0, 1.82, 0.24, VIOLET),
    cyl(0.2, 0.26, 1.9, 0.52, 1.82, 0.35, IRON, 8, PI / 2), cyl(0.32, 0.32, 0.2, 0.52, 1.82, 1.2, HULL, 8, PI / 2),
    ball(0.34, 0.52, 1.82, 1.5, VIOLET), cyl(0.3, 0.3, 0.16, 0.52, 1.82, 0.1, VIOLET, 8, PI / 2),
    cyl(0.28, 0.28, 0.9, -0.05, 1.3, -0.45, VIOLET, 7), cyl(0.3, 0.3, 0.12, -0.05, 1.8, -0.45, HULL, 7), cyl(0.3, 0.3, 0.12, -0.05, 0.85, -0.45, HULL, 7),
    beam(-0.05, 1.8, -0.45, 0.52, 1.9, -0.5, 0.09, BLACK),
    team(box(0.44, 0.2, 0.5, -0.5, 1.6, 0, T)), team(box(0.3, 0.12, 0.8, 0.52, 2.06, 0.3, T)),
  ],

  // a squat bot behind a wall of a shield: three tall team panels with a view slit
  shieldbot: () => {
    const c = 0x4a6a8a, p: Part[] = [
      box(0.4, 0.7, 0.5, -0.35, 0.35, -0.1, IRON), box(0.4, 0.7, 0.5, 0.35, 0.35, -0.1, IRON),
      box(1.2, 1.0, 0.9, 0, 1.2, -0.15, c), team(box(1.0, 0.14, 0.8, 0, 1.76, -0.2, T)), team(box(0.8, 0.7, 0.12, 0, 1.25, -0.64, T)),
      box(0.44, 0.36, 0.4, 0, 2.0, -0.1, HULL), box(0.34, 0.1, 0.05, 0, 2.02, 0.11, CYAN),
      beam(-0.6, 1.4, 0, -0.7, 1.3, 0.7, 0.24, c), beam(0.6, 1.4, 0, 0.7, 1.3, 0.7, 0.24, c),
      team(box(1.3, 2.7, 0.16, 0, 1.4, 0.85, T)), box(1.34, 0.14, 0.2, 0, 2.8, 0.85, STEEL), box(1.34, 0.14, 0.2, 0, 0.1, 0.85, STEEL),
      box(0.7, 0.12, 0.04, 0, 2.2, 0.95, BLACK), box(0.3, 0.9, 0.06, 0, 1.2, 0.95, STEEL), box(0.9, 0.3, 0.06, 0, 1.2, 0.95, STEEL),
    ];
    for (const s of SIDES) p.push(
      team(box(0.8, 2.7, 0.16, s * 0.98, 1.4, 0.68, T, 0, 0, s * 0.45)), box(0.84, 0.14, 0.2, s * 0.98, 2.8, 0.68, STEEL, 0, 0, s * 0.45),
      cone(0.1, 0.4, s * 0.66, 2.95, 0.82, STEEL, 4),
    );
    return p;
  },

  // a towering two-legged walker: reverse-jointed legs, a cockpit pod and twin arm cannons
  mech: () => {
    const c = 0x6a7a8a, GLASS = 0x58c8e8, p: Part[] = [
      box(3.2, 0.7, 1.3, 0, 3.85, 0.2, HULL), cyl(0.7, 0.85, 0.6, 0, 4.4, 0.2, IRON, 8),
      box(2.6, 1.7, 3.0, 0, 5.5, 0.2, c), team(box(2.3, 0.2, 2.5, 0, 6.42, 0, T)),
      box(2.2, 0.9, 1.1, 0, 5.2, 2.0, c, 0.45), box(1.9, 0.95, 0.14, 0, 5.85, 1.78, GLASS, -0.55), box(2.3, 0.3, 0.5, 0, 4.8, 1.7, HULL),
      cyl(0.1, 0.1, 1.3, -0.3, 4.7, 2.3, BLACK, 5, PI / 2), cyl(0.1, 0.1, 1.3, 0.3, 4.7, 2.3, BLACK, 5, PI / 2),
      box(2.0, 1.3, 0.9, 0, 5.4, -1.6, HULL), team(box(1.4, 0.8, 0.1, 0, 5.5, -2.08, T)),
      beam(-0.6, 5.9, -1.8, -0.6, 7.2, -2.4, 0.28, IRON), beam(0.6, 5.9, -1.8, 0.6, 7.2, -2.4, 0.28, IRON),
      box(1.1, 0.7, 1.3, -0.6, 6.85, -0.4, HULL), ...[-0.9, -0.3].flatMap((x) => [6.7, 7.0].map((y) => ball(0.13, x, y, 0.28, HOT))),
      cyl(0.03, 0.03, 1.8, 0.9, 7.4, -0.9, IRON, 4), ball(0.1, 0.9, 8.3, -0.9, HOT), ball(0.22, 0.8, 6.65, 0.9, 0xfff2c0),
    ];
    for (const s of SIDES) {
      const x = s * 1.3;
      p.push(
        box(1.0, 0.4, 2.0, x, 0.2, 0.1, HULL), box(0.34, 0.34, 0.7, x - 0.3, 0.2, 1.3, IRON), box(0.34, 0.34, 0.7, x + 0.3, 0.2, 1.3, IRON), box(0.4, 0.34, 0.6, x, 0.22, -1.1, IRON),
        beam(x, 0.4, 0, x, 2.3, -0.95, 0.5, IRON), ball(0.46, x, 2.3, -0.95, HULL), beam(x, 2.3, -0.95, x, 3.8, 0.2, 0.75, c),
        team(beam(x + s * 0.45, 2.5, -0.85, x + s * 0.45, 3.9, 0.3, 0.55, T)), beam(x, 0.9, 0.5, x, 2.2, -0.5, 0.16, STEEL),
        box(0.8, 1.0, 1.3, s * 1.75, 5.6, 0.2, HULL), team(box(1.1, 0.3, 1.7, s * 1.85, 6.2, 0.2, T)),
        box(0.9, 0.9, 1.8, s * 2.15, 5.05, 0.9, c), team(box(0.94, 0.2, 1.2, s * 2.15, 5.55, 0.8, T)),
        cyl(0.17, 0.17, 2.6, s * 2.15, 5.25, 2.9, BLACK, 6, PI / 2), cyl(0.17, 0.17, 2.6, s * 2.15, 4.85, 2.9, BLACK, 6, PI / 2),
        box(0.5, 0.9, 0.2, s * 2.15, 5.05, 3.4, HULL), ball(0.16, s * 2.15, 5.25, 4.25, CYAN), ball(0.16, s * 2.15, 4.85, 4.25, CYAN),
      );
    }
    return p;
  },

  // no wheels: a wedge hull floating on a dark skirt with a glow beneath, engine pods and a rail cannon
  hovertank: () => {
    const c = 0x9ab8d8, SKIRT = 0x2a2e36, p: Part[] = [
      box(3.2, 0.5, 4.6, 0, 0.6, 0, SKIRT), box(2.8, 0.3, 4.2, 0, 0.3, 0, SKIRT), box(3.0, 0.08, 4.4, 0, 0.12, 0, CYAN),
      box(3.0, 0.7, 3.4, 0, 1.15, -0.4, c), box(3.0, 0.5, 1.7, 0, 1.05, 1.9, c, 0.3), team(box(2.4, 0.12, 2.6, 0, 1.56, -0.5, T)),
      box(1.4, 0.06, 1.0, 0, 1.33, 1.9, HULL, 0.3),
      cyl(1.0, 1.25, 0.6, 0, 1.9, -0.5, c, 8), team(cyl(0.85, 0.85, 0.12, 0, 2.25, -0.5, T, 8)), box(0.4, 0.3, 0.5, 0.5, 2.4, -0.8, HULL),
      box(0.14, 0.22, 3.8, -0.24, 1.95, 1.9, IRON), box(0.14, 0.22, 3.8, 0.24, 1.95, 1.9, IRON), box(0.1, 0.1, 3.6, 0, 1.95, 1.9, CYAN),
      box(0.8, 0.46, 0.3, 0, 1.95, 1.0, HULL), box(0.8, 0.46, 0.3, 0, 1.95, 2.1, HULL), box(0.8, 0.46, 0.3, 0, 1.95, 3.2, HULL),
      ball(0.2, 0, 1.95, 3.9, CYAN), cyl(0.03, 0.03, 1.6, -0.7, 2.9, -1.2, IRON, 4),
    ];
    for (const s of SIDES) p.push(
      cyl(0.5, 0.5, 3.6, s * 1.75, 1.05, -0.4, IRON, 8, PI / 2), cone(0.5, 0.8, s * 1.75, 1.05, 1.8, HULL, 8, PI / 2),
      cyl(0.42, 0.42, 0.12, s * 1.75, 1.05, -2.22, CYAN, 8, PI / 2), team(box(0.6, 0.12, 2.2, s * 1.75, 1.56, -0.4, T)),
      team(box(0.14, 1.1, 1.0, s * 1.1, 2.0, -2.1, T, -0.4)),
    );
    return p;
  },

  // each body is a puff of specks around a team-coloured core
  nanite: () => [
    team(ball(0.16, 0, 0.34, 0, T)),
    ...[[0.2, 0.1, 0.1], [-0.22, 0.2, 0.05], [0.05, 0.5, -0.2], [-0.1, 0.6, 0.18], [0.26, 0.42, -0.05], [-0.26, 0.44, -0.18], [0.1, 0.06, -0.22], [0, 0.7, 0], [-0.05, 0.2, 0.27], [0.18, 0.62, 0.14]]
      .map(([x, y, z], i) => (i % 3 === 0 ? box(0.1, 0.1, 0.1, x, y, z, HULL, 0.6, 0.6) : ball(0.07 + (i % 2) * 0.02, x, y, z, i % 4 === 1 ? CYAN : STEEL))),
  ],

  // a tripod with a copper coil, a toroid and a crackling ball on top
  teslacoil: () => {
    const p: Part[] = [
      cyl(1.0, 0.7, 0.9, 0, 3.1, 0, HULL, 8), team(cyl(1.2, 1.2, 0.28, 0, 3.55, 0, T, 8)), ball(0.24, 0, 3.0, 0.85, HOT),
      cyl(0.28, 0.42, 2.5, 0, 4.9, 0, IRON, 8),
      ...[0, 1, 2, 3, 4].map((i) => tor(0.62 - i * 0.05, 0.1, 0, 4.0 + i * 0.42, 0, COPPER, PI / 2)),
      tor(0.85, 0.24, 0, 6.3, 0, STEEL, PI / 2), ball(0.55, 0, 6.95, 0, SPARK),
      beam(0.4, 7.0, 0, 1.2, 7.6, 0.3, 0.08, SPARK), beam(1.2, 7.6, 0.3, 1.5, 6.9, -0.2, 0.08, SPARK), beam(1.5, 6.9, -0.2, 2.1, 7.2, 0.1, 0.08, SPARK),
      beam(-0.4, 6.9, 0.2, -1.1, 6.3, 0.7, 0.08, SPARK), beam(-1.1, 6.3, 0.7, -1.3, 6.9, 1.2, 0.08, SPARK),
      beam(0, 7.3, -0.3, -0.3, 8.0, -0.9, 0.08, SPARK), beam(-0.3, 8.0, -0.9, 0.3, 8.2, -1.3, 0.08, SPARK),
    ];
    p.push(...ring(3, 1, (_x, _z, cx, cz) => [
      beam(cx * 0.6, 3.0, cz * 0.6, cx * 1.6, 3.9, cz * 1.6, 0.32, HULL), ball(0.32, cx * 1.6, 3.9, cz * 1.6, IRON),
      beam(cx * 1.6, 3.9, cz * 1.6, cx * 1.9, 0.15, cz * 1.9, 0.24, IRON), cyl(0.36, 0.48, 0.25, cx * 1.9, 0.13, cz * 1.9, HULL, 6),
      team(beam(cx * 1.72, 3.0, cz * 1.72, cx * 1.86, 1.4, cz * 1.86, 0.36, T)),
    ], PI / 2));
    return p;
  },

  // black-clad, a glowing visor, two neon blades and a long team scarf streaming behind
  cyborg: () => {
    const NEON = 0xff3a8a;
    return [
      ...body(BLACK, 0x8a9098),
      box(0.44, 0.44, 0.44, 0, 1.78, 0, BLACK), box(0.38, 0.09, 0.05, 0, 1.82, 0.23, NEON),
      team(box(0.48, 0.1, 0.48, 0, 1.94, 0, T)), team(box(0.34, 0.1, 1.5, 0, 1.6, -0.95, T, 0.3)), team(box(0.12, 0.06, 0.8, 0.14, 1.98, -0.6, T, 0.5)),
      box(0.78, 0.14, 0.48, 0, 1.3, 0, BLACK, 0, 0.6),
      beam(0.52, 0.9, 0.3, 0.52, 2.5, 1.2, 0.08, NEON), box(0.24, 0.06, 0.06, 0.52, 1.0, 0.36, STEEL),
      beam(-0.52, 0.9, 0.3, -0.9, 1.6, 1.5, 0.08, NEON), box(0.24, 0.06, 0.06, -0.54, 0.98, 0.38, STEEL),
    ];
  },

  // little grey men: a huge head, black almond eyes, stick limbs and a ray gun
  alien: () => [
    box(0.12, 0.5, 0.12, -0.1, 0.25, 0, GREY), box(0.12, 0.5, 0.12, 0.1, 0.25, 0, GREY),
    team(box(0.4, 0.55, 0.26, 0, 0.76, 0, T)), team(cyl(0.44, 0.2, 0.14, 0, 1.06, 0, T, 6)),
    beam(-0.22, 0.98, 0, -0.42, 0.5, 0.12, 0.08, GREY), beam(0.22, 0.98, 0, 0.38, 0.62, 0.3, 0.08, GREY),
    ball(0.44, 0, 1.52, 0, GREY, 1.05, 1.1), cone(0.3, 0.45, 0, 1.16, 0.06, GREY, 5, PI),
    ball(0.17, -0.18, 1.48, 0.36, BLACK, 1.25, 0.5), ball(0.17, 0.18, 1.48, 0.36, BLACK, 1.25, 0.5),
    box(0.08, 0.1, 0.44, 0.38, 0.64, 0.5, STEEL), ball(0.11, 0.38, 0.66, 0.78, MINT), tor(0.12, 0.03, 0.38, 0.65, 0.58, STEEL, 0, 0, 6),
  ],

  // the classic: a team-coloured disc, a glass dome with the pilot inside, a ring of lights
  saucer: () => [
    cyl(2.2, 0.9, 0.55, 0, 0.6, 0, 0xc8d2d8, 10), team(cyl(1.2, 2.25, 0.5, 0, 1.12, 0, T, 10)), cyl(2.32, 2.32, 0.1, 0, 0.88, 0, HULL, 10),
    ball(0.95, 0, 1.45, 0, 0x8ae0d0, 0.85), ball(0.34, 0, 1.75, 0.3, GREY), ball(0.1, -0.12, 1.78, 0.56, BLACK), ball(0.1, 0.12, 1.78, 0.56, BLACK),
    cyl(1.22, 1.22, 0.1, 0, 1.38, 0, STEEL, 10),
    ...ring(10, 1.85, (x, z) => ball(0.14, x, 0.98, z, 0xffe890)),
    cyl(0.5, 0.3, 0.3, 0, 0.2, 0, HULL, 8), cone(0.3, 0.5, 0, -0.05, 0, CYAN, 6, PI),
    ...ring(3, 1.3, (x, z) => ball(0.26, x, 0.32, z, HULL), PI / 2),
  ],

  // a city in the sky: four tiers, hangar pods on pylons, a great gun underneath and a spire on top
  mothership: () => {
    const c = 0x7a8a9a, LAMP = 0xffe890;
    return [
      cone(1.2, 1.7, 0, 0.85, 0, HULL, 8, PI), ball(0.42, 0, 0.12, 0, CYAN),
      ...ring(6, 1, (_x, _z, cx, cz) => spike(cx * 2.0, 1.8, cz * 2.0, cx * 1.4, 0.15, cz * 1.4, 0.26, IRON)),
      cyl(4.6, 1.6, 1.3, 0, 2.2, 0, c, 10), cyl(3.3, 3.3, 0.14, 0, 2.0, 0, HULL, 10),
      team(cyl(5.3, 5.3, 0.46, 0, 3.06, 0, T, 10)), cyl(5.05, 5.05, 0.12, 0, 3.34, 0, HULL, 10),
      ...ring(10, 5.3, (x, z) => ball(0.24, x, 3.06, z, LAMP), PI / 10),
      cyl(3.4, 4.7, 1.0, 0, 3.88, 0, c, 10),
      ...ring(10, 4.02, (x, z, _cx, _cz, ry) => box(0.9, 0.3, 0.2, x, 3.9, z, CYAN, 0, 0, ry)),
      team(cyl(2.3, 3.3, 0.95, 0, 4.85, 0, T, 10)), cyl(2.34, 2.34, 0.1, 0, 5.34, 0, HULL, 10),
      ...ring(5, 2.9, (x, z) => [ball(0.34, x, 5.0, z, HULL), cyl(0.07, 0.07, 0.9, x * 1.12, 5.1, z * 1.12, BLACK, 4)], 0.3),
      cyl(1.2, 1.9, 0.9, 0, 5.8, 0, c, 8), ...ring(8, 1.56, (x, z, _cx, _cz, ry) => box(0.4, 0.26, 0.1, x, 5.8, z, LAMP, 0, 0, ry)),
      ball(1.05, 0, 6.35, 0, 0x8ae0d0, 0.8), cyl(0.08, 0.16, 2.6, 0, 8.3, 0, IRON, 5), ball(0.22, 0, 9.65, 0, HOT),
      tor(0.5, 0.07, 0, 8.2, 0, STEEL, PI / 2, 0, 8), tor(0.32, 0.06, 0, 8.9, 0, STEEL, PI / 2, 0, 8),
      ...ring(4, 1, (_x, _z, cx, cz) => [
        beam(cx * 4.8, 3.0, cz * 4.8, cx * 6.3, 2.7, cz * 6.3, 0.5, HULL),
        ball(0.95, cx * 6.5, 2.6, cz * 6.5, c, 0.7), team(cone(0.55, 1.9, cx * 6.5, 3.9, cz * 6.5, T, 4)),
        cyl(0.5, 0.5, 0.1, cx * 6.5, 2.0, cz * 6.5, CYAN, 8), cyl(0.12, 0.12, 1.2, cx * 6.9, 1.6, cz * 6.9, BLACK, 5),
      ], PI / 4),
    ];
  },

  // a black sphere in a glowing accretion disc, held in three team-coloured claws over a hover sled
  blackhole: () => [
    team(cyl(0.8, 0.95, 0.26, 0, 0.36, 0, T, 8)), cyl(0.6, 0.6, 0.1, 0, 0.16, 0, VIOLET, 8), cyl(0.3, 0.5, 0.4, 0, 0.66, 0, HULL, 6),
    ball(0.72, 0, 1.75, 0, 0x08060c),
    cyl(1.4, 1.4, 0.04, 0, 1.75, 0, FLAME, 10, 0.3), cyl(1.05, 1.05, 0.07, 0, 1.75, 0, 0xfff0c0, 10, 0.3),
    ...ring(3, 1, (_x, _z, cx, cz) => [
      team(beam(cx * 0.7, 0.4, cz * 0.7, cx * 1.55, 1.2, cz * 1.55, 0.2, T)), team(beam(cx * 1.55, 1.2, cz * 1.55, cx * 1.45, 2.5, cz * 1.45, 0.18, T)),
      spike(cx * 1.45, 2.5, cz * 1.45, cx * 0.7, 3.0, cz * 0.7, 0.14, VIOLET),
    ], PI / 6),
  ],

  // a scuttling six-legged bug: big mandibles, a stinger and a team-coloured shell
  xenobug: () => {
    const p: Part[] = [
      ball(0.34, 0, 0.42, -0.2, CHITIN, 0.7, 1.5), team(ball(0.28, 0, 0.56, -0.22, T, 0.55, 1.5)), ball(0.22, 0, 0.4, 0.36, CHITIN),
      ball(0.07, -0.12, 0.5, 0.5, LIME), ball(0.07, 0.12, 0.5, 0.5, LIME),
      spike(-0.16, 0.36, 0.5, -0.04, 0.28, 1.0, 0.07, BONE), spike(0.16, 0.36, 0.5, 0.04, 0.28, 1.0, 0.07, BONE),
      spike(0, 0.5, -0.6, 0, 1.0, -1.0, 0.1, LIME),
    ];
    for (const s of SIDES) for (const z of [0.3, -0.05, -0.4]) p.push(beam(s * 0.2, 0.4, z, s * 0.55, 0.6, z * 1.2, 0.07, CHITIN), beam(s * 0.55, 0.6, z * 1.2, s * 0.66, 0, z * 1.5, 0.06, CHITIN));
    return p;
  },

  // see-through soldiers drawn in scan lines over a little projector
  hologram: () => {
    const HOLO = 0x8ae8ff, w = [0.3, 0.3, 0.3, 0.34, 0.7, 0.9, 0.9, 0.86, 0.3, 0.44, 0.44, 0.3];
    return [
      cyl(0.3, 0.36, 0.1, 0, 0.05, 0, HULL, 8), ball(0.1, 0, 0.14, 0, HOT),
      ...w.flatMap((x, i) => {
        const y = 0.26 + i * 0.155;
        if (i < 3) return [box(0.2, 0.08, 0.24, -0.16, y, 0, HOLO), box(0.2, 0.08, 0.24, 0.16, y, 0, HOLO)];
        return [i >= 4 && i <= 7 ? team(box(x, 0.08, 0.34, 0, y, 0, T)) : box(x, 0.08, i > 8 ? 0.42 : 0.3, 0, y, 0, HOLO)];
      }),
      box(0.06, 0.06, 0.9, 0.42, 1.0, 0.4, HOLO),
    ];
  },

  // flying infantry: twin rocket packs with flames below and team-coloured wings
  jetpack: () => {
    const p: Part[] = [
      ...body(0x4a5560, 0x2a2e36),
      box(0.44, 0.44, 0.46, 0, 1.78, 0, STEEL), box(0.4, 0.14, 0.06, 0, 1.82, 0.24, FLAME), team(box(0.12, 0.14, 0.5, 0, 2.04, 0, T)),
      box(0.7, 0.5, 0.2, 0, 1.3, -0.3, HULL),
    ];
    for (const s of SIDES) p.push(
      cyl(0.2, 0.2, 1.0, s * 0.28, 1.3, -0.5, STEEL, 7), cone(0.2, 0.36, s * 0.28, 1.98, -0.5, HULL, 7), cyl(0.24, 0.16, 0.2, s * 0.28, 0.72, -0.5, BLACK, 7),
      cone(0.2, 0.8, s * 0.28, 0.24, -0.5, FLAME, 5, PI), cone(0.1, 0.5, s * 0.28, 0.4, -0.5, 0xfff0c0, 5, PI),
      team(box(1.2, 0.07, 0.6, s * 0.95, 1.62, -0.55, T, 0, s * 0.3)), team(box(0.07, 0.4, 0.5, s * 1.5, 1.95, -0.6, T)),
      box(0.08, 0.1, 0.5, s * 0.48, 0.86, 0.3, BLACK),
    );
    return p;
  },

  // a tiny round helper under a spinning disc, with a welding arm
  repairbot: () => [
    ball(0.2, 0, 0.36, 0, WHITE), team(cyl(0.21, 0.21, 0.1, 0, 0.36, 0, T, 8)), ball(0.07, 0, 0.38, 0.17, MINT),
    cyl(0.025, 0.025, 0.2, 0, 0.62, 0, IRON, 4), team(cyl(0.3, 0.3, 0.025, 0, 0.72, 0, T, 8)),
    beam(-0.12, 0.26, 0.08, -0.2, 0.06, 0.3, 0.04, IRON), beam(0.12, 0.26, 0.08, 0.2, 0.06, 0.3, 0.04, IRON),
    ball(0.07, 0.2, 0.05, 0.32, 0xfff2a0), box(0.1, 0.04, 0.1, -0.2, 0.05, 0.32, STEEL),
    box(0.14, 0.04, 0.04, 0, 0.5, 0.14, HOT), box(0.04, 0.14, 0.04, 0, 0.5, 0.14, HOT),
  ],

  // walking tanks of men: vast round pauldrons, a sunken helmet, exhaust stacks and a fat bolter
  marine: () => {
    const A = 0x56606e, p: Part[] = [
      box(0.94, 0.3, 0.6, 0, 1.02, 0, HULL), box(1.2, 0.95, 0.8, 0, 1.62, 0, A), team(box(0.84, 0.5, 0.1, 0, 1.76, 0.42, T)),
      team(box(0.44, 0.66, 0.08, 0, 0.72, 0.32, T)),
      box(0.42, 0.4, 0.46, 0, 2.26, 0.06, A), box(0.32, 0.09, 0.05, 0, 2.3, 0.3, HOT), box(0.2, 0.16, 0.1, 0, 2.14, 0.3, HULL),
      box(0.96, 0.9, 0.44, 0, 1.8, -0.6, HULL), team(box(0.7, 0.1, 0.36, 0, 2.3, -0.6, T)),
      box(0.28, 0.36, 1.3, 0.9, 1.04, 0.8, BLACK), cyl(0.08, 0.08, 0.4, 0.9, 1.08, 1.6, IRON, 6, PI / 2), box(0.2, 0.4, 0.26, 0.9, 0.74, 0.7, IRON),
    ];
    for (const s of SIDES) p.push(
      box(0.44, 0.9, 0.52, s * 0.3, 0.45, 0, A), box(0.48, 0.26, 0.7, s * 0.3, 0.13, 0.08, HULL),
      team(ball(0.54, s * 0.88, 2.06, 0, T, 0.85)), box(0.36, 0.8, 0.42, s * 0.9, 1.4, 0.06, A), box(0.38, 0.3, 0.42, s * 0.9, 0.92, 0.16, HULL),
      cyl(0.14, 0.16, 0.8, s * 0.32, 2.6, -0.66, IRON, 6),
    );
    return p;
  },

  // a hovering crystal on three spikes with one team-coloured shard
  shardling: () => [
    ...gem(0.36, 1.3, 0, 0.75, 0, CRYS, 4),
    ...gem(0.2, 0.9, 0.3, 0.8, -0.1, T, 4, 0, -0.6).map(team), ...gem(0.16, 0.7, -0.3, 0.75, 0.05, CRYS2, 4, 0, 0.7),
    ...ring(3, 1, (_x, _z, cx, cz) => spike(cx * 0.14, 0.5, cz * 0.14, cx * 0.45, 0, cz * 0.45, 0.08, CRYS2), PI / 2),
    ball(0.1, 0, 0.9, 0.2, 0xfff0a0),
  ],

  // a hover buoy calling down a strike: a thin beam climbs from it far into the sky
  beacon: () => [
    team(cyl(0.6, 0.75, 0.3, 0, 0.5, 0, T, 8)), cyl(0.45, 0.45, 0.1, 0, 0.28, 0, CYAN, 8),
    cyl(0.16, 0.3, 1.6, 0, 1.4, 0, HULL, 6), ...ring(3, 0.5, (x, z, _cx, _cz, ry) => team(box(0.08, 0.9, 0.5, x, 1.1, z, T, 0, 0, ry + PI / 2)), PI / 2),
    cyl(0.5, 0.1, 0.3, 0, 2.3, 0, STEEL, 8), ball(0.2, 0, 2.5, 0, HOT),
    cyl(0.08, 0.08, 10, 0, 7.6, 0, 0xfff6d0, 5),
    tor(0.5, 0.06, 0, 4.5, 0, CYAN, PI / 2, 0, 8), tor(0.8, 0.06, 0, 7.5, 0, CYAN, PI / 2, 0, 8), tor(1.1, 0.07, 0, 10.5, 0, CYAN, PI / 2, 0, 8),
  ],

  // four claws hold a glowing orb under a wide team-coloured shield ring
  shieldgen: () => [
    box(0.6, 0.6, 2.6, -1.0, 0.3, 0, BLACK), box(0.6, 0.6, 2.6, 1.0, 0.3, 0, BLACK), box(1.7, 0.6, 2.3, 0, 0.75, 0, WHITE),
    box(1.2, 0.06, 0.36, 0, 1.07, 0.7, 0x30b890), box(0.36, 0.06, 1.0, 0, 1.07, 0.7, 0x30b890),
    cyl(0.4, 0.6, 1.2, 0, 1.6, 0, HULL, 8), ball(0.8, 0, 2.9, 0, MINT),
    ...ring(4, 1, (_x, _z, cx, cz) => [beam(cx * 0.9, 1.1, cz * 0.9, cx * 1.6, 2.6, cz * 1.6, 0.24, IRON), beam(cx * 1.6, 2.6, cz * 1.6, cx * 0.9, 3.9, cz * 0.9, 0.2, IRON)], PI / 4),
    team(tor(2.0, 0.2, 0, 3.2, 0, T, PI / 2, 0, 6)), team(tor(1.2, 0.14, 0, 4.1, 0, T, PI / 2, 0, 6)),
    cyl(0.04, 0.1, 1.2, 0, 4.4, 0, STEEL, 5), ball(0.16, 0, 5.0, 0, MINT),
  ],

  // a living spire of crystal, five metres tall, with floating shards for arms
  crystal: () => [
    ...ring(3, 1, (_x, _z, cx, cz) => spike(cx * 0.4, 1.8, cz * 0.4, cx * 1.5, 0, cz * 1.5, 0.36, CRYS), PI / 2),
    ...gem(1.1, 4.0, 0, 2.6, 0, CRYS, 5), ball(0.5, 0, 2.9, 0.8, 0xfff0a0),
    ...gem(0.6, 3.0, 1.2, 2.8, -0.3, T, 4, 0, -0.5).map(team), ...gem(0.6, 3.0, -1.2, 2.8, -0.3, T, 4, 0, 0.5).map(team),
    ...gem(0.7, 3.6, 0, 3.0, -1.0, T, 4, -0.5).map(team),
    ...gem(0.34, 1.8, 2.0, 2.0, 0.9, CRYS2, 4, 1.0), ...gem(0.34, 1.8, -2.0, 2.0, 0.9, CRYS2, 4, 1.0),
    ...gem(0.3, 1.2, 0.6, 4.2, 0.5, CRYS2, 4, 0.4, -0.4), ...gem(0.3, 1.2, -0.6, 4.2, 0.5, CRYS2, 4, 0.4, 0.4),
    ...gem(0.22, 0.8, 1.7, 4.6, -0.6, CRYS2), ...gem(0.22, 0.8, -1.8, 4.3, 0.2, CRYS2),
  ],

  // a capsule slammed into the ground: scorched hull, doors dropped open as ramps, a gun on top
  droppod: () => {
    const c = 0x4a4e58;
    return [
      ...ring(7, 2.0, (x, z, _cx, _cz, _ry, i) => ball(0.5 + (i % 3) * 0.1, x, 0.1, z, 0x5a4a3a, 0.6), 0.4),
      cyl(1.15, 1.55, 2.6, 0, 1.5, 0, c, 8), cyl(0.6, 1.15, 1.6, 0, 3.6, 0, c, 8), team(cyl(1.2, 1.2, 0.5, 0, 2.85, 0, T, 8)),
      cyl(0.75, 0.6, 0.5, 0, 4.65, 0, HULL, 8), cyl(1.6, 1.6, 0.2, 0, 0.3, 0, 0x2a2420, 8),
      ...ring(4, 1, (_x, _z, cx, cz, ry) => [
        team(box(1.3, 0.14, 2.0, cx * 2.35, 0.6, cz * 2.35, T, 0.4, 0, ry)), box(1.0, 1.7, 0.12, cx * 1.36, 1.25, cz * 1.36, BLACK, -0.15, 0, ry),
      ]),
      ...ring(4, 1, (_x, _z, cx, cz, ry) => [
        team(box(0.12, 1.6, 1.1, cx * 1.15, 4.3, cz * 1.15, T, -0.3, 0, ry)), cyl(0.2, 0.26, 0.4, cx * 0.5, 5.0, cz * 0.5, IRON, 6),
      ], PI / 4),
      ball(0.5, 0, 5.2, 0, HULL), box(0.12, 0.12, 1.5, -0.18, 5.4, 0.8, BLACK, -0.3), box(0.12, 0.12, 1.5, 0.18, 5.4, 0.8, BLACK, -0.3),
      box(0.5, 0.06, 0.06, 0, 2.2, 1.42, HOT),
    ];
  },

  // a tracked hull carrying a great upright ring with a dark orb hanging in it and rubble caught in orbit
  gravtank: () => {
    const c = 0x4a4660, ORB = 0x2a1050, ROCK = 0x6a5a4a, p: Part[] = [
      box(2.2, 0.8, 3.8, 0, 0.9, 0, c), box(1.5, 0.6, 1.1, 0, 1.55, 1.3, c), box(1.2, 0.3, 0.06, 0, 1.6, 1.86, CYAN),
      team(box(1.8, 0.12, 1.4, 0, 1.36, -1.1, T)),
      team(tor(1.8, 0.32, 0, 3.3, -0.2, T)), tor(1.2, 0.1, 0, 3.3, -0.2, VIOLET), ball(0.8, 0, 3.3, -0.2, ORB), ball(0.3, 0, 3.3, 0.55, VIOLET),
      box(0.5, 0.3, 0.4, 1.6, 4.9, 0.9, ROCK, 0.5, 0.4), box(0.36, 0.3, 0.3, -2.3, 4.2, 0.7, ROCK, 0.3, 0.8), box(0.3, 0.24, 0.3, -0.6, 5.7, 0.5, ROCK, 0.9, 0.2),
      box(0.3, 0.3, 0.26, 2.4, 2.6, 0.8, ROCK, 0.2, 0.5),
    ];
    for (const s of SIDES) p.push(
      box(0.8, 0.9, 4.2, s * 1.45, 0.45, 0, BLACK), team(box(0.9, 0.12, 3.8, s * 1.45, 0.96, 0, T)),
      box(0.7, 1.2, 0.9, s * 1.55, 1.7, -0.2, HULL),
      spike(s * 1.3, 4.6, -0.2, s * 0.5, 3.8, 1.6, 0.16, STEEL), spike(s * 1.3, 2.0, -0.2, s * 0.5, 2.8, 1.6, 0.16, STEEL),
    );
    return p;
  },

  // a gun and little else: a rail ten metres long on a turntable braced by four outriggers
  railgun: () => {
    const c = 0x7a8494, slope = Math.atan2(1.5, 9.5), p: Part[] = [
      cyl(1.3, 1.5, 0.6, 0, 0.9, 0, HULL, 8), box(1.7, 1.0, 1.9, 0, 1.7, -0.2, c), team(box(1.8, 0.2, 1.7, 0, 2.3, -0.3, T)),
      box(1.5, 1.5, 2.0, 0, 2.0, -2.0, HULL),
      beam(-0.32, 2.1, -2.0, -0.32, 3.6, 7.5, 0.3, IRON), beam(0.32, 2.1, -2.0, 0.32, 3.6, 7.5, 0.3, IRON), beam(0, 2.1, -2.0, 0, 3.6, 7.5, 0.14, CYAN),
      spike(-0.32, 3.6, 7.5, -0.32, 3.75, 8.5, 0.18, IRON), spike(0.32, 3.6, 7.5, 0.32, 3.75, 8.5, 0.18, IRON),
      cyl(0.03, 0.03, 1.4, 0.7, 3.0, -0.6, IRON, 4), cyl(0.5, 0.1, 0.2, -0.6, 2.7, -0.4, STEEL, 8, 0.5),
    ];
    for (let i = 0; i < 5; i++) {
      const t = 0.12 + i * 0.19, y = 2.1 + 1.5 * t, z = -2.0 + 9.5 * t;
      p.push(i % 2 ? box(1.1, 0.8, 0.5, 0, y, z, HULL, -slope) : team(box(1.2, 0.9, 0.7, 0, y, z, T, -slope)));
    }
    for (const s of SIDES) p.push(cyl(0.5, 0.5, 1.5, s * 1.0, 2.0, -2.0, COPPER, 8, PI / 2));
    p.push(...ring(4, 1, (_x, _z, cx, cz) => [beam(cx * 1.0, 0.9, cz * 1.0, cx * 2.3, 0.2, cz * 2.3, 0.3, IRON), cyl(0.45, 0.55, 0.2, cx * 2.3, 0.1, cz * 2.3, HULL, 6)], PI / 4));
    return p;
  },

  // a bloated egg-layer: banded sac, raised head with a team-coloured crest, two scythe arms
  bugqueen: () => {
    const SAC = 0xd8c890, p: Part[] = [
      ball(1.9, 0, 2.0, -1.6, SAC, 0.85, 1.2), ball(1.6, 0, 1.7, -3.5, SAC, 0.85, 1.1), ball(1.1, 0, 1.3, -5.0, SAC, 0.8, 1.1),
      team(tor(1.72, 0.24, 0, 2.0, -1.3, T)), team(tor(1.5, 0.22, 0, 1.75, -3.1, T)), tor(1.0, 0.18, 0, 1.35, -4.7, CHITIN),
      spike(0, 1.3, -5.9, 0, 2.4, -7.2, 0.3, CHITIN),
      ball(1.4, 0, 2.6, 0.8, CHITIN, 0.8, 1.3), team(ball(1.25, 0, 3.05, 0.7, T, 0.5, 1.3)),
      beam(0, 2.9, 1.8, 0, 4.1, 2.7, 0.8, CHITIN), ball(0.85, 0, 4.4, 3.0, CHITIN, 0.9, 1.2),
      ...[-2, -1, 0, 1, 2].map((i) => team(spike(i * 0.3, 4.9, 2.8, i * 0.75, 6.6 - Math.abs(i) * 0.35, 1.9, 0.24, T))),
      ball(0.16, -0.4, 4.6, 3.8, LIME), ball(0.16, 0.4, 4.6, 3.8, LIME), ball(0.12, -0.62, 4.85, 3.5, LIME), ball(0.12, 0.62, 4.85, 3.5, LIME),
      spike(-0.4, 4.0, 3.7, -0.15, 3.0, 4.6, 0.2, BONE), spike(0.4, 4.0, 3.7, 0.15, 3.0, 4.6, 0.2, BONE),
      ...[[0.5, 3.5, -1.0], [-0.7, 3.4, -1.9], [0.3, 3.0, -3.2], [-0.4, 2.9, -4.0], [0.8, 3.0, -2.6]].map(([x, y, z]) => ball(0.38, x, y, z, LIME)),
    ];
    for (const s of SIDES) {
      p.push(beam(s * 1.0, 3.0, 1.6, s * 2.1, 5.4, 2.2, 0.36, CHITIN), spike(s * 2.1, 5.5, 2.1, s * 1.5, 1.8, 4.6, 0.34, BONE));
      for (const z of [1.5, 0.5, -0.5]) p.push(beam(s * 1.0, 2.3, z, s * 2.5, 3.3, z * 1.3, 0.3, CHITIN), beam(s * 2.5, 3.3, z * 1.3, s * 2.9, 0, z * 1.5 + 0.2, 0.22, CHITIN));
    }
    return p;
  },

  // a flying cube six metres on a side: dark plating, glowing seams, team-coloured corners
  cubeship: () => {
    const D = 0x26302e, D2 = 0x3a4a46, G = 0x50e8b8, S = 5.6, y0 = 3.1, p: Part[] = [
      box(S, S, S, 0, y0, 0, D),
      box(S + 0.1, 0.14, S + 0.1, 0, y0, 0, G), box(0.14, S + 0.1, S + 0.1, 0, y0, 0, G), box(S + 0.1, S + 0.1, 0.14, 0, y0, 0, G),
      team(box(1.9, 0.2, 1.9, 0, y0 + S / 2 + 0.06, 0, T, 0, 0, PI / 4)), cyl(0.4, 0.5, 0.4, 0, y0 + S / 2 + 0.3, 0, HULL, 6), ball(0.3, 0, y0 + S / 2 + 0.6, 0, G),
      box(1.3, 0.24, 1.0, 1.5, y0 + S / 2 + 0.06, -1.6, D2), box(0.9, 0.3, 1.5, -1.6, y0 + S / 2 + 0.06, 1.5, D2),
      cone(0.5, 0.8, 0, y0 - S / 2 - 0.4, 0, G, 6, PI),
    ];
    for (const sx of SIDES) for (const sy of SIDES) for (const sz of SIDES) p.push(team(box(1.5, 1.5, 1.5, sx * 2.2, y0 + sy * 2.2, sz * 2.2, T)));
    p.push(...ring(4, S / 2 + 0.05, (x, z, cx, cz, ry) => [
      box(1.4, 1.0, 0.24, x + cz * 0.9, y0 + 0.9, z - cx * 0.9, D2, 0, 0, ry), box(1.0, 1.4, 0.3, x - cz * 0.8, y0 - 0.9, z + cx * 0.8, D2, 0, 0, ry),
      beam(x, y0 + 0.8, z, x + cx * 0.9, y0 + 0.8, z + cz * 0.9, 0.3, BLACK), ball(0.28, x, y0 - 0.8, z, G),
    ]));
    return p;
  },

  // sixteen metres of war machine: pillar legs, a cathedral of a hull, a cannon arm, a claw arm and a banner
  titan: () => {
    const c = 0x5a6472, TRIM = 0xd8c890, p: Part[] = [
      box(6.2, 1.6, 2.8, 0, 9.6, 0, HULL), team(box(2.2, 4.6, 0.16, 0, 7.1, 1.5, T)), box(2.4, 0.3, 0.2, 0, 9.3, 1.5, TRIM), box(2.4, 0.3, 0.2, 0, 4.9, 1.5, TRIM),
      cyl(1.6, 1.9, 1.0, 0, 10.8, 0, IRON, 8),
      box(6.6, 3.2, 4.0, 0, 12.7, 0, c), ball(0.9, 0, 12.3, 2.0, FLAME), tor(1.1, 0.16, 0, 12.3, 2.05, TRIM, 0, 0, 8),
      box(7.0, 0.6, 4.4, 0, 14.5, -0.2, HULL), team(box(3.2, 0.3, 3.8, 0, 14.9, -0.4, T)),
      box(1.7, 1.4, 1.9, 0, 14.9, 2.0, c), box(1.3, 0.24, 0.1, 0, 15.1, 2.96, CYAN), box(1.9, 0.4, 0.8, 0, 14.2, 2.5, HULL), box(1.8, 0.2, 2.0, 0, 15.7, 1.9, TRIM),
      cyl(0.12, 0.12, 5.0, 0, 17.3, -2.3, IRON, 5), team(box(0.14, 2.6, 3.0, 0, 18.4, -3.9, T)), ball(0.3, 0, 19.9, -2.3, TRIM),
      // right arm: the cannon
      box(1.7, 2.6, 1.9, 4.5, 11.3, 0, c), cyl(1.0, 1.1, 7.6, 4.5, 9.8, 2.6, IRON, 10, PI / 2), cyl(1.3, 1.3, 0.9, 4.5, 9.8, 6.3, HULL, 10, PI / 2),
      cyl(0.8, 0.8, 0.2, 4.5, 9.8, 6.8, CYAN, 10, PI / 2), box(2.4, 1.8, 2.4, 4.5, 9.8, -0.4, HULL),
      box(0.2, 2.8, 0.5, 4.5, 9.8, 2.0, STEEL), box(0.2, 2.8, 0.5, 4.5, 9.8, 3.4, STEEL), box(0.2, 2.8, 0.5, 4.5, 9.8, 4.8, STEEL),
      // left arm: the claw
      box(1.7, 2.6, 1.9, -4.5, 11.3, 0, c), beam(-4.5, 10.2, 0, -4.5, 7.2, 1.6, 1.8, c), box(2.3, 1.8, 2.3, -4.5, 6.4, 2.0, HULL),
      spike(-5.3, 6.0, 2.6, -5.0, 3.2, 4.2, 0.5, STEEL), spike(-3.7, 6.0, 2.6, -4.0, 3.2, 4.2, 0.5, STEEL), spike(-4.5, 5.8, 1.4, -4.5, 3.0, 2.4, 0.5, STEEL),
    ];
    for (const s of SIDES) {
      const x = s * 2.2;
      p.push(
        box(2.4, 0.9, 4.2, x, 0.45, 0.4, HULL), box(2.6, 0.5, 1.0, x, 0.5, 2.6, c), box(0.7, 0.6, 0.9, x - 0.8, 0.3, 3.3, IRON), box(0.7, 0.6, 0.9, x + 0.8, 0.3, 3.3, IRON),
        box(1.8, 4.6, 2.0, x, 3.1, 0, c), team(box(2.0, 3.4, 0.4, x, 3.3, 1.15, T)), ball(1.3, x, 5.7, 0.3, HULL), cone(0.6, 1.2, x, 5.7, 1.7, TRIM, 4, PI / 2),
        box(1.6, 3.6, 1.8, x, 7.5, 0, c), beam(x, 1.6, -1.2, x, 5.4, -1.0, 0.36, STEEL), beam(x, 6.2, -1.1, x, 9.2, -1.2, 0.36, STEEL),
        team(box(2.8, 2.2, 3.6, s * 4.6, 13.7, 0, T)), box(3.0, 0.4, 3.8, s * 4.6, 12.5, 0, TRIM), cone(0.5, 1.4, s * 5.2, 15.5, 0, TRIM, 4),
        team(box(2.2, 2.2, 0.3, s * 1.9, 12.9, 2.05, T)),
        box(1.8, 1.4, 2.2, s * 2.3, 15.6, -1.2, HULL), ...[-0.5, 0, 0.5].flatMap((dx) => [15.3, 15.9].map((y) => ball(0.2, s * 2.3 + dx, y, -0.06, HOT))),
        cyl(0.3, 0.36, 2.6, s * 2.7, 16.0, -2.2, IRON, 6), cyl(0.3, 0.36, 2.0, s * 1.6, 15.7, -2.3, IRON, 6),
      );
    }
    return p;
  },
};

// Brawlbox looks: Machines. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import { ball, box, cone, cyl, hat, team, BLACK, DARKWOOD, IRON, LEATHER, SKIN, STEEL, T, WOOD, type ModelSet, type Part } from '../parts';

const H = Math.PI / 2;
const BRASS = 0xa8843a, COPPER = 0xb06a3a, CANVAS = 0xd9c8a0, ROPE = 0xc8b078, STONE = 0x8a8578, FLAME = 0xff8a2a, GLOW = 0xffc45a, PITCH = 0x2c2d32, ARC = 0x9fe8ff;

/** A wheel standing upright, rolling along z. */
const wheel = (r: number, w: number, x: number, y: number, z: number, c = DARKWOOD, seg = 8): Part => cyl(r, r, w, x, y, z, c, seg, 0, H);
/** A wooden cart wheel with an iron hub. */
const cartwheel = (r: number, x: number, z: number, w = 0.16): Part[] => [wheel(r, w, x, r, z), wheel(r * 0.3, w + 0.1, x, r, z, IRON, 6)];
/** A barrel or pipe along z: r0 is the front (+z) end, `up` tips the front upwards. */
const tube = (r0: number, r1: number, len: number, x: number, y: number, z: number, c: number, seg = 8, up = 0): Part => cyl(r0, r1, len, x, y, z, c, seg, H - up);
/** Tip a group built around the origin (front upwards for a positive `up`), then move it. */
function tilt(ps: Part[], up: number, x: number, y: number, z: number): Part[] { for (const p of ps) { p.geo.rotateX(-up); p.geo.translate(x, y, z); } return ps; }
/** Turn a group built around the origin about the upright axis, then move it. */
function turn(ps: Part[], ry: number, x: number, y: number, z: number): Part[] { for (const p of ps) { p.geo.rotateY(ry); p.geo.translate(x, y, z); } return ps; }
const smoke = (x: number, y: number, z: number, s = 1): Part[] => [ball(0.45 * s, x, y, z, 0xc4c4c4), ball(0.62 * s, x + 0.2 * s, y + 0.8 * s, z - 0.5 * s, 0xd6d6d6), ball(0.8 * s, x - 0.1 * s, y + 1.7 * s, z - 1.2 * s, 0xe6e6e6)];
/** A small crewman in team colours, feet at y. */
const crew = (x: number, y: number, z: number, legs = LEATHER): Part[] => [box(0.5, 0.7, 0.3, x, y + 0.35, z, legs), team(box(0.72, 0.78, 0.44, x, y + 1.08, z, T)), box(0.42, 0.42, 0.42, x, y + 1.68, z, SKIN)];

export const MODELS: ModelSet = {
  // a giant crossbow: wide swept bow, one huge bolt, slanted mantlets
  ballista: () => [
    ...cartwheel(0.6, -0.85, -0.1), ...cartwheel(0.6, 0.85, -0.1),
    box(0.5, 0.22, 2.6, 0, 0.7, -0.3, DARKWOOD), box(0.3, 0.8, 0.3, 0, 1.1, 0.3, WOOD),
    box(0.28, 0.24, 3.0, 0, 1.5, 0.3, WOOD, -0.18),
    box(1.9, 0.16, 0.22, -0.91, 1.74, 1.22, DARKWOOD, 0, 0, -0.3), box(1.9, 0.16, 0.22, 0.91, 1.74, 1.22, DARKWOOD, 0, 0, 0.3),
    box(2.38, 0.04, 0.04, -0.91, 1.62, 0.17, ROPE, 0, 0, 0.703), box(2.38, 0.04, 0.04, 0.91, 1.62, 0.17, ROPE, 0, 0, -0.703),
    tube(0.07, 0.07, 3.0, 0, 1.8, 0.9, DARKWOOD, 5, 0.18), cone(0.2, 0.7, 0, 2.1, 2.6, STEEL, 4, H - 0.18),
    team(box(0.6, 0.05, 0.5, 0, 1.56, -0.45, T, -0.18)), team(box(0.05, 0.5, 0.5, 0, 1.6, -0.45, T, -0.18)),
    team(box(0.8, 1.1, 0.08, -0.62, 1.0, 0.8, T, -0.6)), team(box(0.8, 1.1, 0.08, 0.62, 1.0, 0.8, T, -0.6)),
    team(box(0.56, 0.08, 1.3, 0, 0.84, -0.9, T)), box(0.7, 0.3, 0.1, 0, 0.5, -1.6, IRON),
  ],
  // an onager: squat frame, cocked arm with a boulder in the spoon, padded crossbar
  catapult: () => [
    box(0.24, 0.3, 3.0, -0.7, 0.6, 0, DARKWOOD), box(0.24, 0.3, 3.0, 0.7, 0.6, 0, DARKWOOD),
    box(1.7, 0.25, 0.25, 0, 0.6, 1.4, DARKWOOD), box(1.7, 0.25, 0.25, 0, 0.6, -1.4, DARKWOOD),
    ...[[-0.92, 1.0], [0.92, 1.0], [-0.92, -1.0], [0.92, -1.0]].map(([x, z]) => wheel(0.42, 0.18, x, 0.42, z)),
    box(0.2, 1.8, 0.2, -0.7, 1.55, 0.5, WOOD), box(0.2, 1.8, 0.2, 0.7, 1.55, 0.5, WOOD),
    box(0.14, 1.9, 0.14, -0.7, 1.4, -0.25, WOOD, 0.75), box(0.14, 1.9, 0.14, 0.7, 1.4, -0.25, WOOD, 0.75),
    team(box(1.8, 0.45, 0.45, 0, 2.4, 0.5, T)),
    cyl(0.28, 0.28, 1.5, 0, 0.85, -0.1, ROPE, 8, 0, H),
    box(0.22, 0.22, 2.5, 0, 1.4, -0.95, WOOD, 0.6),
    cyl(0.55, 0.35, 0.3, 0, 2.12, -2.0, LEATHER, 8), ball(0.5, 0, 2.5, -2.0, STONE),
    team(box(0.08, 0.5, 2.2, -0.84, 0.8, 0, T)), team(box(0.08, 0.5, 2.2, 0.84, 0.8, 0, T)), team(box(1.2, 0.08, 0.9, 0, 0.78, 1.0, T)),
    cyl(0.14, 0.14, 1.9, 0, 0.9, -1.4, IRON, 6, 0, H),
  ],
  // nine metres of timber: A-frames, a long throwing arm mid-swing, a hanging counterweight
  trebuchet: () => [
    box(0.3, 0.3, 4.6, -0.9, 0.45, 0, DARKWOOD), box(0.3, 0.3, 4.6, 0.9, 0.45, 0, DARKWOOD),
    box(2.4, 0.25, 0.3, 0, 0.45, 2.0, DARKWOOD), box(2.4, 0.25, 0.3, 0, 0.45, -2.0, DARKWOOD),
    ...[[-1.15, 1.5], [1.15, 1.5], [-1.15, -1.5], [1.15, -1.5]].map(([x, z]) => wheel(0.45, 0.2, x, 0.45, z)),
    ...[-0.9, 0.9].flatMap((x) => [box(0.24, 5.0, 0.24, x, 2.65, -0.8, WOOD, 0.328), box(0.24, 5.0, 0.24, x, 2.65, 0.8, WOOD, -0.328), box(0.16, 0.16, 1.7, x, 2.4, 0, DARKWOOD)]),
    box(2.3, 0.26, 0.26, 0, 5.0, 0, IRON),
    box(0.32, 0.32, 7.4, 0, 6.43, -1.25, WOOD, 0.85),
    team(box(0.4, 0.4, 1.8, 0, 7.25, -1.98, T, 0.85)),
    box(0.06, 2.2, 0.06, 0, 8.1, -3.7, ROPE), ball(0.55, 0, 6.8, -3.7, STONE), box(0.5, 0.1, 0.5, 0, 6.4, -3.7, LEATHER),
    box(0.18, 1.1, 0.18, 0, 3.2, 1.19, IRON), box(1.5, 1.4, 1.3, 0, 2.05, 1.19, DARKWOOD), team(box(1.58, 0.55, 1.38, 0, 2.05, 1.19, T)),
    ball(0.4, -0.35, 2.85, 1.1, STONE), ball(0.4, 0.35, 2.85, 1.3, STONE),
    team(box(1.5, 0.08, 1.6, 0, 0.64, -1.2, T)),
    ...[-0.9, 0.9].flatMap((x) => [cyl(0.04, 0.04, 1.6, x, 5.9, 0, DARKWOOD, 4), team(box(0.05, 0.6, 1.1, x, 6.35, -0.58, T))]),
    cyl(0.2, 0.2, 2.0, 0, 0.9, -1.9, DARKWOOD, 6, 0, H),
  ],
  // a field gun: two tall spoked wheels, a black barrel, a painted carriage
  cannon: () => [
    ...cartwheel(0.75, -0.8, 0.1), ...cartwheel(0.75, 0.8, 0.1), box(1.6, 0.14, 0.14, 0, 0.75, 0.1, IRON),
    team(box(0.18, 0.45, 1.6, -0.32, 0.98, 0.0, T)), team(box(0.18, 0.45, 1.6, 0.32, 0.98, 0.0, T)),
    box(0.4, 0.22, 2.2, 0, 0.55, -1.2, WOOD, -0.3), box(0.6, 0.12, 0.2, 0, 0.2, -2.25, IRON),
    tube(0.2, 0.3, 2.6, 0, 1.32, 0.6, PITCH, 8, 0.12), tube(0.28, 0.28, 0.22, 0, 1.47, 1.84, PITCH, 8, 0.12),
    tube(0.31, 0.32, 0.16, 0, 1.25, 0.1, BRASS, 8, 0.12), tube(0.26, 0.27, 0.14, 0, 1.38, 1.1, BRASS, 8, 0.12), ball(0.2, 0, 1.15, -0.75, PITCH),
    team(box(0.6, 0.36, 0.6, 0, 0.9, -1.15, T)),
    ball(0.2, -0.45, 0.2, -1.7, PITCH), ball(0.2, -0.2, 0.2, -1.95, PITCH), ball(0.2, -0.5, 0.2, -2.05, PITCH),
    cyl(0.03, 0.03, 1.8, 0.45, 0.9, -1.4, DARKWOOD, 4, -0.6), cyl(0.12, 0.12, 0.3, 0.45, 1.65, -1.9, CANVAS, 5, -0.6),
  ],
  // a roofed log on six wheels with an iron ram's head
  ram: () => [
    box(2.0, 0.25, 4.4, 0, 0.75, 0, DARKWOOD),
    ...[-1.5, 0, 1.5].flatMap((z) => [wheel(0.55, 0.22, -1.15, 0.55, z), wheel(0.55, 0.22, 1.15, 0.55, z)]),
    ...[[-0.95, 1.9], [0.95, 1.9], [-0.95, -1.9], [0.95, -1.9], [-0.95, 0], [0.95, 0]].map(([x, z]) => box(0.2, 1.7, 0.2, x, 1.65, z, WOOD)),
    team(box(1.6, 0.14, 4.9, -0.63, 2.86, 0, T, 0, 0.65)), team(box(1.6, 0.14, 4.9, 0.63, 2.86, 0, T, 0, -0.65)),
    box(0.22, 0.22, 5.1, 0, 3.38, 0, DARKWOOD),
    ...[-1.5, 1.5].flatMap((z) => [box(1.64, 0.17, 0.5, -0.63, 2.87, z, LEATHER, 0, 0.65), box(1.64, 0.17, 0.5, 0.63, 2.87, z, LEATHER, 0, -0.65)]),
    tube(0.42, 0.42, 5.6, 0, 1.5, 0.6, WOOD, 8), tube(0.47, 0.47, 0.25, 0, 1.5, 1.6, IRON, 8), tube(0.47, 0.47, 0.25, 0, 1.5, -1.0, IRON, 8),
    tube(0.52, 0.52, 0.7, 0, 1.5, 3.6, IRON, 8), cone(0.52, 0.9, 0, 1.5, 4.4, IRON, 6, H),
    cone(0.16, 0.7, -0.6, 1.75, 3.7, STEEL, 4, 0.6, 1.3), cone(0.16, 0.7, 0.6, 1.75, 3.7, STEEL, 4, 0.6, -1.3),
    box(0.06, 1.5, 0.06, 0, 2.5, 1.3, IRON), box(0.06, 1.5, 0.06, 0, 2.5, -1.3, IRON),
    box(0.08, 0.8, 4.2, -1.05, 1.95, 0, LEATHER), box(0.08, 0.8, 4.2, 1.05, 1.95, 0, LEATHER),
  ],
  // a copper tank on a cart, with a long nozzle and a lick of flame
  firecart: () => [
    box(1.3, 0.2, 2.2, 0, 0.62, 0, DARKWOOD), ...[[-0.8, 0.7], [0.8, 0.7], [-0.8, -0.7], [0.8, -0.7]].map(([x, z]) => wheel(0.45, 0.16, x, 0.45, z)),
    tube(0.6, 0.6, 1.5, 0, 1.35, -0.3, COPPER, 10), ball(0.58, 0, 1.35, 0.45, COPPER, 1, 0.45), ball(0.58, 0, 1.35, -1.05, COPPER, 1, 0.45),
    team(tube(0.64, 0.64, 0.3, 0, 1.35, -0.75, T, 10)), team(tube(0.64, 0.64, 0.3, 0, 1.35, 0.15, T, 10)),
    tube(0.1, 0.12, 1.7, 0, 1.62, 1.3, IRON, 6, 0.15), tube(0.24, 0.1, 0.34, 0, 1.76, 2.2, IRON, 6, 0.15),
    cone(0.34, 1.1, 0, 1.88, 2.9, FLAME, 5, H - 0.15), cone(0.18, 0.7, 0, 1.86, 2.75, GLOW, 5, H - 0.15),
    box(0.1, 0.5, 0.1, 0, 2.15, -0.3, IRON), box(0.08, 0.08, 1.5, 0, 2.42, -0.5, IRON, 0.2), cyl(0.2, 0.2, 0.06, 0, 2.0, 0.2, BRASS, 8),
    box(0.4, 0.5, 0.5, 0, 0.95, -1.0, LEATHER), team(box(1.34, 0.12, 0.5, 0, 0.75, -0.9, T)),
  ],
  // a tilted rack bristling with rocket arrows
  hwacha: () => [
    ...cartwheel(0.7, -0.95, 0), ...cartwheel(0.7, 0.95, 0), box(1.5, 0.2, 2.6, 0, 0.75, -0.2, DARKWOOD),
    box(0.1, 0.1, 1.8, -0.6, 0.82, -1.9, WOOD), box(0.1, 0.1, 1.8, 0.6, 0.82, -1.9, WOOD), box(1.3, 0.1, 0.1, 0, 0.82, -2.75, WOOD),
    box(0.16, 1.0, 0.16, -0.5, 1.2, 0.4, WOOD), box(0.16, 1.0, 0.16, 0.5, 1.2, 0.4, WOOD),
    ...tilt([
      box(1.7, 1.2, 1.5, 0, 0, 0, DARKWOOD), box(1.5, 1.0, 0.06, 0, 0, 0.75, PITCH),
      team(box(0.08, 1.26, 1.56, -0.88, 0, 0, T)), team(box(0.08, 1.26, 1.56, 0.88, 0, 0, T)), team(box(1.84, 0.08, 0.5, 0, 0.64, -0.53, T)), team(box(1.84, 0.08, 0.5, 0, 0.64, 0.53, T)), ...[-0.6, -0.3, 0, 0.3, 0.6].map((x) => box(0.08, 0.08, 1.7, x, 0.66, 0.1, WOOD)),
      ...[-0.6, -0.3, 0, 0.3, 0.6].flatMap((x) => [-0.36, 0, 0.36].map((y) => cone(0.11, 1.1, x, y, 1.1, y === 0 ? FLAME : STEEL, 4, H))),
    ], 0.45, 0, 2.0, 0.3),
  ],
  // a monstrous hooped barrel on a timber bed
  bombard: () => [
    box(2.2, 0.5, 4.6, 0, 0.45, 0, DARKWOOD), box(1.7, 1.2, 0.5, 0, 1.1, 1.3, WOOD), box(1.7, 0.7, 0.5, 0, 0.9, -1.3, WOOD),
    ...tilt([
      tube(0.85, 0.95, 4.2, 0, 0, 0, PITCH, 10), tube(1.05, 1.05, 0.35, 0, 0, 1.95, IRON, 10), tube(0.62, 0.62, 0.06, 0, 0, 2.12, BLACK, 10),
      team(tube(1.0, 1.02, 0.4, 0, 0, 0.9, T, 10)), tube(1.0, 1.02, 0.3, 0, 0, 0.1, STEEL, 10), team(tube(1.02, 1.04, 0.4, 0, 0, -0.7, T, 10)), tube(1.04, 1.06, 0.3, 0, 0, -1.5, STEEL, 10),
      ball(0.5, 0, 0, -2.2, PITCH),
    ], 0.3, 0, 1.85, 0.3),
    team(box(2.26, 0.3, 0.8, 0, 0.75, 1.95, T)), team(box(2.26, 0.3, 0.8, 0, 0.75, -1.95, T)),
    ball(0.5, 1.55, 0.5, -1.2, STONE), ball(0.5, 1.55, 0.5, -0.1, STONE), ball(0.5, 1.5, 1.25, -0.65, STONE),
    ...crew(-1.6, 0, -1.4), cyl(0.04, 0.04, 2.2, -1.6, 1.3, -1.0, DARKWOOD, 4), ball(0.12, -1.6, 2.45, -1.0, FLAME),
  ],
  // brass wind-up men: barrel body, dome head, a great butterfly key in the back
  clockwork: () => [
    cyl(0.09, 0.09, 0.7, -0.18, 0.4, 0, IRON, 5), cyl(0.09, 0.09, 0.7, 0.18, 0.4, 0, IRON, 5),
    box(0.24, 0.1, 0.38, -0.18, 0.05, 0.06, BRASS), box(0.24, 0.1, 0.38, 0.18, 0.05, 0.06, BRASS),
    cyl(0.42, 0.36, 0.8, 0, 1.12, 0, BRASS, 8), team(cyl(0.45, 0.43, 0.34, 0, 1.2, 0, T, 8)),
    cyl(0.2, 0.2, 0.08, 0, 1.2, 0.44, COPPER, 8, H),
    cyl(0.26, 0.3, 0.3, 0, 1.68, 0, BRASS, 8), team(ball(0.27, 0, 1.85, 0, T, 0.7)), box(0.34, 0.09, 0.05, 0, 1.7, 0.27, FLAME),
    cyl(0.07, 0.07, 0.7, -0.52, 1.1, 0.1, IRON, 5, -0.3), cyl(0.07, 0.07, 0.7, 0.52, 1.1, 0.1, IRON, 5, -0.3),
    ball(0.14, -0.52, 0.78, 0.2, BRASS), ball(0.14, 0.52, 0.78, 0.2, BRASS), box(0.06, 0.8, 0.14, 0.52, 1.0, 0.55, STEEL, 1.1),
    cyl(0.05, 0.05, 0.5, 0, 1.3, -0.55, IRON, 5, H),
    team(cyl(0.32, 0.32, 0.08, -0.3, 1.3, -0.82, T, 8, H)), team(cyl(0.32, 0.32, 0.08, 0.3, 1.3, -0.82, T, 8, H)),
  ],
  // a tracked brute with a toothed saw out front and another standing on its back
  sawbot: () => [
    box(0.24, 0.42, 1.3, -0.45, 0.21, 0, BLACK), box(0.24, 0.42, 1.3, 0.45, 0.21, 0, BLACK),
    box(0.7, 0.5, 1.0, 0, 0.62, -0.1, 0x8c9095), team(box(0.76, 0.16, 0.95, 0, 0.93, -0.12, T)),
    box(0.44, 0.14, 0.06, 0, 0.72, 0.42, 0xff4a3a), box(0.18, 0.18, 0.9, 0, 0.78, 0.7, IRON),
    cyl(0.72, 0.72, 0.06, 0, 0.9, 1.4, STEEL, 10), cyl(0.88, 0.88, 0.04, 0, 0.9, 1.4, STEEL, 5), ...turn([cyl(0.88, 0.88, 0.04, 0, 0, 0, STEEL, 5)], 0.63, 0, 0.9, 1.4),
    team(cyl(0.26, 0.26, 0.14, 0, 0.92, 1.4, T, 6)),
    cyl(0.6, 0.6, 0.06, 0, 1.45, -0.3, STEEL, 10, 0, H), team(cyl(0.2, 0.2, 0.12, 0, 1.45, -0.3, T, 6, 0, H)), box(0.14, 0.5, 0.3, 0, 1.15, -0.3, IRON),
    cyl(0.06, 0.06, 0.5, 0.25, 1.2, -0.55, BLACK, 5),
  ],
  // a locomotive gone to war: boiler nose, smokestack, iron wheels, a turret on the cab
  steamtank: () => [
    ...[-1.7, 0, 1.7].flatMap((z) => [-1.4, 1.4].flatMap((x) => [wheel(0.78, 0.4, x, 0.78, z, IRON, 10), wheel(0.25, 0.46, x, 0.78, z, BRASS, 6)])),
    box(2.4, 0.9, 5.6, 0, 1.2, 0.2, 0x6a5a3a),
    tube(0.95, 0.95, 2.6, 0, 2.3, 2.0, PITCH, 10), ball(0.93, 0, 2.3, 3.3, PITCH, 1, 0.35),
    team(tube(1.0, 1.0, 0.35, 0, 2.3, 1.4, T, 10)), team(tube(1.0, 1.0, 0.35, 0, 2.3, 2.6, T, 10)), tube(0.4, 0.4, 0.1, 0, 2.3, 3.62, GLOW, 8),
    box(2.6, 1.9, 2.8, 0, 2.6, -1.3, 0x6a5a3a), team(box(2.74, 0.16, 2.94, 0, 3.6, -1.3, T)),
    box(0.06, 0.5, 0.9, -1.31, 2.9, -1.3, GLOW), box(0.06, 0.5, 0.9, 1.31, 2.9, -1.3, GLOW),
    cyl(0.8, 0.95, 0.75, 0, 4.0, -1.1, 0x5a4c32, 8), team(cyl(0.55, 0.8, 0.16, 0, 4.44, -1.1, T, 8)),
    tube(0.2, 0.26, 2.8, 0, 4.05, 0.6, IRON, 8), tube(0.36, 0.22, 0.34, 0, 4.05, 2.1, IRON, 8),
    cyl(0.34, 0.26, 2.0, 0, 4.1, 2.6, BLACK, 8), cyl(0.5, 0.32, 0.35, 0, 5.2, 2.6, BLACK, 8), ...smoke(0, 5.8, 2.5, 1.2),
    box(2.5, 0.8, 0.12, 0, 0.75, 3.35, IRON, 0.5), box(2.0, 0.9, 0.8, 0, 2.1, -3.0, 0x3a3228), ball(0.5, 0, 2.6, -3.0, BLACK, 0.5),
    cyl(0.12, 0.12, 0.5, 0.6, 3.4, 1.2, BRASS, 6), ball(0.16, 0.6, 3.7, 1.2, BRASS),
  ],
  // a one-man flying machine: big two-blade rotor, tail boom, pilot in the open
  gyro: () => [
    wheel(0.2, 0.1, -0.45, 0.2, 0.3, BLACK), wheel(0.2, 0.1, 0.45, 0.2, 0.3, BLACK), box(1.0, 0.06, 0.06, 0, 0.2, 0.3, IRON),
    box(0.62, 0.5, 1.3, 0, 0.6, 0.1, BRASS), cone(0.36, 0.8, 0, 0.6, 1.15, BRASS, 5, H),
    team(box(0.62, 0.62, 0.42, 0, 1.15, -0.1, T)), box(0.38, 0.38, 0.38, 0, 1.64, -0.1, SKIN), box(0.42, 0.18, 0.42, 0, 1.8, -0.12, LEATHER), box(0.36, 0.1, 0.06, 0, 1.66, 0.1, BLACK),
    cyl(0.06, 0.06, 1.5, 0, 1.75, -0.55, IRON, 5), team(cyl(0.3, 0.3, 0.14, 0, 2.5, -0.55, T, 8)),
    ...turn([box(4.0, 0.05, 0.3, 0, 0, 0, WOOD)], 0.5, 0, 2.55, -0.55), ...turn([box(4.0, 0.05, 0.3, 0, 0, 0, WOOD)], 0.5 + H, 0, 2.55, -0.55),
    box(0.14, 0.14, 1.8, 0, 0.78, -1.35, IRON), team(box(0.08, 0.9, 0.7, 0, 1.1, -2.15, T)), team(box(1.2, 0.06, 0.55, 0, 0.82, -2.05, T)),
    cyl(0.22, 0.22, 0.5, 0, 0.98, -0.6, COPPER, 8), cyl(0.05, 0.07, 0.5, 0.15, 1.4, -0.75, BLACK, 5),
    tube(0.06, 0.06, 1.0, 0.42, 0.45, 0.95, BLACK, 5), tube(0.06, 0.06, 1.0, -0.42, 0.45, 0.95, BLACK, 5),
  ],
  // a long gas bag with a gondola, engine pods and a cross of tail fins
  zeppelin: () => [
    team(tube(1.9, 1.9, 3.0, 0, 3.4, 0, T, 10)),
    tube(1.0, 1.9, 2.2, 0, 3.4, 2.6, CANVAS, 10), cone(1.0, 1.3, 0, 3.4, 4.35, CANVAS, 10, H),
    tube(1.9, 0.9, 2.8, 0, 3.4, -2.9, CANVAS, 10), cone(0.9, 1.3, 0, 3.4, -4.95, CANVAS, 10, -H),
    tube(1.94, 1.94, 0.14, 0, 3.4, 1.5, DARKWOOD, 10), tube(1.94, 1.94, 0.14, 0, 3.4, -1.5, DARKWOOD, 10),
    team(box(0.1, 4.6, 1.7, 0, 3.4, -4.2, T)), team(box(4.6, 0.1, 1.7, 0, 3.4, -4.2, T)),
    box(1.1, 0.9, 3.0, 0, 0.6, 0.3, DARKWOOD), box(1.16, 0.26, 2.4, 0, 0.8, 0.3, GLOW), box(0.8, 0.5, 0.6, 0, 0.7, 1.9, DARKWOOD, 0.3),
    ...[[-0.45, 1.2], [0.45, 1.2], [-0.45, -0.7], [0.45, -0.7]].map(([x, z]) => box(0.06, 1.0, 0.06, x, 1.4, z, ROPE)),
    ...[-1.3, 1.3].flatMap((x) => [box(0.4, 0.4, 0.9, x, 1.0, -1.0, IRON), box(1.0, 0.08, 0.08, x * 0.6, 1.0, -1.0, IRON), box(1.3, 0.14, 0.04, x, 1.0, -1.5, WOOD, 0, 0.6), box(1.3, 0.14, 0.04, x, 1.0, -1.5, WOOD, 0, 0.6 + H)]),
    ...[-0.5, 0.4, 1.3].flatMap((z) => [ball(0.26, 0, -0.05, z, PITCH, 1, 1.7), box(0.3, 0.3, 0.06, 0, -0.05, z - 0.45, IRON)]),
    tube(0.07, 0.07, 0.9, 0, 0.45, 2.3, BLACK, 5, -0.3),
  ],
  // tracks, an engine block and one enormous ridged drill
  driller: () => [
    box(0.6, 0.9, 4.0, -1.2, 0.45, -0.5, BLACK), box(0.6, 0.9, 4.0, 1.2, 0.45, -0.5, BLACK),
    team(box(0.66, 0.1, 2.4, -1.2, 0.95, -0.8, T)), team(box(0.66, 0.1, 2.4, 1.2, 0.95, -0.8, T)),
    box(2.0, 1.2, 3.4, 0, 1.3, -0.8, 0x8c9095), team(box(1.7, 0.18, 2.0, 0, 1.98, -0.5, T)),
    box(1.3, 0.8, 1.2, 0, 2.3, -1.8, IRON), box(1.0, 0.3, 0.06, 0, 2.4, -1.18, GLOW),
    cyl(0.14, 0.14, 1.4, -0.5, 3.2, -2.1, BLACK, 6), cyl(0.14, 0.14, 1.4, 0.5, 3.2, -2.1, BLACK, 6), ball(0.3, -0.5, 4.2, -2.3, 0xc4c4c4), ball(0.3, 0.5, 4.2, -2.3, 0xc4c4c4),
    tube(1.3, 1.3, 0.6, 0, 1.45, 1.2, IRON, 10), cone(1.22, 3.6, 0, 1.45, 3.3, STEEL, 8, H),
    ...[0.5, 1.25, 2.0, 2.75].map((t) => tube(1.22 * (1 - (t + 0.15) / 3.6) + 0.14, 1.22 * (1 - (t - 0.15) / 3.6) + 0.14, 0.3, 0, 1.45, 1.5 + t, IRON, 8)),
    ball(0.18, -0.7, 2.0, 0.85, GLOW), ball(0.18, 0.7, 2.0, 0.85, GLOW),
  ],

  // ---------------------------------------------------------------- new machines
  // a rolling wooden tower, nine metres up, with a drawbridge and archers on top
  siegetower: () => [
    box(3.6, 0.4, 4.0, 0, 0.9, 0, DARKWOOD), ...[[-1.95, 1.3], [1.95, 1.3], [-1.95, -1.3], [1.95, -1.3]].map(([x, z]) => wheel(0.75, 0.3, x, 0.75, z)),
    box(3.4, 2.6, 3.6, 0, 2.4, 0, WOOD), box(3.1, 2.6, 3.3, 0, 5.0, 0, WOOD), box(2.8, 2.2, 3.0, 0, 7.4, 0, WOOD),
    box(3.5, 0.2, 3.7, 0, 3.7, 0, DARKWOOD), box(3.2, 0.2, 3.4, 0, 6.3, 0, DARKWOOD),
    team(box(3.0, 2.3, 0.12, 0, 2.4, 1.82, T)), team(box(2.7, 2.3, 0.12, 0, 5.0, 1.67, T)),
    box(0.5, 1.0, 0.14, -0.8, 2.6, 1.86, LEATHER), box(0.6, 0.8, 0.14, 0.7, 4.8, 1.71, LEATHER), box(0.12, 0.7, 0.16, 0, 5.3, 1.72, BLACK), box(0.12, 0.7, 0.16, 0.6, 2.6, 1.87, BLACK),
    team(box(3.4, 0.25, 3.6, 0, 8.6, 0, T)),
    ...[-1.4, 0, 1.4].map((x) => box(0.6, 0.7, 0.25, x, 9.05, -1.7, WOOD)), ...[-1.2, 1.2].flatMap((z) => [box(0.25, 0.7, 0.6, -1.6, 9.05, z, WOOD), box(0.25, 0.7, 0.6, 1.6, 9.05, z, WOOD)]),
    team(box(2.4, 3.0, 0.16, 0, 8.6, 1.75, T, 0.12)), box(0.06, 3.0, 0.06, -1.1, 8.6, 1.6, IRON), box(0.06, 3.0, 0.06, 1.1, 8.6, 1.6, IRON),
    ...crew(-0.8, 8.72, 0.3), ...crew(0.8, 8.72, -0.4),
    cyl(0.07, 0.07, 3.4, 0, 10.4, -1.2, DARKWOOD, 4), team(box(0.06, 1.0, 1.8, 0, 11.5, -2.15, T)),
    box(0.12, 8.4, 0.12, -0.6, 4.5, -2.4, DARKWOOD, 0.16), box(0.12, 8.4, 0.12, 0.6, 4.5, -2.4, DARKWOOD, 0.16),
    ...[0, 1, 2, 3, 4, 5].map((i) => box(1.2, 0.1, 0.1, 0, 1.3 + i * 1.3, -2.9 + i * 0.21, DARKWOOD)),
  ],
  // a twelve-metre walking boiler: furnace chest, smokestack shoulders, a piston hammer and a claw
  steamcolossus: () => [
    box(1.9, 0.7, 2.8, -1.5, 0.35, 0.3, IRON), box(1.9, 0.7, 2.8, 1.5, 0.35, 0.3, IRON),
    cyl(0.7, 0.9, 2.6, -1.5, 2.0, 0, 0x6a6258, 8), cyl(0.7, 0.9, 2.6, 1.5, 2.0, 0, 0x6a6258, 8),
    team(box(1.7, 1.2, 1.8, -1.5, 3.6, 0.1, T)), team(box(1.7, 1.2, 1.8, 1.5, 3.6, 0.1, T)),
    cyl(0.8, 0.65, 2.0, -1.5, 5.0, 0, BRASS, 8), cyl(0.8, 0.65, 2.0, 1.5, 5.0, 0, BRASS, 8),
    box(4.6, 1.2, 2.6, 0, 6.3, 0, IRON),
    cyl(2.5, 2.2, 3.8, 0, 8.7, 0, 0x8a5a3a, 10), cyl(2.5, 2.5, 0.3, 0, 7.5, 0, BRASS, 10), cyl(2.56, 2.56, 0.3, 0, 9.9, 0, BRASS, 10),
    box(1.8, 1.5, 0.4, 0, 8.3, 2.25, BLACK), box(1.4, 1.1, 0.12, 0, 8.3, 2.46, FLAME), ...[-0.4, 0, 0.4].map((x) => box(0.1, 1.2, 0.16, x, 8.3, 2.5, IRON)),
    team(cyl(2.3, 2.55, 0.4, 0, 10.75, 0, T, 10)), team(box(2.2, 1.3, 0.2, 0, 9.9, 2.5, T)), team(box(2.2, 2.6, 0.2, 0, 9.2, -2.5, T)),
    team(ball(1.45, -3.2, 10.1, 0, T, 0.85)), team(ball(1.45, 3.2, 10.1, 0, T, 0.85)),
    cyl(0.65, 0.65, 2.4, -3.4, 8.2, 0, IRON, 8), cyl(0.65, 0.65, 2.4, 3.4, 8.2, 0, IRON, 8), ball(0.8, -3.4, 6.9, 0, BRASS), ball(0.8, 3.4, 6.9, 0, BRASS),
    cyl(0.8, 0.6, 2.6, 3.4, 5.7, 0.6, BRASS, 8, 0.45), box(1.9, 1.9, 2.4, 3.4, 4.1, 1.5, IRON), box(2.1, 0.4, 2.6, 3.4, 4.1, 1.5, BRASS), cyl(0.3, 0.3, 1.6, 3.4, 6.6, -0.6, STEEL, 6, 0.45),
    cyl(0.6, 0.7, 2.4, -3.4, 5.8, 0.5, BRASS, 8, 0.4), box(1.3, 0.8, 1.3, -3.4, 4.5, 1.0, IRON),
    cone(0.3, 1.8, -3.9, 3.5, 1.5, STEEL, 4, 2.6), cone(0.3, 1.8, -2.9, 3.5, 1.5, STEEL, 4, 2.6), cone(0.3, 1.6, -3.4, 3.5, 0.6, STEEL, 4, -2.8),
    cyl(0.8, 0.95, 1.0, 0, 11.4, 0.5, BRASS, 8), ball(0.8, 0, 11.9, 0.5, BRASS, 0.6), box(1.1, 0.24, 0.1, 0, 11.45, 1.4, GLOW),
    cyl(0.42, 0.52, 3.0, -1.3, 12.2, -1.3, BLACK, 8), cyl(0.42, 0.52, 3.0, 1.3, 12.2, -1.3, BLACK, 8), ...smoke(-1.3, 14.2, -1.4, 1.5), ...smoke(1.3, 14.2, -1.4, 1.5),
    cyl(0.16, 0.16, 2.2, -2.6, 9.0, -1.2, COPPER, 6, 0, H), cyl(0.16, 0.16, 2.2, 2.6, 9.0, -1.2, COPPER, 6, 0, H),
    cyl(0.5, 0.5, 0.12, 1.2, 9.3, 2.42, 0xe8e2d0, 8, H), box(0.06, 0.4, 0.06, 1.2, 9.45, 2.5, BLACK, 0, 0.6),
  ],
  // a brass gear on eight arched legs, with a wind-up key on top
  clockspider: () => {
    const p: Part[] = [
      cyl(0.8, 0.9, 0.5, 0, 1.3, -0.2, BRASS, 10), cyl(1.0, 1.0, 0.12, 0, 1.12, -0.2, COPPER, 10), cyl(1.16, 1.16, 0.1, 0, 1.12, -0.2, COPPER, 5), ...turn([cyl(1.16, 1.16, 0.1, 0, 0, 0, COPPER, 5)], 0.63, 0, 1.12, -0.2),
      team(ball(0.78, 0, 1.6, -0.2, T, 0.6)),
      box(0.6, 0.42, 0.55, 0, 1.2, 0.8, IRON), ball(0.1, -0.16, 1.32, 1.08, 0xff4a3a), ball(0.1, 0.16, 1.32, 1.08, 0xff4a3a),
      cone(0.08, 0.5, -0.16, 0.85, 1.05, STEEL, 4, Math.PI), cone(0.08, 0.5, 0.16, 0.85, 1.05, STEEL, 4, Math.PI),
      cyl(0.06, 0.06, 0.7, 0, 2.3, -0.2, IRON, 5), team(cyl(0.32, 0.32, 0.08, -0.32, 2.75, -0.2, T, 8, H)), team(cyl(0.32, 0.32, 0.08, 0.32, 2.75, -0.2, T, 8, H)),
    ];
    for (const a of [-0.95, -0.3, 0.3, 0.95]) for (const side of [0, 1]) {
      p.push(...turn([box(1.1, 0.16, 0.16, 1.28, 1.56, 0, IRON, 0, 0.5), box(0.16, 1.9, 0.16, 1.885, 0.93, 0, IRON, 0, 0.125), ball(0.16, 1.77, 1.85, 0, BRASS)], side === 0 ? a : Math.PI - a, 0, 0, -0.2));
    }
    return p;
  },
  // a warship on wheels: ram bow, three twin turrets, two funnels
  landironclad: () => {
    const HULL = 0x5a5f66, DECK = 0x7d6a4a;
    const turret = (y: number, z: number, ry: number): Part[] => turn([
      cyl(1.25, 1.4, 1.0, 0, 0.5, 0, 0x6a7078, 10), team(cyl(0.9, 1.25, 0.22, 0, 1.1, 0, T, 10)),
      tube(0.2, 0.24, 2.8, -0.42, 0.55, 2.2, PITCH, 6), tube(0.2, 0.24, 2.8, 0.42, 0.55, 2.2, PITCH, 6),
    ], ry, 0, y, z);
    return [
      ...[-3.6, -1.8, 0, 1.8, 3.6].flatMap((z) => [-2.75, 2.75].flatMap((x) => [wheel(1.1, 0.6, x, 1.1, z, PITCH, 10), wheel(0.35, 0.66, x, 1.1, z, BRASS, 6)])),
      box(5.0, 1.8, 9.0, 0, 2.0, 0, HULL), box(3.54, 1.8, 3.54, 0, 2.0, 4.5, HULL, 0, 0, Math.PI / 4), cone(0.6, 1.4, 0, 1.6, 7.4, IRON, 4, H),
      box(4.6, 0.08, 8.6, 0, 2.93, 0, DECK), team(box(0.6, 0.12, 9.0, -2.2, 2.95, 0, T)), team(box(0.6, 0.12, 9.0, 2.2, 2.95, 0, T)), team(box(2.2, 0.12, 2.2, 0, 2.95, 4.6, T, 0, 0, Math.PI / 4)),
      ...turret(2.9, 2.9, 0), ...turret(2.9, -3.3, Math.PI),
      box(2.8, 1.7, 3.0, 0, 3.8, -0.3, 0x6a7078), team(box(3.0, 0.14, 3.2, 0, 4.7, -0.3, T)), box(2.4, 0.4, 0.08, 0, 4.2, 1.22, GLOW),
      ...turn([cyl(0.9, 1.0, 0.8, 0, 0.4, 0, HULL, 10), team(cyl(0.6, 0.9, 0.2, 0, 0.9, 0, T, 10)), tube(0.16, 0.2, 2.4, -0.3, 0.45, 1.8, PITCH, 6), tube(0.16, 0.2, 2.4, 0.3, 0.45, 1.8, PITCH, 6)], 0, 0, 4.75, 0.3),
      cyl(0.5, 0.55, 3.4, -0.6, 6.4, -1.1, PITCH, 8), cyl(0.5, 0.55, 3.4, 0.6, 6.4, -1.1, PITCH, 8),
      team(cyl(0.57, 0.57, 0.4, -0.6, 7.4, -1.1, T, 8)), team(cyl(0.57, 0.57, 0.4, 0.6, 7.4, -1.1, T, 8)), ...smoke(-0.6, 8.6, -1.2, 1.4), ...smoke(0.6, 8.9, -1.5, 1.2),
      ...[-2.4, 0, 2.4].flatMap((z) => [cyl(0.14, 0.18, 1.3, -2.9, 2.4, z, PITCH, 6, 0, H), cyl(0.18, 0.14, 1.3, 2.9, 2.4, z, PITCH, 6, 0, H)]),
      cyl(0.07, 0.07, 3.6, 0, 6.5, -4.2, DARKWOOD, 4), team(box(0.06, 1.1, 2.0, 0, 7.7, -5.25, T)),
      box(5.1, 0.3, 9.1, 0, 1.3, 0, IRON),
    ];
  },
  // a penny-farthing with a boiler: one huge wheel, a top-hatted lancer perched above it
  steambike: () => [
    wheel(1.0, 0.12, 0, 1.0, 0.45, IRON, 10), team(wheel(0.84, 0.16, 0, 1.0, 0.45, T, 10)), wheel(0.2, 0.3, 0, 1.0, 0.45, BRASS, 6),
    wheel(0.36, 0.1, 0, 0.36, -1.05, IRON, 8), box(0.1, 0.1, 2.05, 0, 1.2, -0.4, IRON, -0.87),
    box(0.08, 1.2, 0.08, 0, 1.6, 0.45, IRON), box(0.9, 0.07, 0.07, 0, 2.25, 0.5, BRASS),
    cyl(0.26, 0.26, 0.6, 0, 1.0, -0.8, COPPER, 8), cyl(0.08, 0.1, 0.9, 0, 1.75, -0.8, BLACK, 5), ball(0.28, 0, 2.4, -1.0, 0xd6d6d6),
    box(0.2, 0.75, 0.24, -0.24, 1.85, 0.25, 0x3a3a44, 0.4), box(0.2, 0.75, 0.24, 0.24, 1.85, 0.25, 0x3a3a44, 0.4),
    team(box(0.68, 0.8, 0.44, 0, 2.6, -0.05, T)), team(box(0.18, 0.22, 0.6, -0.44, 2.6, 0.3, T)), team(box(0.18, 0.22, 0.6, 0.44, 2.6, 0.3, T)),
    box(0.42, 0.42, 0.42, 0, 3.2, -0.05, SKIN), box(0.36, 0.1, 0.05, 0, 3.24, 0.17, BRASS), ...hat('tophat', 3.3).map((q) => { q.geo.translate(0, 0, -0.05); return q; }),
    tube(0.05, 0.05, 3.4, 0.55, 2.3, 1.0, DARKWOOD, 4, 0.06), cone(0.1, 0.5, 0.55, 2.42, 2.9, STEEL, 4, H), team(box(0.04, 0.34, 0.7, 0.55, 2.62, 2.1, T)),
    team(box(0.3, 0.06, 0.9, 0, 2.02, 0.45, T)),
  ],
  // a crackling coil tower on a cart
  teslacart: () => [
    box(1.9, 0.3, 2.8, 0, 0.75, 0, DARKWOOD), ...[[-1.1, 0.9], [1.1, 0.9], [-1.1, -0.9], [1.1, -0.9]].map(([x, z]) => wheel(0.55, 0.2, x, 0.55, z)),
    team(box(1.96, 0.1, 2.86, 0, 0.93, 0, T)),
    cyl(0.8, 0.9, 0.6, 0, 1.25, 0, IRON, 10), cyl(0.78, 0.78, 0.5, 0, 1.8, 0, COPPER, 10), team(cyl(0.92, 0.92, 0.16, 0, 1.52, 0, T, 10)),
    cyl(0.3, 0.4, 3.2, 0, 3.6, 0, 0xe8e2d0, 8), ...[0, 1, 2, 3, 4].map((i) => cyl(0.5, 0.5, 0.16, 0, 2.5 + i * 0.6, 0, COPPER, 10)),
    cyl(0.7, 1.1, 0.3, 0, 5.6, 0, STEEL, 10), cyl(1.1, 0.7, 0.3, 0, 5.3, 0, STEEL, 10), ball(0.4, 0, 5.95, 0, ARC),
    box(1.5, 0.09, 0.09, 1.6, 5.9, 0.3, ARC, 0, 0.5, 0.3), box(1.0, 0.09, 0.09, 2.5, 5.9, -0.1, ARC, 0, -0.7, -0.5),
    box(1.4, 0.09, 0.09, -1.4, 6.1, -0.5, ARC, 0, -0.6, 0.5), box(0.09, 0.09, 1.5, -0.3, 6.3, 1.4, ARC, -0.5, 0, 0.3), box(0.09, 1.1, 0.09, 0.2, 6.8, -0.6, ARC, -0.5, 0.3),
    cyl(0.1, 0.14, 1.6, -0.7, 1.9, -1.1, 0xe8e2d0, 6), ball(0.22, -0.7, 2.8, -1.1, STEEL), cyl(0.1, 0.14, 1.6, 0.7, 1.9, -1.1, 0xe8e2d0, 6), ball(0.22, 0.7, 2.8, -1.1, STEEL),
    box(0.5, 0.6, 0.5, 0, 1.25, 1.1, IRON), box(0.06, 0.5, 0.06, 0.1, 1.8, 1.1, BRASS, 0.5),
  ],
  // a striped hot-air balloon with a wicker basket and bombs slung under it
  bombballoon: () => [
    box(1.0, 0.8, 1.0, 0, 0.5, 0, 0x9a7a4a), box(1.12, 0.1, 1.12, 0, 0.92, 0, DARKWOOD),
    team(box(0.6, 0.5, 0.4, 0, 1.1, 0, T)), box(0.36, 0.36, 0.36, 0, 1.52, 0, SKIN), box(0.4, 0.14, 0.4, 0, 1.72, 0, LEATHER),
    ...[[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]].map(([x, z]) => box(0.04, 1.9, 0.04, x, 1.8, z, ROPE)),
    cone(0.2, 0.7, 0, 2.5, 0, FLAME, 5),
    cyl(1.5, 0.6, 1.6, 0, 3.4, 0, CANVAS, 10), team(cyl(1.95, 1.5, 1.0, 0, 4.7, 0, T, 10)), cyl(1.95, 1.95, 0.8, 0, 5.6, 0, CANVAS, 10),
    team(cyl(1.3, 1.95, 1.1, 0, 6.55, 0, T, 10)), cone(1.3, 0.7, 0, 7.45, 0, CANVAS, 10),
    ball(0.28, -0.7, 0.2, 0, PITCH), ball(0.28, 0.7, 0.2, 0, PITCH), cyl(0.03, 0.03, 0.3, -0.7, 0.55, 0, FLAME, 4), cyl(0.03, 0.03, 0.3, 0.7, 0.55, 0, FLAME, 4),
    ball(0.2, 0, 0.3, -0.62, CANVAS), ball(0.2, 0, 0.3, 0.62, CANVAS),
  ],
  // a steam crane on tracks swinging a great iron ball
  wrecker: () => {
    const RUST = 0x7a4a3a;
    return [
      box(0.8, 1.0, 4.6, -1.5, 0.5, 0, BLACK), box(0.8, 1.0, 4.6, 1.5, 0.5, 0, BLACK),
      box(2.8, 0.5, 3.6, 0, 1.25, -0.2, IRON),
      box(1.3, 1.6, 1.6, -0.75, 2.3, 0.3, RUST), team(box(1.44, 0.14, 1.74, -0.75, 3.17, 0.3, T)), box(1.0, 0.6, 0.06, -0.75, 2.6, 1.12, GLOW),
      cyl(0.6, 0.6, 1.7, 0.75, 2.35, -0.9, COPPER, 10), ball(0.6, 0.75, 3.2, -0.9, COPPER, 0.5), cyl(0.2, 0.24, 1.6, 0.75, 4.1, -0.9, BLACK, 8), ...smoke(0.75, 5.3, -1.0, 0.9),
      team(box(2.8, 1.1, 1.0, 0, 2.05, -2.2, T)),
      box(0.3, 6.44, 0.3, -0.4, 4.5, 2.6, RUST, 0.45), box(0.3, 6.44, 0.3, 0.4, 4.5, 2.6, RUST, 0.45),
      ...[0.1, 0.3, 0.5, 0.7, 0.9].map((t) => box(0.9, 0.16, 0.16, 0, 1.6 + 5.8 * t, 1.2 + 2.8 * t, RUST)),
      team(box(0.86, 1.8, 0.34, 0, 5.7, 3.18, T, 0.45)),
      cyl(0.3, 0.3, 0.8, 0, 7.4, 4.0, IRON, 8, 0, H),
      box(0.07, 6.88, 0.07, 0, 5.4, 1.2, BLACK, 0.95), box(0.16, 2.2, 0.16, 0, 2.6, -1.5, IRON),
      box(0.08, 3.8, 0.08, 0, 5.5, 4.0, BLACK), ball(1.15, 0, 2.6, 4.0, PITCH), cyl(0.3, 0.3, 0.3, 0, 3.7, 4.0, IRON, 6),
    ];
  },
  // mechanics with giant wrenches and a copper welding tank
  engineer: () => [
    box(0.26, 0.72, 0.28, -0.16, 0.36, 0, LEATHER), box(0.26, 0.72, 0.28, 0.16, 0.36, 0, LEATHER),
    team(box(0.74, 0.86, 0.44, 0, 1.12, 0, T)), box(0.5, 0.6, 0.06, 0, 1.0, 0.23, LEATHER),
    team(box(0.2, 0.7, 0.22, -0.48, 1.16, 0.02, T)), team(box(0.2, 0.3, 0.6, 0.48, 1.4, 0.2, T)),
    box(0.44, 0.44, 0.44, 0, 1.78, 0, SKIN), box(0.4, 0.12, 0.06, 0, 1.84, 0.23, BRASS),
    cyl(0.3, 0.32, 0.2, 0, 2.06, 0, 0xf07a20, 8), box(0.3, 0.05, 0.2, 0, 2.0, 0.34, 0xf07a20),
    cyl(0.2, 0.2, 0.8, 0, 1.2, -0.4, COPPER, 8), ball(0.2, 0, 1.6, -0.4, COPPER),
    box(0.12, 1.7, 0.09, 0.5, 2.0, 0.5, STEEL, 0.2), box(0.5, 0.2, 0.1, 0.5, 2.85, 0.67, STEEL), box(0.14, 0.4, 0.1, 0.32, 3.05, 0.71, STEEL), box(0.14, 0.4, 0.1, 0.68, 3.05, 0.71, STEEL),
    ball(0.13, -0.48, 0.72, 0.15, ARC),
  ],
};

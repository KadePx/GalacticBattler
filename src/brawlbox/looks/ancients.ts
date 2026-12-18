// Brawlbox looks: Ancients. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import * as THREE from 'three';
import { box, cyl, cone, ball, team, place, T, SKIN, WOOD, DARKWOOD, STEEL, IRON, LEATHER, BLACK, type ModelSet, type Part } from '../parts';

// ---- helpers. A part whose colour is T is drawn in the team colour.
const tm = (p: Part): Part => (p.color === T ? team(p) : p);
const bx: typeof box = (...a) => tm(box(...a));
const cy: typeof cyl = (...a) => tm(cyl(...a));
const cn: typeof cone = (...a) => tm(cone(...a));
const bl: typeof ball = (...a) => tm(ball(...a));
const mv = (ps: Part[], x: number, y: number, z: number): Part[] => { for (const p of ps) p.geo.translate(x, y, z); return ps; };
const sc = (ps: Part[], s: number): Part[] => { for (const p of ps) p.geo.scale(s, s, s); return ps; };
const rotX = (ps: Part[], a: number): Part[] => { for (const p of ps) p.geo.rotateX(a); return ps; };
const rotY = (ps: Part[], a: number): Part[] => { for (const p of ps) p.geo.rotateY(a); return ps; };
const PI = Math.PI;
const CREAM = 0xe8dcc0, LINEN = 0xf0ead8, BRASS = 0xc9a24a, BRONZE = 0xb07a3a, LORICA = 0xa9adb3, SAND = 0xd2b27a, SHADE = 0xb8965e, OCHRE = 0xe0c070, NILE = 0x3ab8a8, TAN = 0xb8804a;

interface Bod { legs?: number; top?: number; arms?: number; skin?: number; hands?: number; robe?: number }
/** A 1.9 m man: two legs (or a robe), torso, arms, hands, head, eyes. The legs are the first two parts unless robed. */
function bod(o: Bod = {}): Part[] {
  const skin = o.skin ?? SKIN, legs = o.legs ?? LEATHER, top = o.top ?? T, arms = o.arms ?? top, hands = o.hands ?? skin;
  const p: Part[] = o.robe !== undefined
    ? [bx(0.72, 0.76, 0.5, 0, 0.38, 0, o.robe)]
    : [bx(0.26, 0.72, 0.28, -0.16, 0.36, 0, legs), bx(0.26, 0.72, 0.28, 0.16, 0.36, 0, legs)];
  p.push(bx(0.74, 0.8, 0.44, 0, 1.12, 0, top),
    bx(0.2, 0.66, 0.22, -0.48, 1.16, 0.02, arms), bx(0.2, 0.66, 0.22, 0.48, 1.16, 0.02, arms),
    bx(0.2, 0.16, 0.22, -0.48, 0.78, 0.04, hands), bx(0.2, 0.16, 0.22, 0.48, 0.78, 0.04, hands),
    bx(0.44, 0.44, 0.44, 0, 1.78, 0, skin), bx(0.3, 0.07, 0.03, 0, 1.82, 0.23, BLACK));
  return p;
}
/** A pole from its butt end (x, y, z), leaning forwards by rx. */
const pole = (len: number, x: number, y: number, z: number, rx = 0, c = DARKWOOD, r = 0.04): Part => cy(r, r, len, x, y + Math.cos(rx) * len / 2, z + Math.sin(rx) * len / 2, c, 4, rx);
/** A disc facing forwards, leaning back by `tilt` so it shows from above. */
const disc = (r: number, x: number, y: number, z: number, c: number, tilt = 0.35, th = 0.08): Part => cy(r, r, th, x, y, z, c, 8, PI / 2 - tilt);
/** A disc facing sideways. */
const side = (r: number, x: number, y: number, z: number, c: number, th = 0.1, seg = 8): Part => cy(r, r, th, x, y, z, c, seg, 0, PI / 2);
/** A bow held upright, belly forwards, with its string. */
function bow(r: number, x: number, y: number, z: number, c = DARKWOOD): Part[] {
  const g = new THREE.TorusGeometry(r, 0.05, 4, 8, PI); g.rotateZ(-PI / 2); g.rotateY(-PI / 2); g.translate(x, y, z);
  return [{ geo: g, color: c }, bx(0.025, r * 2, 0.025, x, y, z, CREAM)];
}
const ring = (r: number, tube: number, x: number, y: number, z: number, c: number): Part => ({ geo: place(new THREE.TorusGeometry(r, tube, 4, 10), x, y, z, PI / 2), color: c });
function nag(c: number, mane = BLACK): Part[] {
  return [
    bx(0.64, 0.66, 1.6, 0, 1.02, 0, c), bx(0.36, 0.84, 0.44, 0, 1.56, 0.88, c, 0.5), bx(0.32, 0.36, 0.7, 0, 1.98, 1.28, c),
    ...[[-0.21, 0.6], [0.21, 0.6], [-0.21, -0.6], [0.21, -0.6]].map(([x, z]) => bx(0.17, 0.76, 0.19, x, 0.38, z, c)),
    bx(0.12, 0.62, 0.14, 0, 1.0, -0.9, mane, -0.4), bx(0.1, 0.74, 0.2, 0, 1.78, 0.68, mane, 0.5),
  ];
}

export const MODELS: ModelSet = {
  // a short tunic, bare limbs and a sling whirling in a ring overhead
  slinger: () => sc([
    ...bod({ legs: 0xc99a6a, arms: 0xc99a6a, skin: 0xc99a6a }),
    bx(0.78, 0.32, 0.48, 0, 0.78, 0, T), bx(0.48, 0.14, 0.48, 0, 2.02, 0, 0x3a2a1c), bx(0.5, 0.08, 0.5, 0, 1.92, 0, T),
    bx(0.3, 0.34, 0.24, -0.42, 0.75, 0.1, LEATHER),
    bx(0.18, 0.8, 0.2, 0.48, 1.9, 0.02, 0xc99a6a), ring(0.6, 0.035, 0.3, 2.6, 0, CREAM), bl(0.11, 0.9, 2.6, 0, 0x8a8478),
  ], 0.95),
  // a horned iron helm, a blond beard, a fur mantle, a round shield and a long dane axe
  norseraider: () => [
    ...bod({ legs: 0x5a4a3a, arms: 0x8a7a5a }),
    bx(0.94, 0.2, 0.58, 0, 1.5, -0.03, 0x4a3520),
    bl(0.28, 0, 2.0, 0, IRON, 0.85), cn(0.1, 0.6, -0.38, 2.2, 0, CREAM, 4, 0, 0.8), cn(0.1, 0.6, 0.38, 2.2, 0, CREAM, 4, 0, -0.8),
    bx(0.4, 0.36, 0.12, 0, 1.58, 0.24, 0xd9b45a),
    disc(0.62, -0.5, 1.08, 0.35, WOOD), disc(0.56, -0.5, 1.1, 0.4, T), disc(0.2, -0.5, 1.12, 0.46, CREAM),
    pole(2.0, 0.54, 0.3, 0.05, 0.2, WOOD), bx(0.07, 0.6, 0.55, 0.54, 2.1, 0.74, STEEL, 0.2),
  ],
  // a tall rectangular team shield, a cross-crested helmet, banded armour and a pilum
  legionary: () => [
    ...bod({ legs: SKIN, top: LORICA, arms: T }),
    bx(0.8, 0.34, 0.5, 0, 0.72, 0, T),
    bl(0.29, 0, 1.98, 0, STEEL, 0.8), bx(0.76, 0.32, 0.12, 0, 2.3, 0, T),
    bx(0.9, 1.4, 0.1, -0.28, 1.0, 0.44, T, -0.2), bx(0.94, 0.1, 0.11, -0.28, 1.68, 0.3, BRASS, -0.2), bx(0.94, 0.1, 0.11, -0.28, 0.33, 0.58, BRASS, -0.2), bl(0.17, -0.28, 1.02, 0.5, BRASS),
    pole(1.9, 0.54, 0.5, -0.25, 0.3, WOOD), cy(0.025, 0.025, 0.8, 0.54, 2.69, 0.43, IRON, 4, 0.3), cn(0.07, 0.22, 0.54, 3.15, 0.57, IRON, 4, 0.3),
  ],
  // bare-chested, a broad-brimmed helmet with a tall fin, an armoured arm, a trident and a net
  gladiator: () => [
    ...bod({ legs: SKIN, top: SKIN, arms: SKIN }),
    bx(0.8, 0.36, 0.5, 0, 0.76, 0, T), bx(0.82, 0.12, 0.52, 0, 0.96, 0, BRASS),
    bx(0.24, 0.7, 0.26, -0.48, 1.16, 0.02, STEEL), bx(0.34, 0.6, 0.5, -0.62, 1.62, 0, T, 0, 0.15),
    cy(0.46, 0.46, 0.06, 0, 1.98, 0, BRONZE, 8), bl(0.28, 0, 2.02, 0, BRONZE, 0.9), bx(0.08, 0.4, 0.6, 0, 2.3, -0.02, BRONZE), bx(0.12, 0.22, 0.66, 0, 2.56, -0.02, T), bx(0.4, 0.3, 0.05, 0, 1.78, 0.24, BRONZE),
    pole(2.7, 0.54, 0.2, -0.1, 0.25, WOOD), bx(0.6, 0.07, 0.07, 0.54, 2.82, 0.57, STEEL), ...[-0.27, 0, 0.27].map((dx) => bx(0.07, 0.5, 0.07, 0.54 + dx, 3.05, 0.63, STEEL, 0.25)),
    cn(0.5, 0.7, -0.5, 0.55, 0.4, 0xcfc4a0, 6),
  ],
  // a bronze helmet with a great team crest, a round shield, a team cape and a long spear
  hoplite: () => [
    ...bod({ legs: SKIN, top: BRONZE, arms: SKIN }),
    bx(0.8, 0.3, 0.5, 0, 0.76, 0, T), bx(0.9, 1.3, 0.08, 0, 0.95, -0.34, T, 0.2),
    bx(0.28, 0.4, 0.3, -0.16, 0.24, 0.02, BRONZE), bx(0.28, 0.4, 0.3, 0.16, 0.24, 0.02, BRONZE),
    bx(0.52, 0.54, 0.52, 0, 1.8, 0, BRONZE), bx(0.3, 0.08, 0.04, 0, 1.86, 0.27, BLACK), bx(0.07, 0.26, 0.04, 0, 1.7, 0.27, BLACK),
    bx(0.14, 0.5, 0.95, 0, 2.3, -0.08, T), bx(0.14, 0.7, 0.16, 0, 1.85, -0.56, T),
    disc(0.66, -0.36, 1.1, 0.42, BRONZE, 0.3, 0.06), disc(0.56, -0.36, 1.12, 0.47, T, 0.3, 0.06), disc(0.2, -0.36, 1.14, 0.52, CREAM, 0.3, 0.05),
    cy(0.035, 0.035, 3.0, 0.58, 1.9, 0.5, DARKWOOD, 4, PI / 2 - 0.15), cn(0.09, 0.4, 0.58, 2.15, 2.18, STEEL, 4, PI / 2 - 0.15),
  ],
  // dark lacquered armour with team plates, a crescent-horned helmet, a tall back banner and a raised katana
  samurai: () => sc([
    ...bod({ legs: 0x3a3a48, top: 0x2e2e38, arms: 0x2e2e38 }),
    bx(0.86, 0.4, 0.56, 0, 0.78, 0, T), bx(0.78, 0.1, 0.47, 0, 1.1, 0, T), bx(0.78, 0.1, 0.47, 0, 1.32, 0, T),
    bx(0.34, 0.46, 0.5, -0.6, 1.36, 0, T, 0, 0.25), bx(0.34, 0.46, 0.5, 0.6, 1.36, 0, T, 0, -0.25),
    bl(0.3, 0, 2.0, 0, 0x2e2e38, 0.8), cy(0.34, 0.56, 0.2, 0, 1.92, -0.06, 0x2e2e38, 8),
    cn(0.07, 0.7, -0.22, 2.4, 0.2, OCHRE, 4, 0, 0.5), cn(0.07, 0.7, 0.22, 2.4, 0.2, OCHRE, 4, 0, -0.5),
    bx(0.4, 0.2, 0.05, 0, 1.66, 0.23, 0x6a2a22),
    pole(2.5, 0, 1.3, -0.3, 0, BLACK, 0.03), bx(0.6, 1.4, 0.05, 0.3, 3.0, -0.3, T), bx(0.66, 0.05, 0.06, 0.3, 3.72, -0.3, BLACK), bx(0.26, 0.26, 0.07, 0.3, 3.2, -0.3, CREAM),
    bx(0.06, 1.4, 0.08, 0.5, 1.75, 0.5, 0xdfe3e8, 0.45), bx(0.16, 0.05, 0.16, 0.5, 1.2, 0.22, BRASS), bx(0.07, 0.3, 0.07, 0.5, 1.02, 0.15, BLACK, 0.45),
  ], 1.05),
  // all in black and leaning into a run, a team headband and a long team scarf streaming behind, a sword on the back
  shinobi: () => sc(rotX([
    ...bod({ legs: 0x24242c, top: 0x24242c, arms: 0x24242c, skin: 0x24242c, hands: 0x24242c }),
    bx(0.4, 0.12, 0.04, 0, 1.82, 0.235, SKIN),
    bx(0.48, 0.1, 0.48, 0, 1.95, 0, T), bx(0.08, 0.06, 0.7, -0.1, 1.9, -0.55, T, 0.3), bx(0.08, 0.06, 0.6, 0.1, 1.98, -0.5, T, -0.1),
    bx(0.8, 0.16, 0.5, 0, 0.84, 0, T),
    bx(0.4, 0.1, 1.3, 0, 1.5, -0.85, T, 0.25),
    bx(0.08, 1.3, 0.08, 0, 1.35, -0.3, 0x4a3a5a, 0, 0.7), bx(0.08, 0.34, 0.08, -0.53, 1.98, -0.3, CREAM, 0, 0.7),
    bx(0.4, 0.06, 0.1, 0.56, 1.0, 0.3, STEEL), bx(0.1, 0.06, 0.4, 0.56, 1.0, 0.3, STEEL),
  ], 0.2), 0.92),
  // white robes, a team veil and mantle, and a bronze tripod bowl with a column of pale vapour
  pythia: () => [
    ...bod({ robe: LINEN, top: LINEN, arms: SKIN }),
    bx(0.56, 0.22, 0.58, 0, 2.0, -0.04, T), bx(0.6, 1.5, 0.1, 0, 1.25, -0.3, T), bx(0.36, 0.82, 0.48, -0.2, 1.12, 0, T),
    cy(0.34, 0.16, 0.22, 0, 1.2, 0.62, BRONZE, 8),
    ...[0, 1, 2].map((i) => { const a = (i / 3) * PI * 2 + PI / 2; return cy(0.03, 0.03, 1.15, Math.cos(a) * 0.22, 0.56, 0.62 + Math.sin(a) * 0.22, BRONZE, 4); }),
    bl(0.22, 0, 1.55, 0.62, 0xbfeee8), bl(0.3, 0.05, 2.0, 0.6, 0xbfeee8), bl(0.2, -0.05, 2.5, 0.62, 0xbfeee8), bl(0.14, 0.03, 2.85, 0.6, 0xbfeee8),
  ],
  // a stocky dun pony, a rider in a team coat and a pointed fur hat, twisted round to shoot, and a horsetail standard
  mongol: () => [
    ...sc(nag(0xb0926a, 0x2a2018), 0.9), bx(0.62, 0.08, 0.8, 0, 1.26, -0.1, T),
    ...mv(rotY([
      ...bod({}).slice(2),
      bx(0.6, 0.18, 0.6, 0, 1.98, 0, 0x5a3a20), cn(0.26, 0.44, 0, 2.28, 0, T, 6), bl(0.07, 0, 2.52, 0, OCHRE),
      ...bow(0.72, -0.5, 1.25, 0.5), bx(0.04, 0.04, 1.0, -0.5, 1.25, 0.4, WOOD), bl(0.1, -0.5, 1.25, 0.95, 0xff8a2a),
    ], 1.9), 0, 0.61, -0.05),
    bx(0.2, 0.5, 0.26, -0.38, 1.07, 0, T), bx(0.2, 0.5, 0.26, 0.38, 1.07, 0, T),
    pole(2.6, 0.3, 1.2, -0.6, -0.1), bl(0.2, 0.3, 3.7, -0.86, 0x2a2018, 1.5), bx(0.04, 0.22, 0.6, 0.3, 3.3, -1.12, T),
  ],
  // two plumed horses, a light two-wheeled car with team sides, and an archer in a striped headcloth
  warchariot: () => {
    const TS = 0xb8804a;
    const p: Part[] = [
      bx(0.08, 0.08, 2.2, 0, 0.95, 0.1, WOOD),
      bx(1.3, 0.1, 1.1, 0, 0.8, -1.45, WOOD), bx(1.3, 0.8, 0.08, 0, 1.2, -0.92, T), bx(1.34, 0.08, 0.1, 0, 1.62, -0.92, BRASS),
      ...mv([
        ...bod({ legs: LINEN, top: TS, arms: TS, skin: TS }),
        bx(0.56, 0.3, 0.5, 0, 1.97, -0.05, T), bx(0.14, 0.4, 0.12, -0.26, 1.65, 0.25, T), bx(0.14, 0.4, 0.12, 0.26, 1.65, 0.25, T),
        bx(0.78, 0.3, 0.48, 0, 0.78, 0, LINEN), bx(0.78, 0.12, 0.46, 0, 1.46, 0, T),
        ...bow(0.8, -0.5, 1.2, 0.5),
      ], 0, 0.85, -1.5),
    ];
    for (const s of [-1, 1]) p.push(
      ...mv(sc(nag(0xb89a6a, 0x3a2a1c), 0.85), s * 0.36, 0, 1.0),
      cn(0.11, 0.56, s * 0.36, 2.15, 1.95, T, 4, -0.3), bx(0.58, 0.08, 0.8, s * 0.36, 1.18, 1.0, T),
      bx(0.08, 0.7, 1.0, s * 0.65, 1.15, -1.4, T),
      side(0.62, s * 0.76, 0.62, -1.5, WOOD, 0.1, 10), side(0.14, s * 0.76, 0.62, -1.5, BRASS, 0.2, 6),
    );
    return p;
  },
  // a man hung between broad feathered wings with team tips, a javelin in hand
  icarus: () => {
    const F = 0xf2efe6;
    const p: Part[] = [
      ...mv(rotX([
        ...bod({ legs: SKIN, top: SKIN, arms: SKIN }),
        bx(0.8, 0.34, 0.5, 0, 0.78, 0, T), bx(0.48, 0.12, 0.48, 0, 2.02, 0, 0x4a3520), bx(0.5, 0.07, 0.5, 0, 1.93, 0, T),
        bx(0.78, 0.1, 0.47, 0, 1.3, 0, LEATHER),
      ], 0.7), 0, -0.5, -0.7),
      cy(0.03, 0.03, 1.8, 0.5, 0.0, 0.7, WOOD, 4, PI / 2 + 0.4), cn(0.07, 0.3, 0.5, -0.4, 1.65, STEEL, 4, PI / 2 + 0.4),
    ];
    for (const s of [-1, 1]) p.push(
      bx(1.3, 0.08, 0.9, s * 0.95, 0.9, 0.15, F, 0, s * 0.3), bx(1.2, 0.08, 0.75, s * 2.1, 1.2, 0.1, T, 0, s * 0.15),
      ...[0, 1, 2].map((i) => bx(0.4, 0.06, 0.6, s * (1.5 + i * 0.45), 1.02 + i * 0.07, -0.5, i === 0 ? F : T)),
      bx(2.4, 0.1, 0.1, s * 1.45, 1.06, 0.6, WOOD, 0, s * 0.24),
    );
    return p;
  },
  // a bolt thrower on a stand, tilted skywards: twin rope springs, wide arms, a loaded bolt and one legionary crewman
  boltscorpion: () => [
    cy(0.12, 0.16, 1.1, 0, 0.55, 0.3, DARKWOOD, 6), bx(1.5, 0.12, 0.14, 0, 0.08, 0.3, DARKWOOD), bx(0.14, 0.12, 1.7, 0, 0.08, 0.3, DARKWOOD),
    bx(0.2, 0.18, 2.8, 0, 1.4, 0.3, WOOD, -0.5),
    bx(1.3, 0.6, 0.3, 0, 1.8, 1.0, DARKWOOD, -0.5), cy(0.13, 0.13, 0.74, -0.5, 1.8, 1.0, CREAM, 6, -0.5), cy(0.13, 0.13, 0.74, 0.5, 1.8, 1.0, CREAM, 6, -0.5),
    bx(1.2, 0.09, 0.11, -1.0, 1.72, 0.78, WOOD, 0, 0, -0.45), bx(1.2, 0.09, 0.11, 1.0, 1.72, 0.78, WOOD, 0, 0, 0.45),
    cy(0.045, 0.045, 2.0, 0, 1.82, 0.75, WOOD, 4, PI / 2 - 0.5), cn(0.11, 0.44, 0, 2.38, 1.8, STEEL, 4, PI / 2 - 0.5), bx(0.34, 0.05, 0.44, 0, 1.4, -0.04, T, -0.5),
    bx(0.6, 0.9, 0.08, -0.62, 1.0, 1.1, T, 0.2), bx(0.6, 0.9, 0.08, 0.62, 1.0, 1.1, T, 0.2),
    ...mv([
      ...bod({ legs: SKIN, top: LORICA, arms: T }),
      bx(0.8, 0.34, 0.5, 0, 0.72, 0, T), bl(0.29, 0, 1.98, 0, STEEL, 0.8), bx(0.76, 0.32, 0.12, 0, 2.3, 0, T),
    ], 0.7, 0, -1.0),
  ],
  // nine men under a roof and walls of locked team shields, spears poking out of the front
  testudo: () => {
    const p: Part[] = [];
    for (const ix of [-1, 0, 1]) {
      for (const iz of [-1, 0, 1]) p.push(bx(0.92, 0.1, 1.06, ix * 0.95, 1.95 + ((ix + iz + 2) % 2) * 0.08, iz * 1.0, T), bl(0.15, ix * 0.95, 2.08, iz * 1.0, BRASS));
      p.push(bx(0.92, 1.3, 0.1, ix * 0.95, 1.15, 1.6, T, -0.12), bl(0.15, ix * 0.95, 1.2, 1.68, BRASS), bx(0.24, 0.6, 0.28, ix * 0.95, 0.3, 1.45, SKIN));
      p.push(bx(0.7, 0.8, 0.4, ix * 0.95, 1.1, -1.45, T), bl(0.27, ix * 0.95, 1.72, -1.45, STEEL));
    }
    for (const s of [-1, 1]) {
      for (const iz of [-1, 0, 1]) p.push(bx(0.1, 1.3, 0.98, s * 1.48, 1.15, iz * 1.0, T, 0, s * 0.1), bx(0.24, 0.6, 0.28, s * 1.15, 0.3, iz * 1.0, SKIN));
      p.push(cy(0.035, 0.035, 2.4, s * 0.475, 2.0, 2.2, WOOD, 4, PI / 2 - 0.2), cn(0.09, 0.36, s * 0.475, 2.27, 3.52, STEEL, 4, PI / 2 - 0.2));
    }
    return p;
  },
  // 4 m tall: a striped team headcloth, a broad collar, a white kilt, a team cape and a staff crowned with a sun disc
  pharaoh: () => sc([
    ...bod({ robe: LINEN, top: TAN, arms: TAN, skin: TAN }),
    bx(0.3, 0.9, 0.54, 0, 0.5, 0, T), bx(0.76, 0.12, 0.52, 0, 0.8, 0, OCHRE),
    cy(0.58, 0.64, 0.12, 0, 1.5, 0, T, 8), cy(0.42, 0.46, 0.14, 0, 1.52, 0, NILE, 8),
    bx(0.22, 0.14, 0.24, -0.48, 1.0, 0.02, OCHRE), bx(0.22, 0.14, 0.24, 0.48, 1.0, 0.02, OCHRE),
    bx(0.78, 0.5, 0.5, 0, 1.9, -0.06, T), bx(0.5, 0.12, 0.5, 0, 2.14, -0.02, T), bx(0.2, 0.6, 0.14, -0.32, 1.42, 0.22, T), bx(0.2, 0.6, 0.14, 0.32, 1.42, 0.22, T),
    bx(0.8, 0.06, 0.52, 0, 1.8, -0.06, OCHRE), bx(0.8, 0.06, 0.52, 0, 2.0, -0.06, OCHRE),
    cn(0.07, 0.3, 0, 2.2, 0.24, OCHRE, 4, 0.5), bx(0.1, 0.34, 0.1, 0, 1.46, 0.26, 0x2a2a3a),
    bx(1.0, 1.5, 0.08, 0, 0.85, -0.36, T, 0.2),
    pole(2.9, 0.56, 0, 0.2, 0, OCHRE, 0.045), cy(0.34, 0.34, 0.08, 0.56, 3.0, 0.2, 0xffc24a, 10, PI / 2),
    cn(0.06, 0.6, 0.2, 3.02, 0.2, CREAM, 4, 0, 0.45), cn(0.06, 0.6, 0.92, 3.02, 0.2, CREAM, 4, 0, -0.45),
    bx(0.07, 0.4, 0.07, -0.5, 1.0, 0.22, NILE), bx(0.26, 0.07, 0.07, -0.5, 1.12, 0.22, NILE), ring(0.1, 0.035, -0.5, 1.28, 0.22, NILE),
  ], 2.0),
  // a longship carried overland on its crew's legs: dragon prow, a striped team sail, shields along the rail, oars out
  landlongship: () => {
    const HULL = 0x6a4a2c;
    const p: Part[] = [
      bx(2.4, 1.0, 5.2, 0, 1.75, 0, HULL), bx(2.0, 0.3, 5.0, 0, 1.2, 0, DARKWOOD),
      bx(1.8, 1.0, 1.4, 0, 1.95, 3.2, HULL, -0.2), bx(1.1, 1.0, 1.2, 0, 2.3, 4.3, HULL, -0.45),
      bx(1.8, 1.0, 1.4, 0, 1.95, -3.2, HULL, 0.2), bx(1.1, 1.0, 1.2, 0, 2.3, -4.3, HULL, 0.45),
      bx(0.4, 2.6, 0.5, 0, 3.9, 4.9, HULL, 0.15), bx(0.6, 0.6, 1.2, 0, 5.3, 5.5, HULL), bx(0.5, 0.16, 0.9, 0, 4.95, 5.65, T),
      bx(0.64, 0.16, 0.16, 0, 5.45, 5.7, 0xffe04a), cn(0.1, 0.6, -0.2, 5.8, 5.0, CREAM, 4, -0.6), cn(0.1, 0.6, 0.2, 5.8, 5.0, CREAM, 4, -0.6),
      bx(0.4, 2.4, 0.5, 0, 3.7, -4.9, HULL, -0.15), bx(0.4, 0.5, 0.9, 0, 5.0, -5.35, HULL),
      cy(0.12, 0.14, 6.5, 0, 5.4, 0.3, WOOD, 6), bx(5.0, 0.16, 0.16, 0, 8.2, 0.3, WOOD), bx(0.05, 0.4, 0.9, 0, 8.8, -0.2, T),
      ...[0, 1, 2, 3, 4].map((i) => bx(0.92, 4.2, 0.1, (i - 2) * 0.92, 6.0, 0.42 + (2 - Math.abs(i - 2)) * 0.14, i % 2 ? CREAM : T)),
    ];
    for (const s of [-1, 1]) {
      p.push(bx(0.15, 0.25, 5.2, s * 1.2, 2.3, 0, T));
      for (let i = 0; i < 5; i++) p.push(bx(0.3, 1.3, 0.34, s * 0.75, 0.65, -2.4 + i * 1.2, i % 2 ? LEATHER : 0x5a4a3a));
      for (let i = 0; i < 6; i++) p.push(side(0.45, s * 1.28, 1.95, -2.2 + i * 0.88, i % 2 ? CREAM : T));
      for (let i = 0; i < 4; i++) p.push(cy(0.04, 0.04, 3.0, s * 1.9, 1.4, -1.8 + i * 1.2, WOOD, 4, 0, s * 0.72), bx(0.1, 0.6, 0.26, s * 2.75, 0.5, -1.8 + i * 1.2, WOOD, 0, s * 0.72));
      for (const z of [-1.2, 1.4]) p.push(bx(0.4, 0.4, 0.4, s * 0.6, 2.5, z, SKIN), bl(0.25, s * 0.6, 2.72, z, IRON, 0.8));
    }
    return p;
  },
  // a 7 m armoured elephant in a team caparison, long tusks, and a crenellated wooden tower with archers on its back
  towerelephant: () => {
    const G = 0x8d8f96, GD = 0x74767c;
    const p: Part[] = [
      bx(2.6, 2.6, 4.2, 0, 3.1, -0.2, G), bx(1.9, 2.1, 1.7, 0, 3.5, 2.6, G), bl(0.9, 0, 4.5, 2.4, G),
      bx(0.7, 1.4, 0.7, 0, 2.3, 3.5, G, 0.3), bx(0.55, 1.2, 0.55, 0, 1.3, 3.9, G, -0.2), bx(0.45, 0.45, 0.9, 0, 0.75, 4.3, GD),
      bx(0.14, 1.5, 0.14, 0, 2.9, -2.4, GD, -0.2),
      bx(2.75, 0.2, 3.4, 0, 4.45, -0.4, T), bx(1.3, 1.1, 0.1, 0, 3.9, 3.47, T), disc(0.3, 0, 3.9, 3.54, BRASS, 0),
      bx(2.2, 0.2, 2.8, 0, 4.65, -0.4, DARKWOOD), bx(2.2, 1.3, 0.14, 0, 5.4, 1.0, WOOD), bx(2.2, 1.3, 0.14, 0, 5.4, -1.8, WOOD),
      bx(0.9, 0.9, 0.1, 0, 5.4, 1.08, T),
      ...mv([...bod({ top: CREAM, arms: TAN, skin: TAN }).slice(2), bl(0.3, 0, 2.05, 0, T, 0.8)], 0, 3.75, 1.5),
      pole(3.2, -0.9, 6.0, -1.7, 0, DARKWOOD, 0.06), bx(0.06, 1.0, 1.8, -0.9, 8.6, -2.6, T),
    ];
    for (const s of [-1, 1]) {
      p.push(bx(0.9, 1.9, 0.9, s * 0.85, 0.95, 1.3, GD), bx(0.9, 1.9, 0.9, s * 0.85, 0.95, -1.6, GD));
      p.push(bx(0.2, 1.9, 1.5, s * 1.3, 3.6, 2.0, GD, 0, 0, s * 0.5));
      p.push(cn(0.17, 2.0, s * 0.6, 2.3, 4.1, CREAM, 5, PI / 2 - 0.3), bl(0.2, s * 0.6, 2.05, 3.3, BRASS));
      p.push(bx(0.12, 2.0, 3.4, s * 1.36, 3.5, -0.4, T), bx(0.16, 0.22, 3.44, s * 1.37, 2.5, -0.4, OCHRE), bx(0.14, 0.6, 0.6, s * 1.38, 3.4, 0.5, CREAM), bx(0.14, 0.6, 0.6, s * 1.38, 3.4, -1.3, CREAM));
      p.push(bx(0.14, 1.3, 2.8, s * 1.1, 5.4, -0.4, WOOD), side(0.45, s * 1.2, 5.4, 0.3, T), side(0.45, s * 1.2, 5.4, -1.1, T));
      for (const z of [1.0, -0.4, -1.8]) p.push(bx(0.4, 0.4, 0.4, s * 1.0, 6.25, z, WOOD));
      p.push(...mv([...bod({}).slice(2), cn(0.28, 0.4, 0, 2.2, 0, BRASS, 6), ...bow(0.7, -0.5, 1.2, 0.5)], s * 0.45, 4.75, -0.4 - s * 0.5));
    }
    return p;
  },
  // a 10 m plank horse on a wheeled platform: a team mane, tail and saddle cloth, a hatch with a helmet peeking out
  trojanhorse: () => {
    const p: Part[] = [
      bx(3.2, 0.3, 6.4, 0, 1.1, 0, DARKWOOD),
      bx(2.6, 2.6, 5.0, 0, 5.0, 0, WOOD), bx(2.2, 2.2, 0.8, 0, 5.2, 2.7, WOOD),
      ...[-1.8, 0, 1.8].map((z) => bx(2.7, 2.7, 0.2, 0, 5.0, z, DARKWOOD)), bx(2.66, 0.08, 5.04, 0, 4.4, 0, DARKWOOD), bx(2.66, 0.08, 5.04, 0, 5.6, 0, DARKWOOD),
      bx(1.3, 3.4, 1.5, 0, 7.4, 3.0, WOOD, 0.4), bx(1.1, 1.2, 2.6, 0, 9.0, 4.3, WOOD, 0.35),
      bx(1.14, 0.26, 0.26, 0, 9.3, 4.2, BLACK), bx(1.16, 0.2, 0.3, 0, 8.75, 5.1, DARKWOOD),
      ...[0, 1, 2, 3].map((i) => bx(0.3, 0.9, 0.7, 0, 7.0 + i * 0.75, 2.0 + i * 0.38, T, 0.4)),
      bx(0.4, 2.4, 0.4, 0, 5.0, -2.9, T, 0.35), bx(1.4, 0.3, 1.6, 0, 6.6, 2.65, T, 0.4),
      bx(2.7, 0.14, 2.4, 0, 6.38, -0.2, T),
      bx(0.1, 1.2, 1.0, 1.33, 4.3, 1.6, BLACK), bx(0.06, 3.2, 0.5, 1.5, 2.6, 1.6, 0xcfc4a0),
      bx(0.9, 0.08, 0.9, -0.5, 6.8, -1.9, DARKWOOD, 0, -0.9), bx(0.5, 0.5, 0.5, 0, 6.6, -1.9, BRONZE), bx(0.14, 0.4, 0.8, 0, 7.05, -1.9, T),
    ];
    for (const s of [-1, 1]) {
      for (const z of [-2.2, 2.2]) p.push(side(0.9, s * 1.75, 0.9, z, WOOD, 0.3, 10), side(0.22, s * 1.75, 0.9, z, IRON, 0.4, 6));
      p.push(bx(0.7, 2.6, 0.8, s * 0.85, 2.5, 1.7, WOOD), bx(0.7, 2.6, 0.8, s * 0.85, 2.5, -1.7, WOOD));
      p.push(cn(0.2, 0.6, s * 0.35, 9.9, 3.5, DARKWOOD, 4));
      p.push(bx(0.12, 1.3, 2.4, s * 1.36, 5.75, -0.2, T), bx(0.16, 0.18, 2.44, s * 1.37, 5.05, -0.2, CREAM));
    }
    return p;
  },
  // a 7.5 m sandstone lion with a human face under a huge striped team headcloth
  greatsphinx: () => {
    const p: Part[] = [
      bx(2.6, 2.2, 4.6, 0, 2.5, -0.4, SAND), bx(2.9, 2.8, 1.8, 0, 2.8, 1.9, SAND), bx(3.0, 2.5, 2.0, 0, 2.5, -2.2, SHADE),
      bx(0.3, 0.3, 1.6, 0.6, 3.0, -3.6, SAND, -0.5), bl(0.35, 0.6, 3.75, -4.2, SHADE),
      bx(1.5, 1.4, 1.3, 0, 4.5, 2.3, SAND), bx(1.6, 1.8, 1.6, 0, 5.8, 2.6, SAND),
      bx(2.6, 2.2, 0.9, 0, 5.8, 2.0, T), bx(1.9, 0.5, 1.9, 0, 6.85, 2.5, T),
      bx(2.64, 0.18, 0.94, 0, 5.4, 2.0, OCHRE), bx(2.64, 0.18, 0.94, 0, 6.2, 2.0, OCHRE),
      bx(0.3, 0.5, 0.2, 0, 5.75, 3.45, SHADE), bx(0.7, 0.08, 0.06, 0, 5.3, 3.41, SHADE), bx(0.4, 1.1, 0.4, 0, 4.5, 3.3, 0x3a4a5a),
      cn(0.2, 0.7, 0, 7.2, 3.3, OCHRE, 4, 0.3),
      bx(2.7, 0.14, 2.6, 0, 3.65, -0.6, T), bx(2.2, 0.5, 0.1, 0, 3.7, 2.82, T),
    ];
    for (const s of [-1, 1]) p.push(
      bx(0.9, 1.8, 1.0, s * 1.0, 0.9, 2.2, SAND), bx(1.0, 0.5, 1.6, s * 1.0, 0.25, 2.7, SHADE),
      bx(1.0, 1.6, 1.2, s * 1.1, 0.8, -2.3, SAND), bx(1.0, 0.5, 1.5, s * 1.1, 0.25, -1.9, SHADE),
      bx(0.6, 2.0, 0.6, s * 1.05, 4.7, 2.9, T), bx(0.64, 0.18, 0.64, s * 1.05, 4.3, 2.9, OCHRE), bx(0.64, 0.18, 0.64, s * 1.05, 5.0, 2.9, OCHRE),
      bx(0.36, 0.2, 0.06, s * 0.38, 6.1, 3.41, BLACK), bx(0.14, 0.12, 0.08, s * 0.38, 6.1, 3.42, 0x5fe0d0),
      bx(0.1, 1.0, 2.6, s * 1.36, 3.2, -0.6, T), bx(0.14, 0.16, 2.64, s * 1.37, 2.7, -0.6, OCHRE),
    );
    return p;
  },
  // a 14 m bronze giant with a sunburst crown, a torch held high, a sword grounded in the other hand and a team cloak
  bronzecolossus: () => {
    const BZ = BRONZE, BZL = 0xcc9650, VERD = 0x5fa890;
    return sc([
      bx(0.3, 0.78, 0.34, -0.24, 0.39, 0, BZ), bx(0.3, 0.78, 0.34, 0.24, 0.39, 0.1, BZ), bx(0.34, 0.12, 0.5, -0.24, 0.06, 0.1, BZL), bx(0.34, 0.12, 0.5, 0.24, 0.06, 0.2, BZL),
      bx(0.84, 0.3, 0.5, 0, 0.84, 0, T), bx(0.3, 0.5, 0.54, 0, 0.6, 0, T),
      bx(0.76, 0.4, 0.42, 0, 1.14, 0, BZ), bx(0.9, 0.38, 0.5, 0, 1.5, 0, BZL), bx(0.04, 0.3, 0.51, 0, 1.5, 0, BZ),
      bx(0.5, 0.16, 0.56, -0.3, 1.74, 0, T), bx(1.0, 1.4, 0.1, -0.05, 1.05, -0.32, T, 0.12), bx(0.34, 0.9, 0.1, -0.34, 1.28, 0.28, T),
      bx(0.22, 0.7, 0.24, -0.58, 1.3, 0, BZ), bx(0.24, 0.2, 0.26, -0.58, 0.88, 0.05, BZL),
      bx(0.12, 0.9, 0.05, -0.58, 0.42, 0.22, BZL), bx(0.36, 0.06, 0.1, -0.58, 0.88, 0.22, BZ),
      bx(0.22, 0.6, 0.24, 0.69, 1.78, 0, BZ, 0, -0.7), bx(0.2, 0.6, 0.22, 0.9, 2.3, 0, BZ), cy(0.2, 0.1, 0.16, 0.9, 2.68, 0, BZL, 8),
      bl(0.16, 0.9, 2.86, 0, 0xff8a2a), bl(0.1, 0.9, 3.04, 0, 0xffd24a, 1.4),
      bx(0.2, 0.1, 0.2, 0, 1.7, 0, BZ), bx(0.4, 0.42, 0.42, 0, 1.94, 0, BZ), bx(0.3, 0.06, 0.03, 0, 1.98, 0.215, 0xffe9a0),
      cy(0.27, 0.27, 0.08, 0, 2.14, 0, BZL, 8),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * PI * 2; return cn(0.045, 0.44, Math.cos(a) * 0.34, 2.3, Math.sin(a) * 0.34, BZL, 4, 0.6 * Math.sin(a), -0.6 * Math.cos(a)); }),
      bx(0.32, 0.2, 0.36, -0.24, 0.6, 0, VERD), bx(0.3, 0.14, 0.52, 0.3, 1.64, 0, VERD), bx(0.24, 0.2, 0.26, -0.58, 1.5, 0, VERD),
    ], 6.6);
  },
};

// Brawlbox looks: Kingdom. A custom model per unit id, built from the helpers in ../parts.
// A unit without an entry here falls back to the generic body named in its roster row.
import * as THREE from 'three';
import { box, cyl, cone, ball, team, place, T, SKIN, WOOD, DARKWOOD, STEEL, IRON, LEATHER, GOLD, BLACK, type ModelSet, type Part } from '../parts';

// ---- helpers. A part whose colour is T is drawn in the team colour.
const tm = (p: Part): Part => (p.color === T ? team(p) : p);
const bx: typeof box = (...a) => tm(box(...a));
const cy: typeof cyl = (...a) => tm(cyl(...a));
const cn: typeof cone = (...a) => tm(cone(...a));
const bl: typeof ball = (...a) => tm(ball(...a));
const mv = (ps: Part[], x: number, y: number, z: number): Part[] => { for (const p of ps) p.geo.translate(x, y, z); return ps; };
const sc = (ps: Part[], s: number): Part[] => { for (const p of ps) p.geo.scale(s, s, s); return ps; };
const PI = Math.PI;
const CREAM = 0xe8dcc0, STRAW = 0xd8c070, MAIL = 0x8c9095, PLATE = 0xc4c8ce, BRASS = 0xc9a24a, STONE = 0x9a927f, IVORY = 0xe8d9a0, WHITE = 0xf2f2f2;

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
const roundShield = (r: number, x: number, y: number, z: number, rim = WOOD): Part[] => [disc(r + 0.06, x, y - 0.02, z - 0.05, rim), disc(r, x, y, z, T), bl(r * 0.28, x, y + 0.03, z + 0.07, IRON)];
/** A bow held upright, belly forwards, with its string. */
function bow(r: number, x: number, y: number, z: number, c = DARKWOOD): Part[] {
  const g = new THREE.TorusGeometry(r, 0.05, 4, 8, PI); g.rotateZ(-PI / 2); g.rotateY(-PI / 2); g.translate(x, y, z);
  return [{ geo: g, color: c }, bx(0.025, r * 2, 0.025, x, y, z, CREAM)];
}
function nag(c: number, mane = BLACK): Part[] {
  return [
    bx(0.64, 0.66, 1.6, 0, 1.02, 0, c), bx(0.36, 0.84, 0.44, 0, 1.56, 0.88, c, 0.5), bx(0.32, 0.36, 0.7, 0, 1.98, 1.28, c),
    ...[[-0.21, 0.6], [0.21, 0.6], [-0.21, -0.6], [0.21, -0.6]].map(([x, z]) => bx(0.17, 0.76, 0.19, x, 0.38, z, c)),
    bx(0.12, 0.62, 0.14, 0, 1.0, -0.9, mane, -0.4), bx(0.1, 0.74, 0.2, 0, 1.78, 0.68, mane, 0.5),
  ];
}
/** A man from the waist up in the saddle of a nag, with a thigh either side. Hands at y 1.52, head top 2.74. */
const riderOn = (o: Bod, legs = LEATHER): Part[] => [...mv(bod(o).slice(2), 0, 0.74, -0.05), bx(0.2, 0.52, 0.28, -0.4, 1.2, 0.02, legs), bx(0.2, 0.52, 0.28, 0.4, 1.2, 0.02, legs)];

export const MODELS: ModelSet = {
  // a huge straw hat, a hay bundle on the back and a pitchfork held high
  peasant: () => [
    ...bod({ legs: 0x6b5a3c, arms: 0xcbb994 }),
    cy(0.66, 0.7, 0.06, 0, 2.03, 0, STRAW, 8), cn(0.32, 0.34, 0, 2.22, 0, STRAW, 7),
    bx(0.6, 0.46, 0.32, 0, 1.2, -0.37, STRAW),
    pole(2.5, 0.54, 0.3, 0.25, 0.12, WOOD),
    bx(0.56, 0.06, 0.06, 0.54, 2.76, 0.55, IRON), ...[-0.25, 0, 0.25].map((dx) => bx(0.06, 0.46, 0.06, 0.54 + dx, 2.98, 0.57, IRON)),
  ],
  // an iron kettle hat with a wide brim, a round shield and a hatchet
  militia: () => [
    ...bod({ legs: 0x4a4038 }),
    cy(0.56, 0.6, 0.07, 0, 2.02, 0, IRON, 8), cy(0.22, 0.32, 0.22, 0, 2.15, 0, IRON, 8),
    ...roundShield(0.55, -0.52, 1.1, 0.4),
    pole(1.1, 0.52, 0.8, 0.2, 0.5, WOOD), bx(0.08, 0.38, 0.44, 0.52, 1.72, 0.86, STEEL, 0.5),
  ],
  // a tall spear with a pennant, a kite shield and a pointed helm
  spearman: () => [
    ...bod({ legs: 0x5a554c }),
    cy(0.3, 0.3, 0.14, 0, 2.0, 0, STEEL, 8), cn(0.3, 0.42, 0, 2.28, 0, STEEL, 8), bx(0.08, 0.3, 0.06, 0, 1.82, 0.25, STEEL),
    bx(0.64, 0.9, 0.08, -0.46, 1.25, 0.36, T, -0.25), bx(0.38, 0.56, 0.08, -0.46, 0.57, 0.53, T, -0.25), bx(0.14, 1.36, 0.09, -0.46, 1.03, 0.42, CREAM, -0.25),
    pole(3.7, 0.54, 0.1, 0.22, 0.05), cn(0.1, 0.46, 0.54, 4.0, 0.42, STEEL, 4, 0.05), bx(0.04, 0.36, 0.75, 0.54, 3.45, 0.0, T),
  ],
  // a big cross shield, a flat-topped helm and a sword held up
  swordsman: () => [
    ...bod({ legs: MAIL, arms: MAIL, hands: IRON }),
    bx(0.52, 0.5, 0.52, 0, 1.8, 0, STEEL), bx(0.4, 0.07, 0.04, 0, 1.84, 0.27, BLACK), bx(0.58, 0.08, 0.58, 0, 2.07, 0, IRON),
    bx(0.8, 0.36, 0.5, 0, 0.74, 0, T),
    bx(0.88, 1.04, 0.09, -0.34, 1.12, 0.42, T, -0.3), bx(0.16, 1.04, 0.1, -0.34, 1.122, 0.426, CREAM, -0.3), bx(0.88, 0.16, 0.1, -0.34, 1.27, 0.382, CREAM, -0.3),
    bx(0.11, 1.4, 0.05, 0.54, 1.8, 0.2, STEEL), bx(0.42, 0.08, 0.1, 0.54, 1.08, 0.2, BRASS),
  ],
  // a pointed hood, a bow drawn in front and a quiver on the back
  archer: () => [
    ...bod({ legs: 0x4f5a3a, arms: 0x6b5a3c }),
    bx(0.54, 0.36, 0.56, 0, 1.92, -0.03, T), cn(0.22, 0.6, 0, 2.02, -0.4, T, 4, -1.0),
    ...bow(0.75, -0.5, 1.2, 0.5), bx(0.04, 0.04, 1.0, -0.5, 1.2, 0.45, WOOD),
    bx(0.22, 0.7, 0.22, 0.18, 1.35, -0.34, LEATHER, 0, 0.3), bx(0.26, 0.16, 0.26, 0.07, 1.74, -0.34, CREAM, 0, 0.3),
  ],
  // a great pavise shield carried on the back, a skullcap and a heavy crossbow
  crossbow: () => [
    ...bod({ legs: 0x3a3a44 }),
    bl(0.3, 0, 1.98, 0, STEEL, 0.6), cy(0.34, 0.34, 0.05, 0, 1.93, 0, STEEL, 8),
    bx(1.0, 1.9, 0.1, 0, 1.3, -0.38, T, 0.1), bx(0.2, 1.9, 0.12, 0, 1.3, -0.385, CREAM, 0.1), bx(1.04, 0.1, 0.14, 0, 2.25, -0.29, IRON, 0.1),
    bx(0.12, 0.12, 1.1, 0.3, 1.15, 0.55, DARKWOOD), bx(1.1, 0.07, 0.1, 0.3, 1.2, 1.0, IRON), bx(0.04, 0.04, 0.7, 0.3, 1.24, 0.75, STEEL),
  ],
  // a bow taller than the man, a feathered cap and a sharpened stake planted in front
  longbow: () => [
    ...bod({ legs: 0x5a4a32, arms: CREAM }),
    bx(0.56, 0.16, 0.56, 0, 2.06, 0, T), bx(0.5, 0.05, 0.3, 0, 2.0, 0.36, T), bx(0.06, 0.8, 0.2, 0.2, 2.5, -0.15, WHITE, -0.35),
    ...bow(1.15, -0.52, 1.25, 0.45),
    cy(0.03, 0.09, 1.7, 0.2, 0.7, 1.23, WOOD, 5, 0.6),
    bx(0.2, 0.6, 0.2, 0.5, 0.75, -0.24, LEATHER, -0.3), bx(0.24, 0.14, 0.24, 0.5, 1.08, -0.34, CREAM, -0.3),
  ],
  // a 3.6 m halberd, a crested morion, a breastplate and puffed team sleeves
  halberd: () => sc([
    ...bod({ legs: CREAM, top: PLATE, arms: T, hands: LEATHER }),
    bl(0.25, -0.5, 1.42, 0, T), bl(0.25, 0.5, 1.42, 0, T),
    bx(0.84, 0.34, 0.52, 0, 0.74, 0, T),
    bl(0.3, 0, 2.0, 0, STEEL, 0.75), bx(0.5, 0.05, 0.9, 0, 1.96, 0, STEEL), bx(0.06, 0.26, 0.6, 0, 2.2, 0, STEEL), cn(0.1, 0.5, 0, 2.4, -0.32, T, 4, -0.5),
    pole(3.6, 0.54, 0.05, 0.1, 0.18),
    bx(0.07, 0.75, 0.6, 0.54, 3.1, 0.95, STEEL, 0.18), cn(0.09, 0.6, 0.54, 3.85, 0.8, STEEL, 4, 0.18), bx(0.07, 0.16, 0.4, 0.54, 3.15, 0.36, STEEL, 0.18),
  ], 1.1),
  // full plate, a great helm with a tall plume, a surcoat, a cape and a two-handed sword
  knight: () => sc([
    ...bod({ legs: PLATE, top: PLATE, arms: PLATE, hands: IRON }),
    bx(0.5, 1.05, 0.5, 0, 0.98, 0, T), bx(0.12, 0.5, 0.51, 0, 1.2, 0, CREAM), bx(0.36, 0.12, 0.51, 0, 1.3, 0, CREAM),
    bl(0.22, -0.5, 1.5, 0, PLATE), bl(0.22, 0.5, 1.5, 0, PLATE),
    cy(0.31, 0.31, 0.56, 0, 1.8, 0, STEEL, 8), bx(0.4, 0.06, 0.06, 0, 1.84, 0.29, BLACK),
    cn(0.16, 0.8, 0, 2.5, -0.12, T, 5, -0.25),
    bx(0.9, 1.4, 0.08, 0, 0.9, -0.36, T, 0.2),
    bx(0.14, 1.7, 0.05, 0.3, 1.95, 0.42, STEEL), bx(0.56, 0.09, 0.1, 0.3, 1.08, 0.42, BRASS), bx(0.08, 0.3, 0.08, 0.3, 0.9, 0.42, LEATHER),
  ], 1.25),
  // a chestnut horse, an unarmoured rider in a floppy feathered cap, a sabre and a streaming scarf
  cavalry: () => [
    ...nag(0x9a6234, 0x3a2414), bx(0.14, 0.3, 0.05, 0, 2.0, 1.64, CREAM),
    bx(0.72, 0.1, 1.0, 0, 1.38, -0.1, T), bx(0.5, 0.26, 0.3, 0, 1.5, -0.64, 0xb8a27a),
    ...riderOn({}, 0x6b5a3c),
    bx(0.56, 0.16, 0.6, 0, 2.8, -0.05, T), bx(0.06, 0.6, 0.2, -0.2, 3.15, -0.2, WHITE, -0.4),
    bx(0.24, 0.08, 0.9, 0, 2.3, -0.72, T, 0.15),
    bx(0.07, 1.2, 0.12, 0.54, 2.1, 0.45, STEEL, 0.7), bx(0.2, 0.08, 0.2, 0.54, 1.62, 0.05, BRASS),
  ],
  // a horse draped in a team caparison, a plate rider, a 4.8 m lance with a pennant
  lancer: () => [
    ...nag(0x4a3a2c, BLACK),
    bx(0.76, 0.86, 1.7, 0, 0.98, 0, T), bx(0.78, 0.12, 1.72, 0, 0.56, 0, CREAM), bx(0.42, 0.86, 0.48, 0, 1.54, 0.87, T, 0.5),
    bx(0.36, 0.2, 0.74, 0, 2.14, 1.28, STEEL),
    ...riderOn({ top: PLATE, arms: PLATE, hands: IRON }, PLATE),
    bx(0.5, 0.7, 0.5, 0, 1.8, -0.05, T),
    cy(0.3, 0.3, 0.54, 0, 2.54, -0.05, STEEL, 8), bx(0.38, 0.06, 0.06, 0, 2.58, 0.24, BLACK), cn(0.14, 0.7, 0, 3.15, -0.15, T, 5, -0.3),
    cy(0.05, 0.07, 4.8, 0.58, 1.75, 1.6, CREAM, 5, PI / 2 - 0.06), cn(0.09, 0.4, 0.58, 1.9, 4.2, STEEL, 4, PI / 2 - 0.06), cn(0.2, 0.4, 0.58, 1.66, 0.1, IRON, 6, PI / 2 - 0.06),
    bx(0.04, 0.4, 0.9, 0.58, 2.12, 3.3, T),
    bx(0.1, 0.9, 0.6, -0.62, 1.75, 0.1, T, 0, 0.15),
  ],
  // a pale grey horse, a fur-hatted rider with a drawn bow and a quiver on the flank
  horsearcher: () => [
    ...nag(0xd4ccbc, 0x4a4038),
    bx(0.7, 0.1, 0.9, 0, 1.38, -0.1, T), bx(0.16, 0.3, 0.16, 0, 0.72, -1.02, T),
    bx(0.2, 0.7, 0.2, 0.42, 1.3, -0.6, LEATHER, -0.3), bx(0.24, 0.14, 0.24, 0.42, 1.66, -0.72, CREAM, -0.3),
    ...riderOn({ arms: 0x6b5a3c }, 0x5a4a32),
    bx(0.58, 0.22, 0.58, 0, 2.78, -0.05, 0x5a3a20), bx(0.4, 0.14, 0.4, 0, 2.94, -0.05, T),
    ...bow(0.8, -0.56, 2.0, 0.4), bx(0.04, 0.04, 1.1, -0.56, 2.0, 0.3, WOOD),
  ],
  // a 2.9 m knight in ivory armour: winged helm, halo, tower shield with a sun and a great warhammer
  paladin: () => sc([
    ...bod({ legs: IVORY, top: IVORY, arms: IVORY, hands: 0xb8a878 }),
    bx(0.46, 1.1, 0.5, 0, 0.95, 0, T), disc(0.15, 0, 1.25, 0.26, 0xffe9a0, 0, 0.05),
    bl(0.28, -0.52, 1.5, 0, IVORY), bl(0.28, 0.52, 1.5, 0, IVORY),
    bx(1.0, 1.5, 0.08, 0, 0.88, -0.38, T, 0.2),
    bx(0.5, 0.5, 0.5, 0, 1.8, 0, IVORY), bx(0.36, 0.07, 0.04, 0, 1.84, 0.26, BLACK),
    bx(0.06, 0.56, 0.32, -0.32, 2.15, -0.05, WHITE, -0.3, 0.4), bx(0.06, 0.56, 0.32, 0.32, 2.15, -0.05, WHITE, -0.3, -0.4),
    { geo: place(new THREE.TorusGeometry(0.42, 0.06, 4, 10), 0, 2.58, 0, PI / 2), color: 0xffe9a0 },
    pole(2.2, 0.56, 0.5, 0.15, 0.1, DARKWOOD, 0.05), bx(0.5, 0.44, 0.84, 0.56, 2.6, 0.38, IRON), bx(0.54, 0.48, 0.16, 0.56, 2.6, 0.7, 0xd9c070), bx(0.54, 0.48, 0.16, 0.56, 2.6, 0.06, 0xd9c070),
    bx(0.82, 1.3, 0.1, -0.44, 1.05, 0.42, T, -0.2), bx(0.86, 0.1, 0.11, -0.44, 1.68, 0.3, IVORY, -0.2), bx(0.86, 0.1, 0.11, -0.44, 0.42, 0.55, IVORY, -0.2), disc(0.24, -0.44, 1.1, 0.47, 0xffe9a0, 0.2, 0.06),
  ], 1.5),
  // 3.4 m tall: purple robe, ermine collar, a great crown, a huge sword and a team cape with a long train
  king: () => sc([
    ...bod({ robe: 0x5a2a7a, top: 0x5a2a7a, arms: 0x5a2a7a }),
    bx(0.3, 1.5, 0.52, 0, 0.8, 0, T),
    bx(1.2, 0.22, 0.62, 0, 1.5, 0, CREAM), ...[-0.4, 0, 0.4].map((x) => bx(0.07, 0.09, 0.03, x, 1.5, 0.32, BLACK)),
    bx(1.2, 1.5, 0.1, 0, 0.82, -0.42, T, 0.25), bx(1.3, 0.08, 1.3, 0, 0.06, -1.1, T), bx(1.36, 0.1, 0.22, 0, 0.07, -1.8, CREAM),
    bx(0.4, 0.3, 0.1, 0, 1.58, 0.22, 0xe8e4dc),
    cy(0.36, 0.3, 0.24, 0, 2.12, 0, GOLD, 8), ...[0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * PI * 2 + PI / 2; return cn(0.08, 0.28, Math.cos(a) * 0.3, 2.36, Math.sin(a) * 0.3, GOLD, 4); }), bl(0.09, 0, 2.13, 0.33, T),
    bx(0.16, 2.0, 0.06, 0.56, 1.95, 0.25, STEEL), bx(0.6, 0.1, 0.12, 0.56, 0.95, 0.25, GOLD), bl(0.09, 0.56, 0.7, 0.25, GOLD),
    bl(0.17, -0.5, 0.95, 0.25, GOLD), bx(0.05, 0.2, 0.05, -0.5, 1.2, 0.25, GOLD), bx(0.16, 0.05, 0.05, -0.5, 1.22, 0.25, GOLD),
  ], 1.8),
  // cream robes, a tonsure, a team scapular and a tall cross-staff with a glowing light
  monk: () => [
    ...bod({ robe: 0xd9c8a0, top: 0xd9c8a0, arms: 0xd9c8a0 }),
    bx(0.4, 1.44, 0.54, 0, 0.8, 0, T), bx(0.86, 0.16, 0.56, 0, 1.52, 0, T), bx(0.5, 0.3, 0.2, 0, 1.6, -0.32, T),
    bx(0.5, 0.12, 0.5, 0, 1.86, 0, 0x5a3a20),
    pole(2.9, 0.54, 0, 0.2, 0, WOOD, 0.05), bx(0.84, 0.09, 0.09, 0.54, 2.4, 0.2, WOOD), bl(0.2, 0.54, 2.4, 0.2, 0xfff2a0),
  ],
  // (Berserkers) bare-chested, a fur mantle, a tall team mohawk and an axe flung out in each hand
  bannerman: () => sc([
    ...bod({ legs: T, top: 0xd99a7a, arms: 0xd99a7a, skin: 0xd99a7a }),
    bx(0.8, 0.3, 0.5, 0, 0.76, 0, 0x4a3520), bx(0.76, 0.14, 0.46, 0, 1.3, 0, T),
    bx(1.0, 0.22, 0.6, 0, 1.52, -0.04, 0x4a3520), bx(0.4, 0.34, 0.12, 0, 1.58, 0.24, 0xb5622a),
    bx(0.14, 0.46, 0.6, 0, 2.2, 0, T),
    cy(0.045, 0.045, 1.2, 0.77, 1.31, 0.1, WOOD, 4, 0, -0.5), bx(0.56, 0.44, 0.07, 1.02, 1.72, 0.1, STEEL, 0, -0.5),
    cy(0.045, 0.045, 1.2, -0.77, 1.31, 0.1, WOOD, 4, 0, 0.5), bx(0.56, 0.44, 0.07, -1.02, 1.72, 0.1, STEEL, 0, 0.5),
  ], 1.1),
  // a 6 m pike sloped forwards, a brimmed morion and a breastplate
  pikeman: () => [
    ...bod({ legs: 0x55585c }),
    bx(0.78, 0.44, 0.06, 0, 1.25, 0.23, PLATE),
    cy(0.46, 0.46, 0.05, 0, 1.98, 0, STEEL, 8), bl(0.27, 0, 2.02, 0, STEEL, 0.9), bx(0.05, 0.14, 0.5, 0, 2.27, 0, STEEL),
    pole(6.2, 0.54, 0.2, -0.3, 0.5), cn(0.09, 0.5, 0.54, 5.75, 2.73, STEEL, 4, 0.5), bx(0.04, 0.36, 0.7, 0.54, 4.6, 2.2, T),
  ],
  // motley, a two-horned belled hat, and a ring of juggled balls and bombs overhead
  courtjester: () => [
    bx(0.26, 0.72, 0.28, -0.16, 0.36, 0, T), bx(0.26, 0.72, 0.28, 0.16, 0.36, 0, 0x7a3a9a),
    ...bod({ arms: CREAM }).slice(2), bx(0.38, 0.82, 0.46, 0.19, 1.12, 0, 0x7a3a9a),
    cy(0.52, 0.36, 0.12, 0, 1.56, 0, CREAM, 8),
    bx(0.5, 0.16, 0.5, 0, 2.06, 0, 0x7a3a9a), cn(0.17, 0.9, -0.4, 2.32, 0, T, 5, 0, 0.9), cn(0.17, 0.9, 0.4, 2.32, 0, 0x7a3a9a, 5, 0, -0.9),
    bl(0.1, -0.76, 2.6, 0, 0xf2d24a), bl(0.1, 0.76, 2.6, 0, 0xf2d24a),
    bl(0.15, -0.55, 2.95, 0.3, BLACK), bl(0.15, 0, 3.4, 0.3, T), bl(0.15, 0.55, 2.95, 0.3, 0xf08a2a),
    bl(0.17, 0.5, 0.98, 0.22, BLACK), cy(0.03, 0.03, 0.2, 0.5, 1.2, 0.22, 0xf2902a, 4),
    cn(0.1, 0.34, -0.16, 0.1, 0.3, T, 4, PI / 2 - 0.5), cn(0.1, 0.34, 0.16, 0.1, 0.3, 0x7a3a9a, 4, PI / 2 - 0.5),
  ],
  // an armoured bearer under an 8 m pole: a great hanging banner with a cross, and a long streaming pennant
  royalstandard: () => [
    ...sc([
      ...bod({ legs: PLATE, top: PLATE, arms: PLATE, hands: IRON }),
      bx(0.5, 1.05, 0.5, 0, 0.98, 0, T), bx(0.9, 1.4, 0.08, 0, 0.9, -0.36, T, 0.2),
      cy(0.31, 0.31, 0.56, 0, 1.8, 0, STEEL, 8), bx(0.4, 0.06, 0.06, 0, 1.84, 0.29, BLACK), cn(0.14, 0.6, 0, 2.4, -0.1, T, 5, -0.25),
    ], 1.3),
    pole(8, 0, 0, 0.5, 0, DARKWOOD, 0.07), bl(0.2, 0, 8.15, 0.5, GOLD), bx(2.9, 0.12, 0.12, 0, 7.6, 0.5, DARKWOOD),
    bx(2.6, 3.6, 0.08, 0, 5.75, 0.5, T), ...[-0.95, 0, 0.95].map((x) => bx(0.7, 0.7, 0.08, x, 3.62, 0.5, T)),
    bx(0.5, 3.0, 0.11, 0, 5.75, 0.5, CREAM), bx(2.0, 0.5, 0.11, 0, 6.3, 0.5, CREAM),
    bx(0.06, 0.9, 3.2, 0, 7.1, -1.2, T), bx(0.07, 0.3, 3.2, 0, 7.1, -1.2, CREAM),
  ],
  // a lion-bodied eagle with a 7 m wingspan and team wingtips, carrying a lancer
  griffonknight: () => {
    const TAWNY = 0xc49a4a, FEATH = 0xf2efe6, BEAK = 0xf2a531;
    const p: Part[] = [
      bx(0.9, 0.8, 2.0, 0, 0.5, -0.2, TAWNY), bx(0.96, 0.9, 0.8, 0, 0.6, 0.9, FEATH),
      bx(0.5, 0.9, 0.5, 0, 1.25, 1.3, FEATH, 0.4), bx(0.5, 0.5, 0.7, 0, 1.75, 1.65, FEATH), cn(0.2, 0.6, 0, 1.62, 2.2, BEAK, 4, PI / 2 + 0.4),
      bx(0.52, 0.1, 0.1, 0, 1.85, 1.8, BLACK),
      bx(0.14, 0.14, 1.3, 0, 0.6, -1.8, TAWNY, 0.2), bl(0.22, 0, 0.75, -2.45, 0x6a4a2c),
      bx(0.96, 0.12, 0.8, 0, 0.95, -0.2, T),
      ...mv(bod({ top: PLATE, arms: PLATE, hands: IRON }).slice(2), 0, 0.3, -0.2),
      bx(0.5, 0.7, 0.5, 0, 1.4, -0.2, T), cy(0.3, 0.3, 0.5, 0, 2.08, -0.2, STEEL, 8), cn(0.13, 0.6, 0, 2.65, -0.3, T, 5, -0.3),
      cy(0.05, 0.06, 3.6, 0.58, 1.0, 1.2, CREAM, 5, PI / 2 + 0.15), cn(0.09, 0.4, 0.58, 0.7, 3.15, STEEL, 4, PI / 2 + 0.15), bx(0.04, 0.36, 0.7, 0.58, 1.05, 2.3, T),
    ];
    for (const s of [-1, 1]) p.push(
      bx(1.7, 0.1, 1.3, s * 1.26, 1.15, 0.1, 0xa87c34, 0, s * 0.3), bx(1.8, 0.1, 1.1, s * 2.97, 1.49, 0.05, T, 0, s * 0.1),
      ...[0, 1, 2].map((i) => bx(0.5, 0.06, 0.8, s * (2.3 + i * 0.6), 1.4 + i * 0.05, -0.75, T)),
      bx(0.2, 0.7, 0.2, s * 0.3, -0.1, 0.8, BEAK, 0.3), bx(0.26, 0.7, 0.3, s * 0.32, -0.1, -0.9, TAWNY, -0.3),
      cn(0.08, 0.3, s * 0.2, 2.1, 1.45, FEATH, 4, -0.4),
    );
    return p;
  },
  // a 10 m wooden tower on wheels: hide-covered storeys, a raised drawbridge, archers and a flag on top
  belfry: () => {
    const p: Part[] = [
      bx(3.8, 3.2, 3.8, 0, 2.4, 0, WOOD), bx(3.4, 3.0, 3.4, 0, 5.5, 0, WOOD), bx(3.0, 2.6, 3.0, 0, 8.3, 0, WOOD),
      bx(4.0, 0.3, 4.0, 0, 4.0, 0, DARKWOOD), bx(3.6, 0.3, 3.6, 0, 7.0, 0, DARKWOOD), bx(3.4, 0.3, 3.4, 0, 9.6, 0, DARKWOOD),
      bx(3.0, 2.4, 0.1, 0, 2.5, 1.93, T), bx(2.6, 2.2, 0.1, 0, 5.5, 1.73, T), bx(2.2, 1.8, 0.1, 0, 8.2, 1.53, T),
      bx(2.4, 2.6, 0.14, 0, 10.6, 1.95, DARKWOOD, 0.3), bx(1.6, 2.0, 0.16, 0, 10.6, 1.97, T, 0.3),
      pole(3.6, -1.2, 9.75, -1.2, 0, DARKWOOD, 0.08), bx(0.06, 1.2, 2.2, -1.2, 12.7, -2.3, T),
      bx(0.12, 9.4, 0.12, -0.5, 4.8, -2.3, DARKWOOD, 0.1), bx(0.12, 9.4, 0.12, 0.5, 4.8, -2.3, DARKWOOD, 0.1),
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => bx(1.0, 0.1, 0.1, 0, 1 + i * 1.3, -2.68 + i * 0.13, DARKWOOD)),
    ];
    for (const s of [-1, 1]) {
      for (const z of [-1.4, 1.4]) p.push(cy(0.8, 0.8, 0.3, s * 2.1, 0.8, z, DARKWOOD, 10, 0, PI / 2), cy(0.2, 0.2, 0.36, s * 2.1, 0.8, z, IRON, 6, 0, PI / 2));
      p.push(bx(0.1, 2.4, 3.0, s * 1.93, 2.5, 0, T), bx(0.1, 2.2, 2.6, s * 1.73, 5.5, 0, T), bx(0.1, 1.8, 2.2, s * 1.53, 8.2, 0, T));
      for (const i of [-1, 0, 1]) p.push(bx(0.25, 0.7, 0.6, s * 1.55, 10.1, i * 1.1, WOOD));
      p.push(...mv([...bod({}), ...bow(0.7, -0.5, 1.2, 0.5)], s * 0.7, 9.75, 0.2));
    }
    for (const i of [-1, 0, 1]) p.push(bx(0.6, 0.7, 0.25, i * 1.2, 10.1, -1.55, WOOD));
    return p;
  },
  // a 10 m walking castle: tower legs, a gatehouse for hips, a keep for a chest and turrets with team roofs for shoulders
  castlegolem: () => {
    const S = STONE, D = 0x7d776a, L = 0xb0a894;
    const p: Part[] = [
      bx(3.6, 1.3, 2.2, 0, 3.9, 0, D), bx(1.2, 1.0, 0.1, 0, 3.8, 1.12, BLACK), ...[-0.35, 0, 0.35].map((x) => bx(0.08, 1.0, 0.12, x, 3.8, 1.14, IRON)),
      bx(3.4, 3.2, 2.4, 0, 6.1, 0, S),
      bx(0.9, 2.2, 0.1, -0.95, 6.2, 1.23, T), bx(0.9, 2.2, 0.1, 0.95, 6.2, 1.23, T), bx(0.4, 0.4, 0.12, -0.95, 6.7, 1.24, CREAM), bx(0.4, 0.4, 0.12, 0.95, 6.7, 1.24, CREAM),
      bx(0.16, 0.8, 0.1, 0, 6.4, 1.22, BLACK), bx(2.8, 2.6, 0.1, 0, 6.2, -1.23, T),
      cy(0.85, 0.85, 1.4, 0, 8.5, 0.1, S, 8), bx(0.24, 0.24, 0.1, -0.3, 8.6, 0.9, 0x9fe8ff), bx(0.24, 0.24, 0.1, 0.3, 8.6, 0.9, 0x9fe8ff),
      ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * PI * 2; return bx(0.36, 0.4, 0.36, Math.cos(a) * 0.72, 9.4, 0.1 + Math.sin(a) * 0.72, L); }),
      pole(2.4, 0, 9.2, 0.1, 0, DARKWOOD, 0.07), bx(0.06, 0.9, 1.6, 0, 11.1, -0.75, T),
    ];
    for (const i of [-1.5, -0.5, 0.5, 1.5]) p.push(bx(0.5, 0.5, 0.4, i * 0.8, 7.95, 1.0, L), bx(0.5, 0.5, 0.4, i * 0.8, 7.95, -1.0, L));
    for (const s of [-1, 1]) p.push(
      bx(1.4, 3.4, 1.5, s * 0.95, 1.7, 0, S), bx(1.7, 0.6, 1.9, s * 0.95, 0.3, 0.15, D), bx(1.6, 0.3, 1.7, s * 0.95, 2.6, 0, D),
      cy(0.85, 0.85, 1.8, s * 1.95, 7.3, 0, S, 8), cy(1.0, 1.0, 0.3, s * 1.95, 8.2, 0, D, 8), cn(1.0, 1.6, s * 1.95, 9.15, 0, T, 8),
      bx(0.8, 2.2, 0.9, s * 2.2, 5.3, 0.1, D), bx(1.0, 2.0, 1.1, s * 2.25, 3.5, 0.4, S), bx(1.3, 1.2, 1.4, s * 2.25, 2.0, 0.5, L), bx(1.1, 0.3, 1.2, s * 2.25, 4.3, 0.4, T),
    );
    return p;
  },
};

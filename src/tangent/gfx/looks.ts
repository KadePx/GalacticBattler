// Colours and materials. One set for each round.
import * as THREE from 'three';

/** What a ball can be made of. */
export const STUFF = { paint: 0, glaze: 1, marble: 2, wood: 3, terrazzo: 4, metal: 5, felt: 6, pearl: 7, stone: 8, glass: 9, wax: 10 } as const;
export type Stuff = keyof typeof STUFF;
/** What; main colour; second colour (veins, rings, chips, the twist in glass); how blurred its reflections are; how fine its pattern is; how much of a twist. */
export type Mat = [is: Stuff, a: string, b: string, rough: number, size?: number, twist?: number];
export interface Look {
  name: string; wall: string; floor: string; column: string; bowl: string; bowl2: string; fleck: string;
  sun: string; sunK: number; dusk: string; sky: string; skyK: number; ambK: number; lamp: string;
  /** Two for each of the five kinds: the usual one and a rarer one. Balls that touch are never of the same kind. The first kind is only seen deep inside. */
  balls: Mat[];
  /** The note it all sounds in, in semitones from the first round's. */ key: number;
}

export const LOOKS: Look[] = [
  { name: 'viridian', wall: '#3f7f70', floor: '#4d8f7e', column: '#3f7f70', bowl: '#efe4d2', bowl2: '#cdbb9f', fleck: '#6d6152', sun: '#ffe6c2', sunK: 3.6, dusk: '#ffb07a', sky: '#d6e6ff', skyK: 3.2, ambK: 1.6, lamp: '#ffb873', key: 0,
    balls: [['stone', '#2f5a50', '#a9c2a9', 0.4], ['pearl', '#f3e6d8', '#e9cfc4', 0.14], ['glaze', '#e8642c', '#b8431a', 0.05], ['metal', '#f0c06a', '#c98a35', 0.12], ['marble', '#f1ebe2', '#6f7f7a', 0.1], ['terrazzo', '#efe3d2', '#c8543a', 0.22], ['paint', '#f0aca2', '#e2938b', 0.85], ['wood', '#b47a48', '#6b3d20', 0.3], ['glaze', '#1f6680', '#123e55', 0.05], ['glass', '#6fcfd4', '#fff4e4', 0.02, 1, 1]] },
  { name: 'coral', wall: '#c9705c', floor: '#d08468', column: '#c9705c', bowl: '#28386a', bowl2: '#18234a', fleck: '#dfe4ea', sun: '#ffeccf', sunK: 3.5, dusk: '#ffb184', sky: '#dfe9ff', skyK: 3, ambK: 1.35, lamp: '#ffd9a6', key: 5,
    balls: [['stone', '#7a3b34', '#e9b8a4', 0.4], ['wax', '#f6d9c4', '#efc0a8', 0.3], ['wax', '#a9dcc3', '#7fc4a8', 0.28], ['metal', '#f2a98a', '#c9694a', 0.1], ['terrazzo', '#f4ebdf', '#2c4c8c', 0.2], ['pearl', '#f7efe6', '#efd9d2', 0.12], ['marble', '#23262e', '#d8c7a8', 0.08], ['glaze', '#2447a8', '#16296b', 0.05], ['paint', '#f3c9a8', '#e8b18c', 0.85], ['glass', '#ff9c6b', '#fff2dd', 0.02, 1, 1]] },
  { name: 'ultramarine', wall: '#3b4f9e', floor: '#4a5fb0', column: '#3b4f9e', bowl: '#f3ddd2', bowl2: '#dcb7a8', fleck: '#8f6a62', sun: '#ffe2c4', sunK: 3.8, dusk: '#ffa98a', sky: '#dcd9ff', skyK: 3.2, ambK: 1.6, lamp: '#ffc27d', key: -3,
    balls: [['stone', '#33407c', '#b9c0ea', 0.4], ['pearl', '#eef0ff', '#dfd6f2', 0.12], ['metal', '#f6cf86', '#d79b45', 0.1], ['wax', '#ffc67d', '#f7a552', 0.25], ['pearl', '#f6eef2', '#e6dcee', 0.1], ['marble', '#f4eef0', '#8b7fa0', 0.1], ['glaze', '#f0705a', '#c84638', 0.05], ['felt', '#f29a86', '#dd7a68', 0.9], ['glaze', '#1b2560', '#0f1540', 0.04], ['glass', '#a9b8ff', '#ffffff', 0.02, 1, 1]] },
  { name: 'saffron', wall: '#cf9437', floor: '#d9a24a', column: '#cf9437', bowl: '#f4efe6', bowl2: '#ddd2c0', fleck: '#9a8f86', sun: '#fff0d6', sunK: 3.3, dusk: '#ffb684', sky: '#e4ecff', skyK: 3, ambK: 1.25, lamp: '#ffe0ad', key: 2,
    balls: [['stone', '#7d5520', '#f0d49a', 0.4], ['paint', '#f6e6c6', '#ecd3a4', 0.85], ['paint', '#b8a2e0', '#a088d0', 0.85], ['glass', '#8f7be8', '#ffe9c9', 0.02, 1, 1], ['metal', '#e9ecf2', '#aeb6c6', 0.07], ['marble', '#e9e7ea', '#5b5a68', 0.09], ['glaze', '#c42a35', '#8c1622', 0.04], ['wood', '#8a5432', '#4a2816', 0.28], ['terrazzo', '#f6f1ea', '#5a3f9a', 0.2], ['glaze', '#1d4a52', '#0f2d36', 0.05]] },
  { name: 'lilac', wall: '#9f8cc4', floor: '#ad9bd0', column: '#9f8cc4', bowl: '#2b2832', bowl2: '#1a1820', fleck: '#efe6da', sun: '#fff0d8', sunK: 3.2, dusk: '#ffb595', sky: '#e6e6ff', skyK: 3, ambK: 1.2, lamp: '#ffdba0', key: 7,
    balls: [['stone', '#54467a', '#d8cdf0', 0.4], ['wax', '#f2ecfa', '#dccff0', 0.28], ['glaze', '#f5c431', '#d99a14', 0.05], ['metal', '#f7d489', '#dba545', 0.09], ['pearl', '#fbf6ee', '#efe2ea', 0.1], ['terrazzo', '#f3ede2', '#3d8f7c', 0.2], ['wax', '#8fdcc0', '#5fc3a2', 0.26], ['glass', '#5fd6a8', '#fff6e0', 0.02, 1, 1], ['felt', '#ef7a4c', '#d65c32', 0.9], ['marble', '#2a2a33', '#e8dcc6', 0.08]] },
];

export const linear = (h: string) => { const c = new THREE.Color().setStyle(h, THREE.SRGBColorSpace); return new THREE.Vector3(c.r, c.g, c.b); };
/** The materials as the shaders take them: three rows each. */
export const pack = (l: Look) => l.balls.flatMap(([is, a, b, rough, size = 1, twist = 0]) => { const p = linear(a), q = linear(b); return [new THREE.Vector4(p.x, p.y, p.z, STUFF[is]), new THREE.Vector4(q.x, q.y, q.z, rough), new THREE.Vector4(size, twist, 0, 0)]; });

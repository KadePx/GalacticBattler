// Everything the shaders share: maps of the land, the light, the camera and the time.
import * as THREE from 'three';
import { wx, wz } from '../paper';
import type { Town } from '../types';

const u = <T>(value: T): { value: T } => ({ value }), tex = () => u<THREE.Texture | null>(null), V3 = () => u(new THREE.Vector3()), V4 = (x = 0, y = 0, z = 0, w = 0) => u(new THREE.Vector4(x, y, z, w));
/** How many towns a land may have. The shaders are built before the land is there, so they are made for this many;
    with more of them the towns would need more room than the simplest phones promise a shader. */
export const TOWNS = 36;
export function makeUniforms() {
  return {
    // the height field; wide shadows and sky light on it; lamplight; paving; which blocks stand; water; climates and which one is meant; paper; noise
    uF: tex(), uMac: tex(), uLamp: tex(), uAux: tex(), uBl: tex(), uWet: tex(), uB0: tex(), uB1: tex(), uI0: tex(), uI1: tex(), uP: tex(), uNz: tex(),
    // towns: where and how turned; how their streets bend, on which sheet, and how many sheets above and below they may climb
    uTA: u(Array.from({ length: TOWNS }, () => new THREE.Vector4(1e5, 1e5, 1, 0))), uTB: u(Array.from({ length: TOWNS }, () => new THREE.Vector4())), uRose: V3(),
    // and how far their blocks and their paving have come, each from 0 to 1
    uTC: u(Array.from({ length: TOWNS }, () => new THREE.Vector2())),
    // the highest level of the land, and the highest in every square of it
    uPeak: u(9), uTop: tex(),
    // how much of the smallest cuts is there: they come in softly once the land's full shader takes over
    uFine: u(1),
    // the sun's shadow map: its picture, its camera, and how soft and how biased it is
    uSh: tex(), uShM: u(new THREE.Matrix4()), uShK: V4(),
    // how much heights are stretched, seconds, the year things look like (0 is 1800, 1 is 1890), the moment that decides what is there yet, the opening, night, dusk
    uVy: u(1), uTime: u(0), uGrow: u(1), uNow: u(1), uOpen: u(1), uNight: u(0), uDusk: u(0),
    // roads: half their width, and from which size of a pixel on they fade and are gone
    uWay: u(new THREE.Vector3(0.17, 0.5, 0.3)), uFar: u(0), // how wide ways are from far away: half of it in pixels; 0 where they only matter close up
    // how soft shadows are, how close we are, how wide a pixel is
    uPen: u(0.3), uPx: u(1), uPxA: u(0.001), uCam: V3(), uVP: u(new THREE.Matrix4()), uIVP: u(new THREE.Matrix4()), uTurn: u(new THREE.Vector2(1, 0)), uStart: tex(),
    uSun: u(new THREE.Vector3(0, 1, 0)), uSunC: V3(), uSkyC: V3(), uGndC: V3(), uFogC: V3(), uFogK: V4(1e4, 1e4, 0, 2), uSky0: V3(), uSkyM: V3(), uSky1: V3(),
    // clouds: where, how big (below zero: mirrored), how turned; and how dark their shadows are
    uCl: u(Array.from({ length: 8 }, () => new THREE.Vector4(1e5, 1e5, 1, 0))), uClK: u(0),
    // climates: colour of the sheet, and which sheet lies on top where two meet
    uPal: u<THREE.Vector3[]>([]), uRank: u<number[]>([]),
  };
}
export type Uniforms = ReturnType<typeof makeUniforms>;
/** Tells the shaders where the towns are. */
export const setTown = (U: Uniforms, i: number, t: Town, climb = 0): void => { U.uTA.value[i].set(wx(t.cx), wz(t.cy), Math.cos(t.rot), Math.sin(t.rot)); U.uTB.value[i].set(t.k1, t.k2, t.level, climb); };
export const setTowns = (U: Uniforms, towns: Town[]): void => towns.forEach((t, i) => setTown(U, i, t));

// Day, dusk and night: where the sun or the moon stands and what colour everything takes, eased from one to the next.
import * as THREE from 'three';
import { linear } from '../colour';
import type { Uniforms } from './uniforms';

export type Time = 'day' | 'dusk' | 'night';
/** Colours with how strong they are. sun: where it stands; sky and floor: light from above and below; haze: far away; low, mid, high: the sheets of the sky; night, dusk: how much of each. */
export interface Look { sun: [number, number, number]; light: [string, number]; sky: [string, number]; floor: [string, number]; haze: [string, number]; low: string; mid: string; high: string; glow: number; night: number; dusk: number }
export const LOOKS: Record<Time, Look> = {
  day: { sun: [-0.7, 0.62, -0.4], light: ['#ffe4bd', 4.1], sky: ['#9cc3ea', 1.5], floor: ['#d9bf9f', 1.15], haze: ['#9ad9e6', 1.9], low: '#ffe2b8', mid: '#93e0ea', high: '#38a6e8', glow: 2.9, night: 0, dusk: 0 },
  dusk: { sun: [-0.88, 0.39, -0.3], light: ['#ffb07c', 3.9], sky: ['#8a62a8', 0.6], floor: ['#7a4a70', 0.5], haze: ['#e88f8a', 0.72], low: '#ffd997', mid: '#ff8d74', high: '#2f6aa0', glow: 1.35, night: 0.66, dusk: 1 },
  night: { sun: [0.42, 0.75, -0.5], light: ['#a4d0e4', 0.4], sky: ['#1f6276', 0.36], floor: ['#143844', 0.22], haze: ['#0c2c38', 1], low: '#2a6474', mid: '#164a5c', high: '#0a2431', glow: 1, night: 1, dusk: 0 },
};
export class Light {
  time: Time = 'day'; private sun = new THREE.Vector3(0, 1, 0); private was = new THREE.Vector3();
  constructor(private U: Uniforms) {}
  /** Moves everything a part k of the way to the chosen time. True when the sun has moved. */
  step(k: number): boolean {
    const U = this.U, t = LOOKS[this.time], to = (v: THREE.Vector3, x: number, y: number, z: number) => { v.x += (x - v.x) * k; v.y += (y - v.y) * k; v.z += (z - v.z) * k; }, c = (u: { value: THREE.Vector3 }, h: string, m: number) => { const q = linear(h); to(u.value, q[0] * m, q[1] * m, q[2] * m); };
    const l = Math.hypot(...t.sun); to(this.sun, t.sun[0] / l, t.sun[1] / l, t.sun[2] / l); this.was.copy(U.uSun.value); U.uSun.value.copy(this.sun).normalize();
    c(U.uSunC, ...t.light); c(U.uSkyC, ...t.sky); c(U.uGndC, ...t.floor); c(U.uFogC, ...t.haze); c(U.uSky0, t.low, t.glow); c(U.uSkyM, t.mid, t.glow); c(U.uSky1, t.high, t.glow); U.uNight.value += (t.night - U.uNight.value) * k; U.uDusk.value += (t.dusk - U.uDusk.value) * k;
    return this.was.distanceToSquared(U.uSun.value) > 1e-9;
  }
}

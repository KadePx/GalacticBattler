// A camera as the shaders see it. Used twice a frame: the real view, and the view mirrored in the lake.
import * as THREE from 'three';
import type { U } from './core';

export const NEAR = 0.12, FAR = 900;

export class View {
  readonly u = {
    uVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uJitVP: { value: new THREE.Matrix4() },
    uRay: { value: new THREE.Matrix3() }, // (screen u, v, 1) -> direction with view depth 1
    uCam: { value: new THREE.Vector3() }, uPrevCam: { value: new THREE.Vector3() },
    uRes: { value: new THREE.Vector4(1, 1, 1, 1) }, // size and one pixel
    uJit: { value: new THREE.Vector2() }, // this frame's shift, in uv
    uPxAng: { value: 0.001 }, // how much of the world one pixel covers, per metre away
  } satisfies U;
  readonly cullVP = new THREE.Matrix4();
  readonly pos = new THREE.Vector3();
  fov = 40;
  private first = true;
  constructor(readonly mirror: boolean) {}

  private p = new THREE.Matrix4(); private v = new THREE.Matrix4();
  private r = new THREE.Vector3(); private up = new THREE.Vector3(); private f = new THREE.Vector3();
  set(cam: THREE.PerspectiveCamera, w: number, h: number, jx: number, jy: number, cut: boolean, zoom = 1) {
    const u = this.u, s = this.mirror ? -1 : 1;
    cam.updateMatrixWorld();
    u.uPrevVP.value.copy(u.uVP.value); u.uPrevCam.value.copy(u.uCam.value);
    this.v.copy(cam.matrixWorldInverse);
    if (this.mirror) { const e = this.v.elements; e[4] *= -1; e[5] *= -1; e[6] *= -1; }
    u.uVP.value.multiplyMatrices(cam.projectionMatrix, this.v);
    this.p.copy(cam.projectionMatrix);
    if (zoom !== 1) { this.p.elements[0] *= zoom; this.p.elements[5] *= zoom; u.uVP.value.multiplyMatrices(this.p, this.v); }
    const nx = (jx * 2) / w, ny = (jy * 2) / h;
    this.p.elements[8] -= nx; this.p.elements[9] -= ny;
    u.uJitVP.value.multiplyMatrices(this.p, this.v);
    this.cullVP.copy(u.uVP.value);
    cam.matrixWorld.extractBasis(this.r, this.up, this.f);
    const ty = Math.tan((cam.fov * Math.PI) / 360) / (cam.zoom * zoom), tx = ty * cam.aspect;
    const R = this.r, Up = this.up, F = this.f; // F points backwards
    const col = (k: 'x' | 'y' | 'z') => { const m = k === 'y' ? s : 1; return [R[k] * tx * 2 * m, Up[k] * ty * 2 * m, (-F[k] - R[k] * tx * (1 + nx) - Up[k] * ty * (1 + ny)) * m] as const; };
    const x = col('x'), y = col('y'), z = col('z');
    u.uRay.value.set(x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]);
    const e = cam.matrixWorld.elements;
    u.uCam.value.set(e[12], e[13] * s, e[14]);
    this.pos.copy(u.uCam.value); this.fov = cam.fov;
    u.uRes.value.set(w, h, 1 / w, 1 / h);
    u.uJit.value.set(jx / w, jy / h);
    u.uPxAng.value = (2 * ty) / h;
    if (this.first || cut) { u.uPrevVP.value.copy(u.uVP.value); u.uPrevCam.value.copy(u.uCam.value); this.first = false; }
  }
}

/** Where the world is behind a pixel. */
export const VIEW = /* glsl */ `
uniform mat3 uRay; uniform vec3 uCam; uniform vec4 uRes; uniform vec2 uJit; uniform float uPxAng;
float linZ(float d) { return ${(NEAR * FAR).toFixed(4)} / (${FAR.toFixed(1)} - d * ${(FAR - NEAR).toFixed(4)}); }
vec3 viewRay(vec2 uv) { return uRay * vec3(uv, 1.); }
`;

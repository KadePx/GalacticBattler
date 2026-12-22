// Small helpers on top of three.js: full-screen passes, render targets, shared uniforms.
import * as THREE from 'three';

export type U = Record<string, THREE.IUniform>;
export const HEAD = `precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
`;

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
export const flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const FS_VERT = `${HEAD}in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

export interface PassOpts { defines?: Record<string, string | number>; blend?: 'add' | 'none'; name?: string }

/** One full-screen shader. `uniforms` objects are shared by reference between passes. */
export class Pass {
  readonly mat: THREE.RawShaderMaterial;
  readonly scene = new THREE.Scene();
  /** Every pass there is, so their shaders can be built together. */
  static readonly made = new Set<Pass>();
  constructor(frag: string, uniforms: U, o: PassOpts = {}) {
    this.mat = new THREE.RawShaderMaterial({
      name: o.name ?? 'pass', glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader: HEAD + frag, uniforms, defines: o.defines ?? {},
      depthTest: false, depthWrite: false, toneMapped: false,
      ...(o.blend === 'add' ? { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : { blending: THREE.NoBlending }),
    });
    const m = new THREE.Mesh(tri, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
    this.scene.matrixWorldAutoUpdate = false;
    Pass.made.add(this); this.mat.addEventListener('dispose', () => Pass.made.delete(this));
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    r.setRenderTarget(target);
    r.render(this.scene, flatCam);
  }
}

export interface RTOpts {
  type?: THREE.TextureDataType; format?: THREE.PixelFormat; filter?: THREE.MagnificationTextureFilter; wrap?: THREE.Wrapping;
  mips?: boolean; depth?: boolean | 'tex'; count?: number; aniso?: number;
}
export function makeRT(w: number, h: number, o: RTOpts = {}) {
  const filter = o.filter ?? THREE.LinearFilter;
  const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
    type: o.type ?? THREE.HalfFloatType, format: o.format ?? THREE.RGBAFormat, magFilter: filter,
    minFilter: o.mips ? THREE.LinearMipmapLinearFilter : filter, generateMipmaps: !!o.mips,
    wrapS: o.wrap ?? THREE.ClampToEdgeWrapping, wrapT: o.wrap ?? THREE.ClampToEdgeWrapping,
    depthBuffer: !!o.depth, stencilBuffer: false, count: o.count ?? 1, colorSpace: THREE.NoColorSpace, anisotropy: o.aniso ?? 1,
  });
  if (o.depth === 'tex') {
    const d = new THREE.DepthTexture(rt.width, rt.height, THREE.UnsignedIntType);
    d.format = THREE.DepthFormat; d.minFilter = d.magFilter = THREE.NearestFilter;
    rt.depthTexture = d;
  }
  return rt;
}

/** Two targets that swap: read from `.read`, write to `.write`. */
export class PingPong {
  a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget;
  constructor(w: number, h: number, o: RTOpts = {}) { this.a = makeRT(w, h, o); this.b = makeRT(w, h, o); }
  get read() { return this.a; }
  get write() { return this.b; }
  swap() { const t = this.a; this.a = this.b; this.b = t; }
  setSize(w: number, h: number) { this.a.setSize(w, h); this.b.setSize(w, h); }
  dispose() { this.a.dispose(); this.b.dispose(); }
}

export interface Noise { all: THREE.Data3DTexture; v: THREE.Data3DTexture }
/** Tileable 3D noise, three octaves (4, 8, 16 cells across). `all`: gradient in rgb, value in a. `v`: the value alone, which is
    all most shaders want and far quicker to read; `small` keeps it in a byte. */
export function noiseVolume(size = 64, small = false): Noise {
  const N = size, out = new Float32Array(N * N * N * 4);
  const hash = (x: number, y: number, z: number, s: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  };
  let amp = 1, total = 0;
  for (let o = 0, P = 4; o < 3; o++, P *= 2, amp *= 0.5) {
    total += amp;
    const g = new Float32Array(P * P * P * 3);
    for (let i = 0; i < P * P * P; i++) {
      const h = hash(i % P, Math.floor(i / P) % P, Math.floor(i / (P * P)), o + 1);
      const z = ((h & 0xffff) / 0xffff) * 2 - 1, a = ((h >>> 16) / 0xffff) * Math.PI * 2, r = Math.sqrt(1 - z * z);
      g[i * 3] = r * Math.cos(a); g[i * 3 + 1] = r * Math.sin(a); g[i * 3 + 2] = z;
    }
    const cell = N / P;
    const F = new Float32Array(cell), W = new Float32Array(cell), D = new Float32Array(cell);
    for (let i = 0; i < cell; i++) { const f = i / cell; F[i] = f; W[i] = f * f * f * (f * (f * 6 - 15) + 10); D[i] = 30 * f * f * (f * (f - 2) + 1); }
    for (let z = 0; z < N; z++) {
      const zi = Math.floor(z / cell), fz = F[z % cell], wz = W[z % cell], dz = D[z % cell], z1 = (zi + 1) % P;
      for (let y = 0; y < N; y++) {
        const yi = Math.floor(y / cell), fy = F[y % cell], wy = W[y % cell], dy = D[y % cell], y1 = (yi + 1) % P;
        for (let x = 0; x < N; x++) {
          const xi = Math.floor(x / cell), fx = F[x % cell], wx = W[x % cell], dx = D[x % cell], x1 = (xi + 1) % P;
          let v = 0, gx = 0, gy = 0, gz = 0;
          for (let c = 0; c < 8; c++) {
            const cx = c & 1, cy = (c >> 1) & 1, cz = c >> 2;
            const i = ((cx ? x1 : xi) + P * ((cy ? y1 : yi) + P * (cz ? z1 : zi))) * 3;
            const px = fx - cx, py = fy - cy, pz = fz - cz;
            const n = g[i] * px + g[i + 1] * py + g[i + 2] * pz;
            const ux = cx ? wx : 1 - wx, uy = cy ? wy : 1 - wy, uz = cz ? wz : 1 - wz;
            const w = ux * uy * uz;
            v += w * n;
            gx += w * g[i] + (cx ? dx : -dx) * uy * uz * n;
            gy += w * g[i + 1] + ux * (cy ? dy : -dy) * uz * n;
            gz += w * g[i + 2] + ux * uy * (cz ? dz : -dz) * n;
          }
          const k = (x + N * (y + N * z)) * 4;
          out[k] += amp * gx * P; out[k + 1] += amp * gy * P; out[k + 2] += amp * gz * P; out[k + 3] += amp * v * 1.5;
        }
      }
    }
  }
  const half = new Uint16Array(out.length);
  for (let i = 0; i < out.length; i++) half[i] = THREE.DataUtils.toHalfFloat(i % 4 === 3 ? out[i] / total * 1.3 : (out[i] / total) * 1.95);
  const make = (d: Uint16Array | Int8Array, f: THREE.PixelFormat) => {
    const t = new THREE.Data3DTexture(d as Uint16Array<ArrayBuffer>, N, N, N);
    t.format = f; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  };
  // smaller copies of the value for looking from far away: three.js has no way to send these, so it is done by hand below
  let f = new Float32Array(N * N * N); for (let i = 0; i < f.length; i++) f[i] = (out[i * 4 + 3] / total) * 1.3;
  const pack = (a: Float32Array) => (small ? Int8Array.from(a, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 127)) : Uint16Array.from(a, (x) => THREE.DataUtils.toHalfFloat(x))), levels = [pack(f)];
  for (let n = N / 2; n >= 1; n /= 2) { const g = new Float32Array(n * n * n), m = n * 2; for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { let s = 0; for (let c = 0; c < 8; c++) s += f[2 * x + (c & 1) + m * (2 * y + ((c >> 1) & 1) + m * (2 * z + (c >> 2)))]; g[i] = s / 8; } levels.push(pack(g)); f = g; }
  const v = make(levels[0], THREE.RedFormat); if (small) { v.type = THREE.ByteType; v.internalFormat = 'R8_SNORM'; }
  v.minFilter = THREE.LinearMipmapNearestFilter; v.mipmaps = levels as unknown as THREE.Data3DTexture['mipmaps'];
  return { all: make(half, THREE.RGBAFormat), v };
}
export function sendNoise(r: THREE.WebGLRenderer, { v }: Noise) {
  r.initTexture(v); const gl = r.getContext() as WebGL2RenderingContext, t = (r.properties.get(v) as { __webglTexture: WebGLTexture }).__webglTexture; r.state.bindTexture(gl.TEXTURE_3D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); const l = v.mipmaps as unknown as ArrayBufferView[];
  for (let i = 1, n = v.image.width / 2; i < l.length; i++, n /= 2) gl.texSubImage3D(gl.TEXTURE_3D, i, 0, 0, 0, n, n, n, gl.RED, v.type === THREE.ByteType ? gl.BYTE : gl.HALF_FLOAT, l[i]);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); r.state.unbindTexture();
}

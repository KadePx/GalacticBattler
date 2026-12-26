// Plain arrays as textures.
import * as THREE from 'three';
import { lerp, ss } from '../paper';

type Data = Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>;
/** Frees the page's own copy once the graphics chip has one; if that is ever lost, the page starts again. */
const letGo = (t: THREE.DataTexture): THREE.DataTexture => { t.onUpdate = () => { (t.image as { data: unknown }).data = null; t.onUpdate = null as unknown as () => void; }; return t; };
/** One value for every spot of a map. near: exact values, nothing in between. */
export function mapOf(px: Data, w: number, h: number, format: THREE.PixelFormat, near = false): THREE.DataTexture {
  const t = new THREE.DataTexture(px, w, h, format); t.magFilter = t.minFilter = near ? THREE.NearestFilter : THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return letGo(t);
}
/** A map with its own coarser versions, exact values in all of them. */
export function stepsOf(m: { data: Uint8Array<ArrayBuffer>; width: number; height: number }[]): THREE.DataTexture {
  const t = new THREE.DataTexture(m[0].data, m[0].width, m[0].height, THREE.RedFormat); t.mipmaps = m; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
/** A square that repeats in every direction. */
export function tileOf(px: Uint8Array<ArrayBuffer>, size: number): THREE.DataTexture {
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return letGo(t);
}
/** Weak chips look noise up in a small tile instead of working it out for every pixel. It holds the same noise as the shaders make, or the land would change when one takes over from the other. */
export function noiseTile(): THREE.DataTexture {
  const S = 512, fr = (v: number) => v - Math.floor(v), n = new Float32Array(64 * 64).map((_, k) => { const a = fr((k & 63) * 0.1031), b = fr((k >> 6) * 0.1031), d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33); return fr((a + d + b + d) * (a + d)); }), o = new Uint16Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = (x + 0.5) / 8, Y = (y + 0.5) / 8, i = Math.floor(X), j = Math.floor(Y), fx = ss(0, 1, X - i), fy = ss(0, 1, Y - j), q = (a: number, b: number) => n[((j + b) & 63) * 64 + ((i + a) & 63)]; o[y * S + x] = THREE.DataUtils.toHalfFloat(lerp(lerp(q(0, 0), q(1, 0), fx), lerp(q(0, 1), q(1, 1), fx), fy)); }
  const t = new THREE.DataTexture(o, S, S, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return letGo(t);
}

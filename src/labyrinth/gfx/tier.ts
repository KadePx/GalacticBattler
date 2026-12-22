// How much this device can draw: a quick test before anything is built, then a watch on the real frame rate.
import { clamp } from '../layout';

export type TierName = 'low' | 'medium' | 'high' | 'ultra';
export interface Probe { ok: boolean; speed: number; gpu: string; phone: boolean; tier: TierName; ms: number }

const VERT = '#version 300 es\nvoid main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }';
// the same kind of work the stones need: reads that depend on reads, and plenty of sums
const FRAG = `#version 300 es
precision highp float; uniform sampler2D t; uniform float k; out vec4 o;
void main(){ vec2 p = gl_FragCoord.xy / 97. + k; vec4 s = vec4(0.); for (int i = 0; i < 24; i++) { vec4 c = texture(t, p); p = mat2(.8, .6, -.6, .8) * p * 1.07 + c.xy * .11; s += c * inversesqrt(1. + dot(p, p)); s = s.yzwx + sqrt(abs(s * c.x)) * .13; for (int j = 0; j < 4; j++) s = fract(s * 1.37 + s.wxyz * .61) + .01; } o = s * .05; }`;

/** Speeds are in units of a laptop's built-in graphics (Intel UHD 770). */
export function probe(): Probe {
  const t0 = performance.now(), nav = navigator as Navigator & { userAgentData?: { mobile: boolean } }, touch = navigator.maxTouchPoints > 1;
  const phone = nav.userAgentData?.mobile ?? (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && touch));
  const no: Probe = { ok: false, speed: 0, gpu: '', phone, tier: 'low', ms: 0 }, c = document.createElement('canvas'), N = 256; c.width = c.height = 4;
  const gl = c.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) return no;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return no;
  const info = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  let speed = 1;
  try {
    const p = gl.createProgram()!; for (const [k, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const h = gl.createShader(k)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); } gl.linkProgram(p); gl.useProgram(p);
    const n = 128, d = new Uint8Array(n * n * 4); for (let i = 0, x = 7; i < d.length; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; d[i] = x >> 16; }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const T = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T, 0); gl.viewport(0, 0, N, N);
    const u = gl.getUniformLocation(p, 'k'), px = new Uint8Array(4), run = (k: number) => { const a = performance.now(); for (let i = 0; i < k; i++) { gl.uniform1f(u, i * 0.37); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; };
    run(1); run(2); let k = 4, ms = run(k); while (ms < 14 && k < 2048 && performance.now() - t0 < 260) { k *= 2; ms = run(k); } ms = Math.min(ms, run(k)); speed = k / Math.max(ms, 0.05) / UNIT;
  } catch { /* keep the guess */ }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  let tier: TierName = speed < 1.5 ? 'low' : speed < 3.2 ? 'medium' : speed < 9 ? 'high' : 'ultra';
  if (phone && (tier === 'high' || tier === 'ultra')) tier = 'medium';
  if (/swiftshader|llvmpipe|basic render/i.test(gpu)) tier = 'low';
  return { ok: true, speed, gpu, phone, tier, ms: performance.now() - t0 };
}
/** Test draws per millisecond on the reference part. */
const UNIT = 2.7;

/** Watches the time between frames and says how finely to draw: 1 is the best the tier has. */
export class Pace {
  scale = 1; private ring = new Float32Array(48); private n = 0; private since = 0; private top = 1; private rose = 0; median = 16;
  constructor(start = 1, readonly min = 0.5) { this.scale = clamp(start, min, 1); }
  /** `ms` since the last frame; returns true when the scale should change. */
  tick(ms: number) {
    this.since += ms; if (ms > 250) { this.n = 0; return false; } // came back from another tab
    this.ring[this.n++ % 48] = ms; if (this.n < 48 || this.n % 12) return false;
    const m = (this.median = Float32Array.from(this.ring).sort()[24]);
    if (m > 18.6 && this.scale > this.min) { const was = this.scale; if (this.rose && performance.now() - this.rose < 9000) this.top = Math.max(this.min, was * 0.95); this.scale = Math.max(this.min, was * clamp(Math.sqrt(16.4 / m), 0.72, 0.94)); this.n = 0; this.since = 0; return true; }
    if (m < 17.4 && this.scale < this.top - 0.01 && this.since > 9000) { this.scale = Math.min(this.top, this.scale * 1.08); this.rose = performance.now(); this.n = 0; this.since = 0; return true; }
    return false;
  }
}

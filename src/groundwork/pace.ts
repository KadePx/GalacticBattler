// How much this machine can draw: a quick test on the first visit, then a watch on the time between pictures. What it found
// is believed for an hour, and twice as long each time it proves right again: one busy moment must not spoil the picture for days.
import { clamp } from './paper';

const KEEP = 'groundwork.pace', HOUR = 36e5, WEEK = 168; // hours
/** What a million pixels take at each level, in milliseconds on a laptop's built-in graphics. */
const COST = [20, 31, 39];
/** The coarsest picture each level may come down to, before the next one down is the better choice. */
const LEAST = [0.5, 0.62, 0.62];
/** Where the lowest level would have to be coarser than this, it draws less often instead. */
const BLUR = 0.7;
interface Kept { gpu: string; level: number; mega: number; late: boolean; when: number; /** For how many hours this is believed. */ hold: number }

// the same kind of work the land needs: reads that depend on reads, and plenty of sums
const TEST = `#version 300 es
precision highp float; uniform sampler2D t; uniform float k; out vec4 o;
void main(){ vec2 p = gl_FragCoord.xy / 97. + k; vec4 s = vec4(0.); for (int i = 0; i < 24; i++) { vec4 c = texture(t, p); p = mat2(.8, .6, -.6, .8) * p * 1.07 + c.xy * .11; s += c * inversesqrt(1. + dot(p, p)); s = s.yzwx + sqrt(abs(s * c.x)) * .13; for (int j = 0; j < 4; j++) s = fract(s * 1.37 + s.wxyz * .61) + .01; } o = s * .05; }`;
/** How fast this chip is, in units of a laptop's built-in graphics (Intel UHD 770). Takes about a tenth of a second and leaves the context as it was. */
export function speedOf(gl: WebGL2RenderingContext): number {
  const N = 256, p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }'], [gl.FRAGMENT_SHADER, TEST]].map(([kind, text]) => { const h = gl.createShader(kind as number)!; gl.shaderSource(h, text as string); gl.compileShader(h); gl.attachShader(p, h); return h; }); gl.linkProgram(p); gl.useProgram(p);
  const px = new Uint8Array(128 * 128 * 4); for (let i = 0, x = 7; i < px.length; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; px[i] = x >> 16; }
  const tex = [128, N].map((n, i) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, i ? null : px); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); return t; }), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex[1], 0); gl.viewport(0, 0, N, N); gl.bindTexture(gl.TEXTURE_2D, tex[0]);
  const u = gl.getUniformLocation(p, 'k'), one = new Uint8Array(4), run = (k: number) => { const t = performance.now(); for (let i = 0; i < k; i++) { gl.uniform1f(u, i * 0.37); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); return performance.now() - t; };
  run(1); const t0 = performance.now(); let best = 0; for (let k = 2; performance.now() - t0 < 110 && k < 8192;) { const ms = run(k); if (ms > 2) best = Math.max(best, k / ms); if (ms < 12) k *= 2; } // chips that were asleep take a moment to get going: the best run counts
  gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(null); gl.deleteFramebuffer(fb); for (const t of tex) gl.deleteTexture(t); for (const h of parts) gl.deleteShader(h); gl.deleteProgram(p); return best / 2.7;
}

/** Watches the time between pictures and says how finely to draw. It goes by their average, without the two longest (a page that comes back from the background has one of those): on a 90 Hz screen a picture comes after one refresh or after two, and only the average tells how long the chip needs. */
class Pace {
  scale: number; mean = 16; /** The finest picture has come in time for a while. */ easy = false;
  private ring = new Float32Array(48); private n = 0; private since = 0; private rose = 0; private up = 0; private wait = 9000; private asked = false;
  constructor(start: number, readonly least: number) { this.scale = clamp(start, least, 1); }
  /** ms: since the last picture. beat: how long one may take. sure: whether it really is the chip that is slow, asked before a step down. True when the scale has changed. */
  tick(ms: number, beat: number, sure: () => boolean): boolean {
    this.since += ms; this.ring[this.n++ % 48] = Math.min(ms, 250); const k = Math.min(this.n, 48), soon = k < 48; if (soon ? k < 5 || this.since < 1500 : this.n % 12 && !this.asked) return false;
    const m = this.ring.slice(0, k).sort().subarray(0, k - 2).reduce((a, b) => a + b, 0) / (k - 2); if (soon && m < beat * 1.6) return false; this.mean = m; // far too slow shows soon, anything else takes a longer look
    const was = this.scale, good = m < beat * 1.03 && this.since > (this.rose ? 9000 : this.wait);
    if (m > beat * 1.07 && was > this.least) { this.easy = false; if ((this.asked = !sure())) return false; if (this.rose && this.since < 9000) this.wait = Math.min(this.wait * 3, 240000); this.rose = this.up = 0; this.scale = Math.max(this.least, was * clamp(Math.sqrt((beat * 0.96) / m), 0.5, 0.95)); } // too much just after a step up: wait longer before the next one
    else if (good && was < 0.99) { this.scale = Math.min(1, was * (1 + 0.08 * ++this.up)); this.rose = 1; } else { this.easy = good; return false; }
    this.n = this.since = this.mean = 0; this.asked = false; return true;
  }
}

export class Watch {
  level = 0; speed = 0; private pace = new Pace(1, 0.2); private slow = 0; private late = false; private tried = false; private mega = 0;
  /** What earlier visits found, and what to write down should this one find the same. */
  private was: Partial<Kept> = {}; private when = Date.now(); private hold = 1;
  private screen = 50; private gaps: number[] = []; private before = 0; private drawn = 0; private begun = false; private pause: number[] | null = null; private trust = 0; private skip = false;
  private top = 0; private climbed = false; private fell = false;
  /** pixels: how many the picture has at its finest, for each level. fixed: a level asked for by hand, which then stays, as does its scale. */
  constructor(gl: WebGL2RenderingContext, private gpu: string, private touch: boolean, private pixels: number[], private fixed: number | null, scale = 1) {
    const first = (now: number) => { if (this.begun) return; this.hear(now); requestAnimationFrame(first); }; requestAnimationFrame(first); if (fixed !== null) { this.level = clamp(Math.round(fixed), 0, 2); this.pace = new Pace(scale, 0.2); return; }
    let kept: Partial<Kept> = {}; try { kept = JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Partial<Kept>; } catch { /* a private window */ }
    if (kept?.gpu === gpu && [0, 1, 2].includes(kept.level!) && kept.mega! > 0 && kept.mega! < 1e3 && kept.hold! > 0) {
      const age = (this.when - kept.when!) / HOUR; this.was = kept; if (age >= 0 && age < kept.hold!) { this.level = kept.level!; this.late = !!kept.late; this.mega = kept.mega! * 1.1; this.when = kept.when!; this.hold = kept.hold!; return; }
      this.hold = Math.min(WEEK, kept.hold! * 2);
    }
    const s = (this.speed = /SwiftShader|llvmpipe|Basic Render/i.test(gpu) ? 0.1 : speedOf(gl)); this.level = s < 1.5 ? 0 : touch || s < 5 ? 1 : 2; this.mega = (14.5 * s) / COST[this.level];
  }
  /** The page is loaded and the first picture is about to be drawn. */
  begin(): void {
    this.begun = true; this.gaps = []; if (this.fixed !== null) return; const l = (this.top = this.level), full = this.pixels[l] / 1e6; let scale = Math.sqrt(this.mega / full);
    if (this.speed && l === 0 && scale < BLUR) { const beat = this.beat; this.late = true; scale *= Math.sqrt(this.beat / beat); } this.pace = new Pace(scale, LEAST[l]); this.keep();
  }
  /** How finely to draw, 1 is the finest. */
  get scale(): number { return this.pace.scale; }
  private keep(): void {
    const { level, late } = this, same = this.was.level === level && this.was.late === late;
    try { localStorage.setItem(KEEP, JSON.stringify({ gpu: this.gpu, level, mega: (this.scale ** 2 * this.pixels[level]) / 1e6, late, when: same ? this.when : Date.now(), hold: same ? this.hold : 1 } satisfies Kept)); } catch { /* a private window */ }
  }

  /** Listens to the beat of the screen. Nothing disturbs it while the page loads; later on only a quicker one is believed, unless it was heard in a pause. */
  private hear(now: number): number { const gap = this.before ? now - this.before : 0; this.before = now; if (gap) this.gaps.push(gap); if (this.gaps.length === 40) { this.screen = Math.min(this.screen, this.gaps.sort((a, b) => a - b)[20]); this.gaps = []; } return gap; }
  /** Whether slow pictures are the chip's fault. Devices that save energy slow down their screen, so before anything is taken away a few refreshes go by without a picture: a slow chip then lets them come quicker, a slow screen does not. */
  private sure = (): boolean => { if (this.trust) return true; this.pause = []; return false; };
  /** The time between two refreshes of the screen. */
  private get refresh(): number { return this.screen > 45 ? 16.7 : this.screen; }
  /** After how many refreshes of the screen a picture is due. */
  private get every(): number { const r = this.refresh, n = clamp(Math.floor(17.4 / r + 0.1), 1, 4); return this.late && (n + 1) * r < 34 ? n + 1 : n; }
  /** How long a picture may take. */
  private get beat(): number { return Math.max(16.7, this.every * this.refresh); }
  /** Whether to draw at this refresh of the screen. Phones and slower machines on fast screens leave some out: steadier, and cooler to hold. */
  due(now: number): boolean {
    const gap = this.hear(now), p = this.pause;
    if (p) { p.push(gap); if (p.filter((g) => g < Math.max(this.pace.mean * 0.8, this.refresh * 1.15)).length < 2) { if (p.length < 7) return false; const own = p.slice(2).sort((a, b) => a - b)[2]; if (own < 45) this.screen = own; } this.pause = null; this.trust = 500; this.gaps = []; this.skip = true; this.drawn = now; return true; }
    if (!this.touch && this.level > 1) return true; if (now - this.drawn < (this.every - 0.5) * this.refresh) return false; this.drawn = now; return true;
  }
  /** Hears how long each picture took, and says if they should be of another size or the level one less. */
  tick(ms: number): 'size' | 'level' | null {
    if (this.fixed !== null) return null; if (this.skip) { this.skip = false; return null; } if (this.trust) this.trust--; const p = this.pace, beat = this.beat;
    if (p.tick(ms, beat, this.sure)) { if (this.level === 0 && !this.late && p.scale < BLUR) { this.late = true; this.pace = new Pace(p.scale * Math.sqrt(this.beat / beat), p.least); } this.keep(); return 'size'; }
    if (this.late && p.easy && !this.tried) { this.tried = true; this.late = false; if (this.beat < beat) { this.pace = new Pace(1.06 * Math.sqrt(this.beat / beat), p.least); this.keep(); return 'size'; } this.late = true; } // perhaps the chip was only busy with something else: once in a visit, try to draw as often as usual again
    if (!this.late && p.easy && p.scale > 0.98 && this.level < this.top && !this.fell) { this.climbed = true; return this.to(this.level + 1); } // and the level, until it falls again
    this.slow = this.level > 0 && p.scale <= p.least && p.mean > beat * 1.25 ? this.slow + ms : 0; if (this.slow < 2500 || !this.sure()) return null; this.fell = this.climbed; return this.to(this.level - 1);
  }
  private to(level: number): 'level' { this.slow = 0; this.level = level; this.pace = new Pace(0.8, LEAST[level]); this.keep(); return 'level'; }
}

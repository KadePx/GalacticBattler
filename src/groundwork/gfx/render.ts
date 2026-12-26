// The picture: takes a land that is ready, builds everything the graphics chip needs, and draws frame by frame.
import * as THREE from 'three';
import { clamp, H, lerp, ss, W } from '../paper';
import { PS, WET } from '../maps';
import type { Ready } from '../prepare';
import type { View } from '../view';
import { PAPER } from './fibres';
import { climates, makeCover, makeField, makeLandMesh, makeMacro, stand } from './land';
import { Light } from './light';
import { type Finish, makePost, type Post } from './post';
import { makePaints, makeProps, type Props } from './props';
import { mapOf, noiseTile, stepsOf, tileOf } from './textures';
import { makeUniforms, setTowns, type Uniforms } from './uniforms';

/** What a machine is asked to draw. fast: simpler shaders; suns and taps: how carefully shadows are looked up; shadow: size of the shadow map; ratio and pixels: how fine the picture may be; detail: of trees; every: shadows are drawn again every so many frames. */
interface Level extends Finish { fast: boolean; suns: number; taps: number; shadow: number; ratio: number; pixels: number; detail: number; every: number }
export const LEVELS: Level[] = [
  { fast: true, msaa: 4, ao: false, lens: false, suns: 3, taps: 4, shadow: 1536, ratio: 1.5, pixels: 1.5e6, detail: 0.35, every: 3 },
  { fast: false, msaa: 4, ao: true, lens: false, suns: 5, taps: 8, shadow: 2048, ratio: 2, pixels: 2.2e6, detail: 0.7, every: 2 },
  { fast: false, msaa: 4, ao: true, lens: true, suns: 7, taps: 12, shadow: 4096, ratio: 2, pixels: 1e8, detail: 1, every: 1 },
];
/** How many pixels wide one unit of the page is at a level, at most. */
const finest = (q: Level, w: number, h: number, dpr: number): number => Math.min(dpr, q.ratio, Math.max(0.5, Math.sqrt(q.pixels / (w * h))));
/** How many pixels a screen of this size gets at every level. */
export const pixelsOf = (w: number, h: number, dpr: number): number[] => LEVELS.map((q) => w * h * finest(q, w, h, dpr) ** 2);
/** Changes what a shader is built with; undefined takes a setting out. */
const turn = (m: THREE.ShaderMaterial, to: Record<string, number | undefined>): void => { for (const [k, v] of Object.entries(to)) if (v === undefined) delete m.defines[k]; else m.defines[k] = v; m.needsUpdate = true; };
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
const HALF = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), FAR = new THREE.Color(1e4, 1e4, 0);

export class Picture {
  readonly R: THREE.WebGLRenderer; readonly U: Uniforms = makeUniforms(); readonly light = new Light(this.U); readonly scene = new THREE.Scene(); readonly land = makeLandMesh(this.U); props!: Props;
  level: number; q: Level; frames = 0; post: Post;
  /** True until the land's full shader is there: up to then a simple one draws it, which is built many times quicker. */
  easy: boolean;
  /** This browser cannot build shaders in the background, it stands still meanwhile (Firefox). So the land has all its detail from the start there, drawn a little plainer, and nothing is built later on. */
  readonly blind: boolean; private d3d?: 1;
  readonly paints = makePaints(this.U); private field = makeField(); private mac = makeMacro(this.U); private cover: ReturnType<typeof makeCover>; private since = -1e9; private sun = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10); private shade: THREE.WebGLRenderTarget; private stale = true; private busy: Promise<void> = Promise.resolve(); private took = 1000;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private d = new THREE.Vector3();

  constructor(readonly canvas: HTMLCanvasElement, context: WebGL2RenderingContext, level: number, private off: string[] = []) {
    const { U } = this, R = (this.R = new THREE.WebGLRenderer({ canvas, context })); R.autoClear = false; R.info.autoReset = false; R.outputColorSpace = THREE.LinearSRGBColorSpace; R.toneMapping = THREE.NoToneMapping; R.debug.checkShaderErrors = location.hostname === 'localhost';
    const cl = climates(); U.uPal.value = cl.pal; U.uRank.value = cl.rank; U.uNz.value = noiseTile(); U.uMac.value = this.mac.tex; this.cover = makeCover(U, R.extensions.has('EXT_color_buffer_float')); U.uStart.value = this.cover.rt.texture; this.scene.add(this.land);
    this.level = level; this.q = this.asked(level); this.post = makePost(R, U, this.q); this.shade = this.shades(this.q); this.blind = !R.extensions.has('KHR_parallel_shader_compile'); const chip = context.getExtension('WEBGL_debug_renderer_info'); if (this.blind || /Direct3D|D3D/.test(String(context.getParameter(chip ? chip.UNMASKED_RENDERER_WEBGL : context.RENDERER)))) this.d3d = 1; this.easy = !this.blind; this.tune(this.q); this.coat(this.q, this.easy);
  }
  /** Takes in a land that is ready. */
  fill(r: Ready): void {
    const { R, U } = this, c = r.climates, n = r.blocks.length / 256; setTowns(U, r.life.towns);
    U.uLamp.value = mapOf(r.lamps, W * PS, H * PS, THREE.RGFormat); U.uAux.value = mapOf(r.paving, W * PS, H * PS, THREE.RGBAFormat); U.uBl.value = mapOf(r.blocks, 256, n, THREE.RedFormat, true); U.uWet.value = mapOf(r.water, W * WET, H * WET, THREE.RedFormat); U.uP.value = tileOf(r.paper, PAPER);
    U.uB0.value = mapOf(c.wt[0], W, H, THREE.RGBAFormat); U.uB1.value = mapOf(c.wt[1], W, H, THREE.RGBAFormat); U.uI0.value = mapOf(c.id[0], W, H, THREE.RGBAFormat, true); U.uI1.value = mapOf(c.id[1], W, H, THREE.RGBAFormat, true);
    U.uPeak.value = r.field.reduce((a, b) => Math.max(a, b), 0); U.uTop.value = stepsOf(r.shapes.tops); U.uF.value = this.field.bake(R, r.field); this.cover.fill(r.shapes.cover); this.props = makeProps(U, r.shapes, r.life, this.paints); this.scene.add(this.props.group); this.stale = true;
  }
  private asked(n: number): Level { return { ...LEVELS[n], ...Object.fromEntries(this.off.map((k) => [k, false])) }; }
  /** A shadow map of its size, put to use. */
  private shades(q: Level): THREE.WebGLRenderTarget {
    const { R } = this, t = new THREE.DepthTexture(q.shadow, q.shadow, THREE.UnsignedShortType); t.compareFunction = THREE.LessEqualCompare; t.magFilter = t.minFilter = THREE.LinearFilter; const s = new THREE.WebGLRenderTarget(q.shadow, q.shadow, { depthTexture: t, format: THREE.RedFormat }); R.setRenderTarget(s); R.clear(); this.U.uSh.value = t; return s;
  }
  /** Turns the shaders of all things to what a level asks for. */
  private tune(q: Level): void { for (const p of this.paints.all) turn(p.show, { TAPS: q.taps, FAST: q.fast ? 1 : undefined, DIRECT3D: this.d3d }); }
  /** The same for the land. easy: its simple version. */
  private coat(q: Level, easy: boolean): void { const best = !easy && !q.fast && !this.blind; turn(this.land.material, { DIRECT3D: this.d3d, TAPS: best ? q.taps : 4, SUNS: best ? q.suns : 3, FAST: best ? undefined : 1, AFAR: easy ? 1 : undefined }); }
  /** Builds shaders for other settings while the page goes on drawing with the ones it has, and takes them once they are all there: every material keeps the versions it had. Says no, and changes nothing, if this device cannot build them. */
  private async renew(to: () => void, back: () => void, build: () => void): Promise<boolean> {
    const { R } = this, had = new Set(R.info.programs), gl = R.getContext(), t = performance.now(); to(); build(); R.setRenderTarget(null); back(); const fresh = (R.info.programs ?? []).filter((p) => !had.has(p)) as unknown as { isReady(): boolean; program: WebGLProgram }[];
    if (this.blind) await rest(clamp(this.took * 2, 4000, 15000)); else while (!fresh.every((p) => p.isReady())) await rest(40);
    if (this.frames) await rest(clamp((performance.now() - t) / 4, 500, 5000)); // the graphics driver goes on working at them for a while, and whoever draws with them earlier waits half a second
    if (!fresh.every((p) => gl.getProgramParameter(p.program, gl.LINK_STATUS))) return false; to(); return true;
  }
  /** Has the land's full shader built in the background. Better machines get a plainer one with all the detail before it, which is there in less than half the time. near: the first of them is in use, all: the last is. The smallest cuts come in softly, if there is a picture already. */
  finish(): { near: Promise<void>; all: Promise<void> } {
    let come!: () => void, over = false; const near = new Promise<void>((r) => { come = r; });
    this.busy = this.busy.then(async () => {
      if (!this.easy) { come(); return; } const { q, R } = this, plain: Level = { ...q, taps: 4, suns: 3, fast: true };
      const get = async (to: Level) => { const ok = await this.renew(() => { if (!over) this.coat(to, false); }, () => this.coat(q, true), () => { R.setRenderTarget(this.post.main); R.compile(this.land, this.sun, this.scene); }); if (to === q) over = true; if (ok && this.easy) { this.easy = false; if (this.frames) this.since = performance.now(); } if (ok || over) come(); };
      const first = q.fast ? null : get(plain); await get(q); await first;
    });
    return { near, all: this.busy };
  }
  /** Asks more or less of this machine: 0, 1 or 2. The change comes once its shaders are built. */
  setLevel(n: number): Promise<void> {
    return (this.busy = this.busy.then(async () => {
      const { R, U } = this, q = this.asked(n), old = this.q, was = this.easy, post = makePost(R, U, q), get = (easy: boolean) => this.renew(() => { this.tune(q); this.coat(q, easy); }, () => { this.tune(old); this.coat(old, was); }, () => { R.setRenderTarget(post.main); R.compile(this.scene, this.sun); R.setRenderTarget(null); for (const p of post.passes) R.compile(p.scene, p.cam); });
      let easy = false; if (!(await get(false))) { easy = true; if (!(await get(true))) { post.dispose(); return; } }
      this.post.dispose(); this.shade.depthTexture?.dispose(); this.shade.dispose(); this.post = post; this.shade = this.shades(q); this.q = q; this.level = n; this.easy = easy; this.frames = 0; this.size(...this.wide);
    }));
  }
  private wide: [w: number, h: number, dpr: number, scale: number] = [4, 4, 1, 1];
  /** Fits the picture to the page. scale: how fine it is to be, 1 is the most its level has. */
  size(w: number, h: number, dpr: number, scale = 1): void {
    const { R, q } = this; this.wide = [w, h, dpr, scale]; R.setPixelRatio(finest(q, w, h, dpr) * scale); R.setSize(w, h, false); const x = this.canvas.width, y = this.canvas.height; this.post.size(x, y); this.cover.rt.setSize(x, y); if (!q.ao) this.post.clearAo();
  }
  /** Builds all shaders, side by side where the browser can. They need no land for that, so this can go on while one is being fetched. tell hears how many are done, from 0 to 1. Throws if this device cannot. */
  async warm(tell: (done: number) => void): Promise<void> {
    const { R, post, paints } = this, main = [this.land, ...paints.all.map((p) => stand(p.show)), stand(paints.lamp), stand(paints.beam)], jobs: [THREE.Object3D, THREE.WebGLRenderTarget | null][] = [...main.map((o): [THREE.Object3D, THREE.WebGLRenderTarget] => [o, post.main]), ...paints.all.map((p): [THREE.Object3D, THREE.WebGLRenderTarget] => [stand(p.shade), this.shade]), [this.cover.scene, this.cover.rt], ...[this.field.pass, this.mac.pass, ...post.passes].map((p): [THREE.Object3D, null] => [p.scene, null])];
    const t = performance.now(), gl = R.getContext(), asked = new Set<unknown>(); let n = 0;
    /** What is wrong with those built since it was last asked, if anything. */
    const fault = (): string => { let why = ''; for (const p of R.info.programs ?? []) { if (asked.has(p)) continue; asked.add(p); const g = (p as unknown as { program: WebGLProgram }).program; if (!gl.getProgramParameter(g, gl.LINK_STATUS) && !gl.isContextLost()) why = gl.getProgramInfoLog(g) || 'it does not say why'; } return why; };
    if (!this.blind) await Promise.all(jobs.map(([o, to]) => { R.setRenderTarget(to); return R.compileAsync(o, this.sun, this.scene).then(() => tell(++n / jobs.length)); }));
    else for (const [o, to] of [...jobs.slice(1), jobs[0]]) { // one after another, the land last: it takes as long as twenty others
      const build = async () => { R.setRenderTarget(to); R.compile(o, this.sun, this.scene); await rest(0); return fault(); }; let why = await build(); if (why && o === this.land) { this.easy = true; this.coat(this.q, true); why = await build(); }
      if (why) throw new Error('A shader does not work here: ' + why); tell((n += o === this.land ? 20 : 1) / (jobs.length + 19));
    }
    R.setRenderTarget(null); const why = fault(); if (why) throw new Error('A shader does not work here: ' + why); this.took = performance.now() - t;
  }
  /** Something changed that the wide shadows on the land depend on. */
  touch(): void { this.stale = true; }

  /** Puts the camera into the shaders, and the sun's own camera over the ground in view. */
  private look(v: View): void {
    const { U, q, sun, a, b, c, d: e } = this, { cam, eye: d, at } = v, ph = this.canvas.height, tn = 2 * Math.tan((cam.fov * Math.PI) / 360); if (Math.abs(v.vy - U.uVy.value) > 1e-4) this.stale = true; U.uVy.value = v.vy;
    U.uCam.value.copy(cam.position); U.uTurn.value.set(Math.cos(at.turn), Math.sin(at.turn)); U.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uIVP.value.copy(U.uVP.value).invert(); U.uPxA.value = tn / ph; U.uFogK.value.set(d * 1.5, Math.max(d * 2.4, 230), lerp(0.1, 0.92, ss(0, 0.8, at.k)), 2); U.uPx.value = 1 - ss(260, 800, d); U.uPen.value = lerp(0.42, 0.3, at.k); this.props.view(d, q.detail, ph / tn);
    if (this.frames % q.every) return; // slower machines redraw the shadows less often
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { a.set(i, j, 0.5).unproject(cam).sub(cam.position).normalize(); const r = Math.min(a.y < -0.02 ? cam.position.y / -a.y : 1e9, d * 2.1), X = cam.position.x + a.x * r, Z = cam.position.z + a.z * r; x0 = Math.min(x0, X); x1 = Math.max(x1, X); z0 = Math.min(z0, Z); z1 = Math.max(z1, Z); }
    const s = Math.min(760, Math.hypot(x1 - x0, z1 - z0) / 2 + 4), L = s * 1.6 + 120; b.set(clamp((x0 + x1) / 2, -W / 2, W / 2), 0, clamp((z0 + z1) / 2, -H / 2, H / 2)); sun.up.set(0, 1, 0); sun.position.copy(b).addScaledVector(U.uSun.value, L); sun.lookAt(b); sun.updateMatrixWorld(); const px = (2 * s) / q.shadow; c.setFromMatrixColumn(sun.matrixWorld, 0); e.setFromMatrixColumn(sun.matrixWorld, 1); const du = c.dot(b), dv = e.dot(b); sun.position.addScaledVector(c, Math.round(du / px) * px - du).addScaledVector(e, Math.round(dv / px) * px - dv); // moves in whole pixels, so shadows keep still
    sun.left = sun.bottom = -s; sun.right = sun.top = s; sun.near = 1; sun.far = L * 2; sun.updateProjectionMatrix(); sun.updateMatrixWorld(); U.uShM.value.multiplyMatrices(HALF, sun.projectionMatrix).multiply(sun.matrixWorldInverse); U.uShK.value.set(Math.max(0.1, px * 1.7) / (2 * s), 1, (px * 1.2 + 0.03) / (L * 2), px * 0.9 + 0.02);
  }
  /** One frame: t seconds on the clock, grow the year (0 is 1800, 1 is 1890), open how far the land is laid out (1.4: all there). now: a land that is being played has a clock of its own for what appears, and keeps the time of every town itself. */
  draw(v: View, t: number, grow: number, open: number, now?: number): void {
    const { R, U, scene, land, props, post } = this, { cam, eye, at } = v; U.uTime.value = t; U.uFine.value = this.easy ? 0 : clamp((performance.now() - this.since) / 1400, 0, 1); U.uGrow.value = grow; U.uNow.value = now ?? grow; if (now === undefined) for (const c of U.uTC.value) c.set(grow, grow); if (now === undefined) U.uWay.value.set(lerp(0.1, 0.17, grow), lerp(1.6, 0.5, grow), lerp(1.1, 0.3, grow)); else U.uWay.value.set(0.1, 4, 3.2); U.uOpen.value = open; this.look(v); props.move(t, grow, eye, at.x - W / 2, at.y - H / 2, at.turn);
    R.info.reset(); if (this.stale) { this.mac.draw(R); this.stale = false; }
    if (this.frames % this.q.every === 0) { land.visible = false; props.asShadows(() => { R.setRenderTarget(this.shade); R.setClearColor(0, 1); R.clear(); R.render(scene, this.sun); }); land.visible = true; }
    R.setRenderTarget(this.cover.rt); R.setClearColor(FAR, 1); R.clear(); R.render(this.cover.scene, cam); R.setRenderTarget(post.main); R.setClearColor(0, 1); R.clear(); R.render(scene, cam); post.draw(cam, eye, 8 * ss(0.45, 0.8, at.k), lerp(5, 0.75, ss(0, 0.7, at.k))); this.frames++;
  }
}

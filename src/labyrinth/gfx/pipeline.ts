// One frame, start to finish.
import * as THREE from 'three';
import type { Day } from '../day';
import type { World } from '../world';
import { BlockDraw, BlockField } from './blocks';
import { Pass, type U, flatCam, makeRT, noiseVolume, sendNoise } from './core';
import { Field } from './field';
import { Light } from './light';
import { Motes } from './motes';
import { Post } from './post';
import { SKYFILL, SKY_DEFS, Sky } from './sky';
import { stoneMaterials } from './stone';
import { bakeStone } from './stoneTex';
import { View } from './view';
import { AIR, FOG, WATER } from './water';

export interface Tier {
  name: string; budget: number; upscale: number; tex: number; aniso: number; lite: boolean; cuts: number[];
  shadow: number; block: number; filt: number; orbTaps: number; trace: number; slices: number; steps: number;
  map: number; ripple: number; hor: [number, number]; probes: [number, number]; rays: number;
  dome: number; clouds: number; cloudSteps: number; tiles: number; pano: [number, number]; mesh: [number, number];
  mirror: number; refl: number; fogK: number; fogN: number; fogO: number;
  lens: number; bits: number; motes: number; // blur taps, flying things at once, dust in the air
}
const ultra: Tier = {
  name: 'ultra', budget: 5.2e6, upscale: 1, tex: 2048, aniso: 16, lite: false, cuts: [420, 150, 42],
  shadow: 4096, block: 10, filt: 16, orbTaps: 6, trace: 12, slices: 3, steps: 5,
  map: 1024, ripple: 256, hor: [1024, 256], probes: [128, 6], rays: 8,
  dome: 512, clouds: 1024, cloudSteps: 56, tiles: 16, pano: [8192, 512], mesh: [4096, 768],
  mirror: 0.7, refl: 3, fogK: 2, fogN: 28, fogO: 14, lens: 64, bits: 9000, motes: 1500,
};
export const TIERS: Record<string, Tier> = {
  ultra,
  high: { ...ultra, name: 'high', budget: 2.6e6, block: 8, filt: 12, orbTaps: 4, trace: 8, slices: 2, steps: 4, probes: [96, 5], shadow: 3072, clouds: 768, mirror: 0.5, refl: 2, fogN: 20, fogO: 10, pano: [8192, 512], lens: 44, bits: 6000, motes: 900 },
  medium: { ...ultra, name: 'medium', budget: 1.35e6, tex: 1024, aniso: 8, lite: true, cuts: [340, 130, 40], shadow: 2048, block: 5, filt: 8, orbTaps: 3, trace: 0, slices: 1, steps: 4, map: 512, ripple: 128, hor: [512, 128], probes: [64, 4], rays: 4, dome: 256, clouds: 512, cloudSteps: 30, tiles: 16, pano: [4096, 256], mesh: [2048, 384], mirror: 0.45, refl: 1, fogK: 3, fogN: 14, fogO: 7, lens: 26, bits: 2600, motes: 360 },
  low: { ...ultra, name: 'low', budget: 0.8e6, tex: 1024, aniso: 4, lite: true, cuts: [420, 170, 60], shadow: 1536, block: 4, filt: 6, orbTaps: 2, trace: 0, slices: 1, steps: 3, map: 512, ripple: 128, hor: [512, 128], probes: [48, 4], rays: 4, dome: 128, clouds: 384, cloudSteps: 22, tiles: 16, pano: [4096, 256], mesh: [2048, 384], mirror: 0.4, refl: 1, fogK: 4, fogN: 10, fogO: 6, lens: 14, bits: 1400, motes: 160 },
};

function gbuffer(w: number, h: number) {
  const rt = new THREE.WebGLRenderTarget(w, h, { count: 4, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, stencilBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
  const n = rt.textures[1]; n.type = 'UNSIGNED_INT_2_10_10_10_REV' as unknown as THREE.TextureDataType; n.internalFormat = 'RGB10_A2';
  const v = rt.textures[3]; v.type = THREE.HalfFloatType; v.format = THREE.RGFormat;
  const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; rt.depthTexture = d;
  return rt;
}
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const ref = <T>(v: T) => ({ value: v });

/** `cut`: the camera is somewhere new. `jump`: so is the time. */
export interface Shot { cam: THREE.PerspectiveCamera; cut: boolean; jump: boolean; dt: number }

export class Pipeline {
  readonly r: THREE.WebGLRenderer;
  readonly sky: Sky; readonly field: Field; readonly light: Light; readonly post: Post; readonly blocks: BlockField; readonly motes: Motes;
  readonly view = new View(false); readonly mir = new View(true);
  w = 1; h = 1; outW = 1; outH = 1; scale = 1;
  private g = gbuffer(4, 4); private mg = gbuffer(4, 4);
  private lit = makeRT(4, 4); private wet = makeRT(4, 4); private air = makeRT(4, 4); private mlit = makeRT(4, 4); private ao = makeRT(4, 4, { format: THREE.RGFormat, filter: THREE.NearestFilter }); private ao2 = makeRT(4, 4, { format: THREE.RGFormat, filter: THREE.NearestFilter }); private fog = makeRT(4, 4);
  private dMain: BlockDraw; private dMir: BlockDraw; private dShadow: BlockDraw; private dHgt: BlockDraw;
  private p!: Record<'ao' | 'aoBlur' | 'light' | 'mlight' | 'sky' | 'msky' | 'water' | 'fog' | 'air', Pass>;
  private t = { uTime: ref(0), uFrame: ref(0), uFogK: ref(2), uMist: ref(new THREE.Vector4()), uWind: ref(1), uBio: ref(0), uDeep: ref(new THREE.Vector3(0.007, 0.040, 0.052)), uSunSpec: ref(1), uOrbLum: ref(new THREE.Vector3()), uOrbT: ref(0), uLakeLod: ref(6), uPanoPx: ref(new THREE.Vector2()), uStarPx: ref(0.001) };
  private tx = { uG0: ref<THREE.Texture | null>(null), uG1: ref<THREE.Texture | null>(null), uG2: ref<THREE.Texture | null>(null), uDepth: ref<THREE.Texture | null>(null), uVel: ref<THREE.Texture | null>(null), uAO: ref<THREE.Texture | null>(null), uLit: ref<THREE.Texture | null>(null), uCol: ref<THREE.Texture | null>(null), uFog: ref<THREE.Texture | null>(null), uMir: ref<THREE.Texture | null>(null), uMirD: ref<THREE.Texture | null>(null), aoRaw: ref<THREE.Texture | null>(null) };
  private mx = { uG0: ref<THREE.Texture | null>(null), uG1: ref<THREE.Texture | null>(null), uG2: ref<THREE.Texture | null>(null), uDepth: ref<THREE.Texture | null>(null) };
  private frame = 0; private camO = new THREE.OrthographicCamera(); private sun = new THREE.Vector3(); private moon = new THREE.Vector3(); private moonE = new THREE.Vector3(); private key = new THREE.Vector3();
  cutNext = true;

  constructor(canvas: HTMLCanvasElement, readonly world: World, readonly tier: Tier) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance' }));
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false; r.debug.checkShaderErrors = location.hostname === 'localhost'; // (asking makes the browser wait for each one)
    const q = tier, noise = noiseVolume(64, q.lite), noises: U = { uNoise: { value: noise.all }, uNoiseV: { value: noise.v } }; sendNoise(r, noise);
    const tex = bakeStone(r, q.tex, Math.min(q.aniso, r.capabilities.getMaxAnisotropy()));
    this.sky = new Sky(r, noise, { dome: q.dome, clouds: q.clouds, steps: q.cloudSteps, pano: q.pano, mesh: q.mesh, tiles: q.tiles });
    this.blocks = new BlockField(world.B, q.lite);
    const domeLod = Math.log2(q.dome) - 3;
    this.light = new Light(r, { shadow: q.shadow, block: q.block, filt: q.filt, orbTaps: q.orbTaps, trace: q.trace, slices: q.slices, steps: q.steps, domeLod });
    this.t.uLakeLod.value = domeLod + 0.5;
    this.field = new Field(r, { map: q.map, ripple: q.ripple, hor: q.hor, probes: q.probes, rays: q.rays }, { ...this.light.u, uNoiseV: noises.uNoiseV }, this.sky.u.uDome);
    const shared: U = { uBlk: { value: this.blocks.tex }, ...noises, uTime: this.t.uTime };
    const mats = stoneMaterials(shared, tex, this.view.u, this.mir.u, this.light.shadowVP, this.field.mapVP);
    const G = this.blocks.geos, all = [G.hi, G.mid, G.low, G.tiny], n = world.B.n;
    this.dMain = new BlockDraw(all, n, [mats.main, mats.main, mats.far, mats.far]);
    this.dMir = new BlockDraw([G.mid, G.low, G.tiny], n, [mats.mirror]);
    this.dShadow = new BlockDraw([G.low], n, [mats.shadow]); this.dHgt = new BlockDraw([G.tiny], n, [mats.height]);
    const F = this.field.u, S = this.sky.u, T = this.t, X = this.tx, V = this.view.u, M = this.mir.u, defs = this.field.defs;
    const frameU = { uFrame: T.uFrame, uDome: S.uDome };
    this.post = new Post(r, { taps: q.lens, lite: q.lite, half: q !== ultra }, V, X.uCol, X.uDepth, X.uVel, T.uFrame);
    this.motes = new Motes(q.bits, q.motes, { ...F, ...V, uDepth: X.uDepth, uDome: S.uDome, uLakeLod: T.uLakeLod, ...noises });
    this.motes.ripple = (x, z, a, b) => this.field.splash(x, z, a, b);
    const ao = this.light.aoPasses(V, { uDepth: X.uDepth, uG1: X.uG1 }, T.uFrame, X.aoRaw);
    this.p = {
      ao: ao.ao, aoBlur: ao.blur,
      light: this.light.pass(false, { ...F, ...V, ...X, ...frameU }, defs), mlight: this.light.pass(true, { ...F, ...M, ...this.mx, ...frameU }, defs),
      sky: new Pass(SKYFILL, { ...S, ...V, uDepth: X.uDepth, uPanoPx: T.uPanoPx, uStarPx: T.uStarPx }, { defines: SKY_DEFS, name: 'sky' }),
      msky: new Pass(SKYFILL, { ...S, ...M, uDepth: this.mx.uDepth, uPanoPx: T.uPanoPx, uStarPx: T.uStarPx }, { defines: { ...SKY_DEFS, NOSUN: 1 }, name: 'sky-mirror' }),
      water: new Pass(WATER, { ...F, ...V, ...X, ...T, ...frameU, ...noises, uMirVP: M.uVP }, { defines: { REFL: q.refl, MAPN: q.map }, name: 'water' }),
      fog: new Pass(FOG.replace('uniform vec4 uMist;', 'uniform vec4 uMist; uniform float uFogK;'), { ...F, ...V, ...X, ...T, ...frameU, ...noises }, { defines: { FOGN: q.fogN, FOGO: q.fogO }, name: 'fog' }),
      air: new Pass(AIR.replace('uniform vec4 uOrb;', 'uniform vec4 uOrb; uniform float uFogK;'), { ...F, ...V, ...X, ...T, ...noises, uMeter: this.post.met }, { name: 'air' }),
    };
  }

  /** Build all the shaders before the first picture, side by side where the browser can. */
  async warm(on: (done: number) => void) {
    const s = [...Pass.made].map((p) => [p.scene, flatCam] as const), all: (readonly [THREE.Scene, THREE.Camera])[] = [...[this.dMain, this.dMir, this.dShadow, this.dHgt].map((d) => [d.scene, this.camO] as const), [this.motes.scene, this.camO], ...s]; let n = 0;
    await Promise.all(all.map(([sc, c]) => this.r.compileAsync(sc, c).then(() => on(++n / all.length))));
  }

  resize(cssW: number, cssH: number, dpr: number, scale = this.scale) {
    // The picture is drawn at the size the budget allows and rebuilt at the size of the screen.
    this.scale = scale; const full = Math.min(dpr, 2.5), px = cssW * cssH * full * full, k = Math.min(1, Math.sqrt((this.tier.budget * 1.6) / px));
    this.outW = Math.max(16, Math.round(cssW * full * k)); this.outH = Math.max(16, Math.round(cssH * full * k));
    const s = Math.min(1, Math.sqrt(this.tier.budget / (this.outW * this.outH))) * scale, w = (this.w = Math.max(16, Math.round((this.outW * s) / 2) * 2)), h = (this.h = Math.max(16, Math.round((this.outH * s) / 2) * 2));
    this.r.setSize(this.outW, this.outH, false);
    const mw = Math.round(w * this.tier.mirror), mh = Math.round(h * this.tier.mirror), fk = this.tier.fogK;
    this.g.setSize(w, h); this.mg.setSize(mw, mh); this.mlit.setSize(mw, mh);
    for (const t of [this.lit, this.wet, this.air]) t.setSize(w, h);
    this.ao.setSize(w >> 1, h >> 1); this.ao2.setSize(w >> 1, h >> 1); this.fog.setSize(Math.ceil(w / fk), Math.ceil(h / fk)); this.t.uFogK.value = fk;
    this.post.resize(this.outW, this.outH); this.cutNext = true;
  }

  private hour = 0;
  render(shot: Shot, day: Day, target: THREE.WebGLRenderTarget | null = null) {
    const { r, world: W, sky, field, light, t: T, tx: X, mx: MX } = this, { cam, dt } = shot, cut = shot.cut || this.cutNext, L = light.u; this.cutNext = false; r.info.reset();
    if (cut && W.clock - this.hour > 3600) { this.hour = W.clock; this.motes.clear(); } // start the shaders' clock again now and then, behind a cut, so it never grows coarse
    const now = W.clock - this.hour; this.frame++; T.uFrame.value = this.frame % 65536; T.uTime.value = now; T.uOrbT.value = W.clock;
    const B = this.blocks; B.upload(W);
    // ---- the lights
    day.set(W.cycle); day.sun(W.t, this.sun); day.moon(W.t, this.moon); const look = day.air(W.t), mu = day.moonUp(W.t); this.moonE.set(0.062, 0.076, 0.105).multiplyScalar(mu);
    sky.ahead = (d, s, m) => { day.sun(W.t + d, s); day.moon(W.t + d, m); };
    sky.update(W.clock, this.sun, this.moon, 17, this.moonE, W.t / W.cycle.length);
    const sunUp = this.sun.y > -0.008; this.key.copy(sunUp ? sky.sunG : sky.moonG); light.aim(sunUp ? this.sun : this.moon.y > 0.03 ? this.moon : this.sun, sunUp || this.moon.y > 0.03 ? this.key : this.key.set(0, 0, 0), sunUp ? 0.0078 : 0.0086); T.uSunSpec.value = sunUp ? 1 : 0.3;
    const o = W.orb, I = o.on ? 21 * o.power : 0; L.uOrb.value.set(o.x, o.y, o.z, 0.42); L.uOrbCol.value.set(1, 0.60, 0.27).multiplyScalar(I); T.uOrbLum.value.set(1, 0.66, 0.34).multiplyScalar(I * 1.8); L.uGlowK.value = 1.1; L.uCausK.value = sunUp ? 1 : 0.45;
    T.uMist.value.set(look.mistLow, look.mistH, look.haze, look.patch); T.uWind.value = look.wind; T.uBio.value = look.bio * 0.075;
    const G = this.post.u, nt = look.night; (G.uTint.value as THREE.Vector3).set(1 - 0.05 * nt, 1, 1 + 0.07 * nt); (G.uShade.value as THREE.Vector3).set(-0.010 * nt, 0, 0.020 * nt); // nights lean blue in the shadows
    // ---- maps seen from above
    B.raised(this.dHgt, W, -0.215); field.heights(this.dHgt.scene, this.camO);
    field.water(Math.min(dt, 0.05), W.clock, o, o.on && o.far < 0.3 ? 1 : 0, o.on && o.far < 0.3 ? look.night : 0);
    if (o.on) field.horizon(L.uOrb.value);
    B.raised(this.dShadow, W, -0.1); light.drawShadow(this.dShadow.scene, this.camO);
    field.light(cut ? 0.4 : 1 - Math.exp(-dt * 5.5));
    if (cut) for (let i = 0; i < 8; i++) field.light(0.3);
    // ---- the picture
    const n = 16, i = (this.frame % n) + 1, jx = halton(i, 2) - 0.5, jy = halton(i, 3) - 0.5;
    this.view.set(cam, this.w, this.h, jx, jy, cut); this.mir.set(cam, this.mg.width, this.mg.height, jx, jy, cut, 0.86);
    T.uPanoPx.value.set(this.view.u.uPxAng.value / (Math.PI * 2), this.view.u.uPxAng.value / 0.176); T.uStarPx.value = Math.max(0.00055, this.view.u.uPxAng.value * 0.95);
    // the lake's mirror first
    MX.uG0.value = this.mg.textures[0]; MX.uG1.value = this.mg.textures[1]; MX.uG2.value = this.mg.textures[2]; MX.uDepth.value = this.mg.depthTexture;
    const clear = (t: THREE.WebGLRenderTarget) => { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(true, true, false); };
    B.cull(this.dMir, this.mir, W, this.tier.cuts.slice(1), true); clear(this.mg); r.render(this.dMir.scene, this.camO);
    this.p.mlight.render(r, this.mlit); this.p.msky.render(r, this.mlit);
    X.uMir.value = this.mlit.texture; X.uMirD.value = this.mg.depthTexture;
    // stones
    X.uG0.value = this.g.textures[0]; X.uG1.value = this.g.textures[1]; X.uG2.value = this.g.textures[2]; X.uVel.value = this.g.textures[3]; X.uDepth.value = this.g.depthTexture;
    B.cull(this.dMain, this.view, W, this.tier.cuts, false); clear(this.g); r.render(this.dMain.scene, this.camO);
    this.p.ao.render(r, this.ao); X.aoRaw.value = this.ao.texture; this.p.aoBlur.render(r, this.ao2); X.uAO.value = this.ao2.texture;
    this.p.light.render(r, this.lit); this.p.sky.render(r, this.lit); X.uLit.value = this.lit.texture;
    this.p.water.render(r, this.wet); X.uCol.value = this.wet.texture;
    this.p.fog.render(r, this.fog); X.uFog.value = this.fog.texture; this.p.air.render(r, this.air); X.uCol.value = this.air.texture;
    this.motes.update(W, this.view.pos, now, dt, look, shot.jump); this.motes.draw(r, this.air);
    this.post.render(cut, 1 - Math.exp(-dt * 1.6), target, this.outW > this.w * 1.05 ? 2.9 : 2.2);
    r.setRenderTarget(null);
  }
  get counts() { return { main: this.dMain.counts, mirror: this.dMir.counts, shadow: this.dShadow.counts, hgt: this.dHgt.counts, tris: this.r.info.render.triangles, calls: this.r.info.render.calls }; }
}

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { merge, paint, place } from '../rotwave/models';
import {
  CELL, GEN, HALF_W, LAUNCH, NODE_R, type Kind, type Theme, type Track,
  buildGrid, checkRun, dayKey, finishOf, genGate, genTrack, hash, heightAt, inWorld, near, remaining, rng, roadDist, routeLine, shiftDay, startOf, trackNum, waterLevel,
} from './track';
import { type Bike, type Ev, type Input, DT, SAMPLE_EVERY, newBike, noInput, speedOf, step, wrap } from './sim';
import { type Sample, MAX_SAMPLES, SAMPLE_MS, decode, encode, stepsToMs } from './path';
import {
  type Look, FLAME_POS, FORK_PIVOT, FRONT_AXLE, HAIRS, HAIR_COLORS, HATS, HIPS, REAR_AXLE, SKINS,
  bodyParts, forkParts, frameParts, packLook, unpackLook, upperParts, wheelGeo,
} from './rider';

// ---------------------------------------------------------------- basics

const PALETTE = [0xff5a3c, 0x3ca0ff, 0xffd23c, 0x4fd17a, 0xc65cff, 0xff7ac8, 0x2ee6d6, 0xff9f1c, 0x8f9bff, 0xf0f0f0, 0x7a4cff, 0xa4e83c];
const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function fmt(ms: number, dec = 2) {
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(dec).padStart(dec + 3, '0')}`;
}

const cleanName = (raw: string) => {
  const s = raw.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  return s.length >= 3 && s.length <= 14 ? s : null;
};

// ---------------------------------------------------------------- save

interface Save { rbest: Record<string, { ms: number; path: string }>; id: string; name: string; color: number; look: number; ghosts: boolean; muted: boolean; best: Record<string, { ms: number; path: string }> }
// The key is Moto Maze's, so riders keep their name and look (the other dailies read it too). Rally bests live in `rbest`.
const SAVE_KEY = 'motomaze.v1';
function loadSave(): Save {
  let s: Partial<Save> = {};
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') ?? {}; } catch { /* private mode */ }
  const id = typeof s.id === 'string' && /^[a-z0-9]{8,40}$/.test(s.id)
    ? s.id
    : Array.from({ length: 16 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
  return {
    id,
    name: typeof s.name === 'string' ? s.name : '',
    color: Number.isInteger(s.color) ? (s.color as number) % PALETTE.length : Math.floor(Math.random() * PALETTE.length),
    // look = hat, hair, hair colour and skin packed into one number (see rider.ts); new riders start in a helmet
    look: Number.isInteger(s.look) ? packLook(unpackLook(s.look as number))
      : packLook({ hat: 0, hair: Math.floor(Math.random() * HAIRS.length), hairColor: Math.floor(Math.random() * HAIR_COLORS.length), skin: Math.floor(Math.random() * SKINS.length) }),
    ghosts: s.ghosts !== false,
    muted: !!s.muted,
    best: {},
    rbest: s.rbest && typeof s.rbest === 'object' ? s.rbest : {},
  };
}
const save = loadSave();
/** What the server stores as a rider's colour: palette index plus look, so replays show everyone's outfit. */
const colorCode = () => save.color + PALETTE.length * save.look;
const lookOf = (code: number) => unpackLook(Math.floor(code / PALETTE.length));
/** Key for a day's best: it carries the generator's version, so an older park's time never ghosts a new one. */
const bk = (day: string) => `${GEN}:${day}`;
function persist() {
  const keep = [bk(dayKey()), bk(dayKey(Date.now() - 864e5))];
  for (const k of Object.keys(save.rbest)) if (!keep.includes(k)) delete save.rbest[k];
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ }
}
persist();

// ---------------------------------------------------------------- renderer

const host = $('game');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// Phones: fewer pixels and a smaller shadow map keep the frame rate (and steering) smooth.
const PHONE = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio, PHONE ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// No tone mapping: this is a cartoon, and its colours should land on screen exactly as painted.
renderer.toneMapping = THREE.NoToneMapping;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const FOG = 0xf4ae86; // each day's theme sets its own sky, fog and light: see applyTheme
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.Fog(FOG, 50, 210);
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2400);

// The sky: a dome shaded per pixel. Three bands of colour, a sun disc with a soft glow round it, and a
// brighter haze low down on the sun's side.
const skyU = {
  top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() },
  sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() },
};
{
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 top, mid, low, sunDir, sunCol; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = h > 0.15 ? mix(mid, top, clamp((h - 0.15) / 0.6, 0.0, 1.0)) : mix(low, mid, clamp((h + 0.05) / 0.2, 0.0, 1.0));
        float s = max(dot(d, sunDir), 0.0);
        c += sunCol * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.5) * (1.0 - smoothstep(0.0, 0.7, h) * 0.5); // glow
        c = mix(c, mix(c, sunCol * 1.4, 0.35), step(0.9935, s)); // a pale ring round it
        c = mix(c, sunCol * 2.2 + 0.25, step(0.9968, s)); // the disc: big, flat and bright
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);
  scene.userData.sky = sky;
}

const hemi = new THREE.HemisphereLight(0xffe4cc, 0x5a3a4e, 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffdcb0, 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(PHONE ? 1024 : 2048, PHONE ? 1024 : 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const SUN_OFF = new THREE.Vector3(38, 70, 22); // where the sun stands; each theme moves it
let shadowSpan = 0;
function setShadow(focus: THREE.Vector3, span: number) {
  sun.target.position.copy(focus);
  sun.position.copy(focus).add(SUN_OFF);
  if (span !== shadowSpan) {
    shadowSpan = span;
    const c = sun.shadow.camera;
    c.left = -span; c.right = span; c.top = span; c.bottom = -span; c.near = 1; c.far = 260;
    c.updateProjectionMatrix();
  }
}

// Cel shading: light falls on everything in a few flat steps rather than a smooth fade.
const RAMP = (() => {
  const t = new THREE.DataTexture(new Uint8Array([105, 165, 215, 255]), 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const toon = (o: THREE.MeshToonMaterialParameters = {}) => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP, ...o });
const MAT = toon();
// the road lies a hand's width above the ground it is draped on; the offset stops the two fighting
const ROAD_MAT = toon({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const TAPE_MAT = toon({ side: THREE.DoubleSide });
const RAMP_MAT = toon({ side: THREE.DoubleSide });
// Shared clock for everything that moves in a shader (grass and trees in the wind, water, lava).
const uTime = { value: 0 };
/** Trees: each vertex carries how far it may sway (its height up the trunk); rocks carry 0. */
const PROP_MAT = toon();
PROP_MAT.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = uTime;
  sh.vertexShader = 'attribute float sway;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n  float ph = uTime * 1.3 + position.x * 0.35 + position.z * 0.3;\n  transformed.x += sin(ph) * sway * 0.04;\n  transformed.z += cos(ph * 0.8) * sway * 0.03;');
};
/** Grass tufts: one instanced mesh, each blade bending from its root. */
const GRASS_MAT = toon({ vertexColors: false, side: THREE.DoubleSide });
GRASS_MAT.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = uTime;
  sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n  float gp = uTime * 2.2 + instanceMatrix[3].x * 0.4 + instanceMatrix[3].z * 0.33;\n  transformed.x += sin(gp) * 0.22 * position.y;\n  transformed.z += cos(gp * 0.7) * 0.14 * position.y;');
};
// Bikes and riders: cel-shaded like the rest, with an ink line round them (see INK below).
const RIG_MAT = toon();
const GHOST_MAT = toon({ transparent: true, opacity: 0.45, depthWrite: false });

// Ink outlines: each outlined mesh is drawn a second time, inside out and a little fatter, in near-black.
// The fattening pushes every corner out along the average of the faces that meet there, so the line has no gaps.
function inkMat(width: number) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { w: { value: width }, ink: { value: new THREE.Color(0x1d1a26) } }]),
    vertexShader: `attribute vec3 onorm; attribute float sway; uniform float w, uTime;
      #include <fog_pars_vertex>
      void main() {
        // the line keeps roughly the same weight on screen: fatter in the world the further off it is
        float far = -(modelViewMatrix * vec4(position, 1.0)).z;
        vec3 p = position + onorm * w * (1.0 + far * 0.045);
        float ph = uTime * 1.3 + position.x * 0.35 + position.z * 0.3;
        p.x += sin(ph) * sway * 0.04; p.z += cos(ph * 0.8) * sway * 0.03;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 ink;
      #include <fog_pars_fragment>
      void main() { gl_FragColor = vec4(ink, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uTime = uTime;
  return m;
}
const INK_RIG = inkMat(0.02), INK_PROP = inkMat(0.06);
/** Give a geometry the averaged corner directions the ink line is pushed out along. */
function inked<G extends THREE.BufferGeometry>(g: G): G {
  const p = g.attributes.position, n = g.attributes.normal;
  const sum = new Map<string, [number, number, number]>();
  const keys: string[] = new Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 400)},${Math.round(p.getY(i) * 400)},${Math.round(p.getZ(i) * 400)}`;
    keys[i] = k;
    const a = sum.get(k);
    if (a) { a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); } else sum.set(k, [n.getX(i), n.getY(i), n.getZ(i)]);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const a = sum.get(keys[i])!, l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
  }
  g.setAttribute('onorm', new THREE.BufferAttribute(out, 3));
  return g;
}
/** The inside-out copy that makes a mesh's outline. */
function outline(mesh: THREE.Mesh, mat: THREE.ShaderMaterial) {
  const o = new THREE.Mesh(mesh.geometry, mat);
  o.userData.ink = true;
  mesh.add(o);
  return o;
}



// Desktop gets a finishing pass: glow round anything brighter than white, then a soft dark edge to the frame.
// Phones skip it and draw straight to the screen: the frame rate matters more there.
let composer: EffectComposer | null = null;
let bloom: UnrealBloomPass | null = null;
if (!PHONE) {
  try {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 0.92);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tDiffuse, vUv);
          float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          c.rgb = mix(vec3(l), c.rgb, 1.18); // a touch more colour
          vec2 q = vUv - 0.5;
          c.rgb *= 1.0 - dot(q, q) * 0.55; // vignette
          gl_FragColor = c;
        }`,
    }));
  } catch { composer = null; bloom = null; }
}
function draw() {
  if (composer) composer.render(); else renderer.render(scene, camera);
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- bike models

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, n: number) => new THREE.CylinderGeometry(a, b, h, n);
const HALF = Math.PI / 2;

// fat cartoon tyres: the wheel is widened after it's built
const WHEEL_GEO = inked(merge(wheelGeo()).scale(1.5, 1.04, 1.04));
const FLAME_GEO = new THREE.ConeGeometry(0.13, 0.9, 6).rotateX(-HALF).translate(0, 0, -0.45);
const FLAME_MAT = new THREE.MeshBasicMaterial({ color: 0x7ff6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });

interface Rig { upper?: THREE.Group; root: THREE.Group; pitch: THREE.Group; roll: THREE.Group; fork?: THREE.Group; wf?: THREE.Mesh; wr?: THREE.Mesh; flame: THREE.Mesh; label?: THREE.Sprite; body: THREE.Mesh }

function makeRig(color: number, look: Look, ghost: boolean, name?: string, mat: THREE.Material = RIG_MAT): Rig {
  const root = new THREE.Group(), pitch = new THREE.Group(), roll = new THREE.Group();
  root.add(pitch);
  pitch.add(roll);
  let body: THREE.Mesh, fork: THREE.Group | undefined, wf: THREE.Mesh | undefined, wr: THREE.Mesh | undefined, upper: THREE.Group | undefined;
  if (ghost) {
    // One draw call per ghost: everything merged.
    const fp = forkParts(color).map((g) => g.translate(...FORK_PIVOT));
    const wa = WHEEL_GEO.clone().translate(...REAR_AXLE), wb = WHEEL_GEO.clone().translate(0, 0.36, 0.8);
    wa.deleteAttribute('onorm'); wb.deleteAttribute('onorm');
    body = new THREE.Mesh(merge([...frameParts(color, look), ...fp, wa, wb]), GHOST_MAT);
    roll.add(body);
  } else {
    body = new THREE.Mesh(inked(merge(bodyParts(color))), mat);
    // the rider's top half hangs on a pivot at the hips, so it can lean and tuck
    upper = new THREE.Group();
    upper.position.set(...HIPS);
    const top = new THREE.Mesh(inked(merge(upperParts(color, look)).translate(-HIPS[0], -HIPS[1], -HIPS[2])), mat);
    upper.add(top);
    fork = new THREE.Group();
    fork.position.set(...FORK_PIVOT);
    fork.add(new THREE.Mesh(inked(merge(forkParts(color))), mat));
    wf = new THREE.Mesh(WHEEL_GEO, mat);
    wf.position.set(...FRONT_AXLE);
    fork.add(wf);
    wr = new THREE.Mesh(WHEEL_GEO, mat);
    wr.position.set(...REAR_AXLE);
    roll.add(body, upper, fork, wr);
    for (const o of [body, top, wf, wr, fork.children[0] as THREE.Mesh]) { o.castShadow = true; outline(o, INK_RIG); }
  }
  body.castShadow = true;
  const flame = new THREE.Mesh(FLAME_GEO, FLAME_MAT);
  flame.position.set(...FLAME_POS);
  flame.rotation.x = -0.4;
  flame.visible = false;
  roll.add(flame);
  let label: THREE.Sprite | undefined;
  if (name) {
    label = makeLabel(name, color);
    root.add(label);
  }
  return { upper, root, pitch, roll, fork, wf, wr, flame, label, body };
}

function makeLabel(text: string, color: number) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '700 34px Rubik, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = Math.min(250, g.measureText(text).width + 30);
  g.fillStyle = 'rgba(20,12,26,0.72)';
  g.beginPath();
  g.roundRect(128 - w / 2, 8, w, 48, 14);
  g.fill();
  g.fillStyle = css(color);
  g.fillRect(128 - w / 2 + 10, 26, 10, 12);
  g.fillStyle = '#fff4e8';
  g.fillText(text, 136, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false }));
  s.scale.set(4, 1, 1);
  s.position.y = 2.9;
  s.renderOrder = 5;
  return s;
}

function disposeRig(r: Rig) {
  r.root.removeFromParent();
  r.body.geometry.dispose();
  if (r.upper) (r.upper.children[0] as THREE.Mesh).geometry.dispose();
  if (r.fork) ((r.fork.children[0] as THREE.Mesh).geometry).dispose();
  if (r.label) { (r.label.material as THREE.SpriteMaterial).map?.dispose(); r.label.material.dispose(); }
}

/** Pose a rig from a state. tumble > 0 spins it like a wipeout. */
function poseRig(r: Rig, x: number, y: number, z: number, h: number, pitch: number, lean: number, crashed: boolean, tumble: number) {
  r.root.position.set(x, y + (crashed ? 0.45 : 0) + 0.07, z); // tyres sit on the road surface, which is drawn a little proud of the ground
  r.root.rotation.y = h;
  r.pitch.rotation.x = -pitch - (crashed ? tumble * 0.7 : 0);
  r.roll.rotation.z = lean + (crashed ? tumble : 0);
}

// ---------------------------------------------------------------- world

let world: THREE.Group | null = null;
let boostTex: THREE.CanvasTexture | null = null;
let finishBeam: THREE.Mesh | null = null;
let waterMesh: THREE.Mesh | null = null;

function checkerTex(n: number, a: string, b: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const s = 128 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * s, j * s, s, s); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

function makeBoostTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d3b45';
  g.fillRect(0, 0, 64, 128);
  g.fillStyle = '#3ef0ff';
  for (let k = 0; k < 2; k++) {
    const y = k * 64;
    g.beginPath();
    g.moveTo(6, y + 40); g.lineTo(32, y + 14); g.lineTo(58, y + 40); g.lineTo(58, y + 54); g.lineTo(32, y + 28); g.lineTo(6, y + 54);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 2);
  return t;
}

/** A flat-shaded mesh from loose triangles: positions and one colour per corner. */
function triMesh(pos: number[], col: number[], mat: THREE.Material = MAT) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, mat);
}

/** One roadside thing, built at the origin standing on y = 0. */
// A tuft: three blades fanned from one root.
const TUFT_GEO = (() => {
  const pos: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, c = Math.cos(a), s2 = Math.sin(a), lean = 0.28;
    pos.push(-s2 * 0.09, 0, c * 0.09, s2 * 0.09, 0, -c * 0.09, c * lean, 1, s2 * lean);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
})();

function propParts(kind: string, s: number, r: () => number): THREE.BufferGeometry[] {
  const cone = (rad: number, h: number, n: number) => new THREE.ConeGeometry(rad, h, n);
  switch (kind) {
    case 'cactus': {
      const hh = (2.2 + r() * 2.2) * s, side = r() < 0.5 ? 1 : -1;
      // a fat round saguaro: trunk and one arm, each with a domed top
      const pill = (rad: number, len: number) => new THREE.CapsuleGeometry(rad, len, 4, 10);
      return [
        paint(place(pill(0.42, hh - 0.84), [0, hh / 2, 0]), 0x5fae4e, 0.03, r),
        paint(place(pill(0.26, 0.5), [side * 0.62, hh * 0.47, 0], [0, 0, HALF]), 0x5fae4e, 0.03, r),
        paint(place(pill(0.27, 0.8), [side * 0.92, hh * 0.47 + 0.5, 0]), 0x6cbc58, 0.03, r),
      ];
    }
    case 'pine': case 'snowpine': case 'maple': {
      const hh = (5 + r() * 4) * s;
      const leaf = kind === 'pine' ? [0x2f6b3c, 0x3a7d45, 0x286034] : kind === 'snowpine' ? [0x3f6f5a, 0xf2f6fb, 0xe3edf5] : [0xe0622a, 0xf0a030, 0xc23a2a];
      const parts = [paint(place(cyl(0.22 * s, 0.34 * s, hh * 0.45, 6), [0, hh * 0.22, 0]), 0x6a4a32, 0.12, r)];
      if (kind === 'maple') {
        const c = leaf[Math.floor(r() * 3)];
        // a round lollipop canopy, in two puffs
        parts.push(paint(place(new THREE.IcosahedronGeometry(hh * 0.34, 2), [0, hh * 0.64, 0], [0, 0, 0], [1, 0.88, 1]), c, 0, r));
        parts.push(paint(place(new THREE.IcosahedronGeometry(hh * 0.22, 2), [hh * 0.2, hh * 0.86, 0.2]), c, 0, r));
      } else {
        for (let k = 0; k < 3; k++) parts.push(paint(place(cone((2.1 - k * 0.5) * s, hh * 0.4, 10), [0, hh * (0.42 + k * 0.2), 0], [0, r() * 3, 0]), leaf[kind === 'snowpine' ? (k === 0 ? 0 : 1 + (k % 2)) : k], 0.12, r));
      }
      return parts;
    }
    case 'palm': {
      const hh = (5 + r() * 3) * s, lean = (r() - 0.5) * 0.5;
      const parts = [paint(place(cyl(0.18 * s, 0.3 * s, hh, 6), [Math.sin(lean) * hh * 0.5, hh / 2, 0], [0, 0, -lean]), 0x8a6a48, 0.12, r)];
      const tx = Math.sin(lean) * hh;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + r();
        parts.push(paint(place(box(2.6 * s, 0.08, 0.7 * s), [tx + Math.cos(a) * 1.15 * s, hh - 0.25, Math.sin(a) * 1.15 * s], [0, -a, -0.45]), k % 2 ? 0x3f9a4a : 0x4fb35a, 0.12, r));
      }
      return parts;
    }
    case 'ice': {
      const hh = (2.4 + r() * 2) * s;
      return [
        paint(place(cone(1.1 * s, hh, 5), [0, hh / 2, 0], [0, r() * 3, 0.08]), 0xbfe6ff, 0.1, r),
        paint(place(cone(0.6 * s, hh * 0.6, 5), [0.7 * s, hh * 0.3, 0.3], [0, r() * 3, -0.2]), 0xe6f6ff, 0.1, r),
      ];
    }
    case 'spire': {
      const hh = (3 + r() * 3.5) * s;
      return [
        paint(place(cone(1.15 * s, hh, 5), [0, hh / 2, 0], [0, r() * 3, (r() - 0.5) * 0.2]), 0x2a2228, 0.14, r),
        paint(place(cone(0.7 * s, hh * 0.5, 5), [-0.6 * s, hh * 0.25, 0.4], [0, r() * 3, 0.25]), 0x3a2e34, 0.14, r),
      ];
    }
    case 'ember': {
      return [
        paint(place(new THREE.DodecahedronGeometry(0.75 * s, 0), [0, 0.4 * s, 0], [r() * 3, r() * 3, 0], [1, 0.7, 1]), 0x2a2228, 0.14, r),
        paint(place(new THREE.DodecahedronGeometry(0.38 * s, 0), [0.1, 0.85 * s, 0], [r() * 3, r() * 3, 0]), 0xff7a2a, 0.2, r),
      ];
    }
    case 'bale': return [
      paint(place(box(1.5, 0.8, 0.9), [0, 0.4, 0]), 0xe8c85a, 0.05, r),
      paint(place(box(1.52, 0.08, 0.92), [0, 0.25, 0]), 0xb08a2e, 0, r),
      paint(place(box(1.52, 0.08, 0.92), [0, 0.58, 0]), 0xb08a2e, 0, r),
    ];
    case 'tyres': return [0, 1, 2].map((k) => paint(place(new THREE.TorusGeometry(0.42, 0.17, 6, 12), [0, 0.17 + k * 0.33, 0], [HALF, 0, 0]), k === 1 ? 0xf4f1e8 : 0x23222a, 0.03, r));
    case 'flag': return [
      paint(place(cyl(0.045, 0.045, 1.9, 5), [0, 0.95, 0]), 0xf4f1e8, 0, r),
      paint(place(box(0.62, 0.36, 0.03), [0.33, 1.68, 0]), [0xff4d3d, 0xffd23c, 0x3ca0ff, 0xf4f1e8][Math.floor(r() * 4)], 0, r),
    ];
    default: { // rock
      const rs = 1.3 * s;
      // a smooth boulder with a smaller one leaning on it
      return [
        paint(place(new THREE.IcosahedronGeometry(rs, 1), [0, rs * 0.45, 0], [r() * 3, r() * 3, r() * 3], [1, 0.72, 1.1]), 0x9a9088, 0.04, r),
        paint(place(new THREE.IcosahedronGeometry(rs * 0.5, 1), [rs * 0.85, rs * 0.22, rs * 0.2], [r() * 3, r() * 3, 0], [1, 0.75, 1]), 0x857c75, 0.04, r),
      ];
    }
  }
}

const tA = new THREE.Color(), tB = new THREE.Color(), tC = new THREE.Color();

/** How each theme is lit and dressed. (The ride itself lives in track.ts; this is only what you see.) */
interface Look2 { sun: [number, number, number]; exposure: number; hemi: number; clouds: number; cloud: number; tufts: number; tuft: number[]; tuftH: number; bloom: number }
const LOOKS: Record<string, Look2> = {
  desert: { sun: [-62, 34, 26], exposure: 1.12, hemi: 1.15, clouds: 9, cloud: 0xffd9c0, tufts: 2600, tuft: [0xc9a24a, 0xa8873a, 0x8f9a4a], tuftH: 0.5, bloom: 0.3 },
  alpine: { sun: [40, 62, 24], exposure: 1.1, hemi: 1.2, clouds: 26, cloud: 0xffffff, tufts: 9000, tuft: [0x7fc45c, 0x5fae4a, 0x8fd06a, 0xfff2a8, 0xffffff], tuftH: 0.62, bloom: 0.25 },
  snow: { sun: [34, 40, -46], exposure: 1.02, hemi: 1.25, clouds: 30, cloud: 0xf2f6fc, tufts: 1400, tuft: [0x8fa596, 0xc8d6dc], tuftH: 0.36, bloom: 0.3 },
  volcano: { sun: [-30, 26, -48], exposure: 1.3, hemi: 1.0, clouds: 14, cloud: 0x3a2830, tufts: 0, tuft: [0x2a2228], tuftH: 0.3, bloom: 0.75 },
  coast: { sun: [22, 78, 30], exposure: 1.08, hemi: 1.25, clouds: 20, cloud: 0xffffff, tufts: 4200, tuft: [0x9ac26a, 0xc8c070, 0x6faa52], tuftH: 0.6, bloom: 0.25 },
  autumn: { sun: [-58, 32, -22], exposure: 1.15, hemi: 1.1, clouds: 15, cloud: 0xffe3bd, tufts: 8000, tuft: [0xc9a23a, 0xa87a2e, 0x8a9a3a, 0xd9662a], tuftH: 0.55, bloom: 0.3 },
};
let look = LOOKS.desert;

/** Cheap smooth noise for colour patches on the ground (not the height noise: this is paint). */
function patch(x: number, z: number) {
  const n = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return n(ix, iz) * (1 - u) * (1 - v) + n(ix + 1, iz) * u * (1 - v) + n(ix, iz + 1) * (1 - u) * v + n(ix + 1, iz + 1) * u * v;
}

/** Give a prop's geometry its sway: `amount` per metre of height (0 for things that don't bend). */
function swayed(g: THREE.BufferGeometry, amount: number) {
  const p = g.attributes.position, a = new Float32Array(p.count);
  if (amount) for (let i = 0; i < p.count; i++) a[i] = Math.max(0, p.getY(i)) * amount;
  g.setAttribute('sway', new THREE.BufferAttribute(a, 1));
  return g;
}
const SWAY: Record<string, number> = { pine: 1, snowpine: 1, maple: 1, palm: 1.3, cactus: 0.12 };

// Clouds: one low-poly puff, drawn many times, drifting.
const CLOUD_GEO = merge([
  place(new THREE.IcosahedronGeometry(1, 1), [0, 0, 0], [0, 0, 0], [1.5, 0.62, 1]),
  place(new THREE.IcosahedronGeometry(0.8, 1), [1.25, -0.08, 0.2], [0, 1, 0], [1.2, 0.6, 1]),
  place(new THREE.IcosahedronGeometry(0.7, 1), [-1.2, -0.1, -0.15], [0, 2, 0], [1.2, 0.55, 1]),
  place(new THREE.IcosahedronGeometry(0.6, 1), [0.3, 0.42, 0.1], [0, 3, 0], [1, 0.7, 1]),
]);
const CLOUD_MAT = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: RAMP, fog: false });
let clouds: THREE.InstancedMesh | null = null;
const cloudAt: { x: number; y: number; z: number; s: number; r: number }[] = [];
const cM = new THREE.Matrix4(), cQ = new THREE.Quaternion(), cP = new THREE.Vector3(), cS = new THREE.Vector3(), cE = new THREE.Euler();

/** Sky, fog and light for the day's theme. */
function applyTheme(th: Theme) {
  const [top, mid, low] = th.sky;
  look = LOOKS[th.id] ?? LOOKS.desert;
  scene.background = new THREE.Color(low);
  (scene.fog as THREE.Fog).color.setHex(low);
  skyU.top.value.setHex(top); skyU.mid.value.setHex(mid); skyU.low.value.setHex(low);
  SUN_OFF.set(...look.sun).normalize().multiplyScalar(85);
  skyU.sunDir.value.copy(SUN_OFF).normalize();
  skyU.sunCol.value.setHex(th.sun);
  hemi.color.setHex(th.hemiSky); hemi.groundColor.setHex(th.hemiGround); hemi.intensity = look.hemi;
  sun.color.setHex(th.sun).lerp(tA.setHex(0xffffff), 0.5); sun.intensity = 2.1;
  INK_RIG.uniforms.ink.value.setHex(th.id === 'volcano' ? 0x120a0c : 0x1d1a26);
  INK_PROP.uniforms.ink.value.copy(INK_RIG.uniforms.ink.value);
  if (bloom) bloom.strength = look.bloom;
  shadowSpan = 0;
}

function buildWorld(m: Track) {
  if (world) {
    world.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry && mesh.geometry !== CLOUD_GEO && mesh.geometry !== TUFT_GEO) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | undefined;
      if (mat && mat !== MAT && mat !== ROAD_MAT && mat !== RAMP_MAT && mat !== PROP_MAT && mat !== GRASS_MAT && mat !== CLOUD_MAT && mat !== INK_PROP && mat !== INK_RIG) { (mat as THREE.MeshBasicMaterial).map?.dispose(); mat.dispose(); }
    });
    scene.remove(world);
  }
  world = new THREE.Group();
  scene.add(world);
  const th = m.theme;
  applyTheme(th);
  const r = rng(hash('scenery/' + m.day));
  const g = buildGrid(m);
  const waterY = waterLevel(th);

  // The ground: one smooth sheet over the height grid, painted corner by corner: height, steepness, how near
  // the road is, shade in the hollows. Smooth normals and stepped light give rolling cartoon hills.
  {
    const low = new THREE.Color(th.ground[0]), high = new THREE.Color(th.ground[1]), steep = new THREE.Color(th.ground[2]), verge = new THREE.Color(th.verge);
    const tone2 = low.clone().lerp(high, 0.5).offsetHSL(0.03, 0.08, -0.07);
    const shore = (th.id === 'volcano' ? new THREE.Color(0x1a1114) : low.clone().lerp(new THREE.Color(th.water ?? 0x888888), 0.25).multiplyScalar(0.8));
    const pos = new Float32Array(g.w * g.h * 3), col = new Float32Array(g.w * g.h * 3);
    const c = new THREE.Color();
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
      const k = j * g.w + i, y = g.y[k], d = g.d[k];
      const wx = g.x0 + i * CELL, wz = g.z0 + j * CELL;
      const ii = Math.max(2, Math.min(g.w - 3, i)), jj = Math.max(2, Math.min(g.h - 3, j)), kk = jj * g.w + ii;
      const slope = Math.max(Math.abs(g.y[kk + 1] - g.y[kk - 1]), Math.abs(g.y[kk + g.w] - g.y[kk - g.w])) / (2 * CELL);
      const t = Math.max(0, Math.min(1, (y + th.hill * 0.2) / (th.hill * 1.3)));
      c.copy(low).lerp(high, t);
      // two clean tones in big soft-edged patches, not speckle
      c.lerp(tone2, Math.max(0, Math.min(1, (patch(wx / 42, wz / 42) - 0.42) * 6)) * 0.6);
      if (d < HALF_W + 3.5) c.lerp(verge, 0.85);
      else if (y < waterY + 1.3) c.lerp(shore, 0.75);
      // steep ground is bare rock, in bands
      const rock = Math.max(0, Math.min(1, (slope - 0.5) / 0.22));
      if (rock > 0) c.lerp(tB.copy(steep).multiplyScalar(Math.floor(y / 2.6) % 2 ? 1.12 : 0.95), rock);
      const bowl = (g.y[kk - 2] + g.y[kk + 2] + g.y[kk - 2 * g.w] + g.y[kk + 2 * g.w]) / 4 - g.y[kk];
      c.multiplyScalar(Math.max(0.8, Math.min(1.08, 1 - bowl * 0.16)));
      pos[k * 3] = wx; pos[k * 3 + 1] = y; pos[k * 3 + 2] = wz;
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    // the same two triangles per cell that the bike's height lookup uses
    const idx = new Uint32Array((g.w - 1) * (g.h - 1) * 6);
    let o = 0;
    for (let j = 0; j < g.h - 1; j++) for (let i = 0; i < g.w - 1; i++) {
      const a = j * g.w + i, b = a + 1, cc = a + g.w, dd = cc + 1;
      idx[o++] = a; idx[o++] = cc; idx[o++] = b;
      idx[o++] = dd; idx[o++] = b; idx[o++] = cc;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, MAT);
    mesh.receiveShadow = true;
    world.add(mesh);
  }
  // Far country: the same land drawn coarsely out to the horizon, tucked under the fine ground where they overlap.
  {
    const size = m.rad * 2 + 900, seg = 72;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-HALF);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, m.land(x, z) - (inWorld(m, x, z, CELL) ? 60 : 0.6)); // well under the map itself
    }
    geo.computeVertexNormals();
    const fp = geo.attributes.position, fn = geo.attributes.normal;
    const col = new Float32Array(fp.count * 3);
    const low = new THREE.Color(th.ground[0]), high = new THREE.Color(th.ground[1]), steep = new THREE.Color(th.ground[2]), c = new THREE.Color();
    for (let i = 0; i < fp.count; i++) {
      const y = fp.getY(i);
      c.copy(low).lerp(high, Math.max(0, Math.min(1, (y + th.hill * 0.2) / (th.hill * 1.3))));
      if (fn.getY(i) < 0.8) c.lerp(steep, 0.9);
      if (th.id !== 'snow' && th.id !== 'volcano' && th.rim > 0 && y > th.hill * 3.4 + 34 + th.rim * 0.85) c.lerp(tA.setHex(0xf4f6fa), 0.85); // snow caps
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const flat = geo;
    world.add(new THREE.Mesh(flat, MAT));
  }
  // Sea or lava.
  waterMesh = null;
  if (th.water !== undefined) {
    const lava = th.id === 'volcano';
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(m.rad * 2 + 900, m.rad * 2 + 900).rotateX(-HALF), new THREE.ShaderMaterial({
      fog: true, transparent: !lava,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { col: { value: new THREE.Color(th.water) }, lava: { value: lava ? 1 : 0 } }]),
      vertexShader: 'varying vec3 vW; \n#include <fog_pars_vertex>\n void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; \n#include <fog_vertex>\n }',
      fragmentShader: `
        uniform vec3 col; uniform float lava, uTime; varying vec3 vW;
        #include <fog_pars_fragment>
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = vW.xz;
          vec3 c; float a = 1.0;
          if (lava > 0.5) {
            // dark crust drifting over a glow: the cracks between plates are far brighter than white
            float n = noise(p * 0.11 + uTime * 0.03) * 0.6 + noise(p * 0.31 - uTime * 0.05) * 0.4;
            float crack = smoothstep(0.1, 0.0, abs(n - 0.5));
            c = mix(vec3(0.10, 0.03, 0.03), col * 1.2, smoothstep(0.35, 0.62, n) * 0.55) + col * crack * 3.5;
          } else {
            // quantised ripples, a few sharp glints: low-poly water
            float w = sin(p.x * 0.22 + uTime * 0.9) + sin(p.y * 0.31 - uTime * 0.7) + sin((p.x + p.y) * 0.13 + uTime * 0.5);
            float band = floor((w * 0.5 + noise(p * 0.08 + uTime * 0.04) * 2.0) * 2.0) / 2.0;
            c = col * (0.86 + band * 0.07);
            c += vec3(1.0) * smoothstep(0.985, 1.0, noise(p * 0.9 + vec2(uTime * 0.6, -uTime * 0.4))) * 0.7;
            a = 0.86;
          }
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    (waterMesh.material as THREE.ShaderMaterial).uniforms.uTime = uTime;
    waterMesh.position.y = waterY;
    world.add(waterMesh);
  }
  // The lanes: a ribbon of dirt per lane, with a raised pale berm down each side and two worn wheel lines.
  // What kind of lane it is shows in the dirt: mud is dark and wet, jump faces are bright, boost lanes carry pads.
  {
    const pos: number[] = [], col: number[] = [];
    const dirt = new THREE.Color(th.road), berm = new THREE.Color(th.edge).lerp(new THREE.Color(th.road), 0.35), c = new THREE.Color();
    const mud = dirt.clone().multiplyScalar(0.55).lerp(new THREE.Color(0x2a3440), 0.25), lip = new THREE.Color(0xffb347);
    const offs = [-HALF_W, -HALF_W + 0.6, -2.7, -1.5, -0.6, 0.6, 1.5, 2.7, HALF_W - 0.6, HALF_W];
    const shade = [0, 0.94, 1.0, 0.86, 1.06, 0.86, 1.0, 0.94, 0];
    m.edges.forEach((e, ei) => {
      const hd = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(e.n - 1, i + 1); return Math.atan2(e.px[b] - e.px[a], e.pz[b] - e.pz[a]); };
      const pt = (i: number, off: number): [number, number, number] => {
        const h = hd(i), x = e.px[i] - Math.cos(h) * off, z = e.pz[i] + Math.sin(h) * off;
        return [x, heightAt(m, x, z) + 0.06, z];
      };
      const base = e.kind === 'mud' ? mud : dirt;
      for (let i = 0; i < e.n - 1; i++) {
        // the faces of jumps and rollers are painted, so you can read them from a distance
        const rise = Math.abs(heightAt(m, e.px[i + 1], e.pz[i + 1]) - heightAt(m, e.px[i], e.pz[i])) / Math.max(0.5, e.s[i + 1] - e.s[i]);
        const face = (e.kind === 'table' || e.kind === 'jump' || e.kind === 'rollers') && rise > 0.07;
        for (let k = 0; k < offs.length - 1; k++) {
          if (shade[k] === 0) c.copy(berm);
          else if (face && Math.floor(e.s[i] / 2.5) % 2 === 0) c.copy(lip).multiplyScalar(shade[k]);
          else c.copy(base).multiplyScalar(shade[k] * (0.97 + r() * 0.06));
          const a = pt(i, offs[k]), b = pt(i, offs[k + 1]), d = pt(i + 1, offs[k]), f = pt(i + 1, offs[k + 1]);
          // where lanes run together (leaving a gate into a split) each bit of ground belongs to the nearest lane
          const mid = Math.abs(offs[k] + offs[k + 1]) / 2, nr = near(m, (a[0] + f[0]) / 2, (a[2] + f[2]) / 2);
          if (nr.e !== ei && nr.d < mid - 0.25) continue;
          pos.push(...a, ...b, ...d, ...b, ...f, ...d);
          for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
        }
      }
    });
    // the start and finish pads: a disc of packed dirt with a berm round the rim
    for (const n of [m.nodes[m.start], m.nodes[m.fin]]) {
      const N = 22;
      const ring = (rad: number, k: number): [number, number, number] => { const a = (k / N) * Math.PI * 2, x = n.x + Math.sin(a) * rad, z = n.z + Math.cos(a) * rad; return [x, heightAt(m, x, z) + 0.075, z]; };
      for (let k = 0; k < N; k++) {
        c.copy(dirt).multiplyScalar(1.03);
        pos.push(n.x, heightAt(m, n.x, n.z) + 0.075, n.z, ...ring(NODE_R * 0.55, k), ...ring(NODE_R * 0.55, k + 1));
        for (let q = 0; q < 3; q++) col.push(c.r, c.g, c.b);
        c.copy(dirt).multiplyScalar(0.95);
        pos.push(...ring(NODE_R * 0.55, k), ...ring(NODE_R, k), ...ring(NODE_R, k + 1), ...ring(NODE_R * 0.55, k), ...ring(NODE_R, k + 1), ...ring(NODE_R * 0.55, k + 1));
        for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
      }
    }
    const mesh = triMesh(pos, col, ROAD_MAT);
    mesh.receiveShadow = true;
    world.add(mesh);
  }
  // Boost pads, lying on the slope.
  boostTex = makeBoostTex();
  for (const p of m.pads) {
    const fx = Math.sin(p.h), fz = Math.cos(p.h), s = 2.3;
    const corner = (u: number, v: number) => { const x = p.x + fx * u - fz * v, z = p.z + fz * u + fx * v; return [x, heightAt(m, x, z) + 0.16, z]; };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...corner(-s, s), ...corner(s, s), ...corner(s, -s), ...corner(-s, s), ...corner(s, -s), ...corner(-s, -s)], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0], 2));
    world.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: boostTex, transparent: true, opacity: 0.95 })));
  }
  // Start and finish lines: a chequered strip and a gantry over each, and a gold beam you can see the finish by from anywhere.
  const into = 0; // every park runs south to north
  for (const [s0, banner] of [[startOf(m), 0x3fc1c9], [{ ...finishOf(m), h: into }, 0xffd166]] as const) {
    const fx = Math.sin(s0.h), fz = Math.cos(s0.h), y0 = heightAt(m, s0.x, s0.z);
    const corner = (u: number, v: number) => { const x = s0.x + fx * u - fz * v, z = s0.z + fz * u + fx * v; return [x, heightAt(m, x, z) + 0.14, z]; };
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([...corner(-1.2, HALF_W), ...corner(1.2, HALF_W), ...corner(1.2, -HALF_W), ...corner(-1.2, HALF_W), ...corner(1.2, -HALF_W), ...corner(-1.2, -HALF_W)], 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0.25, 1, 0.25, 0, 0, 1, 0.25, 1, 0], 2));
    world.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: checkerTex(8, '#1a1420', '#f8f0e0') })));
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) parts.push(paint(place(box(0.6, 7.4, 0.6), [side * (HALF_W + 0.9), 3.4, 0]), 0x3a3146, 0.08, r));
    parts.push(paint(place(box(HALF_W * 2 + 3, 1.5, 0.5), [0, 6.6, 0]), banner, 0.05, r));
    for (let k = -4; k <= 4; k++) parts.push(paint(place(box(0.7, 0.7, 0.56), [k * 1.4, 6.6 + (k % 2 ? 0.36 : -0.36), 0]), 0x1a1420, 0, r));
    const gantry = new THREE.Mesh(merge(parts), MAT);
    gantry.position.set(s0.x, y0, s0.z);
    gantry.rotation.y = s0.h;
    gantry.castShadow = true;
    world.add(gantry);
  }
  {
    const f = finishOf(m);
    finishBeam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 260, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    finishBeam.position.set(f.x, heightAt(m, f.x, f.z) + 130, f.z);
    world.add(finishBeam);
  }
  // Roadside trees and rocks (these you can hit), then more of the same scattered over the country.
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const o of m.obstacles) {
      const y = heightAt(m, o.x, o.z);
      if (y < waterY + 0.3) continue; // drowned: nothing to draw (and nothing rides there)
      for (const p of propParts(o.kind, o.s, r)) parts.push(place(swayed(p, SWAY[o.kind] ?? 0), [o.x, y - 0.15, o.z], [0, r() * 6.28, 0]));
    }
    // pennants on poles down both sides of every lane, alternating
    for (const e of m.edges) for (let i = 6, side = 1; i < e.n - 6; i += 7, side = -side) {
      const hx = e.px[i + 1] - e.px[i - 1], hz = e.pz[i + 1] - e.pz[i - 1], l = Math.hypot(hx, hz) || 1, off = (HALF_W + 0.9) * side;
      const x = e.px[i] - (hz / l) * off, z = e.pz[i] + (hx / l) * off;
      if (roadDist(m, x, z) < HALF_W + 0.4) continue; // another lane runs here
      for (const p of propParts('flag', 1, r)) parts.push(place(swayed(p, 0.5), [x, heightAt(m, x, z) - 0.1, z], [0, Math.atan2(hx, hz) + HALF, 0]));
    }
    // closed tile sides: course tape on posts, in two colours, following the ground
    {
      const pos: number[] = [], col: number[] = [];
      const ca = new THREE.Color(th.edge), cb = new THREE.Color(0xff5a4a), c = new THREE.Color();
      for (let w = 0; w < m.walls.length; w += 4) {
        const ax = m.walls[w], az = m.walls[w + 1], bx = m.walls[w + 2], bz = m.walls[w + 3], N = 20;
        const at = (k: number): [number, number, number] => { const x = ax + ((bx - ax) * k) / N, z = az + ((bz - az) * k) / N; return [x, heightAt(m, x, z), z]; };
        for (let k = 0; k <= N; k++) {
          const p0 = at(k);
          if (p0[1] < waterY + 0.3) continue;
          if (k % 2 === 0) parts.push(swayed(paint(place(box(0.2, 1.7, 0.2), [p0[0], p0[1] + 0.7, p0[2]]), 0x3a3146, 0.05, r), 0));
          if (k === N) break;
          const p1 = at(k + 1);
          if (p1[1] < waterY + 0.3) continue;
          c.copy(k % 2 ? cb : ca);
          pos.push(p0[0], p0[1] + 0.8, p0[2], p1[0], p1[1] + 0.8, p1[2], p1[0], p1[1] + 1.35, p1[2], p0[0], p0[1] + 0.8, p0[2], p1[0], p1[1] + 1.35, p1[2], p0[0], p0[1] + 1.35, p0[2]);
          for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
        }
      }
      if (pos.length) world.add(triMesh(pos, col, TAPE_MAT));
    }
    // beyond the edge of the map: scenery only
    const reach = m.rad + 330;
    for (let k = 0; k < 520; k++) {
      const x = (r() * 2 - 1) * reach, z = (r() * 2 - 1) * reach;
      const kind = th.props[Math.floor(r() * th.props.length)];
      if (inWorld(m, x, z, -3)) continue;
      const y = m.land(x, z) - 0.6;
      if (y < waterY + 0.6) continue;
      if (kind === 'mesa') {
        if (r() > 0.3) continue;
        const rad2 = 12 + r() * 24, hh = 16 + r() * 34;
        parts.push(swayed(paint(place(cyl(rad2 * 0.8, rad2, hh, 7), [x, y + hh / 2 - 2, z], [0, r() * 3, 0]), [0xc8643c, 0xb4553a, 0xd9814e][k % 3], 0.12, r), 0));
        parts.push(swayed(paint(place(cyl(rad2 * 0.82, rad2 * 0.8, 2, 7), [x, y + hh - 1, z], [0, r() * 3, 0]), 0xe8a070, 0.1, r), 0));
        continue;
      }
      const s = 1.6 * (0.8 + r() * 0.9);
      for (const p of propParts(kind, s, r)) parts.push(place(swayed(p, SWAY[kind] ?? 0), [x, y - 0.2, z], [0, r() * 6.28, 0]));
    }
    if (parts.length) {
      const mesh = new THREE.Mesh(inked(merge(parts)), PROP_MAT);
      outline(mesh, INK_PROP);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      world.add(mesh);
    }
  }
  // Grass and scrub: thousands of small tufts on open ground near where you ride, bending in the wind.
  if (look.tufts) {
    const want = Math.round(look.tufts * (PHONE ? 0.45 : 1));
    const tufts = new THREE.InstancedMesh(TUFT_GEO, GRASS_MAT, want);
    const cols = look.tuft.map((h) => new THREE.Color(h));
    let n = 0;
    for (let tries = 0; tries < want * 14 && n < want; tries++) {
      const x = m.x0 + 8 + r() * (m.x1 - m.x0 - 16), z = m.z0 + 8 + r() * (m.z1 - m.z0 - 16);
      const d = roadDist(m, x, z);
      if (d < HALF_W + 0.8 || d > 38) continue;
      const y = heightAt(m, x, z);
      if (y < waterY + 0.5 || Math.abs(heightAt(m, x + 1.5, z) - y) > 1.1 || Math.abs(heightAt(m, x, z + 1.5) - y) > 1.1) continue;
      const sc = look.tuftH * (0.7 + r() * 0.9);
      cE.set(0, r() * 6.28, 0); cQ.setFromEuler(cE);
      tufts.setMatrixAt(n, cM.compose(cP.set(x, y - 0.03, z), cQ, cS.set(sc * 1.3, sc, sc * 1.3)));
      tufts.setColorAt(n, tA.copy(cols[Math.floor(r() * cols.length)]).multiplyScalar(0.85 + r() * 0.3));
      n++;
    }
    tufts.count = n;
    tufts.receiveShadow = true;
    tufts.frustumCulled = false;
    world.add(tufts);
  }
  // Clouds (smoke, over the volcano), high up and drifting.
  {
    cloudAt.length = 0;
    CLOUD_MAT.color.setHex(look.cloud);
    CLOUD_MAT.emissive.setHex(look.cloud).multiplyScalar(th.id === 'volcano' ? 0.25 : 0.5); // lit from within a little, so the undersides aren't black
    clouds = new THREE.InstancedMesh(CLOUD_GEO, CLOUD_MAT, look.clouds);
    for (let k = 0; k < look.clouds; k++) cloudAt.push({ x: (r() * 2 - 1) * 1100, y: 150 + r() * 130, z: (r() * 2 - 1) * 1100, s: 22 + r() * 40, r: r() * 6.28 });
    clouds.frustumCulled = false;
    world.add(clouds);
    driftClouds(0);
  }
}

function driftClouds(dt: number) {
  if (!clouds) return;
  cloudAt.forEach((c, k) => {
    c.x += dt * 3.2;
    if (c.x > 1100) c.x -= 2200;
    cE.set(0, c.r, 0); cQ.setFromEuler(cE);
    clouds!.setMatrixAt(k, cM.compose(cP.set(c.x, c.y, c.z), cQ, cS.set(c.s, c.s * 0.8, c.s)));
  });
  clouds.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- particles

const PN = 700;
const pPos = new Float32Array(PN * 3).fill(-9999);
const pCol = new Float32Array(PN * 3);
const pVel = new Float32Array(PN * 3);
const pLife = new Float32Array(PN);
const pGrav = new Uint8Array(PN);
let pNext = 0;
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const moteTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.55, map: moteTex, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
points.frustumCulled = false;
scene.add(points);
const tmpC = new THREE.Color();

function spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, life: number, grav: boolean | 'drift') {
  const i = pNext;
  pNext = (pNext + 1) % PN;
  pPos.set([x, y, z], i * 3);
  pVel.set([vx, vy, vz], i * 3);
  tmpC.setHex(color);
  pCol.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
  pLife[i] = life;
  pGrav[i] = grav === true ? 1 : grav === false ? 0 : 2; // 2 = drifts at a steady speed (snow, embers)
}
function burst(x: number, y: number, z: number, n: number, color: number, speed: number, grav = true) {
  for (let k = 0; k < n; k++) {
    spark(x, y, z, (Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed, color, 0.4 + Math.random() * 0.5, grav);
  }
}
function updateParticles(dt: number) {
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt;
    const o = i * 3;
    if (pLife[i] <= 0) { pPos[o + 1] = -9999; continue; }
    if (pGrav[i] === 1) pVel[o + 1] -= 22 * dt;
    else if (pGrav[i] === 0) { pVel[o] *= 1 - 2 * dt; pVel[o + 1] = pVel[o + 1] * (1 - 2 * dt) + 1.2 * dt; pVel[o + 2] *= 1 - 2 * dt; }
    pPos[o] += pVel[o] * dt;
    pPos[o + 1] += pVel[o + 1] * dt;
    pPos[o + 2] += pVel[o + 2] * dt;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}

// ---------------------------------------------------------------- audio

class Sfx {
  ctx: AudioContext | null = null;
  master!: GainNode;
  eGain!: GainNode;
  eFilter!: BiquadFilterNode;
  o1!: OscillatorNode;
  o2!: OscillatorNode;
  noise!: AudioBuffer;
  lastScrape = 0;
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = save.muted ? 0 : 0.5;
    this.master.connect(c.destination);
    this.eFilter = c.createBiquadFilter();
    this.eFilter.type = 'lowpass';
    this.eFilter.frequency.value = 900;
    this.eGain = c.createGain();
    this.eGain.gain.value = 0;
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = c.createOscillator(); this.o2.type = 'square';
    const g2 = c.createGain(); g2.gain.value = 0.35;
    this.o1.connect(this.eFilter); this.o2.connect(g2).connect(this.eFilter);
    this.eFilter.connect(this.eGain).connect(this.master);
    this.o1.start(); this.o2.start();
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m: boolean) { if (this.ctx) this.master.gain.value = m ? 0 : 0.5; }
  engine(on: boolean, speed: number, thr: number, air: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const gears = [0, 9, 17, 25, 33, 60];
    let g = 0;
    while (g < gears.length - 2 && speed > gears[g + 1]) g++;
    const rpm = clamp((speed - gears[g]) / (gears[g + 1] - gears[g]), 0, 1);
    const f = 48 + rpm * 95 + g * 8 + thr * 14 + (air ? 30 : 0);
    this.o1.frequency.setTargetAtTime(f, t, 0.04);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    this.eFilter.frequency.setTargetAtTime(500 + thr * 1400 + rpm * 600, t, 0.05);
    this.eGain.gain.setTargetAtTime(on ? 0.1 + thr * 0.09 : 0, t, 0.08);
  }
  private burst(dur: number, freq: number, type: BiquadFilterType, vol: number, sweep = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5, dur);
  }
  tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.12, at = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  crash() { this.burst(0.7, 900, 'lowpass', 0.8, 120); this.tone(70, 0.4, 'sine', 0.5); }
  scrape(v: number) {
    if (!this.ctx || this.ctx.currentTime - this.lastScrape < 0.12) return;
    this.lastScrape = this.ctx.currentTime;
    this.burst(0.18, 3000, 'highpass', Math.min(0.4, v * 0.03));
  }
  thud(v: number) { this.burst(0.25, 500, 'lowpass', Math.min(0.6, 0.15 + v * 0.02)); this.tone(110, 0.15, 'triangle', 0.2); }
  land(v: number) { this.burst(0.2, 300, 'lowpass', Math.min(0.6, v * 0.06)); }
  boost() { this.burst(0.6, 400, 'bandpass', 0.5, 3000); }
  jump() { this.burst(0.35, 1200, 'bandpass', 0.15, 400); }
  beep(hi: boolean) { this.tone(hi ? 880 : 440, hi ? 0.45 : 0.18, 'square', 0.1); }
  finish() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'square', 0.09, i * 0.11)); }
}
const sfx = new Sfx();

// ---------------------------------------------------------------- input

const keys = new Set<string>();
const touchState = { drift: false, brake: false };
let touchMode = false;
let botOn = false;

addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
  sfx.init();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyR' && (mode === 'ride' || mode === 'count' || mode === 'done')) startRide();
  if (e.code === 'Escape') { if (mode === 'watch') exitWatch(); else if (mode !== 'menu') showMenu(); }
  if (e.code === 'KeyM') { save.muted = !save.muted; sfx.setMuted(save.muted); persist(); }
  if (e.code === 'Enter' && mode === 'menu') startRide();
  if (mode === 'watch') {
    if (e.code === 'Space') togglePlay();
    if (e.code === 'KeyC') cycleCam();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function enterTouchMode() {
  if (touchMode) return;
  touchMode = true;
  document.body.classList.add('touch');
  if (mode === 'ride' || mode === 'count') $('touch').classList.remove('hidden');
}
// Phones start in touch mode (the menu shows first, so nothing else to update yet).
if (matchMedia('(pointer: coarse)').matches) { touchMode = true; document.body.classList.add('touch'); }
addEventListener('touchstart', () => { sfx.init(); enterTouchMode(); }, { passive: true });
addEventListener('pointerdown', () => sfx.init());
// No pinch or double-tap zoom, and no long-press menus, while playing.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
addEventListener('contextmenu', (e) => { if (mode === 'ride' || mode === 'count') e.preventDefault(); });

// Touch: one finger anywhere on the left half is a floating stick (analog steering).
// Fingers on the right half press whichever of DRIFT / BRAKE is nearer, and can slide between them.
const STICK_R = 52;
const stickEl = $('stick'), knobEl = stickEl.firstElementChild as HTMLElement;
const padEls = { drift: $('pdrift'), brake: $('pbrake') };
let steerId: number | null = null, stickX = 0, stickY = 0, touchSteer = 0;
const padTouches = new Map<number, 'drift' | 'brake'>();

function stickHome() {
  const r = $('tsteer').getBoundingClientRect();
  stickEl.style.left = `${r.width * 0.42}px`;
  stickEl.style.top = `${r.height - 120}px`;
  knobEl.style.transform = '';
  stickEl.classList.add('idle');
}
function nearestPad(x: number, y: number): 'drift' | 'brake' {
  const c = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y); };
  return c(padEls.drift) < c(padEls.brake) ? 'drift' : 'brake';
}
function syncPads() {
  const on = new Set(padTouches.values());
  padEls.drift.classList.toggle('on', on.has('drift'));
  padEls.brake.classList.toggle('on', on.has('brake'));
  touchState.drift = on.has('drift');
  touchState.brake = on.has('brake');
}
function resetTouch() {
  steerId = null;
  touchSteer = 0;
  padTouches.clear();
  syncPads();
  stickHome();
}
function moveStick(x: number, y: number) {
  let dx = x - stickX;
  // The stick follows a finger dragged past its edge, so reversing the steer is instant.
  if (Math.abs(dx) > STICK_R) { stickX = x - Math.sign(dx) * STICK_R; dx = Math.sign(dx) * STICK_R; }
  const dy = clamp(y - stickY, -STICK_R * 0.5, STICK_R * 0.5);
  const s = dx / STICK_R;
  const mag = Math.max(0, (Math.abs(s) - 0.08) / 0.92);
  touchSteer = Math.sign(s) * Math.pow(mag, 1.35); // gentle near the middle, full lock at the edge
  stickEl.style.left = `${stickX}px`;
  stickEl.style.top = `${stickY}px`;
  knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
}
const touchLayer = $('touch');
const steerZone = $('tsteer');
touchLayer.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const half = innerWidth / 2;
  for (const t of Array.from(e.changedTouches)) {
    if (t.clientX < half) {
      if (steerId !== null) continue;
      steerId = t.identifier;
      const r = steerZone.getBoundingClientRect();
      stickX = t.clientX - r.left;
      stickY = t.clientY - r.top;
      stickEl.classList.remove('idle');
      moveStick(stickX, stickY);
      $('thint').style.opacity = '0';
    } else {
      padTouches.set(t.identifier, nearestPad(t.clientX, t.clientY));
    }
  }
  syncPads();
}, { passive: false });
touchLayer.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of Array.from(e.changedTouches)) {
    if (t.identifier === steerId) {
      const r = steerZone.getBoundingClientRect();
      moveStick(t.clientX - r.left, t.clientY - r.top);
    } else if (padTouches.has(t.identifier)) {
      padTouches.set(t.identifier, nearestPad(t.clientX, t.clientY));
    }
  }
  syncPads();
}, { passive: false });
const endTouch = (e: TouchEvent) => {
  e.preventDefault();
  for (const t of Array.from(e.changedTouches)) {
    if (t.identifier === steerId) { steerId = null; touchSteer = 0; stickHome(); }
    padTouches.delete(t.identifier);
  }
  // Safety net: if the browser lost track of a finger, drop anything not on screen any more.
  const live = new Set(Array.from(e.touches).map((t) => t.identifier));
  if (steerId !== null && !live.has(steerId)) { steerId = null; touchSteer = 0; stickHome(); }
  for (const id of [...padTouches.keys()]) if (!live.has(id)) padTouches.delete(id);
  syncPads();
};
touchLayer.addEventListener('touchend', endTouch, { passive: false });
touchLayer.addEventListener('touchcancel', endTouch, { passive: false });
addEventListener('blur', resetTouch);
document.addEventListener('visibilitychange', () => { if (document.hidden) resetTouch(); });
addEventListener('resize', () => { if (steerId === null) stickHome(); });

function readInput(): Input {
  if (botOn) return botInput();
  const k = (...c: string[]) => c.some((x) => keys.has(x));
  const left = k('KeyA', 'ArrowLeft'), right = k('KeyD', 'ArrowRight');
  const brk = k('KeyS', 'ArrowDown') || touchState.brake;
  const thr = k('KeyW', 'ArrowUp') || (touchMode && !brk && !keys.size);
  const keySteer = (right ? 1 : 0) - (left ? 1 : 0);
  return { thr: thr ? 1 : 0, brk: brk ? 1 : 0, steer: keySteer || touchSteer, drift: k('Space', 'ShiftLeft', 'ShiftRight') || touchState.drift };
}

/** Test rider: follows the generator's fastest route, cutting the junction corners, slowing for bends it can see coming. */
let botLine: Float32Array | null = null, botFor: Track | null = null, botAt = 0;
function botInput(): Input {
  const b = bike, m = maze;
  if (botFor !== m || !botLine) {
    const raw = routeLine(m, m.routes[0]), n = raw.length / 2;
    botLine = new Float32Array(raw.length);
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0;
      for (let k = -5; k <= 5; k++) { const j = Math.max(0, Math.min(n - 1, i + k)); x += raw[j * 2]; z += raw[j * 2 + 1]; }
      botLine[i * 2] = x / 11; botLine[i * 2 + 1] = z / 11;
    }
    botFor = m;
  }
  const line = botLine, n = line.length / 2;
  if (b.steps < 3) botAt = 0;
  let bd = 1e18, bi = botAt;
  for (let i = Math.max(0, botAt - 4); i < Math.min(n, botAt + 40); i++) { const d = (line[i * 2] - b.x) ** 2 + (line[i * 2 + 1] - b.z) ** 2; if (d < bd) { bd = d; bi = i; } }
  botAt = bi;
  const sp = speedOf(b), ahead = Math.min(n - 1, botAt + 3 + Math.floor(sp * 0.3));
  const err = wrap(Math.atan2(line[ahead * 2] - b.x, line[ahead * 2 + 1] - b.z) - b.h);
  let tight = 0;
  for (let i = botAt + 2; i < Math.min(n - 3, botAt + 24); i++) {
    const a1 = Math.atan2(line[(i + 2) * 2] - line[i * 2], line[(i + 2) * 2 + 1] - line[i * 2 + 1]), a0 = Math.atan2(line[i * 2] - line[(i - 2) * 2], line[i * 2 + 1] - line[(i - 2) * 2 + 1]);
    tight = Math.max(tight, Math.abs(wrap(a1 - a0)) / 4);
  }
  const safe = Math.sqrt((17 * m.theme.grip) / Math.max(tight, 1e-4));
  return { thr: sp < safe ? 1 : 0, brk: sp > safe + 3 ? 1 : 0, steer: clamp(-err * 3, -1, 1), drift: false };
}

// ---------------------------------------------------------------- API

interface BoardRow { rank: number; name: string; color: number; ms: number; tries: number; me: boolean }
interface RunRow { name: string; color: number; ms: number; path: string; me: boolean }
interface Board { day: string; total: number; top: BoardRow[]; me: { rank: number; ms: number; tries: number } | null; runs?: RunRow[] }

async function getBoard(day: string, paths: number): Promise<Board | null> {
  try {
    const r = await fetch(`/api/rally?day=${day}&player=${save.id}&paths=${paths}`);
    if (!r.ok) return null;
    return (await r.json()) as Board;
  } catch {
    return null;
  }
}

async function postRun(day: string, ms: number, path: string) {
  try {
    const r = await fetch('/api/rally', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ player: save.id, name: save.name, color: colorCode(), day, ms, path }),
    });
    const j = await r.json();
    return r.ok ? (j as { improved: boolean; best: number; rank: number; total: number }) : { error: String(j.error ?? r.status) };
  } catch {
    return { error: 'offline' };
  }
}

// ---------------------------------------------------------------- state

type Mode = 'menu' | 'count' | 'ride' | 'done' | 'watch';
let mode: Mode = 'menu';
let maze: Track = genTrack(dayKey());
let rig = makeRig(PALETTE[save.color], lookOf(colorCode()), false);
scene.add(rig.root);
let samples: Sample[] = [];
let countT = 0;
let acc = 0;
let shake = 0;
let camH = 0;
let board: Board | null = null;
let pending: { day: string; ms: number; path: string } | null = null;
buildWorld(maze);
let bike: Bike = newBike(maze);

interface Ghost { prog: Float32Array; name: string; color: number; ms: number; s: Sample[]; me: boolean; rig: Rig; done: boolean; x: number; z: number; y: number; vx: number; vz: number }
let ghosts: Ghost[] = [];

function loadMaze(day: string) {
  if (maze.day === day) return;
  maze = genTrack(day);
  buildWorld(maze);
}

function sampleOf(b: Bike): Sample {
  return { x: b.x, z: b.z, y: b.y, h: b.h, pitch: b.pitch, lean: b.lean, state: b.crashT > 0 ? 2 : b.grounded ? 0 : 1, boost: b.boostT > 0 };
}

function clearGhosts() {
  for (const g of ghosts) disposeRig(g.rig);
  ghosts = [];
}

function addGhost(run: { name: string; color: number; ms: number; path: string; me: boolean }, solid: boolean): Ghost | null {
  const s = decode(run.path);
  if (!s || s.length < 2) return null;
  const color = PALETTE[run.color % PALETTE.length] ?? 0xffffff;
  const r = makeRig(color, lookOf(run.color), true, run.name);
  r.body.material = solid ? RIG_MAT : GHOST_MAT;
  if (r.label) r.label.material.opacity = solid ? 1 : 0.7;
  scene.add(r.root);
  const g: Ghost = { prog: Float32Array.from(s, (p) => -remaining(maze, p.x, p.z)), name: run.name, color, ms: run.ms, s, me: run.me, rig: r, done: false, x: s[0].x, z: s[0].z, y: s[0].y, vx: 0, vz: 0 };
  ghosts.push(g);
  return g;
}

/** Put a ghost where its replay was at time t (ms). */
function poseGhost(g: Ghost, t: number, dt: number) {
  const f = t / SAMPLE_MS;
  const n = g.s.length;
  const i = Math.min(n - 1, Math.floor(f));
  const a = g.s[i], b = g.s[Math.min(n - 1, i + 1)];
  const k = i >= n - 1 ? 0 : f - i;
  const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
  if (dt > 0) { g.vx = (x - g.x) / dt; g.vz = (z - g.z) / dt; }
  g.x = x; g.z = z;
  g.y = a.y + (b.y - a.y) * k;
  g.done = t >= g.ms;
  const crashed = a.state === 2;
  poseRig(g.rig, x, g.y, z, a.h + (b.h - a.h) * k, a.pitch + (b.pitch - a.pitch) * k, a.lean + (b.lean - a.lean) * k, crashed, crashed ? t * 0.012 : 0);
  g.rig.flame.visible = a.boost && !g.done;
}

// ---------------------------------------------------------------- UI helpers

let toastTimer = 0;
function toast(text: string, sub = '', ms = 1100) {
  const el = $('toast');
  el.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('on'), ms);
}

function show(id: string, on: boolean) { $(id).classList.toggle('hidden', !on); }
function setScreens(s: { menu?: boolean; done?: boolean; hud?: boolean; watch?: boolean }) {
  show('menu', !!s.menu);
  show('done', !!s.done);
  show('hud', !!s.hud);
  show('watch', !!s.watch);
  show('touch', !!s.hud && touchMode);
  resetTouch();
}

const prettyDay = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

function untilReset() {
  const now = Date.now();
  const next = Date.parse(dayKey(now) + 'T00:00:00Z') + 864e5;
  const m = Math.floor((next - now) / 60000);
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function renderBoard(el: HTMLElement, rows: BoardRow[] | null, emptyText: string) {
  if (!rows) { el.innerHTML = `<li class="empty">${emptyText}</li>`; return; }
  if (!rows.length) { el.innerHTML = '<li class="empty">No times yet today. Be the first!</li>'; return; }
  el.innerHTML = rows.map((r) =>
    `<li class="${r.me ? 'me' : ''}"><span class="rk">${r.rank}</span><span class="dot" style="background:${css(PALETTE[r.color % PALETTE.length])}"></span><span class="nm">${r.name}</span><span class="tm">${fmt(r.ms)}</span></li>`,
  ).join('');
}

function menuText() {
  const day = dayKey();
  const mine = save.rbest[bk(day)];
  let s = `Track #${trackNum(day)} · <b>${maze.theme.name}</b> · <b>${maze.ways}</b> ways through · new track in ${untilReset()}`;
  if (board?.me) s += `<br>Your best: <b>${fmt(board.me.ms)}</b> (#${board.me.rank} of ${board.total})`;
  else if (mine) s += `<br>Your best: <b>${fmt(mine.ms)}</b>`;
  $('menuSub').innerHTML = s;
  $('mWatch').textContent = board && board.total ? `WATCH ALL (${board.total})` : 'WATCH ALL';
}

async function refreshBoard() {
  const day = dayKey();
  const b = await getBoard(day, 1);
  if (day !== dayKey()) return;
  board = b;
  renderBoard($('board'), b ? b.top : null, 'Offline: times can’t be saved right now.');
  $('boardCount').textContent = b ? `${b.total} rider${b.total === 1 ? '' : 's'}` : '';
  menuText();
}

function showMenu() {
  mode = 'menu';
  sfx.engine(false, 0, 0, false);
  clearGhosts();
  if (maze.day !== dayKey()) loadMaze(dayKey());
  bike = newBike(maze);
  rig.root.visible = true;
  setScreens({ menu: true });
  menuText();
  void refreshBoard();
}

// ---------------------------------------------------------------- ride

function startRide() {
  sfx.init();
  if (mode === 'watch') exitWatch(false);
  const day = dayKey();
  if (maze.day !== day) loadMaze(day);
  bike = newBike(maze);
  samples = [sampleOf(bike)];
  clearGhosts();
  if (save.ghosts) {
    const mine = save.rbest[bk(day)];
    const leader = board?.runs?.find((r) => !r.me);
    const meRun = board?.runs?.find((r) => r.me);
    if (leader) addGhost(leader, false);
    if (mine) addGhost({ name: 'YOUR BEST', color: colorCode(), ms: mine.ms, path: mine.path, me: true }, false);
    else if (meRun) addGhost({ ...meRun, name: 'YOUR BEST' }, false);
  }
  mode = 'count';
  countT = 2.999;
  acc = 0;
  pending = null;
  rig.root.visible = true;
  setScreens({ hud: true });
  $('count').textContent = '3';
  sfx.beep(false);
  $('time').textContent = fmt(0);
  const mine = save.rbest[bk(day)];
  $('timeSub').textContent = mine ? `BEST ${fmt(mine.ms)}` : `TRACK #${maze.num} · ${maze.theme.name.toUpperCase()}`;
  $('keys').classList.toggle('hidden', !!mine);
  camH = bike.h;
  chaseCam(1, true);
}

let squash = 1, squashV = 0, frameDt = 1 / 60;
let quiet = false; // the wipeout already has its own message (splash, edge of the map)
/** Comic speed lines round the edge of the screen: they come in near top speed and go wild on a boost. */
const fxEl = $('speedfx');
function speedFx() {
  const sp = speedOf(bike), amt = Math.max(0, Math.min(1, (sp - 27) / 9)) * 0.55 + (bike.boostT > 0 ? 0.45 : 0);
  fxEl.style.opacity = String(mode === 'ride' ? amt : 0);
  if (amt > 0.02) fxEl.style.setProperty('--spin', `${Math.floor(Math.random() * 40)}deg`);
}

function onEv(e: Ev, v: number) {
  const b = bike;
  switch (e) {
    case 'crash':
      sfx.crash();
      shake = 0.6;
      burst(b.x, b.y + 0.6, b.z, 26, 0xffb347, 9);
      burst(b.x, b.y + 0.3, b.z, 14, 0xb8a090, 4, false);
      if (!quiet) toast('WIPEOUT!', '', 900);
      quiet = false;
      break;
    case 'scrape':
      sfx.scrape(v);
      for (let k = 0; k < Math.min(10, v); k++) spark(b.x, b.y + 0.5, b.z, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, 0xffd27a, 0.35, true);
      shake = Math.max(shake, Math.min(0.25, v * 0.02));
      break;
    case 'land':
      squashV = -Math.min(7, 1.5 + v * 0.45);
      if (v > 5) { sfx.land(v); burst(b.x, b.y + 0.2, b.z, 12, maze.theme.dust, 5, false); shake = Math.max(shake, Math.min(0.3, v * 0.025)); }
      break;
    case 'jump': sfx.jump(); squashV = 3.2; break;
    case 'boost': sfx.boost(); break;
    case 'driftBoost': sfx.boost(); toast('DRIFT BOOST', '', 700); break;
    case 'respawn': break;
    case 'oob': toast('EDGE OF THE MAP', '', 900); quiet = true; break;
    case 'splash': toast(maze.theme.id === 'volcano' ? 'TOO HOT!' : 'SPLASH!', '', 900); quiet = true; burst(b.x, b.y + 0.4, b.z, 30, maze.theme.water ?? 0xffffff, 8); break;
    case 'finish': break;
  }
}

function updateRide(dt: number) {
  if (mode === 'count') {
    const before = Math.ceil(countT);
    countT -= dt;
    const now = Math.ceil(countT);
    const inp = readInput();
    sfx.engine(true, inp.thr * 8, inp.thr, false);
    if (countT <= 0) {
      mode = 'ride';
      $('count').textContent = 'GO!';
      sfx.beep(true);
      setTimeout(() => { if ($('count').textContent === 'GO!') $('count').textContent = ''; }, 700);
    } else if (now !== before) {
      $('count').textContent = String(now);
      sfx.beep(false);
    }
  } else if (mode === 'ride') {
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 10) {
      acc -= DT;
      n++;
      const inp = readInput();
      step(maze, bike, inp, onEv);
      if (bike.steps % SAMPLE_EVERY === 0 && samples.length <= MAX_SAMPLES) samples.push(sampleOf(bike));
      if (bike.finished) { finishRide(); break; }
    }
    // finishRide has already cut the engine; turning it back on here left it droning on the results screen
    if (mode === 'ride') sfx.engine(true, speedOf(bike), readInput().thr, !bike.grounded);
    if (bike.drifting && Math.random() < 0.6) spark(bike.x - Math.sin(bike.h) * 0.7, 0.15, bike.z - Math.cos(bike.h) * 0.7, (Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2, 0xcfc4b8, 0.8, false);
    // dust off the back wheel, thicker on the rough
    if (bike.grounded && bike.crashT <= 0 && speedOf(bike) > 9 && Math.random() < (bike.off > 0 ? 0.9 : 0.25)) spark(bike.x - Math.sin(bike.h) * 0.8, bike.y + 0.15, bike.z - Math.cos(bike.h) * 0.8, (Math.random() - 0.5) * 2.5, 0.8 + Math.random(), (Math.random() - 0.5) * 2.5, maze.theme.dust, 0.7, false);
    const t = bike.steps * DT * 1000;
    for (const g of ghosts) {
      poseGhost(g, t, dt);
      // a ghost riding inside you is just a mess: hide it until there's daylight between you
      g.rig.root.visible = Math.hypot(g.x - bike.x, g.z - bike.z) > 2.6;
    }
    speedFx();
  }
  poseBike();
  if (mode !== 'done') {
    $('time').textContent = fmt(bike.steps * DT * 1000);
    $('speed').textContent = String(Math.round(speedOf(bike) * 3.6));
    const fill = $('boostfill');
    if (bike.boostT > 0) { fill.style.width = `${Math.min(100, (bike.boostT / 1.6) * 100)}%`; fill.style.background = ''; }
    else { fill.style.width = `${Math.min(100, (bike.charge / 1.7) * 100)}%`; fill.style.background = bike.charge > 0.5 ? '#ffd166' : '#a08a70'; }
  }
}

function poseBike() {
  const b = bike;
  poseRig(rig, b.x, b.y, b.z, b.h, b.pitch, b.lean, b.crashT > 0, b.tumble);
  if (rig.wf && rig.wr) { rig.wf.rotation.x = b.wheel; rig.wr.rotation.x = b.wheel; }
  if (rig.fork) rig.fork.rotation.y = -b.steer * 0.35;
  // squash and stretch: a spring on the bike's height, kicked by landings and take-offs
  squashV += ((1 - squash) * 260 - squashV * 16) * Math.min(frameDt, 0.03);
  squash = Math.max(0.6, Math.min(1.3, squash + squashV * Math.min(frameDt, 0.03)));
  const wide = 1 / Math.sqrt(squash);
  rig.roll.scale.set(wide, squash, wide);
  if (rig.upper) {
    // body english: lean into the bend, tuck down at speed, stand up off the seat in the air
    const sp = Math.min(1, speedOf(b) / 31), crashed = b.crashT > 0;
    const wantZ = crashed ? 0 : b.lean * 0.3 - b.steer * 0.05;
    const wantX = crashed ? -0.25 : b.grounded ? sp * 0.1 : -0.12;
    const u = rig.upper.rotation, k = 1 - Math.exp(-frameDt * 11);
    u.z += (wantZ - u.z) * k; u.x += (wantX - u.x) * k;
    rig.upper.position.y = HIPS[1] + (b.grounded || crashed ? 0 : 0.05);
  }
  rig.flame.visible = b.boostT > 0;
  if (rig.flame.visible) rig.flame.scale.set(1, 1, 0.7 + Math.random() * 0.6);
}

function finishRide() {
  mode = 'done';
  samples.push(sampleOf(bike));
  const ms = stepsToMs(bike.steps);
  const day = maze.day;
  const path = encode(samples);
  const prev = save.rbest[bk(day)];
  const pb = !prev || ms < prev.ms;
  const storable = samples.length <= MAX_SAMPLES;
  if (pb && storable) { save.rbest[bk(day)] = { ms, path }; persist(); }
  sfx.finish();
  sfx.engine(false, 0, 0, false);
  burst(bike.x, bike.y + 1, bike.z, 60, 0xffd166, 12);
  toast('FINISH!', fmt(ms), 1400);
  $('doneTime').textContent = fmt(ms);
  $('doneMsg').innerHTML = pb ? (prev ? `New best! <b>−${fmt(prev.ms - ms)}</b>` : 'First finish today!') : `Today's best: <b>${fmt(prev.ms)}</b> (+${fmt(ms - prev.ms)})`;
  $('doneSub').textContent = '';
  show('doneName', false);
  if (!storable) $('doneSub').textContent = 'Runs over six minutes can’t be saved.';
  else {
    pending = { day, ms, path };
    if (cleanName(save.name)) void submitPending();
    else { show('doneName', true); ($('dName') as HTMLInputElement).value = ''; }
  }
  setTimeout(() => { if (mode === 'done') setScreens({ done: true }); }, 1300);
}

async function submitPending() {
  if (!pending) return;
  const p = pending;
  $('doneSub').textContent = 'Saving…';
  const r = await postRun(p.day, p.ms, p.path);
  if (pending !== p) return;
  pending = null;
  if ('error' in r) {
    $('doneSub').textContent = r.error === 'offline' ? 'Offline: this time wasn’t saved online.' : `Couldn’t save (${r.error}).`;
    return;
  }
  $('doneSub').innerHTML = r.improved
    ? `Rank <b>#${r.rank}</b> of ${r.total} today`
    : `Your best ${fmt(r.best)} is still #${r.rank} of ${r.total}`;
  board = null;
  void getBoard(p.day, 1).then((b) => { if (b) board = b; });
}

// ---------------------------------------------------------------- watch

let wT = 0, wMax = 1, wPlaying = true, wSpeed = 1, wDay = dayKey();
let camMode: 'sky' | 'chase' = 'sky';
let follow: Ghost | null = null;
let skyA = 0;
let standT = 0;
let winnerShown = false;
let watchToken = 0;

async function startWatch(day = dayKey()) {
  sfx.init();
  sfx.engine(false, 0, 0, false);
  mode = 'watch';
  wDay = day;
  loadMaze(day);
  clearGhosts();
  rig.root.visible = false;
  setScreens({ watch: true });
  $('wday').textContent = `#${trackNum(day)} · ${maze.theme.name} · ${prettyDay(day)}`;
  ($('wNext') as HTMLButtonElement).disabled = day >= dayKey();
  ($('wPrev') as HTMLButtonElement).disabled = day <= LAUNCH;
  $('wlist').innerHTML = '';
  $('wcount').textContent = '';
  const msg = $('wmsg');
  msg.textContent = 'Loading riders…';
  show('wmsg', true);
  wT = 0; wPlaying = true; follow = null; winnerShown = false;
  const token = ++watchToken;
  const b = await getBoard(day, 60);
  if (token !== watchToken || mode !== 'watch') return;
  const runs = b?.runs ?? [];
  // Offline or no one yet: still show your own local best for today.
  if (!runs.some((r) => r.me) && save.rbest[bk(day)]) runs.push({ name: save.name || 'YOU', color: colorCode(), ms: save.rbest[bk(day)].ms, path: save.rbest[bk(day)].path, me: true });
  for (const r of runs) addGhost(r, true);
  if (!ghosts.length) {
    msg.innerHTML = b ? 'No one has ridden this track yet.<br><br><button class="btn small" id="wRideNow">BE THE FIRST</button>' : 'Couldn’t load riders (offline).';
    $('wRideNow')?.addEventListener('click', () => startRide());
    return;
  }
  show('wmsg', false);
  ghosts.sort((a, c) => a.ms - c.ms);
  $('wcount').textContent = `${ghosts.length} rider${ghosts.length === 1 ? '' : 's'}`;
  wMax = Math.max(...ghosts.map((g) => g.ms)) + 2500;
  for (const g of ghosts) poseGhost(g, 0, 0);
  updateStandings();
}

function exitWatch(toMenu = true) {
  watchToken++;
  clearGhosts();
  if (toMenu) showMenu();
}

function togglePlay() {
  if (wT >= wMax) { wT = 0; winnerShown = false; }
  wPlaying = !wPlaying;
  $('wPlay').textContent = wPlaying ? '❚❚' : '▶';
}
function cycleCam() {
  camMode = camMode === 'sky' ? 'chase' : 'sky';
  $('wCam').textContent = camMode === 'sky' ? 'CAM: SKY' : 'CAM: CHASE';
}

/** How far along a ghost is at the watch clock: minus the estimated seconds it still has to ride. */
function progAt(g: Ghost) {
  const f = wT / SAMPLE_MS, i = Math.min(g.prog.length - 1, Math.floor(f)), j = Math.min(g.prog.length - 1, i + 1);
  return g.prog[i] + (g.prog[j] - g.prog[i]) * (f - Math.floor(f));
}
function standingOrder() {
  return ghosts
    .map((g) => ({ g, key: g.done ? g.ms - 1e9 : -progAt(g) }))
    .sort((a, b) => a.key - b.key || a.g.ms - b.g.ms)
    .map((e) => e.g);
}

function updateStandings() {
  const order = standingOrder();
  $('wlist').innerHTML = order.map((g, i) =>
    `<li data-i="${ghosts.indexOf(g)}" class="${g.me ? 'me' : ''} ${follow === g ? 'follow' : ''}"><span class="rk">${i + 1}</span><span class="dot" style="background:${css(g.color)}"></span><span class="nm">${g.name}</span><span class="tm">${g.done ? fmt(g.ms) : '…'}</span></li>`,
  ).join('');
}
$('wlist').addEventListener('click', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (!li) return;
  const g = ghosts[Number(li.dataset.i)];
  if (!g) return;
  follow = follow === g ? null : g;
  if (follow) { camMode = 'chase'; $('wCam').textContent = 'CAM: CHASE'; }
  updateStandings();
});

function updateWatch(dt: number) {
  if (!ghosts.length) return;
  const prevT = wT;
  if (wPlaying) wT = Math.min(wMax, wT + dt * 1000 * wSpeed);
  if (wT >= wMax && wPlaying) { wPlaying = false; $('wPlay').textContent = '↺'; }
  const stepDt = (wT - prevT) / 1000;
  for (const g of ghosts) poseGhost(g, wT, stepDt);
  if (!winnerShown && ghosts[0].done) {
    winnerShown = true;
    toast(`${ghosts[0].name} WINS`, fmt(ghosts[0].ms), 2200);
  }
  ($('wScrub') as HTMLInputElement).value = String(Math.round((wT / wMax) * 1000));
  $('wclock').textContent = fmt(wT, 1);
  standT -= dt;
  if (standT <= 0) { standT = 0.25; updateStandings(); }
  // Big bikes and tags from the sky, so you can follow the race.
  const big = camMode === 'sky' ? 4 : 1;
  for (const g of ghosts) {
    g.rig.root.scale.setScalar(big);
    if (g.rig.label) { g.rig.label.scale.set(big > 1 ? 3.4 : 4, big > 1 ? 0.85 : 1, 1); g.rig.label.position.y = big > 1 ? 3.4 : 2.9; }
  }
}

$('wPlay').addEventListener('click', togglePlay);
$('wSpeed').addEventListener('click', () => {
  wSpeed = wSpeed === 1 ? 2 : wSpeed === 2 ? 4 : wSpeed === 4 ? 0.5 : 1;
  $('wSpeed').textContent = `${wSpeed}×`;
});
$('wScrub').addEventListener('input', () => {
  const t = (Number(($('wScrub') as HTMLInputElement).value) / 1000) * wMax;
  if (t < wT) winnerShown = false;
  wT = t;
  for (const g of ghosts) poseGhost(g, wT, 0);
});
$('wCam').addEventListener('click', cycleCam);
$('wExit').addEventListener('click', () => exitWatch());
$('wPrev').addEventListener('click', () => void startWatch(shiftDay(wDay, -1)));
$('wNext').addEventListener('click', () => void startWatch(shiftDay(wDay, 1)));

// ---------------------------------------------------------------- camera

const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmpV = new THREE.Vector3(), focus = new THREE.Vector3();

function chaseCam(dt: number, snap = false, target?: { x: number; y: number; z: number; h: number; vx: number; vz: number; crashed: boolean }) {
  const t = target ?? { x: bike.x, y: bike.y, z: bike.z, h: bike.h, vx: bike.vx, vz: bike.vz, crashed: bike.crashT > 0 };
  const sp = Math.hypot(t.vx, t.vz);
  const velH = sp > 4 ? Math.atan2(t.vx, t.vz) : t.h;
  const want = t.crashed ? camH : velH + wrap(t.h - velH) * 0.35;
  camH = snap ? want : camH + wrap(want - camH) * Math.min(1, dt * 4);
  const fx = Math.sin(camH), fz = Math.cos(camH);
  const back = 7.4 + Math.min(sp, 44) * 0.03;
  tmpV.set(t.x - fx * back, t.y + 3.7, t.z - fz * back);
  const k = snap ? 1 : 1 - Math.exp(-dt * 11);
  camPos.lerp(tmpV, k);
  camPos.y = Math.max(camPos.y, heightAt(maze, camPos.x, camPos.z) + 1.3); // never under a hill
  tmpV.set(t.x + fx * 4, t.y + 1.1, t.z + fz * 4);
  camLook.lerp(tmpV, snap ? 1 : 1 - Math.exp(-dt * 10));
  camera.position.copy(camPos);
  // shake rides on top of the follow: squared so small knocks barely move it, smooth waves not static
  if (shake > 0) { const a = shake * shake * 1.6, w = time * 38; camera.position.add(tmpV.set(Math.sin(w * 1.7) * a, Math.sin(w * 2.3) * a * 0.7, Math.sin(w * 1.1) * a)); }
  camera.lookAt(camLook);
  const portrait = camera.aspect < 0.8 ? 1.3 : 1; // phones held upright need a wider view
  const fov = (60 + Math.min(sp, 44) * 0.3 + (bike.boostT > 0 && !target ? 5 : 0)) * portrait;
  if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
  focus.set(t.x, t.y, t.z);
  setShadow(focus, 42);
}

function skyCam(dt: number, radiusMul: number, height: number, spin: number) {
  // the map is long and thin: fit the long side, loosely
  const span = Math.max((maze.x1 - maze.x0) * 1.5, (maze.z1 - maze.z0) * 0.8);
  skyA += dt * spin;
  const fit = camera.aspect < 1 ? 1 / Math.max(0.55, camera.aspect) : 1;
  const r = span * radiusMul * fit;
  camera.position.set(maze.cx + Math.sin(skyA) * r, span * height * fit, maze.cz + Math.cos(skyA) * r);
  camera.lookAt(maze.cx, 0, maze.cz);
  if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
  focus.set(maze.cx, 0, maze.cz);
  setShadow(focus, span * 0.62);
}

function updateCamera(dt: number) {
  shake = Math.max(0, shake - dt * 1.5);
  if (mode === 'menu') skyCam(dt, 0.72, 0.62, 0.06);
  else if (mode === 'watch') {
    if (camMode === 'sky' || !ghosts.length) skyCam(dt, 0.5, 0.95, 0.03);
    else {
      const g = follow ?? standingOrder().find((x) => !x.done) ?? ghosts[0];
      const i = Math.min(g.s.length - 1, Math.floor(wT / SAMPLE_MS));
      const s = g.s[i];
      chaseCam(dt, false, { x: g.x, y: g.y, z: g.z, h: s.h, vx: g.vx, vz: g.vz, crashed: s.state === 2 });
    }
  } else if (mode === 'done') {
    skyA += dt * 0.4;
    tmpV.set(bike.x + Math.sin(skyA) * 9, bike.y + 4.5, bike.z + Math.cos(skyA) * 9);
    camPos.lerp(tmpV, 1 - Math.exp(-dt * 2));
    camera.position.copy(camPos);
    camera.lookAt(bike.x, bike.y + 1, bike.z);
  } else chaseCam(dt);
  scene.userData.sky.position.copy(camera.position);
  // From high up, push the fog out past the maze so it stays crisp.
  const high = (mode === 'watch' && camMode === 'sky') || mode === 'menu';
  const camD = camera.position.distanceTo(focus);
  const fog = scene.fog as THREE.Fog;
  const far = high ? camD * 2.6 : 330, near = high ? camD * 1.05 : 70;
  fog.far += (far - fog.far) * Math.min(1, dt * 3);
  fog.near += (near - fog.near) * Math.min(1, dt * 3);
}

// ---------------------------------------------------------------- minimap

const mini = $('mini') as HTMLCanvasElement;
const mg = mini.getContext('2d')!;
function drawMini() {
  const show = mode === 'ride' || mode === 'count';
  if (!show) return;
  const wpx = mini.clientWidth, dpr = Math.min(2, devicePixelRatio);
  const hpx = mini.clientHeight;
  if (mini.width !== Math.round(wpx * dpr) || mini.height !== Math.round(hpx * dpr)) { mini.width = Math.round(wpx * dpr); mini.height = Math.round(hpx * dpr); }
  mg.setTransform(dpr, 0, 0, dpr, 0, 0);
  mg.clearRect(0, 0, wpx, hpx);
  const pad = 10;
  const sc = Math.min((wpx - pad * 2) / (maze.x1 - maze.x0 - 76), (hpx - pad * 2) / (maze.z1 - maze.z0 - 76)); // the lanes, not the empty margins
  // the finish is at the top
  const X = (x: number) => wpx / 2 - (x - maze.cx) * sc, Z = (z: number) => hpx / 2 - (z - maze.cz) * sc;
  mg.lineJoin = 'round'; mg.lineCap = 'round';
  // every lane: a dark casing, then the dirt on top, tinted by kind (boost blue, jumps amber, mud dark)
  const tint: Record<Kind, string> = { flat: 'rgba(255,244,232,0.9)', twisty: 'rgba(255,244,232,0.9)', rollers: 'rgba(255,214,150,0.95)', table: 'rgba(255,179,71,0.98)', jump: 'rgba(255,150,60,0.98)', boost: 'rgba(90,230,255,0.98)', mud: 'rgba(150,120,100,0.95)' };
  for (const wide of [true, false]) for (const e of maze.edges) {
    mg.beginPath();
    for (let i = 0; i < e.n; i += 2) mg.lineTo(X(e.px[i]), Z(e.pz[i]));
    mg.lineTo(X(e.px[e.n - 1]), Z(e.pz[e.n - 1]));
    mg.strokeStyle = wide ? 'rgba(20,12,26,0.65)' : tint[e.kind]; mg.lineWidth = wide ? 5.5 : 2.6; mg.stroke();
  }
  // closed tile sides
  mg.strokeStyle = 'rgba(255,244,232,0.3)'; mg.lineWidth = 1;
  mg.beginPath();
  for (let w = 0; w < maze.walls.length; w += 4) { mg.moveTo(X(maze.walls[w]), Z(maze.walls[w + 1])); mg.lineTo(X(maze.walls[w + 2]), Z(maze.walls[w + 3])); }
  mg.stroke();
  mg.fillStyle = '#3fc1c9';
  mg.beginPath(); mg.arc(X(maze.nodes[maze.start].x), Z(maze.nodes[maze.start].z), 3.5, 0, Math.PI * 2); mg.fill();
  const pulse = 0.6 + Math.sin(performance.now() / 200) * 0.3;
  mg.fillStyle = `rgba(255,209,102,${pulse})`;
  mg.beginPath(); mg.arc(X(maze.nodes[maze.fin].x), Z(maze.nodes[maze.fin].z), 5, 0, Math.PI * 2); mg.fill();
  for (const g of ghosts) {
    mg.fillStyle = css(g.color);
    mg.globalAlpha = 0.7;
    mg.beginPath(); mg.arc(X(g.x), Z(g.z), 2.5, 0, Math.PI * 2); mg.fill();
  }
  mg.globalAlpha = 1;
  const px = X(bike.x), pz = Z(bike.z), fwx = -Math.sin(bike.h), fwz = -Math.cos(bike.h);
  mg.fillStyle = css(PALETTE[save.color]);
  mg.strokeStyle = '#fff';
  mg.lineWidth = 1.2;
  mg.beginPath();
  mg.moveTo(px + fwx * 7, pz + fwz * 7);
  mg.lineTo(px - fwx * 4 + fwz * 4, pz - fwz * 4 - fwx * 4);
  mg.lineTo(px - fwx * 4 - fwz * 4, pz - fwz * 4 + fwx * 4);
  mg.closePath();
  mg.fill(); mg.stroke();
}

// ---------------------------------------------------------------- menu wiring

const nameInput = $('mName') as HTMLInputElement;
nameInput.value = save.name;
nameInput.addEventListener('input', () => {
  nameInput.value = nameInput.value.toUpperCase().replace(/[^A-Z0-9 ]/g, '');
  const n = cleanName(nameInput.value);
  if (n) { save.name = n; persist(); }
});
const swatches = $('mColors');
function drawSwatches() {
  swatches.innerHTML = PALETTE.map((c, i) => `<button data-i="${i}" class="${i === save.color ? 'on' : ''}" style="background:${css(c)}" title="Bike colour"></button>`).join('');
}
drawSwatches();
swatches.addEventListener('click', (e) => {
  const i = Number((e.target as HTMLElement).dataset.i);
  if (!Number.isInteger(i)) return;
  save.color = i;
  persist();
  drawSwatches();
  rebuildRiders();
});

// rider look: hat and hair pickers, hair colour and skin swatches, and a turntable preview
function drawLooks() {
  const l = unpackLook(save.look);
  $('lHat').textContent = HATS[l.hat];
  $('lHair').textContent = HAIRS[l.hair];
  const dots = (cols: number[], on: number, k: string, title: string) =>
    cols.map((c, i) => `<button data-k="${k}" data-i="${i}" class="${i === on ? 'on' : ''}" style="background:${css(c)}" title="${title}"></button>`).join('');
  $('lHairColor').innerHTML = `<span>Color</span>${dots(HAIR_COLORS, l.hairColor, 'hairColor', 'Hair colour')}`;
  $('lSkin').innerHTML = `<span>Skin</span>${dots(SKINS, l.skin, 'skin', 'Skin tone')}`;
}
drawLooks();
$('menu').querySelector('.looks')!.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('button');
  if (!t?.dataset.k) return;
  const l = unpackLook(save.look);
  const k = t.dataset.k as keyof Look;
  const n = { hat: HATS.length, hair: HAIRS.length, hairColor: HAIR_COLORS.length, skin: SKINS.length }[k];
  l[k] = t.dataset.d ? (l[k] + Number(t.dataset.d) + n) % n : Number(t.dataset.i);
  save.look = packLook(l);
  persist();
  drawLooks();
  rebuildRiders();
});

const prevCanvas = $('mPreview') as HTMLCanvasElement;
const prevScene = new THREE.Scene();
prevScene.add(new THREE.HemisphereLight(0xffe4cc, 0x5a3a4e, 1.5));
const prevSun = new THREE.DirectionalLight(0xffdcb0, 2.4);
prevSun.position.set(3, 5, 4);
prevScene.add(prevSun);
const prevCam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
prevCam.position.set(0, 1.55, 5.9);
prevCam.lookAt(0, 1.02, -0.05);
let prevR: THREE.WebGLRenderer | null = null;
let prevRig: Rig | null = null;
let prevMat: THREE.MeshToonMaterial | null = null;
let prevSpin = -0.9;

function rebuildRiders() {
  disposeRig(rig);
  rig = makeRig(PALETTE[save.color], lookOf(colorCode()), false);
  scene.add(rig.root);
  poseBike();
  if (prevRig) disposeRig(prevRig);
  prevRig = null;
}

function drawPreview(dt: number) {
  if (mode !== 'menu' || $('menu').classList.contains('hidden')) return;
  const w = prevCanvas.clientWidth;
  if (!w) return;
  if (!prevR) {
    try { prevR = new THREE.WebGLRenderer({ canvas: prevCanvas, antialias: true, alpha: true }); } catch { return; }
    // its own copy of the bike material: reflections can't be shared between two WebGL canvases
    prevMat = RIG_MAT.clone();
  }
  const px = Math.round(w * Math.min(2, devicePixelRatio));
  if (prevCanvas.width !== px) { prevR.setPixelRatio(Math.min(2, devicePixelRatio)); prevR.setSize(w, w, false); }
  if (!prevRig) {
    prevRig = makeRig(PALETTE[save.color], lookOf(colorCode()), false, undefined, prevMat ?? RIG_MAT);
    prevRig.root.position.z = 0.1;
    prevScene.add(prevRig.root);
  }
  prevSpin += dt * 0.7;
  prevRig.root.rotation.y = prevSpin;
  prevR.render(prevScene, prevCam);
}
const ghostBox = $('mGhosts') as HTMLInputElement;
ghostBox.checked = save.ghosts;
ghostBox.addEventListener('change', () => { save.ghosts = ghostBox.checked; persist(); });

$('mRide').addEventListener('click', () => startRide());
$('mWatch').addEventListener('click', () => void startWatch());
$('dAgain').addEventListener('click', () => startRide());
$('dWatch').addEventListener('click', () => void startWatch(maze.day));
$('dMenu').addEventListener('click', () => showMenu());
$('hMenu').addEventListener('click', () => showMenu());
$('hRestart').addEventListener('click', () => startRide());
const dName = $('dName') as HTMLInputElement;
dName.addEventListener('input', () => { dName.value = dName.value.toUpperCase().replace(/[^A-Z0-9 ]/g, ''); });
const saveName = () => {
  const n = cleanName(dName.value);
  if (!n) { $('doneSub').textContent = 'Names need 3 to 14 letters or numbers.'; return; }
  save.name = n;
  nameInput.value = n;
  persist();
  show('doneName', false);
  void submitPending();
};
$('dSave').addEventListener('click', saveName);
dName.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveName(); });

// ---------------------------------------------------------------- loop

let last = performance.now();
let time = 0;
let paused = false; // test hook only
/** Weather: snow falls on Frost Pass, embers rise over Ember Fields. A few motes a frame, around the camera. */
function ambient(dt: number) {
  const id = maze.theme.id;
  if (id !== 'snow' && id !== 'volcano') return;
  const n = Math.random() < dt * 90 ? 2 : 0;
  for (let k = 0; k < n; k++) {
    const x = camera.position.x + (Math.random() - 0.5) * 70, z = camera.position.z + (Math.random() - 0.5) * 70;
    if (id === 'snow') spark(x, camera.position.y + 6 + Math.random() * 10, z, 1.5, -5 - Math.random() * 3, 0.5, 0xffffff, 3, 'drift');
    else spark(x, heightAt(maze, x, z) + Math.random() * 2, z, (Math.random() - 0.5) * 2, 2 + Math.random() * 3, (Math.random() - 0.5) * 2, 0xff8a3c, 2.5, 'drift');
  }
}

function update(dt: number) {
  time += dt;
  frameDt = dt;
  if (mode === 'count' || mode === 'ride' || mode === 'done') updateRide(dt);
  else if (mode === 'watch') updateWatch(dt);
  else poseBike();
  ambient(dt);
  updateParticles(dt);
  updateCamera(dt);
  if (boostTex) boostTex.offset.y = -time * 1.6;
  uTime.value = time;
  driftClouds(dt);
  if (finishBeam) (finishBeam.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(time * 3) * 0.06;
  drawMini();
}
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) update(dt);
  if (renderer.domElement.width > 0) draw();
  drawPreview(dt);
}
showMenu();
requestAnimationFrame(frame);

// npm run thumbs: no menus, the test rider out on today's road
if (new URLSearchParams(location.search).has('thumb')) {
  botOn = true;
  loadMaze(dayKey());
  bike = newBike(maze); samples = [sampleOf(bike)];
  mode = 'ride'; acc = 0;
  setScreens({});
  camH = bike.h; chaseCam(1, true);
}

// Test hook for headless checks.
(window as unknown as Record<string, unknown>).__moto = {
  genTrack, checkRun: (pts: Sample[], ms: number) => checkRun(genGate(maze.day), pts, ms, MAX_SAMPLES),
  /** Ride any day's track (results aren't saved for days that aren't today). */
  rideDay(day: string) {
    loadMaze(day); clearGhosts();
    bike = newBike(maze); samples = [sampleOf(bike)];
    mode = 'ride'; acc = 0; rig.root.visible = true;
    setScreens({ hud: true });
    camH = bike.h; chaseCam(1, true);
  },
  get mode() { return mode; },
  get bike() { return bike; },
  get maze() { return maze; },
  get ghosts() { return ghosts; },
  get samples() { return samples; },
  get wT() { return wT; },
  set wT(v: number) { wT = v; },
  save,
  update,
  startRide,
  startWatch,
  showMenu,
  setBot(on: boolean) { botOn = on; },
  pause(on: boolean) { paused = on; },
  camera,
  shot(w: number, h: number) {
    draw();
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(renderer.domElement, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.86);
  },
  render: () => draw(), scene,
  skipCount() { countT = 0.0001; },
  noInput,
};

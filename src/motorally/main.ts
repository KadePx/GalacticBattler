import * as THREE from 'three';
import { merge, paint, place } from '../rotwave/models';
import {
  CELL, HALF_W, LAUNCH, TRAIL_HALF, type Theme, type Track,
  buildGrid, checkRun, dayKey, finishOf, genTrack, guess, hash, heightAt, inWorld, rng, shiftDay, startOf, trackNum, waterLevel,
} from './track';
import { type Bike, type Ev, type Input, DT, SAMPLE_EVERY, newBike, noInput, speedOf, step, wrap } from './sim';
import { type Sample, MAX_SAMPLES, SAMPLE_MS, decode, encode, stepsToMs } from './path';
import {
  type Look, FLAME_POS, FORK_PIVOT, FRONT_AXLE, HAIRS, HAIR_COLORS, HATS, REAR_AXLE, SKINS,
  forkParts, frameParts, packLook, unpackLook, wheelGeo,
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
function persist() {
  const keep = [dayKey(), dayKey(Date.now() - 864e5)];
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
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const FOG = 0xf4ae86; // each day's theme sets its own sky, fog and light: see applyTheme
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.Fog(FOG, 50, 210);
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2400);

{
  const g = new THREE.SphereGeometry(700, 18, 12);
  const pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0x40357f), mid = new THREE.Color(0xd9799a), low = new THREE.Color(FOG), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 700;
    if (y > 0.15) c.copy(mid).lerp(top, Math.min(1, (y - 0.15) / 0.6));
    else c.copy(low).lerp(mid, Math.max(0, (y + 0.05) / 0.2));
    cols.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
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
const SUN_OFF = new THREE.Vector3(38, 70, 22);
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

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0.05 });
// the road lies a hand's width above the ground it is draped on; the offset stops the two fighting
const ROAD_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const RAMP_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide });
const GHOST_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, transparent: true, opacity: 0.45, depthWrite: false });

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- bike models

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, n: number) => new THREE.CylinderGeometry(a, b, h, n);
const HALF = Math.PI / 2;

const WHEEL_GEO = merge(wheelGeo());
const FLAME_GEO = new THREE.ConeGeometry(0.13, 0.9, 6).rotateX(-HALF).translate(0, 0, -0.45);
const FLAME_MAT = new THREE.MeshBasicMaterial({ color: 0x7ff6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });

interface Rig { root: THREE.Group; pitch: THREE.Group; roll: THREE.Group; fork?: THREE.Group; wf?: THREE.Mesh; wr?: THREE.Mesh; flame: THREE.Mesh; label?: THREE.Sprite; body: THREE.Mesh }

function makeRig(color: number, look: Look, ghost: boolean, name?: string): Rig {
  const root = new THREE.Group(), pitch = new THREE.Group(), roll = new THREE.Group();
  root.add(pitch);
  pitch.add(roll);
  let body: THREE.Mesh, fork: THREE.Group | undefined, wf: THREE.Mesh | undefined, wr: THREE.Mesh | undefined;
  if (ghost) {
    // One draw call per ghost: everything merged.
    const fp = forkParts(color).map((g) => g.translate(...FORK_PIVOT));
    const wa = WHEEL_GEO.clone().translate(...REAR_AXLE), wb = WHEEL_GEO.clone().translate(0, 0.36, 0.8);
    body = new THREE.Mesh(merge([...frameParts(color, look), ...fp, wa, wb]), GHOST_MAT);
    roll.add(body);
  } else {
    body = new THREE.Mesh(merge(frameParts(color, look)), MAT);
    fork = new THREE.Group();
    fork.position.set(...FORK_PIVOT);
    fork.add(new THREE.Mesh(merge(forkParts(color)), MAT));
    wf = new THREE.Mesh(WHEEL_GEO, MAT);
    wf.position.set(...FRONT_AXLE);
    fork.add(wf);
    wr = new THREE.Mesh(WHEEL_GEO, MAT);
    wr.position.set(...REAR_AXLE);
    roll.add(body, fork, wr);
    for (const o of [body, wf, wr, fork.children[0] as THREE.Mesh]) { o.castShadow = true; }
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
  return { root, pitch, roll, fork, wf, wr, flame, label, body };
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
  if (r.body.material === GHOST_MAT || r.body.material === MAT) r.body.geometry.dispose();
  if (r.fork) ((r.fork.children[0] as THREE.Mesh).geometry).dispose();
  if (r.label) { (r.label.material as THREE.SpriteMaterial).map?.dispose(); r.label.material.dispose(); }
}

/** Pose a rig from a state. tumble > 0 spins it like a wipeout. */
function poseRig(r: Rig, x: number, y: number, z: number, h: number, pitch: number, lean: number, crashed: boolean, tumble: number) {
  r.root.position.set(x, y + (crashed ? 0.45 : 0), z);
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
function propParts(kind: string, s: number, r: () => number): THREE.BufferGeometry[] {
  const cone = (rad: number, h: number, n: number) => new THREE.ConeGeometry(rad, h, n);
  switch (kind) {
    case 'cactus': {
      const hh = (2.2 + r() * 2.2) * s, side = r() < 0.5 ? 1 : -1;
      return [
        paint(place(box(0.7, hh, 0.7), [0, hh / 2, 0]), 0x5f9a4a, 0.15, r),
        paint(place(box(0.5, 1.4, 0.5), [side * 0.75, hh * 0.6, 0]), 0x5f9a4a, 0.15, r),
        paint(place(box(0.8, 0.4, 0.5), [side * 0.45, hh * 0.45, 0]), 0x5f9a4a, 0.15, r),
      ];
    }
    case 'pine': case 'snowpine': case 'maple': {
      const hh = (5 + r() * 4) * s;
      const leaf = kind === 'pine' ? [0x2f6b3c, 0x3a7d45, 0x286034] : kind === 'snowpine' ? [0x3f6f5a, 0xf2f6fb, 0xe3edf5] : [0xe0622a, 0xf0a030, 0xc23a2a];
      const parts = [paint(place(cyl(0.22 * s, 0.34 * s, hh * 0.45, 6), [0, hh * 0.22, 0]), 0x6a4a32, 0.12, r)];
      if (kind === 'maple') {
        const c = leaf[Math.floor(r() * 3)];
        parts.push(paint(place(new THREE.IcosahedronGeometry(hh * 0.3, 0), [0, hh * 0.62, 0], [r() * 3, r() * 3, 0], [1, 0.85, 1]), c, 0.16, r));
        parts.push(paint(place(new THREE.IcosahedronGeometry(hh * 0.2, 0), [hh * 0.16, hh * 0.84, 0.2], [r() * 3, r() * 3, 0]), c, 0.2, r));
      } else {
        for (let k = 0; k < 3; k++) parts.push(paint(place(cone((1.75 - k * 0.42) * s, hh * 0.36, 7), [0, hh * (0.42 + k * 0.2), 0], [0, r() * 3, 0]), leaf[kind === 'snowpine' ? (k === 0 ? 0 : 1 + (k % 2)) : k], 0.12, r));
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
    default: { // rock
      const rs = 1.3 * s;
      return [paint(place(new THREE.DodecahedronGeometry(rs, 0), [0, rs * 0.45, 0], [r() * 3, r() * 3, r() * 3], [1, 0.72, 1]), 0x8a8078, 0.16, r)];
    }
  }
}

const tA = new THREE.Color(), tB = new THREE.Color(), tC = new THREE.Color();

/** Sky, fog and light for the day's theme. */
function applyTheme(th: Theme) {
  const [top, mid, low] = th.sky;
  scene.background = new THREE.Color(low);
  (scene.fog as THREE.Fog).color.setHex(low);
  const sky = scene.userData.sky as THREE.Mesh;
  const pos = sky.geometry.attributes.position, col = sky.geometry.attributes.color;
  tA.setHex(top); tB.setHex(mid); tC.setHex(low);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 700;
    if (y > 0.15) c.copy(tB).lerp(tA, Math.min(1, (y - 0.15) / 0.6));
    else c.copy(tC).lerp(tB, Math.max(0, (y + 0.05) / 0.2));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
  hemi.color.setHex(th.hemiSky); hemi.groundColor.setHex(th.hemiGround);
  sun.color.setHex(th.sun); sun.intensity = th.sunPower;
}

function buildWorld(m: Track) {
  if (world) {
    world.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | undefined;
      if (mat && mat !== MAT && mat !== ROAD_MAT && mat !== RAMP_MAT) { (mat as THREE.MeshBasicMaterial).map?.dispose(); mat.dispose(); }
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

  // The ground: every grid cell is two flat triangles, coloured by height, steepness and how near the road is.
  {
    const low = new THREE.Color(th.ground[0]), high = new THREE.Color(th.ground[1]), steep = new THREE.Color(th.ground[2]), verge = new THREE.Color(th.verge);
    const cells = (g.w - 1) * (g.h - 1);
    const pos = new Float32Array(cells * 18), col = new Float32Array(cells * 18);
    const c = new THREE.Color();
    let o = 0;
    const tri = (i0: number, j0: number, i1: number, j1: number, i2: number, j2: number) => {
      const k0 = j0 * g.w + i0, k1 = j1 * g.w + i1, k2 = j2 * g.w + i2;
      const y0 = g.y[k0], y1 = g.y[k1], y2 = g.y[k2];
      const hi = Math.max(y0, y1, y2), lo = Math.min(y0, y1, y2);
      const d = (g.d[k0] + g.d[k1] + g.d[k2]) / 3;
      const t = Math.max(0, Math.min(1, ((y0 + y1 + y2) / 3 + th.hill * 0.2) / (th.hill * 1.3)));
      c.copy(low).lerp(high, t);
      if (hi - lo > CELL * 0.62) c.copy(steep);
      else if (d < HALF_W + 3.5) c.lerp(verge, 0.85);
      c.multiplyScalar(0.93 + r() * 0.14);
      for (const [i, j, y] of [[i0, j0, y0], [i1, j1, y1], [i2, j2, y2]]) {
        pos[o] = g.x0 + i * CELL; pos[o + 1] = y; pos[o + 2] = g.z0 + j * CELL;
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
        o += 3;
      }
    };
    for (let j = 0; j < g.h - 1; j++) for (let i = 0; i < g.w - 1; i++) {
      tri(i, j, i, j + 1, i + 1, j);
      tri(i + 1, j + 1, i + 1, j, i, j + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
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
      p.setY(i, m.land(x, z, 1e9) - (inWorld(m, x, z, CELL) ? 80 : 0.6)); // well under the map itself, whose valleys run deep
    }
    const flat = geo.toNonIndexed();
    geo.dispose();
    flat.computeVertexNormals();
    const fp = flat.attributes.position, fn = flat.attributes.normal;
    const col = new Float32Array(fp.count * 3);
    const low = new THREE.Color(th.ground[0]), high = new THREE.Color(th.ground[1]), steep = new THREE.Color(th.ground[2]), c = new THREE.Color();
    for (let i = 0; i < fp.count; i += 3) {
      const y = (fp.getY(i) + fp.getY(i + 1) + fp.getY(i + 2)) / 3;
      c.copy(low).lerp(high, Math.max(0, Math.min(1, (y + th.hill * 0.2) / (th.hill * 1.3))));
      if (fn.getY(i) < 0.8) c.lerp(steep, 0.9);
      if (th.id !== 'snow' && th.id !== 'volcano' && th.rim > 0 && y > th.hill * 3.4 + 34 + th.rim * 0.85) c.lerp(tA.setHex(0xf4f6fa), 0.8); // snow caps
      c.multiplyScalar(0.93 + r() * 0.14);
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
    world.add(new THREE.Mesh(flat, MAT));
  }
  // Sea or lava.
  waterMesh = null;
  if (th.water !== undefined) {
    const lava = th.id === 'volcano';
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(m.rad * 2 + 900, m.rad * 2 + 900).rotateX(-HALF),
      new THREE.MeshBasicMaterial({ color: th.water, transparent: !lava, opacity: lava ? 1 : 0.82 }));
    waterMesh.position.y = waterY;
    world.add(waterMesh);
  }
  // The road: a ribbon laid on the ground, a painted line down each edge.
  {
    const pos: number[] = [], col: number[] = [];
    const road = new THREE.Color(th.road), edge = new THREE.Color(th.edge), c = new THREE.Color();
    const offs = [-HALF_W, -HALF_W + 0.55, -2, 2, HALF_W - 0.55, HALF_W];
    const pt = (i: number, off: number, lift: number): [number, number, number] => {
      const x = m.px[i] - Math.cos(m.hd[i]) * off, z = m.pz[i] + Math.sin(m.hd[i]) * off;
      return [x, heightAt(m, x, z) + lift, z];
    };
    for (let i = 0; i < m.n - 1; i++) {
      const j = i + 1;
      for (let k = 0; k < offs.length - 1; k++) {
        const line = k === 0 || k === offs.length - 2;
        if (line && Math.floor(i / 4) % 2) c.copy(road).multiplyScalar(0.9);
        else if (line) c.copy(edge);
        else c.copy(road).multiplyScalar((k === 2 ? 1.06 : 0.97) + r() * 0.06);
        // right of travel is -x of the bike, so offsets run right to left: wind the quad to face up
        const a = pt(i, offs[k], 0.1), b = pt(i, offs[k + 1], 0.1), d = pt(j, offs[k], 0.1), e = pt(j, offs[k + 1], 0.1);
        pos.push(...a, ...b, ...d, ...b, ...e, ...d);
        for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
      }
    }
    // Trails: a narrow strip of worn ground straight across a bend, no paint.
    const worn = new THREE.Color(th.road).lerp(new THREE.Color(th.verge), 0.55);
    for (const t of m.trails) {
      const len = Math.hypot(t.bx - t.ax, t.bz - t.az), ux = (t.bx - t.ax) / len, uz = (t.bz - t.az) / len;
      const tp = (u: number, v: number): [number, number, number] => { const x = t.ax + ux * u - uz * v, z = t.az + uz * u + ux * v; return [x, heightAt(m, x, z) + 0.09, z]; };
      for (let u = 4; u < len - 4; u += 2) for (const [v0, v1] of [[TRAIL_HALF, 0], [0, -TRAIL_HALF]]) {
        c.copy(worn).multiplyScalar(0.92 + r() * 0.14);
        const a = tp(u, v0), b = tp(u, v1), d = tp(u + 2, v0), e = tp(u + 2, v1);
        pos.push(...a, ...b, ...d, ...b, ...e, ...d);
        for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
      }
    }
    const mesh = triMesh(pos, col, ROAD_MAT);
    mesh.receiveShadow = true;
    world.add(mesh);
  }
  // Ramps: a wedge standing on the road.
  if (m.ramps.length) {
    const pos: number[] = [], col: number[] = [];
    const top = new THREE.Color(0xffa630), side = new THREE.Color(0x3a2a1e), stripe = new THREE.Color(0x2a1d10);
    for (const rp of m.ramps) {
      const fx = Math.sin(rp.h), fz = Math.cos(rp.h);
      const at = (u: number, v: number, up: number): [number, number, number] => {
        // sample just inside the ramp's footprint, where heightAt includes the slope
        const uu = Math.max(0.01, Math.min(rp.len - 0.01, u)), vv = v * 0.998;
        const y = heightAt(m, rp.x + fx * uu - fz * vv, rp.z + fz * uu + fx * vv);
        return [rp.x + fx * u - fz * v, up ? y : y - rp.rise * (uu / rp.len) - 0.4, rp.z + fz * u + fx * v];
      };
      const quad = (a: number[], b: number[], c2: number[], d: number[], cc: THREE.Color) => {
        pos.push(...a, ...b, ...c2, ...a, ...c2, ...d);
        for (let q = 0; q < 6; q++) col.push(cc.r, cc.g, cc.b);
      };
      const strips = 6;
      for (let k = 0; k < strips; k++) {
        const u0 = (k / strips) * rp.len, u1 = ((k + 1) / strips) * rp.len;
        quad(at(u0, rp.half, 1), at(u1, rp.half, 1), at(u1, -rp.half, 1), at(u0, -rp.half, 1), k === strips - 1 ? stripe : k % 2 ? top : tA.copy(top).multiplyScalar(0.9));
        quad(at(u0, -rp.half, 1), at(u1, -rp.half, 1), at(u1, -rp.half, 0), at(u0, -rp.half, 0), side);
        quad(at(u1, rp.half, 1), at(u0, rp.half, 1), at(u0, rp.half, 0), at(u1, rp.half, 0), side);
      }
      quad(at(rp.len, rp.half, 1), at(rp.len, rp.half, 0), at(rp.len, -rp.half, 0), at(rp.len, -rp.half, 1), side);
    }
    const mesh = triMesh(pos, col, RAMP_MAT);
    mesh.castShadow = true;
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
  for (const [s0, banner] of [[startOf(m), 0x3fc1c9], [finishOf(m), 0xffd166]] as const) {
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
      for (const p of propParts(o.kind, o.s, r)) parts.push(place(p, [o.x, y - 0.15, o.z], [0, r() * 6.28, 0]));
    }
    // beyond the edge of the map: scenery only
    const reach = m.rad + 330;
    for (let k = 0; k < 520; k++) {
      const x = (r() * 2 - 1) * reach, z = (r() * 2 - 1) * reach;
      const kind = th.props[Math.floor(r() * th.props.length)];
      if (inWorld(m, x, z, -3)) continue;
      const y = m.land(x, z, 1e9) - 0.6;
      if (y < waterY + 0.6) continue;
      if (kind === 'mesa') {
        if (r() > 0.3) continue;
        const rad2 = 12 + r() * 24, hh = 16 + r() * 34;
        parts.push(paint(place(cyl(rad2 * 0.8, rad2, hh, 7), [x, y + hh / 2 - 2, z], [0, r() * 3, 0]), [0xc8643c, 0xb4553a, 0xd9814e][k % 3], 0.12, r));
        parts.push(paint(place(cyl(rad2 * 0.82, rad2 * 0.8, 2, 7), [x, y + hh - 1, z], [0, r() * 3, 0]), 0xe8a070, 0.1, r));
        continue;
      }
      const s = 1.6 * (0.8 + r() * 0.9);
      for (const p of propParts(kind, s, r)) parts.push(place(p, [x, y - 0.2, z], [0, r() * 6.28, 0]));
    }
    if (parts.length) {
      const mesh = new THREE.Mesh(merge(parts), MAT);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      world.add(mesh);
    }
  }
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
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.32, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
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
  flip() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.15, 'square', 0.08, i * 0.07)); }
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

/** Test rider: aims at the road a little way ahead and slows for the bends it can see coming. */
function botInput(): Input {
  const b = bike, m = maze;
  const sp = speedOf(b);
  const ahead = Math.min(m.n - 1, b.seg + 5 + Math.floor(sp * 0.42));
  const err = wrap(Math.atan2(m.px[ahead] - b.x, m.pz[ahead] - b.z) - b.h);
  let tight = 0;
  for (let k = 4; k < 46; k++) tight = Math.max(tight, Math.abs(m.curv[Math.min(m.n - 1, b.seg + k)]));
  const safe = Math.sqrt((19 * m.theme.grip) / Math.max(tight, 1e-4));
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
  r.body.material = solid ? MAT : GHOST_MAT;
  if (r.label) r.label.material.opacity = solid ? 1 : 0.7;
  scene.add(r.root);
  const g: Ghost = { prog: Float32Array.from(s, (p) => guess(maze, p.x, p.z)), name: run.name, color, ms: run.ms, s, me: run.me, rig: r, done: false, x: s[0].x, z: s[0].z, y: s[0].y, vx: 0, vz: 0 };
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
  const mine = save.rbest[day];
  let s = `Track #${trackNum(day)} · <b>${maze.theme.name}</b> · new track in ${untilReset()}`;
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
    const mine = save.rbest[day];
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
  const mine = save.rbest[day];
  $('timeSub').textContent = mine ? `BEST ${fmt(mine.ms)}` : `TRACK #${maze.num} · ${maze.theme.name.toUpperCase()}`;
  $('keys').classList.toggle('hidden', !!mine);
  camH = bike.h;
  chaseCam(1, true);
}

let quiet = false; // the wipeout already has its own message (splash, edge of the map)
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
      if (v > 5) { sfx.land(v); burst(b.x, b.y + 0.2, b.z, 12, maze.theme.dust, 5, false); shake = Math.max(shake, Math.min(0.3, v * 0.025)); }
      break;
    case 'jump': sfx.jump(); break;
    case 'flip': sfx.flip(); sfx.boost(); toast(v > 1 ? 'DOUBLE FLIP!' : 'BACKFLIP!', '+ BOOST'); break;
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
    for (const g of ghosts) poseGhost(g, t, dt);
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
  rig.flame.visible = b.boostT > 0;
  if (rig.flame.visible) rig.flame.scale.set(1, 1, 0.7 + Math.random() * 0.6);
}

function finishRide() {
  mode = 'done';
  samples.push(sampleOf(bike));
  const ms = stepsToMs(bike.steps);
  const day = maze.day;
  const path = encode(samples);
  const prev = save.rbest[day];
  const pb = !prev || ms < prev.ms;
  const storable = samples.length <= MAX_SAMPLES;
  if (pb && storable) { save.rbest[day] = { ms, path }; persist(); }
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
  if (!runs.some((r) => r.me) && save.rbest[day]) runs.push({ name: save.name || 'YOU', color: colorCode(), ms: save.rbest[day].ms, path: save.rbest[day].path, me: true });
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

/** How far along a ghost is at the watch clock: the road point nearest to it (so a shortcut shows as a jump ahead). */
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
  const far = high ? camD * 2.6 : 210, near = high ? camD * 1.05 : 50;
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
  const sc = Math.min((wpx - pad * 2) / (maze.x1 - maze.x0 - 120), (hpx - pad * 2) / (maze.z1 - maze.z0 - 120)); // the road, not the empty margins
  // the finish is at the top: the map is turned so "ahead" on the road is mostly up
  const X = (x: number) => wpx / 2 - (x - maze.cx) * sc, Z = (z: number) => hpx / 2 - (z - maze.cz) * sc;
  mg.lineJoin = 'round'; mg.lineCap = 'round';
  mg.beginPath();
  for (let i = 0; i < maze.n; i += 3) mg.lineTo(X(maze.px[i]), Z(maze.pz[i]));
  mg.strokeStyle = 'rgba(20,12,26,0.6)'; mg.lineWidth = 7; mg.stroke();
  mg.strokeStyle = 'rgba(255,244,232,0.9)'; mg.lineWidth = 3.5; mg.stroke();
  // shortcuts: dotted
  mg.setLineDash([2, 4]); mg.lineWidth = 2; mg.strokeStyle = 'rgba(255,244,232,0.75)';
  for (const t of maze.trails) { mg.beginPath(); mg.moveTo(X(t.ax), Z(t.az)); mg.lineTo(X(t.bx), Z(t.bz)); mg.stroke(); }
  mg.setLineDash([]);
  const pulse = 0.6 + Math.sin(performance.now() / 200) * 0.3;
  mg.fillStyle = `rgba(255,209,102,${pulse})`;
  mg.beginPath(); mg.arc(X(maze.px[maze.finI]), Z(maze.pz[maze.finI]), 5, 0, Math.PI * 2); mg.fill();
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
  }
  const px = Math.round(w * Math.min(2, devicePixelRatio));
  if (prevCanvas.width !== px) { prevR.setPixelRatio(Math.min(2, devicePixelRatio)); prevR.setSize(w, w, false); }
  if (!prevRig) {
    prevRig = makeRig(PALETTE[save.color], lookOf(colorCode()), false);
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
  if (mode === 'count' || mode === 'ride' || mode === 'done') updateRide(dt);
  else if (mode === 'watch') updateWatch(dt);
  else poseBike();
  ambient(dt);
  updateParticles(dt);
  updateCamera(dt);
  if (boostTex) boostTex.offset.y = -time * 1.6;
  if (finishBeam) (finishBeam.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(time * 3) * 0.06;
  drawMini();
}
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) update(dt);
  if (renderer.domElement.width > 0) renderer.render(scene, camera);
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
  genTrack, checkRun: (pts: Sample[], ms: number) => checkRun(maze, pts, ms, MAX_SAMPLES),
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
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(renderer.domElement, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.86);
  },
  render: () => renderer.render(scene, camera),
  skipCount() { countT = 0.0001; },
  noInput,
};

// Pebble Rush: steer a crowd of pebble folk down a plank road over a gorge. Pick the better
// side of every gate, knock crates open with thrown stones, push through mudling squads and
// topple the stone Warden at the end. Coins buy upgrades between levels.
import * as THREE from 'three';
import { merge, paint, place } from '../rotwave/models';
import { type Choice, type Crate, type Gate, type Level, type Squad, ROAD_HALF, apply, good, label, makeLevel } from './level';

// ---------------------------------------------------------------- save

interface Save { level: number; coins: number; up: { crowd: number; power: number; rate: number }; best: number; muted: boolean }
const KEY = 'pebble-rush:v1';
function load(): Save {
  const d: Save = { level: 1, coins: 0, up: { crowd: 0, power: 0, rate: 0 }, best: 0, muted: false };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return d; }
}
const save = load();
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode */ } };

const UPS = {
  crowd: { name: 'Bigger start', what: (l: number) => `Start with ${startCrowd(l + 1)}` },
  power: { name: 'Harder throws', what: (l: number) => `${l + 2} damage a stone` },
  rate: { name: 'Quicker hands', what: (l: number) => `${Math.round((1 + 0.2 * (l + 1)) * 100)}% throw speed` },
} as const;
type UpKey = keyof typeof UPS;
const cost = (l: number) => Math.round((40 * Math.pow(1.55, l)) / 5) * 5;
const startCrowd = (l = save.up.crowd) => 10 + 5 * l;

// ---------------------------------------------------------------- sound

let ac: AudioContext | null = null;
function tone(f: number, dur: number, type: OscillatorType = 'triangle', vol = 0.12, slide = 0) {
  if (save.muted) return;
  try {
    ac ??= new AudioContext();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  } catch { /* no audio */ }
}
let lastTick = 0;
const sfx = {
  good: () => { tone(520, 0.12); setTimeout(() => tone(780, 0.16), 70); },
  bad: () => tone(220, 0.3, 'sawtooth', 0.08, -120),
  crack: () => tone(160, 0.18, 'square', 0.07, -80),
  open: () => { tone(660, 0.1); setTimeout(() => tone(990, 0.18), 80); },
  tick: () => { const n = performance.now(); if (n - lastTick < 70) return; lastTick = n; tone(300 + Math.random() * 200, 0.05, 'square', 0.03); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.25), i * 110)),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sine'), i * 160)),
};

// ---------------------------------------------------------------- scene

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const FOG = 0xcfdcc0;
scene.fog = new THREE.Fog(FOG, 40, 120);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
scene.add(new THREE.HemisphereLight(0xfff1dc, 0x5f7f58, 1.6));
const sun = new THREE.DirectionalLight(0xffe2b8, 1.5);
sun.position.set(-6, 14, 4);
scene.add(sun);

const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const sph = (r: number, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
const boxG = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const coneG = (r: number, h: number, s = 6) => new THREE.ConeGeometry(r, h, s);

// a pebble: round body, two eyes looking down the road, a sprout on top
const pebbleGeo = merge([
  place(paint(sph(0.34, 12, 9), 0xe4ddcf, 0.1), [0, 0.33, 0], [0, 0, 0], [1.08, 0.84, 1]),
  place(paint(sph(0.12, 6, 5), 0xc9c0ae, 0.1), [0.16, 0.5, 0.12], [0, 0, 0], [1, 0.35, 1]),
  place(paint(sph(0.1, 8, 6), 0xffffff), [-0.13, 0.42, -0.26]),
  place(paint(sph(0.1, 8, 6), 0xffffff), [0.13, 0.42, -0.26]),
  place(paint(sph(0.055, 6, 5), 0x1d1a24), [-0.13, 0.42, -0.34]),
  place(paint(sph(0.055, 6, 5), 0x1d1a24), [0.13, 0.42, -0.34]),
  place(paint(boxG(0.03, 0.16, 0.03), 0x3f8f3a), [0, 0.66, 0]),
  place(paint(sph(0.08, 6, 4), 0x5cc24f), [0.07, 0.72, 0], [0, 0, 0.6], [1.4, 0.5, 0.8]),
  place(paint(sph(0.08, 6, 4), 0x5cc24f), [-0.07, 0.7, 0], [0, 0, -0.6], [1.3, 0.5, 0.8]),
  place(paint(boxG(0.14, 0.08, 0.2), 0x8f8676), [-0.13, 0.04, 0]),
  place(paint(boxG(0.14, 0.08, 0.2), 0x8f8676), [0.13, 0.04, 0]),
]);
// a mudling: a plum lump with horns and a scowl, facing the crowd
const mudGeo = merge([
  place(paint(sph(0.42, 12, 9), 0x7b5ea7, 0.14), [0, 0.42, 0], [0, 0, 0], [1, 0.95, 1]),
  place(paint(coneG(0.08, 0.22, 5), 0xe9dcc4), [-0.2, 0.82, 0], [0, 0, 0.35]),
  place(paint(coneG(0.08, 0.22, 5), 0xe9dcc4), [0.2, 0.82, 0], [0, 0, -0.35]),
  place(paint(sph(0.09, 8, 6), 0xffe066), [-0.14, 0.52, 0.34]),
  place(paint(sph(0.09, 8, 6), 0xffe066), [0.14, 0.52, 0.34]),
  place(paint(sph(0.045, 6, 5), 0x1d1a24), [-0.14, 0.52, 0.42]),
  place(paint(sph(0.045, 6, 5), 0x1d1a24), [0.14, 0.52, 0.42]),
  place(paint(boxG(0.16, 0.04, 0.04), 0x2b1f3d), [-0.14, 0.63, 0.4], [0, 0, -0.45]),
  place(paint(boxG(0.16, 0.04, 0.04), 0x2b1f3d), [0.14, 0.63, 0.4], [0, 0, 0.45]),
  place(paint(sph(0.12, 6, 4), 0x5a8f3c, 0.2), [0.1, 0.8, -0.1], [0, 0, 0], [1.4, 0.5, 1.1]),
]);
const stoneGeo = paint(new THREE.IcosahedronGeometry(0.17, 0), 0x6f6a62, 0.2);

const CAP = 320; // most pebbles drawn at once; the counter shows the real number
const ECAP = 500;
const crowdMesh = new THREE.InstancedMesh(pebbleGeo, lambert(), CAP);
const mudMesh = new THREE.InstancedMesh(mudGeo, lambert(), ECAP);
const stoneMesh = new THREE.InstancedMesh(stoneGeo, lambert(), 240);
const chipMesh = new THREE.InstancedMesh(boxG(0.13, 0.13, 0.13), new THREE.MeshLambertMaterial(), 400);
chipMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
for (const m of [crowdMesh, mudMesh, stoneMesh, chipMesh]) { m.frustumCulled = false; m.count = 0; scene.add(m); }

// a soft shadow under the crowd
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  gr.addColorStop(0, 'rgba(40,30,20,0.45)'); gr.addColorStop(1, 'rgba(40,30,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.02;
scene.add(shadow);

// ---------------------------------------------------------------- the world

function planksTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  const cols = ['#b77d4b', '#ad7444', '#c08652', '#a86f40'];
  for (let i = 0; i < 8; i++) {
    g.fillStyle = cols[i % 4]; g.fillRect(0, i * 32, 256, 32);
    g.fillStyle = 'rgba(60,35,15,0.55)'; g.fillRect(0, i * 32 + 30, 256, 2);
    g.fillStyle = 'rgba(255,230,190,0.08)'; g.fillRect(0, i * 32, 256, 3);
    g.fillStyle = 'rgba(60,35,15,0.6)';
    for (const x of [18, 238]) { g.beginPath(); g.arc(x, i * 32 + 16, 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(80,45,20,0.18)';
    for (let k = 0; k < 5; k++) { const y = i * 32 + 6 + k * 5; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + 2, 170, y - 2, 256, y + 1); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const planks = planksTexture();

let world = new THREE.Group();
scene.add(world);

function buildWorld(lv: Level) {
  scene.remove(world);
  world.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) { o.geometry.dispose(); } });
  world = new THREE.Group();
  scene.add(world);
  const L = lv.len + 70;
  const tex = planks.clone(); tex.needsUpdate = true; tex.repeat.set(1, L / 4);
  const road = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2 + 0.6, 0.5, L), [
    new THREE.MeshLambertMaterial({ color: 0x7a5030 }), new THREE.MeshLambertMaterial({ color: 0x7a5030 }),
    new THREE.MeshLambertMaterial({ map: tex }), new THREE.MeshLambertMaterial({ color: 0x5a3a22 }),
    new THREE.MeshLambertMaterial({ color: 0x7a5030 }), new THREE.MeshLambertMaterial({ color: 0x7a5030 }),
  ]);
  road.position.set(0, -0.25, -L / 2 + 20);
  world.add(road);

  // rails, rope posts and the stilts holding the road up
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) parts.push(place(paint(boxG(0.18, 0.18, L), 0x6b4428), [sx * (ROAD_HALF + 0.25), 0.75, -L / 2 + 20]));
  for (let z = 20; z > -L + 20; z -= 4) {
    for (const sx of [-1, 1]) parts.push(place(paint(boxG(0.22, 1, 0.22), 0x5e3b22), [sx * (ROAD_HALF + 0.25), 0.3, z]));
  }
  for (let z = 14; z > -L + 20; z -= 16) {
    for (const sx of [-1, 1]) parts.push(place(paint(boxG(0.5, 30, 0.5), 0x4d3220, 0.1), [sx * (ROAD_HALF - 0.6), -15.5, z]));
    parts.push(place(paint(boxG(ROAD_HALF * 2, 0.3, 0.3), 0x4d3220), [0, -2.5, z], [0, 0, 0]));
  }
  world.add(new THREE.Mesh(merge(parts), lambert()));

  // the gorge: mossy cliffs on both sides, a misty floor far below
  const rocks: THREE.BufferGeometry[] = [];
  let seed = lv.n * 131 + 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rockCols = [0x8a9a7a, 0x7d8f6c, 0x96a585, 0x6f8160];
  for (let z = 30; z > -L; z -= 5) {
    for (const sx of [-1, 1]) {
      const x = sx * (17 + rnd() * 10), h = 8 + rnd() * 16, w = 5 + rnd() * 6;
      rocks.push(place(paint(new THREE.DodecahedronGeometry(1, 0), rockCols[Math.floor(rnd() * 4)], 0.15), [x, h / 2 - 9, z + rnd() * 3], [rnd(), rnd() * 3, rnd()], [w, h, w * 0.8]));
      if (rnd() < 0.5) {
        const tx = x - sx * (w * 0.3), ty = h - 9 + 0.5;
        rocks.push(place(paint(coneG(1.1, 3.2, 6), 0x3f7a45, 0.15), [tx, ty + 1.8, z], [0, rnd(), 0]));
        rocks.push(place(paint(coneG(0.8, 2.4, 6), 0x4c8c4f, 0.15), [tx, ty + 3.2, z], [0, rnd(), 0]));
      }
    }
  }
  world.add(new THREE.Mesh(merge(rocks), lambert()));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, L + 200), new THREE.MeshLambertMaterial({ color: 0x9fb894 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -26, -L / 2);
  world.add(floor);

  // the Warden's dais at the end of the road
  const end = -lv.len;
  const dais: THREE.BufferGeometry[] = [
    place(paint(new THREE.CylinderGeometry(7, 7.6, 0.8, 16), 0x9c968b, 0.08), [0, -0.1, end - 6]),
    place(paint(boxG(1.6, 9, 1.6), 0x8a847a, 0.1), [-6.2, 4.5, end - 9]),
    place(paint(boxG(1.6, 9, 1.6), 0x8a847a, 0.1), [6.2, 4.5, end - 9]),
    place(paint(boxG(14, 1.6, 1.8), 0x958f84, 0.1), [0, 9.6, end - 9]),
  ];
  world.add(new THREE.Mesh(merge(dais), lambert()));
}

// gates: two coloured panels, one per side
function gatePanel(c: Choice): THREE.Mesh {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160;
  const g = cv.getContext('2d')!;
  const col = good(c) ? '35,201,169' : '255,107,94';
  const gr = g.createLinearGradient(0, 0, 0, 160);
  gr.addColorStop(0, `rgba(${col},0.75)`); gr.addColorStop(1, `rgba(${col},0.35)`);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 160);
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, 0, 256, 8);
  g.font = '92px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = 'rgba(20,30,40,0.35)'; g.strokeText(label(c), 128, 88);
  g.fillStyle = '#fff'; g.fillText(label(c), 128, 88);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF - 0.15, 2.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  return m;
}
const postGeo = merge([place(paint(boxG(0.3, 3, 0.3), 0xf4efe6), [0, 1.5, 0]), place(paint(sph(0.24, 8, 6), 0xf4efe6), [0, 3.1, 0])]);

function crateTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c48a4f'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#a56d3b'; for (let i = 0; i < 4; i++) g.fillRect(0, i * 32 + 29, 128, 3);
  g.strokeStyle = '#6e4423'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116);
  g.beginPath(); g.moveTo(10, 10); g.lineTo(118, 118); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const crateMat = new THREE.MeshLambertMaterial({ map: crateTexture() });
const crateGeo = boxG(1.8, 1.8, 1.8);

// ---------------------------------------------------------------- labels (DOM, kept crisp)

const tagsEl = $('tags');
const v3 = new THREE.Vector3();
function makeTag(cls: string) { const d = document.createElement('div'); d.className = 'tag ' + cls; tagsEl.appendChild(d); return d; }
function placeTag(el: HTMLElement, x: number, y: number, z: number) {
  if (z < -p - 55) { el.style.display = 'none'; return; }
  v3.set(x, y, z).project(camera);
  if (v3.z > 1 || v3.z < -1 || Math.abs(v3.x) > 1.3 || Math.abs(v3.y) > 1.3) { el.style.display = 'none'; return; }
  el.style.display = el.classList.contains('crate') ? 'flex' : 'block';
  el.style.transform = `translate(${((v3.x + 1) / 2) * W}px, ${((1 - v3.y) / 2) * H}px) translate(-50%, -100%)`;
}
const ICON = {
  power: '<svg viewBox="0 0 16 16"><path d="M8 1.5 10 6h4.5l-3.6 2.8 1.4 4.7L8 10.7l-4.3 2.8 1.4-4.7L1.5 6H6z" fill="currentColor"/></svg>',
  rate: '<svg viewBox="0 0 16 16"><path d="M9 1 3 9h4l-1 6 6-8H8z" fill="currentColor"/></svg>',
  pebble: '<svg viewBox="0 0 16 16"><ellipse cx="8" cy="10" rx="6" ry="4.6" fill="#e4ddcf"/><circle cx="6" cy="9.4" r="1" fill="#2b2140"/><circle cx="10" cy="9.4" r="1" fill="#2b2140"/><path d="M8 5.4V3M8 3.4c1-1.1 2.4-1 3-.5M8 3.8c-.9-.9-2-.8-2.6-.4" stroke="#5cc24f" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>',
};

// ---------------------------------------------------------------- run state

interface Unit { x: number; z: number; born: number; ph: number }
interface SquadR { it: Squad; n: number; z: number; units: Unit[]; tag: HTMLElement; done: boolean }
interface CrateR { it: Crate; hp: number; mesh: THREE.Mesh; tag: HTMLElement; done: boolean; shake: number }
interface GateR { it: Gate; used: boolean; panels: THREE.Mesh[]; fade: number }
interface Stone { x: number; y: number; z: number; t: number }
interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; c: THREE.Color }

let lv: Level;
let state: 'ready' | 'run' | 'boss' | 'won' | 'lost' = 'ready';
let N = 0, peak = 0;
let p = 0; // how far down the road
let cx = 0, tx = 0; // crowd centre x and where the player is steering it
let units: Unit[] = [];
let squads: SquadR[] = [];
let crates: CrateR[] = [];
let gates: GateR[] = [];
let stones: Stone[] = [];
let chips: Chip[] = [];
let bossHp = 0, bossMax = 0;
let power = 1, rate = 1;
let fireAcc = 0, fightAcc = 0;
let clock = 0;
let earned = 0;
let bossMesh: THREE.Mesh;
const crowdTag = makeTag('me');
const bossTag = makeTag('boss');

// sunflower formation: unit i sits at radius c*sqrt(i)
const GOLD = Math.PI * (3 - Math.sqrt(5));
const SP = 0.36;
function offset(i: number, n: number): [number, number] {
  const r = SP * Math.sqrt(i + 0.5), a = i * GOLD;
  let ox = Math.cos(a) * r, oz = Math.sin(a) * r;
  const R = SP * Math.sqrt(n), maxR = ROAD_HALF - 0.6;
  if (R > maxR) { ox *= maxR / R; oz *= R / maxR; }
  return [ox, oz];
}
const radius = (n: number) => { const R = SP * Math.sqrt(Math.max(1, n)) + 0.3; return [Math.min(R, ROAD_HALF - 0.3), R > ROAD_HALF - 0.3 ? (R * R) / (ROAD_HALF - 0.3) : R]; };

function setCrowd(n: number) {
  N = Math.max(0, Math.round(n));
  peak = Math.max(peak, N);
  const want = Math.min(N, CAP);
  while (units.length < want) units.push({ x: cx + (Math.random() - 0.5), z: -p + (Math.random() - 0.5), born: clock, ph: Math.random() * 6.28 });
  while (units.length > want) {
    const u = units.pop()!;
    burst(u.x, 0.4, u.z, 0xe4ddcf, 2);
  }
}

function setSquad(s: SquadR, n: number) {
  s.n = Math.max(0, n);
  const want = Math.min(s.n, 150);
  while (s.units.length > want) { const u = s.units.pop()!; burst(u.x, 0.4, u.z, 0x7b5ea7, 2); }
}

function burst(x: number, y: number, z: number, col: number, k: number) {
  for (let i = 0; i < k; i++) {
    if (chips.length > 380) chips.shift();
    chips.push({ x, y, z, vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 4, vz: (Math.random() - 0.5) * 5, t: 0.7 + Math.random() * 0.3, c: new THREE.Color(col) });
  }
}

function startLevel() {
  for (const s of squads) s.tag.remove();
  for (const c of crates) c.tag.remove();
  lv = makeLevel(save.level);
  buildWorld(lv);
  squads = []; crates = []; gates = []; stones = []; chips = []; units = [];
  p = 0; cx = tx = 0; peak = 0; earned = 0; clock = 0;
  power = 1 + save.up.power; rate = 1 + 0.2 * save.up.rate;
  for (const it of lv.items) {
    if (it.kind === 'gate') {
      const panels = [gatePanel(it.l), gatePanel(it.r)];
      panels[0].position.set(-ROAD_HALF / 2, 1.6, -it.s);
      panels[1].position.set(ROAD_HALF / 2, 1.6, -it.s);
      const posts = new THREE.InstancedMesh(postGeo, lambert(), 3);
      [-ROAD_HALF, 0, ROAD_HALF].forEach((x, i) => posts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, -it.s)));
      world.add(posts, ...panels);
      gates.push({ it, used: false, panels, fade: 1 });
    } else if (it.kind === 'crate') {
      const mesh = new THREE.Mesh(crateGeo, crateMat);
      mesh.position.set(it.x, 0.9, -it.s);
      world.add(mesh);
      crates.push({ it, hp: it.hp, mesh, tag: makeTag('crate'), done: false, shake: 0 });
    } else {
      const s: SquadR = { it, n: it.n, z: -it.s, units: [], tag: makeTag('mud'), done: false };
      for (let i = 0; i < Math.min(it.n, 150); i++) {
        const [ox, oz] = offset(i, Math.min(it.n, 150));
        s.units.push({ x: ox * 1.15, z: s.z + oz * 1.15, born: -1, ph: Math.random() * 6.28 });
      }
      squads.push(s);
    }
  }
  bossMax = bossHp = lv.boss;
  bossMesh = new THREE.Mesh(mudGeo, lambert());
  bossMesh.scale.setScalar(7);
  bossMesh.position.set(0, 0.3, -lv.len - 6);
  world.add(bossMesh);
  setCrowd(startCrowd());
  state = 'ready';
  $('lvl').textContent = `Level ${lv.n}`;
  $('hint').classList.remove('gone');
  $('ov').classList.add('hide');
  $('bar').style.width = '0%';
  updateCoins();
}

// ---------------------------------------------------------------- input

let dragX: number | null = null, dragTx = 0;
const keys = new Set<string>();
canvas.addEventListener('pointerdown', (e) => {
  dragX = e.clientX; dragTx = tx;
  canvas.setPointerCapture(e.pointerId);
  go();
});
canvas.addEventListener('pointermove', (e) => {
  if (dragX === null) return;
  tx = dragTx + ((e.clientX - dragX) / Math.min(W, 520)) * ROAD_HALF * 2.4;
});
const endDrag = () => { dragX = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'a', 'd', 'A', 'D'].includes(e.key)) { keys.add(e.key.toLowerCase()); go(); e.preventDefault(); }
  if ((e.key === 'Enter' || e.key === ' ') && !$('ov').classList.contains('hide')) { ($('ov').querySelector('.go') as HTMLButtonElement | null)?.click(); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
function go() {
  if (state !== 'ready') return;
  state = 'run';
  $('hint').classList.add('gone');
  if (ac?.state === 'suspended') ac.resume();
}

// ---------------------------------------------------------------- the loop

const SPEED = 8.5;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3();

function step(dt: number) {
  clock += dt;
  const [rx, rz] = radius(N);
  if (keys.has('arrowleft') || keys.has('a')) tx -= 9 * dt;
  if (keys.has('arrowright') || keys.has('d')) tx += 9 * dt;
  const lim = Math.max(0, ROAD_HALF - rx);
  tx = Math.max(-lim, Math.min(lim, tx));
  cx += (tx - cx) * Math.min(1, dt * 10);

  let speed = state === 'run' ? SPEED : 0;

  // squads: charge when close, fight on contact
  let fighting: SquadR | null = null;
  for (const s of squads) {
    if (s.done) continue;
    const [, sz] = radius(s.n);
    const gap = -p - rz - (s.z + sz * 1.15);
    if (state === 'run' && gap < 14) s.z += 3.5 * dt;
    if (gap < 0.4 && state === 'run') fighting = s;
  }
  if (fighting) {
    speed = 1.2;
    fightAcc += dt;
    while (fightAcc > 0.045 && fighting.n > 0 && N > 0) {
      fightAcc -= 0.045;
      const k = Math.max(1, Math.round(Math.min(N, fighting.n) * 0.07));
      setSquad(fighting, fighting.n - k);
      setCrowd(N - k);
      sfx.tick();
    }
    if (fighting.n <= 0) { fighting.done = true; fighting.tag.style.display = 'none'; }
  }

  if (state === 'run') p += speed * dt;

  // gates
  for (const g of gates) {
    if (!g.used && p >= g.it.s) {
      g.used = true;
      const c = cx < 0 ? g.it.l : g.it.r;
      const before = N;
      setCrowd(apply(c, N));
      (N >= before ? sfx.good : sfx.bad)();
      flash(N >= before ? '#23c9a9' : '#ff6b5e', label(c), cx < 0 ? -1 : 1);
    }
    if (g.used && g.fade > 0) {
      g.fade = Math.max(0, g.fade - dt * 2.5);
      for (const pn of g.panels) { (pn.material as THREE.MeshBasicMaterial).opacity = g.fade; pn.scale.y = 1 + (1 - g.fade) * 0.4; }
    }
  }

  // crates: run into one and it costs you pebbles
  for (const c of crates) {
    if (c.done) continue;
    c.shake = Math.max(0, c.shake - dt * 6);
    c.mesh.position.x = c.it.x + Math.sin(clock * 60) * 0.06 * c.shake;
    if (p + rz > c.it.s - 0.9 && p - rz < c.it.s + 0.9 && Math.abs(cx - c.it.x) < rx + 0.7) {
      setCrowd(N - c.hp);
      sfx.bad();
      breakCrate(c, false);
    }
  }

  // throwing stones
  if ((state === 'run' || state === 'boss') && N > 0) {
    fireAcc += dt * (1.6 + 0.07 * Math.min(N, 100)) * rate;
    while (fireAcc > 1) {
      fireAcc -= 1;
      const u = units[Math.floor(Math.random() * Math.min(units.length, 24))];
      if (u && stones.length < 240) stones.push({ x: u.x, y: 0.7, z: u.z - 0.3, t: 0 });
    }
  }
  for (let i = stones.length - 1; i >= 0; i--) {
    const s = stones[i];
    s.t += dt; s.z -= 34 * dt; s.y = 0.7 + Math.sin(Math.min(1, s.t / 0.9) * Math.PI) * 0.8;
    let hit = s.t > 0.9;
    for (const c of crates) {
      if (hit) break;
      if (!c.done && Math.abs(s.z + c.it.s) < 0.95 && Math.abs(s.x - c.it.x) < 1) {
        hit = true; c.hp -= power; c.shake = 1; burst(s.x, 1.2, s.z, 0xc48a4f, 1);
        if (c.hp <= 0) breakCrate(c, true);
      }
    }
    for (const q2 of squads) {
      if (hit || q2.done) continue;
      for (let j = 0; j < q2.units.length && !hit; j++) {
        const u = q2.units[j];
        if (Math.abs(u.z - s.z) < 0.45 && Math.abs(u.x - s.x) < 0.45) {
          hit = true;
          setSquad(q2, q2.n - power);
          if (q2.n <= 0) { q2.done = true; q2.tag.style.display = 'none'; }
        }
      }
    }
    if (!hit && state === 'boss' && s.z < -lv.len - 3) { hit = true; bossHit(power); }
    if (hit) stones.splice(i, 1);
  }

  // the Warden
  if (state === 'run' && p >= lv.len - 4) { state = 'boss'; }
  if (state === 'boss') {
    fightAcc += dt;
    while (fightAcc > 0.07 && N > 0 && bossHp > 0) {
      fightAcc -= 0.07;
      const k = Math.min(6, Math.max(1, Math.round(N * 0.03)));
      for (let i = 0; i < Math.min(k, 3); i++) {
        const u = units[units.length - 1 - i];
        if (u) chips.push({ x: u.x, y: 0.4, z: u.z, vx: -u.x * 1.2, vy: 4, vz: -7, t: 0.6, c: new THREE.Color(0xe4ddcf) });
      }
      setCrowd(N - k);
      bossHit(k);
    }
  }
  if (N <= 0 && (state === 'run' || state === 'boss')) lose();

  // move pebbles toward their places
  const n = units.length;
  for (let i = 0; i < n; i++) {
    const u = units[i];
    const [ox, oz] = offset(i, n);
    const k = Math.min(1, dt * 9);
    u.x += (cx + ox - u.x) * k;
    u.z += (-p + oz - u.z) * k;
  }
}

function bossHit(k: number) {
  bossHp = Math.max(0, bossHp - k);
  bossMesh.scale.setScalar(7 * (1 + 0.04 * Math.random()));
  sfx.tick();
  if (bossHp <= 0) win();
}

function breakCrate(c: CrateR, earnedIt: boolean) {
  c.done = true;
  c.tag.style.display = 'none';
  world.remove(c.mesh);
  burst(c.it.x, 1, -c.it.s, 0xc48a4f, 18);
  if (!earnedIt) { sfx.crack(); return; }
  sfx.open();
  const r = c.it.reward;
  if (r.type === 'units') { setCrowd(N + r.v); flash('#ffc93c', '+' + r.v, Math.sign(c.it.x)); }
  else if (r.type === 'power') { power += 1; flash('#ffc93c', 'Harder throws', Math.sign(c.it.x)); }
  else { rate += 0.3; flash('#ffc93c', 'Quicker hands', Math.sign(c.it.x)); }
}

let flashT = 0;
function flash(col: string, text: string, side: number) {
  const el = $('flash');
  el.textContent = text; el.style.color = col;
  el.style.left = `${50 + side * 18}%`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  flashT = clock;
}

function draw() {
  const t = clock;
  // pebbles
  const n = units.length;
  for (let i = 0; i < n; i++) {
    const u = units[i];
    const run = state === 'run' || state === 'boss' ? 1 : 0.25;
    const hop = Math.abs(Math.sin(t * 13 + u.ph)) * 0.16 * run;
    const pop = Math.min(1, (t - u.born) * 5 + 0.2);
    e3.set(-0.15 * run, Math.sin(t * 2 + u.ph) * 0.15, Math.sin(t * 13 + u.ph) * 0.12 * run);
    q.setFromEuler(e3);
    pos.set(u.x, hop, u.z);
    const sq = 1 - hop * 0.6;
    scl.set(pop * (2 - sq), pop * sq, pop * (2 - sq));
    crowdMesh.setMatrixAt(i, m4.compose(pos, q, scl));
  }
  crowdMesh.count = n;
  crowdMesh.instanceMatrix.needsUpdate = true;

  // mudlings near enough to see
  let m = 0;
  for (const s of squads) {
    if (s.done || s.z < -p - 90) continue;
    const k = s.units.length;
    for (let i = 0; i < k && m < ECAP; i++) {
      const u = s.units[i];
      const [ox, oz] = offset(i, k);
      u.x += (ox * 1.15 - u.x) * 0.1; u.z = s.z + oz * 1.15;
      const charge = s.z > -p - 20 ? 1 : 0.3;
      const hop = Math.abs(Math.sin(t * 11 + u.ph)) * 0.12 * charge;
      e3.set(0.12 * charge, 0, Math.sin(t * 11 + u.ph) * 0.1 * charge); q.setFromEuler(e3);
      pos.set(u.x, hop, u.z); scl.setScalar(1);
      mudMesh.setMatrixAt(m++, m4.compose(pos, q, scl));
    }
    const [, sz] = radius(s.n);
    s.tag.textContent = String(s.n);
    placeTag(s.tag, 0, 1.6, s.z - sz * 0.3);
  }
  mudMesh.count = m;
  mudMesh.instanceMatrix.needsUpdate = true;

  // stones and chips
  stones.forEach((s, i) => {
    e3.set(s.t * 9, s.t * 7, 0); q.setFromEuler(e3); pos.set(s.x, s.y, s.z); scl.setScalar(1);
    stoneMesh.setMatrixAt(i, m4.compose(pos, q, scl));
  });
  stoneMesh.count = stones.length;
  stoneMesh.instanceMatrix.needsUpdate = true;
  chips.forEach((c, i) => {
    e3.set(c.t * 8, c.t * 5, 0); q.setFromEuler(e3); pos.set(c.x, c.y, c.z); scl.setScalar(Math.min(1, c.t * 2));
    chipMesh.setMatrixAt(i, m4.compose(pos, q, scl));
    chipMesh.setColorAt(i, c.c);
  });
  chipMesh.count = chips.length;
  chipMesh.instanceMatrix.needsUpdate = true;
  if (chipMesh.instanceColor) chipMesh.instanceColor.needsUpdate = true;

  // crates
  for (const c of crates) {
    if (c.done) continue;
    const r = c.it.reward;
    const icon = r.type === 'units' ? `${ICON.pebble}+${r.v}` : r.type === 'power' ? ICON.power : ICON.rate;
    const html = `<b>${Math.max(0, Math.ceil(c.hp))}</b><span>${icon}</span>`;
    if (c.tag.dataset.h !== html) { c.tag.innerHTML = html; c.tag.dataset.h = html; }
    placeTag(c.tag, c.it.x, 2.2, -c.it.s);
  }

  // the crowd's counter, the shadow, the Warden
  const [rx, rz] = radius(N);
  crowdTag.textContent = String(N);
  placeTag(crowdTag, cx, 1.5, -p - rz * 0.2);
  shadow.position.set(cx, 0.02, -p);
  shadow.scale.set(rx * 2.6, rz * 2.6, 1);
  if (bossMesh) {
    bossMesh.position.y = 0.3 + Math.abs(Math.sin(t * 2)) * 0.15;
    bossMesh.rotation.set(0, 0, Math.sin(t * 1.3) * 0.05);
    bossMesh.scale.lerp(new THREE.Vector3(7, 7, 7), 0.2);
    bossTag.innerHTML = `<i style="width:${(bossHp / bossMax) * 100}%"></i><span>${bossHp}</span>`;
    if (state === 'won') bossTag.style.display = 'none';
    else placeTag(bossTag, 0, 8.4, -lv.len - 6);
  }

  // camera rides behind and above the crowd; on narrow screens it pulls back so the road fits
  const a = W / H;
  const hh = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * a);
  const k = Math.max(1, 6.6 / (Math.tan(hh) * 15));
  const back = 10.5 * k + (rz - rx) * 0.6, up = 9 * k;
  camera.position.set(cx * 0.35, up, -p + back);
  camera.lookAt(cx * 0.2, 0, -p - 9);
  $('bar').style.width = `${Math.min(100, (p / lv.len) * 100)}%`;
  renderer.render(scene, camera);
}

function tickChips(dt: number) {
  for (let i = chips.length - 1; i >= 0; i--) {
    const c = chips[i];
    c.t -= dt; c.vy -= 18 * dt;
    c.x += c.vx * dt; c.y = Math.max(0.05, c.y + c.vy * dt); c.z += c.vz * dt;
    if (c.t <= 0) chips.splice(i, 1);
  }
}

// ---------------------------------------------------------------- results and upgrades

function stars() {
  const f = N / Math.max(1, peak);
  return f >= 0.45 ? 3 : f >= 0.2 ? 2 : 1;
}

function win() {
  state = 'won';
  const st = stars();
  earned = Math.round(N / 3) + 10 + 4 * lv.n + crates.filter((c) => c.done && c.hp <= 0).length * 5;
  save.coins += earned;
  save.best = Math.max(save.best, lv.n);
  save.level = lv.n + 1;
  store();
  sfx.win();
  burst(0, 4, -lv.len - 6, 0x7b5ea7, 40);
  world.remove(bossMesh);
  setTimeout(() => results(true, st), 900);
}

function lose() {
  state = 'lost';
  earned = Math.floor(peak / 8) + 3;
  save.coins += earned;
  store();
  sfx.lose();
  setTimeout(() => results(false, 0), 700);
}

function results(won: boolean, st: number) {
  const ov = $('ov');
  const starSvg = (on: boolean) => `<svg class="star ${on ? 'on' : ''}" viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg>`;
  const ups = (Object.keys(UPS) as UpKey[]).map((k) => {
    const l = save.up[k], c = cost(l);
    return `<button class="up" data-k="${k}" ${save.coins < c ? 'disabled' : ''}>
      <b>${UPS[k].name}</b><small>${UPS[k].what(l)}</small><span class="price">${c}</span></button>`;
  }).join('');
  ov.innerHTML = `
    <div class="panel">
      <div class="kick">Level ${lv.n}</div>
      <h1>${won ? 'The Warden falls' : N <= 0 && state === 'lost' && p >= lv.len - 4 ? 'The Warden holds' : 'Out of pebbles'}</h1>
      ${won ? `<div class="stars">${[1, 2, 3].map((i) => starSvg(i <= st)).join('')}</div>
        <p>${N} pebbles made it to the end.</p>` : `<p>${p >= lv.len - 4 ? `It had ${bossHp} left to go.` : 'Pick bigger gates and shoot the crates open before you reach them.'}</p>`}
      <div class="earn">+${earned} coins <span>· ${save.coins} in the pouch</span></div>
      <div class="ups">${ups}</div>
      <button class="go">${won ? `Level ${save.level}` : 'Try again'}</button>
    </div>`;
  ov.classList.remove('hide');
  ov.querySelectorAll<HTMLButtonElement>('.up').forEach((b) => b.onclick = () => {
    const k = b.dataset.k as UpKey, c = cost(save.up[k]);
    if (save.coins < c) return;
    save.coins -= c; save.up[k]++; store(); sfx.good();
    results(won, st);
  });
  (ov.querySelector('.go') as HTMLButtonElement).onclick = () => startLevel();
  (ov.querySelector('.go') as HTMLButtonElement).focus();
}

function updateCoins() { $('coins').textContent = String(save.coins); }

// ---------------------------------------------------------------- mute, resize, start

const SPEAKER = '<path d="M2.5 6h2.6L8.5 3v10L5.1 10H2.5z" fill="currentColor"/>';
const WAVES = '<path d="M10.6 5.6a3.4 3.4 0 0 1 0 4.8M12.4 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';
const CROSS = '<path d="M10.5 6l4 4m0-4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';
const muteBtn = $<HTMLButtonElement>('mute');
const drawMute = () => {
  muteBtn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${SPEAKER}${save.muted ? CROSS : WAVES}</svg>`;
  muteBtn.setAttribute('aria-label', save.muted ? 'Sound off' : 'Sound on');
};
muteBtn.onclick = () => { save.muted = !save.muted; store(); drawMute(); };
drawMute();

let W = 1, H = 1;
function resize() {
  W = innerWidth; H = innerHeight;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (THUMB && squads[0] && -p - radius(N)[1] - (squads[0].z + radius(squads[0].n)[1] * 1.15) < 1.2) clock += dt; // hold the moment before they meet
  else if (state !== 'won' && state !== 'lost') step(dt); else clock += dt;
  tickChips(dt);
  draw();
  if (clock - flashT > 1.2) $('flash').classList.remove('on');
  updateCoins();
  requestAnimationFrame(frame);
}

const THUMB = new URLSearchParams(location.search).has('thumb'); // npm run thumbs: a big crowd meeting the first squad
if (THUMB) { document.body.classList.add('thumb'); save.level = 7; }
document.fonts.load('92px "Lilita One"').catch(() => {}).finally(() => {
  startLevel();
  if (THUMB) {
    const sq = lv.items.find((i) => i.kind === 'squad');
    p = (sq?.s ?? 60) - 26;
    for (const g of gates) if (g.it.s < p) { g.used = true; g.fade = 0; for (const pn of g.panels) (pn.material as THREE.MeshBasicMaterial).opacity = 0; }
    setCrowd(64); tx = -1.2; power = 0; go();
  }
  requestAnimationFrame(frame);
});

// for the thumbnail script and quick checks
(window as unknown as { pebble: object }).pebble = { get state() { return state; }, get N() { return N; }, get p() { return p; }, get lv() { return lv; }, get boss() { return bossHp; }, steer: (x: number) => { tx = x; }, setCrowd, go };

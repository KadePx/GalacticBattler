// Pebble Rush: a crowd of pebble folk runs down a plank road split in two lanes, slinging
// stones ahead of it the whole way. Left lane: mudling hordes to shoot down before you reach
// them, behind + gates that grow when you hit them. Right lane: barrels to shoot open for
// better slings and more pebbles. Balance the two, then topple the stone Warden at the end.
// Coins buy upgrades between levels.
import * as THREE from 'three';
import { merge, paint, place } from '../rotwave/models';
import { type Barrel, type Gate, type Horde, type Level, LANE_HALF, LANE_X, ROAD_HALF, WEAPONS, makeLevel, shotsPerSec } from './level';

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
  power: { name: 'Harder throws', what: (l: number) => `+${l + 1} damage a stone` },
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
let lastTick = 0, lastPing = 0;
const sfx = {
  good: () => { tone(520, 0.12); setTimeout(() => tone(780, 0.16), 70); },
  bad: () => tone(220, 0.3, 'sawtooth', 0.08, -120),
  crack: () => tone(160, 0.18, 'square', 0.07, -80),
  open: () => { tone(660, 0.1); setTimeout(() => tone(990, 0.18), 80); },
  weapon: () => [523, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'square', 0.06), i * 70)),
  tick: () => { const n = performance.now(); if (n - lastTick < 70) return; lastTick = n; tone(300 + Math.random() * 200, 0.05, 'square', 0.03); },
  ping: () => { const n = performance.now(); if (n - lastPing < 90) return; lastPing = n; tone(880 + Math.random() * 120, 0.05, 'sine', 0.04); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.25), i * 110)),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sine'), i * 160)),
};

// ---------------------------------------------------------------- scene

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfdcc0, 40, 120);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
scene.add(new THREE.HemisphereLight(0xfff1dc, 0x5f7f58, 1.6));
const sun = new THREE.DirectionalLight(0xffe2b8, 1.5);
sun.position.set(-6, 14, 4);
scene.add(sun);

const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const sph = (r: number, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
const boxG = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const coneG = (r: number, h: number, s = 6) => new THREE.ConeGeometry(r, h, s);
const cylG = (rt: number, rb: number, h: number, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);

// a pebble: round body, two eyes looking down the road, a sprout on top
const pebbleParts = () => [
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
];
const pebbleGeo = merge(pebbleParts());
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
// a barrel with iron hoops
const barrelGeo = merge([
  place(paint(cylG(0.82, 0.82, 1.7, 14), 0xb07a45, 0.12), [0, 0.85, 0]),
  place(paint(cylG(0.95, 0.95, 0.26, 14), 0xc48a4f, 0.1), [0, 0.85, 0]),
  place(paint(cylG(0.86, 0.86, 0.1, 14), 0x4a4440), [0, 0.3, 0]),
  place(paint(cylG(0.86, 0.86, 0.1, 14), 0x4a4440), [0, 1.4, 0]),
  place(paint(cylG(0.75, 0.75, 0.05, 14), 0x8a5a30), [0, 1.72, 0]),
]);
// what's in it, shown on top: a sling, a pebble, or a bolt
const slingGeo = merge([
  place(paint(boxG(0.12, 0.55, 0.12), 0x7a4a24), [0, 0.28, 0]),
  place(paint(boxG(0.1, 0.45, 0.1), 0x7a4a24), [-0.18, 0.72, 0], [0, 0, 0.45]),
  place(paint(boxG(0.1, 0.45, 0.1), 0x7a4a24), [0.18, 0.72, 0], [0, 0, -0.45]),
  place(paint(boxG(0.5, 0.05, 0.05), 0xff5f7a), [0, 0.9, 0]),
  place(paint(sph(0.12, 8, 6), 0xffd34d), [0, 0.9, 0.05]),
]);
const boltGeo = merge([
  place(paint(boxG(0.18, 0.5, 0.12), 0xffd34d), [0.06, 0.65, 0], [0, 0, -0.35]),
  place(paint(boxG(0.18, 0.5, 0.12), 0xffd34d), [-0.06, 0.25, 0], [0, 0, -0.35]),
  place(paint(boxG(0.4, 0.12, 0.12), 0xffd34d), [0, 0.45, 0]),
]);
const prizePebbleGeo = merge(pebbleParts().map((g) => g.rotateY(Math.PI)));

const CAP = 320; // most pebbles drawn at once; the counter shows the real number
const ECAP = 700;
const crowdMesh = new THREE.InstancedMesh(pebbleGeo, lambert(), CAP);
const mudMesh = new THREE.InstancedMesh(mudGeo, lambert(), ECAP);
const stoneMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), 300);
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
  world.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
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

  // rails, the low kerb between the lanes, and the stilts holding the road up
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) parts.push(place(paint(boxG(0.18, 0.18, L), 0x6b4428), [sx * (ROAD_HALF + 0.25), 0.75, -L / 2 + 20]));
  const kerbLen = lv.len - 8 + 20;
  parts.push(place(paint(boxG(0.36, 0.22, kerbLen), 0xe8dcc4), [0, 0.11, 20 - kerbLen / 2]));
  for (let z = 20; z > -L + 20; z -= 4) {
    for (const sx of [-1, 1]) parts.push(place(paint(boxG(0.22, 1, 0.22), 0x5e3b22), [sx * (ROAD_HALF + 0.25), 0.3, z]));
  }
  for (let z = 14; z > -L + 20; z -= 16) {
    for (const sx of [-1, 1]) parts.push(place(paint(boxG(0.5, 30, 0.5), 0x4d3220, 0.1), [sx * (ROAD_HALF - 0.6), -15.5, z]));
    parts.push(place(paint(boxG(ROAD_HALF * 2, 0.3, 0.3), 0x4d3220), [0, -2.5, z]));
  }
  world.add(new THREE.Mesh(merge(parts), lambert()));

  // painted on the planks at the start: what each lane is for
  for (const [x, text] of [[-LANE_X, 'More pebbles'], [LANE_X, 'Better slings']] as const) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
    const c = cv.getContext('2d')!;
    c.font = '76px "Lilita One", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(43,33,64,0.6)'; c.fillText(text, 256, 64);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    sign.rotation.x = -Math.PI / 2; sign.position.set(x, 0.02, -9);
    world.add(sign);
  }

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
  world.add(new THREE.Mesh(merge([
    place(paint(cylG(7, 7.6, 0.8, 16), 0x9c968b, 0.08), [0, -0.1, end - 6]),
    place(paint(boxG(1.6, 9, 1.6), 0x8a847a, 0.1), [-6.2, 4.5, end - 9]),
    place(paint(boxG(1.6, 9, 1.6), 0x8a847a, 0.1), [6.2, 4.5, end - 9]),
    place(paint(boxG(14, 1.6, 1.8), 0x958f84, 0.1), [0, 9.6, end - 9]),
  ]), lambert()));
}

// a + gate: a blue panel across the left lane whose number climbs when you hit it
function drawGate(g: GateR) {
  const c = g.cv.getContext('2d')!;
  c.clearRect(0, 0, 256, 140);
  const gr = c.createLinearGradient(0, 0, 0, 140);
  gr.addColorStop(0, 'rgba(70,150,255,0.82)'); gr.addColorStop(1, 'rgba(70,150,255,0.38)');
  c.fillStyle = gr; c.fillRect(0, 0, 256, 140);
  c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(0, 0, 256, 7);
  c.font = '88px "Lilita One", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 10; c.strokeStyle = 'rgba(15,30,70,0.4)'; c.strokeText('+' + g.v, 128, 78);
  c.fillStyle = '#fff'; c.fillText('+' + g.v, 128, 78);
  g.tex.needsUpdate = true;
}
const postGeo = merge([place(paint(boxG(0.3, 3, 0.3), 0xf4efe6), [0, 1.5, 0]), place(paint(sph(0.24, 8, 6), 0xf4efe6), [0, 3.1, 0])]);

// ---------------------------------------------------------------- labels (DOM, kept crisp)

const tagsEl = $('tags');
const v3 = new THREE.Vector3();
function makeTag(cls: string) { const d = document.createElement('div'); d.className = 'tag ' + cls; tagsEl.appendChild(d); return d; }
function placeTag(el: HTMLElement, x: number, y: number, z: number) {
  if (z < -p - 55) { el.style.display = 'none'; return; }
  v3.set(x, y, z).project(camera);
  if (v3.z > 1 || v3.z < -1 || Math.abs(v3.x) > 1.3 || Math.abs(v3.y) > 1.3) { el.style.display = 'none'; return; }
  el.style.display = el.classList.contains('barrel') ? 'flex' : 'block';
  el.style.transform = `translate(${((v3.x + 1) / 2) * W}px, ${((1 - v3.y) / 2) * H}px) translate(-50%, -100%)`;
}
const ICON = {
  weapon: '<svg viewBox="0 0 16 16"><path d="M8 15V8M8 8 4.5 2.5M8 8l3.5-5.5" stroke="#d99a5b" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M4 3.5h8" stroke="#ff5f7a" stroke-width="1.3"/><circle cx="8" cy="3.6" r="1.8" fill="#ffd34d"/></svg>',
  rate: '<svg viewBox="0 0 16 16"><path d="M9 1 3 9h4l-1 6 6-8H8z" fill="#ffd34d"/></svg>',
  pebble: '<svg viewBox="0 0 16 16"><ellipse cx="8" cy="10" rx="6" ry="4.6" fill="#e4ddcf"/><circle cx="6" cy="9.4" r="1" fill="#2b2140"/><circle cx="10" cy="9.4" r="1" fill="#2b2140"/><path d="M8 5.4V3M8 3.4c1-1.1 2.4-1 3-.5M8 3.8c-.9-.9-2-.8-2.6-.4" stroke="#5cc24f" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>',
};

// ---------------------------------------------------------------- run state

interface Unit { x: number; z: number; born: number; ph: number }
interface GateR { it: Gate; v: number; used: boolean; panel: THREE.Mesh; cv: HTMLCanvasElement; tex: THREE.CanvasTexture; fade: number; bump: number }
interface HordeR { it: Horde; n: number; back: number; ph: Float32Array; tag: HTMLElement; done: boolean }
interface BarrelR { it: Barrel; hp: number; v: number; mesh: THREE.Group; prize: THREE.Mesh | null; tag: HTMLElement; done: boolean; shake: number }
interface Stone { x: number; y: number; z: number; t: number }
interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; c: THREE.Color }

const COLS = 6, ROW = 0.72, HCAP = 150; // hordes march in a block six wide

let lv: Level;
let state: 'ready' | 'run' | 'boss' | 'won' | 'lost' = 'ready';
let N = 0, peak = 0;
let p = 0; // how far down the road
let cx = 0, tx = 0; // crowd centre x and where the player is steering it
let units: Unit[] = [];
let hordes: HordeR[] = [];
let barrels: BarrelR[] = [];
let gates: GateR[] = [];
let stones: Stone[] = [];
let chips: Chip[] = [];
let bossHp = 0, bossMax = 0;
let tier = 0, rate = 1;
let fireAcc = 0, fightAcc = 0;
let clock = 0;
let earned = 0;
let bossMesh: THREE.Mesh;
const crowdTag = makeTag('me');
const bossTag = makeTag('boss');
const weapon = () => WEAPONS[tier];
const damage = () => weapon().dmg + save.up.power;

// sunflower formation, squeezed to fit one lane and stretched front to back when it's big
const GOLD = Math.PI * (3 - Math.sqrt(5));
const SP = 0.36, MAXR = LANE_HALF - 0.2;
function offset(i: number, n: number): [number, number] {
  const r = SP * Math.sqrt(i + 0.5), a = i * GOLD;
  let ox = Math.cos(a) * r, oz = Math.sin(a) * r;
  const R = SP * Math.sqrt(n);
  if (R > MAXR) { ox *= MAXR / R; oz *= R / MAXR; }
  return [ox, oz];
}
const radius = (n: number): [number, number] => {
  const R = SP * Math.sqrt(Math.max(1, Math.min(n, CAP))) + 0.3;
  return R > MAXR + 0.3 ? [MAXR + 0.3, (R * R) / (MAXR + 0.3)] : [R, R];
};
// is the crowd (mostly) in the lane centred at lx?
const inLane = (lx: number, rx: number) => cx + rx * 0.6 > lx - LANE_HALF && cx - rx * 0.6 < lx + LANE_HALF;
const hordeFront = (h: HordeR) => h.back + Math.ceil(Math.min(h.n, HCAP) / COLS) * ROW;

function setCrowd(n: number) {
  N = Math.max(0, Math.round(n));
  peak = Math.max(peak, N);
  const want = Math.min(N, CAP);
  while (units.length < want) units.push({ x: cx + (Math.random() - 0.5), z: -p + (Math.random() - 0.5), born: clock, ph: Math.random() * 6.28 });
  while (units.length > want) { const u = units.pop()!; burst(u.x, 0.4, u.z, 0xe4ddcf, 2); }
}

function hurtHorde(h: HordeR, k: number) {
  const before = Math.min(h.n, HCAP);
  h.n = Math.max(0, h.n - k);
  const after = Math.min(h.n, HCAP);
  const f = hordeFront(h);
  for (let i = after; i < before && i < after + 3; i++) burst(-LANE_X + ((i % COLS) - 2.5) * 0.74, 0.4, f, 0x7b5ea7, 2);
  if (h.n <= 0) { h.done = true; h.tag.style.display = 'none'; }
}

function burst(x: number, y: number, z: number, col: number, k: number) {
  for (let i = 0; i < k; i++) {
    if (chips.length > 380) chips.shift();
    chips.push({ x, y, z, vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 4, vz: (Math.random() - 0.5) * 5, t: 0.7 + Math.random() * 0.3, c: new THREE.Color(col) });
  }
}

function startLevel() {
  for (const h of hordes) h.tag.remove();
  for (const b of barrels) b.tag.remove();
  lv = makeLevel(save.level);
  buildWorld(lv);
  hordes = []; barrels = []; gates = []; stones = []; chips = []; units = [];
  p = 0; cx = tx = 0; peak = 0; earned = 0; clock = 0; tier = 0;
  rate = 1 + 0.2 * save.up.rate;
  for (const it of lv.items) {
    if (it.kind === 'gate') {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 140;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(LANE_HALF * 2 - 0.1, 2.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
      panel.position.set(-LANE_X, 1.55, -it.s);
      const posts = new THREE.InstancedMesh(postGeo, lambert(), 2);
      [-ROAD_HALF, -0.15].forEach((x, i) => posts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, -it.s)));
      world.add(posts, panel);
      const g: GateR = { it, v: it.v, used: false, panel, cv, tex, fade: 1, bump: 0 };
      drawGate(g);
      gates.push(g);
    } else if (it.kind === 'barrel') {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(barrelGeo, lambert()));
      const r = it.reward;
      const pg = r.type === 'weapon' ? slingGeo : r.type === 'rate' ? boltGeo : prizePebbleGeo;
      const prize = new THREE.Mesh(pg, lambert());
      prize.position.y = 1.75;
      if (r.type === 'units') prize.scale.setScalar(1.4);
      mesh.add(prize);
      mesh.position.set(LANE_X, 0, -it.s);
      world.add(mesh);
      barrels.push({ it, hp: it.hp, v: r.type === 'units' ? r.v : 0, mesh, prize, tag: makeTag('barrel'), done: false, shake: 0 });
    } else {
      const ph = new Float32Array(HCAP);
      for (let i = 0; i < HCAP; i++) ph[i] = Math.random() * 6.28;
      const rows = Math.ceil(Math.min(it.n, HCAP) / COLS);
      hordes.push({ it, n: it.n, back: -it.s - rows * ROW, ph, tag: makeTag('mud'), done: false });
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
  drawWeapon();
}

function drawWeapon() {
  $('weapon').innerHTML = `${ICON.weapon}<span>${weapon().name}</span><b>${damage()}</b>`;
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

const SPEED = 8;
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
  const front = -p - rz; // the crowd's leading edge

  // hordes: walk into one and it's pebble for mudling until one side is gone
  let fighting: HordeR | null = null;
  for (const h of hordes) {
    if (h.done || !inLane(-LANE_X, rx)) continue;
    if (front <= hordeFront(h) + 0.3 && -p + rz > h.back) { fighting = h; break; }
  }
  if (fighting && state === 'run') {
    speed = 0;
    fightAcc += dt;
    while (fightAcc > 0.045 && fighting.n > 0 && N > 0) {
      fightAcc -= 0.045;
      const k = Math.max(1, Math.round(Math.min(N, fighting.n) * 0.07));
      hurtHorde(fighting, k);
      setCrowd(N - k);
      sfx.tick();
    }
  }

  if (state === 'run') p += speed * dt;

  // gates: pass through one (crowd centre in the left lane) and gain its number
  for (const g of gates) {
    if (!g.used && p >= g.it.s) {
      g.used = true;
      if (cx < 0) { setCrowd(N + g.v); sfx.good(); flash('#4696ff', '+' + g.v, -1); }
    }
    if (g.used && g.fade > 0) {
      g.fade = Math.max(0, g.fade - dt * 2.5);
      (g.panel.material as THREE.MeshBasicMaterial).opacity = g.fade;
    }
    g.bump = Math.max(0, g.bump - dt * 5);
    g.panel.scale.setScalar(1 + g.bump * 0.06);
  }

  // barrels: a pebble barrel is yours when you reach it; run into a locked one and it costs you pebbles
  for (const b of barrels) {
    if (b.done) continue;
    b.shake = Math.max(0, b.shake - dt * 6);
    b.mesh.position.x = LANE_X + Math.sin(clock * 60) * 0.06 * b.shake;
    if (b.prize) {
      b.prize.rotation.y += dt * 1.6;
      if (b.it.reward.type === 'units') b.prize.scale.setScalar(1.2 + Math.min(1.4, Math.log10(Math.max(1, b.v)) * 0.9) + b.shake * 0.15);
    }
    if (inLane(LANE_X, rx) && front < -b.it.s + 0.9 && -p + rz > -b.it.s - 0.9 && Math.abs(cx - LANE_X) < rx + 0.8) {
      if (b.it.reward.type === 'units') breakBarrel(b, true);
      else { setCrowd(N - Math.ceil(b.hp / 3)); sfx.bad(); breakBarrel(b, false); }
    }
  }

  // slinging stones, straight ahead from wherever each pebble is
  if ((state === 'run' || state === 'boss') && N > 0) {
    fireAcc += dt * shotsPerSec(N, rate);
    while (fireAcc > 1) {
      fireAcc -= 1;
      const u = units[Math.floor(Math.random() * units.length)];
      if (u && stones.length < 300) stones.push({ x: u.x, y: 0.7, z: u.z - 0.3, t: 0 });
    }
  }
  const dmg = damage();
  for (let i = stones.length - 1; i >= 0; i--) {
    const s = stones[i];
    const z0 = s.z;
    s.t += dt; s.z -= 34 * dt; s.y = 0.7 + Math.sin(Math.min(1, s.t / 1.05) * Math.PI) * 0.7;
    let hit = s.t > 1.05;
    const left = s.x < -0.15 && s.x > -ROAD_HALF, right = s.x > 0.15 && s.x < ROAD_HALF;
    if (!hit && left) {
      // stones fly through + gates and add one each on the way
      for (const g of gates) {
        if (!g.used && z0 > -g.it.s && s.z <= -g.it.s ) { g.v += 1; g.bump = 1; drawGate(g); sfx.ping(); }
      }
      for (const h of hordes) {
        if (!h.done && s.z < hordeFront(h) + 0.2 && s.z > h.back - 0.4) { hit = true; hurtHorde(h, dmg); break; }
      }
    }
    if (!hit && right) {
      for (const b of barrels) {
        if (!b.done && Math.abs(s.z + b.it.s) < 0.9 && Math.abs(s.x - LANE_X) < 1.7) {
          hit = true; b.shake = 1;
          if (b.it.reward.type === 'units') { b.v += 0.5; sfx.ping(); } // pebble barrels grow with every other hit
          else { b.hp -= dmg; burst(s.x, 1.2, s.z, 0xb07a45, 1); if (b.hp <= 0) breakBarrel(b, true); }
          break;
        }
      }
    }
    if (!hit && state === 'boss' && s.z < -lv.len - 3) { hit = true; bossHit(dmg); }
    if (hit) stones.splice(i, 1);
  }

  // the Warden
  if (state === 'run' && p >= lv.len - 4) { state = 'boss'; tx = 0; }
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
  if (state === 'won') return;
  bossHp = Math.max(0, bossHp - k);
  bossMesh.scale.setScalar(7 * (1 + 0.04 * Math.random()));
  sfx.tick();
  if (bossHp <= 0) win();
}

function breakBarrel(b: BarrelR, opened: boolean) {
  b.done = true;
  b.tag.style.display = 'none';
  world.remove(b.mesh);
  burst(LANE_X, 1, -b.it.s, 0xb07a45, 18);
  if (!opened) { sfx.crack(); return; }
  const r = b.it.reward;
  if (r.type === 'units') { sfx.good(); setCrowd(N + Math.floor(b.v)); flash('#e4ddcf', '+' + Math.floor(b.v), 1); }
  else if (r.type === 'rate') { sfx.open(); rate += 0.3; flash('#ffd34d', 'Quicker hands', 1); }
  else if (tier < WEAPONS.length - 1) { sfx.weapon(); tier++; drawWeapon(); flash('#ffd34d', weapon().name + '!', 1); $('weapon').classList.remove('new'); void $('weapon').offsetWidth; $('weapon').classList.add('new'); }
  else { sfx.open(); setCrowd(N + 10); flash('#e4ddcf', '+10', 1); }
}

let flashT = 0;
function flash(col: string, text: string, side: number) {
  const el = $('flash');
  el.textContent = text; el.style.color = col;
  el.style.left = `${50 + side * 20}%`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  flashT = clock;
}

function draw() {
  const t = clock;
  const running = state === 'run' || state === 'boss';
  // pebbles
  const n = units.length;
  for (let i = 0; i < n; i++) {
    const u = units[i];
    const run = running ? 1 : 0.25;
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

  // mudling hordes near enough to see: a block six wide, front rows go first
  let m = 0;
  for (const h of hordes) {
    if (h.done || h.back > -p + 30 || hordeFront(h) < -p - 90) continue;
    const k = Math.min(h.n, HCAP);
    for (let i = 0; i < k && m < ECAP; i++) {
      const row = Math.floor(i / COLS), col = i % COLS;
      const hop = Math.abs(Math.sin(t * 9 + h.ph[i])) * 0.1;
      e3.set(0.1, Math.sin(t * 3 + h.ph[i]) * 0.2, Math.sin(t * 9 + h.ph[i]) * 0.08); q.setFromEuler(e3);
      pos.set(-LANE_X + (col - 2.5) * 0.74 + Math.sin(h.ph[i]) * 0.08, hop, h.back + row * ROW + 0.36); scl.setScalar(1);
      mudMesh.setMatrixAt(m++, m4.compose(pos, q, scl));
    }
    h.tag.textContent = '−' + h.n;
    placeTag(h.tag, -LANE_X, 1.4, hordeFront(h));
  }
  mudMesh.count = m;
  mudMesh.instanceMatrix.needsUpdate = true;

  // stones and chips
  const w = weapon();
  (stoneMesh.material as THREE.MeshLambertMaterial).color.setHex(w.color);
  stones.forEach((s, i) => {
    e3.set(s.t * 9, s.t * 7, 0); q.setFromEuler(e3); pos.set(s.x, s.y, s.z); scl.setScalar(w.size);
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

  // barrels: health and what's inside
  for (const b of barrels) {
    if (b.done) continue;
    const r = b.it.reward;
    const html = r.type === 'units' ? `<span>${ICON.pebble}</span><b class="plus">+${Math.floor(b.v)}</b>`
      : `<b>${Math.max(0, Math.ceil(b.hp))}</b><span>${r.type === 'rate' ? `${ICON.rate}Faster` : `${ICON.weapon}${tier < WEAPONS.length - 1 ? WEAPONS[tier + 1].name : '+10'}`}</span>`;
    if (b.tag.dataset.h !== html) { b.tag.innerHTML = html; b.tag.dataset.h = html; }
    placeTag(b.tag, LANE_X, 3.2, -b.it.s);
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
  const back = 10.5 * k + Math.min(6, (rz - rx) * 0.5), up = 9 * k;
  camera.position.set(cx * 0.3, up, -p + back);
  camera.lookAt(cx * 0.15, 0, -p - 9);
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
  earned = Math.round(N / 3) + 10 + 4 * lv.n + barrels.filter((b) => b.done && b.hp <= 0).length * 5;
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
  const atBoss = p >= lv.len - 4;
  ov.innerHTML = `
    <div class="panel">
      <div class="kick">Level ${lv.n}</div>
      <h1>${won ? 'The Warden falls' : atBoss ? 'The Warden holds' : 'Out of pebbles'}</h1>
      ${won ? `<div class="stars">${[1, 2, 3].map((i) => starSvg(i <= st)).join('')}</div>
        <p>${N} pebbles made it to the end.</p>` : `<p>${atBoss ? `It had ${bossHp} left. Better slings hit it harder.` : 'Shoot hordes down before you reach them, and open barrels for better slings.'}</p>`}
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

const THUMB = new URLSearchParams(location.search).has('thumb'); // npm run thumbs: shooting a barrel beside a horde
let last = performance.now();
let fast = 1; // quick checks can run the game faster
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (THUMB && clock > 1.7) clock += dt; // hold the moment
  else if (state !== 'won' && state !== 'lost') for (let i = 0; i < fast && (state === 'run' || state === 'boss' || state === 'ready'); i++) step(dt);
  else clock += dt;
  tickChips(dt);
  draw();
  if (clock - flashT > 1.2) $('flash').classList.remove('on');
  $('coins').textContent = String(save.coins);
  requestAnimationFrame(frame);
}

if (THUMB) { document.body.classList.add('thumb'); save.level = 4; }
document.fonts.load('88px "Lilita One"').catch(() => {}).finally(() => {
  startLevel();
  if (THUMB) {
    const h = lv.items.find((i) => i.kind === 'horde');
    p = (h?.s ?? 60) - 24;
    for (const g of gates) if (g.it.s < p) { g.used = true; g.fade = 0; (g.panel.material as THREE.MeshBasicMaterial).opacity = 0; }
    for (const b of barrels) if (b.it.s < p + 8) { b.done = true; world.remove(b.mesh); }
    tier = 2; drawWeapon();
    setCrowd(56); tx = cx = LANE_X; go();
  }
  requestAnimationFrame(frame);
});

// for the thumbnail script and quick checks
(window as unknown as { pebble: object }).pebble = {
  get state() { return state; }, get N() { return N; }, get p() { return p; }, get lv() { return lv; }, get boss() { return bossHp; },
  get tier() { return tier; }, set fast(k: number) { fast = k; }, get gates() { return gates; }, get hordes() { return hordes; }, get barrels() { return barrels; }, steer: (x: number) => { tx = x; }, setCrowd, go, start: (n: number) => { save.level = n; startLevel(); },
  tick: (k: number) => { for (let i = 0; i < k && (state === 'run' || state === 'boss'); i++) { step(1 / 60); tickChips(1 / 60); } },
};

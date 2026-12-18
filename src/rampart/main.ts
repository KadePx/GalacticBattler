// Rampart: the page. A 3D view of the siege with RTS controls; the rules live in sim.ts.
// World: metres; x across, z towards the river behind the castle, the army comes from -z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BARRACKS, type DefKind, EQUIP, INNER, KEEP, MAX_SQUADS, MAX_VET, OUTER, PASSAGE, RIVER_Z, SQUAD, STATS, inInner, isInside,
  buy, drill, drillCost, gateCost, hire, keepCost, newGame, orderSquad, postedOn, refill, refillCost, repair, repairCost, repairGate, repairKeep, startWave, tick, disband,
  type Engine, type Equip, type Fx, type Game, type Ladder, type Seg, type Shot, type Squad, type Unit,
} from './sim';
import * as M from './models';
import { blip, sound } from './audio';

const $ = (id: string) => document.getElementById(id)!;

// ---------------------------------------------------------------- renderer, scene, light

const host = $('game');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.appendChild(renderer.domElement);
const canvas = renderer.domElement;
const overlay = document.createElement('canvas');
overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
host.appendChild(overlay);
const oc = overlay.getContext('2d')!;

const SKY = 0xc9b99a;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 300, 750);
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 1400);
scene.add(new THREE.HemisphereLight(0xe9e2cf, 0x5a4b38, 1.5));
const sun = new THREE.DirectionalLight(0xffd9a8, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 1, far: 400 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

let vw = 0, vh = 0, dpr = 1;
function resize() {
  vw = innerWidth; vh = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
  renderer.setSize(vw, vh);
  overlay.width = Math.round(vw * dpr); overlay.height = Math.round(vh * dpr);
  camera.aspect = vw / vh;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- the land (built once)

const rnd = (() => { let a = 12345; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
let into: THREE.Object3D = scene;
const add = <T extends THREE.Object3D>(o: T, x: number, z: number, ry = 0, y = 0): T => { o.position.set(x, y, z); o.rotation.y = ry; into.add(o); return o; };
/** Bake a group of static things into one mesh per material, so thousands of trees cost a few draw calls. */
function mergeStatic(grp: THREE.Group) {
  grp.updateMatrixWorld(true);
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  grp.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    geo = geo.applyMatrix4(m.matrixWorld);
    const mat = m.material as THREE.Material;
    if (!by.has(mat)) by.set(mat, []);
    by.get(mat)!.push(geo);
  });
  for (const [mat, list] of by) {
    const mesh = new THREE.Mesh(mergeGeometries(list), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
{
  const ground = new THREE.PlaneGeometry(1300, 1300, 200, 200);
  ground.rotateX(-Math.PI / 2);
  const cols: number[] = [], c = new THREE.Color(), a = new THREE.Color(M.COL.grass), b = new THREE.Color(M.COL.grassDark), mud = new THREE.Color(0x7d6a4e);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    c.copy(a).lerp(b, rnd() * 0.8);
    if (z < 0 && z > -165 && Math.abs(x) < 150) c.lerp(mud, 0.18 + rnd() * 0.25); // the field, trampled
    cols.push(c.r, c.g, c.b);
    const far = Math.abs(x) > 165 || z < -200 || z > RIVER_Z + 40;
    pos.setY(i, far ? rnd() * 1.5 + Math.max(0, Math.abs(x) - 200) * 0.12 : z > RIVER_Z - 1 && z < RIVER_Z + 26 ? -1.2 : 0);
  }
  into = new THREE.Group();
  ground.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  ground.computeVertexNormals();
  const gm = new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  gm.receiveShadow = true;
  scene.add(gm);
  // the river behind the castle
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1300, 26).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x3f6f80, transparent: true, opacity: 0.92 }));
  water.position.set(0, -0.35, RIVER_Z + 12);
  scene.add(water);
  // the road to the barbican, and the yards inside
  const road = new THREE.Shape();
  road.moveTo(-2.6, 0); road.bezierCurveTo(-3, 50, -20, 100, -10, 180); road.lineTo(-3, 180); road.bezierCurveTo(-12, 100, 3, 50, 2.6, 0);
  const rg = new THREE.ShapeGeometry(road, 24).rotateX(-Math.PI / 2);
  const rm = new THREE.Mesh(rg, M.mat(M.COL.road));
  rm.position.set(0, 0.04, -14);
  rm.rotation.y = Math.PI;
  rm.receiveShadow = true;
  scene.add(rm);
  const yard = (w: number, d: number, x: number, z: number, col: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), M.mat(col)); m.position.set(x, 0.03, z); m.receiveShadow = true; scene.add(m); };
  yard(OUTER.x * 2 - 3, OUTER.z1 - 3, 0, OUTER.z1 / 2, 0x8c8470);
  yard(INNER.x * 2 - 3.5, INNER.z1 - INNER.z0 - 3.5, 0, (INNER.z0 + INNER.z1) / 2, 0x9a917d);
  yard(10.6, 5.5, 0, -7.25, 0x7c7362);
  const flagGeo = new THREE.PlaneGeometry(1.6, 0.9).rotateX(-Math.PI / 2), flagMat = M.mat(0x7a7262);
  for (let i = 0; i < 500; i++) { const f = new THREE.Mesh(flagGeo, flagMat); f.position.set((rnd() - 0.5) * (OUTER.x * 2 - 6), 0.05, 3 + rnd() * (OUTER.z1 - 6)); f.rotation.y = rnd() * 0.3; into.add(f); }
  // the keep, the barracks and the life of the baileys
  add(M.keep(KEEP.half * 2, KEEP.h), KEEP.x, KEEP.z);
  add(M.barracks(), BARRACKS.x, BARRACKS.z, 0);
  add(M.chapel(), 26, 48, Math.PI);
  add(M.well(), -24, 28); add(M.well(), 66, 36); add(M.well(), -66, 30);
  // a town in the east bailey: rows of houses with lanes between
  for (let x = 52; x <= 82; x += 10) for (let z = 10; z <= 64; z += 9) {
    if (rnd() < 0.2 || (z > 30 && z < 42 && x < 70)) continue;
    add(M.house(5 + rnd() * 2, 4 + rnd(), rnd() < 0.6 ? M.COL.roof : 0x7a6a55), x + (rnd() - 0.5) * 2, z, rnd() < 0.5 ? 0 : Math.PI);
  }
  for (let x = -30; x <= 30; x += 12) if (Math.abs(x) > 8) add(M.house(5, 3.5, 0x7a6a55), x, INNER.z1 - 6, Math.PI);
  for (let i = 0; i < 14; i++) add(M.hay(), -80 + rnd() * 20, 6 + rnd() * 14, rnd() * 3);
  for (const [x, z, c] of [[56, 38, 0xb2402a], [62, 38, 0x3f67b0], [68, 38, 0xd5a640], [56, 32, 0x4f8a45], [62, 32, 0xb2402a]] as const) add(M.stall(c), x, z, Math.PI);
  for (let i = 0; i < 8; i++) add(M.banner(0x3f67b0), -OUTER.x + 20 + i * 20, OUTER.z1 - 4, Math.PI);
  const crate = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 18; i++) {
    const s = 0.5 + rnd() * 0.4;
    const m = new THREE.Mesh(crate, M.mat(M.COL.wood));
    m.scale.setScalar(s); m.castShadow = true;
    add(m, BARRACKS.x + 8 + rnd() * 6, BARRACKS.z - 3 + rnd() * 5, rnd(), s / 2);
  }
  // woods round the field, and the enemy camp beyond it
  for (let i = 0; i < 2200; i++) {
    const x = (rnd() - 0.5) * 760, z = -330 + rnd() * 520;
    const clear = (Math.abs(x) < 152 && z > -215 && z < RIVER_Z + 30) || (z > RIVER_Z - 2 && z < RIVER_Z + 28);
    if (clear) continue;
    const t = M.tree(rnd, rnd() < 0.15);
    t.scale.setScalar(1 + rnd() * 1.1);
    add(t, x, z, rnd() * 6, Math.abs(x) > 200 ? (Math.abs(x) - 200) * 0.12 : 0);
  }
  for (let i = 0; i < 160; i++) { const x = (rnd() - 0.5) * 280, z = -16 - rnd() * 140; if (Math.abs(x) < 9) continue; add(M.rock(rnd), x, z, rnd() * 3); }
  for (let i = 0; i < 110; i++) add(M.tent(rnd() < 0.5 ? 0xb2402a : 0xcbb48a), (rnd() - 0.5) * 280, -178 - rnd() * 40, rnd() * 3);
  for (let i = 0; i < 10; i++) add(M.banner(0xb2402a), -120 + i * 27, -172, 0);
  mergeStatic(into as THREE.Group);
  into = scene;
}

// ---------------------------------------------------------------- the castle, from the rules' own layout

const layout = newGame(1);
interface SegView { whole: THREE.Object3D; rub: THREE.Object3D | null; pick: THREE.Mesh; doors: THREE.Object3D | null; splinters: THREE.Object3D | null; equip: Equip | null; eq: THREE.Object3D | null; head: THREE.Object3D | null; flames: THREE.Mesh[]; down: boolean }
const segViews: SegView[] = [];
const picks: THREE.Mesh[] = [];
const hlMat = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.18, depthWrite: false });
/** Turn an object so its local +z points inward (away from the attackers) and +x runs along the section. */
function inwardYaw(s: Seg, snap = false) {
  let nx = s.nx, nz = s.nz;
  if (snap) { if (Math.abs(nz) >= Math.abs(nx)) { nx = 0; nz = Math.sign(nz); } else { nz = 0; nx = Math.sign(nx); } }
  return Math.atan2(-nx, -nz);
}
for (const s of layout.segs) {
  const top = s.kind === 'tower' ? s.h : s.h;
  let whole: THREE.Object3D, rub: THREE.Object3D | null = null, doors: THREE.Object3D | null = null, splinters: THREE.Object3D | null = null;
  if (s.kind === 'tower') {
    whole = M.towerPiece(s.len, s.h, -s.wid / 2, s.wid / 2, rnd);
    add(whole, s.cx, s.cz, inwardYaw(s, true));
  } else {
    const yaw = inwardYaw(s);
    const front = { x: s.cx + s.nx * (s.wid / 2), z: s.cz + s.nz * (s.wid / 2) };
    whole = s.kind === 'gate' ? M.gatehouse(s.len, s.h, s.wid, PASSAGE * 2, rnd) : M.wallPiece(s.len, s.h, s.wid, rnd);
    add(whole, front.x, front.z, yaw);
    if (s.kind === 'wall') { rub = M.rubble(s.len, s.wid, rnd); add(rub, front.x, front.z, yaw); rub.visible = false; }
    else {
      doors = M.gateDoors(PASSAGE * 2, s.h - 1.4);
      add(doors, front.x + s.nx * 0.3, front.z + s.nz * 0.3, yaw);
      splinters = new THREE.Group();
      for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.15, 2), M.mat(M.COL.wood)); m.position.set((rnd() - 0.5) * 4, 0.1, -1 - rnd() * 2.5); m.rotation.y = rnd() * 3; splinters.add(m); }
      add(splinters, front.x, front.z, yaw);
      splinters.visible = false;
    }
  }
  // stairs down inside
  if (s.stair) {
    const gate = s.kind === 'gate';
    const sign = Math.sign(s.stair.z - s.cz) || 1;
    const ex = gate ? s.stair.x : s.cx + (s.stair.x - s.cx) * (s.wid / 2) / Math.hypot(s.stair.x - s.cx, s.stair.z - s.cz);
    const ez = gate ? s.cz + sign * (s.wid / 2) : s.cz + (s.stair.z - s.cz) * (s.wid / 2) / Math.hypot(s.stair.x - s.cx, s.stair.z - s.cz);
    const run = Math.hypot(s.stair.x - ex, s.stair.z - ez) + s.h * 0.35;
    add(M.stairs(top, run), ex, ez, Math.atan2(s.stair.x - ex, s.stair.z - ez));
  }
  const pick = new THREE.Mesh(new THREE.BoxGeometry(s.len + (s.kind === 'wall' ? 0.6 : 0.2), s.h + 2.2, s.wid + 1.2), hlMat);
  add(pick, s.cx, s.cz, Math.atan2(-s.uz, s.ux), (s.h + 2.2) / 2);
  pick.visible = false;
  pick.userData.seg = s.id;
  picks.push(pick);
  segViews.push({ whole, rub, pick, doors, splinters, equip: null, eq: null, head: null, flames: [], down: false });
}

// ---------------------------------------------------------------- the armies: instanced

const SOLDIERS: M.SoldierKind[] = ['archer', 'xbow', 'spear', 'sword', 'levy', 'foot', 'bow', 'knight', 'carrier'];
const peopleMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const people = new Map<M.SoldierKind, THREE.InstancedMesh>();
for (const k of SOLDIERS) {
  const im = new THREE.InstancedMesh(M.soldierGeo(k), peopleMat, k === 'levy' ? 5000 : ['foot', 'bow', 'knight'].includes(k) ? 2400 : k === 'carrier' ? 600 : 820);
  im.castShadow = true; im.frustumCulled = false;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.setColorAt(0, new THREE.Color(1, 1, 1));
  scene.add(im);
  people.set(k, im);
}
const corpses = new THREE.InstancedMesh(M.corpseGeo(), peopleMat, 5000);
corpses.frustumCulled = false; corpses.receiveShadow = true;
corpses.setColorAt(0, new THREE.Color(1, 1, 1));
scene.add(corpses);
const rings = new THREE.InstancedMesh(M.ringGeo(), new THREE.MeshBasicMaterial({ color: 0xffd36a, depthWrite: false, transparent: true, opacity: 0.9 }), 820);
rings.frustumCulled = false;
scene.add(rings);
const TEAM_TINT = [new THREE.Color(0x4a6aa8), new THREE.Color(0xa8442c)];

// arrows in flight
const arrowGeo = new THREE.BoxGeometry(0.07, 0.07, 1.1);
const arrows = new THREE.InstancedMesh(arrowGeo, M.mat(0x3b2a1a), 5000);
const fireArrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0xffa040 }), 1500);
for (const a of [arrows, fireArrows]) { a.frustumCulled = false; a.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(a); }

// ---------------------------------------------------------------- state

let g: Game = newGame();
let speed = 1, paused = false, started = false;
const picked = new Set<number>(); // squad ids
let selSeg = -1, hoverSeg = -1;
let flash: { text: string; t: number; x: number; y: number; z: number } | null = null;
let marker: { x: number; y: number; z: number; t: number } | null = null;
const markerMesh = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.7, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, depthWrite: false }));
markerMesh.visible = false;
scene.add(markerMesh);

const SAVE_KEY = 'rampart';
const save: { best: number; muted: boolean } = (() => {
  try { return { best: 0, muted: false, ...JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') }; } catch { return { best: 0, muted: false }; }
})();
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };
sound.muted = save.muted;

// ---------------------------------------------------------------- camera

const touchy = matchMedia('(pointer: coarse)').matches;
const HIGH = 0.92, LOW = 0.5;
const cam = { x: 0, z: -14, dist: 150, tdist: 150, yaw: 0, tyaw: 0, pitch: HIGH, tpitch: HIGH };
if (innerWidth < innerHeight) { cam.dist = cam.tdist = 210; }
function placeCamera(dt: number) {
  cam.dist += (cam.tdist - cam.dist) * Math.min(1, dt * 9);
  cam.yaw += (cam.tyaw - cam.yaw) * Math.min(1, dt * 9);
  cam.pitch += (cam.tpitch - cam.pitch) * Math.min(1, dt * 6);
  cam.x = Math.max(-150, Math.min(150, cam.x));
  cam.z = Math.max(-170, Math.min(75, cam.z));
  const pitch = cam.pitch + (cam.dist < 60 ? (60 - cam.dist) * -0.006 : 0); // flatter when close in
  const c = Math.cos(pitch) * cam.dist;
  camera.position.set(cam.x + Math.sin(cam.yaw) * c, Math.sin(pitch) * cam.dist, cam.z + Math.cos(cam.yaw) * c);
  camera.lookAt(cam.x, 0, cam.z);
  sun.position.set(cam.x - 70, 130, cam.z + 55);
  sun.target.position.set(cam.x, 0, cam.z);
}
function panBy(dx: number, dz: number) {
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  cam.x += dx * c + dz * s;
  cam.z += -dx * s + dz * c;
}
function lookAt(x: number, z: number) { cam.x = x; cam.z = z + 8; }

// ---------------------------------------------------------------- picking

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tmp = new THREE.Vector3();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function rayFrom(sx: number, sy: number) { ndc.set((sx / vw) * 2 - 1, -(sy / vh) * 2 + 1); raycaster.setFromCamera(ndc, camera); }
function groundAt(sx: number, sy: number) { rayFrom(sx, sy); return raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3()); }
function segAtScreen(sx: number, sy: number): number {
  rayFrom(sx, sy);
  const shown = picks.map((p) => p.visible);
  for (const p of picks) p.visible = true;
  const hit = raycaster.intersectObjects(picks, false)[0];
  picks.forEach((p, i) => { p.visible = shown[i]; });
  return hit ? (hit.object.userData.seg as number) : -1;
}
function screenOf(x: number, y: number, z: number) {
  tmp.set(x, y, z).project(camera);
  return { x: (tmp.x * 0.5 + 0.5) * vw, y: (-tmp.y * 0.5 + 0.5) * vh, behind: tmp.z > 1 };
}
const squadById = (id: number) => g.squads.find((s) => s.id === id);
function squadAtScreen(sx: number, sy: number, reach: number): Squad | null {
  // a banner first
  for (const b of banners) if (sx >= b.x - b.w / 2 && sx <= b.x + b.w / 2 && sy >= b.y - 16 && sy <= b.y + 4) return squadById(b.id) ?? null;
  let best: Unit | null = null, bd = reach;
  for (const u of g.units) {
    if (u.team !== 0) continue;
    const p = screenOf(u.x, u.y + 1.1, u.z);
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < bd) { bd = d; best = u; }
  }
  return best ? squadById(best.sq) ?? null : null;
}

// ---------------------------------------------------------------- orders

function order(seg: number, at?: THREE.Vector3) {
  const sel = g.squads.filter((s) => picked.has(s.id));
  if (!sel.length) return;
  if (seg >= 0) {
    const s = g.segs[seg];
    if (s.breached) { say('Nothing left to stand on', s.cx, s.h + 3, s.cz); return; }
    for (const q of sel) orderSquad(g, q, { seg });
    marker = { x: s.cx, y: s.h + 0.2, z: s.cz, t: 0.9 };
    const crowd = postedOn(g, seg).reduce((a, q) => a + q.members.length, 0), room = s.kind === 'wall' ? Math.floor(s.len / 1.05) * 2 : 40;
    if (crowd > room) say('Packed in tight up there', s.cx, s.h + 4, s.cz);
  } else if (at) {
    // a line of squads across the camera's view
    const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    sel.forEach((q, i) => {
      const o = (i - (sel.length - 1) / 2) * 15;
      orderSquad(g, q, { x: at.x + rx * o, z: at.z + rz * o });
    });
    marker = { x: at.x, y: 0.1, z: at.z, t: 0.9 };
    if (!isInside(at.x, at.z)) say('Out beyond the walls!', at.x, 3, at.z);
  }
  blip('coin');
}
function say(text: string, x: number, y: number, z: number) { flash = { text, t: 1.6, x, y, z }; }
function select(list: Squad[], add: boolean) {
  if (!add) picked.clear();
  for (const s of list) picked.add(s.id);
  selSeg = -1;
  refresh();
}

// ---------------------------------------------------------------- mouse, touch, keys

const keys = new Set<string>();
let mouse = { x: -1, y: -1, inside: false };
let drag: { sx: number; sy: number; button: number; moved: boolean; box: boolean; shift: boolean } | null = null;
const touches = new Map<number, { x: number; y: number }>();
let pinch: { d: number; a: number; mx: number; my: number } | null = null;
let touchTap: { x: number; y: number; t: number; moved: boolean } | null = null;
let lastClick = { t: 0, id: -1 };

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (!started) return;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 1) touchTap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    else { touchTap = null; pinch = pinchState(); }
    return;
  }
  drag = { sx: e.clientX, sy: e.clientY, button: e.button, moved: false, box: false, shift: e.shiftKey };
});
canvas.addEventListener('pointermove', (e) => {
  mouse = { x: e.clientX, y: e.clientY, inside: true };
  if (e.pointerType === 'touch') {
    const t = touches.get(e.pointerId);
    if (!t) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    t.x = e.clientX; t.y = e.clientY;
    if (touches.size === 1) {
      if (touchTap && Math.hypot(e.clientX - touchTap.x, e.clientY - touchTap.y) > 10) touchTap.moved = true;
      if (!touchTap || touchTap.moved) { const k = (cam.dist / vh) * 1.1; panBy(-dx * k, -dy * k * 1.3); }
    } else if (pinch) {
      const p = pinchState();
      cam.tdist = cam.dist = Math.max(28, Math.min(300, cam.tdist * (pinch.d / p.d)));
      cam.tyaw = cam.yaw = cam.tyaw - (p.a - pinch.a);
      const k = (cam.dist / vh) * 1.1;
      panBy(-(p.mx - pinch.mx) * k, -(p.my - pinch.my) * k * 1.3);
      pinch = p;
    }
    return;
  }
  if (!drag) { hoverSeg = picked.size ? segAtScreen(e.clientX, e.clientY) : -1; return; }
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
  if (drag.button === 0 && drag.moved) drag.box = true;
  if ((drag.button === 1 || drag.button === 2) && drag.moved) { const k = (cam.dist / vh) * 1.1; panBy(-e.movementX * k, -e.movementY * k * 1.3); }
});
function pinchState() {
  const [a, b] = [...touches.values()];
  return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
}
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (touchTap && !touchTap.moved && touches.size === 0 && performance.now() - touchTap.t < 500) tap(e.clientX, e.clientY);
    touchTap = null;
    return;
  }
  const d = drag; drag = null;
  if (!d || !started) return;
  if (d.button === 0) { if (d.box) boxSelect(d.sx, d.sy, e.clientX, e.clientY, d.shift); else leftClick(e.clientX, e.clientY, d.shift); }
  else if (d.button === 2 && !d.moved) rightClick(e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', () => { mouse.inside = false; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.tdist = Math.max(28, Math.min(300, cam.tdist * (e.deltaY > 0 ? 1.12 : 0.89))); }, { passive: false });

function leftClick(sx: number, sy: number, shift: boolean) {
  const q = squadAtScreen(sx, sy, 22);
  if (q) {
    const now = performance.now();
    if (now - lastClick.t < 350 && lastClick.id === q.id) select(g.squads.filter((s) => s.kind === q.kind), shift); // double click: all of that kind
    else if (shift && picked.has(q.id)) { picked.delete(q.id); refresh(); } else select([q], shift);
    lastClick = { t: now, id: q.id };
    return;
  }
  const s = segAtScreen(sx, sy);
  if (!shift) picked.clear();
  selSeg = s >= 0 && selSeg !== s ? s : -1;
  refresh();
}
function rightClick(sx: number, sy: number) {
  if (!picked.size) return;
  const s = segAtScreen(sx, sy);
  if (s >= 0) { order(s); return; }
  const p = groundAt(sx, sy);
  if (p) order(-1, p);
}
function tap(sx: number, sy: number) {
  const q = squadAtScreen(sx, sy, 30);
  if (q) { if (picked.has(q.id)) picked.delete(q.id); else picked.add(q.id); selSeg = -1; refresh(); return; }
  const s = segAtScreen(sx, sy);
  if (picked.size) {
    if (s >= 0) { order(s); return; }
    const p = groundAt(sx, sy);
    if (p) order(-1, p);
    return;
  }
  selSeg = s >= 0 && selSeg !== s ? s : -1;
  refresh();
}
function boxSelect(x0: number, y0: number, x1: number, y1: number, addTo: boolean) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const ids = new Set<number>();
  for (const u of g.units) {
    if (u.team !== 0) continue;
    const p = screenOf(u.x, u.y + 1, u.z);
    if (p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by) ids.add(u.sq);
  }
  select(g.squads.filter((s) => ids.has(s.id)), addTo);
}

addEventListener('keydown', (e) => {
  if (!started) { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); begin(); } return; }
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k >= '1' && k <= '9' && !e.ctrlKey) {
    const q = g.squads[+k - 1];
    if (q) { if (picked.has(q.id) && picked.size === 1) lookAt(...centroid(q)); select([q], e.shiftKey); }
  } else if (k === '0') { const q = g.squads[9]; if (q) select([q], e.shiftKey); }
  else if (k === 'z') doHire('archer');
  else if (k === 'x') doHire('xbow');
  else if (k === 'c') doHire('spear');
  else if (k === 'v') doHire('sword');
  else if (k === 'f') cycleSpeed();
  else if (k === 'p') togglePause();
  else if (k === 'm') toggleMute();
  else if (k === 'q') cam.tyaw -= Math.PI / 8;
  else if (k === 'e') cam.tyaw += Math.PI / 8;
  else if (k === 'r') { cam.tyaw = 0; cam.x = 0; cam.z = -14; cam.tdist = 150; cam.tpitch = HIGH; $('view').classList.remove('on'); }
  else if (k === 't') wallView();
  else if (k === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); keys.delete('a'); select(g.squads, false); }
  else if (e.code === 'Space') { e.preventDefault(); if (g.phase === 'build') go(); else togglePause(); }
  else if (e.code === 'Escape') { picked.clear(); selSeg = -1; refresh(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
function centroid(q: Squad): [number, number] {
  if (!q.members.length) return [cam.x, cam.z];
  let x = 0, z = 0;
  for (const u of q.members) { x += u.x; z += u.z; }
  return [x / q.members.length, z / q.members.length];
}

// ---------------------------------------------------------------- the HUD

const ICON: Record<DefKind, string> = { archer: '🏹', xbow: '⌖', spear: '↟', sword: '⚔' };
const KIND_KEY: Record<DefKind, string> = { archer: 'Z', xbow: 'X', spear: 'C', sword: 'V' };
function doHire(k: DefKind) {
  if (g.squads.length >= MAX_SQUADS) { say(`The garrison is full (${MAX_SQUADS} squads)`, BARRACKS.x, 6, BARRACKS.z); return; }
  const s = hire(g, k);
  if (!s) { say('Not enough gold', BARRACKS.x, 6, BARRACKS.z); return; }
  select([s], false);
}
const hireBar = $('hire');
hireBar.innerHTML = (Object.keys(SQUAD) as DefKind[]).map((k) => `<button class="chip hire" data-k="${k}" title="${SQUAD[k].desc} (${KIND_KEY[k]})"><b>${ICON[k]} ${SQUAD[k].name}</b><small>${SQUAD[k].cost} · ${SQUAD[k].size} men</small></button>`).join('');
hireBar.querySelectorAll<HTMLButtonElement>('.hire').forEach((b) => { b.onclick = () => doHire(b.dataset.k as DefKind); });
const goBtn = $('go') as HTMLButtonElement;
function go() { if (g.phase === 'build') { startWave(g); selSeg = -1; refresh(); } }
goBtn.onclick = go;
function cycleSpeed() { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; $('speed').textContent = speed + '×'; }
$('speed').onclick = cycleSpeed;
/** Down onto the battlements: a low view over the front wall at the field, and back up again. */
function wallView() {
  const low = cam.tpitch === HIGH;
  cam.tpitch = low ? LOW : HIGH;
  if (low) { cam.tyaw = 0; cam.z = -22; cam.tdist = 52; } else { cam.z = -14; cam.tdist = 150; }
  $('view').classList.toggle('on', low);
}
$('view').onclick = wallView;
function togglePause() { paused = !paused; $('pause').textContent = paused ? '▶' : '❚❚'; }
$('pause').onclick = togglePause;
function toggleMute() { save.muted = !save.muted; sound.muted = save.muted; store(); $('mute').style.opacity = save.muted ? '0.4' : '1'; }
$('mute').onclick = toggleMute;
$('mute').style.opacity = save.muted ? '0.4' : '1';

// the roster: a card per squad
const roster = $('roster');
let rosterKey = '';
function drawRoster() {
  const key = g.squads.map((s) => [s.id, s.members.length, s.vet, picked.has(s.id) ? 1 : 0, orderName(s)].join(':')).join('|');
  if (key === rosterKey) return;
  rosterKey = key;
  roster.innerHTML = g.squads.map((s, i) => {
    const hurt = s.members.length < s.size;
    return `<button class="sq${picked.has(s.id) ? ' on' : ''}" data-id="${s.id}" title="${s.name}: ${SQUAD[s.kind].name}"><span class="n">${i < 9 ? i + 1 : i === 9 ? 0 : ''}</span><span class="ic">${ICON[s.kind]}</span><span class="t"><b>${s.name}${'★'.repeat(s.vet)}</b><small>${orderName(s)}</small></span><span class="c${hurt ? ' hurt' : ''}">${s.members.length}</span></button>`;
  }).join('') + (g.squads.length ? '' : '<p class="empty">No squads. Hire some below.</p>');
  roster.querySelectorAll<HTMLButtonElement>('.sq').forEach((b) => {
    const id = +b.dataset.id!;
    b.onclick = (e) => {
      const q = squadById(id)!;
      const now = performance.now();
      if (now - lastClick.t < 350 && lastClick.id === id) lookAt(...centroid(q));
      lastClick = { t: now, id };
      if (e.shiftKey && picked.has(id)) { picked.delete(id); refresh(); } else select([q], e.shiftKey || (touchy && picked.size > 0 && !picked.has(id)));
    };
  });
}
function orderName(s: Squad) {
  if (!s.order) return 'In reserve';
  if ('seg' in s.order) return g.segs[s.order.seg].name;
  const { x, z } = s.order;
  if (!isInside(x, z)) return 'In the field';
  if (inInner(x, z)) return 'Inner bailey';
  return 'Outer bailey';
}

// the panel: a squad, or a stretch of wall
const panelEl = $('panel');
let panelKey = '';
function panel() {
  const sel = g.squads.filter((s) => picked.has(s.id));
  const build = g.phase === 'build';
  let key = '', html = '';
  if (sel.length === 1) {
    const s = sel[0], st = STATS[s.kind];
    const hp = s.members.reduce((a, u) => a + u.hp, 0), max = s.members.reduce((a, u) => a + u.max, 0) || 1;
    key = ['q', s.id, s.members.length, Math.round(hp / 20), s.vet, Math.floor(g.gold), g.phase, orderName(s)].join('|');
    if (key !== panelKey) {
      const r = refillCost(s), d = drillCost(s);
      html = `<h2>${ICON[s.kind]} ${s.name}${'★'.repeat(s.vet)}<small>${s.members.length} of ${s.size} ${SQUAD[s.kind].name.toLowerCase()}</small></h2>
        <div class="hp"><b style="width:${(hp / max) * 100}%"></b></div>
        <p>${SQUAD[s.kind].desc} ${orderName(s) === 'In reserve' ? '' : `Posted: ${orderName(s)}.`}</p>
        <div class="row">
          <button data-a="refill" ${build && r && g.gold >= r ? '' : 'disabled'}>Bring up to strength<small>${r || 'full'}</small></button>
          <button data-a="drill" ${build && d && g.gold >= d ? '' : 'disabled'} title="A fifth more toughness and punch">${s.vet >= MAX_VET ? 'Fully drilled' : 'Drill'}<small>${d || ''}</small></button>
          <button data-a="disband">Disband</button>
        </div>
        <p class="hint">${touchy ? 'Tap a wall or a spot on the ground to send them.' : 'Right-click a wall to post them, or the ground to send them there.'}${build ? '' : ' Refills and drill happen between waves.'}</p>`;
      void st;
    }
  } else if (sel.length > 1) {
    const men = sel.reduce((a, s) => a + s.members.length, 0);
    key = ['m', sel.map((s) => s.id).join(','), men].join('|');
    if (key !== panelKey) html = `<h2>${sel.length} squads<small>${men} men</small></h2><p>${sel.map((s) => ICON[s.kind] + ' ' + s.name).join(', ')}</p><p class="hint">${touchy ? 'Tap' : 'Right-click'} a wall to post them all there, or the ground to send them in a line.</p>`;
  } else if (selSeg >= 0) {
    const s = g.segs[selSeg], gt = s.gate >= 0 ? g.gates[s.gate] : null;
    const crew = postedOn(g, s.id);
    key = ['s', s.id, Math.round(s.hp), s.equip, crew.length, Math.floor(g.gold), g.phase, gt ? Math.round(gt.hp) : 0, Math.round(g.keep)].join('|');
    if (key !== panelKey) {
      const btns: string[] = [];
      if (crew.length) btns.push(`<button data-a="all">Select the ${crew.length > 1 ? crew.length + ' squads' : 'squad'} here</button>`);
      if (s.breached) btns.push(`<button data-a="repair" ${build && g.gold >= repairCost(s) ? '' : 'disabled'}>Rebuild<small>${repairCost(s)}</small></button>`);
      else {
        if (s.equip) btns.push(`<button disabled>${EQUIP[s.equip].name} mounted</button>`);
        else for (const e of Object.keys(EQUIP) as Equip[]) if (EQUIP[e].on.includes(s.kind)) btns.push(`<button data-a="eq:${e}" ${g.gold >= EQUIP[e].cost ? '' : 'disabled'} title="${EQUIP[e].desc}">${EQUIP[e].name}<small>${EQUIP[e].cost}</small></button>`);
        if (s.hp < s.max) btns.push(`<button data-a="repair" ${build && g.gold >= repairCost(s) ? '' : 'disabled'}>Patch the stone<small>${repairCost(s)}</small></button>`);
      }
      if (gt && gt.hp < gt.max) btns.push(`<button data-a="gate" ${build && g.gold >= gateCost(gt) ? '' : 'disabled'}>${gt.hp <= 0 ? 'Rehang' : 'Mend'} the gate<small>${gateCost(gt)}</small></button>`);
      if (g.keep < g.keepMax) btns.push(`<button data-a="keep" ${build && g.gold >= keepCost(g) ? '' : 'disabled'}>Mend the keep<small>${keepCost(g)}</small></button>`);
      const note = s.breached ? 'A breach: they walk straight in. Rebuild it between waves.'
        : s.equip ? EQUIP[s.equip].desc + ' It needs a squad posted here.'
        : s.kind === 'tower' ? 'Towers hold a squad above the fray. Bows reach farther from here, and only towers take a ballista.'
        : s.kind === 'gate' ? `Rams and crowds come for ${gt!.name}. Oil here is the answer, or a sally of men-at-arms.`
        : 'Ladders and siege towers come for the wall stretches. Spearmen shove the ladders off.';
      html = `<h2>${s.name}<small>${crew.map((q) => ICON[q.kind]).join(' ') || 'nobody posted'}</small></h2>
        <div class="hp"><b style="width:${(s.hp / s.max) * 100}%"></b></div>${gt ? `<div class="hp gate"><b style="width:${(gt.hp / gt.max) * 100}%"></b></div>` : ''}
        <div class="row">${btns.join('')}</div><p>${note}</p>`;
    }
  }
  if (!key) { panelEl.classList.remove('on'); panelKey = ''; return; }
  panelEl.classList.add('on');
  if (key === panelKey) return;
  panelKey = key;
  panelEl.innerHTML = html;
  panelEl.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b) => {
    b.onclick = () => {
      const a = b.dataset.a!;
      const q = sel[0], s = g.segs[selSeg];
      if (a === 'refill') refill(g, q);
      else if (a === 'drill') drill(g, q);
      else if (a === 'disband') { disband(g, q); picked.delete(q.id); }
      else if (a === 'all') select(postedOn(g, s.id), false);
      else if (a === 'repair') repair(g, s);
      else if (a === 'gate') repairGate(g, g.gates[s.gate]);
      else if (a === 'keep') repairKeep(g);
      else if (a.startsWith('eq:')) buy(g, s, a.slice(3) as Equip);
      panelKey = '';
      refresh();
    };
  });
}
function refresh() { panelKey = ''; rosterKey = ''; hud(); }

function hud() {
  $('wave').textContent = g.phase === 'build' ? (g.wave ? `Wave ${g.wave} held` : 'Ready') : `Wave ${g.wave}`;
  $('gold').textContent = String(Math.floor(g.gold));
  ($('keep').querySelector('b') as HTMLElement).style.width = (g.keep / g.keepMax) * 100 + '%';
  const foes = g.phase === 'wave' ? g.units.reduce((a, u) => a + u.team, 0) + g.queue.length * 20 : 0;
  $('foes').textContent = g.phase === 'wave' ? `⚑ ${foes}` : '';
  $('foes').style.display = g.phase === 'wave' ? '' : 'none';
  goBtn.disabled = g.phase !== 'build';
  goBtn.textContent = `Sound the horn · wave ${g.wave + 1}`;
  hireBar.querySelectorAll<HTMLButtonElement>('.hire').forEach((b) => { b.disabled = g.gold < SQUAD[b.dataset.k as DefKind].cost || g.squads.length >= MAX_SQUADS; });
  $('tip').textContent = picked.size ? ''
    : g.phase === 'build' && !g.wave ? (touchy ? 'Tap a squad, then tap a wall to post it. Drag to look round, pinch to zoom and turn.' : 'Drag a box round a squad (or click its card), then right-click a wall. WASD to pan, wheel to zoom, Q and E to turn, T for the wall view.')
    : g.phase === 'build' ? 'Between waves: hire, drill, patch the stone and mount engines, then sound the horn.' : '';
  drawRoster();
  panel();
}

// ---------------------------------------------------------------- start and end

$('best').textContent = save.best ? `Your best: ${save.best} waves held` : '';
function begin() { started = true; $('menu').classList.add('off'); blip('coin'); refresh(); }
$('play').onclick = begin;
$('again').onclick = () => {
  g = newGame(); picked.clear(); selSeg = -1; paused = false; $('pause').textContent = '❚❚';
  $('over').classList.add('off');
  resetViews();
  refresh();
};
function lost() {
  const held = g.wave - 1;
  const best = held > save.best;
  if (best) { save.best = held; store(); }
  $('overText').textContent = `${held} ${held === 1 ? 'wave' : 'waves'} held, ${g.kills} attackers felled, ${g.lost} of yours lost. ${best ? 'Your best yet.' : `Your best is ${save.best}.`}`;
  $('over').classList.remove('off');
  $('best').textContent = `Your best: ${save.best} waves held`;
}

// ---------------------------------------------------------------- syncing the scene to the game

const dummy = new THREE.Object3D();
const col = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1), HIT = new THREE.Color(2.2, 1.5, 1.4), BURN = new THREE.Color(1.8, 1.0, 0.45), CHOSEN = new THREE.Color(1.35, 1.3, 1.05);
const ladderViews = new Map<Ladder, THREE.Group>();
const fallingLadders: { o: THREE.Group; t: number }[] = [];
const engineViews = new Map<Engine, { root: THREE.Object3D; arm?: THREE.Object3D; bridge?: THREE.Object3D }>();
const shotViews = new Map<Shot, THREE.Mesh>();
const fxViews = new Map<Fx, THREE.Group>();
const puffGeo = new THREE.IcosahedronGeometry(1, 0);
const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.22, 0), M.mat(0x8a8377), 800);
rocks.frustumCulled = false; rocks.count = 0; scene.add(rocks);
const stoneGeo = new THREE.DodecahedronGeometry(0.7, 0), boltGeo = new THREE.BoxGeometry(0.18, 0.18, 3);
let corpseCount = -1, corpseGame: Game | null = null;

function resetViews() {
  for (const [, o] of ladderViews) scene.remove(o);
  ladderViews.clear();
  for (const [, v] of engineViews) scene.remove(v.root);
  engineViews.clear();
  for (const [, m] of shotViews) scene.remove(m);
  shotViews.clear();
  for (const [, o] of fxViews) scene.remove(o);
  fxViews.clear();
  corpseCount = -1;
  for (const v of segViews) { if (v.eq) scene.remove(v.eq); v.eq = null; v.equip = null; v.head = null; v.flames = []; }
}

function sync(time: number, dt: number) {
  // sections: fallen, gates down, equipment
  for (const s of g.segs) {
    const v = segViews[s.id];
    if (s.breached !== v.down && v.rub) { v.down = s.breached; v.whole.visible = !s.breached; v.rub.visible = s.breached; }
    if (v.doors) { const open = g.gates[s.gate].hp <= 0; v.doors.visible = !open; v.splinters!.visible = open; }
    if (s.equip !== v.equip) {
      if (v.eq) scene.remove(v.eq);
      v.eq = null; v.head = null; v.flames = []; v.equip = s.equip;
      const yaw = inwardYaw(s, s.kind === 'tower');
      if (s.equip === 'ballista') { const b = M.ballistaModel(); b.head.rotation.y = Math.PI; v.eq = add(b.root, s.cx, s.cz, yaw, s.h + 0.5); v.head = b.head; }
      else if (s.equip === 'oil') { const c = M.cauldronModel(); v.eq = add(c, s.cx + s.nx * (s.wid / 2 - 0.9), s.cz + s.nz * (s.wid / 2 - 0.9), yaw, s.h + (s.kind === 'gate' ? 0.3 : 0.1)); }
      else if (s.equip === 'brazier') {
        const grp = new THREE.Group();
        const reach = s.kind === 'wall' ? s.len / 2 - 1.5 : s.len / 2 - 1.2;
        for (const ox of [-reach, 0, reach]) {
          const b = M.brazierModel(); b.position.set(ox, 0, s.wid / 2 - 0.6); grp.add(b);
          const fl = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 5), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
          fl.position.set(ox, 1.4, s.wid / 2 - 0.6); grp.add(fl); v.flames.push(fl);
        }
        v.eq = add(grp, s.cx, s.cz, yaw, s.h + (s.kind === 'tower' ? 0.5 : 0.1));
      }
    }
    for (const fl of v.flames) fl.scale.set(1, 0.8 + Math.random() * 0.5, 1);
    if (v.eq && s.equip === 'oil') v.eq.rotation.z = s.fired < 1.2 ? 0.7 : 0;
    if (v.head && s.fired < 0.1) { const shot = g.shots.find((q) => q.kind === 'ballista' && Math.hypot(q.x0 - s.cx, q.z0 - s.cz) < 1); if (shot) v.head.rotation.y = Math.atan2(shot.x1 - s.cx, shot.z1 - s.cz) - v.eq!.rotation.y; }
    v.pick.visible = s.id === selSeg || (s.id === hoverSeg && picked.size > 0);
  }

  // soldiers
  const counts = new Map<M.SoldierKind, number>();
  let ringN = 0;
  for (const u of g.units) {
    const k: M.SoldierKind = u.carry ? 'carrier' : u.kind;
    const im = people.get(k)!;
    const n = counts.get(k) ?? 0;
    if (n >= im.instanceMatrix.count) continue;
    counts.set(k, n + 1);
    const bob = u.moving ? Math.abs(Math.sin(time * 11 + u.id)) * 0.14 : 0;
    let face = u.face;
    if (u.lvl === 'climb' && u.seg >= 0) { const s = g.segs[u.seg]; face = Math.atan2(-s.nx, -s.nz); }
    dummy.position.set(u.x, u.y + bob + (u.lvl === 'wall' || u.lvl === 'stair' ? 0.05 : 0), u.z);
    dummy.rotation.set(u.swing > 0 ? Math.sin((u.swing / 0.35) * Math.PI) * 0.45 : u.lvl === 'climb' ? -0.2 : 0, face, u.hit > 0 ? 0.25 : 0, 'YXZ');
    dummy.scale.setScalar(1.15);
    dummy.updateMatrix();
    im.setMatrixAt(n, dummy.matrix);
    const chosen = u.team === 0 && picked.has(u.sq);
    im.setColorAt(n, u.burn > 0 ? BURN : u.hit > 0 ? HIT : chosen ? CHOSEN : WHITE);
    if (chosen && ringN < rings.instanceMatrix.count) {
      dummy.position.set(u.x, u.y + 0.08, u.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      rings.setMatrixAt(ringN++, dummy.matrix);
    }
  }
  for (const [k, im] of people) { im.count = Math.min(counts.get(k) ?? 0, im.instanceMatrix.count); im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  rings.count = ringN; rings.instanceMatrix.needsUpdate = true;

  // the fallen (only rebuilt when the list changes)
  if (corpseGame !== g || corpseCount !== g.corpses.length || (g.corpses.length && corpseCount === 5000)) {
    corpseGame = g; corpseCount = g.corpses.length;
    const list = g.corpses.slice(-5000);
    list.forEach((c, i) => {
      dummy.position.set(c.x, c.y + 0.02, c.z); dummy.rotation.set(0, c.rot, 0); dummy.scale.setScalar(1.1); dummy.updateMatrix();
      corpses.setMatrixAt(i, dummy.matrix);
      corpses.setColorAt(i, col.copy(TEAM_TINT[c.team]).multiplyScalar(1.4));
    });
    corpses.count = list.length;
    corpses.instanceMatrix.needsUpdate = true;
    if (corpses.instanceColor) corpses.instanceColor.needsUpdate = true;
  }

  // ladders: leaning on the wall, tipping back as they're shoved
  const live = new Set<Ladder>();
  for (const l of g.ladders) {
    if (l.siege) continue;
    live.add(l);
    let o = ladderViews.get(l);
    const s = g.segs[l.seg];
    if (!o) {
      const run = Math.hypot(l.tx - l.x, l.tz - l.z), len = Math.hypot(run, s.h + 0.8);
      o = new THREE.Group();
      const lm = M.ladderModel(len);
      o.add(lm);
      o.userData.tilt = Math.atan2(run, s.h + 0.8);
      add(o, l.x, l.z, Math.atan2(l.tx - l.x, l.tz - l.z));
      ladderViews.set(l, o);
    }
    o.children[0].rotation.x = o.userData.tilt - Math.min(1, l.push) * 0.4;
  }
  for (const [l, o] of ladderViews) if (!live.has(l)) { ladderViews.delete(l); fallingLadders.push({ o, t: 0 }); }
  for (let i = fallingLadders.length - 1; i >= 0; i--) {
    const f = fallingLadders[i];
    f.t += dt;
    f.o.children[0].rotation.x -= dt * 2.2;
    if (f.t > 1.1) { scene.remove(f.o); fallingLadders.splice(i, 1); }
  }

  // engines
  for (const e of g.engines) {
    let v = engineViews.get(e);
    if (!v) {
      if (e.kind === 'ram') v = { root: M.ramModel() };
      else if (e.kind === 'siege') { const root = M.siegeModel(); const bridge = M.bridgeModel(); bridge.position.set(0, 7.2, 2.1); bridge.rotation.x = -Math.PI / 2; root.add(bridge); root.scale.setScalar(1.15); v = { root, bridge }; }
      else { const t = M.trebuchetModel(); v = { root: t.root, arm: t.arm }; }
      scene.add(v.root);
      engineViews.set(e, v);
    }
    v.root.position.set(e.x, 0, e.z);
    v.root.rotation.y += Math.atan2(Math.sin(e.face - v.root.rotation.y), Math.cos(e.face - v.root.rotation.y)) * Math.min(1, dt * 4);
    if (e.kind === 'ram' && e.state === 'work') { const k = Math.max(0, e.cd - 1.8); v.root.position.x += Math.sin(e.face) * -k * 1.5; v.root.position.z += Math.cos(e.face) * -k * 1.5; }
    if (e.kind === 'siege' && v.bridge) v.bridge.rotation.x += ((e.state === 'docked' ? 0.12 : -Math.PI / 2) - v.bridge.rotation.x) * Math.min(1, dt * 2.5);
    if (e.kind === 'trebuchet' && v.arm) {
      const throwing = e.state === 'work' && e.cd > 8.2;
      const target = throwing ? -1.2 : 0.9; // swung over, or cocked with the sling down
      v.arm.rotation.x += (target - v.arm.rotation.x) * Math.min(1, dt * (throwing ? 10 : 0.8));
    }
    if (e.hit > 0) v.root.position.y = 0.05;
  }
  for (const [e, v] of engineViews) if (!g.engines.includes(e)) { scene.remove(v.root); engineViews.delete(e); }

  // shots: arrows instanced, the big ones as meshes
  let an = 0, fn = 0, rn = 0;
  for (const s of g.shots) {
    const k = Math.min(1, s.t / s.dur);
    const dist = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const arc = s.kind === 'stone' ? 20 : s.kind === 'ballista' ? 0.5 : s.kind === 'rock' ? 0.8 : dist * 0.12;
    const at = (q: number, out: THREE.Vector3) => out.set(s.x0 + (s.x1 - s.x0) * q, s.y0 + (s.y1 - s.y0) * q + Math.sin(q * Math.PI) * arc, s.z0 + (s.z1 - s.z0) * q);
    at(k, dummy.position);
    at(Math.min(1, k + 0.03), tmp);
    if (s.kind === 'stone' || s.kind === 'ballista') {
      let m = shotViews.get(s);
      if (!m) { m = new THREE.Mesh(s.kind === 'stone' ? stoneGeo : boltGeo, M.mat(s.kind === 'stone' ? 0x7d756a : 0x3b2a1a)); m.castShadow = true; scene.add(m); shotViews.set(s, m); }
      m.position.copy(dummy.position);
      if (s.kind === 'ballista') m.lookAt(tmp); else m.rotation.x += dt * 4;
      continue;
    }
    if (s.kind === 'rock') { dummy.scale.setScalar(1); dummy.rotation.set(k * 5, k * 3, 0); dummy.updateMatrix(); if (rn < 800) rocks.setMatrixAt(rn++, dummy.matrix); continue; }
    dummy.scale.setScalar(s.kind === 'bolt' ? 0.8 : 1);
    dummy.rotation.set(0, 0, 0);
    dummy.lookAt(tmp);
    dummy.updateMatrix();
    if (s.kind === 'fire') { if (fn < fireArrows.instanceMatrix.count) fireArrows.setMatrixAt(fn++, dummy.matrix); }
    else if (an < arrows.instanceMatrix.count) arrows.setMatrixAt(an++, dummy.matrix);
  }
  arrows.count = an; arrows.instanceMatrix.needsUpdate = true;
  rocks.count = rn; rocks.instanceMatrix.needsUpdate = true;
  fireArrows.count = fn; fireArrows.instanceMatrix.needsUpdate = true;
  for (const [s, m] of shotViews) if (!g.shots.includes(s)) { scene.remove(m); shotViews.delete(s); }

  // effects: oil pouring, dust and stone chips
  for (const f of g.fx) {
    if (f.kind === 'text') continue;
    let o = fxViews.get(f);
    if (!o) {
      o = new THREE.Group();
      const color = f.kind === 'oil' ? 0x4a3218 : 0xcfc4ad;
      const n = f.kind === 'oil' ? 14 : f.kind === 'smash' ? 16 : 7;
      const spread = f.kind === 'oil' ? Math.min(12, +(f.text ?? 8)) : f.kind === 'smash' ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(puffGeo, new THREE.MeshLambertMaterial({ color, transparent: true, flatShading: true }));
        m.userData.dx = (Math.random() - 0.5) * spread; m.userData.dz = (Math.random() - 0.5) * 2;
        o.add(m);
      }
      o.position.set(f.x, f.y, f.z);
      scene.add(o);
      fxViews.set(f, o);
    }
    const k = f.t / f.dur;
    for (const m of o.children as THREE.Mesh[]) {
      const mt = m.material as THREE.MeshLambertMaterial;
      if (f.kind === 'oil') {
        m.position.set(m.userData.dx * (0.4 + k * 0.6), -Math.min(1, k * 2.2) * (f.y - 0.3), m.userData.dz * 0.5);
        m.scale.setScalar(0.5 + k * 1.1); mt.opacity = 1 - k;
        mt.color.setHex(k < 0.45 ? 0x4a3218 : 0xff9a3a);
      } else {
        const big = f.kind === 'smash' ? 2.6 : 1.2;
        m.position.set(m.userData.dx * k * big, k * 2.5 * big, m.userData.dz * k * big);
        m.scale.setScalar((0.4 + k * 1.3) * big); mt.opacity = 0.75 * (1 - k);
      }
    }
  }
  for (const [f, o] of fxViews) if (!g.fx.includes(f)) { scene.remove(o); for (const m of o.children as THREE.Mesh[]) (m.material as THREE.Material).dispose(); fxViews.delete(f); }

  if (marker) {
    marker.t -= dt;
    markerMesh.visible = marker.t > 0;
    markerMesh.position.set(marker.x, marker.y, marker.z);
    markerMesh.scale.setScalar(1 + (0.9 - marker.t) * 1.5);
    (markerMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, marker.t / 0.9);
    if (marker.t <= 0) marker = null;
  }
}

// ---------------------------------------------------------------- the flat layer on top: banners, bars, words, the drag box

let banners: { id: number; x: number; y: number; w: number }[] = [];
function drawOverlay(dt: number) {
  oc.setTransform(dpr, 0, 0, dpr, 0, 0);
  oc.clearRect(0, 0, vw, vh);
  const bar = (x: number, y: number, w: number, k: number, c: string) => {
    oc.fillStyle = 'rgba(0,0,0,0.55)'; oc.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    oc.fillStyle = c; oc.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, k)), 3);
  };
  const text = (t: string, x: number, y: number, font: string, fill: string, lw = 3) => {
    oc.font = font; oc.lineWidth = lw; oc.strokeStyle = 'rgba(0,0,0,0.65)'; oc.fillStyle = fill;
    oc.strokeText(t, x, y); oc.fillText(t, x, y);
  };
  oc.textAlign = 'center';
  // a banner over each squad
  banners = [];
  g.squads.forEach((q, i) => {
    if (!q.members.length) return;
    let x = 0, y = 0, z = 0;
    for (const u of q.members) { x += u.x; y += u.y; z += u.z; }
    const n = q.members.length;
    const p = screenOf(x / n, y / n + 3.6, z / n);
    if (p.behind || p.x < -40 || p.x > vw + 40 || p.y < -20 || p.y > vh + 20) return;
    const on = picked.has(q.id);
    const label = `${i < 10 ? (i + 1) % 10 + ' ' : ''}${ICON[q.kind]} ${n}`;
    oc.font = "700 12px 'Alegreya Sans', sans-serif";
    const w = oc.measureText(label).width + 12;
    oc.fillStyle = on ? 'rgba(232,176,74,0.95)' : 'rgba(40,52,82,0.85)';
    oc.fillRect(p.x - w / 2, p.y - 15, w, 16);
    oc.fillStyle = on ? '#241a10' : '#e8eefc';
    oc.fillText(label, p.x, p.y - 3);
    const hp = q.members.reduce((a, u) => a + u.hp / u.max, 0) / q.size;
    bar(p.x, p.y + 2, w, hp, hp > 0.5 ? '#8fd16a' : '#e07a55');
    banners.push({ id: q.id, x: p.x, y: p.y - 3, w });
  });
  // engines and gates
  for (const e of g.engines) {
    if (e.hp >= e.max) continue;
    const p = screenOf(e.x, e.kind === 'siege' ? 10 : e.kind === 'trebuchet' ? 11 : 4, e.z);
    if (!p.behind) bar(p.x, p.y, 44, e.hp / e.max, '#e0533a');
  }
  for (const gt of g.gates) if (gt.hp < gt.max && gt.hp > 0) {
    const s = g.segs[gt.seg];
    const p = screenOf(s.cx + s.nx * 3, s.h * 0.5, s.cz + s.nz * 3);
    if (!p.behind) bar(p.x, p.y, 46, gt.hp / gt.max, '#c98a4a');
  }
  for (const s of g.segs) if (s.hp < s.max && !s.breached && s.kind === 'wall') {
    const p = screenOf(s.cx, s.h + 2.5, s.cz);
    if (!p.behind) bar(p.x, p.y, 36, s.hp / s.max, s.hp / s.max > 0.4 ? '#d9cfb9' : '#e07a55');
  }
  for (const l of g.ladders) if (l.push > 0.03 && !l.siege) {
    const p = screenOf(l.tx, g.segs[l.seg].h + 2, l.tz);
    if (!p.behind) bar(p.x, p.y, 24, l.push, '#9fd2ff');
  }
  // words
  for (const f of g.fx) if (f.kind === 'text') {
    const k = f.t / f.dur, big = f.text!.length > 6;
    const p = big ? { x: vw / 2, y: vh * 0.24, behind: false } : screenOf(f.x, f.y + k * 3, f.z);
    if (p.behind) continue;
    oc.globalAlpha = Math.min(1, (1 - k) * 2.5);
    text(f.text!, p.x, p.y, big ? '800 30px Grenze, serif' : "700 14px 'Alegreya Sans', sans-serif", f.color ?? '#fff', big ? 5 : 3);
    oc.globalAlpha = 1;
  }
  if (flash) {
    flash.t -= dt;
    const p = screenOf(flash.x, flash.y, flash.z);
    oc.globalAlpha = Math.max(0, Math.min(1, flash.t * 2));
    text(flash.text, p.x, p.y, "700 15px 'Alegreya Sans', sans-serif", '#fff');
    oc.globalAlpha = 1;
    if (flash.t <= 0) flash = null;
  }
  if (drag?.box) {
    oc.strokeStyle = '#ffd36a'; oc.lineWidth = 1.5; oc.fillStyle = 'rgba(255,211,106,0.1)';
    const x = Math.min(drag.sx, mouse.x), y = Math.min(drag.sy, mouse.y), w = Math.abs(mouse.x - drag.sx), h = Math.abs(mouse.y - drag.sy);
    oc.fillRect(x, y, w, h); oc.strokeRect(x, y, w, h);
  }
}

// ---------------------------------------------------------------- loop

const SOUND_GAP: Record<string, number> = { bow: 0.09, bow2: 0.12, clash: 0.07, die: 0.1, ouch: 0.15, onWall: 0.2 };
const lastSound = new Map<string, number>();
let last = performance.now(), acc = 0, time = 0, hudT = 0;
const STEP = 1 / 60;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now; time += dt;
  const k = cam.dist * dt * 0.9;
  if (keys.has('w') || keys.has('arrowup')) panBy(0, -k);
  if (keys.has('s') || keys.has('arrowdown')) panBy(0, k);
  if (keys.has('a') || keys.has('arrowleft')) panBy(-k, 0);
  if (keys.has('d') || keys.has('arrowright')) panBy(k, 0);
  if (started && mouse.inside && !drag && !touchy && document.hasFocus()) {
    const e = 6;
    if (mouse.x < e) panBy(-k, 0); else if (mouse.x > vw - e) panBy(k, 0);
    if (mouse.y < e) panBy(0, -k); else if (mouse.y > vh - e) panBy(0, k);
  }
  if (started && !paused && g.phase !== 'lost') {
    acc += dt * speed;
    let n = 0;
    while (acc >= STEP && n < 8) { tick(g, STEP); acc -= STEP; n++; if ((g.phase as string) === 'lost') break; }
    if (n >= 8) acc = 0;
  } else if (g.phase === 'lost') tick(g, dt);
  for (const e of g.events) {
    const gap = SOUND_GAP[e] ?? 0;
    if (gap && time - (lastSound.get(e) ?? -1) < gap) continue;
    lastSound.set(e, time);
    blip(e === 'bow2' ? 'bow' : e);
    if (e === 'lost') lost();
  }
  g.events.length = 0;
  for (const id of picked) if (!squadById(id)) picked.delete(id);
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.15; hud(); }
  placeCamera(dt);
  sync(time, dt);
  renderer.render(scene, camera);
  drawOverlay(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// for testing from the console
(window as unknown as { __rampart: unknown }).__rampart = {
  get g() { return g; }, begin, go, cam, picked, order, select, segAtScreen,
  step: (n = 1) => { for (let i = 0; i < n; i++) tick(g, STEP); },
  render: () => { placeCamera(1); sync(time, 1 / 60); renderer.render(scene, camera); drawOverlay(0); hud(); },
};

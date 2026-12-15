// Rampart: the page. A 3D view of the siege with RTS controls; the rules are in sim.ts (a flat 2D model:
// x across the wall, y from the field (small) to the courtyard (large)). The world here is that map at
// a tenth of the scale, x centred, with the wall's outer face on z = 0 and the field towards -z.
import * as THREE from 'three';
import {
  BASE_Y, DEF, EQUIP, FOE, KEEP, BARRACKS, SEC_CAP, SEC_KIND, SEC_N, SEC_NAME, SEC_W, W, WALL_BACK, WALL_FRONT, YARD_Y,
  breached, buy, gateCost, gateOpen, hire, keepCost, newGame, posted, repair, repairCost, repairGate, repairKeep, secAt, secX, send, startWave, tick,
  type DefKind, type Defender, type Equip, type Foe, type Game, type Shot,
} from './sim';
import * as M from './models';
import { blip, sound } from './audio';

const $ = (id: string) => document.getElementById(id)!;

// ---------------------------------------------------------------- map units

const U = 0.1;
const wx = (x: number) => (x - W / 2) * U;
const wz = (y: number) => (y - WALL_FRONT) * U;
const SW = SEC_W * U;
const WH = 4.2, TH = 6.4, GH = 5.0; // wall, tower and gatehouse walkway heights
const GAP = 4.4; // the gate passage
const TOWER_FRONT = -2.2, TOWER_BACK = 6.8;
const isTower = (s: number) => SEC_KIND[s] === 'tower';
function topH(g: Game, s: number) {
  if (breached(g, s)) return 0.9;
  return isTower(s) ? TH + 0.52 : SEC_KIND[s] === 'gate' ? GH + 0.3 : WH + 0.12;
}
/** Where a defender's feet are, by their place on the flat map. */
function defFeet(g: Game, d: Defender) {
  const s = secAt(d.x), back = isTower(s) ? WALL_BACK + 18 : WALL_BACK;
  if (d.y <= back) return topH(g, s);
  if (d.y < YARD_Y) return topH(g, s) * (1 - (d.y - back) / (YARD_Y - back));
  return 0;
}
const climbP = (y: number) => Math.max(0, Math.min(1, (y - BASE_Y + 4) / 32));
/** And an attacker's. */
function foeFeet(g: Game, f: Foe) {
  if (f.state === 'wall') return topH(g, f.sec);
  if (f.state === 'climb') return climbP(f.y) * topH(g, f.sec);
  return 0;
}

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

const SKY = 0xcdb894;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 110, 230);
const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 500);
scene.add(new THREE.HemisphereLight(0xe9e2cf, 0x5a4b38, 1.5));
const sun = new THREE.DirectionalLight(0xffd9a8, 2.6);
sun.position.set(-40, 70, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 220 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.04;
sun.target.position.set(0, 0, 0);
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

// ---------------------------------------------------------------- the land and the castle (built once)

const rnd = (() => { let a = 12345; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
{
  // grass, with a little colour noise
  const ground = new THREE.PlaneGeometry(520, 520, 104, 104);
  ground.rotateX(-Math.PI / 2);
  const cols: number[] = [], c = new THREE.Color(), a = new THREE.Color(M.COL.grass), b = new THREE.Color(M.COL.grassDark);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    c.copy(a).lerp(b, rnd() * 0.8);
    cols.push(c.r, c.g, c.b);
    pos.setY(i, Math.abs(pos.getX(i)) > 60 || pos.getZ(i) < -80 ? rnd() * 0.6 : 0);
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  ground.computeVertexNormals();
  const gm = new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  gm.receiveShadow = true;
  scene.add(gm);
  // the road to the gate
  const road = new THREE.Shape();
  road.moveTo(-2.6, 0); road.bezierCurveTo(-3, 20, -12, 40, -9, 120); road.lineTo(-3, 120); road.bezierCurveTo(-6, 40, 3, 20, 2.6, 0);
  const rg = new THREE.ShapeGeometry(road, 24);
  rg.rotateX(-Math.PI / 2);
  const rm = new THREE.Mesh(rg, M.mat(M.COL.road));
  rm.position.set(wx(secX(3)), 0.04, -1);
  rm.receiveShadow = true;
  scene.add(rm);
  // the courtyard's flagstones
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(W * U, 30), M.mat(M.COL.yard));
  yard.rotateX(-Math.PI / 2);
  yard.position.set(0, 0.03, 19);
  yard.receiveShadow = true;
  scene.add(yard);
  const flagGeo = new THREE.PlaneGeometry(1.8, 1.0).rotateX(-Math.PI / 2);
  const flagMat = M.mat(0x7c7362);
  for (let i = 0; i < 160; i++) { const f = new THREE.Mesh(flagGeo, flagMat); f.position.set((rnd() - 0.5) * 88, 0.05, 6 + rnd() * 26); f.receiveShadow = true; scene.add(f); }
  // the curtain wall carries on past the map either side, with the courtyard closed in behind
  for (const sx of [-1, 1]) {
    const run = M.wallPiece(80, WH, 5, rnd);
    run.position.set(sx * (W * U / 2 + 40), 0, 0);
    scene.add(run);
    const side = M.wallPiece(30, WH - 1, 2.5, rnd);
    side.rotation.y = -sx * Math.PI / 2;
    side.position.set(sx * (W * U / 2 + 2.5), 0, 20);
    scene.add(side);
  }
  const backWall = M.wallPiece(W * U + 5, WH - 1, 2.5, rnd);
  backWall.rotation.y = Math.PI;
  backWall.position.set(0, 0, 37.5);
  scene.add(backWall);
  const k = M.keep(KEEP.r * 2 * U, 9);
  k.position.set(wx(KEEP.x), 0, wz(KEEP.y));
  scene.add(k);
  const bar = M.barracks();
  bar.position.set(wx(BARRACKS.x), 0, wz(BARRACKS.y) + 4.5);
  scene.add(bar);
  // crates by the barracks
  const crate = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 12; i++) {
    const s = 0.5 + rnd() * 0.4;
    const m = new THREE.Mesh(crate, M.mat(M.COL.wood));
    m.scale.setScalar(s);
    m.position.set(wx(BARRACKS.x) + 8 + rnd() * 6, s / 2, wz(BARRACKS.y) + 2 + rnd() * 3);
    m.rotation.y = rnd(); m.castShadow = true;
    scene.add(m);
  }
  // woods round the field, the enemy camp beyond
  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * 300, z = -160 + rnd() * 200;
    const inField = Math.abs(x) < 52 && z > -75;
    if (inField || (z > -3 && Math.abs(x) < 140)) continue;
    const t = M.tree(rnd);
    t.position.set(x, 0, z); t.rotation.y = rnd() * 6; t.scale.setScalar(0.9 + rnd() * 0.8);
    scene.add(t);
  }
  for (let i = 0; i < 40; i++) {
    const r = M.rock(rnd);
    r.position.set((rnd() - 0.5) * 100, 0, -8 - rnd() * 60);
    if (Math.abs(r.position.x - wx(secX(3))) < 8) continue;
    scene.add(r);
  }
  for (let i = 0; i < 14; i++) {
    const t = M.tent(rnd() < 0.5 ? 0xb2402a : 0xcbb48a);
    t.position.set((rnd() - 0.5) * 90, 0, -84 - rnd() * 20); t.rotation.y = rnd() * 3;
    scene.add(t);
  }
}

// the seven sections: shown whole or as rubble, with their equipment
interface SecView { obj: THREE.Object3D; rub: THREE.Object3D; down: boolean; equip: Equip | null; eq: THREE.Object3D | null; ballHead: THREE.Object3D | null; flame: THREE.Mesh[]; pick: THREE.Mesh }
const secViews: SecView[] = [];
const pickBoxes: THREE.Mesh[] = [];
const doors = M.gateDoors(GAP, 3.6);
doors.position.set(wx(secX(3)), 0, -0.4);
scene.add(doors);
const doorBits = new THREE.Group();
for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.15, 1.8), M.mat(M.COL.wood)); m.position.set((rnd() - 0.5) * 4, 0.1, -1 - rnd() * 2); m.rotation.y = rnd() * 3; doorBits.add(m); }
doorBits.position.x = wx(secX(3));
doorBits.visible = false;
scene.add(doorBits);
{
  const hl = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.16, depthWrite: false });
  for (let s = 0; s < SEC_N; s++) {
    const cx = wx(secX(s)), kind = SEC_KIND[s];
    let obj: THREE.Object3D;
    if (kind === 'tower') obj = M.towerPiece(SW, TH, TOWER_FRONT, TOWER_BACK, rnd);
    else if (kind === 'gate') obj = M.gatehouse(SW, GH, 5, GAP, rnd);
    else {
      const grp = new THREE.Group();
      grp.add(M.wallPiece(SW, WH, 5, rnd));
      const st = M.stairs(WH, 3.6); st.position.set(0, 0, 5); grp.add(st);
      obj = grp;
    }
    obj.position.x = cx;
    scene.add(obj);
    const rub = M.rubble(SW, 5, rnd);
    rub.position.x = cx; rub.visible = false;
    scene.add(rub);
    const top = kind === 'tower' ? TH : kind === 'gate' ? GH : WH;
    const front = kind === 'tower' ? TOWER_FRONT : -0.4, back = kind === 'tower' ? TOWER_BACK : 5;
    const box = new THREE.Mesh(new THREE.BoxGeometry(SW - 0.2, top + 1.8, back - front + 4), hl);
    box.position.set(cx, (top + 1.8) / 2, (front + back) / 2 + 1);
    box.visible = false;
    box.userData.sec = s;
    scene.add(box);
    pickBoxes.push(box);
    secViews.push({ obj, rub, down: false, equip: null, eq: null, ballHead: null, flame: [], pick: box });
  }
}

// ---------------------------------------------------------------- people and engines (made as they appear)

const protos = new Map<string, THREE.Group>();
function proto(key: string, make: () => THREE.Group) { let p = protos.get(key); if (!p) { p = make(); protos.set(key, p); } return p; }
const RING = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd36a, depthWrite: false }));

interface View { obj: THREE.Object3D; body?: THREE.Object3D; seen: number; px: number; pz: number; yaw: number; extra?: THREE.Object3D; ring?: THREE.Object3D }
const defViews = new Map<number, View>();
const foeViews = new Map<number, View>();
const ladderViews = new Map<number, View>();
let frameNo = 0;

function defView(d: Defender): View {
  let v = defViews.get(d.id);
  if (!v) {
    const obj = new THREE.Group();
    const body = proto('d-' + d.kind, () => M.defenderModel(d.kind)).clone();
    body.scale.setScalar(1.25);
    obj.add(body);
    const ring = RING.clone(); ring.position.y = 0.06; ring.visible = false; obj.add(ring);
    scene.add(obj);
    v = { obj, body, seen: 0, px: d.x, pz: d.y, yaw: Math.PI, ring };
    defViews.set(d.id, v);
  }
  return v;
}
function foeView(f: Foe): View {
  let v = foeViews.get(f.id);
  if (!v) {
    let obj: THREE.Object3D, extra: THREE.Object3D | undefined;
    if (f.kind === 'ram') obj = proto('ram', M.ramModel).clone();
    else if (f.kind === 'siege') {
      obj = proto('siege', M.siegeModel).clone();
      extra = proto('bridge', M.bridgeModel).clone();
      extra.position.set(0, 7.0, 2.0); extra.rotation.x = -Math.PI / 2;
      obj.add(extra);
    } else if (f.kind === 'catapult') { const c = M.catapultModel(); obj = c.root; extra = c.arm; }
    else { obj = proto('f-' + f.kind, () => M.foeModel(f.kind)).clone(); obj.scale.multiplyScalar(1.25); }
    scene.add(obj);
    v = { obj, seen: 0, px: f.x, pz: f.y, yaw: 0, extra };
    foeViews.set(f.id, v);
  }
  return v;
}
const LADDER_LEN = Math.hypot(WH + 0.6, 3.4);
const LADDER_TILT = Math.atan2(3.4, WH + 0.6);

// ---------------------------------------------------------------- shots and effects

const shotViews = new WeakMap<Shot, THREE.Mesh>();
const liveShots = new Set<THREE.Mesh>();
const SHOT_GEO = {
  arrow: new THREE.BoxGeometry(0.06, 0.06, 1.0), bolt: new THREE.BoxGeometry(0.14, 0.14, 2.6), stone: new THREE.DodecahedronGeometry(0.5, 0),
};
const SHOT_MAT: Record<Shot['kind'], THREE.Material> = {
  arrow: M.mat(0xefe3c4), foeArrow: M.mat(0x4a2a1a), fire: new THREE.MeshBasicMaterial({ color: 0xffb347 }), bolt: M.mat(0x3b2a1a), stone: M.mat(0x7d756a),
};
const fxViews = new WeakMap<object, THREE.Group>();
const liveFx = new Set<THREE.Group>();
const puffGeo = new THREE.IcosahedronGeometry(1, 0);

/** The height a shot leaves from or lands at: the wall top for anyone on it, a man's chest elsewhere. */
function shotEnd(g: Game, x: number, y: number, kind: Shot['kind'], start: boolean): THREE.Vector3 {
  let h = 1.2;
  if (kind === 'stone') h = start ? 3 : topH(g, secAt(x)) + 0.3;
  else if (kind === 'bolt') h = start ? topH(g, secAt(x)) + 1.2 : 1;
  else if (y >= WALL_FRONT - 24 && y <= WALL_BACK + 20) h = topH(g, secAt(x)) + 1.3;
  else if (y > BASE_Y - 2 && y < WALL_FRONT) h = climbP(y) * topH(g, secAt(x)) + 1.2;
  return new THREE.Vector3(wx(x), h, wz(y));
}

// ---------------------------------------------------------------- camera

const cam = { x: 0, z: -9, dist: 78, tdist: 78, yaw: 0, tyaw: 0, pitch: 0.95 };
if (innerWidth < innerHeight) { cam.dist = cam.tdist = 108; cam.z = -12; } // a tall phone sees more of the wall from farther back
function placeCamera(dt: number) {
  cam.dist += (cam.tdist - cam.dist) * Math.min(1, dt * 9);
  cam.yaw += (cam.tyaw - cam.yaw) * Math.min(1, dt * 9);
  cam.x = Math.max(-55, Math.min(55, cam.x));
  cam.z = Math.max(-60, Math.min(28, cam.z));
  const c = Math.cos(cam.pitch) * cam.dist;
  camera.position.set(cam.x + Math.sin(cam.yaw) * c, Math.sin(cam.pitch) * cam.dist, cam.z + Math.cos(cam.yaw) * c);
  camera.lookAt(cam.x, 0, cam.z);
}
/** Pan by a screen-space amount, in world units, turned with the camera. */
function panBy(dx: number, dz: number) {
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  cam.x += dx * c + dz * s;
  cam.z += -dx * s + dz * c;
}

// ---------------------------------------------------------------- state

let g: Game = newGame();
let speed = 1, paused = false, started = false;
let selSec = -1;
const picked = new Set<number>();
let hoverSec = -1;
let flash: { text: string; t: number } | null = null;
const flashAt = new THREE.Vector3();
let marker: { x: number; y: number; z: number; t: number } | null = null;
const markerMesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.3, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, depthWrite: false }));
markerMesh.visible = false;
scene.add(markerMesh);

const SAVE_KEY = 'rampart';
const save: { best: number; muted: boolean } = (() => {
  try { return { best: 0, muted: false, ...JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') }; } catch { return { best: 0, muted: false }; }
})();
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };
sound.muted = save.muted;

// ---------------------------------------------------------------- picking

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tmp = new THREE.Vector3();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function rayFrom(sx: number, sy: number) {
  ndc.set((sx / vw) * 2 - 1, -(sy / vh) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
function groundAt(sx: number, sy: number): THREE.Vector3 | null {
  rayFrom(sx, sy);
  return raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3());
}
function sectionAtScreen(sx: number, sy: number): number {
  rayFrom(sx, sy);
  const shown = pickBoxes.map((b) => b.visible);
  for (const b of pickBoxes) b.visible = true;
  const hit = raycaster.intersectObjects(pickBoxes, false)[0];
  pickBoxes.forEach((b, i) => { b.visible = shown[i]; });
  return hit ? (hit.object.userData.sec as number) : -1;
}
function screenOf(x: number, y: number, z: number) {
  tmp.set(x, y, z).project(camera);
  return { x: (tmp.x * 0.5 + 0.5) * vw, y: (-tmp.y * 0.5 + 0.5) * vh, behind: tmp.z > 1 };
}
function defAtScreen(sx: number, sy: number, reach: number): Defender | null {
  let best: Defender | null = null, bd = reach;
  for (const d of g.defs) {
    const v = defViews.get(d.id);
    if (!v) continue;
    const p = screenOf(v.obj.position.x, v.obj.position.y + 1.1, v.obj.position.z);
    const dd = Math.hypot(p.x - sx, p.y - sy);
    if (dd < bd) { bd = dd; best = d; }
  }
  return best;
}

// ---------------------------------------------------------------- orders

function order(s: number, at?: THREE.Vector3) {
  if (!picked.size) return;
  let sent = 0, full = false;
  for (const id of picked) {
    const d = g.defs.find((q) => q.id === id);
    if (!d) continue;
    if (send(g, d, s)) sent++; else full = true;
  }
  const mx = s >= 0 ? wx(secX(s)) : at?.x ?? wx(BARRACKS.x), mz = s >= 0 ? 2.3 : at?.z ?? wz(BARRACKS.y), my = s >= 0 ? topH(g, s) + 0.1 : 0.08;
  marker = { x: mx, y: my, z: mz, t: 0.8 };
  if (sent) blip('coin');
  if (full) say(s >= 0 && breached(g, s) ? 'Nothing left to stand on' : sent ? `Only room for ${sent}` : 'No room there', mx, my + 2.5, mz);
}
function say(text: string, x: number, y: number, z: number) { flash = { text, t: 1.4 }; flashAt.set(x, y, z); }

function pickOnly(list: Defender[], add: boolean) {
  if (!add) picked.clear();
  for (const d of list) picked.add(d.id);
}

// ---------------------------------------------------------------- mouse and touch

const keys = new Set<string>();
let mouse = { x: -1, y: -1, inside: false };
let drag: { sx: number; sy: number; button: number; moved: boolean; box: boolean; shift: boolean } | null = null;
const touches = new Map<number, { x: number; y: number }>();
let pinch: { d: number; a: number; mx: number; my: number } | null = null;
let touchTap: { x: number; y: number; t: number; moved: boolean } | null = null;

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
      if (!touchTap || touchTap.moved) { const k = (cam.dist / vh) * 1.2; panBy(-dx * k, -dy * k * 1.4); }
    } else if (pinch) {
      const p = pinchState();
      cam.tdist = Math.max(20, Math.min(110, cam.tdist * (pinch.d / p.d))); cam.dist = cam.tdist;
      cam.tyaw -= p.a - pinch.a; cam.yaw = cam.tyaw;
      const k = (cam.dist / vh) * 1.2;
      panBy(-(p.mx - pinch.mx) * k, -(p.my - pinch.my) * k * 1.4);
      pinch = p;
    }
    return;
  }
  if (!drag) { hoverSec = picked.size ? sectionAtScreen(e.clientX, e.clientY) : -1; return; }
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
  if (drag.button === 0 && drag.moved) drag.box = true;
  if ((drag.button === 1 || drag.button === 2) && drag.moved) { const k = (cam.dist / vh) * 1.2; panBy(-e.movementX * k, -e.movementY * k * 1.4); }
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
  if (d.button === 0) {
    if (d.box) boxSelect(d.sx, d.sy, e.clientX, e.clientY, d.shift);
    else leftClick(e.clientX, e.clientY, d.shift);
  } else if (d.button === 2 && !d.moved) rightClick(e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', () => { mouse.inside = false; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.tdist = Math.max(20, Math.min(110, cam.tdist * (e.deltaY > 0 ? 1.12 : 0.89))); }, { passive: false });

function leftClick(sx: number, sy: number, shift: boolean) {
  const d = defAtScreen(sx, sy, 24);
  if (d) {
    if (shift && picked.has(d.id)) picked.delete(d.id); else pickOnly([d], shift);
    return;
  }
  const s = sectionAtScreen(sx, sy);
  if (!shift) picked.clear();
  selSec = s >= 0 && selSec !== s ? s : -1;
  panel();
}
function rightClick(sx: number, sy: number) {
  if (!picked.size) return;
  const s = sectionAtScreen(sx, sy);
  if (s >= 0) { order(s); return; }
  const p = groundAt(sx, sy);
  if (p && p.z > 5.5) order(-1, p);
  else if (p) say('They stay inside the walls', p.x, 1.5, p.z);
}
/** A tap on a touch screen: pick a defender, or send the picked ones, or open a section. */
function tap(sx: number, sy: number) {
  const d = defAtScreen(sx, sy, 30);
  if (d) { if (picked.has(d.id)) picked.delete(d.id); else picked.add(d.id); return; }
  const s = sectionAtScreen(sx, sy);
  if (picked.size) {
    if (s >= 0) { order(s); return; }
    const p = groundAt(sx, sy);
    if (p && p.z > 5.5) { order(-1, p); return; }
    picked.clear(); return;
  }
  selSec = s >= 0 && selSec !== s ? s : -1;
  panel();
}
function boxSelect(x0: number, y0: number, x1: number, y1: number, add: boolean) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const inside = g.defs.filter((d) => {
    const v = defViews.get(d.id);
    if (!v) return false;
    const p = screenOf(v.obj.position.x, v.obj.position.y + 1, v.obj.position.z);
    return p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by;
  });
  pickOnly(inside, add);
  if (inside.length) { selSec = -1; panel(); }
}

addEventListener('keydown', (e) => {
  if (!started) { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); begin(); } return; }
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k >= '1' && k <= '7') {
    const s = +k - 1;
    if (picked.size) order(s); else { selSec = selSec === s ? -1 : s; panel(); }
  } else if (k === 'z') doHire('archer');
  else if (k === 'x') doHire('spear');
  else if (k === 'c') doHire('engineer');
  else if (k === 'f') cycleSpeed();
  else if (k === 'p') togglePause();
  else if (k === 'm') toggleMute();
  else if (k === 'q') cam.tyaw -= Math.PI / 8;
  else if (k === 'e') cam.tyaw += Math.PI / 8;
  else if (k === 'r') { cam.tyaw = 0; cam.x = 0; cam.z = -9; cam.tdist = 78; }
  else if (k === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); keys.delete('a'); pickOnly(g.defs, false); }
  else if (e.code === 'Space') { e.preventDefault(); if (g.phase === 'build') go(); else togglePause(); }
  else if (e.code === 'Escape') { picked.clear(); selSec = -1; panel(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// ---------------------------------------------------------------- buttons and panels

function doHire(k: DefKind) {
  const d = hire(g, k, selSec);
  if (!d) { say('Not enough gold', wx(BARRACKS.x), 5, wz(BARRACKS.y)); return; }
  panelKey = ''; panel();
}
document.querySelectorAll<HTMLButtonElement>('.hire[data-k]').forEach((b) => { b.onclick = () => doHire(b.dataset.k as DefKind); });
const goBtn = $('go') as HTMLButtonElement;
function go() { if (g.phase === 'build') { startWave(g); selSec = -1; panel(); } }
goBtn.onclick = go;
function cycleSpeed() { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; $('speed').textContent = speed + '×'; }
$('speed').onclick = cycleSpeed;
function togglePause() { paused = !paused; $('pause').textContent = paused ? '▶' : '❚❚'; }
$('pause').onclick = togglePause;
function toggleMute() { save.muted = !save.muted; sound.muted = save.muted; store(); $('mute').style.opacity = save.muted ? '0.4' : '1'; }
$('mute').onclick = toggleMute;
$('mute').style.opacity = save.muted ? '0.4' : '1';
$('idle').onclick = () => { pickOnly(g.defs.filter((d) => d.sec === -1), false); selSec = -1; panel(); };

const panelEl = $('panel');
let panelKey = '';
function panel() {
  if (selSec < 0) { panelEl.classList.remove('on'); panelKey = ''; return; }
  const s = selSec, sec = g.secs[s], kind = SEC_KIND[s], build = g.phase === 'build';
  const crew = posted(g, s);
  const key = [s, Math.round(sec.hp), sec.equip, crew.length, Math.floor(g.gold), g.phase, Math.round(g.gate), Math.round(g.keep)].join('|');
  if (key === panelKey) return;
  panelKey = key;
  let h = `<h2>${SEC_NAME[s]}<small>${crew.length} of ${SEC_CAP[kind]} posted</small></h2>`;
  h += `<div class="hp"><b style="width:${(sec.hp / sec.max) * 100}%"></b></div>`;
  if (s === 3) h += `<div class="hp gate"><b style="width:${(g.gate / g.gateMax) * 100}%"></b></div>`;
  const btns: string[] = [];
  if (crew.length) btns.push(`<button data-a="all">Select all ${crew.length}</button>`);
  if (sec.hp <= 0) {
    btns.push(`<button data-a="repair" ${build && g.gold >= repairCost(g, s) ? '' : 'disabled'}>Rebuild<small>${repairCost(g, s)}</small></button>`);
  } else {
    if (sec.equip) btns.push(`<button disabled>${EQUIP[sec.equip].name} mounted</button>`);
    else for (const e of Object.keys(EQUIP) as Equip[]) if (EQUIP[e].on.includes(kind)) btns.push(`<button data-a="eq:${e}" ${g.gold >= EQUIP[e].cost ? '' : 'disabled'} title="${EQUIP[e].desc}">${EQUIP[e].name}<small>${EQUIP[e].cost}</small></button>`);
    if (sec.hp < sec.max) btns.push(`<button data-a="repair" ${build && g.gold >= repairCost(g, s) ? '' : 'disabled'}>Patch stone<small>${repairCost(g, s)}</small></button>`);
  }
  if (s === 3 && g.gate < g.gateMax) btns.push(`<button data-a="gate" ${build && g.gold >= gateCost(g) ? '' : 'disabled'}>Mend gate<small>${gateCost(g)}</small></button>`);
  if (g.keep < g.keepMax) btns.push(`<button data-a="keep" ${build && g.gold >= keepCost(g) ? '' : 'disabled'}>Mend keep<small>${keepCost(g)}</small></button>`);
  h += `<div class="row">${btns.join('')}</div>`;
  const notes: string[] = [];
  if (sec.hp <= 0) notes.push('A breach: attackers walk straight through.');
  else if (sec.equip) notes.push(EQUIP[sec.equip].desc + (sec.equip !== 'brazier' ? ' Needs someone posted here to work it.' : ''));
  else notes.push(kind === 'tower' ? 'Towers: archers reach farther, and only towers take a ballista.' : kind === 'gate' ? 'Rams come for the gate. Oil here is the answer.' : 'Ladders and siege towers come for the wall stretches.');
  if (!build && (sec.hp < sec.max || g.gate < g.gateMax)) notes.push('Stone is patched between waves, or by an engineer posted here.');
  h += `<p>${notes.join(' ')}</p>`;
  panelEl.innerHTML = h;
  panelEl.classList.add('on');
  panelEl.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b) => {
    b.onclick = () => {
      const a = b.dataset.a!;
      if (a === 'all') pickOnly(posted(g, s), false);
      else if (a === 'repair') repair(g, s);
      else if (a === 'gate') repairGate(g);
      else if (a === 'keep') repairKeep(g);
      else if (a.startsWith('eq:')) buy(g, s, a.slice(3) as Equip);
      panelKey = '';
      panel();
    };
  });
}

const touchy = matchMedia('(pointer: coarse)').matches;
function hud() {
  $('wave').textContent = g.phase === 'build' ? (g.wave ? `Wave ${g.wave} held` : 'Ready') : `Wave ${g.wave}`;
  $('gold').textContent = String(Math.floor(g.gold));
  ($('keep').querySelector('b') as HTMLElement).style.width = (g.keep / g.keepMax) * 100 + '%';
  goBtn.disabled = g.phase !== 'build';
  goBtn.textContent = `Sound the horn · wave ${g.wave + 1}`;
  document.querySelectorAll<HTMLButtonElement>('.hire[data-k]').forEach((b) => { b.disabled = g.gold < DEF[b.dataset.k as DefKind].cost; });
  const idle = g.defs.filter((d) => d.sec === -1).length;
  $('idle').textContent = `Courtyard: ${idle}`;
  ($('idle') as HTMLButtonElement).disabled = !idle;
  const tip = $('tip');
  tip.textContent = picked.size
    ? `${picked.size} selected: ${touchy ? 'tap' : 'right-click'} a stretch of wall to post them there, or the courtyard to stand them down.`
    : g.phase === 'build' && !g.wave ? (touchy ? 'Tap defenders to select them, then tap the wall. Drag to look around, pinch to zoom and turn.' : 'Drag a box round defenders, then right-click the wall. Click the wall itself to build. WASD to pan, wheel to zoom, Q and E to turn.')
    : g.phase === 'build' ? 'Between waves: hire, build and patch the stone, then sound the horn.' : '';
  panel();
}

// ---------------------------------------------------------------- start and end

$('best').textContent = save.best ? `Your best: ${save.best} waves held` : '';
function begin() {
  started = true;
  $('menu').classList.add('off');
  blip('coin');
}
$('play').onclick = begin;
$('again').onclick = () => {
  g = newGame(); picked.clear(); selSec = -1; panel(); paused = false; $('pause').textContent = '❚❚';
  $('over').classList.add('off');
};
function lost() {
  const held = g.wave - 1;
  const best = held > save.best;
  if (best) { save.best = held; store(); }
  $('overText').textContent = `${held} ${held === 1 ? 'wave' : 'waves'} held, ${g.kills} attackers felled. ${best ? 'Your best yet.' : `Your best is ${save.best}.`}`;
  $('over').classList.remove('off');
  $('best').textContent = `Your best: ${save.best} waves held`;
}

// ---------------------------------------------------------------- syncing the scene to the game

const lastBolt: number[] = new Array(SEC_N).fill(Math.PI);
function turn(cur: number, target: number, k: number) {
  let d = target - cur;
  d = d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  return cur + d * Math.min(1, k);
}
function sync(time: number, dt: number) {
  frameNo++;
  // sections: fallen, patched, equipment mounted
  for (let s = 0; s < SEC_N; s++) {
    const v = secViews[s], sec = g.secs[s], down = sec.hp <= 0;
    if (down !== v.down) { v.down = down; v.obj.visible = !down; v.rub.visible = down; }
    if (sec.equip !== v.equip) {
      if (v.eq) scene.remove(v.eq);
      v.eq = null; v.ballHead = null; v.flame = []; v.equip = sec.equip;
      const top = topH(g, s), cx = wx(secX(s));
      if (sec.equip === 'ballista') { const b = M.ballistaModel(); b.root.position.set(cx, top, 1.0); b.head.rotation.y = Math.PI; v.eq = b.root; v.ballHead = b.head; }
      else if (sec.equip === 'oil') { const c = M.cauldronModel(); c.position.set(cx, top, 1.2); v.eq = c; }
      else if (sec.equip === 'brazier') {
        const grp = new THREE.Group();
        for (const ox of [-SW / 2 + 1.2, SW / 2 - 1.2]) {
          const z = isTower(s) ? 5.5 : 4.2;
          const b = M.brazierModel(); b.position.set(ox, 0, z); grp.add(b);
          const fl = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 5), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
          fl.position.set(ox, 1.4, z); grp.add(fl); v.flame.push(fl);
        }
        grp.position.set(cx, top, 0); v.eq = grp;
      }
      if (v.eq) scene.add(v.eq);
    }
    for (const fl of v.flame) fl.scale.set(1, 0.8 + Math.random() * 0.5, 1);
    if (v.eq && sec.equip === 'oil') v.eq.rotation.x = sec.cd > 7.5 ? -0.6 : 0;
    v.pick.visible = false;
  }
  if (hoverSec >= 0 && picked.size) secViews[hoverSec].pick.visible = true;
  if (selSec >= 0) secViews[selSec].pick.visible = true;
  const open = gateOpen(g);
  doors.visible = !open; doorBits.visible = open;

  // defenders
  for (const d of g.defs) {
    const v = defView(d);
    v.seen = frameNo;
    const walking = d.path.length > 0 && Math.hypot(d.x - v.px, d.y - v.pz) > 0.01;
    if (walking) v.yaw = Math.atan2(d.x - v.px, d.y - v.pz);
    else if (d.cd > 0.5 && d.sec >= 0) v.yaw = Math.atan2(Math.cos(d.face), Math.sin(d.face));
    else if (d.sec >= 0) v.yaw = Math.PI;
    v.px = d.x; v.pz = d.y;
    v.obj.position.set(wx(d.x), defFeet(g, d) + (walking ? Math.abs(Math.sin(time * 12 + d.id)) * 0.12 : 0), wz(d.y));
    v.body!.rotation.y = turn(v.body!.rotation.y, v.yaw, dt * 12);
    v.body!.rotation.z = d.hit > 0 ? 0.25 : 0;
    v.ring!.visible = picked.has(d.id);
  }
  for (const [id, v] of defViews) if (v.seen !== frameNo) { scene.remove(v.obj); defViews.delete(id); }

  // attackers
  for (const f of g.foes) {
    const v = foeView(f);
    v.seen = frameNo;
    let z = wz(f.y);
    const y = foeFeet(g, f);
    if (f.state === 'climb') z = -3.6 + climbP(f.y) * 3.0;
    const moved = Math.hypot(f.x - v.px, f.y - v.pz);
    if (moved > 0.05 && f.state !== 'climb') v.yaw = Math.atan2(f.x - v.px, f.y - v.pz);
    if (f.state === 'climb' || f.state === 'wait' || f.state === 'bash' || f.state === 'shoot' || f.state === 'docked') v.yaw = 0;
    if (f.state === 'leave') v.yaw = Math.PI;
    v.px = f.x; v.pz = f.y;
    if (f.kind === 'siege' && f.state === 'docked') { z = -5.4; v.extra!.rotation.x = turn(v.extra!.rotation.x, 0.42, dt * 2); }
    if (f.kind === 'catapult' && v.extra) v.extra.rotation.x = turn(v.extra.rotation.x, f.state === 'shoot' && f.cd > 5.6 ? -1.7 : 0.5, dt * (f.cd > 5.6 ? 14 : 1.5));
    const big = FOE[f.kind].big;
    v.obj.position.set(wx(f.x), y + (!big && moved > 0.05 ? Math.abs(Math.sin(time * 11 + f.id)) * 0.12 : 0), z);
    if (f.kind === 'ram' && f.state === 'bash') v.obj.position.z -= Math.max(0, f.cd - 1.6) * 1.6;
    v.obj.rotation.y = turn(v.obj.rotation.y, v.yaw, dt * 8);
    if (!big) v.obj.rotation.z = f.hit > 0 ? 0.3 : 0;
  }
  for (const [id, v] of foeViews) if (v.seen !== frameNo) { scene.remove(v.obj); foeViews.delete(id); }

  // ladders: leaning on the wall, tipping back as a spearman shoves
  for (const l of g.ladders) {
    let v = ladderViews.get(l.id);
    if (!v) {
      const obj = M.ladderModel(LADDER_LEN);
      scene.add(obj);
      v = { obj, seen: 0, px: 0, pz: 0, yaw: 0 };
      ladderViews.set(l.id, v);
    }
    v.seen = frameNo;
    v.obj.position.set(wx(l.x), 0, -3.6);
    v.obj.rotation.x = LADDER_TILT - Math.min(1, l.push) * 0.5;
  }
  for (const [id, v] of ladderViews) if (v.seen !== frameNo) {
    // gone from the game: topple it away from the wall, then clear it
    v.obj.rotation.x -= dt * 2.4;
    v.seen = frameNo - 1;
    if (v.obj.rotation.x < -1.4) { scene.remove(v.obj); ladderViews.delete(id); }
  }

  // shots
  const seenShots = new Set<THREE.Mesh>();
  for (const s of g.shots) {
    let m = shotViews.get(s);
    if (!m) {
      const geo = s.kind === 'stone' ? SHOT_GEO.stone : s.kind === 'bolt' ? SHOT_GEO.bolt : SHOT_GEO.arrow;
      m = new THREE.Mesh(geo, SHOT_MAT[s.kind]);
      m.userData.a = shotEnd(g, s.x0, s.y0, s.kind, true);
      m.userData.b = shotEnd(g, s.x1, s.y1, s.kind, false);
      m.castShadow = s.kind === 'stone';
      scene.add(m);
      shotViews.set(s, m);
      liveShots.add(m);
      if (s.kind === 'bolt') lastBolt[secAt(s.x0)] = Math.atan2(s.x1 - s.x0, s.y1 - s.y0);
    }
    seenShots.add(m);
    const a = m.userData.a as THREE.Vector3, b = m.userData.b as THREE.Vector3;
    const k = Math.min(1, s.t / s.dur), arc = s.kind === 'stone' ? 12 : s.kind === 'bolt' ? 0.4 : a.distanceTo(b) * 0.12;
    m.position.lerpVectors(a, b, k).y += Math.sin(k * Math.PI) * arc;
    const k2 = Math.min(1, k + 0.04);
    tmp.lerpVectors(a, b, k2); tmp.y += Math.sin(k2 * Math.PI) * arc;
    if (s.kind !== 'stone') m.lookAt(tmp); else m.rotation.x += dt * 5;
  }
  for (const m of liveShots) if (!seenShots.has(m)) { scene.remove(m); liveShots.delete(m); }
  for (let s = 0; s < SEC_N; s++) { const h = secViews[s].ballHead; if (h) h.rotation.y = turn(h.rotation.y, lastBolt[s], dt * 6); }

  // effects: oil pouring, dust and stone chips, blood
  const seenFx = new Set<THREE.Group>();
  for (const f of g.fx) {
    if (f.kind === 'text' || f.kind === 'fall') continue;
    let o = fxViews.get(f);
    if (!o) {
      o = new THREE.Group();
      const color = f.kind === 'oil' ? 0x4a3218 : f.kind === 'blood' ? 0x7a1e14 : 0xcfc4ad;
      const n = f.kind === 'oil' ? 9 : f.kind === 'smash' ? 10 : f.kind === 'dust' ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(puffGeo, new THREE.MeshLambertMaterial({ color, transparent: true, flatShading: true }));
        m.userData.dx = (Math.random() - 0.5) * (f.kind === 'oil' ? 5 : 2.5); m.userData.dz = (Math.random() - 0.5) * 2;
        o.add(m);
      }
      const s = secAt(f.x);
      const onTop = f.y >= WALL_FRONT && f.y <= WALL_BACK + 20;
      let y = 0.3;
      if (f.kind === 'oil') y = topH(g, s);
      else if (f.kind === 'dust' && f.y > WALL_FRONT && f.y < WALL_FRONT + 15) y = topH(g, s) * 0.6; // a stone striking the face
      else if (onTop) y = topH(g, s);
      o.position.set(wx(f.x), y, f.kind === 'oil' ? -0.6 : wz(f.y));
      scene.add(o);
      fxViews.set(f, o);
      liveFx.add(o);
    }
    seenFx.add(o);
    const k = f.t / f.dur;
    for (const m of o.children as THREE.Mesh[]) {
      const mt = m.material as THREE.MeshLambertMaterial;
      if (f.kind === 'oil') {
        // a sheet of oil falls from the parapet to the ground and spreads, then steams
        m.position.set(m.userData.dx * (0.3 + k), -Math.min(1, k * 2.2) * (o.position.y - 0.2), m.userData.dz * 0.5 - k * 2.5);
        m.scale.setScalar(0.5 + k * 0.9); mt.opacity = 1 - k;
        mt.color.setHex(k < 0.45 ? 0x4a3218 : 0xff9a3a);
      } else if (f.kind === 'blood') {
        m.position.set(m.userData.dx * 0.2, 0.05, m.userData.dz * 0.2); m.scale.set(0.35, 0.05, 0.3); mt.opacity = 0.8 * (1 - k);
      } else {
        const big = f.kind === 'smash' ? 2.2 : 1;
        m.position.set(m.userData.dx * k * big, k * 2 * big, m.userData.dz * k * big);
        m.scale.setScalar((0.4 + k * 1.2) * big); mt.opacity = 0.7 * (1 - k);
      }
    }
  }
  for (const o of liveFx) if (!seenFx.has(o)) { scene.remove(o); for (const m of o.children as THREE.Mesh[]) (m.material as THREE.Material).dispose(); liveFx.delete(o); }

  // where the last order went
  if (marker) {
    marker.t -= dt;
    markerMesh.visible = marker.t > 0;
    markerMesh.position.set(marker.x, marker.y, marker.z);
    markerMesh.scale.setScalar(1 + (0.8 - marker.t) * 1.2);
    (markerMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, marker.t / 0.8);
    if (marker.t <= 0) { marker = null; markerMesh.visible = false; }
  }
}

// ---------------------------------------------------------------- the 2D layer on top: bars, labels, the drag box

function drawOverlay(dt: number) {
  oc.setTransform(dpr, 0, 0, dpr, 0, 0);
  oc.clearRect(0, 0, vw, vh);
  const bar = (x: number, y: number, w: number, k: number, col: string) => {
    oc.fillStyle = 'rgba(0,0,0,0.55)'; oc.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    oc.fillStyle = col; oc.fillRect(x - w / 2, y, w * Math.max(0, k), 3);
  };
  const near = 60 / cam.dist;
  for (const d of g.defs) {
    if (d.hp >= d.max && !picked.has(d.id)) continue;
    const v = defViews.get(d.id); if (!v) continue;
    const p = screenOf(v.obj.position.x, v.obj.position.y + 2.7, v.obj.position.z);
    if (!p.behind) bar(p.x, p.y, 14 * near + 6, d.hp / d.max, d.hp / d.max > 0.4 ? '#8fd16a' : '#e07a55');
  }
  for (const f of g.foes) {
    if (f.hp >= f.max) continue;
    const v = foeViews.get(f.id); if (!v) continue;
    const big = FOE[f.kind].big;
    const p = screenOf(v.obj.position.x, v.obj.position.y + (f.kind === 'siege' ? 9 : big ? 3.6 : f.kind === 'brute' ? 3.8 : 2.8), v.obj.position.z);
    if (!p.behind) bar(p.x, p.y, (big ? 36 : 14) * near + 4, f.hp / f.max, '#e0533a');
  }
  oc.textAlign = 'center';
  for (let s = 0; s < SEC_N; s++) {
    const sec = g.secs[s];
    const p = screenOf(wx(secX(s)), topH(g, s) + 3.4, 3.5);
    if (p.behind) continue;
    const n = posted(g, s).length;
    oc.font = "700 12px 'Alegreya Sans', sans-serif";
    oc.fillStyle = n ? 'rgba(255,250,235,0.9)' : 'rgba(255,150,120,0.95)';
    oc.strokeStyle = 'rgba(0,0,0,0.6)'; oc.lineWidth = 3;
    const label = `${n}/${SEC_CAP[SEC_KIND[s]]}`;
    oc.strokeText(label, p.x, p.y); oc.fillText(label, p.x, p.y);
    if (sec.hp < sec.max) bar(p.x, p.y + 5, 40 * near + 10, sec.hp / sec.max, sec.hp / sec.max > 0.4 ? '#d9cfb9' : '#e07a55');
  }
  if (g.gate < g.gateMax && g.gate > 0) { const q = screenOf(wx(secX(3)), 4.2, -1.2); if (!q.behind) bar(q.x, q.y, 30 * near + 8, g.gate / g.gateMax, '#c98a4a'); }
  for (const l of g.ladders) if (l.push > 0.02) {
    const p = screenOf(wx(l.x), WH + 1.8, -0.6);
    bar(p.x, p.y, 26, Math.min(1, l.push), '#9fd2ff');
  }
  for (const f of g.fx) if (f.kind === 'text') {
    const k = f.t / f.dur;
    const big = f.text!.length > 6;
    const p = big ? { x: vw / 2, y: vh * 0.3, behind: false } : screenOf(wx(f.x), foeTextH(f.x, f.y) + k * 2, wz(f.y));
    if (p.behind) continue;
    oc.globalAlpha = Math.min(1, (1 - k) * 2);
    oc.font = big ? '800 32px Grenze, serif' : "700 13px 'Alegreya Sans', sans-serif";
    oc.fillStyle = f.color ?? '#fff'; oc.strokeStyle = 'rgba(0,0,0,0.6)'; oc.lineWidth = big ? 5 : 3;
    oc.strokeText(f.text!, p.x, p.y); oc.fillText(f.text!, p.x, p.y);
    oc.globalAlpha = 1;
  }
  if (flash) {
    flash.t -= dt;
    const p = screenOf(flashAt.x, flashAt.y, flashAt.z);
    oc.globalAlpha = Math.max(0, Math.min(1, flash.t * 2));
    oc.font = "700 15px 'Alegreya Sans', sans-serif"; oc.fillStyle = '#fff'; oc.strokeStyle = 'rgba(0,0,0,0.7)'; oc.lineWidth = 3;
    oc.strokeText(flash.text, p.x, p.y); oc.fillText(flash.text, p.x, p.y);
    oc.globalAlpha = 1;
    if (flash.t <= 0) flash = null;
  }
  if (drag?.box) {
    oc.strokeStyle = '#ffd36a'; oc.lineWidth = 1.5; oc.fillStyle = 'rgba(255,211,106,0.1)';
    const x = Math.min(drag.sx, mouse.x), y = Math.min(drag.sy, mouse.y), w = Math.abs(mouse.x - drag.sx), h = Math.abs(mouse.y - drag.sy);
    oc.fillRect(x, y, w, h); oc.strokeRect(x, y, w, h);
  }
}
/** Gold pops up from where someone fell: on the wall, on a ladder or on the ground. */
function foeTextH(x: number, y: number) {
  if (y >= WALL_FRONT && y <= WALL_BACK + 20) return topH(g, secAt(x)) + 2.6;
  if (y > BASE_Y && y < WALL_FRONT) return climbP(y) * WH + 2.6;
  return 2.8;
}

// ---------------------------------------------------------------- loop

let last = performance.now(), acc = 0, time = 0;
const STEP = 1 / 30;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now; time += dt;
  // keyboard and screen-edge scrolling
  const k = cam.dist * dt * 0.9;
  if (keys.has('w') || keys.has('arrowup')) panBy(0, -k);
  if (keys.has('s') || keys.has('arrowdown')) panBy(0, k);
  if (keys.has('a') || keys.has('arrowleft')) panBy(-k, 0);
  if (keys.has('d') || keys.has('arrowright')) panBy(k, 0);
  if (started && mouse.inside && !drag && !touchy && document.hasFocus()) {
    const e = 8;
    if (mouse.x < e) panBy(-k, 0); else if (mouse.x > vw - e) panBy(k, 0);
    if (mouse.y < e) panBy(0, -k); else if (mouse.y > vh - e) panBy(0, k);
  }
  if (started && !paused && g.phase !== 'lost') {
    acc += dt * speed;
    while (acc >= STEP) { tick(g, STEP); acc -= STEP; if ((g.phase as string) === 'lost') break; }
  } else if (g.phase === 'lost') tick(g, dt);
  for (const e of g.events) { blip(e); if (e === 'lost') lost(); }
  g.events.length = 0;
  for (const id of picked) if (!g.defs.some((d) => d.id === id)) picked.delete(id);
  hud();
  placeCamera(dt);
  sync(time, dt);
  renderer.render(scene, camera);
  drawOverlay(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// for testing from the console
(window as unknown as { __rampart: unknown }).__rampart = {
  get g() { return g; }, begin, go, cam, picked, order, pickOnly,
  step: (n = 1) => { for (let i = 0; i < n; i++) tick(g, STEP); },
  render: () => { placeCamera(1); sync(time, 1 / 30); renderer.render(scene, camera); drawOverlay(0); },
};

// Brawlbox: the page. Menu and lobby, then the battle drawn in 3D with a tray of units to drop.
// The rules live in sim.ts, the shared lobby and lockstep in session.ts, the links in net.ts.
import * as THREE from 'three';
import { unitGeo, unitMaterial } from './models';
import { hostRoom, joinRoom } from './net';
import { MAX_PLAYERS, Session } from './session';
import { anchor, canSpawnAt, DEFAULTS, events, FLY_H, MAPS, spawnBlock, squadSize, TEAMS, type Game, type Settings } from './sim';
import { BASE, CATS, UNITS, type Cat, type ShotKind, type UnitDef } from './units';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BUYABLE = UNITS.filter((u) => !u.hidden);
$('count').textContent = String(BUYABLE.length);

// ---------------------------------------------------------------- sound: a few synthesised blips

let ac: AudioContext | null = null;
const lastPlayed: Record<string, number> = {};
function blip(kind: 'die' | 'boom' | 'shot' | 'spawn' | 'base' | 'no' | 'go') {
  if (!ac) { try { ac = new AudioContext(); } catch { return; } }
  const now = ac.currentTime;
  if ((lastPlayed[kind] ?? -1) > now - 0.07) return;
  lastPlayed[kind] = now;
  const tone = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number) => {
    const o = ac!.createOscillator(), v = ac!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    v.gain.setValueAtTime(vol, now); v.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(v); v.connect(ac!.destination); o.start(now); o.stop(now + dur + 0.02);
  };
  const noise = (dur: number, vol: number, freq: number) => {
    const len = Math.floor(ac!.sampleRate * dur), buf = ac!.createBuffer(1, len, ac!.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac!.createBufferSource(), f = ac!.createBiquadFilter(), v = ac!.createGain();
    f.type = 'bandpass'; f.frequency.value = freq; v.gain.value = vol;
    src.buffer = buf; src.connect(f); f.connect(v); v.connect(ac!.destination); src.start(now);
  };
  if (kind === 'die') tone('triangle', 240, 110, 0.1, 0.035);
  else if (kind === 'boom') { noise(0.5, 0.22, 220); tone('sine', 80, 35, 0.4, 0.14); }
  else if (kind === 'shot') noise(0.06, 0.05, 2200);
  else if (kind === 'spawn') tone('square', 520, 780, 0.07, 0.03);
  else if (kind === 'base') { noise(1.2, 0.4, 160); tone('sine', 60, 28, 0.9, 0.25); }
  else if (kind === 'no') tone('sawtooth', 160, 120, 0.12, 0.04);
  else if (kind === 'go') { tone('sawtooth', 147, 147, 0.8, 0.05); tone('sawtooth', 220, 220, 0.8, 0.04); }
}

// ---------------------------------------------------------------- the scene

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
$('game').append(renderer.domElement);
const SKY = 0xbfd8e6;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 320, 900);
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 1600);
scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7a55, 1.25));
const sun = new THREE.DirectionalLight(0xfff3d6, 1.6);
sun.position.set(-60, 120, 50);
scene.add(sun);

let ground: THREE.Mesh | null = null, border: THREE.LineLoop | null = null;
function buildGround(g: Game, myTeam: number) {
  if (ground) { scene.remove(ground); ground.geometry.dispose(); }
  if (border) { scene.remove(border); border.geometry.dispose(); }
  const pad = 260, W = g.w + pad * 2, H = g.h + pad * 2, step = 3;
  const geo = new THREE.PlaneGeometry(W, H, Math.round(W / step), Math.round(H / step)).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(0x7fa653), grass2 = new THREE.Color(0x6f964a), out = new THREE.Color(0x5d8244), c = new THREE.Color(), tc = new THREE.Color();
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const inside = Math.abs(x) <= g.w / 2 && Math.abs(z) <= g.h / 2;
    c.copy(inside ? grass : out).lerp(grass2, rnd() * 0.7);
    if (inside && g.set.zone === 0) for (const t of g.teams) if (canSpawnAt(g, t, x, z)) c.lerp(tc.setHex(TEAMS[t].color), t === myTeam ? 0.2 : 0.09);
    if (!inside) pos.setY(i, -0.02 - Math.min(1, (Math.max(Math.abs(x) - g.w / 2, Math.abs(z) - g.h / 2)) / 40) * 0.4 + rnd() * 0.3);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  scene.add(ground);
  const hw = g.w / 2, hh = g.h / 2;
  border = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-hw, 0.08, -hh), new THREE.Vector3(hw, 0.08, -hh), new THREE.Vector3(hw, 0.08, hh), new THREE.Vector3(-hw, 0.08, hh)]),
    new THREE.LineBasicMaterial({ color: 0xf3ead8, transparent: true, opacity: 0.6 }));
  scene.add(border);
}

// units: one instanced mesh per kind, made the first time that kind appears
const unitMat = unitMaterial();
interface Batch { im: THREE.InstancedMesh; cap: number; n: number; geo: THREE.BufferGeometry }
const batches = new Map<number, Batch>();
function batchFor(d: UnitDef): Batch {
  let b = batches.get(d.i);
  if (b && b.n < b.cap) return b;
  const geo = b ? b.geo : unitGeo(d), cap = b ? b.cap * 2 : d.n > 4 ? 128 : 16;
  const im = new THREE.InstancedMesh(geo, unitMat, cap);
  im.frustumCulled = false; im.count = 0;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.setColorAt(0, new THREE.Color(1, 1, 1));
  if (b) {
    for (let i = 0; i < b.n; i++) { b.im.getMatrixAt(i, tmpM); im.setMatrixAt(i, tmpM); b.im.getColorAt(i, tmpC); im.setColorAt(i, tmpC); }
    scene.remove(b.im); b.im.dispose();
  }
  scene.add(im);
  b = { im, cap, n: b ? b.n : 0, geo };
  batches.set(d.i, b);
  return b;
}
const tmpM = new THREE.Matrix4(), tmpC = new THREE.Color(), dummy = new THREE.Object3D(), tmpV = new THREE.Vector3();
const teamCol = TEAMS.map((t) => new THREE.Color(t.color)), white = new THREE.Color(1, 1, 1);
interface View { x: number; z: number; yaw: number; seen: number }
const views = new Map<number, View>();
let frame = 0;

// the fallen: flat team-coloured slabs, the oldest overwritten
const MAX_CORPSES = 1500;
const corpses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 0.6).translate(0, 0.06, 0), new THREE.MeshLambertMaterial(), MAX_CORPSES);
corpses.frustumCulled = false; corpses.count = 0; corpses.setColorAt(0, white);
scene.add(corpses);
let corpseN = 0;

// shots: darts and orbs
const SHOT_COL: Record<ShotKind, number> = { arrow: 0x3b2a1a, bolt: 0x3b2a1a, bullet: 0xffe9a0, laser: 0x6affff, fire: 0xff8a2a, rock: 0x7d756a, magic: 0xc08aff, bomb: 0x222226, frost: 0x9fe0ff, spit: 0x9fd64a };
const DARTS: ShotKind[] = ['arrow', 'bolt', 'bullet', 'laser'];
const darts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.09, 1.2), new THREE.MeshBasicMaterial(), 3000);
const orbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 0), new THREE.MeshBasicMaterial(), 2000);
for (const m of [darts, orbs]) { m.frustumCulled = false; m.count = 0; m.setColorAt(0, white); scene.add(m); }

// health bars over the big things
const barBack = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.22).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ color: 0x1a1a1a, depthTest: false, transparent: true, opacity: 0.7 }), 400);
const barFill = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.16).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ depthTest: false }), 400);
for (const m of [barBack, barFill]) { m.frustumCulled = false; m.count = 0; m.renderOrder = 5; scene.add(m); }
barFill.setColorAt(0, white);

// blasts
interface Blast { m: THREE.Mesh; t: number; r: number }
const blasts: Blast[] = [];
const blastGeo = new THREE.IcosahedronGeometry(1, 1);
function blast(x: number, y: number, z: number, r: number, color: number) {
  let b = blasts.find((q) => q.t >= 1);
  if (!b) {
    if (blasts.length >= 50) return;
    b = { m: new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })), t: 1, r: 1 };
    scene.add(b.m); blasts.push(b);
  }
  b.t = 0; b.r = r; b.m.position.set(x, y, z); b.m.visible = true;
  (b.m.material as THREE.MeshBasicMaterial).color.setHex(color);
}

// where a spawn would land
const marker = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }));
marker.visible = false; marker.renderOrder = 4;
scene.add(marker);

// ---------------------------------------------------------------- camera

const cam = { x: 0, z: 0, dist: 120, tdist: 120, yaw: 0, tyaw: 0, pitch: 0.95 };
function placeCamera(dt: number) {
  const g = session?.game;
  cam.dist += (cam.tdist - cam.dist) * Math.min(1, dt * 9);
  cam.yaw += (cam.tyaw - cam.yaw) * Math.min(1, dt * 9);
  if (g) { cam.x = Math.max(-g.w / 2 - 10, Math.min(g.w / 2 + 10, cam.x)); cam.z = Math.max(-g.h / 2 - 10, Math.min(g.h / 2 + 10, cam.z)); }
  const pitch = cam.pitch - (cam.dist < 70 ? (70 - cam.dist) * 0.007 : 0); // flatter when close in
  const c = Math.cos(pitch) * cam.dist;
  camera.position.set(cam.x + Math.sin(cam.yaw) * c, Math.sin(pitch) * cam.dist, cam.z + Math.cos(cam.yaw) * c);
  camera.lookAt(cam.x, 0, cam.z);
}
function panBy(dx: number, dz: number) {
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  cam.x += dx * c + dz * s; cam.z += -dx * s + dz * c;
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundAt(cx: number, cy: number): { x: number; z: number } | null {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.ray.intersectPlane(plane, tmpV) ? { x: tmpV.x, z: tmpV.z } : null;
}

// ---------------------------------------------------------------- menu and lobby

let session: Session | null = null;
let roomCode = '';
const nameIn = $<HTMLInputElement>('name'), codeIn = $<HTMLInputElement>('code');
nameIn.value = localStorage.getItem('brawlbox.name') ?? '';
const myName = () => { const n = nameIn.value.trim() || 'Player'; localStorage.setItem('brawlbox.name', n); return n; };
const asked = new URLSearchParams(location.search).get('room');
if (asked && /^[A-Za-z]{4}$/.test(asked)) codeIn.value = asked.toUpperCase();

function show(which: 'menu' | 'lobby' | 'battle') {
  $('menu').hidden = which !== 'menu';
  $('lobby').hidden = which !== 'lobby';
  $('hud').hidden = which !== 'battle';
  $('home').hidden = which === 'battle';
}
function toMenu(err = '') {
  session?.close(); session = null; roomCode = '';
  $('err').textContent = err;
  show('menu');
}
function busy(on: boolean) { for (const id of ['host', 'join', 'solo']) $<HTMLButtonElement>(id).disabled = on; }

function adopt(s: Session) {
  session = s;
  s.onLobby = () => { if (!s.game) { show('lobby'); drawLobby(); } };
  s.onStart = startBattle;
  s.onEnd = () => { show('lobby'); drawLobby(); };
  s.onClosed = (why) => toMenu(why);
  show('lobby');
  drawLobby();
}
$('host').onclick = async () => {
  busy(true); $('err').textContent = 'Opening a lobby…';
  try { const net = await hostRoom(); roomCode = net.room; $('err').textContent = ''; adopt(Session.host(net, myName())); }
  catch (e) { $('err').textContent = `Could not open a lobby (${(e as Error).message}).`; }
  busy(false);
};
$('join').onclick = async () => {
  const code = codeIn.value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) { $('err').textContent = 'A lobby code is four letters.'; return; }
  busy(true); $('err').textContent = 'Knocking…';
  try { const net = await joinRoom(code); roomCode = code; $('err').textContent = ''; adopt(Session.join(net, myName())); }
  catch (e) { const m = (e as Error).message; $('err').textContent = m === 'no such lobby' ? 'No lobby has that code.' : m; }
  busy(false);
};
codeIn.onkeydown = (e) => { if (e.key === 'Enter') $('join').click(); };
$('solo').onclick = () => { const s = Session.host(null, myName()); adopt(s); s.addBot(); };
$('leave').onclick = () => toMenu();
$('copy').onclick = () => {
  void navigator.clipboard.writeText(`${location.origin}/brawlbox/?room=${roomCode}`).then(() => { $('copy').textContent = 'Copied'; setTimeout(() => ($('copy').textContent = 'Copy invite link'), 1500); });
};
$('addBot').onclick = () => session?.addBot();
$('start').onclick = () => session?.start();

type Choice = [label: string, value: number];
const RULES: { key: keyof Settings; label: string; choices: Choice[] }[] = [
  { key: 'gold', label: 'Starting gold', choices: [300, 750, 1500, 3000, 6000, 20000, 60000].map((v) => [String(v), v]) },
  { key: 'income', label: 'Gold a second', choices: [0, 10, 25, 60, 150, 500].map((v) => [String(v), v]) },
  { key: 'bounty', label: 'Bounty for kills', choices: [['None', 0], ['15% of price', 0.15], ['30% of price', 0.3], ['60% of price', 0.6], ['Full price', 1]] },
  { key: 'squad', label: 'Squad size', choices: [['Half', 0.5], ['Normal', 1], ['Double', 2], ['Quadruple', 4]] },
  { key: 'cap', label: 'Units per player', choices: [150, 300, 600, 1200, 2500].map((v) => [String(v), v]) },
  { key: 'map', label: 'Battlefield', choices: MAPS.map((m, i) => [m.name, i]) },
  { key: 'zone', label: 'Where you can spawn', choices: [['Your own side', 0], ['Anywhere', 1]] },
  { key: 'baseHp', label: 'Bases', choices: [['None: endless brawl', 0], ['Flimsy', 3000], ['Normal', 6000], ['Tough', 15000], ['Fortress', 40000]] },
];
const CHECKS: { key: 'frozen' | 'free'; label: string }[] = [
  { key: 'frozen', label: 'Start frozen: set armies up, then the host says go' },
  { key: 'free', label: 'Everything is free' },
];
function buildSettings() {
  const box = $('settings');
  for (const r of RULES) {
    const lab = document.createElement('label'); lab.className = 'field'; lab.textContent = r.label;
    const sel = document.createElement('select'); sel.dataset.key = r.key;
    for (const [l, v] of r.choices) sel.add(new Option(l, String(v)));
    sel.onchange = () => session?.setSettings({ [r.key]: Number(sel.value) } as Partial<Settings>);
    lab.append(sel); box.append(lab);
  }
  for (const c of CHECKS) {
    const lab = document.createElement('label'); lab.className = 'check';
    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.dataset.key = c.key;
    inp.onchange = () => session?.setSettings({ [c.key]: inp.checked } as Partial<Settings>);
    lab.append(inp, c.label); box.append(lab);
  }
}
buildSettings();

function drawLobby() {
  const s = session;
  if (!s) return;
  const L = s.lobby, host = s.isHost;
  $('room').textContent = roomCode || 'SOLO';
  $('codeLabel').textContent = roomCode ? 'Lobby code: friends type this to join' : 'Just you and the bots';
  $('copy').hidden = !roomCode;
  $('addBot').hidden = !host || L.players.length >= MAX_PLAYERS;
  $('start').hidden = !host;
  $('wait').textContent = host ? (L.players.length < 2 ? 'Add a bot or wait for a friend, or start alone to test units.' : '') : 'Waiting for the host to start.';
  $('rulesNote').textContent = host ? '' : '(the host chooses)';
  const ul = $('players');
  ul.textContent = '';
  for (const p of L.players) {
    const li = document.createElement('li');
    const nm = document.createElement('span'); nm.className = 'name'; nm.textContent = p.name;
    const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = p.bot ? 'bot' : p.id === 'host' ? 'host' : p.id === s.myId ? 'you' : '';
    const teams = document.createElement('span'); teams.className = 'teams';
    const mine = p.id === s.myId || (host && p.bot);
    TEAMS.forEach((t, i) => {
      const b = document.createElement('button');
      b.style.background = '#' + t.color.toString(16).padStart(6, '0'); b.title = `${t.name} team`; b.setAttribute('aria-label', `${t.name} team`);
      b.className = p.team === i ? 'on' : ''; b.disabled = !mine;
      b.onclick = () => s.setTeam(i, p.id);
      teams.append(b);
    });
    li.append(nm, tag, teams);
    if (host && p.id !== 'host') { const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.title = 'Remove'; x.onclick = () => s.kick(p.id); li.append(x); }
    ul.append(li);
  }
  for (const el of Array.from($('settings').querySelectorAll<HTMLSelectElement | HTMLInputElement>('[data-key]'))) {
    const v = L.set[el.dataset.key as keyof Settings];
    if (el instanceof HTMLInputElement) el.checked = !!v; else el.value = String(v);
    el.disabled = !host;
  }
}

// ---------------------------------------------------------------- the battle: tray and controls

let cat: Cat = 'Kingdom', pickId = -1, lastBlock = 0;
function quirks(d: UnitDef): string {
  const q: string[] = [];
  q.push(d.heal ? `heals ${d.heal}` : d.kamikaze ? `blows up for ${d.boom}` : `${d.dmg} damage every ${d.rate}s`);
  if (!d.kamikaze) q.push(d.range > 2 ? `range ${d.range}` : 'melee');
  if (d.fly) q.push('flies');
  if (d.splash && !d.kamikaze) q.push('hits an area');
  if (d.armor) q.push(`${Math.round(d.armor * 100)}% armour`);
  if (d.burn) q.push('sets alight');
  if (d.slow) q.push('slows');
  if (d.knock) q.push('knocks back');
  if (d.charge) q.push('charges');
  if (d.regen) q.push('regenerates');
  if (d.leech) q.push('drains life');
  if (d.antiair) q.push('good against fliers');
  if (d.siege) q.push('wrecks bases');
  if (d.spawn) q.push(`raises ${UNITS.find((u) => u.id === d.spawn![0])!.name.toLowerCase()}`);
  if (d.split) q.push(`leaves ${UNITS.find((u) => u.id === d.split![0])!.name.toLowerCase()} behind`);
  if (d.boom && !d.kamikaze) q.push('explodes when it dies');
  return q.join(', ');
}
function drawTabs() {
  const tabs = $('tabs');
  tabs.textContent = '';
  for (const c of CATS) {
    const b = document.createElement('button');
    b.textContent = c; b.className = c === cat && !find.value ? 'on' : '';
    b.onclick = () => { cat = c; find.value = ''; drawTabs(); drawCards(); };
    tabs.append(b);
  }
  tabs.append(find);
}
const find = document.createElement('input');
find.id = 'find'; find.type = 'text'; find.placeholder = 'Search'; find.autocomplete = 'off';
find.oninput = () => { drawTabs(); find.focus(); drawCards(); };
function drawCards() {
  const g = session?.game, box = $('cards'), q = find.value.trim().toLowerCase();
  box.textContent = '';
  const list = q ? BUYABLE.filter((u) => u.name.toLowerCase().includes(q) || u.cat.toLowerCase().includes(q)) : BUYABLE.filter((u) => u.cat === cat);
  for (const d of list) {
    const b = document.createElement('button');
    b.className = 'card' + (d.i === pickId ? ' on' : ''); b.dataset.i = String(d.i);
    const n = g ? squadSize(g.set, d) : d.n;
    b.innerHTML = `<div class="pic">${d.icon}</div><div class="nm"></div><div class="ct"><b>${d.cost}</b>${n > 1 ? ` · ×${n}` : ''}</div>`;
    b.querySelector('.nm')!.textContent = d.name;
    b.onclick = () => { pick(d.i === pickId ? -1 : d.i); };
    box.append(b);
  }
  box.scrollLeft = 0;
}
function pick(i: number) {
  pickId = i;
  for (const el of Array.from($('cards').children)) el.classList.toggle('on', Number((el as HTMLElement).dataset.i) === i);
  const d = UNITS[i], g = session?.game;
  $('info').innerHTML = d && g ? `<b></b> · ${squadSize(g.set, d)} for ${d.cost} gold · ${d.hp} health each · ${quirks(d)}` : session?.me === -1 ? 'You are watching this battle. You can play in the next one.' : 'Pick a unit, then click the field to drop it. Hold and drag to drop a line of them.';
  if (d && g) $('info').querySelector('b')!.textContent = d.name;
  if (i < 0) marker.visible = false;
}
let toastT = 0;
function toast(msg: string) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('show'), 1400); }

function trySpawn(x: number, z: number): boolean {
  const s = session, g = s?.game;
  if (!s || !g || pickId < 0 || s.me < 0) return false;
  const why = spawnBlock(g, s.me, pickId, x, z);
  if (why) { if (performance.now() - lastBlock > 500) { lastBlock = performance.now(); toast(why); blip('no'); } return false; }
  s.send({ k: 's', p: s.me, d: pickId, x, z });
  return true;
}
/** How far apart to drop squads when painting a line of them. */
function footprint(d: UnitDef, g: Game) { return Math.max(2.5, Math.ceil(Math.sqrt(squadSize(g.set, d))) * (d.r * 2 + 0.25) + 0.8); }

const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
interface Ptr { x: number; y: number; x0: number; y0: number; button: number; touch: boolean; moved: boolean; paint: boolean; lx: number; lz: number }
const ptrs = new Map<number, Ptr>();
let pinch = 0, pinchAng = 0, hover: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!session?.game) return;
  canvas.setPointerCapture(e.pointerId);
  const p: Ptr = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, button: e.button, touch: e.pointerType === 'touch', moved: false, paint: false, lx: 0, lz: 0 };
  ptrs.set(e.pointerId, p);
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); pinchAng = Math.atan2(b.y - a.y, b.x - a.x); for (const q of ptrs.values()) q.moved = true; return; }
  if (!p.touch && e.button === 0 && pickId >= 0) {
    const at = groundAt(e.clientX, e.clientY);
    p.paint = true;
    if (at) { trySpawn(at.x, at.z); p.lx = at.x; p.lz = at.z; }
  }
});
canvas.addEventListener('pointermove', (e) => {
  hover = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY };
  const p = ptrs.get(e.pointerId), g = session?.game;
  if (!p || !g) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (Math.hypot(p.x - p.x0, p.y - p.y0) > 8) p.moved = true;
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    if (pinch > 0) { cam.tdist = Math.max(25, Math.min(420, cam.tdist * (pinch / d))); cam.tyaw -= ang - pinchAng; }
    pinch = d; pinchAng = ang;
    return;
  }
  if (p.paint) {
    const at = groundAt(e.clientX, e.clientY), d = UNITS[pickId];
    if (at && d && Math.hypot(at.x - p.lx, at.z - p.lz) >= footprint(d, g)) { if (trySpawn(at.x, at.z)) { p.lx = at.x; p.lz = at.z; } }
    return;
  }
  if (p.moved) { const k = cam.dist / innerHeight * 1.1; panBy(-dx * k, -dy * k / Math.sin(cam.pitch)); }
});
const lift = (e: PointerEvent) => {
  const p = ptrs.get(e.pointerId);
  ptrs.delete(e.pointerId);
  pinch = 0;
  if (p && p.touch && !p.moved && e.type === 'pointerup') { const at = groundAt(e.clientX, e.clientY); if (at) trySpawn(at.x, at.z); }
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.tdist = Math.max(25, Math.min(420, cam.tdist * (e.deltaY > 0 ? 1.12 : 0.89))); }, { passive: false });

const keys = new Set<string>();
addEventListener('keydown', (e) => {
  if (!session?.game || e.target instanceof HTMLInputElement) return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === 'q') cam.tyaw += Math.PI / 4;
  else if (k === 'e') cam.tyaw -= Math.PI / 4;
  else if (k === 'escape') pick(-1);
  else if (k === ' ') { e.preventDefault(); if (session.isHost) session.send({ k: 'f' }); }
  else if (k >= '1' && k <= '9') { const el = $('cards').children[Number(k) - 1] as HTMLElement | undefined; if (el) pick(Number(el.dataset.i)); }
  else if (k === 'tab') { e.preventDefault(); cat = CATS[(CATS.indexOf(cat) + (e.shiftKey ? CATS.length - 1 : 1)) % CATS.length]; find.value = ''; drawTabs(); drawCards(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

$('freeze').onclick = () => session?.send({ k: 'f' });
$('clear').onclick = () => session?.send({ k: 'c' });
$('end').onclick = () => session?.end();
$('again').onclick = () => session?.end();
$('quit').onclick = () => toMenu();

function startBattle() {
  const s = session!, g = s.game!;
  show('battle');
  const myTeam = s.me >= 0 ? g.players[s.me].team : -1;
  buildGround(g, myTeam);
  for (const b of batches.values()) { b.n = 0; b.im.count = 0; }
  views.clear(); corpseN = 0; corpses.count = 0; events.length = 0;
  const a = myTeam >= 0 ? anchor(g, myTeam) : { x: 0, z: 0 };
  cam.x = a.x * 0.55; cam.z = a.z * 0.55;
  cam.tyaw = cam.yaw = myTeam === 0 ? -Math.PI / 2 : myTeam === 1 ? Math.PI / 2 : myTeam === 2 ? Math.PI : 0;
  cam.tdist = cam.dist = Math.min(260, g.h * 1.05);
  for (const id of ['freeze', 'clear', 'end']) $(id).hidden = !s.isHost;
  $('banner').hidden = true;
  $('tray').style.opacity = s.me < 0 ? '0.6' : '1';
  pickId = -1;
  drawTabs(); drawCards(); pick(-1);
  blip('go');
}

let hudT = 0;
function drawHud(g: Game) {
  const s = session!;
  const me = s.me >= 0 ? g.players[s.me] : null;
  $('gold').innerHTML = me ? (g.set.free ? '∞ <small>free</small>' : `${Math.floor(me.gold)} <small>+${g.set.income}/s · ${me.units}/${g.set.cap} units</small>`) : 'Watching';
  const sides = $('sides');
  sides.textContent = '';
  for (const t of g.teams) {
    const base = g.units.find((u) => u.d === BASE.i && u.t === t);
    let n = 0;
    for (const p of g.players) if (p.team === t) n += p.units;
    const el = document.createElement('div');
    el.className = 'chip side' + (g.set.baseHp > 0 && !base ? ' out' : '');
    const col = '#' + TEAMS[t].color.toString(16).padStart(6, '0');
    el.innerHTML = `<b style="color:${col}">${TEAMS[t].name}</b> ${n} units${g.set.baseHp > 0 ? `<div class="bar"><i style="width:${base ? Math.round((base.hp / base.max) * 100) : 0}%;background:${col}"></i></div>` : ''}`;
    el.title = g.players.filter((p) => p.team === t).map((p) => `${p.name}: ${p.kills} kills`).join('\n');
    sides.append(el);
  }
  $('freeze').textContent = g.frozen ? 'Go!' : 'Freeze';
  $('freeze').classList.toggle('on', g.frozen);
  if (me) for (const el of Array.from($('cards').children)) el.classList.toggle('poor', !g.set.free && UNITS[Number((el as HTMLElement).dataset.i)].cost > me.gold);
  if (g.over >= 0 && $('banner').hidden) {
    $('banner').hidden = false;
    $('bannerTitle').textContent = `${TEAMS[g.over].name} wins`;
    $('bannerTitle').style.color = '#' + TEAMS[g.over].color.toString(16).padStart(6, '0');
    $('bannerText').textContent = g.players.slice().sort((a, b) => b.kills - a.kills).slice(0, 3).map((p) => `${p.name} ${p.kills} kills`).join(' · ');
    $('again').hidden = !s.isHost;
    blip('base');
  }
  if (g.frozen && g.tick < 5 && !toastT) toast(s.isHost ? 'Frozen: set up your armies, then press Go!' : 'Frozen: set up your army. The host says go.');
}

// ---------------------------------------------------------------- drawing a frame

function draw(g: Game, dt: number, now: number) {
  frame++;
  for (const b of batches.values()) b.n = 0;
  let bars = 0;
  const k = 1 - Math.exp(-dt * 16), camQ = camera.quaternion;
  for (const u of g.units) {
    const d = UNITS[u.d];
    let v = views.get(u.id);
    if (!v) { v = { x: u.x, z: u.z, yaw: Math.atan2(u.fx, u.fz), seen: frame }; views.set(u.id, v); }
    const mx = u.x - v.x, mz = u.z - v.z, moving = mx * mx + mz * mz > 0.0004;
    v.x += mx * k; v.z += mz * k; v.seen = frame;
    let da = Math.atan2(u.fx, u.fz) - v.yaw;
    da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
    v.yaw += da * Math.min(1, dt * 10);
    const b = batchFor(d);
    const s = d.look.s ?? 1;
    const y = d.fly ? FLY_H + Math.sin(now * 2 + u.id) * 0.35 : moving && d.speed > 0 && d.look.b !== 'cart' && d.look.b !== 'tank' ? Math.abs(Math.sin(now * (6 + d.speed) + u.id)) * 0.14 * Math.min(2, s) : 0;
    dummy.position.set(v.x, y, v.z);
    dummy.rotation.set(0, v.yaw, u.hit > 0.08 && d.speed > 0 ? 0.12 : 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    b.im.setMatrixAt(b.n, dummy.matrix);
    b.im.setColorAt(b.n, u.burn > 0 ? tmpC.copy(teamCol[u.t]).lerp(tmpC2.setHex(0xff7a1a), 0.5) : u.slow > 0 ? tmpC.copy(teamCol[u.t]).lerp(tmpC2.setHex(0xaee6ff), 0.5) : teamCol[u.t]);
    b.n++;
    if ((u.max >= 900 || u.d === BASE.i) && u.hp < u.max && bars < 400) {
      const w = Math.min(7, 1.2 + d.r * 1.6), top = u.d === BASE.i ? 12 : 2.3 * s + (d.fly ? FLY_H : 0) + 0.8;
      dummy.position.set(v.x, top, v.z); dummy.quaternion.copy(camQ); dummy.scale.set(w, 1, 1); dummy.translateX(-w / 2); dummy.updateMatrix();
      barBack.setMatrixAt(bars, dummy.matrix);
      dummy.scale.set(w * Math.max(0.001, u.hp / u.max), 1, 1); dummy.updateMatrix();
      barFill.setMatrixAt(bars, dummy.matrix); barFill.setColorAt(bars, teamCol[u.t]);
      bars++;
    }
  }
  for (const b of batches.values()) { b.im.count = b.n; b.im.instanceMatrix.needsUpdate = true; if (b.im.instanceColor) b.im.instanceColor.needsUpdate = true; }
  barBack.count = barFill.count = bars; barBack.instanceMatrix.needsUpdate = barFill.instanceMatrix.needsUpdate = true;
  if (barFill.instanceColor) barFill.instanceColor.needsUpdate = true;
  if (frame % 240 === 0) for (const [id, v] of views) if (v.seen !== frame) views.delete(id);

  let dn = 0, on = 0;
  for (const s of g.shots) {
    const q = Math.min(1, s.t / s.dur), dist = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const heal = !!UNITS[s.d].heal, lob = s.k === 'arrow' || s.k === 'rock' || s.k === 'bomb' ? dist * 0.14 : 0;
    const at = (f: number, out: THREE.Vector3) => out.set(s.x0 + (s.x1 - s.x0) * f, s.y0 + (s.y1 - s.y0) * f + Math.sin(f * Math.PI) * lob, s.z0 + (s.z1 - s.z0) * f);
    at(q, dummy.position);
    dummy.rotation.set(0, 0, 0);
    if (DARTS.includes(s.k)) {
      if (dn >= 3000) continue;
      at(Math.min(1, q + 0.04), tmpV); dummy.lookAt(tmpV);
      dummy.scale.set(s.k === 'laser' ? 1.6 : 1, s.k === 'laser' ? 1.6 : 1, s.k === 'laser' ? Math.max(2, dist * 0.5) : s.k === 'bullet' ? 1.6 : 1);
      dummy.updateMatrix(); darts.setMatrixAt(dn, dummy.matrix); darts.setColorAt(dn, tmpC.setHex(SHOT_COL[s.k])); dn++;
    } else {
      if (on >= 2000) continue;
      dummy.scale.setScalar(s.k === 'bomb' || s.k === 'rock' ? 1 + (UNITS[s.d].splash ?? 0) * 0.12 : 1);
      dummy.updateMatrix(); orbs.setMatrixAt(on, dummy.matrix); orbs.setColorAt(on, tmpC.setHex(heal ? 0x7dff9a : SHOT_COL[s.k])); on++;
    }
  }
  darts.count = dn; orbs.count = on;
  for (const m of [darts, orbs]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }

  for (const e of events) {
    if (e.k === 'die' || e.k === 'base') {
      const d = UNITS[e.d!], i = corpseN++ % MAX_CORPSES;
      if (!e.fly && e.k === 'die') {
        dummy.position.set(e.x, 0, e.z); dummy.rotation.set(0, (corpseN * 2.4) % 6.28, 0); dummy.scale.setScalar(Math.max(0.5, d.r * 2)); dummy.updateMatrix();
        corpses.setMatrixAt(i, dummy.matrix); corpses.setColorAt(i, tmpC.copy(teamCol[e.t!]).multiplyScalar(0.45));
        corpses.count = Math.min(MAX_CORPSES, corpseN); corpses.instanceMatrix.needsUpdate = true; corpses.instanceColor!.needsUpdate = true;
      }
      if (e.k === 'base') { blast(e.x, 4, e.z, 14, 0xffc04a); blip('base'); } else blip('die');
    } else if (e.k === 'boom') { blast(e.x, e.fly ? FLY_H : 0.5, e.z, e.r ?? 3, UNITS[e.d!].shot === 'frost' ? 0xbfeaff : UNITS[e.d!].shot === 'magic' ? 0xc89aff : 0xffb04a); if ((e.r ?? 0) > 2.5) blip('boom'); }
    else if (e.k === 'shot') blip('shot');
    else if (e.k === 'spawn' && e.t === (session!.me >= 0 ? g.players[session!.me].team : -1)) blip('spawn');
  }
  events.length = 0;
  for (const b of blasts) if (b.t < 1) {
    b.t += dt * 2.6;
    b.m.scale.setScalar(b.r * (0.3 + 0.7 * Math.min(1, b.t)));
    (b.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.75 * (1 - b.t));
    if (b.t >= 1) b.m.visible = false;
  }

  // the marker under the cursor
  const d = UNITS[pickId];
  if (d && hover && session!.me >= 0) {
    const at = groundAt(hover.x, hover.y);
    if (at) {
      marker.visible = true;
      marker.position.set(at.x, 0.12, at.z);
      marker.scale.setScalar(footprint(d, g) / 2);
      (marker.material as THREE.MeshBasicMaterial).color.setHex(spawnBlock(g, session!.me, pickId, at.x, at.z) ? 0xff5a4a : 0xffffff);
    }
  } else marker.visible = false;
}
const tmpC2 = new THREE.Color();

let last = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const s = session, g = s?.game;
  if (s && g) {
    const pan = cam.dist * dt * 0.9;
    if (keys.has('w') || keys.has('arrowup')) panBy(0, -pan);
    if (keys.has('s') || keys.has('arrowdown')) panBy(0, pan);
    if (keys.has('a') || keys.has('arrowleft')) panBy(-pan, 0);
    if (keys.has('d') || keys.has('arrowright')) panBy(pan, 0);
    s.update(dt);
    if (s.game) {
      draw(s.game, dt, now / 1000);
      if (now - hudT > 200) { hudT = now; drawHud(s.game); }
    }
  }
  placeCamera(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
// A hidden tab gets no frames and its timers are slowed to a crawl, which would stall the host's turns
// for everyone. A worker's timer keeps its pace, so it drives the battle whenever frames stop coming.
try {
  const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
  ticker.onmessage = () => {
    const now = performance.now();
    if (now - last < 150 || !session?.game) return;
    session.update(Math.min(0.25, (now - last) / 1000));
    last = now; events.length = 0;
  };
} catch { /* no workers: the battle just pauses while the tab is hidden */ }

// ---------------------------------------------------------------- gallery (for making models): /brawlbox/?gallery=<theme|all>[&team=1][&only=id,id]
// Every unit of a theme stood on a grid with its name, at true size. Drag to pan, wheel to zoom, Q/E to turn.
function gallery(which: string) {
  const q = new URLSearchParams(location.search), teamI = Number(q.get('team') ?? 0) % 4, only = q.get('only')?.split(',');
  const slug = (c: string) => (c === 'Far Future' ? 'future' : c.toLowerCase());
  const list = UNITS.filter((u) => u.id !== 'base' && (which === 'all' || slug(u.cat) === which) && (!only || only.includes(u.id)));
  for (const id of ['menu', 'lobby', 'hud', 'home']) $(id).hidden = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x7fa653 }));
  scene.add(floor);
  const labels: { el: HTMLElement; x: number; y: number; z: number }[] = [];
  let x = 0, z = 0, rowDeep = 0;
  const ROW = 64;
  for (const d of [UNITS.find((u) => u.id === 'swordsman')!, ...list]) {
    const size = Math.max(8, d.r * 4 + 5);
    if (x + size > ROW) { x = 0; z += rowDeep + 3; rowDeep = 0; }
    const n = d.n > 1 ? 3 : 1, im = new THREE.InstancedMesh(unitGeo(d), unitMat, n);
    for (let i = 0; i < n; i++) {
      dummy.position.set(x + size / 2 + (i === 0 ? 0 : (i === 1 ? -1 : 1) * (d.r * 2 + 0.25)), d.fly ? FLY_H : 0, z + (i === 0 ? 0 : -(d.r * 2 + 0.25)));
      dummy.rotation.set(0, i === 0 ? 0.5 : 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, teamCol[teamI]);
    }
    im.frustumCulled = false;
    scene.add(im);
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;z-index:3;transform:translate(-50%,0);font:11px/1.2 system-ui;color:#fff;text-shadow:0 1px 2px #000;text-align:center;pointer-events:none;white-space:nowrap';
    el.textContent = d === list[0] || list.includes(d) ? `${d.name} (${d.id}) r${d.r}${d.fly ? ' flies' : ''}` : 'a 1.9 m man, for scale';
    document.body.append(el);
    labels.push({ el, x: x + size / 2, y: 0, z: z + d.r + 1.2 });
    x += size; rowDeep = Math.max(rowDeep, size);
  }
  cam.x = ROW / 2; cam.z = z / 2; cam.tdist = cam.dist = Number(q.get('dist') ?? 60 + z * 0.9); cam.tyaw = cam.yaw = Math.PI; cam.pitch = Number(q.get('pitch') ?? 0.7);
  if (q.get('x')) cam.x = Number(q.get('x'));
  if (q.get('z')) cam.z = Number(q.get('z'));
  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('pointermove', (e) => { if (!drag) return; const k = cam.dist / innerHeight * 1.1; panBy(-(e.clientX - drag.x) * k, -(e.clientY - drag.y) * k / Math.sin(cam.pitch)); drag = { x: e.clientX, y: e.clientY }; });
  addEventListener('keydown', (e) => { if (e.key === 'q') cam.tyaw += Math.PI / 4; else if (e.key === 'e') cam.tyaw -= Math.PI / 4; });
  const place = () => {
    for (const l of labels) { tmpV.set(l.x, l.y, l.z).project(camera); l.el.style.left = `${(tmpV.x + 1) / 2 * innerWidth}px`; l.el.style.top = `${(1 - tmpV.y) / 2 * innerHeight}px`; l.el.style.display = tmpV.z < 1 ? '' : 'none'; }
    requestAnimationFrame(place);
  };
  place();
  (window as unknown as Record<string, unknown>).__gallery = { cam, count: list.length };
}

show('menu');
const galleryOf = new URLSearchParams(location.search).get('gallery');
if (galleryOf) gallery(galleryOf);
(window as unknown as Record<string, unknown>).__brawl = {
  get s() { return session; }, cam, UNITS, DEFAULTS, pick,
  spawn: (id: string, x: number, z: number) => session?.send({ k: 's', p: session.me, d: UNITS.find((u) => u.id === id)!.i, x, z }),
};

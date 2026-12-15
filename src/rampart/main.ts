// Rampart: the page. Drawing, input and the side panels; the rules are in sim.ts.
import {
  BARRACKS, BASE_Y, DEF, EQUIP, FOE, KEEP, SEC_CAP, SEC_KIND, SEC_N, SEC_NAME, SEC_W, W, H, WALK_Y, WALL_BACK, WALL_FRONT, YARD_Y,
  breached, buy, gateCost, gateOpen, hire, keepCost, newGame, onWall, posted, repair, repairCost, repairGate, repairKeep, room, secAt, secX, send, startWave, tick,
  type DefKind, type Defender, type Equip, type Foe, type Game,
} from './sim';

const $ = (id: string) => document.getElementById(id)!;
const host = $('game');
const cv = document.createElement('canvas');
host.append(cv);
const ctx = cv.getContext('2d')!;

// ---------------------------------------------------------------- saved best

const SAVE_KEY = 'rampart';
const save: { best: number; muted: boolean } = (() => {
  try { return { best: 0, muted: false, ...JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') }; } catch { return { best: 0, muted: false }; }
})();
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

// ---------------------------------------------------------------- view

let vw = 0, vh = 0, scale = 1, ox = 0, oy = 0, panX = 0;
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  vw = innerWidth; vh = innerHeight;
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // the whole map if it fits; on a narrow phone, the full height and a sideways scroll
  const top = 50, bottom = 66;
  const fit = Math.min(vw / W, (vh - top - bottom) / (H - 60));
  scale = Math.max(fit, Math.min((vh - top - bottom) / (H - 60), (vw / W) * 1.6));
  oy = top - 40 * scale;
  clampPan();
}
function clampPan() {
  const span = W * scale - vw;
  if (span <= 0) { panX = 0; ox = (vw - W * scale) / 2; return; }
  panX = Math.max(0, Math.min(span, panX));
  ox = -panX;
}
addEventListener('resize', resize);
resize();
const toWorld = (px: number, py: number) => ({ x: (px - ox) / scale, y: (py - oy) / scale });

// ---------------------------------------------------------------- state

let g: Game = newGame();
let speed = 1, paused = false;
let selSec = -1; // the section whose panel is open
const picked = new Set<number>(); // defender ids
let flash: { text: string; x: number; y: number; t: number } | null = null;
let started = false;

// ---------------------------------------------------------------- sound: a few synthesised blips

let ac: AudioContext | null = null;
const lastPlayed: Record<string, number> = {};
function blip(kind: string) {
  if (save.muted) return;
  if (!ac) { try { ac = new AudioContext(); } catch { return; } }
  const now = ac.currentTime;
  if ((lastPlayed[kind] ?? -1) > now - 0.06) return;
  lastPlayed[kind] = now;
  const out = ac.createGain();
  out.connect(ac.destination);
  const tone = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = 0) => {
    const o = ac!.createOscillator(), v = ac!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, now + at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + at + dur);
    v.gain.setValueAtTime(vol, now + at); v.gain.exponentialRampToValueAtTime(0.001, now + at + dur);
    o.connect(v); v.connect(out); o.start(now + at); o.stop(now + at + dur + 0.02);
  };
  const noise = (dur: number, vol: number, freq: number, q = 1) => {
    const len = Math.floor(ac!.sampleRate * dur), buf = ac!.createBuffer(1, len, ac!.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac!.createBufferSource(), f = ac!.createBiquadFilter(), v = ac!.createGain();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; v.gain.value = vol;
    src.buffer = buf; src.connect(f); f.connect(v); v.connect(out); src.start(now);
  };
  switch (kind) {
    case 'bow': noise(0.07, 0.08, 2400, 3); break;
    case 'clash': tone('square', 900 + Math.random() * 300, 500, 0.05, 0.03); break;
    case 'die': tone('triangle', 260, 120, 0.12, 0.05); break;
    case 'ouch': tone('sawtooth', 300, 140, 0.18, 0.05); break;
    case 'oil': noise(0.7, 0.2, 900, 0.6); break;
    case 'ballista': tone('triangle', 140, 60, 0.18, 0.18); noise(0.12, 0.12, 1200, 2); break;
    case 'throw': tone('sine', 90, 50, 0.3, 0.12); break;
    case 'collapse': case 'crash': noise(0.9, 0.35, 180, 0.5); tone('sine', 70, 30, 0.6, 0.2); break;
    case 'ram': tone('sine', 80, 40, 0.25, 0.3); noise(0.15, 0.15, 300, 1); break;
    case 'gateDown': noise(1.2, 0.4, 200, 0.4); break;
    case 'ladder': noise(0.4, 0.2, 500, 0.8); break;
    case 'ladderUp': tone('square', 200, 220, 0.08, 0.04); break;
    case 'horn': tone('sawtooth', 147, 147, 1.4, 0.06); tone('sawtooth', 110, 110, 1.4, 0.05); break;
    case 'won': [392, 494, 587].forEach((f, i) => tone('triangle', f, f, 0.35, 0.08, i * 0.14)); break;
    case 'lost': [294, 247, 196].forEach((f, i) => tone('triangle', f, f * 0.98, 0.5, 0.08, i * 0.22)); break;
    case 'coin': tone('square', 1200, 1600, 0.07, 0.03); break;
    case 'build': noise(0.15, 0.12, 700, 1); break;
    case 'keepHit': tone('sine', 110, 60, 0.2, 0.12); break;
    case 'onWall': tone('square', 420, 380, 0.07, 0.025); break;
    case 'dock': noise(0.5, 0.2, 260, 0.6); break;
  }
}

// ---------------------------------------------------------------- input

let down: { x: number; y: number; px: number; moved: boolean } | null = null;
host.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, px: panX, moved: false }; });
host.addEventListener('pointermove', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x;
  if (Math.abs(dx) > 8 || Math.abs(e.clientY - down.y) > 8) down.moved = true;
  if (down.moved && W * scale > vw) { panX = down.px - dx; clampPan(); }
});
host.addEventListener('pointerup', (e) => {
  const d = down; down = null;
  if (!d || d.moved) return;
  click(e.clientX, e.clientY);
});

function defAt(x: number, y: number): Defender | null {
  const reach = Math.max(13, 20 / scale);
  let best: Defender | null = null, bd = reach;
  for (const d of g.defs) { const dd = Math.hypot(d.x - x, d.y - y); if (dd < bd) { bd = dd; best = d; } }
  return best;
}
function sectionAt(x: number, y: number) {
  if (x < 0 || x > W || y < BASE_Y - 10 || y > WALL_BACK + 22) return -1;
  return secAt(x);
}

function click(px: number, py: number) {
  if (!started || g.phase === 'lost') return;
  const { x, y } = toWorld(px, py);
  const d = defAt(x, y);
  if (d) {
    if (picked.has(d.id)) picked.delete(d.id); else picked.add(d.id);
    return;
  }
  const s = sectionAt(x, y);
  if (picked.size) {
    if (s >= 0) moveTo(s, x, y);
    else if (y > WALL_BACK + 22) moveTo(-1, x, y);
    else picked.clear();
    return;
  }
  if (s >= 0) { selSec = selSec === s ? -1 : s; panel(); return; }
  selSec = -1; panel();
}

function moveTo(s: number, x: number, y: number) {
  let sent = 0, full = false;
  for (const id of picked) {
    const d = g.defs.find((q) => q.id === id);
    if (!d) continue;
    if (send(g, d, s)) sent++; else full = true;
  }
  picked.clear();
  if (full) say(s >= 0 && breached(g, s) ? 'Nothing left to stand on' : sent ? 'Only room for ' + sent : 'No room there', x, y);
}
function say(text: string, x: number, y: number) { flash = { text, x, y, t: 1.4 }; }

addEventListener('keydown', (e) => {
  if (!started) { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); begin(); } return; }
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '7') {
    const s = +k - 1;
    if (picked.size) moveTo(s, secX(s), WALK_Y); else { selSec = selSec === s ? -1 : s; panel(); }
  } else if (k === 'a') doHire('archer');
  else if (k === 's') doHire('spear');
  else if (k === 'e') doHire('engineer');
  else if (k === 'f') cycleSpeed();
  else if (k === 'p') togglePause();
  else if (k === 'm') toggleMute();
  else if (e.code === 'Space') { e.preventDefault(); if (g.phase === 'build') go(); else togglePause(); }
  else if (e.code === 'Escape') { picked.clear(); selSec = -1; panel(); }
});

// ---------------------------------------------------------------- buttons and panels

function doHire(k: DefKind) {
  const d = hire(g, k, selSec);
  if (!d) { say('Not enough gold', BARRACKS.x, BARRACKS.y - 30); return; }
  panel();
}
document.querySelectorAll<HTMLButtonElement>('.hire').forEach((b) => { b.onclick = () => doHire(b.dataset.k as DefKind); });
const goBtn = $('go') as HTMLButtonElement;
function go() { if (g.phase === 'build') { startWave(g); selSec = -1; panel(); } }
goBtn.onclick = go;
function cycleSpeed() { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; $('speed').textContent = speed + '×'; }
$('speed').onclick = cycleSpeed;
function togglePause() { paused = !paused; $('pause').textContent = paused ? '▶' : '❚❚'; }
$('pause').onclick = togglePause;
function toggleMute() { save.muted = !save.muted; store(); $('mute').style.opacity = save.muted ? '0.4' : '1'; }
$('mute').onclick = toggleMute;
$('mute').style.opacity = save.muted ? '0.4' : '1';

const panelEl = $('panel');
let panelKey = '';
function panel() {
  if (selSec < 0) { panelEl.classList.remove('on'); panelKey = ''; return; }
  const s = selSec, sec = g.secs[s], kind = SEC_KIND[s], build = g.phase === 'build';
  const crew = posted(g, s);
  const key = [s, Math.round(sec.hp), sec.equip, crew.length, g.gold, g.phase, Math.round(g.gate), Math.round(g.keep)].join('|');
  if (key === panelKey) return;
  panelKey = key;
  let h = `<h2>${SEC_NAME[s]}<small>${crew.length} of ${SEC_CAP[kind]} posted</small></h2>`;
  h += `<div class="hp"><b style="width:${(sec.hp / sec.max) * 100}%"></b></div>`;
  if (s === 3) h += `<div class="hp gate"><b style="width:${(g.gate / g.gateMax) * 100}%"></b></div>`;
  const btns: string[] = [];
  if (crew.length) btns.push(`<button data-a="all">Pick all ${crew.length}</button>`);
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
      if (a === 'all') for (const d of posted(g, s)) picked.add(d.id);
      else if (a === 'repair') repair(g, s);
      else if (a === 'gate') repairGate(g);
      else if (a === 'keep') repairKeep(g);
      else if (a.startsWith('eq:')) buy(g, s, a.slice(3) as Equip);
      panelKey = '';
      panel();
    };
  });
}

function hud() {
  $('wave').textContent = g.phase === 'build' ? (g.wave ? `Wave ${g.wave} held` : 'Ready') : `Wave ${g.wave}`;
  $('gold').textContent = String(Math.floor(g.gold));
  ($('keep').querySelector('b') as HTMLElement).style.width = (g.keep / g.keepMax) * 100 + '%';
  goBtn.disabled = g.phase !== 'build';
  goBtn.textContent = `Sound the horn · wave ${g.wave + 1}`;
  document.querySelectorAll<HTMLButtonElement>('.hire').forEach((b) => { b.disabled = g.gold < DEF[b.dataset.k as DefKind].cost; });
  const tip = $('tip');
  tip.textContent = picked.size
    ? `${picked.size} picked: tap a stretch of wall, or the courtyard to stand them down.`
    : g.phase === 'build' && !g.wave ? 'Tap a defender, then a stretch of wall to send them there. Tap the wall itself to build.'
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

// ---------------------------------------------------------------- drawing

const C = {
  grass: '#6b7a43', grass2: '#5e6c3a', road: '#8e7752', stone: '#b4aa96', stoneDark: '#8c826f', stoneDeep: '#5f574b', merlon: '#cfc6b2',
  yard: '#7a705f', yard2: '#6e6454', wood: '#7a5634', woodDark: '#4f3620', ours: '#6f9be0', oursDark: '#2f4f86',
  archer: '#5d9a52', spear: '#6f9be0', engineer: '#de8f3c', foe: '#b8432c', foeDark: '#6e2618', skin: '#e3bf98', gold: '#e8b04a',
};

// a fixed scatter of tufts and stones so the field has texture
const tufts = Array.from({ length: 260 }, (_, i) => ({ x: ((i * 7919) % 997) / 997 * W, y: ((i * 104729) % 991) / 991 * (BASE_Y - 20), r: 2 + (i % 4) }));
const flags = Array.from({ length: 60 }, (_, i) => ({ x: ((i * 6151) % 983) / 983 * W, y: YARD_Y + 20 + ((i * 3571) % 977) / 977 * (H - YARD_Y - 30) }));

function px(v: number) { return v; }

function draw(dt: number) {
  ctx.save();
  ctx.fillStyle = '#2a2622';
  ctx.fillRect(0, 0, vw, vh);
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // field
  ctx.fillStyle = C.grass; ctx.fillRect(-2000, -2000, W + 4000, BASE_Y + 2010);
  ctx.fillStyle = C.grass2;
  for (const t of tufts) { ctx.beginPath(); ctx.ellipse(t.x, t.y, t.r * 2.2, t.r, 0, 0, Math.PI * 2); ctx.fill(); }
  // the road to the gate
  ctx.fillStyle = C.road;
  ctx.beginPath(); ctx.moveTo(secX(3) - 70, -80); ctx.quadraticCurveTo(secX(3) - 120, 200, secX(3) - 40, BASE_Y + 6); ctx.lineTo(secX(3) + 40, BASE_Y + 6); ctx.quadraticCurveTo(secX(3) - 40, 200, secX(3) + 10, -80); ctx.fill();

  // courtyard
  ctx.fillStyle = C.yard; ctx.fillRect(-2000, WALL_BACK, W + 4000, H - WALL_BACK + 2000);
  // the curtain wall runs on past the map's edge either way
  ctx.fillStyle = C.stoneDeep; ctx.fillRect(-2000, BASE_Y + 6, 2000, WALL_BACK - BASE_Y - 6); ctx.fillRect(W, BASE_Y + 6, 2000, WALL_BACK - BASE_Y - 6);
  ctx.fillStyle = C.stoneDark; ctx.fillRect(-2000, WALL_FRONT, 2000, WALL_BACK - WALL_FRONT); ctx.fillRect(W, WALL_FRONT, 2000, WALL_BACK - WALL_FRONT);
  ctx.strokeStyle = C.yard2; ctx.lineWidth = 1;
  for (const f of flags) ctx.strokeRect(f.x, f.y, 22, 12);
  // barracks
  ctx.fillStyle = C.woodDark; ctx.fillRect(BARRACKS.x - 70, BARRACKS.y + 26, 140, 40);
  ctx.fillStyle = '#9b4a32'; ctx.beginPath(); ctx.moveTo(BARRACKS.x - 78, BARRACKS.y + 30); ctx.lineTo(BARRACKS.x, BARRACKS.y + 4); ctx.lineTo(BARRACKS.x + 78, BARRACKS.y + 30); ctx.fill();
  // the keep
  const kp = g.keep / g.keepMax;
  ctx.fillStyle = C.stoneDeep; ctx.fillRect(KEEP.x - KEEP.r - 4, KEEP.y - KEEP.r + 6, KEEP.r * 2 + 8, KEEP.r * 2);
  ctx.fillStyle = C.stoneDark; ctx.fillRect(KEEP.x - KEEP.r, KEEP.y - KEEP.r, KEEP.r * 2, KEEP.r * 2);
  ctx.fillStyle = C.stone; ctx.fillRect(KEEP.x - KEEP.r + 8, KEEP.y - KEEP.r + 8, KEEP.r * 2 - 16, KEEP.r * 2 - 16);
  for (let i = 0; i < 8; i++) { ctx.fillStyle = C.merlon; ctx.fillRect(KEEP.x - KEEP.r + 4 + i * 13.3, KEEP.y - KEEP.r - 3, 8, 7); }
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.moveTo(KEEP.x, KEEP.y - 30); ctx.lineTo(KEEP.x, KEEP.y - 62); ctx.lineTo(KEEP.x + 22, KEEP.y - 55); ctx.lineTo(KEEP.x, KEEP.y - 48); ctx.fill();
  ctx.strokeStyle = '#3b332b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(KEEP.x, KEEP.y - 28); ctx.lineTo(KEEP.x, KEEP.y - 64); ctx.stroke();
  if (kp < 0.7) { ctx.fillStyle = 'rgba(40,30,25,0.5)'; for (let i = 0; i < Math.round((1 - kp) * 8); i++) ctx.fillRect(KEEP.x - 40 + ((i * 37) % 70), KEEP.y - 30 + ((i * 23) % 50), 10, 6); }

  // field-side attackers and engines (under the wall)
  const field = g.foes.filter((f) => f.state !== 'wall' && f.state !== 'yard' && f.y < WALL_FRONT);
  field.sort((a, b) => a.y - b.y);
  for (const f of field) if (f.kind !== 'siege') drawFoe(f);

  drawWall();

  for (const l of g.ladders) drawLadder(l.x, l.push);
  for (const f of field) if (f.kind === 'siege') drawFoe(f);
  for (const f of g.foes) if (f.state === 'climb') drawFoe(f);

  // people on the wall and in the yard
  for (const f of g.foes) if (f.state === 'wall' || f.state === 'yard' || (f.state === 'through' && f.y >= WALL_FRONT)) drawFoe(f);
  for (const d of g.defs) drawDef(d);

  // shots
  for (const s of g.shots) {
    const k = s.t / s.dur, x = s.x0 + (s.x1 - s.x0) * k, y = s.y0 + (s.y1 - s.y0) * k;
    const a = Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
    if (s.kind === 'stone') {
      const lift = Math.sin(k * Math.PI) * 90;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7d756a'; ctx.beginPath(); ctx.arc(x, y - lift, 6, 0, Math.PI * 2); ctx.fill();
    } else {
      const len = s.kind === 'bolt' ? 22 : 9;
      ctx.strokeStyle = s.kind === 'bolt' ? '#3b2a1a' : s.kind === 'fire' ? '#ffb347' : s.kind === 'foeArrow' ? '#5a2b1d' : '#f1e6cc';
      ctx.lineWidth = s.kind === 'bolt' ? 3 : 1.4;
      ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * len, y - Math.sin(a) * len); ctx.lineTo(x, y); ctx.stroke();
    }
  }

  // effects
  for (const f of g.fx) {
    const k = f.t / f.dur;
    if (f.kind === 'oil') {
      ctx.fillStyle = `rgba(60,40,20,${0.7 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(f.x, f.y, 50 + k * 30, 14 + k * 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,190,90,${0.6 * (1 - k)})`; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(f.x - 45 + i * 15, f.y - k * 30 - (i % 3) * 6, 4 * (1 - k) + 1, 0, Math.PI * 2); ctx.fill(); }
    } else if (f.kind === 'dust' || f.kind === 'smash') {
      const big = f.kind === 'smash' ? 2.4 : 1;
      ctx.fillStyle = `rgba(200,190,170,${0.55 * (1 - k)})`;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(f.x + Math.cos(i * 1.3) * k * 18 * big, f.y + Math.sin(i * 1.9) * k * 10 * big - k * 8, (5 + k * 9) * big * 0.6, 0, Math.PI * 2); ctx.fill(); }
    } else if (f.kind === 'blood') {
      ctx.fillStyle = `rgba(110,30,20,${0.6 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(f.x, f.y + 4, 7, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === 'fall') {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(-k * 1.2); ctx.globalAlpha = 1 - k;
      ctx.fillStyle = C.wood; ctx.fillRect(-3, -30 * (1 - k * 0.3), 6, 34); ctx.restore();
    } else if (f.kind === 'text') {
      ctx.globalAlpha = Math.min(1, (1 - k) * 2);
      ctx.fillStyle = f.color ?? '#fff';
      ctx.font = `700 ${f.text!.length > 6 ? 22 : 12}px 'Alegreya Sans', sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(f.text!, f.x, f.y - k * 18);
      ctx.globalAlpha = 1;
    }
  }

  // which stretch the picked defenders would go to
  if (selSec >= 0) {
    ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.strokeRect(selSec * SEC_W + 2, WALL_FRONT - 34, SEC_W - 4, WALL_BACK - WALL_FRONT + 40);
    ctx.setLineDash([]);
  }
  if (flash) {
    flash.t -= dt;
    ctx.globalAlpha = Math.min(1, flash.t * 2);
    ctx.fillStyle = '#fff'; ctx.font = "700 14px 'Alegreya Sans', sans-serif"; ctx.textAlign = 'center';
    ctx.fillText(flash.text, flash.x, flash.y - 18);
    ctx.globalAlpha = 1;
    if (flash.t <= 0) flash = null;
  }
  ctx.restore();
}

function drawWall() {
  for (let s = 0; s < SEC_N; s++) {
    const x0 = s * SEC_W, kind = SEC_KIND[s], sec = g.secs[s];
    const tower = kind === 'tower', gate = kind === 'gate';
    const front = tower ? WALL_FRONT - 22 : WALL_FRONT, back = tower ? WALL_BACK + 18 : WALL_BACK;
    if (sec.hp <= 0) {
      // rubble
      ctx.fillStyle = C.stoneDeep; ctx.fillRect(x0, front, SEC_W, back - front);
      ctx.fillStyle = C.stoneDark;
      for (let i = 0; i < 18; i++) { ctx.beginPath(); ctx.arc(x0 + ((i * 37) % SEC_W), front + ((i * 53) % (back - front)), 5 + (i % 4) * 2, 0, Math.PI * 2); ctx.fill(); }
      continue;
    }
    // the sloped base, facing the field
    ctx.fillStyle = C.stoneDeep; ctx.fillRect(x0, BASE_Y + 6, SEC_W, front - BASE_Y - 6);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) ctx.fillRect(x0 + c * (SEC_W / 6) + (r % 2) * 10, BASE_Y + 9 + r * 9, SEC_W / 6 - 3, 6);
    // the top
    ctx.fillStyle = C.stoneDark; ctx.fillRect(x0, front, SEC_W, back - front);
    ctx.fillStyle = C.stone; ctx.fillRect(x0 + 1, front + 8, SEC_W - 2, back - front - 14);
    // cracks as it gets hurt
    const hurt = 1 - sec.hp / sec.max;
    if (hurt > 0.15) {
      ctx.strokeStyle = 'rgba(50,40,30,0.6)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < Math.round(hurt * 7); i++) {
        const cx = x0 + 12 + ((i * 41 + s * 17) % (SEC_W - 24)), cy = front + 10 + ((i * 29) % (back - front - 20));
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 6, cy + 5); ctx.lineTo(cx + 3, cy + 11); ctx.stroke();
      }
    }
    // merlons along the field side
    ctx.fillStyle = C.merlon;
    const n = tower ? 6 : 7;
    for (let i = 0; i < n; i++) ctx.fillRect(x0 + 3 + i * (SEC_W / n), front, SEC_W / n - 6, 7);
    // stairs down into the yard
    if (!tower) {
      ctx.fillStyle = C.stoneDark;
      for (let i = 0; i < 4; i++) ctx.fillRect(x0 + SEC_W / 2 - 12, back + i * 6, 24, 4);
    }
    if (gate) {
      // the gate: a dark passage with timber doors (or splinters)
      ctx.fillStyle = '#2e2620'; ctx.fillRect(secX(3) - 22, BASE_Y + 4, 44, WALL_BACK - BASE_Y + 4);
      if (!gateOpen(g)) {
        const gp = g.gate / g.gateMax;
        ctx.fillStyle = C.wood; ctx.fillRect(secX(3) - 22, BASE_Y + 4, 44, 12);
        ctx.fillStyle = C.woodDark; for (let i = 0; i < 4; i++) ctx.fillRect(secX(3) - 20 + i * 11, BASE_Y + 4, 2, 12);
        ctx.fillStyle = '#3a3836'; ctx.fillRect(secX(3) - 22, BASE_Y + 8, 44, 2);
        if (gp < 0.5) { ctx.fillStyle = '#2e2620'; ctx.fillRect(secX(3) - 6, BASE_Y + 6, 10, 9 * (1 - gp)); }
      } else {
        ctx.fillStyle = C.woodDark; ctx.fillRect(secX(3) - 26, BASE_Y + 2, 8, 5); ctx.fillRect(secX(3) + 16, BASE_Y + 10, 10, 4);
      }
      ctx.fillStyle = C.stone; ctx.fillRect(secX(3) - 26, WALK_Y - 10, 52, 22); // the walkway over the gate
    }
    // equipment
    if (sec.equip === 'ballista') {
      ctx.save(); ctx.translate(secX(s), front + 14);
      ctx.fillStyle = C.woodDark; ctx.fillRect(-4, -12, 8, 22);
      ctx.strokeStyle = C.wood; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 2, 16, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.restore();
    } else if (sec.equip === 'oil') {
      ctx.fillStyle = '#3b3632'; ctx.beginPath(); ctx.arc(secX(s), front + 15, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sec.cd > 0 ? '#5a4a30' : '#d9a04a'; ctx.beginPath(); ctx.arc(secX(s), front + 15, 5, 0, Math.PI * 2); ctx.fill();
    } else if (sec.equip === 'brazier') {
      for (const bx of [x0 + 14, x0 + SEC_W - 14]) {
        ctx.fillStyle = '#3b3632'; ctx.beginPath(); ctx.arc(bx, back - 10, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255,${150 + Math.random() * 60},60,0.9)`; ctx.beginPath(); ctx.arc(bx, back - 11, 3 + Math.random(), 0, Math.PI * 2); ctx.fill();
      }
    }
    // how hurt the section is, when it is
    if (sec.hp < sec.max) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x0 + 10, back - 6, SEC_W - 20, 4);
      ctx.fillStyle = sec.hp / sec.max > 0.4 ? '#d9cfb9' : '#e07a55'; ctx.fillRect(x0 + 10, back - 6, (SEC_W - 20) * (sec.hp / sec.max), 4);
    }
    if (s === 3 && g.gate < g.gateMax && g.gate > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(secX(3) - 22, BASE_Y - 4, 44, 4);
      ctx.fillStyle = '#c98a4a'; ctx.fillRect(secX(3) - 22, BASE_Y - 4, 44 * (g.gate / g.gateMax), 4);
    }
    // a count of how many are posted
    const n2 = posted(g, s).length;
    ctx.fillStyle = n2 ? 'rgba(20,16,12,0.55)' : 'rgba(150,40,25,0.6)';
    ctx.font = "700 11px 'Alegreya Sans', sans-serif"; ctx.textAlign = 'center';
    ctx.fillText(`${n2}/${SEC_CAP[kind]}`, secX(s), back + (tower ? -1 : 28));
  }
}

function drawLadder(x: number, push: number) {
  ctx.save(); ctx.translate(x, BASE_Y - 2); ctx.rotate(-push * 0.5);
  ctx.strokeStyle = C.wood; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-5, 40); ctx.moveTo(5, 0); ctx.lineTo(5, 40); ctx.stroke();
  ctx.lineWidth = 1.6;
  for (let y = 4; y < 40; y += 6) { ctx.beginPath(); ctx.moveTo(-5, y); ctx.lineTo(5, y); ctx.stroke(); }
  ctx.restore();
  if (push > 0.02) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - 10, BASE_Y - 12, 20, 4);
    ctx.fillStyle = '#9fd2ff'; ctx.fillRect(x - 10, BASE_Y - 12, 20 * Math.min(1, push), 4);
  }
}

function body(x: number, y: number, r: number, cloth: string, dark: string, face: number, hit: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y + r * 0.7, r, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = hit > 0 ? '#fff' : dark; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = hit > 0 ? '#fff' : cloth; ctx.beginPath(); ctx.arc(x, y, r - 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.skin; ctx.beginPath(); ctx.arc(x + Math.cos(face) * r * 0.3, y + Math.sin(face) * r * 0.3, r * 0.45, 0, Math.PI * 2); ctx.fill();
}

function drawDef(d: Defender) {
  const cloth = d.kind === 'archer' ? C.archer : d.kind === 'spear' ? C.spear : C.engineer;
  const r = 8.5;
  if (picked.has(d.id)) { ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(d.x, d.y, r + 4, 0, Math.PI * 2); ctx.stroke(); }
  body(d.x, d.y, r, cloth, C.oursDark, d.face, d.hit);
  // what they carry
  const a = d.face, cx = Math.cos(a), cy = Math.sin(a);
  ctx.lineCap = 'round';
  if (d.kind === 'archer') {
    ctx.strokeStyle = '#5b3d22'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(d.x + cx * 6, d.y + cy * 6, 6, a - 1.2, a + 1.2); ctx.stroke();
  } else if (d.kind === 'spear') {
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(d.x - cx * 5 + cy * 5, d.y - cy * 5 - cx * 5); ctx.lineTo(d.x + cx * 14 + cy * 5, d.y + cy * 14 - cx * 5); ctx.stroke();
    ctx.fillStyle = '#d9dde2'; ctx.beginPath(); ctx.arc(d.x + cx * 14 + cy * 5, d.y + cy * 14 - cx * 5, 1.8, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(d.x + cy * 6, d.y - cx * 6); ctx.lineTo(d.x + cx * 9 + cy * 6, d.y + cy * 9 - cx * 6); ctx.stroke();
    ctx.fillStyle = '#9aa0a6'; ctx.fillRect(d.x + cx * 9 + cy * 6 - 3, d.y + cy * 9 - cx * 6 - 2, 6, 4);
  }
  ctx.lineCap = 'butt';
  if (d.hp < d.max) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(d.x - 8, d.y + 10, 16, 3);
    ctx.fillStyle = d.hp / d.max > 0.4 ? '#8fd16a' : '#e07a55'; ctx.fillRect(d.x - 8, d.y + 10, 16 * (d.hp / d.max), 3);
  }
}

function drawFoe(f: Foe) {
  const st = FOE[f.kind];
  if (f.kind === 'ram') {
    ctx.save(); ctx.translate(f.x, f.y);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-15, -8, 34, 32);
    ctx.fillStyle = C.woodDark; ctx.fillRect(-14, -14, 28, 30);
    ctx.fillStyle = f.hit > 0 ? '#fff' : '#8b5a33'; ctx.beginPath(); ctx.moveTo(-17, -12); ctx.lineTo(0, -20); ctx.lineTo(17, -12); ctx.lineTo(17, 14); ctx.lineTo(-17, 14); ctx.fill();
    ctx.fillStyle = '#5a554f'; ctx.fillRect(-4, 14, 8, 8);
    ctx.restore();
  } else if (f.kind === 'siege') {
    ctx.save(); ctx.translate(f.x, f.y);
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(-20, -14, 48, 46);
    ctx.fillStyle = C.woodDark; ctx.fillRect(-22, -24, 44, 44);
    ctx.fillStyle = f.hit > 0 ? '#fff' : '#94643a'; ctx.fillRect(-19, -21, 38, 38);
    ctx.strokeStyle = C.woodDark; ctx.lineWidth = 2;
    for (let i = -12; i <= 12; i += 8) { ctx.beginPath(); ctx.moveTo(i, -21); ctx.lineTo(i, 17); ctx.stroke(); }
    ctx.fillStyle = '#b8432c'; ctx.fillRect(-19, -21, 38, 5);
    if (f.state === 'docked') { ctx.fillStyle = C.wood; ctx.fillRect(-10, 20, 20, WALL_FRONT - f.y - 18); }
    ctx.restore();
  } else if (f.kind === 'catapult') {
    ctx.save(); ctx.translate(f.x, f.y);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-14, -8, 30, 24);
    ctx.fillStyle = f.hit > 0 ? '#fff' : '#7a5634'; ctx.fillRect(-14, -12, 28, 22);
    ctx.fillStyle = '#3e2a18'; for (const [wx, wy] of [[-15, -10], [11, -10], [-15, 6], [11, 6]]) ctx.fillRect(wx, wy, 4, 6);
    const arm = f.cd > 5 ? 1 : 0;
    ctx.strokeStyle = '#4f3620'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, arm ? 22 : -18); ctx.stroke();
    ctx.fillStyle = '#7d756a'; if (!arm) { ctx.beginPath(); ctx.arc(0, -19, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  } else {
    const r = st.r * 1.15;
    const cloth = f.kind === 'brute' ? '#7b2a1c' : f.kind === 'archer' ? '#a65a2a' : C.foe;
    const face = Math.PI / 2; // attackers face the keep
    if (f.kind === 'ladder' && f.state !== 'climb') {
      ctx.fillStyle = C.wood; ctx.fillRect(f.x - 3, f.y - 18, 6, 30);
      ctx.fillStyle = C.woodDark; for (let y = -14; y < 10; y += 6) ctx.fillRect(f.x - 4, f.y + y, 8, 1.5);
    }
    body(f.x, f.y, r, cloth, C.foeDark, face, f.hit);
    if (f.kind === 'brute') { ctx.fillStyle = '#9aa0a6'; ctx.fillRect(f.x + 6, f.y - 4, 7, 10); }
    else if (f.kind === 'archer') { ctx.strokeStyle = '#3e2a18'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(f.x, f.y + 5, 6, 0.4, Math.PI - 0.4); ctx.stroke(); }
    else { ctx.strokeStyle = '#3e2a18'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(f.x + 5, f.y); ctx.lineTo(f.x + 8, f.y + 9); ctx.stroke(); }
    if (f.burn > 0) { ctx.fillStyle = `rgba(255,${120 + Math.random() * 90},40,0.85)`; ctx.beginPath(); ctx.arc(f.x + (Math.random() - 0.5) * 6, f.y - r - 2, 3, 0, Math.PI * 2); ctx.fill(); }
  }
  if (f.hp < f.max) {
    const w = st.big ? 34 : 16, yy = f.y - (st.big ? 30 : st.r + 6);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(f.x - w / 2, yy, w, 3);
    ctx.fillStyle = '#e0533a'; ctx.fillRect(f.x - w / 2, yy, w * (f.hp / f.max), 3);
  }
}

// ---------------------------------------------------------------- loop

let last = performance.now(), acc = 0;
const STEP = 1 / 30;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (started && !paused && g.phase !== 'lost') {
    acc += dt * speed;
    while (acc >= STEP) { tick(g, STEP); acc -= STEP; if ((g.phase as string) === 'lost') break; }
  } else if (g.phase === 'lost') tick(g, dt);
  for (const e of g.events) { blip(e); if (e === 'lost') lost(); }
  g.events.length = 0;
  // drop picks of anyone who died
  for (const id of picked) if (!g.defs.some((d) => d.id === id)) picked.delete(id);
  hud();
  draw(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// for testing from the console
(window as unknown as { __rampart: unknown }).__rampart = {
  get g() { return g; }, begin, go, tick: (n = 1) => { for (let i = 0; i < n; i++) tick(g, STEP); }, draw: () => draw(0),
  room, onWall, px, YARD_Y,
};

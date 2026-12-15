// Rampart rules. Pure code: no DOM, so it can be run headless to test the waves.
// World units: the map is W x H with y pointing down. The field is above the wall, the courtyard below.

export const W = 900;
export const H = 800;
export const WALL_FRONT = 480; // the outer face of the wall
export const WALK_Y = 503; // where people stand on the wall
export const WALL_BACK = 530;
export const BASE_Y = 444; // where attackers stand at the foot of the wall (the sloped base runs from here to the merlons)
export const YARD_Y = 568; // the foot of the stairs, inside
export const KEEP = { x: W / 2, y: 712, r: 54 };
export const BARRACKS = { x: 150, y: 690 };
export const COVER = 0.5; // merlons stop half of what is shot at the wall

// ---------------------------------------------------------------- sections

export type SecKind = 'tower' | 'wall' | 'gate';
export const SEC_N = 7;
export const SEC_W = W / SEC_N;
export const SEC_KIND: SecKind[] = ['tower', 'wall', 'wall', 'gate', 'wall', 'wall', 'tower'];
export const SEC_NAME = ['West tower', 'West wall', 'Gate wall', 'Gatehouse', 'Gate wall', 'East wall', 'East tower'];
export const SEC_MAX_HP: Record<SecKind, number> = { tower: 420, wall: 300, gate: 320 };
export const SEC_CAP: Record<SecKind, number> = { tower: 3, wall: 4, gate: 4 };
export const GATE_HP = 420;
export const secX = (s: number) => (s + 0.5) * SEC_W;
export const secAt = (x: number) => Math.max(0, Math.min(SEC_N - 1, Math.floor(x / SEC_W)));
/** Standing spots along a section, left to right. */
export function slotX(s: number, k: number, cap: number) {
  return s * SEC_W + ((k + 0.5) / cap) * SEC_W * 0.84 + SEC_W * 0.08;
}

export type Equip = 'ballista' | 'oil' | 'brazier';
export const EQUIP: Record<Equip, { name: string; cost: number; on: SecKind[]; desc: string }> = {
  ballista: { name: 'Ballista', cost: 120, on: ['tower'], desc: 'A heavy bolt through everything in a line. Wrecks rams, towers and catapults.' },
  oil: { name: 'Boiling oil', cost: 90, on: ['wall', 'gate'], desc: 'Pours on whoever is at the foot of the wall or on its ladders.' },
  brazier: { name: 'Braziers', cost: 70, on: ['tower', 'wall', 'gate'], desc: 'Fire arrows: archers here hit half again as hard and set fire.' },
};

// ---------------------------------------------------------------- defenders

export type DefKind = 'archer' | 'spear' | 'engineer';
export const DEF: Record<DefKind, { name: string; cost: number; hp: number; melee: number; desc: string }> = {
  archer: { name: 'Archer', cost: 30, hp: 60, melee: 4, desc: 'Shoots anything in range. Best on the towers.' },
  spear: { name: 'Spearman', cost: 25, hp: 110, melee: 18, desc: 'Holds the wall and pushes ladders off.' },
  engineer: { name: 'Engineer', cost: 40, hp: 70, melee: 6, desc: 'Repairs the stone and works the oil and ballista faster.' },
};
const ARCHER = { range: 270, towerRange: 340, dmg: 11, every: 1.15 };
const SPEED = 75; // defenders, along the wall and across the yard

export interface Defender {
  id: number; kind: DefKind; hp: number; max: number;
  x: number; y: number;
  sec: number; // the section they are posted to, or -1 for the courtyard
  path: { x: number; y: number }[]; // waypoints still to walk
  cd: number; // until the next shot or blow
  face: number; // which way they last looked, radians
  hit: number; // flash after taking a hit
}

// ---------------------------------------------------------------- attackers

export type FoeKind = 'raider' | 'ladder' | 'archer' | 'ram' | 'siege' | 'catapult' | 'brute';
export const FOE: Record<FoeKind, { hp: number; speed: number; r: number; dmg: number; gold: number; big?: boolean }> = {
  raider: { hp: 38, speed: 34, r: 7, dmg: 8, gold: 3 },
  ladder: { hp: 60, speed: 26, r: 9, dmg: 6, gold: 5 },
  archer: { hp: 34, speed: 30, r: 7, dmg: 6, gold: 4 },
  ram: { hp: 420, speed: 13, r: 16, dmg: 30, gold: 25, big: true },
  siege: { hp: 650, speed: 10, r: 22, dmg: 0, gold: 40, big: true },
  catapult: { hp: 260, speed: 14, r: 16, dmg: 45, gold: 30, big: true },
  brute: { hp: 150, speed: 26, r: 10, dmg: 20, gold: 9 },
};

/** Where an attacker is in its plan. */
export type FoeState = 'leave' | 'march' | 'wait' | 'plant' | 'climb' | 'wall' | 'yard' | 'shoot' | 'bash' | 'docked' | 'through';

export interface Foe {
  id: number; kind: FoeKind; hp: number; max: number;
  x: number; y: number;
  state: FoeState;
  sec: number; // the section they're going for
  tx: number; // where along the wall they're heading
  t: number; // timer for the current state
  cd: number;
  burn: number;
  ladder: number; // the ladder they are on, or -1
  carry: number; // a siege tower's crew still inside
  hit: number;
}

export interface Ladder { id: number; sec: number; x: number; push: number; climbers: number }
export interface Shot { kind: 'arrow' | 'foeArrow' | 'bolt' | 'stone' | 'fire'; x0: number; y0: number; x1: number; y1: number; t: number; dur: number; sec?: number; dmg?: number }
export interface Fx { kind: 'oil' | 'dust' | 'blood' | 'text' | 'smash' | 'fall'; x: number; y: number; t: number; dur: number; text?: string; color?: string }

export interface Section {
  hp: number; max: number;
  equip: Equip | null;
  cd: number; // equipment cooldown
  taken: number; // how long attackers have held it unopposed
}

export type Phase = 'build' | 'wave' | 'lost';

export interface Game {
  wave: number; phase: Phase;
  gold: number; keep: number; keepMax: number;
  gate: number; gateMax: number;
  secs: Section[];
  defs: Defender[]; foes: Foe[]; ladders: Ladder[];
  shots: Shot[]; fx: Fx[];
  queue: { at: number; kind: FoeKind; x: number }[];
  clock: number; // seconds into the wave
  nextId: number;
  kills: number;
  rnd: () => number;
  /** Things the page plays a sound for, drained each frame. */
  events: string[];
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newGame(seed = Date.now()): Game {
  const g: Game = {
    wave: 0, phase: 'build', gold: 200, keep: 600, keepMax: 600, gate: GATE_HP, gateMax: GATE_HP,
    secs: SEC_KIND.map((k) => ({ hp: SEC_MAX_HP[k], max: SEC_MAX_HP[k], equip: null, cd: 0, taken: 0 })),
    defs: [], foes: [], ladders: [], shots: [], fx: [], queue: [], clock: 0, nextId: 1, kills: 0, rnd: rng(seed), events: [],
  };
  // a starting garrison: archers on both towers, spearmen on the walls either side of the gate
  for (const [k, s] of [['archer', 0], ['archer', 6], ['archer', 3], ['spear', 2], ['spear', 4]] as [DefKind, number][]) {
    const d = addDefender(g, k);
    placeOn(g, d, s);
  }
  return g;
}

export function addDefender(g: Game, kind: DefKind): Defender {
  const d: Defender = {
    id: g.nextId++, kind, hp: DEF[kind].hp, max: DEF[kind].hp, x: BARRACKS.x + (g.rnd() - 0.5) * 50, y: BARRACKS.y + (g.rnd() - 0.5) * 30,
    sec: -1, path: [], cd: g.rnd(), face: -Math.PI / 2, hit: 0,
  };
  g.defs.push(d);
  return d;
}

/** Put a defender on a section at once (the starting garrison). */
function placeOn(g: Game, d: Defender, s: number) {
  d.sec = s;
  const k = posted(g, s).indexOf(d);
  d.x = slotX(s, k, SEC_CAP[SEC_KIND[s]]);
  d.y = WALK_Y;
}

export const breached = (g: Game, s: number) => g.secs[s].hp <= 0;
export const gateOpen = (g: Game) => g.gate <= 0 || breached(g, 3);
/** Everyone posted to a section, walking there or not. */
export const posted = (g: Game, s: number) => g.defs.filter((d) => d.sec === s);
/** Those actually standing on it. */
export const onWall = (g: Game, s: number) => g.defs.filter((d) => d.sec === s && !d.path.length);
export const room = (g: Game, s: number) => (breached(g, s) ? 0 : SEC_CAP[SEC_KIND[s]] - posted(g, s).length);
export const foesOnWall = (g: Game, s: number) => g.foes.filter((f) => f.state === 'wall' && f.sec === s);

/** Send a defender to a section (or -1, the courtyard). False if there's no room. */
export function send(g: Game, d: Defender, s: number): boolean {
  if (s === d.sec) return true;
  if (s >= 0 && room(g, s) <= 0) return false;
  const was = d.sec;
  d.sec = s;
  d.path = [];
  const onTop = Math.abs(d.y - WALK_Y) < 6;
  if (s >= 0) {
    const k = posted(g, s).indexOf(d), tx = slotX(s, k, SEC_CAP[SEC_KIND[s]]);
    if (onTop && was >= 0) d.path.push({ x: tx, y: WALK_Y }); // along the wall walk
    else d.path.push({ x: d.x, y: YARD_Y }, { x: tx, y: YARD_Y }, { x: tx, y: WALK_Y }); // down, across, up the stairs
  } else {
    const tx = BARRACKS.x + (g.rnd() - 0.5) * 70, ty = BARRACKS.y + (g.rnd() - 0.5) * 40;
    if (onTop) d.path.push({ x: d.x, y: YARD_Y });
    d.path.push({ x: tx, y: ty });
  }
  // everyone left on the old section closes up
  if (was >= 0) restack(g, was);
  return true;
}

function restack(g: Game, s: number) {
  const cap = SEC_CAP[SEC_KIND[s]];
  posted(g, s).forEach((d, k) => {
    const tx = slotX(s, k, cap);
    if (!d.path.length) { if (Math.abs(d.x - tx) > 1) d.path = [{ x: tx, y: WALK_Y }]; }
    else d.path[d.path.length - 1].x = tx;
  });
}

// ---------------------------------------------------------------- money

export const repairCost = (g: Game, s: number) => {
  const sec = g.secs[s];
  if (sec.hp >= sec.max) return 0;
  return sec.hp <= 0 ? 140 : Math.ceil((sec.max - sec.hp) / 3);
};
export const gateCost = (g: Game) => Math.ceil((g.gateMax - g.gate) / 3);
export const keepCost = (g: Game) => Math.ceil((g.keepMax - g.keep) / 2);

export function hire(g: Game, kind: DefKind, to = -1): Defender | null {
  if (g.gold < DEF[kind].cost || g.phase === 'lost') return null;
  g.gold -= DEF[kind].cost;
  const d = addDefender(g, kind);
  if (to >= 0 && room(g, to) > 0) send(g, d, to);
  g.events.push('coin');
  return d;
}
export function buy(g: Game, s: number, e: Equip): boolean {
  const sec = g.secs[s];
  if (sec.equip || breached(g, s) || g.gold < EQUIP[e].cost || !EQUIP[e].on.includes(SEC_KIND[s])) return false;
  g.gold -= EQUIP[e].cost;
  sec.equip = e;
  g.events.push('build');
  return true;
}
export function repair(g: Game, s: number): boolean {
  const c = repairCost(g, s);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c;
  const wasDown = g.secs[s].hp <= 0;
  g.secs[s].hp = g.secs[s].max;
  if (wasDown) g.secs[s].equip = null; // what was mounted went down with it
  g.events.push('build');
  return true;
}
export function repairGate(g: Game): boolean {
  const c = gateCost(g);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c; g.gate = g.gateMax; g.events.push('build');
  return true;
}
export function repairKeep(g: Game): boolean {
  const c = keepCost(g);
  if (!c || g.gold < c || g.phase !== 'build') return false;
  g.gold -= c; g.keep = g.keepMax; g.events.push('build');
  return true;
}

// ---------------------------------------------------------------- waves

/** Who comes in wave n (1 is the first). */
export function waveList(n: number): FoeKind[] {
  const out: FoeKind[] = [];
  const add = (k: FoeKind, c: number) => { for (let i = 0; i < c; i++) out.push(k); };
  add('raider', 6 + Math.round(n * 2.6));
  add('ladder', Math.min(7, 1 + Math.floor(n / 2)));
  if (n >= 2) add('archer', Math.round((n - 1) * 1.3));
  if (n >= 3) add('ram', n % 3 === 0 ? 1 + Math.floor(n / 9) : n >= 7 ? 1 : 0);
  if (n >= 4) add('catapult', Math.min(4, Math.floor((n - 1) / 3)));
  if (n >= 5) add('siege', n % 2 ? 1 + Math.floor(n / 10) : 0);
  if (n >= 6) add('brute', Math.floor((n - 3) / 1.5));
  return out;
}
/** Attackers get tougher as the waves go on. */
const toughness = (n: number) => 1 + (n - 1) * 0.07;

export function startWave(g: Game) {
  if (g.phase !== 'build') return;
  g.wave++;
  g.phase = 'wave';
  g.clock = 0;
  const list = waveList(g.wave);
  // shuffle, then send them in bunches over 25-45 s, the heavy engines early so they arrive mid-fight
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(g.rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const span = Math.min(45, 22 + g.wave * 2);
  const bunches = 3 + Math.floor(g.wave / 3);
  list.forEach((k, i) => {
    const b = Math.floor((i / list.length) * bunches);
    const heavy = FOE[k].big ? 0.25 : 1;
    const at = (b / bunches) * span * heavy + g.rnd() * 4;
    const x = k === 'ram' ? secX(3) + (g.rnd() - 0.5) * 60 : 40 + g.rnd() * (W - 80);
    g.queue.push({ at, kind: k, x });
  });
  g.queue.sort((a, b) => a.at - b.at);
  g.events.push('horn');
}

function spawn(g: Game, kind: FoeKind, x: number) {
  const st = FOE[kind], hp = Math.round(st.hp * toughness(g.wave));
  const f: Foe = {
    id: g.nextId++, kind, hp, max: hp, x, y: -30 - g.rnd() * 30, state: 'march', sec: -1, tx: x, t: 0, cd: g.rnd() * 2, burn: 0, ladder: -1,
    carry: kind === 'siege' ? 4 + Math.floor(g.wave / 5) : 0, hit: 0,
  };
  aim(g, f);
  g.foes.push(f);
}

/** Pick what an attacker is going for. */
function aim(g: Game, f: Foe) {
  const r = g.rnd;
  const walls = [1, 2, 4, 5].filter((s) => !breached(g, s));
  switch (f.kind) {
    case 'ram':
      f.sec = 3; f.tx = secX(3) + (r() - 0.5) * 20; break;
    case 'ladder': case 'siege': {
      const opts = walls.length ? walls : [1, 2, 4, 5];
      // the nearest wall stretch, more or less
      opts.sort((a, b) => Math.abs(secX(a) - f.x) - Math.abs(secX(b) - f.x));
      f.sec = opts[Math.min(opts.length - 1, Math.floor(r() * r() * opts.length))];
      f.tx = secX(f.sec) + (r() - 0.5) * SEC_W * 0.5;
      break;
    }
    case 'archer': case 'catapult':
      f.sec = secAt(f.x); f.tx = f.x; break;
    default: {
      const e = nearestEntry(g, f.x);
      f.sec = e ?? secAt(f.x + (r() - 0.5) * 200);
      f.tx = entryX(g, f.sec, f.x);
    }
  }
}

/** Ways in: planted ladders, docked siege towers, an open gate, rubble. Returns the nearest section, or null. */
function nearestEntry(g: Game, x: number): number | null {
  let best: number | null = null, bd = 1e9;
  const consider = (s: number) => { const d = Math.abs(secX(s) - x); if (d < bd) { bd = d; best = s; } };
  for (const l of g.ladders) consider(l.sec);
  for (const f of g.foes) if (f.kind === 'siege' && f.state === 'docked') consider(f.sec);
  if (gateOpen(g)) consider(3);
  for (let s = 0; s < SEC_N; s++) if (breached(g, s)) consider(s);
  return best;
}
function entryX(g: Game, s: number, x: number) {
  const l = g.ladders.find((q) => q.sec === s);
  if (l) return l.x;
  const t = g.foes.find((f) => f.kind === 'siege' && f.state === 'docked' && f.sec === s);
  if (t) return t.x;
  if (s === 3 && gateOpen(g)) return secX(3);
  if (breached(g, s)) return secX(s);
  return Math.max(s * SEC_W + 12, Math.min((s + 1) * SEC_W - 12, x));
}

// ---------------------------------------------------------------- the tick

const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function hurtFoe(g: Game, f: Foe, dmg: number) {
  if (f.hp <= 0) return;
  f.hp -= dmg; f.hit = 0.15;
  if (f.hp <= 0) {
    g.gold += FOE[f.kind].gold; g.kills++;
    g.fx.push({ kind: FOE[f.kind].big ? 'smash' : 'blood', x: f.x, y: f.y, t: 0, dur: FOE[f.kind].big ? 1.2 : 0.8 });
    g.fx.push({ kind: 'text', x: f.x, y: f.y - 12, t: 0, dur: 0.9, text: '+' + FOE[f.kind].gold, color: '#f4cf6a' });
    if (f.ladder >= 0) { const l = g.ladders.find((q) => q.id === f.ladder); if (l) l.climbers--; }
    g.events.push(FOE[f.kind].big ? 'crash' : 'die');
  }
}
function hurtDef(g: Game, d: Defender, dmg: number) {
  if (d.hp <= 0) return;
  d.hp -= dmg; d.hit = 0.15;
  if (d.hp <= 0) { g.fx.push({ kind: 'blood', x: d.x, y: d.y, t: 0, dur: 1 }); g.events.push('ouch'); }
}
function hurtSec(g: Game, s: number, dmg: number) {
  const sec = g.secs[s];
  if (sec.hp <= 0) return;
  sec.hp -= dmg;
  g.fx.push({ kind: 'dust', x: secX(s) + (g.rnd() - 0.5) * SEC_W * 0.7, y: WALL_FRONT + 10, t: 0, dur: 0.9 });
  if (sec.hp <= 0) {
    sec.hp = 0; sec.equip = null;
    g.fx.push({ kind: 'smash', x: secX(s), y: WALK_Y, t: 0, dur: 1.6 });
    g.events.push('collapse');
    // whoever was up there falls back to the courtyard, hurt
    for (const d of posted(g, s)) { hurtDef(g, d, 25); if (d.hp > 0) send(g, d, -1); }
    for (const l of g.ladders.filter((q) => q.sec === s)) dropLadder(g, l, false);
    for (const f of g.foes) if (f.state === 'wall' && f.sec === s) { f.state = 'yard'; }
  }
}

function dropLadder(g: Game, l: Ladder, kill: boolean) {
  g.ladders.splice(g.ladders.indexOf(l), 1);
  g.fx.push({ kind: 'fall', x: l.x, y: BASE_Y - 10, t: 0, dur: 0.8 });
  for (const f of g.foes) if (f.ladder === l.id) {
    f.ladder = -1;
    if (kill) hurtFoe(g, f, 999);
    else { f.state = 'wait'; f.y = BASE_Y; }
  }
  if (kill) g.events.push('ladder');
  // everyone waiting there looks for another way up
  for (const f of g.foes) if (f.state === 'wait' && f.sec === l.sec) { f.state = 'march'; aim(g, f); }
}

function shoot(g: Game, s: Shot) { g.shots.push(s); }

export function tick(g: Game, dt: number) {
  if (g.phase === 'lost') { ageFx(g, dt); return; }
  const r = g.rnd;
  if (g.phase === 'wave') {
    g.clock += dt;
    while (g.queue.length && g.queue[0].at <= g.clock) { const q = g.queue.shift()!; spawn(g, q.kind, q.x); }
  }

  // ---- defenders
  for (const d of g.defs) {
    d.hit = Math.max(0, d.hit - dt);
    d.cd -= dt;
    if (d.path.length) {
      const p = d.path[0], dx = p.x - d.x, dy = p.y - d.y, L = Math.hypot(dx, dy), mv = SPEED * dt;
      if (L <= mv) { d.x = p.x; d.y = p.y; d.path.shift(); } else { d.x += (dx / L) * mv; d.y += (dy / L) * mv; d.face = Math.atan2(dy, dx); }
      continue;
    }
    if (g.phase !== 'wave') { d.hp = Math.min(d.max, d.hp + dt * 12); continue; }
    if (d.sec >= 0) {
      const here = foesOnWall(g, d.sec);
      const sec = g.secs[d.sec];
      if (d.kind === 'archer') {
        if (d.cd > 0) continue;
        const range = SEC_KIND[d.sec] === 'tower' ? ARCHER.towerRange : ARCHER.range;
        let tgt: Foe | null = here[0] ?? null;
        if (!tgt) {
          let best = 1e9;
          for (const f of g.foes) {
            if (f.hp <= 0 || f.state === 'yard' || f.state === 'wall') continue;
            const dist = near(d, f);
            if (dist > range) continue;
            // climbers first, then whoever is closest to the wall
            const score = dist - (f.state === 'climb' ? 200 : 0) - (f.kind === 'ladder' ? 60 : 0) + (FOE[f.kind].big ? 120 : 0);
            if (score < best) { best = score; tgt = f; }
          }
        }
        if (tgt) {
          const fire = sec.equip === 'brazier';
          const dmg = ARCHER.dmg * (fire ? 1.5 : 1) * (FOE[tgt.kind].big ? 0.35 : 1);
          d.cd = ARCHER.every * (0.85 + r() * 0.3);
          d.face = Math.atan2(tgt.y - d.y, tgt.x - d.x);
          const dur = near(d, tgt) / 520;
          shoot(g, { kind: fire ? 'fire' : 'arrow', x0: d.x, y0: d.y, x1: tgt.x, y1: tgt.y, t: 0, dur });
          const id = tgt.id;
          later(g, dur, () => { const f = g.foes.find((q) => q.id === id); if (f) { hurtFoe(g, f, dmg); if (fire) f.burn = Math.max(f.burn, 2.5); } });
          g.events.push('bow');
        }
      } else if (here.length) {
        if (d.cd > 0) continue;
        const f = here[Math.floor(r() * here.length)];
        d.cd = 0.9 + r() * 0.3;
        d.face = Math.atan2(f.y - d.y, f.x - d.x);
        hurtFoe(g, f, DEF[d.kind].melee * (0.8 + r() * 0.4));
        g.events.push('clash');
      } else if (d.kind === 'spear') {
        // push the ladders on this section off the wall
        for (const l of g.ladders) if (l.sec === d.sec) l.push += dt * 0.32;
      } else if (d.kind === 'engineer') {
        if (sec.hp > 0 && sec.hp < sec.max) sec.hp = Math.min(sec.max, sec.hp + dt * 4);
        if (d.sec === 3 && g.gate > 0 && g.gate < g.gateMax) g.gate = Math.min(g.gateMax, g.gate + dt * 3);
      }
    } else {
      // the courtyard guard: go for anyone who got in
      let tgt: Foe | null = null, best = 330;
      for (const f of g.foes) if (f.state === 'yard' && f.hp > 0) { const dist = near(d, f); if (dist < best) { best = dist; tgt = f; } }
      if (!tgt) continue;
      if (best > 16) {
        const mv = SPEED * dt;
        d.x += ((tgt.x - d.x) / best) * mv; d.y += ((tgt.y - d.y) / best) * mv; d.face = Math.atan2(tgt.y - d.y, tgt.x - d.x);
      } else if (d.cd <= 0) {
        d.cd = 0.9 + r() * 0.3;
        hurtFoe(g, tgt, Math.max(DEF[d.kind].melee, 7) * (0.8 + r() * 0.4));
        g.events.push('clash');
      }
    }
  }

  // ---- ladders: pushed off once a spearman has leaned on one long enough, if nobody is on the wall to stop him
  for (const l of g.ladders.slice()) {
    if (foesOnWall(g, l.sec).length) l.push = Math.max(0, l.push - dt * 0.5);
    if (l.push >= 1) dropLadder(g, l, true);
  }

  // ---- equipment
  for (let s = 0; s < SEC_N; s++) {
    const sec = g.secs[s];
    if (!sec.equip || g.phase !== 'wave') continue;
    const crew = onWall(g, s);
    if (!crew.length) continue;
    const eng = crew.some((d) => d.kind === 'engineer') ? 1.7 : 1;
    sec.cd -= dt * eng;
    if (sec.cd > 0) continue;
    if (sec.equip === 'oil') {
      const x0 = s * SEC_W - 6, x1 = (s + 1) * SEC_W + 6;
      const under = g.foes.filter((f) => f.x > x0 && f.x < x1 && f.y > BASE_Y - 34 && (f.state === 'wait' || f.state === 'climb' || f.state === 'plant' || f.state === 'bash' || f.state === 'through' || f.state === 'march'));
      if (under.length >= 2 || under.some((f) => f.kind === 'ram' || f.state === 'climb')) {
        sec.cd = 9;
        for (const f of under) { hurtFoe(g, f, FOE[f.kind].big ? 90 : 70); f.burn = Math.max(f.burn, 3); }
        g.fx.push({ kind: 'oil', x: secX(s), y: BASE_Y - 6, t: 0, dur: 1.4 });
        g.events.push('oil');
      }
    } else if (sec.equip === 'ballista') {
      // the biggest thing in range, else the thickest crowd in a line
      let tgt: Foe | null = null, best = -1;
      const ox = secX(s), oy = WALL_FRONT - 8;
      for (const f of g.foes) {
        if (f.hp <= 0 || f.state === 'wall' || f.state === 'yard') continue;
        const dist = Math.hypot(f.x - ox, f.y - oy);
        if (dist > 620 || f.y > BASE_Y + 4 || f.y < -10) continue;
        const v = (FOE[f.kind].big ? 1000 : 0) + f.hp - dist * 0.1;
        if (v > best) { best = v; tgt = f; }
      }
      if (tgt) {
        sec.cd = 3.6;
        const ang = Math.atan2(tgt.y - oy, tgt.x - ox), ex = ox + Math.cos(ang) * 560, ey = oy + Math.sin(ang) * 560;
        shoot(g, { kind: 'bolt', x0: ox, y0: oy, x1: ex, y1: ey, t: 0, dur: 0.45 });
        for (const f of g.foes) {
          if (f.state === 'wall' || f.state === 'yard') continue;
          // distance from the bolt's line
          const px = f.x - ox, py = f.y - oy, along = px * Math.cos(ang) + py * Math.sin(ang), off = Math.abs(-px * Math.sin(ang) + py * Math.cos(ang));
          if (along > 0 && along < 560 && off < FOE[f.kind].r + 5) hurtFoe(g, f, FOE[f.kind].big ? 120 : 75);
        }
        g.events.push('ballista');
      }
    } else sec.cd = 0; // braziers need no crew time
  }

  // ---- attackers
  for (const f of g.foes) {
    f.hit = Math.max(0, f.hit - dt);
    if (f.burn > 0) { f.burn -= dt; hurtFoe(g, f, dt * 7); }
    if (f.hp <= 0) continue;
    f.cd -= dt;
    const st = FOE[f.kind];
    switch (f.state) {
      case 'march': {
        let stopY = BASE_Y;
        if (f.kind === 'archer') stopY = 292 + (f.id % 7) * 4;
        if (f.kind === 'catapult') stopY = 130 + (f.id % 5) * 8;
        if (f.kind === 'siege') stopY = BASE_Y - 22;
        if (f.kind === 'ram') stopY = BASE_Y - 10;
        const dx = f.tx - f.x, dy = stopY - f.y, L = Math.hypot(dx, dy), mv = st.speed * dt;
        if (L <= mv) {
          f.x = f.tx; f.y = stopY;
          if (f.kind === 'archer' || f.kind === 'catapult') f.state = 'shoot';
          else if (f.kind === 'ram') f.state = 'bash';
          else if (f.kind === 'ladder') { f.state = breached(g, f.sec) ? 'through' : 'plant'; f.t = 2.2; }
          else if (f.kind === 'siege') { f.state = 'docked'; f.t = 1.5; g.events.push('dock'); }
          else if (f.sec === 3 && !gateOpen(g) && !g.ladders.some((l) => l.sec === 3)) { f.state = 'bash'; f.cd = 1 + r(); }
          else arrive(g, f);
        } else { f.x += (dx / L) * mv; f.y += (dy / L) * mv; }
        break;
      }
      case 'wait': {
        // mill about at the foot of the wall, and look for a way up now and then
        f.t -= dt;
        if (f.t <= 0) {
          f.t = 1.5 + r(); f.cd -= 1.5;
          const e = nearestEntry(g, f.x);
          if (e !== null) { f.sec = e; f.tx = entryX(g, e, f.x); f.state = 'march'; }
          // no way up for a while: go and hack at the gate
          else if (f.cd < -8 && !gateOpen(g)) { f.sec = 3; f.tx = secX(3) + (r() - 0.5) * 50; f.state = 'march'; f.cd = 0; }
        }
        break;
      }
      case 'plant': {
        f.t -= dt;
        if (f.t <= 0) {
          if (breached(g, f.sec)) { f.state = 'through'; break; }
          const l: Ladder = { id: g.nextId++, sec: f.sec, x: f.x, push: 0, climbers: 0 };
          g.ladders.push(l);
          g.events.push('ladderUp');
          // the crew are the first up it
          climbOn(g, f, l);
          for (const o of g.foes) if (o.state === 'wait' && Math.abs(o.x - l.x) < SEC_W * 1.5) { o.sec = l.sec; o.tx = l.x; o.state = 'march'; }
        }
        break;
      }
      case 'climb': {
        f.t -= dt;
        f.y = BASE_Y - (1 - Math.max(0, f.t) / 2.6) * (BASE_Y - WALL_FRONT + 4) - 4;
        if (f.t <= 0) {
          const l = g.ladders.find((q) => q.id === f.ladder);
          if (l) l.climbers--;
          f.ladder = -1;
          onTop(g, f);
        }
        break;
      }
      case 'wall': {
        const defs = onWall(g, f.sec);
        if (defs.length) {
          g.secs[f.sec].taken = 0;
          if (f.cd <= 0) {
            f.cd = 1 + r() * 0.3;
            const d = defs[Math.floor(r() * defs.length)];
            hurtDef(g, d, st.dmg * (0.8 + r() * 0.4));
            g.events.push('clash');
          }
        } else {
          // nobody to stop them: they hold the stretch a moment, then go down into the courtyard
          f.t -= dt;
          if (f.t <= 0) { f.state = 'yard'; f.y = YARD_Y; }
        }
        break;
      }
      case 'through': {
        // in through the gate or the rubble
        const ty = YARD_Y + 10, dy = ty - f.y, mv = st.speed * dt;
        if (Math.abs(dy) <= mv) { f.y = ty; f.state = 'yard'; } else f.y += Math.sign(dy) * mv;
        break;
      }
      case 'yard': {
        if (f.kind === 'siege' || f.kind === 'catapult' || f.kind === 'archer') break;
        // fight any guard in the way, else go for the keep
        let foe: Defender | null = null, bd = 20;
        for (const d of g.defs) if (d.sec < 0 && !d.path.length) { const dd = near(d, f); if (dd < bd) { bd = dd; foe = d; } }
        if (foe) {
          if (f.cd <= 0) { f.cd = 1 + r() * 0.3; hurtDef(g, foe, st.dmg * (0.8 + r() * 0.4)); g.events.push('clash'); }
          break;
        }
        const L = near(f, KEEP) - KEEP.r - st.r;
        if (L > 2) {
          const mv = st.speed * dt;
          f.x += ((KEEP.x - f.x) / (L + KEEP.r + st.r)) * mv; f.y += ((KEEP.y - f.y) / (L + KEEP.r + st.r)) * mv;
        } else if (f.cd <= 0) {
          f.cd = 1.2;
          g.keep -= st.dmg * (f.kind === 'ram' ? 1 : 0.5);
          g.fx.push({ kind: 'dust', x: f.x, y: f.y - 6, t: 0, dur: 0.6 });
          g.events.push('keepHit');
        }
        break;
      }
      case 'shoot': {
        if (f.cd > 0) break;
        if (f.kind === 'archer') {
          // at the nearest defender on the wall within range
          let tgt: Defender | null = null, bd = 300;
          for (const d of g.defs) if (d.sec >= 0 && !d.path.length) { const dd = near(d, f); if (dd < bd) { bd = dd; tgt = d; } }
          f.cd = 2 + r() * 0.6;
          // out of arrows (or nothing to shoot at for long): they draw knives and go for the wall
          if (++f.carry >= 18 || (!tgt && f.carry++ > 8)) { f.kind = 'raider'; f.state = 'march'; aim(g, f); break; }
          if (tgt) {
            const dur = bd / 480, id = tgt.id;
            shoot(g, { kind: 'foeArrow', x0: f.x, y0: f.y, x1: tgt.x + (r() - 0.5) * 6, y1: tgt.y, t: 0, dur });
            later(g, dur, () => { const d = g.defs.find((q) => q.id === id); if (d && r() < 0.8) hurtDef(g, d, st.dmg * COVER); });
          }
        } else {
          // a catapult: at whichever stretch of wall in front of it has the most people on it
          const opts = [-1, 0, 1].map((k) => secAt(f.x) + k).filter((s) => s >= 0 && s < SEC_N && !breached(g, s));
          if (!opts.length) { f.cd = 3; break; }
          opts.sort((a, b) => onWall(g, b).length - onWall(g, a).length);
          const s = opts[0], tx = secX(s) + (r() - 0.5) * SEC_W * 0.7;
          f.cd = 6.5 + r() * 1.5;
          // a catapult has a dozen stones; then it is hauled away
          if (++f.carry >= 12) { f.state = 'leave'; }
          shoot(g, { kind: 'stone', x0: f.x, y0: f.y, x1: tx, y1: WALK_Y - 4, t: 0, dur: 1.8 });
          later(g, 1.8, () => {
            hurtSec(g, s, st.dmg);
            for (const d of onWall(g, s)) if (Math.abs(d.x - tx) < 30) hurtDef(g, d, 22);
          });
          g.events.push('throw');
        }
        break;
      }
      case 'leave': {
        f.y -= st.speed * dt;
        if (f.y < -40) f.hp = 0;
        break;
      }
      case 'bash': {
        if (gateOpen(g)) { if (f.kind !== 'ram') f.state = 'through'; break; } // a ram stays in the gateway it broke
        if (f.cd <= 0) {
          f.cd = 2.2;
          g.gate = Math.max(0, g.gate - st.dmg * (f.kind === 'ram' ? 1 : 0.25));
          g.fx.push({ kind: 'dust', x: secX(3), y: BASE_Y + 4, t: 0, dur: 0.7 });
          if (f.kind === 'ram' || g.gate <= 0) g.events.push(g.gate <= 0 ? 'gateDown' : 'ram');
          if (g.gate <= 0) for (const o of g.foes) if (o.state === 'wait' || (o.state === 'march' && o.kind !== 'archer' && o.kind !== 'catapult' && o.kind !== 'ladder' && o.kind !== 'siege')) { o.state = 'march'; aim(g, o); }
        }
        break;
      }
      case 'docked': {
        // the drawbridge is down: the crew come out onto the wall one by one
        if (breached(g, f.sec)) break;
        f.t -= dt;
        if (f.t <= 0 && f.carry > 0) {
          f.t = 1.4; f.carry--;
          const o: Foe = { ...spawnLike(g, 'raider'), x: f.x + (r() - 0.5) * 16, y: WALL_FRONT, sec: f.sec };
          g.foes.push(o);
          onTop(g, o);
        }
        if (f.t <= 0 && f.carry <= 0) f.t = 99;
        break;
      }
    }
  }

  // ---- the dead go
  g.foes = g.foes.filter((f) => f.hp > 0);
  for (const d of g.defs) if (d.hp <= 0 && d.sec >= 0) { d.sec = -2; }
  g.defs = g.defs.filter((d) => d.hp > 0);
  for (let s = 0; s < SEC_N; s++) restackIfGaps(g, s);

  // ---- timers queued with later()
  for (const p of pending.get(g) ?? []) p.t -= dt;
  const due = (pending.get(g) ?? []).filter((p) => p.t <= 0);
  pending.set(g, (pending.get(g) ?? []).filter((p) => p.t > 0));
  for (const p of due) p.fn();

  for (const s of g.shots) s.t += dt;
  g.shots = g.shots.filter((s) => s.t < s.dur);
  ageFx(g, dt);

  if (g.keep <= 0) { g.keep = 0; g.phase = 'lost'; g.events.push('lost'); return; }
  // the wave is over once nobody is left but empty siege towers and catapults out of stones
  if (g.phase === 'wave' && !g.queue.length && g.foes.every((f) => (f.kind === 'siege' && f.state === 'docked' && f.carry <= 0) || (f.kind === 'ram' && gateOpen(g)) || f.state === 'leave')) {
    for (const f of g.foes) if (FOE[f.kind].big) g.fx.push({ kind: 'smash', x: f.x, y: f.y, t: 0, dur: 1.5 });
    g.foes = [];
    g.phase = 'build';
    const bonus = 60 + g.wave * 15;
    g.gold += bonus;
    g.ladders = [];
    for (const s of g.secs) s.taken = 0;
    g.fx.push({ kind: 'text', x: W / 2, y: 380, t: 0, dur: 2.5, text: `Wave ${g.wave} held  +${bonus} gold`, color: '#f4cf6a' });
    g.events.push('won');
  }
}

function restackIfGaps(g: Game, s: number) {
  const cap = SEC_CAP[SEC_KIND[s]];
  const list = posted(g, s);
  if (list.some((d, k) => !d.path.length && Math.abs(d.x - slotX(s, k, cap)) > 1)) restack(g, s);
}

function ageFx(g: Game, dt: number) {
  for (const f of g.fx) f.t += dt;
  g.fx = g.fx.filter((f) => f.t < f.dur);
}

function spawnLike(g: Game, kind: FoeKind): Foe {
  const hp = Math.round(FOE[kind].hp * toughness(g.wave));
  return { id: g.nextId++, kind, hp, max: hp, x: 0, y: 0, state: 'march', sec: -1, tx: 0, t: 0, cd: 1, burn: 0, ladder: -1, carry: 0, hit: 0 };
}

/** At the foot of the wall: climb if there's a way, else wait. */
function arrive(g: Game, f: Foe) {
  if (breached(g, f.sec) || (f.sec === 3 && gateOpen(g))) { f.state = 'through'; return; }
  const l = g.ladders.find((q) => q.sec === f.sec && Math.abs(q.x - f.x) < 30);
  if (l) { climbOn(g, f, l); return; }
  const t = g.foes.find((o) => o.kind === 'siege' && o.state === 'docked' && o.sec === f.sec);
  if (t) { f.x = t.x; f.state = 'climb'; f.t = 1.4; return; }
  f.state = 'wait'; f.t = 0.5 + g.rnd(); f.y = BASE_Y + (g.rnd() - 0.5) * 14;
}
function climbOn(g: Game, f: Foe, l: Ladder) {
  f.state = 'climb'; f.ladder = l.id; f.x = l.x; f.y = BASE_Y;
  // one after another, not all at once
  f.t = 2.6 + l.climbers * 1.1;
  l.climbers++;
}
function onTop(g: Game, f: Foe) {
  if (breached(g, f.sec)) { f.state = 'yard'; f.y = YARD_Y; return; }
  f.state = 'wall'; f.y = WALK_Y + (g.rnd() - 0.5) * 8; f.t = 2.5; f.cd = 1.3; // a moment to find their feet
  f.x = Math.max(f.sec * SEC_W + 8, Math.min((f.sec + 1) * SEC_W - 8, f.x));
  g.events.push('onWall');
}

// small delayed effects (arrows landing, stones falling), kept beside the game rather than in it
const pending = new WeakMap<Game, { t: number; fn: () => void }[]>();
function later(g: Game, t: number, fn: () => void) {
  const l = pending.get(g) ?? [];
  l.push({ t, fn });
  pending.set(g, l);
}

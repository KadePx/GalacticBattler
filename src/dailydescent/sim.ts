// Daily Descent rules. The whole dungeon is drawn from the day, so everyone sees the same map: one
// room, then two doors at each depth, then the boss. A run is a plain list of actions; every roll is
// seeded by the day and the whole action history before it, so a run replays exactly (the server
// re-checks it) but the dice never carry over from one player's path to another's.
// Pure and deterministic: no Date, no Math.random, only + - * / and rounding.
import { rng } from '../daily/day';

export const ROOMS = 10;
export const START_HP = 24;
export const POTION_HEAL = 7;
export const BOSS_BONUS = 175;
export const HP_POINTS = 10;
/** What holding the boss's weakness takes off each round of the boss fight. */
export const WEAK_CUT = 3;
export const NEAR_DEATH = 4;
export const OFFER_HEAL = 6;

export type Kind = 'monster' | 'chest' | 'trap' | 'spring' | 'shrine' | 'merchant' | 'boss';

export interface Ware { id: string; price: number } // a relic id, 'potion' or 'item' (the boss's weakness)

export interface Room {
  kind: Kind;
  v: number; // which description to show
  name: string; icon: string;
  power: number; // monster / boss
  gold: number; // monster purse, chest, trap search, spring dive, boss hoard (before the room's roll)
  dmg: number; // chest trap / trap room damage
  heal: number; // spring
  bless: number; // shrine: chance of a blessing
  cost: number; // shrine offering
  wares: Ware[]; // merchant
  item: boolean; // holds the boss's weakness
}

export interface Boss { name: string; icon: string; item: string; itemName: string; power: number }
export interface Dungeon { boss: Boss; rooms: Room[][]; start: [number, number] } // rooms[depth]: one room at depth 0 and 9, two doors between

export const BOSSES: Omit<Boss, 'power'>[] = [
  { name: 'The Gravewyrm', icon: '🐉', item: '🔥', itemName: 'fire flask' },
  { name: 'The Sunken King', icon: '🔱', item: '🧂', itemName: 'sack of grave-salt' },
  { name: 'The Pale Warden', icon: '🗿', item: '🔨', itemName: 'rune hammer' },
  { name: 'The Many-Eyed', icon: '👁️', item: '🪞', itemName: 'mirror shard' },
  { name: 'The Hollow Saint', icon: '🕯️', item: '🔔', itemName: 'grave bell' },
];

export const BEASTS: [string, string][][] = [
  [['Cave Rat', '🐀'], ['Gloom Bat', '🦇'], ['Mossy Slime', '🟢'], ['Tunnel Goblin', '👺']],
  [['Bone Rattler', '💀'], ['Ash Hound', '🐺'], ['Bog Lurker', '🐸'], ['Spore Shambler', '🍄']],
  [['Rust Knight', '🛡️'], ['Cinder Wraith', '👻'], ['Deep Troll', '🧌'], ['Crypt Spider', '🕷️']],
];

export interface Relic { icon: string; name: string; text: string; price: number }
export const RELICS: Record<string, Relic> = {
  fang: { icon: '🧛', name: 'Vampire Fang', text: 'Heal 2 after every fight you win', price: 30 },
  thorns: { icon: '🌵', name: 'Thorn Mail', text: 'Fights hurt 1 less; beaten foes drop +5 gold', price: 35 },
  greed: { icon: '💍', name: 'Greed Ring', text: '+50% gold from everything, but every wound cuts 1 deeper', price: 25 },
  cloak: { icon: '🌑', name: 'Shadow Cloak', text: 'Sneaking works far more often', price: 25 },
  clover: { icon: '🍀', name: 'Lucky Clover', text: 'Traps spring half as often; searches go better', price: 25 },
  beads: { icon: '📿', name: 'Prayer Beads', text: 'Shrines always bless you', price: 20 },
  blade: { icon: '🗡️', name: 'Keen Blade', text: '+2 attack: every fight hurts 2 less', price: 45 },
  heart: { icon: '🫀', name: 'Heartstone', text: '+5 max health, and heals 5 now', price: 35 },
  writ: { icon: '📜', name: 'Bounty Writ', text: '+15 gold for every monster you beat', price: 25 },
};
const RELIC_IDS = Object.keys(RELICS);

const blank = (kind: Kind, v: number): Room => ({
  kind, v, name: '', icon: '', power: 0, gold: 0, dmg: 0, heal: 0, bless: 0, cost: 0, wares: [], item: false,
});

export function makeDungeon(day: string): Dungeon {
  const r = rng(`descent:${day}`);
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const b = BOSSES[int(0, BOSSES.length - 1)];
  const boss: Boss = { ...b, power: int(13, 15) };

  // the layout first: which kind of room behind each door
  const kinds: Kind[][] = [];
  const filler = (d: number): Kind => {
    const x = r();
    return x < 0.5 ? 'monster' : x < 0.77 ? 'chest' : d >= 2 && x < 0.95 ? 'trap' : 'monster';
  };
  for (let d = 0; d < ROOMS; d++) {
    if (d === 0) kinds.push([r() < 0.6 ? 'monster' : 'chest']);
    else if (d === ROOMS - 1) kinds.push(['boss']);
    else {
      const a = filler(d);
      let c = filler(d);
      if (c === a && a !== 'monster') c = filler(d);
      kinds.push([a, c]);
    }
  }
  const place = (k: Kind, lo: number, hi: number) => {
    for (let tries = 0; tries < 20; tries++) {
      const d = int(lo, hi), door = int(0, 1);
      const here = kinds[d][door];
      if (here === 'merchant' || here === 'shrine' || here === 'spring') continue;
      if (kinds[d][1 - door] === k) continue;
      kinds[d][door] = k;
      return;
    }
  };
  place('merchant', 2, 5);
  place('shrine', 4, 7);
  place('spring', 2, 7);
  if (r() < 0.5) place('spring', 5, 8);
  if (r() < 0.35) place('shrine', 1, 3);

  // the boss's weakness, in one or two rooms
  const holders: [number, number][] = [];
  const nHold = r() < 0.2 ? 2 : 1;
  for (let tries = 0; holders.length < nHold && tries < 30; tries++) {
    const d = int(1, 7), door = int(0, 1);
    if (holders.some(([hd]) => Math.abs(hd - d) < 2)) continue;
    const k = kinds[d][door];
    if (k === 'spring' || k === 'shrine') continue;
    if (k === 'trap') kinds[d][door] = r() < 0.6 ? 'monster' : 'chest';
    holders.push([d, door]);
  }

  const rooms: Room[][] = [];
  const rooms0 = (d: number) => rooms[d]?.[0]?.name;
  kinds.forEach((row, d) => { rooms[d] = []; row.forEach((k, door) => { rooms[d].push(build(k, d, door)); }); });
  function build(k: Kind, d: number, door: number): Room {
    const room = blank(k, int(0, 3));
    const holds = holders.some(([hd, hdoor]) => hd === d && hdoor === door);
    switch (k) {
      case 'monster': {
        const tier = d < 3 ? 0 : d < 6 ? 1 : 2;
        let [name, icon] = BEASTS[tier][int(0, 3)];
        if (door === 1 && rooms0(d) === name) [name, icon] = BEASTS[tier][(BEASTS[tier].findIndex((x) => x[0] === name) + 1) % 4];
        room.name = name; room.icon = icon;
        room.power = Math.round(3.5 + d * 0.45 + r() * 3) + (holds ? 5 : 0);
        room.gold = Math.round(4 + room.power * (2.5 + r() * 2.5));
        room.item = holds;
        break;
      }
      case 'chest':
        room.gold = Math.round(18 + d * 6 + r() * 16);
        room.dmg = 3 + Math.floor(d / 3) + int(0, 1);
        room.item = holds;
        break;
      case 'trap':
        room.dmg = 2 + Math.floor(d / 3) + int(0, 1);
        room.gold = Math.round(15 + d * 4 + r() * 14);
        break;
      case 'spring':
        room.heal = int(7, 10);
        room.gold = Math.round(22 + d * 4 + r() * 16);
        break;
      case 'shrine':
        room.bless = [0.75, 0.55, 0.4][int(0, 2)];
        room.cost = int(5, 8) * 5;
        break;
      case 'merchant': {
        const pool = [...RELIC_IDS];
        for (let i = 0; i < 3; i++) {
          const id = pool.splice(int(0, pool.length - 1), 1)[0];
          room.wares.push({ id, price: RELICS[id].price + int(-1, 2) * 5 });
        }
        room.wares.push({ id: 'potion', price: int(5, 7) * 5 });
        if (holds) { room.item = true; room.wares.unshift({ id: 'item', price: int(8, 11) * 5 }); }
        break;
      }
      case 'boss':
        room.name = boss.name; room.icon = boss.icon; room.power = boss.power;
        room.gold = int(8, 14) * 5;
        break;
    }
    return room;
  }
  const st = situations(rooms[0][0]);
  const [, sa, sb] = st[int(0, st.length - 1)];
  return { boss, rooms, start: [sa, sb] };
}

// ---------- what you find when you walk in ----------
// The map shows what is behind each door; how it lies (asleep or watching, scraps or a hoard, a clean
// lock or an oily one) is only rolled when you step through, from your own path.
export const ALERT = [{ p: 0.35, sneak: 0.9 }, { p: 0.4, sneak: 0.75 }, { p: 0.25, sneak: 0.3 }]; // asleep, restless, watching
export const HOARD = [{ p: 0.4, x: 0.3 }, { p: 0.35, x: 1 }, { p: 0.25, x: 2.6 }]; // scraps, a purse, a hoard
export const LOCK = [{ p: 0.3, t: 0.1 }, { p: 0.4, t: 0.5 }, { p: 0.3, t: 0.9 }]; // clean, scratched, oily
export const PURSE = [{ p: 0.5, x: 0.6 }, { p: 0.5, x: 1.4 }]; // light, heavy
export const PLATE = [{ p: 0.45, q: 0.7 }, { p: 0.55, q: 0.35 }]; // one plate in plain sight, a floor of plates

/** The ways a room can lie when you walk in: [chance, a, b]. */
export function situations(room: Room): [number, number, number][] {
  const out: [number, number, number][] = [];
  if (room.kind === 'monster') ALERT.forEach((a, i) => HOARD.forEach((h, j) => out.push([a.p * h.p, i, j])));
  else if (room.kind === 'chest') LOCK.forEach((a, i) => PURSE.forEach((h, j) => out.push([a.p * h.p, i, j])));
  else if (room.kind === 'trap') PLATE.forEach((a, i) => out.push([a.p, i, 0]));
  else out.push([1, 0, 0]);
  return out;
}

// ---------- the run ----------
export type Phase = 'choose' | 'door' | 'dead' | 'out';
/** Room marks: g clean, y hurt, r near death, x died, b boss beaten. */
export interface State {
  hp: number; maxHp: number; atk: number; def: number; gold: number; potions: number;
  relics: string; // comma list of relic ids
  item: boolean; // holding the boss's weakness
  depth: number; door: number; phase: Phase;
  bossRound: number; // 1 after the first exchange with the boss
  hurt: number; // damage taken in this room
  bought: string; // merchant: ids bought in this room
  sa: number; sb: number; // how this room lies (see situations)
  marks: string; boss: boolean; fled: boolean;
}
export const newState = (d: Dungeon): State => ({
  hp: START_HP, maxHp: START_HP, atk: 3, def: 0, gold: 0, potions: 1, relics: '', item: false,
  depth: 0, door: 0, phase: 'choose', bossRound: 0, hurt: 0, bought: '', sa: d.start[0], sb: d.start[1], marks: '', boss: false, fled: false,
});
export const has = (s: State, relic: string) => s.relics.split(',').includes(relic);
export const roomOf = (d: Dungeon, s: State) => d.rooms[s.depth][s.door];

/** What one action did, for the story and the effects. */
export interface Ev {
  a: string; depth: number; door: number; kind: Kind | 'potion' | 'door' | 'escape';
  tag: string; // which outcome
  dmg: number; gold: number; heal: number;
  short: number; // died: how many HP short you were
  hp: number; // after
  flavor: number; // 0..1, picks the words
  got: boolean; // picked up the boss's weakness
}
export interface Run { s: State; actions: string[]; events: Ev[]; bad: boolean }

interface Branch { p: number; s: State; tag: string; dmg: number; gold: number; heal: number; short: number }

const FIGHT: [number, number][] = [[-1, 0.2], [0, 0.35], [1, 0.25], [3, 0.2]];
/** The boss swings wilder: a lucky exchange or a crushing one. */
export const BOSS_FIGHT: [number, number][] = [[-3, 0.25], [0, 0.3], [2, 0.25], [5, 0.2]];

export function fightBase(room: Room, s: State): number {
  const boss = room.kind === 'boss';
  return Math.max(boss ? 1 : 0, room.power - s.atk - s.def - (has(s, 'thorns') ? 1 : 0) - (boss && s.item ? WEAK_CUT : 0));
}
/** The wound a fight is expected to cost (before relics that change wounds, like the Greed Ring). */
export function fightAvg(room: Room, s: State): number {
  const boss = room.kind === 'boss', base = fightBase(room, s);
  return (boss ? BOSS_FIGHT : FIGHT).reduce((t, [k, p]) => t + p * Math.max(boss ? 1 : 0, base + k), 0);
}
export const sneakChance = (s: State) => Math.min(0.95, ALERT[s.sa].sneak + (has(s, 'cloak') ? 0.3 : 0));
export const chestTrap = (s: State) => (has(s, 'clover') ? LOCK[s.sa].t / 2 : LOCK[s.sa].t);
export const searchChance = (s: State) => Math.min(0.9, PLATE[s.sa].q + (has(s, 'clover') ? 0.25 : 0));
/** Gold on offer in this room, as it lies. */
export const lootOf = (room: Room, s: State) =>
  room.kind === 'monster' ? Math.round(room.gold * HOARD[s.sb].x) : room.kind === 'chest' ? Math.round(room.gold * PURSE[s.sb].x) : room.gold;
export const blessChance = (room: Room, s: State) => (has(s, 'beads') ? 1 : room.bless);

/** Every action you could take now. */
export function legal(d: Dungeon, s: State): string[] {
  if (s.phase === 'dead' || s.phase === 'out') return [];
  const out: string[] = [];
  if (s.phase === 'door') {
    const next = s.depth + 1;
    if (next === ROOMS - 1) out.push('B'); else out.push('L', 'R');
    out.push('escape');
  } else {
    const room = roomOf(d, s);
    switch (room.kind) {
      case 'monster': out.push('fight', 'sneak'); break;
      case 'chest': out.push('open', 'leave'); break;
      case 'trap': out.push('dash', 'search'); break;
      case 'spring': out.push('drink', 'bottle', 'dive'); break;
      case 'shrine': out.push('pray'); if (s.gold >= room.cost) out.push('offer'); out.push('leave'); break;
      case 'merchant':
        for (const w of room.wares) if (s.gold >= w.price && !s.bought.split(',').includes(w.id)) out.push('buy:' + w.id);
        out.push('leave');
        break;
      case 'boss': if (s.bossRound) out.push('strike', 'flee'); else out.push('fight'); break;
    }
  }
  if (s.potions > 0 && s.hp < s.maxHp) out.push('potion');
  return out;
}

function hurt(s: State, n: number): [number, number] {
  if (n <= 0) return [0, 0];
  if (has(s, 'greed')) n += 1;
  const short = n >= s.hp ? n - s.hp + 1 : 0;
  s.hurt += Math.min(n, s.hp);
  s.hp = Math.max(0, s.hp - n);
  return [n, short];
}
const earn = (s: State, n: number) => { const g = has(s, 'greed') ? Math.round(n * 1.5) : n; s.gold += g; return g; };
const heal = (s: State, n: number) => { const b = s.hp; s.hp = Math.min(s.maxHp, s.hp + n); return s.hp - b; };

/** Close the room you're in: mark it, then on to the doors (or the end). */
function closeRoom(s: State) {
  if (s.hp <= 0) { s.phase = 'dead'; s.marks += 'x'; return; }
  s.marks += s.boss ? 'b' : s.hurt === 0 ? 'g' : s.hp <= NEAR_DEATH ? 'r' : 'y';
  s.hurt = 0; s.bought = '';
  s.phase = s.boss || s.fled ? 'out' : 'door';
}

/** Every way an action can turn out, with its chance. Null if it isn't allowed now. */
export function branches(d: Dungeon, s0: State, a: string): Branch[] | null {
  if (!legal(d, s0).includes(a)) return null;
  const one = (f: (s: State, b: Branch) => void, p = 1, tag = a): Branch => {
    const s = { ...s0 };
    const b: Branch = { p, s, tag, dmg: 0, gold: 0, heal: 0, short: 0 };
    f(s, b);
    return b;
  };
  const wound = (s: State, b: Branch, n: number) => { const [dmg, short] = hurt(s, n); b.dmg += dmg; b.short = short; };

  if (a === 'potion') return [one((s, b) => { s.potions--; b.heal = heal(s, POTION_HEAL); })];
  if (s0.phase === 'door') {
    if (a === 'escape') return [one((s) => { s.phase = 'out'; })];
    const door = a === 'R' ? 1 : 0;
    return situations(d.rooms[s0.depth + 1][door]).map(([p, sa, sb]) =>
      one((s) => { s.depth++; s.door = door; s.phase = 'choose'; s.sa = sa; s.sb = sb; }, p, `${sa}${sb}`));
  }
  const room = roomOf(d, s0);
  switch (room.kind) {
    case 'monster': {
      if (a === 'fight') {
        const base = fightBase(room, s0);
        return FIGHT.map(([k, p]) => one((s, b) => {
          wound(s, b, Math.max(0, base + k));
          if (s.hp > 0) {
            b.gold = earn(s, lootOf(room, s) + (has(s, 'thorns') ? 5 : 0) + (has(s, 'writ') ? 15 : 0));
            if (has(s, 'fang')) b.heal = heal(s, 2);
            if (room.item) s.item = true;
          }
          closeRoom(s);
        }, p));
      }
      const c = sneakChance(s0);
      return [
        one((s) => closeRoom(s), c, 'slip'),
        one((s, b) => { wound(s, b, Math.max(1, room.power - s.def)); closeRoom(s); }, 1 - c, 'seen'),
      ];
    }
    case 'chest': {
      if (a === 'leave') return [one((s) => closeRoom(s))];
      const t = chestTrap(s0);
      const loot = (s: State, b: Branch) => { if (s.hp > 0) { b.gold = earn(s, lootOf(room, s)); if (room.item) s.item = true; } closeRoom(s); };
      return [
        one((s, b) => loot(s, b), 1 - t, 'safe'),
        one((s, b) => { wound(s, b, room.dmg); loot(s, b); }, t, 'trapped'),
      ];
    }
    case 'trap': {
      if (a === 'dash') {
        const late = has(s0, 'clover') ? 0.15 : 0.35;
        return [
          one((s, b) => { wound(s, b, room.dmg - 1); closeRoom(s); }, 1 - late, 'dash'),
          one((s, b) => { wound(s, b, room.dmg); closeRoom(s); }, late, 'dash-bad'),
        ];
      }
      const q = searchChance(s0);
      return [
        one((s, b) => { b.gold = earn(s, room.gold); closeRoom(s); }, q, 'found'),
        one((s, b) => { wound(s, b, room.dmg + 4); closeRoom(s); }, 1 - q, 'sprung'),
      ];
    }
    case 'spring':
      if (a === 'drink') return [one((s, b) => { b.heal = heal(s, room.heal); closeRoom(s); })];
      if (a === 'bottle') return [one((s) => { s.potions++; closeRoom(s); })];
      return [
        one((s, b) => { b.gold = earn(s, room.gold); closeRoom(s); }, 0.5, 'dive'),
        one((s, b) => { wound(s, b, 3); if (s.hp > 0) b.gold = earn(s, room.gold); closeRoom(s); }, 0.5, 'leeches'),
      ];
    case 'shrine': {
      if (a === 'leave') return [one((s) => closeRoom(s))];
      if (a === 'offer') return [one((s, b) => { s.gold -= room.cost; b.heal = heal(s, OFFER_HEAL); closeRoom(s); })];
      const p = blessChance(room, s0);
      const out = [
        one((s, b) => { s.maxHp += 3; b.heal = heal(s, 5); closeRoom(s); }, p / 4, 'vigor'),
        one((s) => { s.atk += 1; closeRoom(s); }, p / 4, 'might'),
        one((s, b) => { b.gold = earn(s, 40); closeRoom(s); }, p / 4, 'fortune'),
        one((s) => { s.def += 1; closeRoom(s); }, p / 4, 'ward'),
      ];
      if (p < 1) out.push(
        one((s, b) => { wound(s, b, 5); closeRoom(s); }, (1 - p) / 3, 'wound'),
        one((s, b) => { b.gold = -Math.floor(s.gold / 2); s.gold += b.gold; closeRoom(s); }, (1 - p) / 3, 'tithe'),
        one((s) => { s.atk = Math.max(0, s.atk - 1); closeRoom(s); }, (1 - p) / 3, 'weak'),
      );
      return out;
    }
    case 'merchant': {
      if (a === 'leave') return [one((s) => closeRoom(s))];
      const id = a.slice(4);
      const w = room.wares.find((x) => x.id === id)!;
      return [one((s, b) => {
        s.gold -= w.price;
        b.gold = -w.price;
        s.bought = s.bought ? `${s.bought},${id}` : id;
        if (id === 'potion') s.potions++;
        else if (id === 'item') s.item = true;
        else {
          s.relics = s.relics ? `${s.relics},${id}` : id;
          if (id === 'blade') s.atk += 2;
          if (id === 'heart') { s.maxHp += 5; b.heal = heal(s, 5); }
        }
      }, 1, 'buy')];
    }
    case 'boss': {
      if (a === 'flee') return [one((s) => { s.fled = true; closeRoom(s); })];
      const base = fightBase(room, s0);
      return BOSS_FIGHT.map(([k, p]) => one((s, b) => {
        wound(s, b, Math.max(1, base + k));
        if (a === 'fight') { s.bossRound = 1; if (s.hp <= 0) closeRoom(s); }
        else { if (s.hp > 0) { s.boss = true; b.gold = earn(s, room.gold); } closeRoom(s); }
      }, p));
    }
  }
}

export function newRun(d: Dungeon): Run {
  return { s: newState(d), actions: [], events: [], bad: false };
}

/** Take an action. The roll is seeded by the day and every action so far, this one included. */
export function act(day: string, d: Dungeon, run: Run, a: string): boolean {
  const bs = branches(d, run.s, a);
  if (!bs) return false;
  const kind: Ev['kind'] = a === 'potion' ? 'potion' : a === 'escape' ? 'escape' : run.s.phase === 'door' ? 'door' : roomOf(d, run.s).kind;
  const depth = run.s.depth, door = run.s.door;
  run.actions.push(a);
  const g = rng(`descent:${day}:${run.actions.join(',')}`);
  const roll = g();
  let pick = bs[bs.length - 1];
  let acc = 0;
  for (const b of bs) { acc += b.p; if (roll < acc) { pick = b; break; } }
  const got = !run.s.item && pick.s.item;
  run.s = pick.s;
  run.events.push({ a, depth, door, kind, tag: pick.tag, dmg: pick.dmg, gold: pick.gold, heal: pick.heal, short: pick.short, hp: pick.s.hp, flavor: g(), got });
  return true;
}

/** Rebuild a run from its actions. Stops at the first action that isn't allowed and sets `bad`. */
export function replay(day: string, d: Dungeon, actions: unknown): Run {
  const run = newRun(d);
  if (!Array.isArray(actions)) { run.bad = true; return run; }
  for (const a of actions) {
    if (typeof a !== 'string' || !act(day, d, run, a)) { run.bad = true; break; }
  }
  return run;
}

export const over = (s: State) => s.phase === 'dead' || s.phase === 'out';
/** Climbing out now would be worth this. */
export const worth = (s: State) => s.gold + HP_POINTS * s.hp + (s.boss ? BOSS_BONUS : 0);
export const score = (s: State) => (s.phase === 'out' ? worth(s) : 0);
/** The room the run ended in, 1-based. */
export const endRoom = (s: State) => s.depth + 1;

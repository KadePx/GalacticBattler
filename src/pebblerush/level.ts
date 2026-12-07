// Pebble Rush levels: a road split in two lanes, then the Warden.
//  Left lane: mudling hordes to shoot down (and push through), with + gates that grow when hit.
//  Right lane: barrels to shoot open for better slings, and pebble barrels that grow with every hit.
// Pure and seeded, so level n is the same road for everyone.

export const ROAD_HALF = 5; // the road runs from x = -5 to 5
export const LANE_X = 2.55; // lane centres at -2.55 (left) and 2.55 (right)
export const LANE_HALF = 2.3;

export interface Weapon { name: string; dmg: number; size: number; color: number }
export const WEAPONS: Weapon[] = [
  { name: 'Slingshot', dmg: 1, size: 0.15, color: 0x6f6a62 },
  { name: 'Twin sling', dmg: 2, size: 0.17, color: 0x7d6a5a },
  { name: 'Boulder sling', dmg: 3, size: 0.22, color: 0x5b5650 },
  { name: 'Ember sling', dmg: 5, size: 0.22, color: 0xff7a3c },
  { name: 'Star sling', dmg: 8, size: 0.24, color: 0xffd34d },
];

export interface Gate { kind: 'gate'; s: number; v: number }
export interface Horde { kind: 'horde'; s: number; n: number }
export type Reward = { type: 'weapon' } | { type: 'units'; v: number } | { type: 'rate' };
export interface Barrel { kind: 'barrel'; s: number; hp: number; reward: Reward }
export type Item = Gate | Horde | Barrel;
export interface Level { n: number; len: number; items: Item[]; boss: number }

/** Stones a second for a crowd of n: more pebbles, more slings. */
export const shotsPerSec = (n: number, rate: number) => (1.6 + 0.07 * Math.min(n, 100)) * rate;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeLevel(n: number): Level {
  const r = rng(n * 7919 + 17);
  const between = (a: number, b: number) => a + r() * (b - a);
  const hard = Math.min(n, 25); // difficulty stops climbing after level 25

  const items: Item[] = [];
  // a reference player: opens the weapon barrels, spends the rest of the run on the left
  let U = 12, tier = 0, rate = 1;
  const dmg = () => WEAPONS[Math.min(tier, WEAPONS.length - 1)].dmg;
  const dps = () => shotsPerSec(U, rate) * dmg();
  const WINDOW = 3.6; // seconds a target is in range before you reach it

  let s = 30;
  const beats = 7 + Math.min(Math.floor(n / 2), 7);
  for (let i = 0; i < beats; i++) {
    const weaponTurn = i % 3 === 0 && tier < WEAPONS.length - 1;

    // left lane: a + gate, then a horde behind it
    const gv = Math.max(3, Math.round(U * between(0.2, 0.35)));
    items.push({ kind: 'gate', s, v: gv });
    const hn = Math.max(5, Math.round(dps() * WINDOW * between(0.75, 1.05) + U * between(0.2, 0.4 + hard * 0.015)));
    if (i > 0 || n > 1) items.push({ kind: 'horde', s: s + 9, n: hn });

    // right lane: a barrel beside them
    const reward: Reward = weaponTurn ? { type: 'weapon' } : r() < 0.45 ? { type: 'rate' } : { type: 'units', v: Math.max(2, Math.round(U * between(0.08, 0.15))) };
    const hp = Math.max(6, Math.round(dps() * between(1.6, 2.6) * (1 + hard * 0.02)));
    items.push({ kind: 'barrel', s: s + 4, hp, reward });

    if (weaponTurn) tier++;
    else {
      const grown = gv + shotsPerSec(U, rate) * 2.5;
      const left = i > 0 || n > 1 ? Math.max(0, hn - dps() * WINDOW) : 0;
      U = Math.max(5, U + grown - left);
    }
    s += between(30, 36);
  }
  const len = s + 16;
  const ease = n === 1 ? 0.6 : n === 2 ? 0.8 : 1; // the first two Wardens go easy
  const boss = Math.max(20, Math.round((U * 1.0 + dps() * 3) * (0.75 + hard * 0.02) * ease));
  items.sort((a, b) => a.s - b.s);
  return { n, len, items, boss };
}

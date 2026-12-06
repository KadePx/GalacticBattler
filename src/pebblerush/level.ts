// Pebble Rush levels: a road of gates, crates and mudling squads, then the Warden.
// Pure and seeded, so level n is the same road for everyone.

export type Op = '+' | '-' | 'x' | '/';
export interface Choice { op: Op; v: number }
export interface Gate { kind: 'gate'; s: number; l: Choice; r: Choice }
export type Reward = { type: 'units'; v: number } | { type: 'power' } | { type: 'rate' };
export interface Crate { kind: 'crate'; s: number; x: number; hp: number; reward: Reward }
export interface Squad { kind: 'squad'; s: number; n: number }
export type Item = Gate | Crate | Squad;
export interface Level { n: number; len: number; items: Item[]; boss: number }

export const ROAD_HALF = 5; // the road runs from x = -5 to 5

export function apply(c: Choice, n: number): number {
  switch (c.op) {
    case '+': return n + c.v;
    case '-': return Math.max(0, n - c.v);
    case 'x': return n * c.v;
    case '/': return Math.floor(n / c.v);
  }
}

export function label(c: Choice): string {
  return { '+': '+', '-': '−', x: '×', '/': '÷' }[c.op] + c.v;
}

export const good = (c: Choice) => c.op === '+' || c.op === 'x';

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
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const between = (a: number, b: number) => a + r() * (b - a);
  const hard = Math.min(n, 25); // difficulty stops climbing after level 25

  const items: Item[] = [];
  let exp = 12; // the crowd a sensible run has at this point
  let s = 34;
  const beats = 8 + Math.min(Math.floor(n / 2), 8);
  let sinceSquad = 0;

  for (let i = 0; i < beats; i++) {
    const roll = r();
    if (i > 1 && (sinceSquad >= 2 || (roll < 0.3 && sinceSquad >= 1))) {
      const k = Math.max(4, Math.round(exp * between(0.4, 0.55 + hard * 0.012)));
      items.push({ kind: 'squad', s, n: k });
      exp = Math.max(1, exp - k);
      sinceSquad = 0;
      s += between(30, 36);
      continue;
    }
    sinceSquad++;
    if (i > 0 && roll > 0.72) {
      // a crate on one side, a gate pair follows right behind it
      const reward: Reward = r() < 0.5 ? { type: 'units', v: Math.max(6, Math.round(exp * between(0.25, 0.45))) } : pick<Reward>([{ type: 'power' }, { type: 'rate' }]);
      const hp = Math.round(between(14, 24) + hard * 2.6);
      items.push({ kind: 'crate', s, x: pick([-2.6, 2.6]), hp, reward });
      s += between(16, 20);
    }
    // the gate pair
    let best: Choice;
    if (exp < 30 || r() < 0.55) best = { op: '+', v: Math.max(4, Math.round(exp * between(0.35, 0.9)) + 2) };
    else best = { op: 'x', v: exp < 90 && r() < 0.3 ? 3 : 2 };
    if (best.op === 'x' && exp > 260) best = { op: '+', v: Math.round(exp * 0.25) };
    let worse: Choice;
    const w = r();
    if (n <= 2 && w < 0.5) worse = { op: '+', v: Math.max(2, Math.round(best.op === '+' ? best.v * 0.4 : exp * 0.3)) };
    else if (w < 0.6) worse = { op: '-', v: Math.max(3, Math.round(exp * between(0.25, 0.55))) };
    else if (w < 0.8 && exp > 12) worse = { op: '/', v: 2 };
    else worse = { op: '+', v: Math.max(2, Math.round(exp * between(0.1, 0.25))) };
    // sometimes the bigger-looking number is the worse one
    if (best.op === 'x' && worse.op === '+' && worse.v >= exp) worse.v = Math.max(2, exp - 4);
    const left = r() < 0.5;
    items.push({ kind: 'gate', s, l: left ? best : worse, r: left ? worse : best });
    exp = Math.max(apply(best, exp), apply(worse, exp));
    s += between(26, 32);
  }
  const len = s + 18;
  const boss = Math.max(15, Math.round(exp * (0.4 + hard * 0.025)));
  return { n, len, items, boss };
}

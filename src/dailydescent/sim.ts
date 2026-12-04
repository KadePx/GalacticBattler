// Daily Descent rules: the day's ten rooms and what each choice does. Every roll comes from the day,
// the room and the choice, so the same choices always end the same way, for everyone, and a run can
// be re-checked from its list of actions.
import { rng } from '../daily/day';

export const ROOMS = 10;

export interface Hero { hp: number; maxHp: number; atk: number; def: number; gold: number; potions: number }
export const newHero = (): Hero => ({ hp: 12, maxHp: 12, atk: 2, def: 0, gold: 0, potions: 1 });

export type Room =
  | { kind: 'monster'; name: string; icon: string; power: number; gold: number; sneak: number; boss?: boolean }
  | { kind: 'chest'; gold: number; trap: number; trapDmg: number }
  | { kind: 'shrine' }
  | { kind: 'merchant'; sword: number; armor: number; potion: number }
  | { kind: 'trap'; dmg: number; gold: number }
  | { kind: 'spring'; heal: number };

const BEASTS: [string, string][][] = [
  [['Cave Rat', '🐀'], ['Gloom Bat', '🦇'], ['Mossy Slime', '🟢'], ['Tunnel Goblin', '👺']],
  [['Bone Rattler', '💀'], ['Ash Hound', '🐺'], ['Bog Lurker', '🐸'], ['Spore Shambler', '🍄']],
  [['Rust Knight', '🛡️'], ['Cinder Wraith', '👻'], ['Deep Troll', '🧌'], ['Crypt Spider', '🕷️']],
];
const BOSSES: [string, string][] = [['The Gravewyrm', '🐉'], ['The Sunken King', '👑'], ['The Pale Warden', '🗿'], ['The Many-Eyed', '👁️']];

export function makeRooms(day: string): Room[] {
  const r = rng(`descent:${day}`);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const shopAt = int(3, 5), shrineAt = int(6, 8);
  const rooms: Room[] = [];
  for (let i = 0; i < ROOMS; i++) {
    const depth = i + 1;
    const tier = Math.min(2, Math.floor(i / 3.4));
    if (i === ROOMS - 1) {
      const [name, icon] = pick(BOSSES);
      rooms.push({ kind: 'monster', name, icon, power: int(9, 11), gold: int(70, 100), sneak: 0.2, boss: true });
      continue;
    }
    if (i === shopAt) { rooms.push({ kind: 'merchant', sword: int(14, 22), armor: int(12, 20), potion: int(6, 10) }); continue; }
    if (i === shrineAt) { rooms.push({ kind: 'shrine' }); continue; }
    const roll = i === 0 ? r() * 0.7 : r();
    if (roll < 0.48) {
      const [name, icon] = pick(BEASTS[tier]);
      const power = Math.round(2 + depth * 0.75 + r() * 2);
      rooms.push({ kind: 'monster', name, icon, power, gold: Math.round(4 + depth * 3.2 + r() * 6), sneak: Math.max(0.3, 0.8 - depth * 0.04 - r() * 0.1) });
    } else if (roll < 0.72) {
      rooms.push({ kind: 'chest', gold: Math.round(6 + depth * 3.5 + r() * 10), trap: Math.min(0.55, 0.15 + depth * 0.035), trapDmg: 2 + Math.floor(depth / 3) });
    } else if (roll < 0.9) {
      rooms.push({ kind: 'trap', dmg: 1 + Math.floor(depth / 3), gold: Math.round(5 + depth * 2.5) });
    } else rooms.push({ kind: 'spring', heal: int(3, 5) });
  }
  return rooms;
}

export interface Choice { id: string; label: string; hint: string; disabled?: boolean }

/** Damage a fight costs: the monster's power less your attack and armor, at least 1. */
export const fightDamage = (m: { power: number }, h: Hero) => [Math.max(1, m.power - h.atk - h.def), Math.max(1, m.power - h.atk - h.def) + 2];

export function choicesFor(room: Room, h: Hero): Choice[] {
  switch (room.kind) {
    case 'monster': {
      const [lo, hi] = fightDamage(room, h);
      return [
        { id: 'fight', label: 'Fight', hint: `take ${lo}–${hi} damage, win ${room.gold} gold` },
        { id: 'sneak', label: 'Sneak past', hint: `${Math.round(room.sneak * 100)}% to slip by; if seen, take ${room.power} damage` },
      ];
    }
    case 'chest':
      return [
        { id: 'open', label: 'Open it', hint: `${room.gold} gold, ${Math.round(room.trap * 100)}% chance of a ${room.trapDmg}-damage trap` },
        { id: 'leave', label: 'Leave it', hint: 'nothing ventured' },
      ];
    case 'trap':
      return [
        { id: 'rush', label: 'Rush through', hint: `take ${room.dmg} damage` },
        { id: 'search', label: 'Search for the trigger', hint: `50%: disarm it and find ${room.gold} gold, else take ${room.dmg + 2}` },
      ];
    case 'spring':
      return [{ id: 'drink', label: 'Drink', hint: `heal ${room.heal}` }];
    case 'shrine':
      return [
        { id: 'pray', label: 'Pray', hint: 'the gods may heal you, bless you, or not care for you at all' },
        { id: 'offer', label: 'Offer 15 gold', hint: 'heal fully, +1 max health', disabled: h.gold < 15 },
        { id: 'leave', label: 'Walk on', hint: '' },
      ];
    case 'merchant':
      return [
        { id: 'sword', label: `Sharper blade (${room.sword} gold)`, hint: '+2 attack', disabled: h.gold < room.sword },
        { id: 'armor', label: `Mail shirt (${room.armor} gold)`, hint: '+1 armor', disabled: h.gold < room.armor },
        { id: 'buy-potion', label: `Potion (${room.potion} gold)`, hint: 'heals 6, drink any time', disabled: h.gold < room.potion },
        { id: 'leave', label: 'Buy nothing', hint: '' },
      ];
  }
}

export const POTION_HEAL = 6;

/** Apply a choice in room i. Returns the story line. Mutates the hero. */
export function resolveChoice(day: string, i: number, room: Room, id: string, h: Hero): string {
  const roll = rng(`descent:${day}:${i}:${id}`)();
  const hurt = (n: number) => { h.hp = Math.max(0, h.hp - n); return n; };
  switch (room.kind) {
    case 'monster': {
      if (id === 'fight') {
        const [lo] = fightDamage(room, h);
        const n = hurt(lo + Math.floor(roll * 3));
        if (h.hp <= 0) return `The ${room.name} lands the last blow.`;
        h.gold += room.gold;
        return `You fell the ${room.name}, taking ${n} damage. +${room.gold} gold.`;
      }
      if (roll < room.sneak) return `You slip past the ${room.name} unseen.`;
      hurt(room.power);
      return h.hp <= 0 ? `The ${room.name} spots you. It is over quickly.` : `The ${room.name} spots you: ${room.power} damage before you get away.`;
    }
    case 'chest':
      if (id === 'leave') return 'You leave the chest alone.';
      h.gold += room.gold;
      if (roll < room.trap) {
        hurt(room.trapDmg);
        return h.hp <= 0 ? 'A needle in the lock. Poisoned.' : `A needle trap! ${room.trapDmg} damage, but ${room.gold} gold inside.`;
      }
      return `${room.gold} gold, and no trap.`;
    case 'trap':
      if (id === 'rush') { hurt(room.dmg); return h.hp <= 0 ? 'The blades were faster.' : `You run the gauntlet: ${room.dmg} damage.`; }
      if (roll < 0.5) { h.gold += room.gold; return `You find the trigger, and someone's lost purse: +${room.gold} gold.`; }
      hurt(room.dmg + 2);
      return h.hp <= 0 ? 'Your hand slips on the trigger.' : `It goes off in your hands: ${room.dmg + 2} damage.`;
    case 'spring': {
      const before = h.hp;
      h.hp = Math.min(h.maxHp, h.hp + room.heal);
      return `Cold, clean water. +${h.hp - before} health.`;
    }
    case 'shrine':
      if (id === 'leave') return 'You walk on.';
      if (id === 'offer') { h.gold -= 15; h.maxHp += 1; h.hp = h.maxHp; return 'The coins vanish. You feel whole, and a little more.'; }
      if (roll < 0.5) { const b = h.hp; h.hp = Math.min(h.maxHp, h.hp + 5); return `Warm light. +${h.hp - b} health.`; }
      if (roll < 0.75) { h.atk += 1; return 'Your blade hums with new purpose: +1 attack.'; }
      hurt(3);
      return h.hp <= 0 ? 'The shrine takes what is left of you.' : 'The shrine takes something from you: 3 damage.';
    case 'merchant':
      if (id === 'sword') { h.gold -= room.sword; h.atk += 2; return 'A keen edge: +2 attack.'; }
      if (id === 'armor') { h.gold -= room.armor; h.def += 1; return 'Heavy, but it will turn a claw: +1 armor.'; }
      if (id === 'buy-potion') { h.gold -= room.potion; h.potions += 1; return 'A red potion, still warm.'; }
      return '"Suit yourself," says the merchant.';
  }
}

/** Actions: a choice id for the current room, 'potion', 'deeper' or 'escape'. */
export interface Run { hero: Hero; room: number; phase: 'choose' | 'after' | 'dead' | 'out'; log: string[]; path: string[]; boss: boolean }

export function newRun(): Run {
  return { hero: newHero(), room: 0, phase: 'choose', log: [], path: [], boss: false };
}

export function act(day: string, rooms: Room[], run: Run, a: string): boolean {
  const h = run.hero;
  if (a === 'potion') {
    if (h.potions < 1 || h.hp >= h.maxHp || run.phase === 'dead' || run.phase === 'out') return false;
    h.potions--;
    const b = h.hp;
    h.hp = Math.min(h.maxHp, h.hp + POTION_HEAL);
    run.log.push(`You drink a potion. +${h.hp - b} health.`);
    return true;
  }
  if (run.phase === 'choose') {
    const room = rooms[run.room];
    const c = choicesFor(room, h).find((c) => c.id === a);
    if (!c || c.disabled) return false;
    run.log.push(resolveChoice(day, run.room, room, a, h));
    run.path.push(a);
    if (h.hp <= 0) run.phase = 'dead';
    else if (run.room === ROOMS - 1) {
      run.boss = room.kind === 'monster' && a === 'fight';
      if (run.boss) { h.gold += 50; run.log.push('The way out opens behind the throne. +50 gold for the deed.'); }
      run.phase = 'out';
    } else run.phase = 'after';
    return true;
  }
  if (run.phase === 'after') {
    if (a === 'deeper') { run.room++; run.phase = 'choose'; return true; }
    if (a === 'escape') { run.phase = 'out'; run.log.push(`You climb back to daylight with ${h.gold} gold.`); return true; }
  }
  return false;
}

/** Rebuild a run from its saved actions. */
export function replay(day: string, rooms: Room[], actions: string[]): Run {
  const run = newRun();
  for (const a of actions) act(day, rooms, run, a);
  return run;
}

export const score = (run: Run) => (run.phase === 'out' ? run.hero.gold : 0);

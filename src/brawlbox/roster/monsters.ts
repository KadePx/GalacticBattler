// Brawlbox roster: Monsters. Stats only (no three.js). Custom models for these ids live in ../looks/monsters.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['goblin', 'Goblin Gang', '👺', 18, 24, 6, 0.8, 0, 5.6, 0.32, {}, { b: 'man', s: 0.7, w: 'dagger', skin: 0x7fb04a, c: 0x5b4636 }],
  ['gobarcher', 'Goblin Slingers', '🪃', 14, 20, 7, 1.5, 20, 5.4, 0.32, { shot: 'rock' }, { b: 'man', s: 0.7, w: 'bow', skin: 0x7fb04a, c: 0x5b4636 }],
  ['orc', 'Orc Warriors', '💪', 7, 150, 20, 1.1, 0, 4.4, 0.48, { armor: 0.15 }, { b: 'man', s: 1.2, w: 'axe', h: 'horns', skin: 0x5f8a3c, c: 0x4a3b2c }],
  ['kobold', 'Bomb Goblins', '💣', 8, 30, 0, 1, 0, 7.5, 0.34, { kamikaze: true, boom: 110, splash: 4, siege: 3 }, { b: 'man', s: 0.7, w: 'bomb', skin: 0x7fb04a, c: 0x8a2a2a }],
  ['troll', 'Trolls', '🧟‍♂️', 2, 1100, 70, 1.6, 0, 4, 1.1, { regen: 40, splash: 2.2, knock: 2 }, { b: 'man', s: 2.1, w: 'club', skin: 0x6f9a8a, c: 0x4a3b2c }],
  ['ogre', 'Ogres', '🍖', 2, 900, 90, 1.8, 0, 4.2, 1.1, { splash: 2.4, knock: 3, siege: 2 }, { b: 'man', s: 2.2, w: 'hammer', skin: 0xc49a6a, c: 0x6a4a2c }],
  ['minotaur', 'Minotaurs', '🐂', 2, 800, 75, 1.2, 0, 6.6, 1.0, { charge: 3, knock: 3, splash: 1.8 }, { b: 'man', s: 1.9, w: 'axe', h: 'horns', skin: 0x7a4a2c, c: 0x5a3a2c }],
  ['harpy', 'Harpies', '🪶', 8, 50, 11, 0.8, 0, 10, 0.45, { fly: true }, { b: 'bird', s: 0.8, c: 0xb07ac2 }],
  ['cyclops', 'Cyclops', '👁️', 1, 2400, 200, 3.2, 36, 3.6, 1.6, { shot: 'rock', splash: 4.5, knock: 2, siege: 4 }, { b: 'man', s: 3, w: 'club', skin: 0xb8a48a, c: 0x6a4a2c }],
  ['hydra', 'Hydra', '🐉', 1, 3200, 70, 0.6, 3, 3.6, 1.8, { splash: 3, regen: 50, burn: 8 }, { b: 'drake', s: 1.9, c: 0x3f7a5a }],
  ['wyvern', 'Wyverns', '🦎', 3, 380, 34, 1.3, 14, 10, 1.0, { fly: true, shot: 'spit', burn: 12, splash: 2 }, { b: 'drake', s: 1.0, c: 0x6a8a3a }],
  ['dragon', 'Dragon', '🐲', 1, 4200, 150, 1.6, 20, 9.5, 2.2, { fly: true, shot: 'fire', splash: 5.5, burn: 22, armor: 0.4, siege: 2 }, { b: 'drake', s: 2.6, c: 0xb2302a }],
  ['giant', 'Giant', '🦶', 1, 5200, 180, 2.0, 0, 3.8, 2.2, { splash: 3.4, knock: 4, siege: 5 }, { b: 'man', s: 4.2, w: 'club', c: 0x6a4a2c }],
  ['slime', 'Great Slime', '🟢', 1, 900, 30, 1.0, 0, 3.6, 1.3, { split: ['slimelet', 4], regen: 8 }, { b: 'blob', s: 2, c: 0x6fd65a }],
  ['slimelet', 'Slimes', '🫧', 8, 110, 12, 1.0, 0, 4.6, 0.55, { split: ['slimeling', 2] }, { b: 'blob', s: 0.9, c: 0x6fd65a }],
  ['slimeling', 'Slimelings', '💧', 20, 24, 5, 0.8, 0, 5.4, 0.28, {}, { b: 'blob', s: 0.45, c: 0x8fe67a }],
  ['kraken', 'Kraken', '🐙', 1, 6000, 120, 0.8, 5, 2.2, 2.6, { splash: 5, knock: 4, regen: 30, slow: 0.6 }, { b: 'spider', s: 3.6, c: 0x8a3f6a }],
];

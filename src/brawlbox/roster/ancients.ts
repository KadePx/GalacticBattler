// Brawlbox roster: Ancients. Stats only (no three.js). Custom models for these ids live in ../looks/ancients.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['slinger', 'Slingers', '🪨', 14, 22, 7, 1.4, 24, 4.6, 0.36, { shot: 'rock' }, { b: 'man', s: 0.95, skin: 0xc99a6a }],
  ['norseraider', 'Viking Raiders', '🪓', 10, 60, 14, 0.9, 0, 4.8, 0.42, { leech: 0.25 }, { b: 'man', w: 'axe', h: 'horns' }],
  ['legionary', 'Legionaries', '🏛️', 8, 110, 15, 1.0, 0, 3.9, 0.42, { armor: 0.35 }, { b: 'man', w: 'shield', h: 'helm' }],
  ['gladiator', 'Gladiators', '🏟️', 6, 140, 22, 0.8, 1.4, 4.6, 0.42, { slow: 0.5, armor: 0.15 }, { b: 'man', w: 'fork', h: 'helm', c: 0xb07a3a }],
  ['hoplite', 'Spartan Hoplites', '🏺', 6, 180, 26, 1.1, 1.4, 4, 0.44, { armor: 0.4, knock: 0.5 }, { b: 'man', w: 'spear', h: 'mohawk', c: 0xb07a3a }],
  ['samurai', 'Samurai', '🎌', 5, 190, 36, 0.8, 0, 4.4, 0.44, { armor: 0.3, pierce: 0.4 }, { b: 'man', w: 'sword', h: 'horns', c: 0x2e2e38 }],
  ['shinobi', 'Ninja', '🥷', 6, 55, 30, 0.5, 0, 7.6, 0.38, { pierce: 0.6 }, { b: 'man', s: 0.92, w: 'dagger', h: 'hood', c: 0x24242c }],
  ['pythia', 'Oracles', '🔮', 3, 70, 0, 1.3, 15, 4, 0.4, { heal: 26, shot: 'magic' }, { b: 'man', w: 'staff', h: 'hood', c: 0xf0ead8 }],
  ['mongol', 'Mongol Horse Archers', '🏹', 5, 100, 13, 1.2, 28, 9.2, 0.7, { shot: 'arrow', burn: 5 }, { b: 'rider', w: 'bow', h: 'cap' }],
  ['warchariot', 'War Chariots', '🛞', 3, 260, 26, 1.3, 24, 8.4, 1.1, { shot: 'arrow' }, { b: 'cart', s: 1, c: 0xb89a6a }],
  ['icarus', 'Icarians', '🪽', 5, 60, 20, 1.5, 14, 9.5, 0.55, { fly: true, shot: 'bolt', pierce: 0.3 }, { b: 'bird', s: 1.2, c: 0xf2efe6 }],
  ['boltscorpion', 'Scorpions', '🦂', 2, 200, 110, 3.6, 52, 2.4, 1.0, { shot: 'bolt', pierce: 0.9, antiair: 2.5 }, { b: 'cart', w: 'ballista' }],
  ['testudo', 'Testudo', '🐢', 2, 1300, 45, 1.5, 0, 2.6, 1.5, { armor: 0.7, knock: 1, siege: 2 }, { b: 'tank', w: 'drill', s: 1, c: 0xa9adb3 }],
  ['pharaoh', 'Pharaoh', '☀️', 1, 1600, 70, 1.6, 28, 3.8, 1.0, { shot: 'magic', splash: 3.2, burn: 14, armor: 0.3 }, { b: 'man', s: 2, w: 'staff', h: 'crown', c: 0xf0ead8, skin: 0xb8804a }],
  ['landlongship', 'Longship Crew', '⛵', 1, 2800, 70, 1.4, 0, 4.4, 2.6, { splash: 2.6, knock: 2, charge: 2, split: ['norseraider', 10] }, { b: 'cart', s: 3, c: 0x6a4a2c }],
  ['towerelephant', 'Tower Elephant', '🐘', 1, 3800, 120, 1.7, 0, 5.2, 2.3, { splash: 3, knock: 4, charge: 2.5, armor: 0.35, siege: 3 }, { b: 'beast', s: 3.6, c: 0x8d8f96, h: 'horns' }],
  ['trojanhorse', 'Trojan Horse', '🎁', 1, 4200, 90, 2.2, 0, 3, 2.6, { armor: 0.3, siege: 4, knock: 2, splash: 2.6, split: ['hoplite', 8] }, { b: 'beast', s: 5, c: 0x7a5a36 }],
  ['greatsphinx', 'Great Sphinx', '🗿', 1, 5200, 170, 2.2, 0, 3.4, 2.6, { armor: 0.5, splash: 3.4, knock: 3, regen: 20 }, { b: 'beast', s: 4.6, c: 0xd2b27a }],
  ['bronzecolossus', 'Colossus', '🗽', 1, 9500, 420, 3.2, 0, 2.6, 4, { armor: 0.6, splash: 5, knock: 5, siege: 6 }, { b: 'man', s: 7, w: 'sword', h: 'crown', c: 0xb07a3a, skin: 0xb07a3a }],
];

// Brawlbox roster: Seafarers. Stats only (no three.js). Custom models for these ids live in ../looks/seafarers.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['deckhand', 'Pirate Crew', '🏴‍☠️', 12, 48, 9, 0.9, 0, 4.5, 0.4, {}, { b: 'man', w: 'sword', h: 'cap', c: 0x2a2a3a }],
  ['buccaneer', 'Musketeers', '🔫', 8, 50, 30, 3.6, 32, 4, 0.4, { shot: 'bullet', pierce: 0.5 }, { b: 'man', w: 'gun', h: 'feather' }],
  ['harpooner', 'Harpooners', '🪝', 6, 70, 34, 2.8, 28, 4.1, 0.44, { shot: 'bolt', antiair: 2.5, pierce: 0.4 }, { b: 'man', w: 'spear', h: 'cap' }],
  ['powdermonkey', 'Powder Monkeys', '🧨', 8, 28, 0, 1, 0, 7.6, 0.34, { kamikaze: true, boom: 120, splash: 4, siege: 3 }, { b: 'man', s: 0.7, w: 'bomb' }],
  ['diver', 'Deep Divers', '🤿', 4, 380, 30, 1.3, 0, 3, 0.55, { armor: 0.6 }, { b: 'bot', s: 1.2, c: 0xb8a070, h: 'bucket' }],
  ['bosun', 'Anchor Brutes', '⚓', 2, 900, 80, 1.8, 0, 4.2, 1.0, { splash: 2.4, knock: 3, siege: 2 }, { b: 'man', s: 1.9, w: 'hammer', skin: 0xd9a06a }],
  ['piratecaptain', 'Pirate Captain', '🎩', 1, 1600, 75, 0.9, 0, 4.4, 0.7, { armor: 0.3, splash: 2, leech: 0.2, spawn: ['deckhand', 3, 9] }, { b: 'man', s: 1.7, w: 'sword', h: 'tophat' }],
  ['mermaid', 'Mermaids', '🧜‍♀️', 3, 80, 0, 1.2, 15, 4.2, 0.6, { heal: 24, shot: 'magic' }, { b: 'man', w: 'staff' }],
  ['parrots', 'Parrot Flock', '🦜', 14, 22, 5, 0.6, 0, 11, 0.3, { fly: true }, { b: 'bird', s: 0.4, c: 0x3aa86a }],
  ['crab', 'Giant Crabs', '🦀', 5, 260, 22, 1.1, 0, 5, 0.8, { armor: 0.5 }, { b: 'spider', s: 1.2, c: 0xd9643a }],
  ['landshark', 'Land Sharks', '🦈', 4, 240, 40, 0.9, 0, 9.5, 0.7, { leech: 0.3, charge: 2 }, { b: 'snake', s: 1.5, c: 0x6a7a8a }],
  ['rowboat', 'Longboat Raiders', '🚣', 3, 480, 36, 1.0, 0, 7.5, 1.3, { charge: 2.5, knock: 1.5 }, { b: 'cart', c: 0x7a5a36 }],
  ['deckcannon', 'Cannon Crew', '💥', 2, 260, 130, 4.5, 44, 2.6, 0.9, { shot: 'bomb', splash: 3, siege: 3 }, { b: 'cart', w: 'cannon' }],
  ['seaserpent', 'Sea Serpent', '🐍', 1, 3200, 85, 1.4, 16, 5.5, 2.6, { shot: 'spit', splash: 3, burn: 10, regen: 20 }, { b: 'snake', s: 4, c: 0x2a8a8a }],
  ['giantsquid', 'Giant Squid', '🦑', 1, 3800, 60, 0.7, 4, 3.4, 2.4, { splash: 3.5, slow: 0.5, leech: 0.2 }, { b: 'spider', s: 3.4, c: 0xd9785a }],
  ['whale', 'Land Whale', '🐋', 1, 8000, 220, 3, 0, 2.6, 4.2, { splash: 4.5, knock: 4, siege: 4, armor: 0.2 }, { b: 'ball', s: 5, c: 0x4a6a8a }],
  ['galleon', 'Galleon', '⛵', 1, 6500, 90, 1.1, 34, 3.2, 4.8, { shot: 'bomb', splash: 3.5, armor: 0.35, siege: 2 }, { b: 'cart', s: 4, w: 'cannon' }],
  ['ghostship', 'Ghost Ship', '👻', 1, 2600, 60, 1.4, 24, 6, 3.2, { fly: true, shot: 'magic', splash: 2.5, slow: 0.6 }, { b: 'ghost', s: 4, c: 0x9fe0c8 }],
  ['lighthouse', 'Lighthouse', '🗼', 1, 2400, 160, 3.4, 60, 1.2, 1.8, { shot: 'laser', pierce: 0.5, armor: 0.4, antiair: 1.5 }, { b: 'tree', s: 4, c: 0xe8e8e8 }],
];

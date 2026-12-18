// Brawlbox roster: Wild. Stats only (no three.js). Custom models for these ids live in ../looks/wild.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['rat', 'Rat Swarm', '🐀', 30, 10, 3, 0.7, 0, 6.5, 0.22, {}, { b: 'beast', s: 0.3, c: 0x6b5d52 }],
  ['wolf', 'Wolf Pack', '🐺', 8, 70, 13, 0.8, 0, 8, 0.5, {}, { b: 'beast', s: 0.7, c: 0x7c7f86 }],
  ['boar', 'War Boars', '🐗', 5, 190, 22, 1.2, 0, 7, 0.65, { charge: 3, knock: 1.5 }, { b: 'beast', s: 0.9, c: 0x5b4636, h: 'horns' }],
  ['bear', 'Bears', '🐻', 2, 700, 55, 1.2, 0, 5.4, 0.95, { splash: 1.6 }, { b: 'beast', s: 1.5, c: 0x6a4a2c }],
  ['eagle', 'Eagles', '🦅', 6, 60, 14, 1.0, 0, 10, 0.5, { fly: true }, { b: 'bird', s: 0.8, c: 0x7a5a36 }],
  ['bees', 'Bee Swarm', '🐝', 24, 6, 3, 0.5, 0, 9, 0.18, { fly: true }, { b: 'bird', s: 0.22, c: 0xf2c531 }],
  ['snake', 'Vipers', '🐍', 8, 45, 6, 1.0, 0, 5.5, 0.35, { burn: 8 }, { b: 'snake', s: 0.7, c: 0x5c9a3c }],
  ['elephant', 'War Elephant', '🐘', 1, 2600, 90, 1.6, 0, 4.6, 1.8, { splash: 2.8, knock: 3, armor: 0.3, siege: 3 }, { b: 'beast', s: 3, c: 0x8d8f96, h: 'horns' }],
  ['rhino', 'Rhinos', '🦏', 2, 900, 70, 1.6, 0, 7.5, 1.2, { charge: 4, knock: 3, armor: 0.4, siege: 2 }, { b: 'beast', s: 1.9, c: 0x77797f, h: 'horns' }],
  ['gorilla', 'Gorillas', '🦍', 3, 420, 40, 1.0, 0, 5.6, 0.8, { knock: 2.5 }, { b: 'man', s: 1.5, c: 0x2e2e33, skin: 0x3a3a40 }],
  ['croc', 'Crocodiles', '🐊', 4, 300, 38, 1.4, 0, 4.4, 0.8, { armor: 0.4 }, { b: 'snake', s: 1.5, c: 0x3f6b3a }],
  ['spider', 'Giant Spiders', '🕷️', 6, 110, 14, 1.0, 0, 6.4, 0.6, { slow: 0.5 }, { b: 'spider', s: 0.9, c: 0x2c2530 }],
  ['raptor', 'Raptors', '🦖', 5, 180, 26, 0.8, 0, 9, 0.6, {}, { b: 'beast', s: 1.0, c: 0x4f8a45 }],
  ['trex', 'T. Rex', '🦕', 1, 3600, 160, 1.5, 0, 6.4, 2, { splash: 2.6, knock: 2 }, { b: 'drake', s: 2.2, c: 0x5d7a3a }],
  ['druid', 'Druids', '🌿', 3, 90, 0, 3, 16, 4, 0.4, { heal: 30, shot: 'magic', spawn: ['wolf', 1, 10] }, { b: 'man', w: 'staff', h: 'horns', c: 0x4f7a3a }],
  ['treant', 'Treant', '🌳', 1, 3000, 110, 2, 0, 2.6, 1.6, { splash: 2.6, regen: 20, siege: 3, armor: 0.3 }, { b: 'tree', s: 2.4, c: 0x4f8a45 }],
  ['mammoth', 'Mammoth', '🦣', 1, 4200, 120, 2.0, 0, 3.8, 2.4, { splash: 3.2, knock: 3.5, slow: 0.6, armor: 0.25, siege: 2 }, { b: 'beast', s: 4, c: 0x6a4630, h: 'horns' }],
  ['tortoise', 'Giant Tortoise', '🐢', 1, 5200, 45, 2.2, 0, 1.8, 2.2, { armor: 0.7, regen: 15, splash: 2.2 }, { b: 'ball', s: 3, c: 0x5a6a3a }],
  ['stag', 'Stag Herd', '🦌', 6, 120, 18, 1.1, 0, 9.5, 0.6, { charge: 3.5 }, { b: 'beast', s: 1, c: 0xa8743c, h: 'horns' }],
  ['bats', 'Bat Cloud', '🦇', 20, 14, 4, 0.6, 0, 11, 0.2, { fly: true, leech: 0.5 }, { b: 'bird', s: 0.25, c: 0x3a2c3a }],
  ['wildscorpion', 'Giant Scorpions', '🦂', 2, 650, 50, 1.4, 2.5, 5, 1.1, { armor: 0.45, pierce: 0.6, burn: 14 }, { b: 'spider', s: 1.8, c: 0x8a5a2a }],
  ['porcupine', 'Quillbacks', '🦔', 6, 80, 14, 1.6, 24, 4.6, 0.55, { shot: 'arrow', antiair: 2 }, { b: 'beast', s: 0.7, c: 0x4a3a2c }],
  ['pterodactyl', 'Pterodactyls', '🪽', 2, 450, 42, 1.3, 0, 12, 1.2, { fly: true, charge: 3, knock: 2 }, { b: 'drake', s: 1, c: 0xb07a4a }],
];

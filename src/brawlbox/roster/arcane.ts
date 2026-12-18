// Brawlbox roster: Arcane. Stats only (no three.js). Custom models for these ids live in ../looks/arcane.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['apprentice', 'Apprentices', '🪄', 8, 35, 14, 1.8, 22, 4, 0.4, { shot: 'magic' }, { b: 'man', w: 'staff', h: 'wizard', c: 0x4a5aa8 }],
  ['firemage', 'Fire Mages', '🔥', 3, 80, 40, 2.6, 26, 3.9, 0.42, { shot: 'fire', splash: 3, burn: 10 }, { b: 'man', w: 'staff', h: 'wizard', c: 0xc2401f }],
  ['icemage', 'Ice Mages', '❄️', 3, 80, 24, 2.2, 26, 3.9, 0.42, { shot: 'frost', splash: 3.4, slow: 0.35 }, { b: 'man', w: 'staff', h: 'wizard', c: 0x7fc4e8 }],
  ['stormmage', 'Storm Mages', '⚡', 2, 90, 120, 3.2, 34, 3.9, 0.42, { shot: 'laser', pierce: 0.8, antiair: 1.5 }, { b: 'man', w: 'staff', h: 'wizard', c: 0xe8d84a }],
  ['priest', 'High Priests', '⛪', 2, 120, 0, 1.0, 18, 4, 0.42, { heal: 45, shot: 'magic', splash: 3 }, { b: 'man', w: 'staff', h: 'halo', c: 0xf2ecd8 }],
  ['fireelem', 'Fire Elementals', '🌋', 3, 320, 34, 1.0, 0, 5.4, 0.7, { burn: 14, splash: 1.8, boom: 90 }, { b: 'blob', s: 1.1, c: 0xf2702a }],
  ['waterelem', 'Water Elementals', '🌊', 3, 420, 24, 1.2, 8, 5, 0.7, { shot: 'frost', knock: 2.5, regen: 14 }, { b: 'blob', s: 1.1, c: 0x3f8fd8 }],
  ['earthelem', 'Stone Golems', '🪨', 2, 1100, 60, 1.8, 0, 3, 1.0, { armor: 0.6, splash: 2, siege: 3 }, { b: 'bot', s: 1.7, c: 0x7d756a }],
  ['airelem', 'Wind Spirits', '🌪️', 4, 150, 16, 0.7, 8, 9, 0.6, { fly: true, shot: 'magic', knock: 3 }, { b: 'ghost', c: 0xcfe8ee }],
  ['golem', 'Iron Golem', '🗿', 1, 4200, 130, 1.8, 0, 3, 1.5, { armor: 0.65, splash: 2.4, knock: 3, siege: 4 }, { b: 'bot', s: 2.6, c: 0x55585c }],
  ['witch', 'Witches', '🧹', 3, 100, 12, 1.6, 20, 7.5, 0.42, { fly: true, shot: 'spit', burn: 12, splash: 2 }, { b: 'man', w: 'staff', h: 'wizard', c: 0x3f2a4f, skin: 0x9fc48a }],
  ['summoner', 'Imp Summoner', '😈', 1, 240, 0, 1, 0, 3.6, 0.45, { spawn: ['imp', 6, 5] }, { b: 'man', w: 'staff', h: 'horns', c: 0x7a1f2a }],
  ['imp', 'Imps', '👿', 12, 26, 8, 0.7, 0, 7.4, 0.3, { burn: 4 }, { b: 'man', s: 0.6, h: 'horns', skin: 0xc2401f, c: 0x7a1f2a }],
  ['archmage', 'Archmage', '🌟', 1, 700, 220, 3, 40, 3.8, 0.5, { shot: 'fire', splash: 6, burn: 16 }, { b: 'man', w: 'staff', h: 'wizard', s: 1.4, c: 0x8a2be2 }],
  ['phoenix', 'Phoenix', '🐦‍🔥', 1, 900, 60, 1.2, 12, 11, 1.1, { fly: true, shot: 'fire', splash: 3.5, burn: 16, split: ['fireelem', 2] }, { b: 'bird', s: 2, c: 0xf2902a }],
  ['spellbooks', 'Spellbook Swarm', '📚', 10, 24, 9, 1.2, 14, 8, 0.35, { fly: true, shot: 'magic' }, { b: 'bird', s: 0.6, c: 0x6a3a2a }],
  ['unicorn', 'Unicorns', '🦄', 3, 340, 40, 1.0, 0, 10, 0.7, { charge: 3, regen: 8, pierce: 0.5 }, { b: 'beast', s: 1.3, h: 'horns', c: 0xf4f1ea }],
  ['pegarider', 'Pegasus Riders', '🪽', 2, 300, 46, 1.1, 0, 11, 0.8, { fly: true, charge: 2.5, antiair: 1.5 }, { b: 'rider', w: 'spear', h: 'helm', c: 0xb8bcc2 }],
  ['obelisk', 'Crystal Obelisk', '💎', 1, 800, 90, 1.5, 36, 2.2, 1.0, { shot: 'laser', pierce: 0.6, armor: 0.4 }, { b: 'tree', s: 2, c: 0xc9a8ff }],
  ['floateye', 'Gazing Eye', '👁️', 1, 600, 30, 0.25, 24, 5, 1.2, { fly: true, shot: 'laser', pierce: 1, antiair: 2 }, { b: 'ball', s: 2, c: 0xf4f1ea }],
  ['genie', 'Genie', '🧞', 1, 1400, 90, 1.4, 0, 7, 1.1, { fly: true, splash: 3, knock: 4, regen: 10 }, { b: 'ghost', s: 2.2, c: 0xa070e0 }],
  ['meteorcaller', 'Meteor Caller', '☄️', 1, 260, 380, 7, 100, 3, 0.5, { shot: 'rock', splash: 7, burn: 12 }, { b: 'man', w: 'staff', h: 'hood', c: 0x2a2a4a }],
  ['walktower', 'Walking Tower', '🗼', 1, 3400, 80, 1.4, 30, 2.2, 2.2, { shot: 'magic', splash: 3, armor: 0.5 }, { b: 'tree', s: 4, c: 0x9a927f }],
];

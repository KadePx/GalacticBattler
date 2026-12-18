// Brawlbox roster: Far Future. Stats only (no three.js). Custom models for these ids live in ../looks/future.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['drone', 'Drone Swarm', '🛸', 16, 28, 5, 0.4, 14, 9, 0.3, { fly: true, shot: 'laser' }, { b: 'ufo', s: 0.35, c: 0x9aa3a8 }],
  ['trooper', 'Laser Troopers', '🧑‍🚀', 8, 90, 20, 1.0, 38, 4.4, 0.4, { shot: 'laser', pierce: 0.5, armor: 0.3 }, { b: 'man', w: 'gun', h: 'bucket', c: 0xe8e8ee }],
  ['robot', 'War Robots', '🤖', 5, 260, 24, 0.8, 0, 4.6, 0.5, { armor: 0.55 }, { b: 'bot', s: 1.2, c: 0x9aa3a8, h: 'antenna' }],
  ['plasma', 'Plasma Gunners', '🟣', 3, 140, 90, 2.4, 34, 4, 0.45, { shot: 'magic', splash: 3.2, pierce: 0.6, burn: 8 }, { b: 'man', w: 'biggun', h: 'bucket', c: 0x8a2be2 }],
  ['shieldbot', 'Bulwark Bots', '🧱', 3, 900, 14, 1.0, 0, 3.6, 0.8, { armor: 0.8, regen: 10, knock: 2 }, { b: 'bot', w: 'shield', s: 1.6, c: 0x4a6a8a }],
  ['mech', 'Battle Mech', '🦿', 1, 3800, 60, 0.3, 40, 5, 1.8, { armor: 0.6, shot: 'laser', pierce: 0.5, antiair: 1.5 }, { b: 'bot', w: 'biggun', s: 3, c: 0x6a7a8a, h: 'antenna' }],
  ['hovertank', 'Hover Tank', '🛰️', 1, 2400, 260, 2.4, 50, 8, 1.8, { armor: 0.6, shot: 'laser', splash: 3, pierce: 0.7 }, { b: 'tank', s: 1.2, c: 0x9ab8d8 }],
  ['nanite', 'Nanite Cloud', '🌫️', 30, 8, 2, 0.3, 0, 8, 0.2, { fly: true, leech: 1, pierce: 1 }, { b: 'ball', s: 0.18, c: 0xb8c4c8 }],
  ['teslacoil', 'Tesla Walker', '🔋', 1, 1200, 50, 0.5, 18, 3.6, 1.3, { shot: 'laser', splash: 3.5, pierce: 0.8, antiair: 2 }, { b: 'spider', s: 1.8, c: 0x4a8ad8 }],
  ['cyborg', 'Cyber Ninjas', '🗾', 4, 220, 50, 0.5, 0, 9, 0.42, { pierce: 0.6, leech: 0.2 }, { b: 'man', w: 'sword', h: 'hood', c: 0x1f1f26 }],
  ['alien', 'Grey Aliens', '👽', 6, 70, 30, 1.6, 30, 4.6, 0.36, { shot: 'laser', slow: 0.5 }, { b: 'man', s: 0.85, w: 'gun', skin: 0x9aa89a, c: 0x6a7a6a }],
  ['saucer', 'Flying Saucer', '🛸', 1, 2200, 90, 0.7, 16, 9, 2, { fly: true, shot: 'laser', splash: 2.5, pierce: 0.7, armor: 0.4 }, { b: 'ufo', s: 2.4, c: 0xc8d2d8 }],
  ['mothership', 'Mothership', '🌌', 1, 9000, 400, 3, 30, 3, 4, { fly: true, shot: 'laser', splash: 7, pierce: 0.8, armor: 0.5, spawn: ['drone', 6, 6], siege: 3 }, { b: 'ufo', s: 5, c: 0x7a8a9a }],
  ['blackhole', 'Singularity Bomb', '🕳️', 1, 400, 0, 1, 0, 5, 0.9, { kamikaze: true, boom: 1500, splash: 12, siege: 6 }, { b: 'ball', s: 1.2, c: 0x1a1020 }],
];

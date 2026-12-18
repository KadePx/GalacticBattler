// Brawlbox roster: Undead. Stats only (no three.js). Custom models for these ids live in ../looks/undead.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['zombie', 'Zombie Horde', '🧟', 20, 55, 6, 1.4, 0, 2.4, 0.4, {}, { b: 'man', w: undefined, skin: 0x7fa06a, c: 0x55604a }],
  ['skeleton', 'Skeletons', '💀', 14, 30, 9, 1.0, 0, 4.4, 0.38, {}, { b: 'man', w: 'sword', h: 'skull', skin: 0xe8e2d0, c: 0xd8d2c0 }],
  ['bonearcher', 'Bone Archers', '☠️', 12, 22, 10, 1.8, 28, 4.2, 0.38, { shot: 'arrow' }, { b: 'man', w: 'bow', h: 'skull', skin: 0xe8e2d0, c: 0xd8d2c0 }],
  ['ghoul', 'Ghouls', '👹', 8, 90, 14, 0.6, 0, 7, 0.42, { leech: 0.5 }, { b: 'man', skin: 0x9aa3a8, c: 0x3d4347 }],
  ['ghost', 'Ghosts', '👻', 6, 70, 16, 1.2, 0, 5, 0.45, { fly: true, armor: 0.6 }, { b: 'ghost', c: 0xdfe9f2 }],
  ['wraith', 'Wraiths', '🌫️', 3, 200, 34, 1.0, 0, 7, 0.5, { fly: true, leech: 0.6, armor: 0.3 }, { b: 'ghost', c: 0x3a2c4f, w: 'scythe' }],
  ['necro', 'Necromancer', '🧙‍♂️', 1, 260, 20, 2.0, 22, 3.8, 0.45, { shot: 'magic', spawn: ['skeleton', 5, 6] }, { b: 'man', w: 'staff', h: 'hood', c: 0x3a2c4f, skin: 0xb8c4a8 }],
  ['vampire', 'Vampires', '🧛', 3, 320, 36, 0.8, 0, 7, 0.44, { leech: 0.8, regen: 6 }, { b: 'man', w: 'dagger', h: 'tophat', c: 0x2a1220, skin: 0xe4dcd6 }],
  ['mummy', 'Mummies', '🩹', 5, 260, 20, 1.5, 0, 2.8, 0.45, { armor: 0.3, slow: 0.6 }, { b: 'man', skin: 0xd6cba6, c: 0xc8bd96 }],
  ['deathknight', 'Death Knights', '🪦', 3, 520, 48, 1.1, 0, 6.6, 0.8, { armor: 0.5, charge: 2.5, leech: 0.3 }, { b: 'rider', w: 'scythe', h: 'skull', c: 0x26262c, skin: 0xe8e2d0 }],
  ['banshee', 'Banshees', '😱', 3, 110, 22, 2.2, 14, 6, 0.45, { fly: true, splash: 3.5, shot: 'magic', slow: 0.6 }, { b: 'ghost', c: 0x9fd6c6 }],
  ['abomination', 'Abomination', '🧌', 1, 3200, 100, 1.6, 0, 3.4, 1.6, { splash: 2.6, boom: 260, split: ['zombie', 10] }, { b: 'man', s: 2.8, skin: 0x8fa77a, c: 0x6a5a4a, w: 'club' }],
  ['lich', 'Lich', '🔮', 1, 900, 70, 2.2, 30, 3.6, 0.55, { shot: 'frost', splash: 4, slow: 0.4, spawn: ['ghost', 2, 10] }, { b: 'man', w: 'staff', h: 'crown', s: 1.4, c: 0x2c3f5f, skin: 0xe8e2d0 }],
  ['bonedragon', 'Bone Dragon', '🦴', 1, 2800, 110, 2.0, 16, 8, 2, { fly: true, shot: 'frost', splash: 4, slow: 0.5 }, { b: 'drake', s: 2, c: 0xe8e2d0 }],
  ['batswarm', 'Bat Swarm', '🦇', 16, 14, 5, 0.5, 0, 10, 0.3, { fly: true, leech: 0.5 }, { b: 'bird', s: 0.5, c: 0x26232b }],
  ['coffin', 'Hopping Coffins', '⚰️', 6, 180, 10, 1.4, 0, 5, 0.5, { armor: 0.4, split: ['skeleton', 2] }, { b: 'bot', c: 0x4a3520 }],
  ['gravedigger', 'Grave Digger', '⛏️', 1, 300, 24, 1.2, 0, 3.8, 0.45, { spawn: ['zombie', 4, 6] }, { b: 'man', w: 'fork', h: 'straw', c: 0x3a342c, skin: 0xb8c4a8 }],
  ['giantskull', 'Gnashing Skulls', '🦷', 2, 500, 70, 1.3, 0, 6.5, 1.1, { fly: true, armor: 0.3, antiair: 1.5 }, { b: 'ball', s: 1.8, c: 0xe8e2d0 }],
  ['horseman', 'Headless Horseman', '🎃', 1, 900, 80, 1.6, 14, 9, 0.85, { shot: 'fire', splash: 3, burn: 10 }, { b: 'rider', w: 'bomb', s: 1.3, c: 0x1e1c24 }],
  ['plaguecart', 'Plague Cart', '🤢', 1, 700, 30, 3, 30, 3, 1.3, { shot: 'spit', splash: 5, burn: 12, boom: 150 }, { b: 'cart', s: 1.4, c: 0x4a3520 }],
  ['tombgolem', 'Tombstone Golem', '🧱', 1, 2600, 70, 2, 0, 2.6, 1.4, { armor: 0.6, splash: 2, siege: 4 }, { b: 'bot', s: 2.6, c: 0x8c8a86 }],
  ['grimreaper', 'Grim Reaper', '⌛', 1, 1200, 260, 2.4, 0, 6, 0.9, { splash: 4.5, leech: 0.4, pierce: 0.6 }, { b: 'ghost', s: 2.2, c: 0x1e1c24, w: 'scythe' }],
  ['bonegiant', 'Bone Giant', '🩻', 1, 3600, 150, 2.0, 0, 4, 2.2, { splash: 3, knock: 3, siege: 2 }, { b: 'man', s: 4.2, w: 'club', h: 'skull', skin: 0xe8e2d0, c: 0xd8d2c0 }],
  ['spectralship', 'Spectral Ship', '🚢', 1, 2200, 60, 1.6, 32, 5, 2.6, { fly: true, shot: 'bomb', splash: 3 }, { b: 'ufo', s: 2.6, c: 0x7fc8b8 }],
];

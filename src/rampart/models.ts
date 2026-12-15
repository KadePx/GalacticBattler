// Rampart's low-poly models: plain three.js meshes, flat shaded, coloured per part.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const matCache = new Map<number, THREE.MeshLambertMaterial>();
export function mat(color: number) {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true }); matCache.set(color, m); }
  return m;
}

/** A coloured geometry: merged into one mesh per colour by `bake`. */
type Part = { geo: THREE.BufferGeometry; color: number };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0, rx = 0, rz = 0): Part => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry);
  g.translate(x, y, z);
  return { geo: g, color };
};
const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, color: number, seg = 6, rx = 0, rz = 0): Part => {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.rotateX(rx); g.rotateZ(rz);
  g.translate(x, y, z);
  return { geo: g, color };
};
const ball = (r: number, x: number, y: number, z: number, color: number, d = 0): Part => {
  const g = new THREE.IcosahedronGeometry(r, d);
  g.translate(x, y, z);
  return { geo: g, color };
};
const cone = (r: number, h: number, x: number, y: number, z: number, color: number, seg = 4, ry = Math.PI / 4): Part => {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.rotateY(ry);
  g.translate(x, y, z);
  return { geo: g, color };
};

/** One mesh per colour, in a group. */
function bake(parts: Part[], shadows = true): THREE.Group {
  const by = new Map<number, THREE.BufferGeometry[]>();
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    if (!by.has(p.color)) by.set(p.color, []);
    by.get(p.color)!.push(g);
  }
  const grp = new THREE.Group();
  for (const [color, list] of by) {
    const m = new THREE.Mesh(mergeGeometries(list), mat(color));
    m.castShadow = shadows; m.receiveShadow = true;
    grp.add(m);
  }
  return grp;
}

export const COL = {
  stone: 0xb8ad97, stoneTop: 0xc9bfaa, stoneDark: 0x8d8371, stoneDeep: 0x6a6255, merlon: 0xd3c9b3,
  wood: 0x8a5d35, woodDark: 0x5a3c22, iron: 0x6d7175, roof: 0x9c4630,
  skin: 0xe4bd93, ours: 0x3f67b0, oursLight: 0x6f9be0, archer: 0x4f8a45, engineer: 0xd5832f, steel: 0xb9c0c7,
  foe: 0xb2402a, foeDark: 0x6e2618, foeArcher: 0x9a5a2a, brute: 0x6b2418, leather: 0x6b4a2a,
  grass: 0x6e7f45, grassDark: 0x5c6c3a, road: 0x93795a, yard: 0x8a806e, gold: 0xe8b04a,
};

// ---------------------------------------------------------------- the castle

/** A stretch of curtain wall, centred on x = 0, front face at z = 0 (the field is -z). */
export function wallPiece(w: number, h: number, depth: number, rnd: () => number): THREE.Group {
  const p: Part[] = [];
  p.push(box(w, h, depth, 0, h / 2, depth / 2, COL.stone));
  p.push(box(w, 0.12, depth - 1.0, 0, h + 0.06, depth / 2 + 0.2, COL.stoneTop));
  // a sloped base facing the field
  const batter = new THREE.BoxGeometry(w, 2.2, 1.6);
  batter.rotateX(-0.45); batter.translate(0, 0.75, -0.35);
  p.push({ geo: batter, color: COL.stoneDark });
  // merlons on the field side, a low parapet behind
  const n = Math.max(3, Math.round(w / 1.6));
  for (let i = 0; i < n; i++) p.push(box((w / n) * 0.62, 1.05, 0.7, -w / 2 + (i + 0.5) * (w / n), h + 0.52, 0.35, COL.merlon));
  p.push(box(w, 0.45, 0.5, 0, h + 0.22, depth - 0.25, COL.stoneDark));
  // some blocks picked out on the face
  for (let i = 0; i < Math.round(w * 0.9); i++) {
    const bw = 0.8 + rnd() * 0.8;
    p.push(box(bw, 0.42, 0.06, -w / 2 + bw / 2 + rnd() * (w - bw), 0.8 + rnd() * (h - 1.2), -0.03, rnd() < 0.5 ? COL.stoneDark : COL.stoneTop));
  }
  return bake(p);
}

export function stairs(h: number, depth: number): THREE.Group {
  const p: Part[] = [];
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const sh = (h * (steps - i)) / steps;
    p.push(box(2.2, sh, depth / steps, 0, sh / 2, (i + 0.5) * (depth / steps), COL.stoneDark));
  }
  return bake(p);
}

export function towerPiece(w: number, h: number, front: number, back: number, rnd: () => number): THREE.Group {
  const p: Part[] = [];
  const d = back - front, cz = (front + back) / 2;
  p.push(box(w, h, d, 0, h / 2, cz, COL.stone));
  p.push(box(w + 0.4, 0.5, d + 0.4, 0, h + 0.25, cz, COL.stoneDark));
  p.push(box(w - 1.0, 0.1, d - 1.0, 0, h + 0.52, cz, COL.stoneTop));
  const batter = new THREE.BoxGeometry(w + 0.6, 2.6, 2.0);
  batter.rotateX(-0.45); batter.translate(0, 0.9, front - 0.4);
  p.push({ geo: batter, color: COL.stoneDark });
  // merlons all round
  const nx = 6, nz = 6;
  for (let i = 0; i < nx; i++) {
    const x = -w / 2 + (i + 0.5) * (w / nx);
    p.push(box((w / nx) * 0.6, 1.1, 0.7, x, h + 1.05, front + 0.35, COL.merlon));
    p.push(box((w / nx) * 0.6, 1.1, 0.7, x, h + 1.05, back - 0.35, COL.merlon));
  }
  for (let i = 1; i < nz - 1; i++) {
    const z = front + (i + 0.5) * (d / nz);
    p.push(box(0.7, 1.1, (d / nz) * 0.6, -w / 2 + 0.35, h + 1.05, z, COL.merlon));
    p.push(box(0.7, 1.1, (d / nz) * 0.6, w / 2 - 0.35, h + 1.05, z, COL.merlon));
  }
  // arrow slits
  for (const x of [-w / 4, w / 4]) p.push(box(0.25, 1.4, 0.08, x, h * 0.55, front - 0.02, 0x2a2420));
  for (let i = 0; i < 18; i++) {
    const bw = 0.8 + rnd() * 0.8;
    p.push(box(bw, 0.42, 0.06, -w / 2 + bw / 2 + rnd() * (w - bw), 0.8 + rnd() * (h - 1.2), front - 0.03, rnd() < 0.5 ? COL.stoneDark : COL.stoneTop));
  }
  // a banner
  p.push(cyl(0.07, 0.07, 3.2, w / 2 - 1, h + 2.1, back - 1, COL.woodDark));
  p.push(box(0.05, 1.0, 1.5, w / 2 - 1, h + 3.1, back - 1.8, COL.ours));
  return bake(p);
}

/** The gatehouse: two blocks either side of a passage, a walkway over it. */
export function gatehouse(w: number, h: number, depth: number, gap: number, rnd: () => number): THREE.Group {
  const p: Part[] = [];
  const side = (w - gap) / 2;
  for (const sx of [-1, 1]) {
    const cx = sx * (gap / 2 + side / 2);
    p.push(box(side, h + 1.2, depth + 1.2, cx, (h + 1.2) / 2, depth / 2, COL.stone));
    p.push(box(side + 0.3, 0.4, depth + 1.5, cx, h + 1.4, depth / 2, COL.stoneDark));
    for (let i = 0; i < 3; i++) p.push(box(side / 3 * 0.6, 1.0, 0.7, cx - side / 2 + (i + 0.5) * (side / 3), h + 2.1, -0.25, COL.merlon));
    const batter = new THREE.BoxGeometry(side, 2.4, 1.8);
    batter.rotateX(-0.45); batter.translate(cx, 0.85, -0.95);
    p.push({ geo: batter, color: COL.stoneDark });
    for (let i = 0; i < 6; i++) {
      const bw = 0.7 + rnd() * 0.6;
      p.push(box(bw, 0.42, 0.06, cx - side / 2 + bw / 2 + rnd() * (side - bw), 0.8 + rnd() * h, -0.63, rnd() < 0.5 ? COL.stoneDark : COL.stoneTop));
    }
  }
  // over the passage
  p.push(box(gap + 0.2, 1.6, depth, 0, h - 0.8 + 0.2, depth / 2, COL.stone));
  p.push(box(gap + 0.2, 0.1, depth - 1, 0, h + 0.25, depth / 2 + 0.2, COL.stoneTop));
  for (let i = 0; i < 3; i++) p.push(box(gap / 3 * 0.6, 1.0, 0.7, -gap / 2 + (i + 0.5) * (gap / 3), h + 0.7, 0.35, COL.merlon));
  // the passage floor and its dark mouth
  p.push(box(gap, 0.05, depth + 1, 0, 0.03, depth / 2, 0x4a4036));
  return bake(p);
}

export function gateDoors(gap: number, h: number): THREE.Group {
  const p: Part[] = [];
  for (let i = 0; i < 6; i++) p.push(box(gap / 6 - 0.05, h, 0.35, -gap / 2 + (i + 0.5) * (gap / 6), h / 2, 0, i % 2 ? COL.wood : 0x7a5230));
  for (const y of [0.8, h - 0.8]) p.push(box(gap, 0.25, 0.42, 0, y, -0.02, COL.iron));
  return bake(p);
}

export function rubble(w: number, d: number, rnd: () => number): THREE.Group {
  const p: Part[] = [];
  for (let i = 0; i < 26; i++) {
    const s = 0.5 + rnd() * 1.2;
    const g = new THREE.DodecahedronGeometry(s, 0);
    g.rotateX(rnd() * 3); g.rotateY(rnd() * 3);
    g.translate((rnd() - 0.5) * w, s * 0.4 + rnd() * 0.6, -1 + rnd() * (d + 1));
    p.push({ geo: g, color: rnd() < 0.5 ? COL.stoneDark : COL.stone });
  }
  return bake(p);
}

export function keep(size: number, h: number): THREE.Group {
  const p: Part[] = [];
  p.push(box(size, h, size, 0, h / 2, 0, COL.stone));
  p.push(box(size + 0.5, 0.6, size + 0.5, 0, h + 0.3, 0, COL.stoneDark));
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const t = -size / 2 + (i + 0.5) * (size / 7);
    p.push(box(size / 7 * 0.6, 1.1, 0.7, t, h + 1.1, s * (size / 2 - 0.1), COL.merlon));
    p.push(box(0.7, 1.1, size / 7 * 0.6, s * (size / 2 - 0.1), h + 1.1, t, COL.merlon));
  }
  // corner turrets
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    p.push(cyl(1.3, 1.5, h + 3, sx * size / 2, (h + 3) / 2, sz * size / 2, COL.stoneTop, 8));
    p.push(cone(1.8, 2.6, sx * size / 2, h + 4.3, sz * size / 2, COL.roof, 8, 0));
  }
  p.push(box(2.4, 3.6, 0.3, 0, 1.8, size / 2 + 0.05, COL.woodDark));
  for (const y of [3, 6]) for (const x of [-2.5, 2.5]) p.push(box(0.5, 1.2, 0.1, x, y, size / 2 + 0.03, 0x2a2420));
  p.push(cyl(0.1, 0.1, 5, 0, h + 2.5, 0, COL.woodDark));
  p.push(box(0.06, 1.6, 2.6, 0, h + 4.0, -1.3, COL.gold));
  return bake(p);
}

export function barracks(): THREE.Group {
  const p: Part[] = [];
  p.push(box(12, 3, 5, 0, 1.5, 0, 0x9b8a6c));
  for (let i = 0; i < 7; i++) p.push(box(0.3, 3, 5.1, -6 + i * 2, 1.5, 0, COL.woodDark));
  const roof = new THREE.CylinderGeometry(0.01, 3.8, 12.6, 3);
  roof.rotateZ(Math.PI / 2); roof.scale(1, 0.55, 1); roof.translate(0, 4.0, 0);
  p.push({ geo: roof, color: COL.roof });
  p.push(box(1.4, 2.2, 0.2, 0, 1.1, -2.55, COL.wood));
  return bake(p);
}

export function tree(rnd: () => number, autumn = false): THREE.Group {
  const p: Part[] = [];
  const h = 1.6 + rnd() * 1.4;
  p.push(cyl(0.2, 0.3, h, 0, h / 2, 0, COL.woodDark, 5));
  const greens = autumn ? [0xc77b2d, 0xa8592a, 0xd49a3a] : [0x4f6b33, 0x5d7a3a, 0x445e2c];
  const c = greens[Math.floor(rnd() * greens.length)];
  if (rnd() < 0.5) { p.push(cone(1.6, 3.2, 0, h + 1.2, 0, c, 6, 0)); p.push(cone(1.2, 2.4, 0, h + 2.6, 0, c, 6, 0)); }
  else { const b = ball(1.6, 0, h + 1.2, 0, c); b.geo.scale(1, 0.9, 1); p.push(b); }
  return bake(p);
}

export function rock(rnd: () => number): THREE.Group {
  const g = new THREE.DodecahedronGeometry(0.6 + rnd() * 0.9, 0);
  g.scale(1, 0.6, 1);
  return bake([{ geo: g, color: rnd() < 0.5 ? 0x8c8577 : 0x7a7366 }]);
}

export function tent(color: number): THREE.Group {
  const p: Part[] = [];
  const g = new THREE.ConeGeometry(2.2, 2.8, 4);
  g.rotateY(Math.PI / 4); g.translate(0, 1.4, 0);
  p.push({ geo: g, color });
  p.push(cyl(0.05, 0.05, 1, 0, 3.1, 0, COL.woodDark));
  return bake(p);
}

// ---------------------------------------------------------------- people
// Facing +z. Built from about a dozen parts each; the main code clones them.

function person(tunic: number, trim: number, head: Part[] = [], kit: Part[] = [], s = 1): THREE.Group {
  const p: Part[] = [
    box(0.28, 0.75, 0.3, -0.17, 0.38, 0, 0x4a3b2c), box(0.28, 0.75, 0.3, 0.17, 0.38, 0, 0x4a3b2c), // legs
    box(0.78, 0.85, 0.48, 0, 1.15, 0, tunic), box(0.8, 0.16, 0.5, 0, 0.82, 0, trim), // body, belt
    box(0.22, 0.7, 0.24, -0.5, 1.2, 0.02, tunic), box(0.22, 0.7, 0.24, 0.5, 1.2, 0.02, tunic), // arms
    box(0.46, 0.46, 0.46, 0, 1.85, 0, COL.skin),
    ...head, ...kit,
  ];
  const g = bake(p);
  g.scale.setScalar(s);
  return g;
}
const helm = (c = COL.steel) => [box(0.52, 0.22, 0.52, 0, 2.12, 0, c), box(0.12, 0.12, 0.12, 0, 2.27, 0, c)];
const hood = (c: number) => [box(0.54, 0.34, 0.54, 0, 2.08, -0.03, c), box(0.4, 0.2, 0.2, 0, 1.6, -0.28, c)];

export function defenderModel(kind: 'archer' | 'spear' | 'engineer'): THREE.Group {
  if (kind === 'archer') {
    const bow = new THREE.TorusGeometry(0.62, 0.05, 4, 10, Math.PI);
    bow.rotateZ(-Math.PI / 2); bow.rotateY(Math.PI / 2); bow.translate(0.55, 1.3, 0.25);
    return person(COL.archer, 0x3a2a1a, hood(0x3e6e36), [{ geo: bow, color: COL.woodDark }, box(0.2, 0.7, 0.2, -0.2, 1.3, -0.33, COL.leather)]);
  }
  if (kind === 'spear') {
    return person(COL.ours, COL.oursLight, helm(), [
      cyl(0.04, 0.04, 3.0, 0.55, 1.5, 0.2, COL.woodDark, 4), cone(0.1, 0.35, 0.55, 3.15, 0.2, COL.steel, 4),
      box(0.12, 0.85, 0.62, -0.62, 1.2, 0.1, COL.oursLight), box(0.13, 0.3, 0.3, -0.63, 1.2, 0.1, COL.gold),
    ]);
  }
  return person(COL.engineer, 0x6b4a2a, [box(0.5, 0.14, 0.5, 0, 2.12, 0, 0x7a5230)], [
    cyl(0.04, 0.04, 0.9, 0.55, 1.15, 0.3, COL.woodDark, 4, Math.PI / 2.4), box(0.3, 0.18, 0.18, 0.55, 1.45, 0.6, COL.iron),
    box(0.6, 0.5, 0.18, 0, 1.15, -0.3, COL.leather),
  ]);
}

export function foeModel(kind: string): THREE.Group {
  switch (kind) {
    case 'archer': {
      const bow = new THREE.TorusGeometry(0.55, 0.05, 4, 10, Math.PI);
      bow.rotateZ(-Math.PI / 2); bow.rotateY(Math.PI / 2); bow.translate(0.55, 1.3, 0.25);
      return person(COL.foeArcher, 0x3a2a1a, hood(0x6e3a1e), [{ geo: bow, color: COL.woodDark }]);
    }
    case 'brute':
      return person(COL.brute, 0x2a1a14, helm(0x55585c), [
        cyl(0.12, 0.2, 1.4, 0.6, 1.2, 0.35, COL.woodDark, 5, Math.PI / 3), box(0.9, 0.5, 0.2, 0, 1.3, 0.25, 0x55585c),
      ], 1.45);
    case 'ladder':
      return person(COL.foe, COL.foeDark, [box(0.5, 0.14, 0.5, 0, 2.12, 0, COL.leather)], [
        box(0.08, 0.08, 5.2, -0.6, 1.6, 0.6, COL.wood), box(0.08, 0.08, 5.2, 0.15, 1.6, 0.6, COL.wood),
        ...[-1.8, -0.9, 0, 0.9, 1.8].map((z) => box(0.8, 0.06, 0.08, -0.22, 1.6, 0.6 + z, COL.wood)),
      ]);
    default:
      return person(COL.foe, COL.foeDark, [box(0.5, 0.14, 0.5, 0, 2.12, 0, COL.leather)], [
        cyl(0.04, 0.04, 1.0, 0.55, 1.2, 0.2, COL.woodDark, 4, Math.PI / 2.6), box(0.08, 0.35, 0.3, 0.55, 1.5, 0.55, COL.steel),
        cyl(0.4, 0.4, 0.1, -0.6, 1.2, 0.05, COL.wood, 8, 0, Math.PI / 2),
      ]);
  }
}

export function ramModel(): THREE.Group {
  const p: Part[] = [];
  p.push(box(2.6, 0.3, 4.4, 0, 0.75, 0, COL.woodDark));
  for (const x of [-1.3, 1.3]) for (const z of [-1.4, 1.4]) p.push(cyl(0.5, 0.5, 0.25, x, 0.5, z, COL.woodDark, 8, 0, Math.PI / 2));
  // a peaked hide roof
  const roof = new THREE.CylinderGeometry(0.01, 1.9, 4.6, 3);
  roof.rotateX(Math.PI / 2); roof.rotateZ(Math.PI); roof.scale(1, 0.8, 1); roof.translate(0, 2.0, 0);
  p.push({ geo: roof, color: 0x7a5a3a });
  p.push(cyl(0.3, 0.3, 5.2, 0, 1.3, 0.6, COL.wood, 6, Math.PI / 2));
  p.push(cyl(0.36, 0.36, 0.5, 0, 1.3, 3.1, COL.iron, 6, Math.PI / 2));
  return bake(p);
}

export function siegeModel(): THREE.Group {
  const p: Part[] = [];
  const h = 7.2;
  for (const x of [-1.9, 1.9]) for (const z of [-1.9, 1.9]) p.push(box(0.35, h, 0.35, x, h / 2, z, COL.woodDark));
  for (let y = 1; y < h; y += 1.6) {
    p.push(box(4.2, 0.25, 0.3, 0, y, -1.9, COL.woodDark)); p.push(box(4.2, 0.25, 0.3, 0, y, 1.9, COL.woodDark));
    p.push(box(0.3, 0.25, 4.2, -1.9, y, 0, COL.woodDark)); p.push(box(0.3, 0.25, 4.2, 1.9, y, 0, COL.woodDark));
  }
  // hide panels on three sides
  p.push(box(3.8, h - 1, 0.1, 0, h / 2 + 0.3, -1.95, 0x8d6a45));
  p.push(box(0.1, h - 1, 3.8, -1.95, h / 2 + 0.3, 0, 0x7d5c3a));
  p.push(box(0.1, h - 1, 3.8, 1.95, h / 2 + 0.3, 0, 0x7d5c3a));
  p.push(box(4.4, 0.3, 4.4, 0, h, 0, COL.woodDark));
  for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) p.push(cyl(0.55, 0.55, 0.3, x * 1.2, 0.55, z, COL.woodDark, 8, 0, Math.PI / 2));
  p.push(box(0.05, 1.2, 1.6, 0, h + 1.3, 0, COL.foe));
  p.push(cyl(0.06, 0.06, 2.2, 0, h + 1.1, 0.8, COL.woodDark));
  return bake(p);
}
/** The siege tower's drawbridge: hinged along its front top edge (local origin), lies along +z when down. */
export function bridgeModel(): THREE.Group {
  return bake([box(3.4, 0.2, 3.6, 0, 0, 1.8, COL.wood), ...[0.4, 1.2, 2.0, 2.8].map((z) => box(3.4, 0.25, 0.12, 0, 0.1, z, COL.woodDark))]);
}

export function catapultModel(): { root: THREE.Group; arm: THREE.Group } {
  const p: Part[] = [];
  p.push(box(2.6, 0.35, 3.6, 0, 0.7, 0, COL.woodDark));
  for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) p.push(cyl(0.5, 0.5, 0.25, x, 0.5, z, COL.woodDark, 8, 0, Math.PI / 2));
  for (const x of [-0.9, 0.9]) { p.push(box(0.3, 2.2, 0.3, x, 1.9, 0.2, COL.wood)); }
  p.push(box(2.0, 0.25, 0.25, 0, 2.9, 0.2, COL.wood));
  p.push(box(1.2, 0.9, 0.9, 0, 1.3, -1.1, 0x55585c)); // counterweight
  const root = bake(p);
  const arm = bake([box(0.22, 0.22, 3.6, 0, 0, 1.5, COL.wood), box(0.6, 0.25, 0.6, 0, 0.1, 3.2, COL.leather)]);
  arm.position.set(0, 2.9, 0.2);
  root.add(arm);
  return { root, arm };
}

export function ladderModel(len: number): THREE.Group {
  const p: Part[] = [box(0.1, len, 0.1, -0.35, len / 2, 0, COL.wood), box(0.1, len, 0.1, 0.35, len / 2, 0, COL.wood)];
  for (let y = 0.4; y < len; y += 0.45) p.push(box(0.7, 0.06, 0.08, 0, y, 0, COL.woodDark));
  return bake(p);
}

export function ballistaModel(): { root: THREE.Group; head: THREE.Group } {
  const root = bake([cyl(0.3, 0.5, 1.0, 0, 0.5, 0, COL.woodDark, 6)]);
  const bow = new THREE.TorusGeometry(1.1, 0.08, 4, 10, Math.PI);
  bow.rotateX(-Math.PI / 2); bow.translate(0, 0, 0.6);
  const head = bake([box(0.3, 0.3, 2.4, 0, 0, 0.3, COL.wood), { geo: bow, color: COL.woodDark }, box(0.06, 0.06, 1.8, 0, 0.2, 0.5, COL.iron)]);
  head.position.y = 1.1;
  root.add(head);
  return { root, head };
}

export function cauldronModel(): THREE.Group {
  return bake([
    cyl(0.6, 0.45, 0.6, 0, 0.5, 0, 0x2f2b28, 8), cyl(0.5, 0.5, 0.05, 0, 0.81, 0, 0x5a3e1e, 8),
    box(0.1, 0.9, 0.1, -0.7, 0.45, 0, COL.iron), box(0.1, 0.9, 0.1, 0.7, 0.45, 0, COL.iron), box(1.5, 0.08, 0.08, 0, 0.9, 0, COL.iron),
  ]);
}
export function brazierModel(): THREE.Group {
  return bake([cyl(0.35, 0.2, 0.4, 0, 0.9, 0, 0x2f2b28, 6), cyl(0.06, 0.06, 0.8, 0, 0.4, 0, COL.iron, 4)]);
}

// ---------------------------------------------------------------- the armies: one vertex-coloured geometry per kind, for instancing

/** Merge coloured parts into one geometry with a colour per vertex. */
export function bakeGeo(parts: Part[]): THREE.BufferGeometry {
  const c = new THREE.Color();
  const list = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    g.deleteAttribute('uv');
    c.setHex(p.color);
    const n = g.attributes.position.count, cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  });
  const out = mergeGeometries(list)!;
  out.computeVertexNormals();
  return out;
}
function body(tunic: number, trim: number, legs = 0x4a3b2c): Part[] {
  return [
    box(0.28, 0.75, 0.3, -0.17, 0.38, 0, legs), box(0.28, 0.75, 0.3, 0.17, 0.38, 0, legs),
    box(0.78, 0.85, 0.48, 0, 1.15, 0, tunic), box(0.8, 0.16, 0.5, 0, 0.82, 0, trim),
    box(0.22, 0.7, 0.24, -0.5, 1.2, 0.02, tunic), box(0.22, 0.7, 0.24, 0.5, 1.2, 0.02, tunic),
    box(0.46, 0.46, 0.46, 0, 1.85, 0, COL.skin),
  ];
}
const bowPart = (r = 0.62): Part => {
  const g = new THREE.TorusGeometry(r, 0.05, 4, 10, Math.PI);
  g.rotateZ(-Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(0.55, 1.3, 0.25);
  return { geo: g, color: COL.woodDark };
};
const scaled = (parts: Part[], s: number) => { for (const p of parts) p.geo.scale(s, s, s); return parts; };
export type SoldierKind = 'archer' | 'xbow' | 'spear' | 'sword' | 'levy' | 'foot' | 'bow' | 'knight' | 'carrier';
export function soldierGeo(kind: SoldierKind): THREE.BufferGeometry {
  switch (kind) {
    case 'archer': return bakeGeo([...body(COL.archer, 0x3a2a1a), ...hood(0x3e6e36), bowPart(), box(0.2, 0.7, 0.2, -0.2, 1.3, -0.33, COL.leather)]);
    case 'xbow': return bakeGeo([...body(0x50647e, 0x2e3a4a), box(0.5, 0.2, 0.5, 0, 2.12, 0, COL.steel), box(0.12, 0.14, 1.0, 0.35, 1.35, 0.45, COL.woodDark), box(0.9, 0.08, 0.1, 0.35, 1.38, 0.85, COL.iron)]);
    case 'spear': return bakeGeo([...body(COL.ours, COL.oursLight), ...helm(),
      cyl(0.04, 0.04, 3.0, 0.55, 1.5, 0.2, COL.woodDark, 4), cone(0.1, 0.35, 0.55, 3.15, 0.2, COL.steel, 4),
      box(0.12, 0.85, 0.62, -0.62, 1.2, 0.1, COL.oursLight), box(0.13, 0.3, 0.3, -0.63, 1.2, 0.1, COL.gold)]);
    case 'sword': return bakeGeo(scaled([...body(COL.steel, COL.ours, 0x6d7175), box(0.82, 0.6, 0.5, 0, 1.2, 0.02, COL.ours), box(0.54, 0.5, 0.54, 0, 1.95, 0, COL.steel), box(0.4, 0.06, 0.04, 0, 1.95, 0.27, 0x2a2420),
      box(0.08, 1.1, 0.08, 0.55, 1.5, 0.45, COL.steel, 0, 0.6), box(0.12, 0.9, 0.7, -0.62, 1.2, 0.12, COL.ours), box(0.13, 0.35, 0.35, -0.63, 1.25, 0.12, COL.gold)], 1.08));
    case 'levy': return bakeGeo([...body(0x9a4a2c, 0x4a2a1a), box(0.5, 0.14, 0.5, 0, 2.12, 0, COL.leather), cyl(0.05, 0.05, 1.1, 0.55, 1.3, 0.2, COL.woodDark, 4, Math.PI / 2.6), box(0.1, 0.3, 0.3, 0.55, 1.6, 0.6, COL.iron)]);
    case 'carrier': return bakeGeo([...body(0x9a4a2c, 0x4a2a1a), box(0.5, 0.14, 0.5, 0, 2.12, 0, COL.leather),
      box(0.08, 0.08, 6.0, -0.62, 2.05, 0.4, COL.wood), box(0.08, 0.08, 6.0, 0.12, 2.05, 0.4, COL.wood), ...[-2.4, -1.5, -0.6, 0.3, 1.2, 2.1, 3.0].map((z) => box(0.8, 0.06, 0.08, -0.25, 2.05, 0.4 + z, COL.wood))]);
    case 'foot': return bakeGeo([...body(COL.foe, COL.foeDark), ...helm(0x8c9095), cyl(0.04, 0.04, 2.6, 0.55, 1.4, 0.2, COL.woodDark, 4), cone(0.09, 0.3, 0.55, 2.8, 0.2, COL.steel, 4), cyl(0.42, 0.42, 0.1, -0.6, 1.2, 0.05, COL.foeDark, 8, 0, Math.PI / 2)]);
    case 'bow': return bakeGeo([...body(COL.foeArcher, 0x3a2a1a), ...hood(0x6e3a1e), bowPart(0.55)]);
    case 'knight': return bakeGeo(scaled([...body(0x55585c, COL.foe, 0x3d3f42), box(0.82, 0.62, 0.5, 0, 1.2, 0.02, COL.foe), box(0.56, 0.56, 0.56, 0, 1.97, 0, 0x55585c), box(0.06, 0.4, 0.4, 0, 2.35, 0, COL.foe),
      box(0.1, 1.3, 0.1, 0.58, 1.6, 0.45, COL.steel, 0, 0.5), box(0.12, 0.95, 0.75, -0.62, 1.2, 0.12, COL.foeDark)], 1.18));
  }
}
/** Someone lying where they fell (local up is +y, laid along x). */
export function corpseGeo(): THREE.BufferGeometry {
  const parts = [box(1.5, 0.35, 0.55, 0, 0.18, 0, 0xffffff), box(0.42, 0.4, 0.42, 0.95, 0.2, 0, COL.skin), box(0.7, 0.25, 0.25, -0.2, 0.13, 0.45, 0xffffff)];
  return bakeGeo(parts);
}
export function ringGeo(): THREE.BufferGeometry { return new THREE.RingGeometry(0.55, 0.75, 14).rotateX(-Math.PI / 2); }

export function trebuchetModel(): { root: THREE.Group; arm: THREE.Group } {
  const p: Part[] = [];
  p.push(box(4.4, 0.45, 6.4, 0, 0.6, 0, COL.woodDark));
  for (const x of [-1.6, 1.6]) {
    p.push(box(0.4, 7.2, 0.4, x, 4.0, -0.8, COL.wood, 0, 0.2));
    p.push(box(0.4, 7.2, 0.4, x, 4.0, 0.8, COL.wood, 0, -0.2));
  }
  p.push(box(3.6, 0.35, 0.35, 0, 7.3, 0, COL.woodDark));
  for (const x of [-2, 2]) for (const z of [-2.6, 2.6]) p.push(cyl(0.6, 0.6, 0.3, x, 0.6, z, COL.woodDark, 8, 0, Math.PI / 2));
  const root = bake(p);
  // the arm pivots at the axle: the long end (sling) towards +z, the counterweight hanging behind
  const arm = bake([box(0.3, 0.3, 11, 0, 0, 2.6, COL.wood), box(1.6, 1.6, 1.6, 0, -1.2, -2.6, 0x55585c), box(0.7, 0.3, 0.7, 0, 0.1, 8.0, COL.leather)]);
  arm.position.set(0, 7.3, 0);
  root.add(arm);
  root.scale.setScalar(1.1);
  return { root, arm };
}

// ---------------------------------------------------------------- the life of the baileys

export function house(w: number, d: number, roof = COL.roof): THREE.Group {
  const h = 2.6;
  const p: Part[] = [box(w, h, d, 0, h / 2, 0, 0xcbb994)];
  for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) p.push(box(0.25, h, d + 0.05, x, h / 2, 0, COL.woodDark));
  p.push(box(w + 0.05, 0.25, d + 0.05, 0, h * 0.55, 0, COL.woodDark));
  const r = new THREE.CylinderGeometry(0.01, d * 0.78, w + 0.6, 3);
  r.rotateZ(Math.PI / 2); r.scale(1, 0.75, 1); r.translate(0, h + d * 0.3, 0);
  p.push({ geo: r, color: roof });
  p.push(box(0.9, 1.7, 0.1, 0, 0.85, d / 2 + 0.03, COL.wood));
  return bake(p);
}
export function well(): THREE.Group {
  return bake([cyl(1.0, 1.1, 0.9, 0, 0.45, 0, COL.stoneDark, 10), cyl(0.85, 0.85, 0.05, 0, 0.88, 0, 0x2b4a5a, 10),
    box(0.15, 2.0, 0.15, -0.9, 1.4, 0, COL.woodDark), box(0.15, 2.0, 0.15, 0.9, 1.4, 0, COL.woodDark), cone(1.4, 0.9, 0, 2.7, 0, COL.roof, 4)]);
}
export function hay(): THREE.Group { return bake([cyl(0.7, 0.8, 1.0, 0, 0.5, 0, 0xd8b45a, 8), cone(0.75, 0.5, 0, 1.25, 0, 0xc9a44c, 8, 0)]); }
export function stall(color: number): THREE.Group {
  return bake([box(2.4, 0.9, 1.2, 0, 0.45, 0, COL.wood), ...[-1.1, 1.1].map((x) => box(0.1, 2.2, 0.1, x, 1.1, -0.5, COL.woodDark)), box(2.7, 0.08, 1.6, 0, 2.2, -0.1, color, 0, 0.25)]);
}
export function chapel(): THREE.Group {
  const p: Part[] = [box(5, 5, 9, 0, 2.5, 0, 0xd0c4aa)];
  const r = new THREE.CylinderGeometry(0.01, 3.6, 9.4, 3);
  r.rotateX(Math.PI / 2); r.scale(1, 0.9, 1); r.translate(0, 6.2, 0);
  p.push({ geo: r, color: 0x6d5f55 });
  p.push(box(2.4, 8, 2.4, 0, 4, -4.4, 0xc9bfaa), cone(1.9, 3, 0, 9.5, -4.4, 0x6d5f55, 4));
  p.push(box(1.2, 2.2, 0.1, 0, 1.1, -5.62, COL.woodDark));
  return bake(p);
}
export function banner(color: number): THREE.Group {
  return bake([cyl(0.06, 0.06, 4, 0, 2, 0, COL.woodDark), box(0.05, 1.3, 1.9, 0, 3.2, 0.95, color)]);
}

// Brawlbox: a low-poly model for every unit. A unit with a custom model (looks/<theme>.ts) uses that;
// the rest are built from the generic body named in their roster row.
// Each model is one geometry with a colour per vertex. Vertices flagged `aTeam` take the owner's
// team colour (see unitMaterial), so one geometry serves every team.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ballBody, beast, bird, blob, bot, cart, cyl, drake, fort, ghost, man, rider, snake, spider, tank, team, tree, ufo, type ModelSet, type Part } from './parts';
import type { Look, UnitDef } from './units';
import { MODELS as KINGDOM } from './looks/kingdom';
import { MODELS as WILD } from './looks/wild';
import { MODELS as UNDEAD } from './looks/undead';
import { MODELS as ARCANE } from './looks/arcane';
import { MODELS as MONSTERS } from './looks/monsters';
import { MODELS as MACHINES } from './looks/machines';
import { MODELS as MODERN } from './looks/modern';
import { MODELS as FUTURE } from './looks/future';
import { MODELS as SILLY } from './looks/silly';
import { MODELS as ANCIENTS } from './looks/ancients';
import { MODELS as SEAFARERS } from './looks/seafarers';

const CUSTOM: ModelSet = { ...KINGDOM, ...WILD, ...UNDEAD, ...ARCANE, ...MONSTERS, ...MACHINES, ...MODERN, ...FUTURE, ...SILLY, ...ANCIENTS, ...SEAFARERS };
const T = 0xffffff;

const BODIES: Record<Look['b'], (l: Look) => Part[]> = { man, rider, beast, bird, blob, cart, bot, drake, tree, ghost, spider, ball: ballBody, ufo, tank, snake };

/** The model for a unit: +z is forwards, feet on y = 0. */
export function unitGeo(d: UnitDef): THREE.BufferGeometry {
  const custom = CUSTOM[d.id];
  const parts = d.id === 'base' ? fort() : custom ? custom() : BODIES[d.look.b](d.look);
  const s = d.id === 'base' || custom ? 1 : d.look.s ?? 1;
  // a team-coloured disc underfoot, so sides read at a glance from above
  if (!d.fly && d.id !== 'base') parts.push(team(cyl(d.r / s, d.r / s, 0.04, 0, 0.03, 0, T, 10)));
  const c = new THREE.Color();
  const list = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    g.deleteAttribute('uv');
    c.setHex(p.color);
    const n = g.attributes.position.count, cols = new Float32Array(n * 3), tm = new Float32Array(n).fill(p.team ? 1 : 0);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('aTeam', new THREE.BufferAttribute(tm, 1));
    return g;
  });
  const out = mergeGeometries(list)!;
  out.scale(s, s, s);
  out.computeVertexNormals();
  return out;
}

/** One material for every unit: vertex colours, with the instance colour applied only where aTeam is set. */
export function unitMaterial(): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTeam;')
      .replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\nvColor *= mix(vec3(1.0), instanceColor.xyz, aTeam);\n#endif');
  };
  return m;
}

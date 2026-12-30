// One detail per planet, taken from its game, so each reads as its own place:
//   Daily Games: three moons, one per puzzle, lit once you have played it today
//   Orbit Golf: a ball looping round on a dotted line, through a little wormhole
//   Chain Pop: bubbles swelling round the planet and popping
//   Daily Descent: torches on the night side, embers rising
//   Galactic Battler: a little fleet circling, now and then trading a shot
//   Moto Rally: a dashed track round the planet with a bike racing along it
//   Mob Surge: two crowds, blue and red, swarming round in opposite directions
//   Rotwave: green spores drifting off the surface
//   Groundwork: a steam train that takes the planet's ring for its railway, and towns lit at night
//   Hollow Lands, Commonworld, Goblin Hold: lights on the night side (town lamps, cities, campfires)
// Drawn in three passes: 'back' (behind the planet), 'surface' (clipped to the disc, after the
// shading) and 'front'.

export type Phase = 'back' | 'surface' | 'front';
export interface Spot { style: string; slug: string; x: number; y: number; size: number; ux: number; uy: number }
export interface Extras { moons: boolean[] } // today's puzzles played, in TRIO order

const MOONS = ['#9fd7ff', '#ff8fbf', '#ffcf6e']; // Orbit Golf, Chain Pop, Daily Descent

// Fixed spots on each planet's disc, the same every visit.
const spots = new Map<string, [number, number][]>();
function scatter(slug: string, n: number): [number, number][] {
  const key = `${slug}:${n}`;
  let s = spots.get(key);
  if (s) return s;
  let h = 2166136261;
  for (const c of slug) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  s = [];
  while (s.length < n) {
    const x = rnd() * 2 - 1, y = rnd() * 2 - 1;
    if (x * x + y * y < 0.78) s.push([x, y]);
  }
  spots.set(key, s);
  return s;
}

/** A point on a flat orbit round the planet; behind = on the far side. */
function around(p: Spot, a: number, rr: number, flat = 0.38, rot = -0.25) {
  const ox = Math.cos(a) * rr, oy = Math.sin(a) * rr * flat;
  const c = Math.cos(rot), s = Math.sin(rot);
  return { x: p.x + ox * c - oy * s, y: p.y + ox * s + oy * c, behind: Math.sin(a) < 0, depth: Math.sin(a) };
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 1) {
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1;
}

/** Lamps on the side facing away from the sun. */
function nightLights(g: CanvasRenderingContext2D, p: Spot, t: number, n: number, color: string, r: number, flicker: number) {
  scatter(p.slug, n).forEach(([lx, ly], i) => {
    const night = -(lx * p.ux + ly * p.uy);
    if (night < 0.05) return;
    const f = 1 - flicker + flicker * (0.5 + 0.5 * Math.sin(t * 0.004 * (1 + (i % 5) * 0.3) + i * 1.7));
    const a = Math.min(1, (night - 0.05) * 2.4) * f;
    dot(g, p.x + lx * p.size, p.y + ly * p.size, r * 1.6, color, a * 0.4);
    dot(g, p.x + lx * p.size, p.y + ly * p.size, r * 0.45, '#fffbea', a);
  });
}

export function drawDecor(g: CanvasRenderingContext2D, phase: Phase, p: Spot, t: number, ex: Extras) {
  const r = p.size;
  const want = (behind: boolean) => (phase === 'back') === behind;

  switch (p.style) {
    case 'dy': {
      if (phase === 'surface') return;
      for (let i = 0; i < 3; i++) {
        const m = around(p, t * 0.0009 + (i * Math.PI * 2) / 3, r * 1.8, 0.42, -0.15);
        if (!want(m.behind)) continue;
        const mr = r * 0.24 * (1 + 0.12 * m.depth);
        if (ex.moons[i]) {
          dot(g, m.x, m.y, mr * 2.2, MOONS[i], 0.22);
          dot(g, m.x, m.y, mr, MOONS[i]);
        } else {
          dot(g, m.x, m.y, mr, '#2c3160');
          g.strokeStyle = MOONS[i]; g.globalAlpha = 0.55; g.lineWidth = 1.2;
          g.beginPath(); g.arc(m.x, m.y, mr, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
        }
      }
      return;
    }
    case 'gb': {
      if (phase === 'surface') return;
      const ships = [0, 1, 2].map((i) => {
        const a = t * (0.0022 + i * 0.0004) + i * 2.1;
        const m = around(p, a, r * (1.45 + i * 0.18), 0.4, 0.3);
        const ahead = around(p, a + 0.05, r * (1.45 + i * 0.18), 0.4, 0.3);
        return { ...m, dir: Math.atan2(ahead.y - m.y, ahead.x - m.x), color: i === 2 ? '#ff6b6b' : '#ffd166' };
      });
      for (const s of ships) {
        if (!want(s.behind)) continue;
        const k = Math.max(3, r * 0.16);
        g.save(); g.translate(s.x, s.y); g.rotate(s.dir);
        g.fillStyle = s.color;
        g.beginPath(); g.moveTo(k, 0); g.lineTo(-k * 0.7, k * 0.6); g.lineTo(-k * 0.35, 0); g.lineTo(-k * 0.7, -k * 0.6); g.closePath(); g.fill();
        g.restore();
      }
      // now and then the red ship and a gold one trade fire, when both are in front
      const [a, , c] = ships;
      if (phase === 'front' && !a.behind && !c.behind && Math.sin(t * 0.003) > 0.92) {
        g.strokeStyle = '#ff9b9b'; g.lineWidth = 1.4; g.globalAlpha = 0.9;
        g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(a.x, a.y); g.stroke(); g.globalAlpha = 1;
      }
      return;
    }
    case 'mm': {
      if (phase === 'surface') return;
      g.save();
      g.strokeStyle = '#ffb27a'; g.globalAlpha = 0.45; g.lineWidth = 1.5; g.setLineDash([4, 5]);
      g.beginPath();
      g.ellipse(p.x, p.y, r * 1.55, r * 1.55 * 0.36, -0.1, phase === 'back' ? Math.PI : 0, phase === 'back' ? Math.PI * 2 : Math.PI);
      g.stroke();
      g.restore();
      const a = t * 0.0045;
      for (let k = 8; k >= 0; k--) {
        const m = around(p, a - k * 0.07, r * 1.55, 0.36, -0.1);
        if (!want(m.behind)) continue;
        if (k === 0) dot(g, m.x, m.y, Math.max(2.4, r * 0.12), '#fff1e0');
        else dot(g, m.x, m.y, Math.max(1.4, r * 0.08) * (1 - k / 10), '#ff7a3d', 0.8 - k / 11);
      }
      return;
    }
    case 'ms': {
      if (phase === 'surface') return;
      for (let i = 0; i < 28; i++) {
        const blue = i % 2 === 0;
        const rr = r * (1.25 + ((i * 37) % 11) / 22);
        const a = (blue ? 1 : -1) * t * (0.0016 + (i % 7) * 0.00012) + i * 0.71;
        const m = around(p, a, rr, 0.45, 0.2);
        if (!want(m.behind)) continue;
        dot(g, m.x, m.y, Math.max(1.3, r * 0.065), blue ? '#8fb0ff' : '#ff6b6b', 0.9);
      }
      return;
    }
    case 'pr': {
      // a little crowd of pebbles trotting round the planet, sprouts bobbing
      if (phase === 'surface') return;
      for (let i = 0; i < 16; i++) {
        const a = t * 0.0009 + i * 0.16 + Math.floor(i / 8) * 1.1;
        const m = around(p, a, r * (1.32 + (i % 3) * 0.1), 0.5, 0.15);
        if (!want(m.behind)) continue;
        const br = Math.max(1.6, r * 0.075);
        const hop = Math.abs(Math.sin(t * 0.012 + i)) * br * 0.6;
        dot(g, m.x, m.y - hop, br, '#e4ddcf', 0.95);
        dot(g, m.x, m.y - hop - br * 1.05, br * 0.35, '#5cc24f', 0.95);
      }
      return;
    }
    case 'rw': {
      if (phase === 'surface') { nightLights(g, p, t, 8, '#8fe07a', Math.max(2, r * 0.1), 0.6); return; }
      if (phase !== 'front') return;
      scatter(p.slug + 'spores', 12).forEach(([lx, ly], i) => {
        const life = ((t * 0.00035 + i * 0.137) % 1 + 1) % 1; // 0..1, repeating
        const d = Math.hypot(lx, ly) || 1;
        const reach = 0.95 + life * 0.9;
        dot(g, p.x + (lx / d) * r * reach, p.y + (ly / d) * r * reach - life * r * 0.4, Math.max(1.2, r * 0.07) * (1 - life * 0.5), '#9cf07f', (1 - life) * 0.85);
      });
      return;
    }
    case 'gw': {
      // letters spiralling down into the planet, like words dropping out of the well
      if (phase !== 'front') return;
      const L = 'WELLSTAR';
      g.save();
      g.font = `800 ${Math.max(7, r * 0.34)}px Sora, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 5; i++) {
        const life = ((t * 0.00022 + i * 0.2) % 1 + 1) % 1; // 0..1, repeating
        const a = i * 1.3 + life * 4;
        const rr = r * (2.1 - life * 1.15);
        g.globalAlpha = Math.min(1, (1 - life) * 2.2) * 0.9;
        g.fillStyle = '#ece6ff';
        g.fillText(L[i], p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr * 0.55);
      }
      g.restore(); g.globalAlpha = 1;
      return;
    }
    case 'gk': {
      if (phase === 'surface') { nightLights(g, p, t, 14, '#ffd98a', Math.max(2, r * 0.08), 0.12); return; }
      const at = (a: number) => around(p, a, r * 1.75, 0.24, -0.35); // the ring of a world, see ring() in orrery.ts
      const head = t * 0.0008, high = r * 0.2, cars = ['#e5553f', '#fff3e2', '#56d6bd', '#ffc861'];
      for (let i = cars.length - 1; i >= 0; i--) {
        const a = head - i * 0.2, m = at(a), back = at(a - 0.085), nose = at(a + 0.085);
        if (!want(m.behind)) continue;
        // upright between two points of the track, so that it narrows in a bend as if it turned away
        const up = high * (1 + 0.12 * m.depth), wall = (x0: number, y0: number, x1: number, y1: number, h: number) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x1, y1 - h); g.lineTo(x0, y0 - h); g.closePath(); g.fill(); };
        g.fillStyle = cars[i];
        wall(back.x, back.y, nose.x, nose.y, up);
        if (!i) { const c = at(a + 0.05); wall(c.x - r * 0.04, c.y, c.x + r * 0.04, c.y, up * 1.75); } // the chimney
      }
      for (let i = 0; i < 6; i++) { // each puff stays where the chimney let it go, rises and thins out
        const every = 260, age = (t % every) + i * every, m = at(head - age * 0.0008);
        if (!want(m.behind)) continue;
        const life = age / (6 * every);
        dot(g, m.x, m.y - r * (0.38 + life * 0.55), r * (0.06 + life * 0.13), '#f6f1ff', (1 - life) * 0.75);
      }
      return;
    }
    case 'og': {
      if (phase === 'surface') return;
      const flat = 0.42, rot = -0.35, rr = r * 1.7;
      const w = around(p, 0.5, rr, flat, rot);
      if (want(w.behind)) {
        g.save(); g.translate(w.x, w.y); g.rotate(t * 0.003);
        g.strokeStyle = '#b89bff'; g.lineWidth = Math.max(1.2, r * 0.05);
        for (let k = 0; k < 3; k++) { g.globalAlpha = 0.85 - k * 0.25; g.beginPath(); g.arc(0, 0, Math.max(3, r * 0.2) * (1 - k * 0.28), k * 2, k * 2 + 4.2); g.stroke(); }
        g.restore(); g.globalAlpha = 1;
      }
      const a = t * 0.0026;
      for (let k = 12; k >= 0; k--) {
        const m = around(p, a - k * 0.14, rr, flat, rot);
        if (!want(m.behind)) continue;
        if (k === 0) { dot(g, m.x, m.y, Math.max(3.2, r * 0.13), '#8fdcff', 0.25); dot(g, m.x, m.y, Math.max(1.8, r * 0.075), '#ffffff'); }
        else dot(g, m.x, m.y, Math.max(0.9, r * 0.035), '#cfeeff', 0.75 - k / 17);
      }
      return;
    }
    case 'cp': {
      if (phase === 'surface') return;
      const cols = ['#5fd0ff', '#8f7bff', '#ff5fa2'];
      for (let i = 0; i < 10; i++) {
        const life = ((t * 0.00042 + i * 0.317) % 1 + 1) % 1; // swell, then pop
        const m = around(p, i * 0.63 + t * 0.00035, r * (1.3 + (i % 3) * 0.2), 0.55, 0.1);
        if (!want(m.behind)) continue;
        const br = Math.max(1.8, r * 0.12);
        if (life < 0.82) dot(g, m.x, m.y, br * (0.35 + life * 0.8), cols[i % 3], 0.9);
        else {
          const k = (life - 0.82) / 0.18;
          g.strokeStyle = cols[i % 3]; g.globalAlpha = 1 - k; g.lineWidth = 1.3;
          g.beginPath(); g.arc(m.x, m.y, br * (1 + k * 1.4), 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
        }
      }
      return;
    }
    case 'dd': {
      if (phase === 'surface') { nightLights(g, p, t, 7, '#ff8a3d', Math.max(2.4, r * 0.11), 0.8); return; }
      if (phase !== 'front') return;
      scatter(p.slug + 'embers', 10).forEach(([lx], i) => {
        const life = ((t * 0.0003 + i * 0.173) % 1 + 1) % 1;
        const x = p.x + lx * r * 0.8 + Math.sin(t * 0.002 + i) * r * 0.08;
        const y = p.y - r * (0.75 + life * 1.1);
        dot(g, x, y, Math.max(1, r * 0.05) * (1 - life * 0.6), i % 3 ? '#ffb057' : '#ff6a2a', (1 - life) * 0.8);
      });
      return;
    }
    case 'hl': if (phase === 'surface') nightLights(g, p, t, 12, '#ffcf6e', Math.max(2.4, r * 0.1), 0.35); return;
    case 'cw': if (phase === 'surface') nightLights(g, p, t, 28, '#dfe6ff', Math.max(2, r * 0.07), 0.15); return;
    case 'gh': if (phase === 'surface') nightLights(g, p, t, 8, '#ff9f43', Math.max(2.6, r * 0.12), 0.7); return;
  }
}

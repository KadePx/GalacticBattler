// The landing page's hero: every game is a planet circling a small sun, wearing its own
// screenshot. Point at a planet to see its name, click it to play. Click the empty sky to throw a
// comet that the sun and planets bend around; drag to aim it (a dotted line shows where it goes).
// With reduced motion the planets hold still; comets still fly, since you throw them yourself.
import { drawDecor, type Extras, type Spot } from './decor';

export interface Planet { slug: string; name: string; thumb: string; style: string; world: boolean }

// Each game's colour and display face, as on its tile.
const LOOK: Record<string, { color: string; font: (px: number) => string }> = {
  hl: { color: '#f2b36b', font: (px) => `700 ${px}px "Pixelify Sans", monospace` },
  cw: { color: '#b9c4ff', font: (px) => `${px * 1.1}px "IM Fell English", Georgia, serif` },
  gk: { color: '#ff9e86', font: (px) => `800 ${px}px Figtree, sans-serif` },
  dy: { color: '#8ee3c8', font: (px) => `800 ${px}px "Bricolage Grotesque", sans-serif` },
  og: { color: '#8fdcff', font: (px) => `800 ${px}px Syne, sans-serif` },
  cp: { color: '#ff8fbf', font: (px) => `600 ${px * 1.05}px Fredoka, sans-serif` },
  dd: { color: '#f0b45a', font: (px) => `600 ${px * 1.15}px "Grenze Gotisch", serif` },
  mm: { color: '#ffb27a', font: (px) => `${px}px Bungee, sans-serif` },
  gb: { color: '#ffd166', font: (px) => `${px * 0.62}px "Press Start 2P", monospace` },
  gh: { color: '#ffd166', font: (px) => `700 ${px}px "Pixelify Sans", monospace` },
  ms: { color: '#8fb0ff', font: (px) => `${px}px Bungee, sans-serif` },
  pr: { color: '#ffc93c', font: (px) => `${px * 1.05}px "Lilita One", sans-serif` },
  rw: { color: '#8fe07a', font: (px) => `${px}px Bungee, sans-serif` },
};
const PLAIN = { color: '#f1eee4', font: (px: number) => `700 ${px}px "Bricolage Grotesque", sans-serif` };
const COMET = ['#ffcf6e', '#8ee3c8', '#b9c4ff', '#ffb27a', '#f1eee4'];

interface Body extends Planet {
  img: HTMLImageElement; r: number; a0: number; ring: number; // orbit radius (fraction), start angle
  x: number; y: number; s: number; size: number; front: boolean; grow: number; bump: number;
}
interface Comet { x: number; y: number; vx: number; vy: number; age: number; color: string; trail: number[] }
interface Spark { x: number; y: number; vx: number; vy: number; age: number; color: string }

export interface Options {
  extras?: () => Extras; // read each frame: today's puzzles played, for the daily moons
  sub?: (slug: string) => string | null; // a second line under a planet's name
}

export function orrery(canvas: HTMLCanvasElement, list: Planet[], onPick: (slug: string) => void, opts: Options = {}) {
  const g = canvas.getContext('2d');
  if (!g || !list.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const bodies: Body[] = list.map((p, i) => {
    const img = new Image();
    img.src = p.thumb;
    return {
      ...p, img, r: 0.42 + (0.58 * i) / Math.max(1, list.length - 1), a0: i * 2.39996 + 0.6,
      ring: p.world ? 1 : 0, x: 0, y: 0, s: 1, size: 0, front: true, grow: 0, bump: 0,
    };
  });

  let w = 0, h = 0, cx = 0, cy = 0, R = 0, tilt = 0.36, sunR = 0, GM = 0, base = 0;
  function layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const box = canvas.getBoundingClientRect();
    w = box.width; h = box.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    g!.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wide = w >= 860;
    tilt = wide ? 0.36 : 0.68;
    cx = wide ? w * 0.67 : w / 2;
    cy = wide ? h * 0.47 : h * 0.37;
    R = wide ? Math.min(w * 0.34, h * 1.1) : Math.min(w * 0.44, h * 0.3);
    sunR = R * 0.13;
    base = Math.max(15, Math.min(46, R * 0.095));
    GM = (R / 2600) ** 2 * R; // a circular orbit at R takes about 16 s
  }

  // Time runs slower while you point at a planet, so it is easy to click.
  let t = 0, speed = 1, last = performance.now();
  let hover: Body | null = null;
  let mouse: { x: number; y: number } | null = null; // where a mouse rests, to re-check hover each frame
  const comets: Comet[] = [];
  const sparks: Spark[] = [];

  function place() {
    for (const b of bodies) {
      const rx = b.r * R, ry = rx * tilt;
      const a = b.a0 + (still ? 0 : t * 0.00009 * b.r ** -1.5);
      b.x = cx + Math.cos(a) * rx;
      b.y = cy + Math.sin(a) * ry;
      b.front = Math.sin(a) > 0;
      b.grow += ((b === hover ? 1 : 0) - b.grow) * 0.18;
      b.bump *= 0.9;
      b.s = (1 + 0.16 * Math.sin(a)) * (1 + 0.35 * b.grow + 0.4 * b.bump);
      b.size = base * (b.world ? 1.3 : 1) * b.s;
    }
  }

  function gravity(x: number, y: number) {
    let ax = 0, ay = 0;
    const pull = (px: number, py: number, m: number) => {
      const dx = px - x, dy = py - y;
      const d2 = dx * dx + dy * dy + sunR * sunR * 0.5;
      const f = m / (d2 * Math.sqrt(d2));
      ax += dx * f; ay += dy * f;
    };
    pull(cx, cy, GM);
    for (const b of bodies) pull(b.x, b.y, GM * 0.035 * (b.world ? 1.6 : 1));
    return [ax, ay];
  }

  function burst(x: number, y: number, color: string, n = 18) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 0.05 + Math.random() * 0.25;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, color });
    }
  }

  function step(c: Comet, dt: number, real = true): 'ok' | 'gone' {
    const n = 4, h2 = dt / n;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = gravity(c.x, c.y);
      c.vx += ax * h2; c.vy += ay * h2;
      c.x += c.vx * h2; c.y += c.vy * h2;
    }
    if (Math.hypot(c.x - cx, c.y - cy) < sunR * 0.8) { if (real) burst(c.x, c.y, '#ffcf6e', 26); return 'gone'; }
    for (const b of bodies) {
      if (Math.hypot(c.x - b.x, c.y - b.y) < b.size * 0.9) {
        if (real) { b.bump = 1; burst(c.x, c.y, (LOOK[b.style] ?? PLAIN).color); }
        return 'gone';
      }
    }
    if (c.x < -w || c.x > 2 * w || c.y < -h || c.y > 2 * h) return 'gone';
    return 'ok';
  }

  // ---- drawing ----

  function sun(now: number) {
    const pulse = still ? 1 : 1 + 0.05 * Math.sin(now * 0.0017);
    const glow = g!.createRadialGradient(cx, cy, 0, cx, cy, sunR * 4.2 * pulse);
    glow.addColorStop(0, 'rgba(255, 246, 216, 1)');
    glow.addColorStop(0.2, 'rgba(255, 207, 110, 0.95)');
    glow.addColorStop(0.32, 'rgba(255, 170, 90, 0.35)');
    glow.addColorStop(1, 'rgba(255, 140, 80, 0)');
    g!.fillStyle = glow;
    g!.beginPath(); g!.arc(cx, cy, sunR * 4.2 * pulse, 0, Math.PI * 2); g!.fill();
  }

  function ring(b: Body, back: boolean) {
    g!.strokeStyle = (LOOK[b.style] ?? PLAIN).color;
    g!.globalAlpha = 0.75;
    g!.lineWidth = Math.max(1.5, b.size * 0.12);
    g!.beginPath();
    g!.ellipse(b.x, b.y, b.size * 1.75, b.size * 0.42, -0.35, back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
    g!.stroke();
    g!.globalAlpha = 1;
  }

  function planet(b: Body, ex: Extras) {
    const look = LOOK[b.style] ?? PLAIN;
    const r = b.size;
    const d = Math.hypot(cx - b.x, cy - b.y) || 1;
    const ux = (cx - b.x) / d, uy = (cy - b.y) / d;
    const spot: Spot = { style: b.style, slug: b.slug, x: b.x, y: b.y, size: r, ux, uy };
    const dt = still ? 0 : t;
    drawDecor(g!, 'back', spot, dt, ex);
    if (b.world) ring(b, true);
    g!.save();
    g!.beginPath(); g!.arc(b.x, b.y, r, 0, Math.PI * 2); g!.clip();
    if (b.img.complete && b.img.naturalWidth) {
      const iw = b.img.naturalWidth, ih = b.img.naturalHeight, side = Math.min(iw, ih);
      g!.drawImage(b.img, (iw - side) / 2, (ih - side) / 2, side, side, b.x - r, b.y - r, r * 2, r * 2);
    } else {
      g!.fillStyle = look.color; g!.fillRect(b.x - r, b.y - r, r * 2, r * 2);
    }
    // lit from the sun's side, dark on the far side
    const shade = g!.createLinearGradient(b.x + ux * r, b.y + uy * r, b.x - ux * r, b.y - uy * r);
    shade.addColorStop(0, 'rgba(255, 236, 190, 0.28)');
    shade.addColorStop(0.45, 'rgba(10, 12, 40, 0)');
    shade.addColorStop(1, 'rgba(8, 9, 30, 0.82)');
    g!.fillStyle = shade; g!.fillRect(b.x - r, b.y - r, r * 2, r * 2);
    drawDecor(g!, 'surface', spot, dt, ex);
    g!.restore();
    g!.strokeStyle = look.color;
    g!.globalAlpha = 0.5 + 0.5 * b.grow;
    g!.lineWidth = 1.5;
    g!.beginPath(); g!.arc(b.x, b.y, r + 1, 0, Math.PI * 2); g!.stroke();
    g!.globalAlpha = 1;
    if (b.world) ring(b, false);
    drawDecor(g!, 'front', spot, dt, ex);
  }

  function label(b: Body) {
    if (b.grow < 0.05) return;
    const look = LOOK[b.style] ?? PLAIN;
    const px = Math.max(16, Math.min(26, R * 0.06));
    g!.font = look.font(px);
    g!.textAlign = 'center';
    g!.textBaseline = 'bottom';
    g!.globalAlpha = b.grow;
    g!.fillStyle = 'rgba(8, 9, 30, 0.7)';
    const sub = opts.sub?.(b.slug);
    const sp = Math.round(px * 0.6);
    const y = b.y - b.size * (b.world ? 1.15 : 1) - 10 - (sub ? sp * 1.9 : 0);
    const tw = g!.measureText(b.name).width;
    g!.beginPath(); g!.roundRect(b.x - tw / 2 - 10, y - px * 1.35, tw + 20, px * 1.6, 6); g!.fill();
    g!.fillStyle = look.color;
    g!.fillText(b.name, b.x, y);
    if (sub) {
      g!.font = `600 ${sp}px "Bricolage Grotesque", sans-serif`;
      const sw = g!.measureText(sub).width;
      g!.fillStyle = 'rgba(8, 9, 30, 0.7)';
      g!.beginPath(); g!.roundRect(b.x - sw / 2 - 8, y + 4, sw + 16, sp * 1.6, 5); g!.fill();
      g!.fillStyle = '#f1eee4';
      g!.textBaseline = 'top';
      g!.fillText(sub, b.x, y + 4 + sp * 0.3);
    }
    g!.globalAlpha = 1;
  }

  function trail(c: Comet) {
    const pts = c.trail;
    for (let i = 2; i < pts.length; i += 2) {
      g!.strokeStyle = c.color;
      g!.globalAlpha = (i / pts.length) * Math.min(1, (14000 - c.age) / 1500);
      g!.lineWidth = 1 + (2.2 * i) / pts.length;
      g!.beginPath(); g!.moveTo(pts[i - 2], pts[i - 1]); g!.lineTo(pts[i], pts[i + 1]); g!.stroke();
    }
    g!.globalAlpha = 1;
    g!.fillStyle = '#fffdf4';
    g!.beginPath(); g!.arc(c.x, c.y, 2.6, 0, Math.PI * 2); g!.fill();
  }

  // ---- aiming ----

  let down: { x: number; y: number; id: number } | null = null;
  let aim: { x: number; y: number } | null = null;
  const AIM = 0.0035; // px/ms of launch speed per px dragged

  function tapVelocity(x: number, y: number) {
    // A tap sends the comet sideways at about orbital speed, so it swings round the sun.
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
    const v = Math.sqrt(GM / Math.max(d, sunR * 2)) * (0.75 + Math.random() * 0.35);
    const dir = Math.random() < 0.5 ? 1 : -1;
    return [(-dy / d) * v * dir, (dx / d) * v * dir];
  }

  function throwComet(x: number, y: number, vx: number, vy: number) {
    comets.push({ x, y, vx, vy, age: 0, color: COMET[Math.floor(Math.random() * COMET.length)], trail: [] });
    if (comets.length > 14) comets.shift();
  }

  function preview(x: number, y: number, vx: number, vy: number) {
    const c: Comet = { x, y, vx, vy, age: 0, color: '', trail: [] };
    g!.fillStyle = 'rgba(241, 238, 228, 0.7)';
    for (let i = 0; i < 70; i++) {
      if (step(c, 30, false) === 'gone') break;
      if (i % 3 === 0) { g!.beginPath(); g!.arc(c.x, c.y, 1.6, 0, Math.PI * 2); g!.fill(); }
    }
  }

  const pos = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const hit = (x: number, y: number) => {
    const order = [...bodies].sort((a, b) => b.y - a.y); // nearest (lowest on screen) first
    return order.find((b) => Math.hypot(x - b.x, y - b.y) < b.size + 8) ?? null;
  };

  canvas.addEventListener('pointermove', (e) => {
    const p = pos(e);
    if (down && e.pointerId === down.id) { aim = p; return; }
    if (e.pointerType === 'mouse') mouse = p;
  });
  canvas.addEventListener('pointerleave', () => { mouse = null; hover = null; });
  canvas.addEventListener('pointerdown', (e) => {
    const p = pos(e);
    const b = hit(p.x, p.y);
    if (b) { hover = b; onPick(b.slug); return; }
    down = { ...p, id: e.pointerId };
    aim = p;
    canvas.setPointerCapture(e.pointerId);
  });
  const release = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const p = pos(e);
    const dx = p.x - down.x, dy = p.y - down.y;
    if (Math.hypot(dx, dy) < 8) {
      const [vx, vy] = tapVelocity(down.x, down.y);
      throwComet(down.x, down.y, vx, vy);
    } else {
      throwComet(down.x, down.y, dx * AIM, dy * AIM);
    }
    down = null; aim = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', () => { down = null; aim = null; });

  // ---- the loop ----

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) last = performance.now(); }).observe(canvas);
  addEventListener('resize', layout);

  function frame(now: number) {
    requestAnimationFrame(frame);
    if (!visible) return;
    const dt = Math.min(40, now - last);
    last = now;
    if (!down) {
      hover = mouse ? hit(mouse.x, mouse.y) : null;
      canvas.style.cursor = hover ? 'pointer' : 'crosshair';
    }
    speed += ((hover ? 0.12 : 1) - speed) * 0.08;
    t += dt * speed;
    place();

    for (let i = comets.length - 1; i >= 0; i--) {
      const c = comets[i];
      c.age += dt;
      c.trail.push(c.x, c.y);
      if (c.trail.length > 80) c.trail.splice(0, 2);
      if (step(c, dt) === 'gone' || c.age > 14000) comets.splice(i, 1);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.96; s.vy *= 0.96;
      if (s.age > 700) sparks.splice(i, 1);
    }

    g!.clearRect(0, 0, w, h);
    g!.strokeStyle = 'rgba(241, 238, 228, 0.07)';
    g!.lineWidth = 1;
    for (const b of bodies) { g!.beginPath(); g!.ellipse(cx, cy, b.r * R, b.r * R * tilt, 0, 0, Math.PI * 2); g!.stroke(); }

    const behind = bodies.filter((b) => !b.front).sort((a, b) => a.y - b.y);
    const ahead = bodies.filter((b) => b.front).sort((a, b) => a.y - b.y);
    const ex = opts.extras?.() ?? { moons: [false, false, false] };
    for (const b of behind) planet(b, ex);
    sun(now);
    for (const b of ahead) planet(b, ex);
    comets.forEach(trail);
    for (const s of sparks) {
      g!.globalAlpha = 1 - s.age / 700;
      g!.fillStyle = s.color;
      g!.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
    }
    g!.globalAlpha = 1;
    if (down && aim && Math.hypot(aim.x - down.x, aim.y - down.y) >= 8) {
      preview(down.x, down.y, (aim.x - down.x) * AIM, (aim.y - down.y) * AIM);
      g!.strokeStyle = 'rgba(241, 238, 228, 0.5)';
      g!.beginPath(); g!.moveTo(down.x, down.y); g!.lineTo(aim.x, aim.y); g!.stroke();
    }
    bodies.forEach(label);
  }

  layout();
  place();
  requestAnimationFrame(frame);

  // One comet on arrival, so the trick shows itself.
  setTimeout(() => {
    const x = cx - R * 0.95, y = cy - R * tilt * 1.6;
    const [vx, vy] = tapVelocity(x, y);
    throwComet(x, y, Math.abs(vx), Math.abs(vy) * 0.4 + 0.02);
  }, still ? 0 : 900);
}

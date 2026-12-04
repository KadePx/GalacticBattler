// {{NAME}}: plain canvas 2D starter. Steer with the mouse or a finger, collect the orbs.
// A fixed-step update (sim) and a draw every frame (render): keep game rules in update().
export {}; // a module, so its names don't clash with other games' starters

const ACCENT = '{{ACCENT}}';
const STEP = 1 / 60;

const host = document.getElementById('game')!;
const scoreEl = document.getElementById('score')!;
const cv = document.createElement('canvas');
host.append(cv);
const ctx = cv.getContext('2d')!;

let w = 0, h = 0;
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  w = innerWidth; h = innerHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

const player = { x: w / 2, y: h / 2, r: 14 };
const target = { x: w / 2, y: h / 2 };
let orb = spawn();
let score = 0;

host.addEventListener('pointermove', (e) => { target.x = e.clientX; target.y = e.clientY; });
host.addEventListener('pointerdown', (e) => { target.x = e.clientX; target.y = e.clientY; });

function spawn() { return { x: 40 + Math.random() * (w - 80), y: 60 + Math.random() * (h - 100), r: 9 }; }

function update(dt: number) {
  player.x += (target.x - player.x) * Math.min(1, dt * 8);
  player.y += (target.y - player.y) * Math.min(1, dt * 8);
  if (Math.hypot(player.x - orb.x, player.y - orb.y) < player.r + orb.r) {
    score++; scoreEl.textContent = String(score); orb = spawn();
  }
}

function render(t: number) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(orb.x, orb.y, orb.r + Math.sin(t * 0.006) * 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = ACCENT;
  ctx.beginPath(); ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2); ctx.fill();
}

let last = performance.now(), acc = 0;
function frame(now: number) {
  acc += Math.min(0.25, (now - last) / 1000); last = now;
  while (acc >= STEP) { update(STEP); acc -= STEP; }
  render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

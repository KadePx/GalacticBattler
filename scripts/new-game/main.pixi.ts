// {{NAME}}: PixiJS starter. Steer with the mouse or a finger, collect the orbs.
import { Application, Graphics } from 'pixi.js';

const ACCENT = '{{ACCENT}}';
const scoreEl = document.getElementById('score')!;

// Top-level await needs a newer build target than the site uses, so start up in a function.
void (async () => {
  const app = new Application();
  await app.init({ background: '{{BG}}', resizeTo: window, antialias: true, resolution: Math.min(2, devicePixelRatio || 1), autoDensity: true });
  document.getElementById('game')!.append(app.canvas);

  const player = new Graphics().circle(0, 0, 14).fill(ACCENT);
  const orb = new Graphics().circle(0, 0, 9).fill('#ffd166');
  app.stage.addChild(orb, player);
  player.position.set(app.screen.width / 2, app.screen.height / 2);

  const target = { x: player.x, y: player.y };
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;
  app.stage.on('globalpointermove', (e) => { target.x = e.global.x; target.y = e.global.y; });

  let score = 0, t = 0;
  const moveOrb = () => orb.position.set(40 + Math.random() * (app.screen.width - 80), 60 + Math.random() * (app.screen.height - 100));
  moveOrb();

  app.ticker.add((tk) => {
    const dt = tk.deltaMS / 1000;
    t += dt;
    const k = Math.min(1, dt * 8);
    player.x += (target.x - player.x) * k;
    player.y += (target.y - player.y) * k;
    orb.scale.set(1 + Math.sin(t * 6) * 0.2);
    if (Math.hypot(player.x - orb.x, player.y - orb.y) < 23) {
      score++; scoreEl.textContent = String(score); moveOrb();
    }
  });
})();

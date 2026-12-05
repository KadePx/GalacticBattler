// The night behind the landing page: one faint glow low on the horizon and slow, twinkling stars
// that lean a little toward the pointer. Still (one painted frame) when reduced motion is asked for.
export function sky(c: HTMLCanvasElement) {
  const g = c.getContext('2d');
  if (!g) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, mx = 0, my = 0, tx = 0, ty = 0;
  let stars: { x: number; y: number; z: number; tw: number; warm: boolean }[] = [];

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    c.width = w * dpr; c.height = h * dpr;
    g!.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from({ length: Math.round((w * h) / 2600) }, () => ({
      x: Math.random() * w, y: Math.random() * h, z: Math.random() ** 2.4,
      tw: Math.random() * Math.PI * 2, warm: Math.random() < 0.1,
    }));
  }

  function frame(t: number) {
    tx += (mx - tx) * 0.03; ty += (my - ty) * 0.03;
    g!.clearRect(0, 0, w, h);
    const glow = g!.createRadialGradient(w * 0.7, h * 1.05, 0, w * 0.7, h * 1.05, Math.max(w, h) * 0.75);
    glow.addColorStop(0, 'rgba(255, 190, 110, 0.10)');
    glow.addColorStop(0.45, 'rgba(120, 110, 220, 0.07)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g!.fillStyle = glow;
    g!.fillRect(0, 0, w, h);
    for (const s of stars) {
      const x = s.x - tx * (3 + s.z * 22), y = s.y - ty * (3 + s.z * 22);
      const a = (still ? 0.8 : 0.55 + 0.45 * Math.sin(t * 0.0013 + s.tw)) * (0.35 + s.z * 0.65);
      g!.fillStyle = s.warm ? `rgba(255, 214, 150, ${a})` : `rgba(236, 238, 255, ${a})`;
      const size = 0.6 + s.z * 1.6;
      g!.fillRect(x, y, size, size);
    }
    if (!still) requestAnimationFrame(frame);
  }

  addEventListener('resize', () => { resize(); if (still) frame(0); });
  if (!still) addEventListener('pointermove', (e) => { mx = e.clientX / w - 0.5; my = e.clientY / h - 0.5; });
  resize();
  if (still) frame(0); else requestAnimationFrame(frame);
}

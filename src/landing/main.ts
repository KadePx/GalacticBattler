// Landing page: the starry background, the planet hero, and small live chips on the tiles
// (the worlds' current year, when today's puzzles change).
import { when } from '../hollowlands/config';
import { dayKey, untilNext } from '../daily/day';
import { TRIO, trioDone } from '../daily/trio';
import { sky } from './sky';
import { orrery, type Planet } from './orrery';

sky(document.getElementById('sky') as HTMLCanvasElement);

const planets = JSON.parse(document.getElementById('planets')?.textContent ?? '[]') as Planet[];
orrery(document.getElementById('orrery') as HTMLCanvasElement, planets, (slug) => location.assign(`/${slug}/`));

if (matchMedia('(pointer: coarse)').matches) {
  const hint = document.getElementById('hint');
  if (hint) hint.textContent = 'Tap a planet to play. Tap the sky to throw a comet.';
}

const CW_TICKS_PER_YEAR = 12; // src/commonworld/sim/types.ts: one tick is a month

async function get<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

function chip(slug: string, text: string | null) {
  const el = document.querySelector<HTMLElement>(`.chip[data-live="${slug}"]`);
  if (!el || !text) return;
  el.textContent = text;
  el.hidden = false;
}

function daily() {
  const done = trioDone(dayKey());
  const all = TRIO.every((g) => done[g.slug]);
  chip('daily', all ? `Done today. New in ${untilNext()}` : `New in ${untilNext()}`);
}

daily();
setInterval(daily, 60_000);

get<{ sites: { pop: number; tick: number }[] }>('/api/hl/region').then((r) => {
  const ticks = r?.sites?.filter((s) => s.pop > 0).map((s) => s.tick) ?? [];
  if (ticks.length) chip('hollow-lands', `Year ${when(Math.max(...ticks)).year}`);
});
get<{ tick: number }>('/api/cw/state').then((s) => {
  if (s && typeof s.tick === 'number' && s.tick >= CW_TICKS_PER_YEAR) {
    chip('commonworld', `Year ${Math.floor(s.tick / CW_TICKS_PER_YEAR).toLocaleString('en-US')}`);
  }
});

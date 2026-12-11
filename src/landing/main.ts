// Landing page: the starry background, the planet hero, the living worlds' numbers right under it,
// and small live chips on the tiles (the worlds' year, when today's puzzles change).
import { when, SEASON_NAMES } from '../hollowlands/config';
import { dayKey, untilNext } from '../daily/day';
import { TRIO, trioDone } from '../daily/trio';
import { sky } from './sky';
import { orrery, type Planet } from './orrery';

sky(document.getElementById('sky') as HTMLCanvasElement);

const planets = JSON.parse(document.getElementById('planets')?.textContent ?? '[]') as Planet[];
// Which of today's puzzles you have played, for the line under each daily planet.
let played: boolean[] = [];
const readPlayed = () => { const d = trioDone(dayKey()); played = TRIO.map((g) => !!d[g.slug]); };
readPlayed();
setInterval(readPlayed, 60_000);
orrery(document.getElementById('orrery') as HTMLCanvasElement, planets, (slug) => location.assign(`/${slug}/`), {
  extras: () => ({ moons: played }),
  sub: (slug) => {
    const i = TRIO.findIndex((g) => g.slug === slug);
    if (i < 0) return null;
    return played[i] ? 'Played today' : 'New puzzle today';
  },
});

if (matchMedia('(pointer: coarse)').matches) {
  const hint = document.getElementById('hint');
  if (hint) hint.textContent = 'Tap a planet to play. Tap the sky to throw a comet.';
}

const CW_TICKS_PER_YEAR = 12; // src/commonworld/sim/types.ts: one tick is a month
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

async function get<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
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

// Each daily's chip says when it changes; the hero button goes straight into the next one you haven't played.
function daily() {
  const done = trioDone(dayKey());
  for (const g of TRIO) chip(g.slug, done[g.slug] ? `Played. New in ${untilNext()}` : `New in ${untilNext()}`);
  const btn = document.getElementById('play-daily') as HTMLAnchorElement | null;
  const next = TRIO.find((g) => !done[g.slug]);
  if (btn) {
    btn.href = `/${(next ?? TRIO[0]).slug}/`;
    btn.textContent = !next ? 'See today’s results' : next === TRIO[0] ? 'Play today’s puzzles' : `Next: ${next.name}`;
  }
}
daily();
setInterval(daily, 60_000);

// ---- the worlds' numbers ----

type Fmt = (n: number) => string;
const whole: Fmt = (n) => Math.round(n).toLocaleString('en-US');
const compact: Fmt = (n) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
interface Stat { label: string; value: number; fmt?: Fmt }

const counters: { el: HTMLElement; value: number; fmt: Fmt }[] = [];

function show(slug: string, whenText: string, stats: Stat[], note?: string, link?: { text: string; href: string }) {
  const box = document.getElementById(`nw-${slug}`);
  if (!box) return;
  box.querySelector('.nw-when')!.textContent = whenText;
  const dl = box.querySelector('.nw-stats')!;
  dl.replaceChildren(
    ...stats.map((s) => {
      const div = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = s.label;
      const fmt = s.fmt ?? whole;
      dd.textContent = fmt(s.value);
      counters.push({ el: dd, value: s.value, fmt });
      div.append(dt, dd);
      return div;
    }),
  );
  const n = box.querySelector<HTMLElement>('.nw-note')!;
  if (note) { n.textContent = note; n.hidden = false; }
  if (link) {
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.text;
    a.className = 'nw-go';
    if (note) n.append(' ');
    n.append(a);
    n.hidden = false;
  }
  box.hidden = false;
  document.getElementById('pulse')!.hidden = false;
  watch();
}

// The numbers count up once, the first time the band comes into view.
let counted = false;
let observer: IntersectionObserver | null = null;
function watch() {
  if (still || counted || observer) return;
  const band = document.getElementById('pulse')!;
  observer = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    counted = true;
    observer!.disconnect();
    const start = performance.now();
    const list = counters.slice();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 1200);
      const ease = 1 - (1 - k) ** 3;
      for (const c of list) c.el.textContent = c.fmt(c.value * ease);
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { threshold: 0.4 });
  observer.observe(band);
}

interface HlSite { name: string; pop: number; ruler?: string; tick: number; wars: string[] }

get<{ sites: HlSite[] }>('/api/hl/region').then((r) => {
  const sites = r?.sites?.filter((s) => s.pop > 0) ?? [];
  if (!sites.length) return;
  const w = when(Math.max(...sites.map((s) => s.tick)));
  const pop = sites.reduce((a, s) => a + s.pop, 0);
  const wars = sites.reduce((a, s) => a + (s.wars?.length ?? 0), 0) / 2;
  const big = sites.reduce((a, s) => (s.pop > a.pop ? s : a));
  chip('hollow-lands', `Year ${w.year}`);
  show(
    'hollow-lands',
    `${SEASON_NAMES[w.season]} of year ${w.year}`,
    [
      { label: 'people', value: pop },
      { label: 'colonies', value: sites.length },
      { label: wars === 1 ? 'war' : 'wars', value: wars },
    ],
    big.ruler ? `Biggest: ${big.name}, ruled by ${big.ruler}` : undefined,
  );
});

interface CwNext { phase: 'none' | 'vote' | 'prep'; held?: boolean; startAt?: number | null; now?: number; voters?: number; peoples?: unknown[] }

/** "2 days", "5 hours", "20 minutes": how long until a moment. */
function until(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m >= 2880) return `${Math.round(m / 1440)} days`;
  if (m >= 120) return `${Math.round(m / 60)} hours`;
  return `${m} minutes`;
}

Promise.all([get<{ tick: number }>('/api/cw/state'), get<CwNext>('/api/cw/next')]).then(async ([s, next]) => {
  if (!s || typeof s.tick !== 'number') return;
  const year = Math.floor(s.tick / CW_TICKS_PER_YEAR);
  const coming = next && next.phase !== 'none' ? next : null;
  if (!coming && s.tick < CW_TICKS_PER_YEAR) return;
  // Yearly records: civ, people, settlements, tiles, repeated (src/commonworld/history.ts).
  const y = await get<{ years: { year: number; stats: string }[] }>(`/api/cw/years?from=${Math.max(0, year - 2)}&to=${year}`);
  const last = y?.years?.at(-1);
  let peoples = 0, people = 0, towns = 0;
  try {
    const st = JSON.parse(last?.stats ?? '[]') as number[];
    for (let i = 0; i + 3 < st.length; i += 4) {
      if (st[i + 1] > 0) peoples++;
      people += st[i + 1];
      towns += st[i + 2];
    }
  } catch { /* fall back to the year alone */ }
  const counts: Stat[] = peoples
    ? [
        { label: 'peoples', value: peoples },
        { label: 'people', value: people, fmt: compact },
        { label: 'towns', value: towns },
      ]
    : [];
  if (coming) {
    // A new world is on its way. What stands here are the last world's final numbers.
    const ended = coming.held && year > 0 ? [{ label: 'years it lasted', value: year } as Stat, ...counts] : [];
    const tail = ended.length ? 'That is how the last world ended.' : undefined;
    if (coming.phase === 'vote') {
      chip('commonworld', 'Vote now');
      show('commonworld', 'A new world is coming. Vote on its map now.', ended, tail, { text: 'Vote on the map', href: '/commonworld/' });
    } else {
      const left = coming.startAt && coming.now ? coming.startAt - coming.now : 0;
      chip('commonworld', left > 0 ? `Starts in ${until(left)}` : 'Starting soon');
      show('commonworld', left > 0 ? `A new world begins in ${until(left)}. Found your people before it starts.` : 'A new world begins soon. Found your people before it starts.', ended, tail, { text: 'Found your people', href: '/commonworld/' });
    }
    return;
  }
  chip('commonworld', `Year ${year.toLocaleString('en-US')}`);
  show('commonworld', `Year ${year.toLocaleString('en-US')}, one more every hour`, counts);
});

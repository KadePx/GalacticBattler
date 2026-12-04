// The three dailies as a set: each game marks today done with a one-line summary, and every result
// card shows the other two (play / done) plus, once all three are done, one share for the lot.
import { dayKey, link } from './day';

export const DAILY_LAUNCH = '2026-12-04'; // daily #1 for all three

export const TRIO = [
  { slug: 'orbit-golf', name: 'Orbit Golf', icon: '⛳' },
  { slug: 'chain-pop', name: 'Chain Pop', icon: '💥' },
  { slug: 'daily-descent', name: 'Daily Descent', icon: '🗝️' },
] as const;
export type TrioSlug = (typeof TRIO)[number]['slug'];

const key = (day: string) => `daily:trio:${day}`;

export function trioDone(day: string): Partial<Record<TrioSlug, string>> {
  try { return JSON.parse(localStorage.getItem(key(day)) ?? '{}') ?? {}; } catch { return {}; }
}

/** Record today's result line for this game ("14 (-2) 🟢⚪🟠⚪🌟"). */
export function markDone(slug: TrioSlug, day: string, summary: string) {
  const done = trioDone(day);
  done[slug] = summary;
  try { localStorage.setItem(key(day), JSON.stringify(done)); } catch { /* ignore */ }
}

const allDone = (day: string) => TRIO.every((g) => trioDone(day)[g.slug]);

/** Days in a row with all three done, ending today or yesterday. */
export function trioStreak(): number {
  let d = dayKey();
  if (!allDone(d)) d = dayKey(Date.now() - 864e5);
  let n = 0;
  while (allDone(d)) { n++; d = dayKey(Date.parse(d + 'T00:00:00Z') - 864e5); }
  return n;
}

/** One share for all three, or null until all three are done. */
export function trioShare(day: string, num: number): string | null {
  if (!allDone(day)) return null;
  const done = trioDone(day);
  const s = trioStreak();
  return [`itskade.space dailies #${num}`, ...TRIO.map((g) => `${g.icon} ${done[g.slug]}`), ...(s > 1 ? [`🔥 ${s}-day trio streak`] : []), link('daily')].join('\n');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The strip under a result card: the other two dailies, played or not. */
export function trioHtml(current: TrioSlug, day: string): string {
  const done = trioDone(day);
  const q = day === dayKey() ? '' : `?day=${day}`;
  const rows = TRIO.filter((g) => g.slug !== current).map((g) => {
    const r = done[g.slug];
    return r
      ? `<div class="dtrio-row done"><span>${g.icon} ${g.name}</span><span>✓ ${esc(r.split('\n')[0])}</span></div>`
      : `<a class="dtrio-row" href="/${g.slug}/${q}"><span>${g.icon} ${g.name}</span><span class="dtrio-go">Play →</span></a>`;
  });
  return `<div class="dtrio"><div class="dboard-h">Today's other dailies</div>${rows.join('')}</div>`;
}

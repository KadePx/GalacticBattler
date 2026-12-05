// The landing page's opening sentence: what is happening on the site right now, read from the two
// live worlds and today's dailies. If a world can't be reached its clause is left out; if neither
// can, the static sentence in index.html stays.
import { when, SEASON_NAMES } from '../hollowlands/config';
import { dayKey, untilNext } from '../daily/day';
import { TRIO, trioDone, trioStreak } from '../daily/trio';
import { sky } from './sky';

sky(document.getElementById('sky') as HTMLCanvasElement);

const CW_TICKS_PER_YEAR = 12; // src/commonworld/sim/types.ts: one tick is a month

interface HlSite { pop: number; tick: number; wars: string[] }
interface HlRegion { sites: HlSite[] }
interface CwState { tick: number }

const num = (n: number) => n.toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`);
const lit = (s: string | number) => `<b class="n">${esc(String(s))}</b>`;
const name = (cls: string, href: string, s: string) => `<a class="nm ${cls}" href="${href}">${esc(s)}</a>`;

async function get<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

function hollow(r: HlRegion | null) {
  const sites = r?.sites?.filter((s) => s.pop > 0) ?? [];
  if (!sites.length) return null;
  const w = when(Math.max(...sites.map((s) => s.tick)));
  const pop = sites.reduce((a, s) => a + s.pop, 0);
  const war = sites.filter((s) => s.wars?.length).length;
  const season = SEASON_NAMES[w.season].toLowerCase();
  const wars = war === 0 ? 'and none of them are at war' : war === 1 ? `and ${lit(1)} of them is at war` : `and ${lit(war)} of them are at war`;
  return {
    sentence: `In ${name('hl', '/hollow-lands/', 'Hollow Lands')} it is ${lit(`${season} of year ${w.year}`)}. ${lit(num(pop))} people live in ${lit(sites.length)} colonies, ${wars}.`,
    line: `${cap(season)} of year ${w.year}. ${num(pop)} people in ${sites.length} colonies${war ? `, ${war} at war` : ''}.`,
  };
}

function common(s: CwState | null) {
  if (!s || typeof s.tick !== 'number' || s.tick < CW_TICKS_PER_YEAR) return null;
  const y = num(Math.floor(s.tick / CW_TICKS_PER_YEAR));
  return {
    sentence: `${name('cw', '/commonworld/', 'Commonworld')} has reached ${lit(`year ${y}`)}.`,
    line: `Year ${y}, five more every hour.`,
  };
}

function daily(): string {
  const day = dayKey();
  const done = trioDone(day);
  const played = TRIO.filter((g) => done[g.slug]).length;
  const link = name('dy', '/daily/', played ? 'today’s puzzles' : `today’s three puzzles`);
  const left = lit(untilNext());
  if (played === 0) return `${cap(link)} change in ${left}.`;
  if (played < 3) return `You’ve played ${lit(played)} of ${link}; they change in ${left}.`;
  const st = trioStreak();
  return `You’ve finished all of ${link}${st > 1 ? `, ${lit(st)} days running` : ''}. New ones in ${left}.`;
}

// Capitalise the first visible letter, even inside a leading tag.
function cap(s: string) {
  return s.replace(/^((?:<[^>]+>)*)(\p{Ll})/u, (_, tags: string, c: string) => tags + c.toUpperCase());
}

const out = document.getElementById('bulletin')!;
function render(hl: ReturnType<typeof hollow>, cw: ReturnType<typeof common>) {
  if (!hl && !cw) return; // keep the static sentence
  out.innerHTML = [hl?.sentence, cw?.sentence, daily()].filter(Boolean).join(' ');
  out.classList.add('is-live');
  for (const [slug, v] of [['hollow-lands', hl], ['commonworld', cw]] as const) {
    const el = document.querySelector<HTMLElement>(`[data-live="${slug}"]`);
    if (el && v) { el.textContent = v.line; el.hidden = false; }
  }
}

(async () => {
  const [r, s] = await Promise.all([get<HlRegion>('/api/hl/region'), get<CwState>('/api/cw/state')]);
  const hl = hollow(r);
  const cw = common(s);
  render(hl, cw);
  // The countdown moves; refresh the sentence each minute without fetching again.
  setInterval(() => render(hl, cw), 60_000);
})();

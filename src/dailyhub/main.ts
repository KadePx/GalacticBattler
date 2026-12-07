// The daily hub: today's three games, how you did in each, the trio streak, and the last week's puzzles.
import './hub.css';
import { currentDay, dayKey, dayNum, share, untilNext } from '../daily/day';
import { DAILY_LAUNCH, TRIO, trioDone, trioShare, trioStreak } from '../daily/trio';
import { iconize } from '../daily/icons';

const BLURB: Record<string, string> = {
  'orbit-golf': 'Five holes. Bend the ball around planets into the wormhole.',
  'chain-pop': 'One board, three taps. Set off the biggest chain reaction you can.',
  'daily-descent': 'Ten rooms, one boss. Pick your path and get out rich.',
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hub = document.getElementById('hub')!;
const day = currentDay();
const today = dayKey();
const num = dayNum(day, DAILY_LAUNCH);

function render() {
  const done = trioDone(day);
  const q = day === today ? '' : `?day=${day}`;
  const n = TRIO.filter((g) => done[g.slug]).length;
  const s = trioStreak();
  const all = trioShare(day, num);
  const past: string[] = [];
  for (let i = 1; i <= 7; i++) {
    const d = dayKey(Date.parse(today + 'T00:00:00Z') - i * 864e5);
    if (d < DAILY_LAUNCH) break;
    const dd = trioDone(d);
    past.push(`<a class="past" href="/daily/?day=${d}"><span>#${dayNum(d, DAILY_LAUNCH)}</span><span>${TRIO.map((g) => (dd[g.slug] ? g.icon : '·')).join(' ')}</span></a>`);
  }
  hub.innerHTML = iconize(`
    <header>
      <div class="kick">Daily #${num}${day === today ? '' : ` · ${day}`}</div>
      <h1>Today's three</h1>
      <p class="sub">The same puzzles for everyone, new at midnight UTC.</p>
      <div class="meter"><b>${n}/3</b> done${s ? ` · 🔥 ${s}-day trio streak` : ''} · next in <b class="next">${untilNext()}</b></div>
    </header>
    <section class="cards">
      ${TRIO.map((g) => {
        const r = done[g.slug];
        return `<a class="card ${r ? 'done' : ''}" href="/${g.slug}/${q}">
          <div class="icon">${g.icon}</div>
          <div class="text"><h2>${g.name}</h2>${r ? `<p class="res">${esc(r)}</p>` : `<p>${BLURB[g.slug]}</p>`}</div>
          <div class="go">${r ? '✓' : 'Play'}</div>
        </a>`;
      }).join('')}
    </section>
    ${all ? '<button class="shareall">Share all three</button>' : ''}
    ${past.length ? `<section class="pasts"><h3>Past puzzles</h3>${past.join('')}</section>` : ''}`);
  const b = hub.querySelector<HTMLButtonElement>('.shareall');
  if (b && all) b.onclick = async () => { const r = await share(all); b.textContent = r === 'failed' ? all : r === 'copied' ? 'Copied!' : 'Shared!'; };
}
render();
setInterval(() => { const el = hub.querySelector('.next'); if (el) el.textContent = untilNext(); }, 30_000);
addEventListener('pageshow', render); // back from a game: show the new result

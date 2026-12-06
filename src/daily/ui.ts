// The daily games' shared overlay: an intro card before you start and a result card when you finish,
// with share, streak and the countdown to tomorrow's puzzle. Styles in ./daily.css.
import './daily.css';
import { isMuted, share, toggleMute, untilNext } from './day';
import { trioHtml, trioShare, type TrioSlug } from './trio';
import { iconize } from './icons';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let root: HTMLDivElement | null = null;
let timer = 0;

export function closeCard() {
  root?.remove();
  root = null;
  clearInterval(timer);
}

export interface Card {
  kicker?: string; // small line above the title ("Orbit Golf #12")
  title: string;
  html: string; // body: trusted markup made by the game
  share?: string; // text for the Share button
  button?: { label: string; onClick: () => void }; // main action ("Tee off", "Look at the board")
  countdown?: boolean; // "Next puzzle in 5h 12m"
  streak?: number;
  best?: number; // best streak
  played?: number;
  trio?: { slug: TrioSlug; day: string; num: number }; // show the other dailies under the card
}

/** Shows the card; returns its element. `.dslot` in it is an empty spot for things that load later (a leaderboard). */
export function showCard(c: Card): HTMLElement {
  closeCard();
  root = document.createElement('div');
  root.className = 'dcard-wrap';
  root.innerHTML = iconize(`
    <div class="dcard" role="dialog" aria-modal="true" aria-labelledby="dtitle">
      ${c.kicker ? `<div class="dkick">${esc(c.kicker)}</div>` : ''}
      <h1 id="dtitle">${esc(c.title)}</h1>
      <div class="dbody">${c.html}</div>
      ${c.share ? `<pre class="dshare">${esc(c.share)}</pre>` : ''}
      <div class="dbtns">
        ${c.button ? `<button class="dmain">${esc(c.button.label)}</button>` : ''}
        ${c.share ? `<button class="dsharebtn">Share result</button>` : ''}
      </div>
      ${c.streak ? `<div class="dfoot">🔥 ${c.streak} day${c.streak === 1 ? '' : 's'} in a row${c.best && c.best > c.streak ? ` · best ${c.best}` : ''}${c.played && c.played > 1 ? ` · ${c.played} played` : ''}</div>` : ''}
      ${c.countdown ? `<div class="dfoot">Next puzzle in <b class="dnext">${untilNext()}</b></div>` : ''}
      <div class="dslot"></div>
      ${c.trio ? trioHtml(c.trio.slug, c.trio.day) : ''}
    </div>`);
  document.body.append(root);
  const main = root.querySelector<HTMLButtonElement>('.dmain');
  if (main && c.button) {
    main.onclick = () => c.button!.onClick();
    main.focus();
  }
  const sb = root.querySelector<HTMLButtonElement>('.dsharebtn');
  if (sb && c.share) {
    sb.onclick = async () => {
      const r = await share(c.share!);
      sb.textContent = r === 'copied' ? 'Copied' : r === 'shared' ? 'Shared' : 'Copy the text above';
      if (r !== 'copied' && r !== 'shared') root?.querySelector('.dshare')?.classList.add('show');
    };
  }
  const all = c.trio ? trioShare(c.trio.day, c.trio.num) : null;
  if (all) {
    const b = document.createElement('button');
    b.className = 'dtrio-all';
    b.textContent = 'Share all three';
    b.onclick = async () => {
      const r = await share(all);
      b.textContent = r === 'copied' ? 'Copied all three' : r === 'shared' ? 'Shared' : all;
    };
    root.querySelector('.dtrio')?.append(b);
  }
  if (c.countdown) {
    timer = window.setInterval(() => {
      const el = root?.querySelector('.dnext');
      if (el) el.textContent = untilNext();
    }, 30_000);
  }
  return root;
}

const SPEAKER = '<path d="M2.5 6h2.6L8.6 3v10L5.1 10H2.5z" fill="currentColor"/>';
const WAVES = '<path d="M11 5.6a3.4 3.4 0 0 1 0 4.8M12.9 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';
const CROSS = '<path d="M11 6l3.4 4M14.4 6 11 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';

/** A small mute toggle, top right, shaped like the home button. */
export function muteButton() {
  const b = document.createElement('button');
  b.className = 'dmute';
  const draw = () => {
    b.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${SPEAKER}${isMuted() ? CROSS : WAVES}</svg>`;
    b.setAttribute('aria-label', isMuted() ? 'Sound is off. Turn it on' : 'Sound is on. Turn it off');
    b.classList.toggle('off', isMuted());
  };
  b.onclick = () => { toggleMute(); draw(); };
  draw();
  document.body.append(b);
}

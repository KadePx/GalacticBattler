// The daily games' shared overlay: an intro card before you start and a result card when you finish,
// with share, streak and the countdown to tomorrow's puzzle. Styles in ./daily.css.
import './daily.css';
import { isMuted, share, toggleMute, untilNext } from './day';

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
}

/** Shows the card; returns its element. `.dslot` in it is an empty spot for things that load later (a leaderboard). */
export function showCard(c: Card): HTMLElement {
  closeCard();
  root = document.createElement('div');
  root.className = 'dcard-wrap';
  root.innerHTML = `
    <div class="dcard" role="dialog" aria-modal="true">
      ${c.kicker ? `<div class="dkick">${esc(c.kicker)}</div>` : ''}
      <h1>${esc(c.title)}</h1>
      <div class="dbody">${c.html}</div>
      ${c.share ? `<pre class="dshare">${esc(c.share)}</pre>` : ''}
      <div class="dslot"></div>
      <div class="dbtns">
        ${c.button ? `<button class="dmain">${esc(c.button.label)}</button>` : ''}
        ${c.share ? `<button class="dsharebtn">Share result</button>` : ''}
      </div>
      ${c.streak ? `<div class="dfoot">🔥 ${c.streak} day${c.streak === 1 ? '' : 's'} in a row</div>` : ''}
      ${c.countdown ? `<div class="dfoot">Next puzzle in <b class="dnext">${untilNext()}</b></div>` : ''}
    </div>`;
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
      sb.textContent = r === 'copied' ? 'Copied!' : r === 'shared' ? 'Shared!' : 'Select the text above to copy';
    };
  }
  if (c.countdown) {
    timer = window.setInterval(() => {
      const el = root?.querySelector('.dnext');
      if (el) el.textContent = untilNext();
    }, 30_000);
  }
  return root;
}

/** A small mute toggle in the top bar. */
export function muteButton() {
  const b = document.createElement('button');
  b.className = 'hud dmute';
  const draw = () => { b.textContent = isMuted() ? '🔇' : '🔊'; b.setAttribute('aria-label', isMuted() ? 'Sound off' : 'Sound on'); };
  b.onclick = () => { toggleMute(); draw(); };
  draw();
  document.body.append(b);
}

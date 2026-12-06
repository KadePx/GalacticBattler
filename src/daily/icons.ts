// Small drawn icons for the daily games' interface, in place of emoji. Text is still written with the
// emoji (game text, share text, saved summaries); iconize() swaps them for these at render time, in text
// only, never inside tags or a <pre> (the share text there is meant to be copied as is).
// Each icon is 1em square and coloured by its class in daily.css, so it sits in a line of text.
// The creatures, bosses, relics and boss weaknesses in Daily Descent keep their emoji: they are its pictures.

import './icons.css';

const P: Record<string, string> = {
  heart: '<path d="M8 13.6S2.4 10.2 2.4 6.1a2.8 2.8 0 0 1 5.6-1 2.8 2.8 0 0 1 5.6 1c0 4.1-5.6 7.5-5.6 7.5z" fill="currentColor"/>',
  coin: '<circle cx="8" cy="8" r="5.8" fill="currentColor"/><circle cx="8" cy="8" r="3.4" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="1.3"/>',
  sword: '<path d="M13 3 6.4 9.6M4.6 7.8l3.6 3.6M3 13l2.4-2.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M13 3l.2 2.2L7 11.4 4.6 9z" fill="currentColor"/>',
  shield: '<path d="M8 1.8 13.2 4v4c0 3.1-2.2 5.2-5.2 6.2C5 13.2 2.8 11.1 2.8 8V4z" fill="currentColor"/>',
  flask: '<path d="M6.4 2h3.2M7 2.2v3.9L3.6 12a1.3 1.3 0 0 0 1.1 2h6.6a1.3 1.3 0 0 0 1.1-2L9 6.1V2.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M4.9 10h6.2l1.2 2.2a1 1 0 0 1-.9 1.4H4.6a1 1 0 0 1-.9-1.4z" fill="currentColor"/>',
  skull: '<path d="M8 2C4.8 2 2.8 4.1 2.8 6.9c0 1.8.9 3 2.2 3.6V13h6v-2.5c1.3-.6 2.2-1.8 2.2-3.6C13.2 4.1 11.2 2 8 2z" fill="currentColor"/><circle cx="6" cy="7.4" r="1.25" fill="#000" fill-opacity=".7"/><circle cx="10" cy="7.4" r="1.25" fill="#000" fill-opacity=".7"/>',
  crown: '<path d="M2 12.5h12l.8-7.2-3.6 2.6L8 3 4.8 7.9 1.2 5.3z" fill="currentColor"/>',
  exit: '<path d="M8.5 2.6H3.8v10.8h4.7M6.8 8h7M11.2 5.4 13.8 8l-2.6 2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  sun: '<circle cx="8" cy="8" r="3" fill="currentColor"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  check: '<path d="M3 8.6l3.1 3L13 4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  flame: '<path d="M8 14.2c-2.9 0-4.6-1.9-4.6-4.3C3.4 6.5 7 5.4 7 1.8c2.6 1.5 5.6 4.4 5.6 8.1 0 2.4-1.7 4.3-4.6 4.3z" fill="currentColor"/><path d="M8 13.4c-1.2 0-2-.8-2-1.9 0-1.5 1.5-2 1.6-3.6 1.1.7 2.4 2 2.4 3.6 0 1.1-.8 1.9-2 1.9z" fill="#fff" fill-opacity=".45"/>',
  medal: '<path d="M5 1.8 8 6.2l3-4.4" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="1.6"/><circle cx="8" cy="10" r="4.2" fill="currentColor"/><circle cx="8" cy="10" r="2.3" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.1"/>',
  star: '<path d="M8 1.6l1.9 4.1 4.5.5-3.4 3 1 4.4L8 11.3l-4 2.3 1-4.4-3.4-3 4.5-.5z" fill="currentColor"/>',
  spark: '<path d="M8 1.5c.5 3.2 1.3 4 4.5 4.5-3.2.5-4 1.3-4.5 4.5C7.5 7.3 6.7 6.5 3.5 6c3.2-.5 4-1.3 4.5-4.5zM12.5 10c.2 1.4.6 1.8 2 2-1.4.2-1.8.6-2 2-.2-1.4-.6-1.8-2-2 1.4-.2 1.8-.6 2-2z" fill="currentColor"/>',
  burst: '<path d="M8 1l1.4 3.6 3.4-1.8-1.3 3.7 3.7 1.1-3.6 1.5 1.9 3.3-3.6-1.2L8 15l-1.9-3.8-3.6 1.2 1.9-3.3L.8 7.6l3.7-1.1L3.2 2.8l3.4 1.8z" fill="currentColor"/>',
  puff: '<path d="M2.5 6.5h7a2 2 0 1 0-2-2M1.5 9.5h10a2 2 0 1 1-2 2M3.5 12.5h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  dot: '<circle cx="8" cy="8" r="5.6" fill="currentColor"/>',
  square: '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5" fill="currentColor"/>',
  planet: '<circle cx="8" cy="8" r="3.8" fill="currentColor"/><ellipse cx="8" cy="8" rx="7" ry="2.4" transform="rotate(-20 8 8)" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  boomerang: '<path d="M3.5 12.5C3 7 6.5 3 12.5 3.5M12.5 3.5 10 1.8M12.5 3.5 10.6 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  target: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/>',
  swirl: '<path d="M8 8.2a1.2 1.2 0 1 1 1.2-1.4 2.6 2.6 0 0 1-2.9 3.2 3.9 3.9 0 0 1-3.4-4.2A5.2 5.2 0 0 1 8.4 1.6a6.4 6.4 0 0 1 6 6.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  chest: '<path d="M2.4 7.2h11.2V13H2.4zM2.4 7.2V5.6a2.2 2.2 0 0 1 2.2-2.2h6.8a2.2 2.2 0 0 1 2.2 2.2v1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><rect x="6.8" y="6.4" width="2.4" height="3" rx=".6" fill="currentColor"/>',
  trap: '<path d="M1.6 13.4h12.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M2.8 13.4 4.6 7.6l1.8 5.8M6.6 13.4 8.4 4l1.8 9.4M10.4 13.4l1.8-5 1.8 5" fill="currentColor"/>',
  drop: '<path d="M8 2s4.6 4.7 4.6 7.7a4.6 4.6 0 0 1-9.2 0C3.4 6.7 8 2 8 2z" fill="currentColor"/>',
  shrine: '<path d="M2.5 13.8h11M4 13.8V9.2h8v4.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7.2 9.2V6.4h1.6v2.8z" fill="currentColor"/><path d="M8 2.2c1 1 1.4 2 0 3.4-1.4-1.4-1-2.4 0-3.4z" fill="currentColor"/>',
  bag: '<path d="M3.6 6.2h8.8l1 7.6H2.6zM5.8 6.2V5a2.2 2.2 0 0 1 4.4 0v1.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  door: '<path d="M3.8 14.2V7a4.2 4.2 0 0 1 8.4 0v7.2z" fill="currentColor"/><circle cx="10" cy="10" r=".9" fill="#000" fill-opacity=".5"/>',
  bubbles: '<circle cx="5.4" cy="9.8" r="3.4" fill="currentColor"/><circle cx="11.2" cy="6.2" r="2.6" fill="currentColor" fill-opacity=".75"/><circle cx="11.6" cy="12.2" r="1.6" fill="currentColor" fill-opacity=".55"/>',
};

/** One icon as inline SVG; `tone` adds a colour class (ic-gold, ic-silver, ...). */
export function icon(name: string, tone = ''): string {
  return `<svg class="ic ic-${name}${tone ? ' ' + tone : ''}" viewBox="0 0 16 16" aria-hidden="true">${P[name] ?? ''}</svg>`;
}

// emoji -> [icon, colour class]. Longest forms first (with the U+FE0F variation selector).
const MAP: [string, string, string?][] = [
  ['❤️', 'heart'], ['❤', 'heart'], ['🪙', 'coin'], ['⚔️', 'sword'], ['⚔', 'sword'], ['🛡️', 'shield'], ['🧪', 'flask'],
  ['💀', 'skull'], ['☠️', 'skull'], ['☠', 'skull'], ['👑', 'crown'], ['🏃', 'exit'], ['🌅', 'sun'], ['☀️', 'sun'],
  ['✓', 'check'], ['🔥', 'flame'], ['🌟', 'star', 'ic-gold'], ['✨', 'spark'], ['💥', 'burst'], ['💨', 'puff'],
  ['🥇', 'medal', 'ic-gold'], ['🥈', 'medal', 'ic-silver'], ['🥉', 'medal', 'ic-bronze'],
  ['🟢', 'dot', 'ic-under'], ['⚪', 'dot', 'ic-par'], ['🟠', 'dot', 'ic-over'], ['🔴', 'dot', 'ic-bad'],
  ['🟩', 'square', 'ic-under'], ['🟨', 'square', 'ic-gold'], ['🟥', 'square', 'ic-bad'],
  ['🪐', 'planet'], ['🪃', 'boomerang'], ['🎯', 'target'], ['🌀', 'swirl'],
  ['🧰', 'chest'], ['⚙️', 'trap'], ['💧', 'drop'], ['🛐', 'shrine'], ['🧙', 'bag'],
  ['⛳', 'planet', 'ic-og'], ['🗝️', 'door', 'ic-dd'],
];
const RE = new RegExp(MAP.map(([e]) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gu');
const BY = new Map(MAP.map(([e, n, t]) => [e, icon(n, t)]));

/** Swaps known emoji for icons in the text of an HTML string (not in tags, attributes or <pre>). */
export function iconize(html: string): string {
  let pre = 0;
  return html.replace(/(<[^>]*>)|([^<]+)/g, (_m, tag: string | undefined, text: string | undefined) => {
    if (tag) {
      if (/^<pre\b/i.test(tag)) pre++;
      else if (/^<\/pre>/i.test(tag)) pre = Math.max(0, pre - 1);
      return tag;
    }
    return pre ? text! : text!.replace(RE, (e) => BY.get(e) ?? e);
  });
}

/** Emoji taken out of a line of text, for places that can only show plain text. */
export const stripEmoji = (s: string) => s.replace(/\p{Extended_Pictographic}️?|[\u{1F1E6}-\u{1F1FF}]/gu, '').replace(/\s+/g, ' ').trim();

// games.json -> the build. One place to add, list, hide or reorder a game:
//  - a Vite page entry for every game that isn't "off"
//  - the landing page cards (index.html's <!-- games:<section> --> markers) for "live" games
//  - the game list in the landing page's description and structured data (%GAME_LIST%, %GAME_PARTS%)
//  - sitemap.xml, with each page's last-changed date from git
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

const SITE = 'https://itskade.space';

export interface Game {
  slug: string; // URL path and folder: /<slug>/ and <slug>/index.html
  entry: string; // Vite entry name (keeps asset file names stable)
  name: string; // "Moto Maze": used in descriptions and structured data
  display?: string; // card title if it differs from name ("MOTO MAZE")
  section: string;
  status: 'live' | 'draft' | 'off';
  style?: string; // card class for its colours and title font (see index.html)
  badge?: string;
  thumb: string;
  desc: string;
  tags: string[];
  cta?: string; // button text, default "Play"
  note?: string; // small text beside the button ("Phone or desktop")
  link?: { label: string; href: string }; // or a small link beside the button
  src?: string[]; // code outside <slug>/, for the sitemap date
  changefreq?: string;
  card?: boolean; // false: live (built, in the sitemap) but no homepage card, e.g. the dailies under the daily hub
  hub?: boolean; // a page of other games, not a game: kept out of the game list and structured data
}

export interface Manifest {
  sections: { id: string; heading: string; sub?: string }[];
  games: Game[];
}

export function readManifest(root: string): Manifest {
  const m = JSON.parse(readFileSync(resolve(root, 'games.json'), 'utf8')) as Manifest;
  const seen = new Set<string>();
  for (const g of m.games) {
    for (const k of ['slug', 'entry', 'name', 'section', 'status', 'thumb', 'desc'] as const) {
      if (!g[k]) throw new Error(`games.json: ${g.slug ?? '?'} has no ${k}`);
    }
    if (seen.has(g.slug)) throw new Error(`games.json: ${g.slug} is listed twice`);
    seen.add(g.slug);
    if (!m.sections.some((s) => s.id === g.section)) throw new Error(`games.json: ${g.slug} is in unknown section ${g.section}`);
    if (!['live', 'draft', 'off'].includes(g.status)) throw new Error(`games.json: ${g.slug} has unknown status ${g.status}`);
  }
  return m;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Tags read as a phrase: "Idle, colony sim and shared world".
const tagLine = (tags: string[]) => list(tags.map((t, i) => (i && /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t)));

function card(g: Game, wide: boolean): string {
  const cta = g.cta ?? 'Play';
  const side = g.link
    ? `<a class="extra" href="${esc(g.link.href)}">${esc(g.link.label)}</a>`
    : g.note ? `<span class="extra">${esc(g.note)}</span>` : '';
  const badge = g.badge ? ` <span class="badge">${esc(g.badge)}</span>` : '';
  // The live line is filled in by src/landing/main.ts for games it knows about.
  const live = wide ? `
            <p class="live" data-live="${esc(g.slug)}" hidden></p>` : '';
  return `
        <article class="game${wide ? ' wide' : ''}${g.style ? ' ' + g.style : ''}">
          <a class="shot" href="/${g.slug}/" tabindex="-1" aria-hidden="true"><img src="${esc(g.thumb)}" alt="" loading="lazy" decoding="async" width="640" height="360" /></a>
          <div class="body">
            <h3 class="title"><a href="/${g.slug}/">${esc(g.display ?? g.name)}</a>${badge}</h3>${live}
            <p class="desc">${esc(g.desc)}</p>
            <p class="tags">${esc(tagLine(g.tags))}</p>
            <div class="row">
              <a class="play" href="/${g.slug}/" aria-label="${esc(cta)} ${esc(g.name)}">${esc(cta)}</a>
              ${side}
            </div>
          </div>
        </article>`;
}

function section(m: Manifest, id: string): string {
  const s = m.sections.find((x) => x.id === id)!;
  const games = m.games.filter((g) => g.section === id && g.status === 'live' && g.card !== false);
  if (!games.length) return '';
  const wide = id === 'worlds';
  return `<section class="group group-${esc(id)}" aria-labelledby="h-${esc(id)}">
        <h2 class="gh2" id="h-${esc(id)}">${esc(s.heading)}</h2>${s.sub ? `
        <p class="gsub">${esc(s.sub)}</p>` : ''}
        <div class="games">${games.map((g) => card(g, wide)).join('\n')}
        </div>
      </section>`;
}

// "A, B and C"
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

const git = (root: string, args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 }).trim();

// Cloudflare Pages builds from a shallow clone, where every file looks changed in the latest commit.
// Fetch the full history once (the repo is small); returns false if that isn't possible.
let historyOk: boolean | undefined;
function haveHistory(root: string): boolean {
  if (historyOk === undefined) {
    try {
      if (git(root, ['rev-parse', '--is-shallow-repository']) === 'true') git(root, ['fetch', '--unshallow', '--quiet']);
      historyOk = git(root, ['rev-parse', '--is-shallow-repository']) === 'false';
    } catch {
      historyOk = false;
    }
  }
  return historyOk;
}

// Last commit touching any of these paths, as YYYY-MM-DD; undefined (no <lastmod>) if git can't say.
function lastChanged(root: string, paths: string[]): string | undefined {
  if (!haveHistory(root)) return undefined;
  try {
    return git(root, ['log', '-1', '--format=%cs', '--', ...paths]) || undefined;
  } catch {
    return undefined;
  }
}

function sitemap(root: string, m: Manifest): string {
  const live = m.games.filter((g) => g.status === 'live');
  const pages = live.map((g) => ({
    loc: `${SITE}/${g.slug}/`,
    lastmod: lastChanged(root, [`${g.slug}/`, `public/${g.slug}/`, ...(g.src ?? [])]),
    changefreq: g.changefreq ?? 'weekly',
    priority: '0.8',
  }));
  const home = {
    loc: `${SITE}/`,
    lastmod: lastChanged(root, ['index.html', 'games.json', 'public/thumbs/']),
    changefreq: 'daily',
    priority: '1.0',
  };
  const urls = [home, ...pages].map(
    (p) => `  <url><loc>${p.loc}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}<changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/** Page entries for Vite's rollupOptions.input. */
export function gameEntries(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const g of readManifest(root).games) {
    if (g.status !== 'off') out[g.entry] = resolve(root, g.slug, 'index.html');
  }
  return out;
}

export function siteManifest(root: string): Plugin {
  return {
    name: 'site-manifest',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (resolve(ctx.filename) !== resolve(root, 'index.html')) return html;
        const m = readManifest(root);
        const live = m.games.filter((g) => g.status === 'live' && !g.hub);
        const parts = live.map((g) => ({ '@type': 'VideoGame', name: g.name, url: `${SITE}/${g.slug}/` }));
        return html
          .replace(/<!-- games:([\w-]+) -->/g, (_, id: string) => section(m, id))
          .replaceAll('%GAME_LIST%', esc(list(live.map((g) => g.name))))
          .replace('"%GAME_PARTS%"', JSON.stringify(parts).replace(/,/g, ', ').replace(/":/g, '": '));
      },
    },
    configureServer(server) {
      server.watcher.add(resolve(root, 'games.json'));
      server.watcher.on('change', (f) => {
        if (resolve(f) === resolve(root, 'games.json')) server.ws.send({ type: 'full-reload' });
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap(root, readManifest(root)) });
    },
  };
}

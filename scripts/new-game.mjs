// Start a new game on itskade.space, built and reachable at /<slug>/ but not listed yet.
//
//   npm run new-game -- <slug> [--name "Star Pick"] [--engine canvas|phaser|pixi|three]
//                              [--section games|worlds] [--accent "#ff7a3d"] [--desc "One sentence."]
//
// Makes <slug>/index.html, src/<entry>/main.ts (a small playable starter in that engine),
// public/thumbs/<slug>.svg (a placeholder card picture) and a "draft" entry at the end of games.json.
// To list it on the landing page, set its status to "live" in games.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TPL = join(ROOT, 'scripts', 'new-game');
const ENGINES = ['canvas', 'phaser', 'pixi', 'three'];

function fail(msg) {
  console.error(`new-game: ${msg}`);
  process.exit(1);
}

// ---------- arguments ----------
const args = process.argv.slice(2);
const opt = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    const v = args[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`${args[i]} needs a value`);
    opt[args[i].slice(2)] = v;
    i++;
  } else pos.push(args[i]);
}
const known = ['name', 'engine', 'section', 'accent', 'desc'];
for (const k of Object.keys(opt)) if (!known.includes(k)) fail(`unknown option --${k} (options: ${known.map((o) => '--' + o).join(', ')})`);
const slug = pos[0];
if (!slug) fail('give the game a slug, e.g. npm run new-game -- star-pick --name "Star Pick"');
if (!/^[a-z][a-z0-9-]*[a-z0-9]$/.test(slug)) fail(`"${slug}" should be lowercase letters, digits and dashes, like star-pick`);

const name = opt.name ?? slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const engine = opt.engine ?? 'canvas';
if (!ENGINES.includes(engine)) fail(`--engine is one of ${ENGINES.join(', ')}`);
const accent = opt.accent ?? '#8fa4ff';
if (!/^#[0-9a-fA-F]{6}$/.test(accent)) fail('--accent is a colour like #ff7a3d');
const desc = (opt.desc ?? 'A new game by Kade, still being made.').trim();
const entry = slug.replace(/-/g, '');
const bg = '#0b0c12';

// ---------- checks before writing anything ----------
const manifestPath = join(ROOT, 'games.json');
const manifestText = readFileSync(manifestPath, 'utf8');
const manifest = JSON.parse(manifestText);
const section = opt.section ?? 'games';
if (!manifest.sections.some((s) => s.id === section)) fail(`--section is one of ${manifest.sections.map((s) => s.id).join(', ')}`);
if (manifest.games.some((g) => g.slug === slug)) fail(`${slug} is already in games.json`);
if (manifest.games.some((g) => g.entry === entry)) fail(`the entry name ${entry} is already used in games.json`);
const pagePath = join(ROOT, slug, 'index.html');
const srcDir = join(ROOT, 'src', entry);
const thumbPath = join(ROOT, 'public', 'thumbs', `${slug}.svg`);
for (const p of [join(ROOT, slug), srcDir, thumbPath]) if (existsSync(p)) fail(`${p.slice(ROOT.length + 1)} already exists`);

// ---------- fill templates ----------
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ldjson = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'VideoGame', name, url: `https://itskade.space/${slug}/`,
  description: `${name} is a free browser game. ${desc}`, image: `https://itskade.space/thumbs/${slug}.svg`,
  gamePlatform: ['Web browser', 'Desktop', 'Mobile'], applicationCategory: 'Game', operatingSystem: 'Any',
  playMode: 'SinglePlayer', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  author: { '@type': 'Person', name: 'Kade', url: 'https://itskade.space/' },
  isPartOf: { '@type': 'WebSite', name: 'itskade.space', url: 'https://itskade.space/' },
}).replace(/</g, '\\u003c');
const fill = (text, vals) => text.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m));

const page = fill(readFileSync(join(TPL, 'page.html'), 'utf8'), {
  NAME: escHtml(name), DESC: escHtml(desc), SLUG: slug, ENTRY: entry, ACCENT: accent, BG: bg, LDJSON: ldjson,
});
const main = fill(readFileSync(join(TPL, `main.${engine}.ts`), 'utf8'), {
  NAME: name.replace(/\*\//g, '* /'), ACCENT: accent, BG: bg,
});

// 16:9 card picture: the name on the accent colour. Replace with a screenshot when the game has a look.
const thumb = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${bg}"/></linearGradient></defs>
  <rect width="640" height="360" fill="url(#g)"/>
  <text x="320" y="196" text-anchor="middle" font-family="system-ui, sans-serif" font-size="52" font-weight="700" fill="#ffffff" opacity="0.92">${escHtml(name)}</text>
</svg>
`;

// games.json: add the entry as text at the end of the list, so the file keeps its hand-made layout.
const game = {
  slug, entry, src: [`src/${entry}`], name, section, status: 'draft',
  badge: 'NEW', thumb: `/thumbs/${slug}.svg`, desc, tags: [], note: 'Phone or desktop', changefreq: 'weekly',
};
const block = JSON.stringify(game, null, 2)
  .replace(/\[\s*([^[\]{}]*?)\s*\]/g, (_, items) => `[${items.split(/,\s*/).filter(Boolean).join(', ')}]`) // short lists on one line
  .split('\n').map((l) => '    ' + l).join('\n');
const close = manifestText.lastIndexOf(']');
const before = manifestText.slice(0, close).trimEnd();
const newManifest = `${before},\n${block}\n  ${manifestText.slice(close)}`;
JSON.parse(newManifest); // never write a broken games.json

// ---------- write ----------
mkdirSync(join(ROOT, slug), { recursive: true });
mkdirSync(srcDir, { recursive: true });
writeFileSync(pagePath, page);
writeFileSync(join(srcDir, 'main.ts'), main);
writeFileSync(thumbPath, thumb);
writeFileSync(manifestPath, newManifest);

const rows = [
  [`${slug}/index.html`, 'the page: title, description, share tags'],
  [`src/${entry}/main.ts`, 'the game: a small playable starter'],
  [`public/thumbs/${slug}.svg`, 'placeholder card picture'],
  ['games.json', 'draft entry; add tags, then set "status": "live" to list it'],
];
const pad = Math.max(...rows.map((r) => r[0].length)) + 2;
console.log(`New ${engine} game "${name}" (draft):
${rows.map(([f, what]) => '  ' + f.padEnd(pad) + what).join('\n')}

Play it: npm run dev, then open http://localhost:5173/${slug}/`);

// Cuts the sheets of the lands out of their real height fields, small enough to sit in the page's code: the waiting picture, the choice of a
// land and "Whole land" on the bar are made of them. Run it from the root of the site when a coast or a land has changed:
//   node src/groundwork/dev/ui-lands.mjs      reads public/groundwork/lands, writes src/groundwork/ui-lands.ts
import { build } from 'esbuild'; import { readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { inflateSync } from 'node:zlib';
const LANDS = new URL('../../../public/groundwork/lands/', import.meta.url), OUT = new URL('../ui-lands.ts', import.meta.url);
const code = (await build({ stdin: { contents: "export { unpack } from './file'; export { FW, FH, MG } from './paper';", resolveDir: fileURLToPath(new URL('..', import.meta.url)), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'warning' })).outputFiles[0].text;
const { unpack, FW, FH, MG } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const A = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', X0 = -70, Y0 = -70, U = 2.45, WIDE = 474, HIGH = 371; // U: map cells to one unit of the drawing
const S = 4, w = Math.floor(FW / S), h = Math.floor(FH / S);
/** Level of the field, how much it is smoothed, how far apart the corners are, the smallest piece that is kept. */
const SHEETS = [[-5.4, 9, 25, 2500], [-3.1, 5, 20, 500], [-1.15, 2.4, 15, 90], [0.1, 1.2, 12, 45], [0.95, 1.5, 12, 80], [2.3, 1.8, 13, 90], [4.6, 1.8, 12, 70], [8.4, 1.5, 11, 40]];

const coarse = (f) => { const g = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) s += f[(y * S + j) * FW + x * S + i]; g[y * w + x] = s / S / S; } return g; };
function blur(g, r) {
  const R = Math.floor(r * 2), K = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * r * r))), Z = K.reduce((a, b) => a + b), t = new Float32Array(g.length), o = new Float32Array(g.length), c = (v, n) => Math.min(n - 1, Math.max(0, v));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -R; i <= R; i++) s += g[y * w + c(x + i, w)] * K[i + R]; t[y * w + x] = s / Z; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -R; i <= R; i++) s += t[c(y + i, h) * w + x] * K[i + R]; o[y * w + x] = s / Z; } return o;
}
/** Walks along the lines where the field crosses a level. */
function loops(g, level) {
  const v = (x, y) => (x <= 0 || y <= 0 || x >= w - 1 || y >= h - 1 ? -99 : g[y * w + x]) - level, seg = new Map(), key = (p) => p[0].toFixed(3) + ',' + p[1].toFixed(3), at = (x0, y0, x1, y1) => { const a = v(x0, y0), b = v(x1, y1), t = Math.min(0.999, Math.max(0.001, a / (a - b))); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const c = (v(x, y) > 0 ? 8 : 0) | (v(x + 1, y) > 0 ? 4 : 0) | (v(x + 1, y + 1) > 0 ? 2 : 0) | (v(x, y + 1) > 0 ? 1 : 0); if (!c || c === 15) continue; const T = () => at(x, y, x + 1, y), R = () => at(x + 1, y, x + 1, y + 1), B = () => at(x, y + 1, x + 1, y + 1), L = () => at(x, y, x, y + 1);
    for (const [a, b] of { 8: [[L, T]], 4: [[T, R]], 2: [[R, B]], 1: [[B, L]], 12: [[L, R]], 6: [[T, B]], 3: [[R, L]], 9: [[B, T]], 14: [[L, B]], 13: [[B, R]], 11: [[R, T]], 7: [[T, L]], 10: [[L, T], [R, B]], 5: [[T, R], [B, L]] }[c]) { const p = a(); seg.set(key(p), [p, b()]); }
  }
  const out = []; while (seg.size) { let k = seg.keys().next().value; const l = []; while (seg.has(k)) { const s = seg.get(k); seg.delete(k); l.push(s[0]); k = key(s[1]); } if (l.length > 8) out.push(l); } return out;
}
const area = (l) => -l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2, unit = (p) => [((p[0] + 0.5) * S - MG - X0) / U, ((p[1] + 0.5) * S - MG - Y0) / U];
/** Corners at even distances along a line. */
const even = (l, step) => { let t = 0; const n = l.length, d = l.map((p, i) => { const q = l[(i + 1) % n], v = Math.hypot(p[0] - q[0], p[1] - q[1]); t += v; return v; }), m = Math.max(7, Math.round(t / step)), o = []; let i = 0, s = 0; for (let k = 0; k < m; k++) { const at = (k * t) / m; while (s + d[i] < at) s += d[i++]; const f = (at - s) / d[i], p = l[i], q = l[(i + 1) % n]; o.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); } return o; };
const letters = (l) => { const q = l.map(([x, y]) => [Math.round(x), Math.round(y)]), two = (v) => A[Math.floor(v / 62)] + A[v % 62]; let [x, y] = q[0], s = two(Math.max(0, x)) + two(Math.max(0, y)); for (const [a, b] of q.slice(1)) { const dx = a - x, dy = b - y; if (Math.abs(dx) > 30 || Math.abs(dy) > 30) throw new Error(`Too far from one corner to the next: ${dx} ${dy}`); s += A[dx + 31] + A[dy + 31]; x = a; y = b; } return s; };

const lands = readdirSync(LANDS).filter((f) => f.endsWith('.bin')).map((f) => parseInt(f, 10)).sort((a, b) => a - b).map((n) => {
  const g = coarse(unpack(new Uint8Array(inflateSync(readFileSync(new URL(`${n}.bin`, LANDS))))).maps.field); return [n, SHEETS.map(([level, r, step, small]) => loops(blur(g, r), level).map((l) => l.map(unit)).filter((l) => area(l) > small).sort((a, b) => area(b) - area(a)).map((l) => letters(even(l, step))).join(' '))];
});
writeFileSync(OUT, `// The shape of each land as eight sheets of paper, from the deep sea to the peaks, cut out of its own height map.
// Used while a land gets ready, to choose one, and for the way back to the whole of it. Made by dev/ui-lands.mjs from public/groundwork/lands, so not to be edited by hand.
const A = '${A}';
const CUTS: Record<number, string[]> = {
${lands.map(([n, s]) => `  ${n}: [${s.map((t) => `'${t}'`).join(', ')}],`).join('\n')}
};
/** The outlines, on a drawing ${WIDE} wide and ${HIGH} high. Every letter is a step from one corner to the next, and the line runs smoothly between them. */
export const outlines = (n: number): string[] => (CUTS[n] ?? CUTS[${lands[0][0]}]).map((t) => t.split(' ').map((s) => {
  const v = (k: number) => A.indexOf(s[k]), p: number[][] = []; let x = v(0) * 62 + v(1), y = v(2) * 62 + v(3), d = ''; p.push([x, y]); for (let k = 4; k < s.length; k += 2) p.push([(x += v(k) - 31), (y += v(k + 1) - 31)]);
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], c = p[(i + 2) % p.length]; d += \`\${i ? '' : \`M\${(a[0] + b[0]) / 2} \${(a[1] + b[1]) / 2}\`}Q\${b[0]} \${b[1]} \${(b[0] + c[0]) / 2} \${(b[1] + c[1]) / 2}\`; }); return d + 'z';
}).join(''));
`);
console.log('ui-lands.ts:', lands.map(([n, s]) => `land ${n} ${s.join('').length} letters`).join(', '));

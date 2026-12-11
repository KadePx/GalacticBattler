// Screenshots today's daily games into 1280x720 PNG thumbnails (cards and link previews).
// Needs the dev server running (npm run dev) and Chrome or Edge installed.
// `act` is ';'-separated drags or taps 2.5 s apart on the game (fractions of its canvas) and `wait` is when the picture is taken (ms).
// Run: npm run thumbs            (all)   |   npm run thumbs -- chain-pop   (one)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.DEV_URL ?? 'http://localhost:5173';
const SHOTS = {
  'orbit-golf': { g: 'orbit-golf', title: 'Orbit Golf', sub: 'Bend it around the planets. Five new holes every day.', accent: '#6fd3ff', act: '0.5:0.4:0.46:0.56', wait: 2900 },
  'chain-pop': { g: 'chain-pop', title: 'Chain Pop', sub: 'Three taps. Everything swells. Save the big one.', accent: '#ff5ea8', act: '0.4:0.34;0.62:0.34;0.5:0.45', wait: 7400 },
  'daily-descent': { g: 'daily-descent', title: 'Daily Descent', sub: 'Ten rooms, one boss. Pick your doors.', accent: '#e8a33d' },
  'moto-rally': { g: 'moto-rally', wait: 9500 },
  'pebble-rush': { g: 'pebble-rush', wait: 2900 },
  daily: { g: 'orbit-golf,chain-pop,daily-descent', title: "Today's three", sub: 'Three new daily puzzles, the same for everyone.', accent: '#7cc4ff' },
};
const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find(existsSync);
if (!browser) throw new Error('No Chrome or Edge found');

// Real-time capture over the DevTools protocol: headless "virtual time" freezes the games' animation loops.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'thumbs-')); // fresh profile: no saved progress, no leaderboard name
const PORT = 9333;
const chrome = spawn(browser, [
  '--headless=new', '--hide-scrollbars', '--mute-audio', `--user-data-dir=${profile}`,
  `--remote-debugging-port=${PORT}`, '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });

async function capture(url, wait, out) {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json(); } catch { await sleep(200); }
  }
  if (!target) throw new Error('Chrome did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); pending.delete(d.id); };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url });
  await sleep(wait);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  ws.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(() => {});
}

const want = process.argv.slice(2);
try {
  for (const [slug, s] of Object.entries(SHOTS)) {
    if (want.length && !want.includes(slug)) continue;
    const { wait = 3000, ...params } = s;
    const out = join(ROOT, 'public', 'thumbs', `${slug}.png`);
    await capture(`${BASE}/scripts/thumbs/shot.html?${new URLSearchParams(params)}`, wait, out);
    console.log(`${slug} -> public/thumbs/${slug}.png`);
  }
} finally {
  chrome.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

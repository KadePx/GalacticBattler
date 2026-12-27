import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { localApi } from './scripts/localApi';
import { localGround } from './scripts/localGround';
import { gameEntries, siteManifest } from './scripts/siteManifest';

// Snapshot PvP: a short hash of the battle code (src/sim). Online ghosts only meet fleets
// with the same hash, so a balance change never pits old fleets against new rules.
const simDir = resolve(__dirname, 'src/sim');
const simHash = createHash('sha1');
for (const f of readdirSync(simDir).sort()) {
  simHash.update(f).update(readFileSync(resolve(simDir, f), 'utf8').replace(/\r\n/g, '\n'));
}
const simHex = simHash.digest('hex').slice(0, 12);

// Changes that leave every existing fleet fighting exactly as before (like adding a commander)
// can keep the online ghost pool: map the new hash to the live one. Any later edit to
// src/sim makes a new hash that isn't listed here, so the pool resets as normal.
const SIM_COMPAT: Record<string, string> = {
  '1852316f7602': 'a100157dab34', // Juul: new commander only
  '912f6ffe8600': 'a100157dab34', // Leviathan curse lifts on split: boss-only, ghost fights unchanged
  '392196a8a50a': 'a100157dab34', // fleets carry run modifiers for display; battles unchanged
};

// itskade.space hosts several games: each is its own page in the build.
export default defineConfig({
  plugins: [localApi(), localGround(), siteManifest(__dirname)], // the local ones are dev only: they run functions/api and the shared land of Groundwork
  define: { __SIM_VERSION__: JSON.stringify(SIM_COMPAT[simHex] ?? simHex) },
  build: {
    chunkSizeWarningLimit: 2000, // Phaser and three.js are big on their own
    rollupOptions: {
      input: {
        home: resolve(__dirname, 'index.html'),
        ...gameEntries(__dirname), // every game in games.json
        household: resolve(__dirname, 'home/index.html'), // private planner, behind Cloudflare Access
      },
    },
  },
});

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFESTS, randomGame } from '@sap/templates';

// Writes one dev game JSON per manifest into apps/games/public/dev/ (served at /dev/<id>.json),
// plus broken.json, which the loader must reject. Run with `npm run make:dev-games -w @sap/games`.
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'dev');
mkdirSync(out, { recursive: true });

for (const manifest of MANIFESTS) {
  const game = randomGame(manifest, 5, { overrides: { id: `dev-${manifest.id}`, title: `Dev ${manifest.name}`, creator: 'dev' } });
  writeFileSync(join(out, `${manifest.id}.json`), `${JSON.stringify(game, null, 2)}\n`);
  console.log(`wrote dev/${manifest.id}.json (${game.levels.length} levels)`);
}

const first = MANIFESTS[0];
if (!first) throw new Error('no manifests');
const broken = { ...randomGame(first, 5, { overrides: { id: 'dev-broken', title: 'Broken on purpose', creator: 'dev' } }), params: { bpm: 999 } };
delete (broken.assets as Record<string, string>).hero;
writeFileSync(join(out, 'broken.json'), `${JSON.stringify(broken, null, 2)}\n`);
console.log('wrote dev/broken.json');

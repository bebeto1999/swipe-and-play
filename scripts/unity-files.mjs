// Does each Unity game's page name the code its data was made with? (2026-12-29: three games came in with new data and their old page. The data
// did not fit the code any more, and none of the three started on the live site until their files were put back.)
// Unity writes the size of the unpacked code into the build's loader.js; the page (index.html) names the shared code file in /assets.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

/** What is wrong with the Unity builds of a games site (its folder: apps/games/public, or the built one). Empty: every build's files belong together. */
export function wrongUnityFiles(site) {
  const wrong = [];
  const sizes = new Map();
  let games = 0;
  for (const id of readdirSync(path.join(site, 'builds'))) {
    const dir = path.join(site, 'builds', id);
    if (!existsSync(path.join(dir, 'loader.js'))) continue;
    games++;
    const made = Number(/wasmFileSize:(\d+)/.exec(readFileSync(path.join(dir, 'loader.js'), 'utf8'))?.[1]);
    const code = / data-code="([^"]+)"/.exec(readFileSync(path.join(dir, 'index.html'), 'utf8'))?.[1];
    if (!made || !code) {
      wrong.push(`${id}: ${made ? 'its page names no code file' : 'loader.js does not say how big its code is'}`);
      continue;
    }
    if (!sizes.has(code)) sizes.set(code, existsSync(path.join(site, code)) ? gunzipSync(readFileSync(path.join(site, code))).length : 0);
    if (sizes.get(code) === 0) wrong.push(`${id}: ${code} is not there`);
    else if (sizes.get(code) !== made) wrong.push(`${id}: its data was made with other code than ${code} (${made} bytes, not ${sizes.get(code)}); bring in the whole build, page and code file too`);
  }
  if (games === 0) wrong.push('no Unity build was found');
  return wrong;
}

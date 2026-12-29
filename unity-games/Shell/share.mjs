// node unity-games/Shell/share.mjs [ids, or all] : after pack.mjs, from the repository's root. The games are one Unity project, so their
// code and framework are the same bytes: one copy of each goes to apps/games/public/assets/ under a hashed name (cached for a
// year), so the site holds them once and a swipe back is quick where the browser keeps them. Measured 2026-12-25 in Edge: the feed's
// sandboxed frames share no cache, so a second game still downloads its own copy. A game's recorded song goes there as well. It also puts today's shell.js in every build. Running it twice changes nothing.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const root = path.resolve('apps/games/public'), shell = fs.readFileSync('unity-games/Shell/shell.js'), games = process.argv.length > 2 ? process.argv.slice(2) : ['glowcoil', 'slippyderby', 'chophop', 'noodlepup', 'skydip', 'octogoal', 'ropetroop', 'snowplop', 'toppletrain', 'clatterline', 'snugpot', 'whooshfish', 'zestyloop', 'ticktrot', 'crownswap', 'quartetto', 'bopalong', 'puzzle', 'nightswarm', 'tankbrawl', 'sneakylevel', 'gridiron', 'hauntedkeep', 'hillclimber', 'stuntbike', 'driveover', 'neonwave', 'beatcube', 'burgerstack', 'brickblitz', 'pinpull', 'idlemine', 'pizzarush', 'arrowhero', 'spicespill', 'foilfiesta', 'snakearena', 'hoopflick', 'swinghook', 'paintgrab', 'armymerge', 'hoproad', 'stacktower', 'helixfall'];
const kinds = { code: { from: 'code.bin', name: (h) => `unity-code-${h}.bin` }, framework: { from: 'framework.js', name: (h) => `unity-framework-${h}.js` } };
for (const game of games) {
  const dir = path.join(root, 'builds', game), page = path.join(dir, 'index.html');
  let html = fs.readFileSync(page, 'utf8');
  for (const [kind, { from, name }] of Object.entries(kinds)) {
    const file = path.join(dir, from);
    if (!fs.existsSync(file)) { if (!html.includes(`data-${kind}="/assets/`)) throw new Error(`${game}: no ${from}`); continue; }
    const bytes = fs.readFileSync(file), url = '/assets/' + name(crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8));
    fs.writeFileSync(path.join(root, url), bytes);
    fs.rmSync(file);
    html = html.replace(new RegExp(` data-${kind}="[^"]*"`), '').replace('<div id="load"', `<div id="load" data-${kind}="${url}"`);
    if (kind === 'code') html = html.replace(/href="[^"]*code[^"]*\.bin"/, `href="${url}"`);
  }
  const song = path.join(dir, 'song.mp3'); if (fs.existsSync(song)) { const bytes = fs.readFileSync(song), url = `/assets/song-${game}-${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.mp3`; fs.writeFileSync(path.join(root, url), bytes); fs.rmSync(song); html = html.replace(/ data-song="[^"]*"/, ` data-song="${url}"`); }
  html = html.replace(/ data-songs="([^"]*)"/, (all, list) => ` data-songs="${list.split(',').map((s) => { const [name, file] = s.split(':'), at = path.join(dir, file); if (file.startsWith('/')) return s; const bytes = fs.readFileSync(at), url = `/assets/song-${game}-${name}-${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.mp3`; fs.writeFileSync(path.join(root, url), bytes); fs.rmSync(at); return `${name}:${url}`; }).join(',')}"`);
  fs.writeFileSync(page, html);
  fs.writeFileSync(path.join(dir, 'shell.js'), shell);
  console.log(game, html.match(/<div id="load"[^>]*>/)[0]);
}

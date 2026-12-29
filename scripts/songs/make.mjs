// Records the new songs of orders.json, one take after another, with the music model of C:/Dev/Ace Step (tools/music.ps1). A line with `take` is
// recorded already and is never ordered. Takes go to C:/Dev/Ace Step/output/maker-songs, outside the repo; cut.mjs makes songs of them.
//
//   node scripts/songs/make.mjs --dry                       what is left, the commands, and what it would wait for now; starts nothing
//   node scripts/songs/make.mjs                             three songs first (a loop, a sung song, a quiet one), then a take of all, then a second one
//   node scripts/songs/make.mjs --seeds=73,74 cherry-fizz   two more takes of a song that failed
//
// It can be stopped (Ctrl+C) and started again: a finished take has a .txt beside it with what was asked for, and is not made twice. The graphics card
// has room for one tool at a time, so before every take it waits while anything of the games session wants the card. It never stops a program.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = 'C:\\Dev\\Ace Step\\tools\\music.ps1';
const OUT = process.env.SONGS_OUT ?? 'C:/Dev/Ace Step/output/maker-songs';
const WANTED = 'C:/Dev/SwipeAndPlay-unity/UNITY-WANTED';
const LOCK = path.join(OUT, 'queue.lock');
const FIRST = ['cherry-fizz', 'three-little-dots', 'cellar-steps'];
const POLL = 15_000;

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const seeds = (args.find((a) => a.startsWith('--seeds='))?.slice(8) ?? '71,72').split(',').map(Number);
const wanted = args.filter((a) => !a.startsWith('--'));
const orders = JSON.parse(readFileSync(path.join(HERE, 'orders.json'), 'utf8')).filter((s) => !s.take);
for (const id of wanted) if (!orders.some((s) => s.id === id)) throw new Error(`${id}: no such song to record in orders.json`);
if (seeds.some((n) => !Number.isInteger(n) || n < 0)) throw new Error('--seeds takes whole numbers: --seeds=73,74');
for (const s of orders) {
  // music.ps1 would change these on the way: it takes out quotation marks, and puts words of its own before a prompt without "instrumental" and lyrics.
  if (s.prompt.includes('"') || s.lyrics?.includes('"')) throw new Error(`${s.id}: no quotation marks in a prompt or in lyrics`);
  if (/instrumental/i.test(s.prompt) === !!s.lyrics) throw new Error(`${s.id}: either "Instrumental" in the prompt or lyrics, not both and not neither`);
}

const log = (text) => console.log(new Date().toTimeString().slice(0, 8), text);
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const win = (file) => file.replaceAll('/', '\\');

/** The programs that run now: name, number and command line. */
function programs() {
  const ask = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter \"Name='Unity.exe' OR Name='audiocpp_cli.exe' OR Name='node.exe'\" | ForEach-Object { \"$($_.Name)`t$($_.ProcessId)`t$($_.CommandLine)\" }";
  return execFileSync('powershell', ['-NoProfile', '-Command', ask], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')).map(([name, pid, line = '']) => ({ name, pid: Number(pid), line }));
}

/** Why no take may start now; nothing when the card is free. When the programs cannot be listed, that is a reason too. */
function busy() {
  let list;
  try { list = programs(); } catch (e) { return [`the running programs cannot be listed (${String(e.message).split('\n')[0]})`]; }
  const queue = list.find((p) => p.name === 'node.exe' && p.pid !== process.pid && /[\\/ "](queue|music)\.mjs\b/.test(p.line));
  return [
    list.some((p) => p.name === 'Unity.exe') && 'Unity is open',
    existsSync(WANTED) && 'Unity is wanted (UNITY-WANTED is there)',
    list.some((p) => p.name === 'audiocpp_cli.exe' && !/--backend"? "?cpu\b/.test(p.line)) && 'another audio tool is running (audiocpp_cli.exe)',
    queue && `a queue of the games session is running (${queue.line.match(/(queue|music)\.mjs/)[0]}, process ${queue.pid})`,
  ].filter(Boolean);
}

/** Every take, in the order they are made. Three different songs come first, to see that loops, sung songs and quiet music come out right. */
function takes() {
  const order = wanted.length ? wanted.map((id) => orders.find((s) => s.id === id)) : [...FIRST.map((id) => orders.find((s) => s.id === id)), ...orders.filter((s) => !FIRST.includes(s.id))];
  return seeds.flatMap((seed) => order.map((song) => {
    const wav = path.join(OUT, `${song.id}_${seed}.wav`);
    return { song, seed, wav, words: path.join(OUT, 'lyrics', `${song.id}.txt`), asked: [song.prompt, `${song.seconds} s`, song.lyrics].filter(Boolean).join('\n\n') };
  }));
}
const done = (t) => existsSync(t.wav) && existsSync(`${t.wav}.txt`) && readFileSync(`${t.wav}.txt`, 'utf8') === t.asked;
const command = (t) => ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', TOOL, '-Prompt', t.song.prompt, '-Seconds', String(t.song.seconds), '-Name', t.song.id, '-Count', '1', '-Seed', String(t.seed),
  ...(t.song.lyrics ? ['-LyricsFile', win(t.words)] : []), '-OutDir', win(OUT)];

const all = takes();
const left = all.filter((t) => !done(t));

if (dry) {
  for (const t of left) console.log(`${t.song.id}_${t.seed}`.padEnd(30), `${t.song.seconds} s`, t.song.lyrics ? 'sung' : '');
  console.log(`\n${left.length} of ${all.length} takes to make: ${new Set(all.map((t) => t.song.id)).size} songs x ${seeds.length}`);
  for (const t of [left.find((x) => !x.song.lyrics), left.find((x) => x.song.lyrics)]) if (t) console.log(`\npowershell ${command(t).map((a) => (/[^\w\\:.-]/.test(a) ? `"${a}"` : a)).join(' ')}`);
  console.log(`\n${busy().map((r) => `It would wait now: ${r}`).join('\n') || 'The card is free now: it would start at once.'}`);
  process.exit(0);
}

/** One queue at a time: the lock holds the number of the process that made it. A lock whose process is gone is an old one. */
function lock() {
  if (existsSync(LOCK)) {
    const pid = Number(readFileSync(LOCK, 'utf8').split(' ')[0]);
    if (programs().some((p) => p.pid === pid && /make\.mjs/.test(p.line))) throw new Error(`the song queue runs already (process ${pid})`);
  }
  writeFileSync(LOCK, `${process.pid} scripts/songs/make.mjs since ${new Date().toISOString()}\n`);
  process.on('exit', () => rmSync(LOCK, { force: true })); // after Ctrl+C it stays; the next start sees that its process is gone
}

mkdirSync(path.join(OUT, 'lyrics'), { recursive: true });
lock();
let failed = 0;
for (const [i, t] of left.entries()) {
  const name = `${t.song.id}_${t.seed}`;
  for (let tries = 0; ;) {
    for (let said = ''; ;) {
      const why = busy().join('; ');
      if (!why) break;
      if (why !== said) log(`waiting: ${why}`);
      said = why;
      sleep(POLL);
    }
    if (t.song.lyrics) writeFileSync(t.words, t.song.lyrics); // UTF-8, as music.ps1 reads it
    const r = spawnSync('powershell', command(t), { encoding: 'utf8', maxBuffer: 1e8 });
    if (r.status === 0 && existsSync(t.wav)) {
      writeFileSync(`${t.wav}.txt`, t.asked);
      log(`${name} made, ${left.length - i - 1} left`);
      break;
    }
    const why = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
    if (/ACE Music app is running/.test(why)) { log('waiting: the ACE Music app is open'); sleep(POLL); continue; }
    if (++tries < 2) { log(`${name} failed, once more: ${why.slice(0, 200)}`); continue; }
    log(`${name} FAILED: ${why.slice(0, 400)}`);
    failed++;
    break;
  }
}
log(`end: ${left.length - failed} made, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

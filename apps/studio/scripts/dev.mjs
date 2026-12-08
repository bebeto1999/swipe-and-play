// Runs the dev processes together: the engine's runtime and play frame (watch builds), the studio (vite)
// and the local AI server. The AI key stays in the .env at the monorepo root (or this folder's .env).
import { spawn } from 'node:child_process';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const procs = [
  ['runtime', npm, ['run', 'build:runtime', '-w', '@sap/mminer', '--', '--watch']],
  ['play', npm, ['run', 'build:play', '-w', '@sap/mminer', '--', '--watch']],
  ['studio', npx, ['vite', '--host']],
  ['ai', 'node', ['--env-file-if-exists=../../.env', '--env-file-if-exists=.env', 'server/ai-server.mjs']],
];
const children = procs.map(([label, cmd, args]) => {
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const tag = (line) => line.split(/\r?\n/).filter(Boolean).map((l) => `[${label}] ${l}`).join('\n') + '\n';
  child.stdout.on('data', (d) => process.stdout.write(tag(String(d))));
  child.stderr.on('data', (d) => process.stderr.write(tag(String(d))));
  return child;
});
const stop = () => { for (const c of children) c.kill(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);

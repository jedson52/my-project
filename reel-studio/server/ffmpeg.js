import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

function find() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  if (!spawnSync('ffmpeg', ['-version']).error) return 'ffmpeg';
  try { return createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg').path; } catch { return null; }
}
export const FFMPEG = find();

export function start(args, opts) {
  if (!FFMPEG) throw new Error('ffmpeg was not found. Install ffmpeg, or run npm install again.');
  return spawn(FFMPEG, ['-hide_banner', '-nostdin', '-y', ...args], opts);
}

/** Runs ffmpeg to completion. Resolves {stdout, log}; rejects with the last lines of its log. */
export function run(args, { allowFail = false, signal } = {}) {
  return new Promise((resolve, reject) => {
    const p = start(args, { stdio: ['ignore', 'pipe', 'pipe'], signal });
    const out = []; let log = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => { log = (log + d).slice(-20000); });
    p.on('error', reject);
    p.on('close', (code) => (code && !allowFail ? reject(new Error(log.trim().split('\n').slice(-4).join('\n'))) : resolve({ stdout: Buffer.concat(out), log })));
  });
}

// Uploaded files may not make ffmpeg open other files or network addresses.
export const SAFE_IN = ['-protocol_whitelist', 'file,pipe'];

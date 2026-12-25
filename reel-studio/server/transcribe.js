// Speech to text on this computer. The model is downloaded once, on first use; audio never leaves the machine.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { DATA, mediaPath } from './media.js';
import { run, SAFE_IN } from './ffmpeg.js';

const NAME = 'sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8';
const URL_ = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`;
const SIZE = 108035095, SHA = 'f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b';
const MODELS = path.join(DATA, 'models'), MODEL = path.join(MODELS, NAME);
const state = { ready: fs.existsSync(path.join(MODEL, 'ready')), progress: 0 };
export const status = () => ({ ready: state.ready, downloading: !!state.job, progress: state.progress, megabytes: Math.round(SIZE / 1e6) });

async function download() {
  const part = path.join(MODELS, NAME + '.part');
  for (let tries = 0; ; tries++) {
    let have = await fsp.stat(part).then((s) => s.size, () => 0);
    if (have >= SIZE) break;
    try {
      const res = await fetch(URL_, { headers: have ? { range: `bytes=${have}-` } : {} });
      if (!res.ok) throw new Error(`download server answered ${res.status}`);
      if (have && res.status !== 206) have = 0;
      const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
      try {
        for await (const b of res.body) {
          if (!out.write(b)) await new Promise((r) => out.once('drain', r));
          have += b.length; state.progress = have / SIZE;
        }
      } finally { await new Promise((r) => out.end(r)); }
    } catch (e) {
      if (tries >= 5) throw new Error(`Couldn't download the subtitle model (${e.cause?.code || e.message}). Check your connection and try again; it resumes where it stopped.`);
      await new Promise((r) => setTimeout(r, 1000 * (tries + 1)));
    }
  }
  const hash = createHash('sha256');
  for await (const b of fs.createReadStream(part)) hash.update(b);
  if (hash.digest('hex') !== SHA) { await fsp.rm(part, { force: true }); throw new Error('The subtitle model download was damaged. Try again.'); }
  await new Promise((resolve, reject) => {
    const p = spawn('tar', ['xjf', NAME + '.part'], { cwd: MODELS, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject); p.on('close', (c) => (c ? reject(new Error('Could not unpack the subtitle model: ' + err.trim())) : resolve()));
  });
  await fsp.writeFile(path.join(MODEL, 'ready'), '');
  await fsp.rm(part, { force: true });
  state.ready = true;
}
export function ensureModel() {
  if (state.ready) return Promise.resolve();
  return state.job ||= download().finally(() => { state.job = null; });
}

/** Words with times in seconds from `from`. */
export async function transcribe(media, from, length) {
  await ensureModel();
  const wav = path.join(DATA, 'tmp', randomUUID() + '.wav');
  try {
    await run([...SAFE_IN, '-ss', String(from), '-t', String(length), '-i', mediaPath(media), '-vn', '-ac', '1', '-ar', '16000', wav]);
    // A separate process: recognition would block the server, and a native crash must not take it down.
    return await new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [path.join(import.meta.dirname, 'recognize.cjs'), MODEL, wav], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '', err = '';
      p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
      p.on('error', reject);
      p.on('close', (code) => {
        const line = out.split('\n').find((l) => l.startsWith('WORDS '));
        if (code || !line) reject(new Error('Speech recognition failed: ' + err.trim().split('\n').slice(-3).join('\n')));
        else resolve(JSON.parse(line.slice(6)));
      });
    });
  } finally { await fsp.rm(wav, { force: true }); }
}

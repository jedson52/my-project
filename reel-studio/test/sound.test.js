// Mixes real sound and listens to the result, with every ffmpeg this computer has: the installed one and npm's copy.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from '../server/ffmpeg.js';
import { audioArgs } from '../server/render.js';

const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'reel-sound-'));
after(() => fsp.rm(dir, { recursive: true, force: true }));
const bins = new Set([FFMPEG]);
try { bins.add(createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg').path); } catch { /* optional */ }
const ff = (bin, args) => { const r = spawnSync(bin, ['-v', 'error', '-nostdin', '-y', ...args], { maxBuffer: 1e8 }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
/** Strength of one pitch in a second of 8 kHz sound. */
const level = (pcm, at, hz) => {
  let a = 0, b = 0;
  for (let i = 0; i < 4000; i++) { const v = pcm.readFloatLE((Math.round(at * 8000) + i) * 4), x = 2 * Math.PI * hz * i / 8000; a += v * Math.cos(x); b += v * Math.sin(x); }
  return Math.hypot(a, b) / 2000;
};

for (const bin of bins) for (const withMusic of [false, true]) {
  test(`every clip is heard after cuts, ${withMusic ? 'with' : 'without'} music (${path.basename(path.dirname(bin))}/${path.basename(bin)})`, () => {
    // It must have a picture: sound-only files never showed the lost-voice bug. One file whose pitch changes every 2 s, cut into three pieces that skip parts of it.
    const voice = path.join(dir, 'voice.mp4'), song = path.join(dir, 'song.m4a'), out = path.join(dir, 'out.m4a');
    ff(bin, ['-f', 'lavfi', '-i', 'testsrc=s=64x64:r=30:d=12', '-f', 'lavfi', '-i', 'aevalsrc=0.4*sin(2*PI*t*(400+400*floor(t/2))):s=48000:d=12', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-ac', '2', voice]);
    ff(bin, ['-f', 'lavfi', '-i', 'sine=f=150:d=3', '-c:a', 'aac', song]);
    const clips = [[0, 1.5, 0.2], [1.5, 3, 4.2], [3, 4.5, 8.2]].map(([start, end, from]) => ({ file: voice, clip: { start, end, in: from, volume: 1 } }));
    ff(bin, [...audioArgs(clips, withMusic ? { file: song, volume: 0.2, duck: true } : null, 5), '-map', '[out]', '-c:a', 'aac', '-t', '5', out]);
    const pcm = ff(bin, ['-i', out, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-']);
    [[0.5, 400], [2, 1200], [3.5, 2000]].forEach(([at, hz], i) => assert.ok(level(pcm, at, hz) > 0.05, `clip ${i + 1} is missing: ${level(pcm, at, hz)}`));
  });
}

// Media library: every upload is converted to one format the browser and exporter both handle.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { run, SAFE_IN } from './ffmpeg.js';

export const DATA = path.resolve(process.env.REEL_DATA || path.join(import.meta.dirname, '../data'));
const DIR = path.join(DATA, 'media');
export const ID = /^[a-z0-9-]{4,40}$/i;
export const mediaPath = (m) => path.join(DIR, m.file);
export const PEAKS = 25; // waveform samples per second

export async function setup() {
  for (const d of ['media', 'projects', 'exports', 'models', 'tmp']) await fsp.mkdir(path.join(DATA, d), { recursive: true });
}
export async function list() {
  const names = (await fsp.readdir(DIR)).filter((f) => f.endsWith('.json'));
  const all = await Promise.all(names.map(async (f) => JSON.parse(await fsp.readFile(path.join(DIR, f), 'utf8'))));
  return all.sort((a, b) => b.added - a.added);
}
export async function get(id) {
  if (!ID.test(id || '')) return null;
  try { return JSON.parse(await fsp.readFile(path.join(DIR, id + '.json'), 'utf8')); } catch { return null; }
}
export async function remove(id) {
  const m = await get(id);
  if (!m) return;
  for (const f of [m.file, m.small, m.thumb, id + '.mouth', id + '.json']) if (f) await fsp.rm(path.join(DIR, f), { force: true });
}

async function probe(file) {
  const { log } = await run([...SAFE_IN, '-i', file], { allowFail: true });
  const d = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const video = log.match(/Stream #.*Video: (\w+)(?!.*attached pic)/);
  return {
    duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0,
    still: /Input #0, (image2|\w+_pipe)/.test(log),
    // iPhones film in HDR by default (HLG); without conversion it plays back grey and flat.
    hdr: /Video: .*(arib-std-b67|smpte2084)/.test(log),
    video: !!video, audio: /Stream #.*Audio:/.test(log), alpha: /Video: (png|webp).*(rgba|yuva|pal8)/.test(log),
  };
}

let tonemap;
const canTonemap = () => (tonemap ??= run(['-filters'], { allowFail: true }).then(({ stdout }) => / zscale /.test(stdout) && / tonemap /.test(stdout)));
const SDR = 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,';

export async function add(stream, name) {
  const id = randomUUID().slice(0, 8), raw = path.join(DATA, 'tmp', id);
  const base = path.join(DIR, id);
  try {
    await pipeline(stream, fs.createWriteStream(raw));
    const info = await probe(raw);
    if (!info.video && !info.audio) throw Object.assign(new Error("That file isn't a video, image or audio file this app can read."), { status: 415 });
    const m = { id, name: name.slice(0, 200), added: Date.now(), duration: info.duration, audio: info.audio, kind: info.still ? 'image' : info.video ? 'video' : 'audio' };
    const input = [...SAFE_IN, '-i', raw];
    if (m.kind === 'image') {
      m.file = id + (info.alpha ? '.png' : '.jpg'); m.duration = 0; m.audio = false;
      await run([...input, '-frames:v', '1', '-vf', "scale='min(2400,iw)':-2", '-q:v', '2', path.join(DIR, m.file)]);
    } else if (m.kind === 'video') {
      m.file = id + '.mp4';
      await run([...input, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `scale='if(gt(iw,ih),min(1920,iw),min(1080,iw))':-2,fps=30,${info.hdr && await canTonemap() ? SDR : ''}format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-g', '15', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', path.join(DIR, m.file)]);
    } else {
      m.file = id + '.m4a';
      await run([...input, '-vn', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', path.join(DIR, m.file)]);
    }
    // Browser recordings often carry no length, so measure the converted file.
    if (m.kind !== 'image') m.duration = (await probe(base + path.extname(m.file))).duration;
    if (m.kind === 'video') {
      // A light copy for phones to preview; export always uses the full one.
      m.small = id + '.small.mp4';
      await run([...SAFE_IN, '-i', base + '.mp4', '-vf', "scale='if(gt(iw,ih),960,540)':-2", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-g', '15', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', path.join(DIR, m.small)]);
    }
    if (m.kind !== 'audio') {
      m.thumb = id + '.thumb.jpg';
      await run([...SAFE_IN, ...(m.kind === 'video' ? ['-ss', String(Math.min(1, m.duration / 3))] : []), '-i', base + path.extname(m.file), '-frames:v', '1', '-vf', 'scale=240:-2', path.join(DIR, m.thumb)]);
    }
    if (m.audio) {
      const { stdout } = await run([...SAFE_IN, '-i', base + path.extname(m.file), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
      const n = 8000 / PEAKS; m.peaks = [];
      for (let i = 0; i + 1 < stdout.length; i += n * 2) {
        let max = 0;
        for (let j = i; j < Math.min(stdout.length - 1, i + n * 2); j += 8) max = Math.max(max, Math.abs(stdout.readInt16LE(j)));
        m.peaks.push(Math.round(max / 327.68));
      }
    }
    await fsp.writeFile(base + '.json', JSON.stringify(m));
    return m;
  } catch (e) {
    for (const s of ['.mp4', '.small.mp4', '.m4a', '.jpg', '.png', '.thumb.jpg']) await fsp.rm(base + s, { force: true });
    throw e.status ? e : Object.assign(new Error(`Couldn't convert ${name}: ${e.message}`), { status: 422 });
  } finally { await fsp.rm(raw, { force: true }); }
}

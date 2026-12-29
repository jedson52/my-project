// Export: the browser draws each frame and sends JPEGs; this side supplies exact source frames, encodes and mixes audio.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA, get, mediaPath } from './media.js';
import { run, start as spawnFfmpeg, SAFE_IN } from './ffmpeg.js';

const jobs = new Map();
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const job = (id) => jobs.get(id) || (() => { throw bad('That export is no longer running.', 404); })();
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);

export async function begin({ project, duration, fps = 30 }) {
  fps = num(fps, 1, 60, 30); duration = num(duration, 0.1, 600, 0);
  if (!duration) throw bad('Nothing to export yet.');
  const id = randomUUID().slice(0, 8), dir = path.join(DATA, 'tmp', 'render-' + id);
  await fsp.mkdir(dir, { recursive: true });
  const j = { id, dir, fps, duration, project, abort: new AbortController(), clips: {}, seen: Date.now() };
  jobs.set(id, j);
  try {
    const todo = [];
    for (const c of [...project.main, ...project.broll]) {
      const m = c.mediaId && await get(c.mediaId);
      if (m?.kind === 'video') todo.push([c, m]);
    }
    const work = async () => {
      for (let next; (next = todo.shift());) {
        const [c, m] = next, n = Object.keys(j.clips).length, out = path.join(dir, 'c' + n);
        j.clips[c.id] = { n, count: 0 };
        await fsp.mkdir(out);
        const speed = num(c.speed ?? 1, 0.25, 4, 1), len = Math.min(c.end, duration) - c.start;
        if (len <= 0) continue;
        await run([...SAFE_IN, '-ss', String(num(c.in, 0, 1e5, 0)), '-t', String(len * speed), '-i', mediaPath(m), '-an',
          '-vf', `setpts=(PTS-STARTPTS)/${speed},fps=${fps},scale=out_color_matrix=bt601:out_range=full,format=yuvj420p`, '-frames:v', String(Math.max(1, Math.round(len * fps))), '-q:v', '2', path.join(out, '%d.jpg')], { signal: j.abort.signal });
        j.clips[c.id].count = (await fsp.readdir(out)).length;
      }
    };
    await Promise.all([work(), work()]);
    const enc = spawnFfmpeg(['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
      '-vf', 'scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-maxrate', '14M', '-bufsize', '28M', '-profile:v', 'high', '-g', String(fps * 2),
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', path.join(dir, 'video.mp4')], { stdio: ['pipe', 'ignore', 'pipe'] });
    j.enc = enc; j.log = '';
    enc.stderr.on('data', (d) => { j.log = (j.log + d).slice(-4000); });
    enc.stdin.on('error', () => {}); // reported through the exit code
    j.done = new Promise((resolve) => { enc.on('error', (e) => { j.log += e.message; resolve(1); }); enc.on('close', resolve); });
    j.done.then((c) => { j.exited = true; j.code = c; });
    return { id, clips: Object.fromEntries(Object.entries(j.clips).map(([k, v]) => [k, v.count])) };
  } catch (e) { await cancel(id); throw e; }
}

export function framePath(id, clip, n) {
  const j = job(id), c = j.clips[clip];
  if (!c || !/^\d+$/.test(n)) throw bad('No such frame.', 404);
  return path.join(j.dir, 'c' + c.n, n + '.jpg');
}

export async function frames(id, stream) {
  const j = job(id); j.seen = Date.now();
  for await (const b of stream) {
    if (j.exited) throw new Error('Video encoding stopped: ' + j.log.trim().split('\n').slice(-3).join('\n'));
    if (!j.enc.stdin.write(b)) await Promise.race([new Promise((r) => j.enc.stdin.once('drain', r)), j.done]);
  }
}

/** ffmpeg arguments for the soundtrack: voice clips in place, music looped underneath and ducked. */
export function audioArgs(voices, music, duration) {
  const inputs = [], graph = [], end = `apad,atrim=0:${duration}`;
  voices.forEach(({ file, clip }, i) => {
    inputs.push(...SAFE_IN, '-ss', String(clip.in || 0), '-t', String(clip.end - clip.start), '-i', file);
    const ms = Math.round(clip.start * 1000), len = clip.end - clip.start;
    // 8 ms ramps keep jump cuts from clicking. Renumbering the timestamps after adelay matters:
    // without it, ffmpeg 6 and 8 silence every video clip after the first.
    graph.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${num(clip.volume, 0, 4, 1)},afade=t=in:d=0.008,afade=t=out:st=${Math.max(0, len - 0.008).toFixed(3)}:d=0.008,adelay=${ms}|${ms},asetpts=N/SR/TB,${end}[v${i}]`);
  });
  if (voices.length) graph.push(voices.length > 1 ? `${voices.map((_, i) => `[v${i}]`).join('')}amix=inputs=${voices.length}:duration=first,volume=${voices.length}[voice]` : '[v0]anull[voice]');
  let last = 'voice';
  if (music) {
    const i = voices.length;
    inputs.push(...SAFE_IN, '-stream_loop', '-1', '-i', music.file);
    graph.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=start=${num(music.in, 0, 1e5, 0)},asetpts=PTS-STARTPTS,volume=${num(music.volume, 0, 2, 0.25)},afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, duration - 1).toFixed(3)}:d=1,${end}[m]`);
    last = 'm';
    if (voices.length) {
      if (music.duck) graph.push('[voice]asplit[va][vb]', '[m][vb]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=350[md]', '[va][md]amix=inputs=2:duration=first,volume=2[mix]');
      else graph.push('[voice][m]amix=inputs=2:duration=first,volume=2[mix]');
      last = 'mix';
    }
  }
  if (!voices.length && !music) return null;
  // The stated layout is for the ffmpeg that npm installs, which can't work it out after loudnorm.
  graph.push(`[${last}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo[out]`);
  return [...inputs, '-filter_complex', graph.join(';')];
}

export async function finish(id) {
  const j = job(id), { project: p, duration } = j;
  try {
    j.enc.stdin.end();
    if (await j.done) throw new Error('Video encoding failed: ' + j.log.trim().split('\n').slice(-3).join('\n'));
    const voices = [];
    for (const c of p.main) {
      const m = await get(c.mediaId), clip = { ...c, end: Math.min(c.end, duration) };
      if (m?.audio && clip.volume > 0 && clip.end > clip.start) voices.push({ file: mediaPath(m), clip });
    }
    const mm = p.music && await get(p.music.mediaId);
    const audio = audioArgs(voices, mm?.audio && p.music.volume > 0 ? { ...p.music, file: mediaPath(mm) } : null, duration);
    const slug = (p.name || 'reel').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'reel';
    const file = `${slug}-${id}.mp4`, out = path.join(DATA, 'exports', file), video = path.join(j.dir, 'video.mp4');
    if (audio) {
      const n = audio.filter((a) => a === '-i').length;
      await run([...audio, '-i', video, '-map', `${n}:v`, '-map', '[out]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', String(duration), '-movflags', '+faststart', out], { signal: j.abort.signal });
    } else await run(['-i', video, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-c:v', 'copy', '-c:a', 'aac', '-t', String(duration), '-movflags', '+faststart', out]);
    return { url: '/exports/' + file, file, bytes: (await fsp.stat(out)).size };
  } finally { await cancel(id); }
}

export async function cancel(id) {
  const j = jobs.get(id);
  if (!j) return;
  jobs.delete(id); j.abort.abort();
  if (j.enc && !j.exited) j.enc.kill('SIGKILL');
  await fsp.rm(j.dir, { recursive: true, force: true, maxRetries: 3 });
}
export const cancelAll = () => Promise.all([...jobs.keys()].map(cancel));
// A closed tab leaves its export behind; drop those after ten quiet minutes.
setInterval(() => { for (const j of jobs.values()) if (j.enc && Date.now() - j.seen > 600000) cancel(j.id); }, 60000).unref();

// Turns a voice recording into mouth movement: one [open, shape, hiss, stress] set per video frame.
// It works from the sound alone, so it needs no transcript and follows any language or accent.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { DATA, mediaPath } from './media.js';
import { run, SAFE_IN } from './ffmpeg.js';

export const RATE = 16000, FPS = 30;
const N = 512, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));

function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len, half = len / 2;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < N; i += len) {
        const j = i + half, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c;
        re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y;
      }
    }
  }
}

/**
 * samples: 16 kHz mono, -1..1. Returns a flat array of whole numbers, four per frame:
 * open 0..100, shape -100 (round, "oo") .. 100 (wide, "ee"), hiss 0..100 ("s", "f"), stress 0..100 (emphasis).
 */
export function analyse(samples) {
  const frames = Math.ceil((samples.length / RATE) * FPS), raw = [], re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    const from = Math.round(((f + 0.5) / FPS) * RATE) - N / 2;
    for (let i = 0; i < N; i++) { re[i] = (samples[from + i] || 0) * HANN[i]; im[i] = 0; }
    fft(re, im);
    const band = (lo, hi) => { let e = 1e-9; for (let k = Math.round((lo * N) / RATE); k < Math.round((hi * N) / RATE); k++) e += re[k] ** 2 + im[k] ** 2; return e; };
    raw.push({ voice: 10 * Math.log10(band(150, 3500)), close: band(150, 450), jaw: band(500, 1100), back: band(700, 1500), front: band(1800, 3200), hiss: band(4000, 7800), all: band(150, 7800) });
  }
  const sorted = raw.map((r) => r.voice).sort((a, b) => a - b), at = (q) => sorted[Math.floor(q * (sorted.length - 1))] ?? 0;
  // Loud speech sets the scale, so quiet and loud recordings move the mouth equally. Near-silence stays shut.
  const loud = Math.max(at(0.92), -8), floor = Math.max(loud - 30, Math.min(at(0.05) + 8, loud - 14));
  let open = 0, shape = 0, hiss = 0, stress = 0;
  const out = [];
  for (const r of raw) {
    const level = clamp((r.voice - floor) / (loud - floor)), jaw = r.jaw / (r.jaw + r.close), frontness = Math.log10(r.front / r.back);
    const wantHiss = level > 0.05 || r.hiss > 10 ** ((floor + 4) / 10) ? clamp((r.hiss / r.all - 0.35) * 2.5) : 0;
    const wantOpen = level ** 1.4 * (0.45 + 0.75 * jaw) * (1 - 0.7 * wantHiss), wantShape = level > 0.1 ? clamp((frontness + 0.75) * 1.1, -1, 1) : 0;
    // Lips part quickly and settle a little slower, as they do in speech.
    open += (wantOpen - open) * (wantOpen > open ? 0.75 : 0.55);
    shape += (wantShape - shape) * 0.45; hiss += (wantHiss - hiss) * 0.6; stress += (level - stress) * 0.12;
    out.push(Math.round(clamp(open) * 100), Math.round(shape * 100), Math.round(hiss * 100), Math.round(stress * 100));
  }
  return out;
}

/** Analysed once per recording, then kept beside it. Not .json: the library lists those. */
export async function mouth(m) {
  const file = path.join(DATA, 'media', m.id + '.mouth');
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { /* first time */ }
  const { stdout } = await run([...SAFE_IN, '-i', mediaPath(m), '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-']);
  const samples = new Float32Array(stdout.length >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = stdout.readInt16LE(i * 2) / 32768;
  const frames = analyse(samples);
  await fsp.writeFile(file, JSON.stringify(frames));
  return frames;
}

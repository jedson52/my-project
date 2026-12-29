// Preview playback: one media element per clip, kept in step with a single clock.
import { S, on, emit, api } from './store.js';
import { duration, clamp } from './model.js';
import { drawFrame } from './compositor.js';
import { voices } from './avatar.js';
import { $ } from './ui.js';

const els = new Map(); // clip id → element
const canvas = $('#view'), ctx = canvas.getContext('2d');
export const url = (m) => '/media/' + m.file;
export const touch = matchMedia('(pointer: coarse)').matches;
// Phones preview the light copy, loaded as a blob: iOS won't stream video from a home-network HTTPS address.
const blobs = new Map();
function previewUrl(m) {
  if (location.protocol !== 'https:') return Promise.resolve('/media/' + (touch && m.small || m.file));
  if (!blobs.has(m.id)) blobs.set(m.id, fetch('/media/' + (m.small || m.file)).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then((b) => URL.createObjectURL(b)).catch((e) => { blobs.delete(m.id); throw e; }));
  return blobs.get(m.id);
}
// Phones allow few open videos, so pieces cut from one clip share a player there.
const keyOf = (c) => (touch && S.p.main.includes(c) ? 'main:' + c.mediaId : c.id);
let queued = false, t0 = 0, wall = 0;

function element(key, m, image) {
  const old = els.get(key);
  if (old?.dataset.media === m.id) return old;
  drop(key);
  const el = image ? new Image() : document.createElement(m.kind === 'audio' ? 'audio' : 'video');
  el.dataset.media = m.id;
  if (image) el.onload = redraw;
  else { el.preload = 'auto'; el.playsInline = true; el.onseeked = el.onloadeddata = redraw; }
  els.set(key, el);
  if (image) el.src = url(m); else previewUrl(m).then((u) => { if (els.get(key) === el) el.src = u; }, () => {});
  return el;
}
function drop(key) { const el = els.get(key); if (el instanceof HTMLMediaElement) { el.pause(); el.removeAttribute('src'); el.load(); } els.delete(key); }

function sync() {
  const p = S.p, t = S.t, want = new Set();
  const run = (key, el, at, live, rate, vol) => {
    want.add(key);
    if (el.playbackRate !== rate) el.playbackRate = rate;
    el.volume = clamp(vol); el.muted = vol === 0;
    if (S.playing && live) {
      if (el.paused) { el.currentTime = at; el.play().catch(() => {}); }
      else if (Math.abs(el.currentTime - at) > 0.18 && !el.seeking) el.currentTime = at;
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - at) > 0.02 && !el.seeking) el.currentTime = at;
    }
  };
  let talking = 0;
  for (const track of ['main', 'broll']) for (const c of p[track]) {
    const m = S.media.get(c.mediaId); if (!m) continue;
    if (m.kind === 'image') { element(c.id, m, true); want.add(c.id); continue; }
    // Keep only nearby clips loaded; browsers limit how many videos can be open.
    if (t < c.start - 3 || t > c.end + 1) continue;
    const live = t >= c.start && t < c.end, at = c.in + (clamp(t, c.start, c.end) - c.start) * (c.speed || 1);
    const key = keyOf(c);
    if (key !== c.id && !live && (want.has(key) || p.main.some((o) => o.mediaId === c.mediaId && t >= o.start && t < o.end))) continue;
    run(key, element(key, m), at, live, c.speed || 1, track === 'main' && live ? c.volume : 0);
    if (track === 'main' && live && m.audio) talking = Math.max(talking, (m.peaks?.[Math.floor(at * 25)] || 0) * c.volume);
  }
  const mm = p.music && S.media.get(p.music.mediaId);
  if (mm?.duration) run('music', element('music', mm), ((p.music.in || 0) + t) % mm.duration, t < duration(p), 1, p.music.volume * (p.music.duck && talking > 5 ? 0.35 : 1));
  for (const k of els.keys()) if (!want.has(k)) drop(k);
}

/** Fetch mouth movement for the voice-only recordings in a reel. Resolves once all of it is ready. */
export function loadVoices(p) {
  if (!p.avatar) return Promise.resolve();
  const ids = new Set(p.main.filter((c) => S.media.get(c.mediaId)?.kind === 'audio').map((c) => c.mediaId));
  return Promise.all([...ids].map((id) => {
    if (voices.get(id)?.length) return null;
    if (!loading.has(id)) {
      if (!voices.has(id)) voices.set(id, []); // shows the avatar at rest meanwhile
      loading.set(id, api(`media/${id}/mouth`).then((f) => { voices.set(id, f); redraw(); }).finally(() => loading.delete(id)));
    }
    return loading.get(id);
  }));
}
const loading = new Map();

export function source(clip) {
  const el = els.get(clip.id) || els.get(keyOf(clip));
  if (!el) return null;
  return el instanceof Image ? (el.complete && el.naturalWidth ? el : null) : el.readyState >= 2 && el.videoWidth ? el : null;
}
function paint() {
  queued = false; if (!S.p) return;
  if (S.playing) {
    S.t = t0 + (performance.now() - wall) / 1000;
    if (S.t >= duration(S.p)) { S.t = 0; pause(); }
  }
  sync(); drawFrame(ctx, S.p, S.t, source, { guides: S.guides }); emit('time');
  if (S.playing) redraw();
}
export function redraw() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
export function play() {
  if (S.t >= duration(S.p) - 0.05) S.t = 0;
  t0 = S.t; wall = performance.now(); S.playing = true;
  sync();
  // Phones only allow sound that starts inside a tap, so wake every player now.
  if (touch) for (const el of els.values()) if (el instanceof HTMLMediaElement && el.paused) el.play().then(() => { if (!S.playing) el.pause(); }).catch(() => {});
  emit('playing'); redraw();
}
export function pause() { if (!S.playing) return; S.playing = false; emit('playing'); redraw(); }
export function seek(t) { S.t = clamp(t, 0, Math.max(0, duration(S.p) - 0.01)); t0 = S.t; wall = performance.now(); redraw(); }

on((k) => { if (['all', 'edit', 'open', 'media'].includes(k) && S.p) { loadVoices(S.p).catch((e) => console.error(e)); if (S.t > duration(S.p)) seek(duration(S.p)); redraw(); } });

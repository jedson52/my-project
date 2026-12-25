// Preview playback: one media element per clip, kept in step with a single clock.
import { S, on, emit } from './store.js';
import { duration, clamp } from './model.js';
import { drawFrame } from './compositor.js';
import { $ } from './ui.js';

const els = new Map(); // clip id → element
const canvas = $('#view'), ctx = canvas.getContext('2d');
export const url = (m) => '/media/' + m.file;
let queued = false, t0 = 0, wall = 0;

function element(key, m, image) {
  const old = els.get(key);
  if (old?.dataset.media === m.id) return old;
  drop(key);
  const el = image ? new Image() : document.createElement(m.kind === 'audio' ? 'audio' : 'video');
  el.dataset.media = m.id;
  if (image) el.onload = redraw;
  else { el.preload = 'auto'; el.playsInline = true; el.onseeked = el.onloadeddata = redraw; }
  el.src = url(m); els.set(key, el);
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
    run(c.id, element(c.id, m), at, live, c.speed || 1, track === 'main' && live ? c.volume : 0);
    if (track === 'main' && live && m.audio) talking = Math.max(talking, (m.peaks?.[Math.floor(at * 25)] || 0) * c.volume);
  }
  const mm = p.music && S.media.get(p.music.mediaId);
  if (mm?.duration) run('music', element('music', mm), ((p.music.in || 0) + t) % mm.duration, t < duration(p), 1, p.music.volume * (p.music.duck && talking > 5 ? 0.35 : 1));
  for (const k of els.keys()) if (!want.has(k)) drop(k);
}

export function source(clip) {
  const el = els.get(clip.id);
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
export function play() { if (S.t >= duration(S.p) - 0.05) S.t = 0; t0 = S.t; wall = performance.now(); S.playing = true; emit('playing'); redraw(); }
export function pause() { if (!S.playing) return; S.playing = false; emit('playing'); redraw(); }
export function seek(t) { S.t = clamp(t, 0, Math.max(0, duration(S.p) - 0.01)); t0 = S.t; wall = performance.now(); redraw(); }

on((k) => { if (['all', 'edit', 'open', 'media'].includes(k) && S.p) { if (S.t > duration(S.p)) seek(duration(S.p)); redraw(); } });

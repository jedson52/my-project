// The open project, the selection, undo history and autosave.
import { forgetChunks } from './compositor.js';

export const S = { p: null, media: new Map(), sel: null, tab: 'formats', rev: 0, t: 0, playing: false, guides: false };
const subs = new Set();
export const on = (fn) => subs.add(fn);
export const emit = (kind) => subs.forEach((fn) => fn(kind));

let past = [], future = [], lastKey = null, lastAt = 0, timer, pending = null, queue = Promise.resolve();

export async function api(path, { method = 'GET', body, raw, signal } = {}) {
  let res;
  try { res = await fetch('/api/' + path, { method, body: raw ?? (body && JSON.stringify(body)), signal }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error(location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? 'Reel Studio has stopped. Start it again in your terminal with npm start.' : "Can't reach your computer. Check that Reel Studio is running there and both are on the same Wi-Fi."); }
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}

/**
 * Change the project. `key` merges a run of small edits (typing, dragging) into one undo step.
 * kind 'edit' leaves the side panels alone so the field being typed in keeps focus.
 */
export function change(fn, { key = null, kind = 'all' } = {}) {
  const now = Date.now();
  if (!key || key !== lastKey || now - lastAt > 900) { past.push(JSON.stringify(S.p)); if (past.length > 150) past.shift(); }
  lastKey = key; lastAt = now; future = [];
  const next = fn(S.p); if (next) S.p = next;
  forgetChunks(); save(); emit(kind);
}
function jump(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(S.p)); S.p = JSON.parse(from.pop()); lastKey = null;
  if (S.sel && !find(S.sel)) S.sel = null;
  forgetChunks(); save(); emit('all');
}
export const undo = () => jump(past, future), redo = () => jump(future, past);
export const canUndo = () => past.length > 0, canRedo = () => future.length > 0;

export function find(id) {
  for (const track of ['main', 'broll', 'graphics']) { const clip = S.p[track].find((c) => c.id === id); if (clip) return { track, clip }; }
  return id === 'music' && S.p.music ? { track: 'music', clip: S.p.music } : null;
}
export function select(id) { if (S.sel !== id) { S.sel = id; emit('select'); } }

function save() {
  pending = S.p; emit('saving'); clearTimeout(timer); timer = setTimeout(flush, 600);
}
/** Writes run one at a time, so an older save can never land on top of a newer one. */
export function flush() {
  clearTimeout(timer);
  if (!pending) return queue;
  const p = pending; pending = null;
  return queue = queue.then(() => api('projects/' + p.id, { method: 'PUT', body: { ...p, rev: S.p.id === p.id ? S.rev : p.rev || 0 } }))
    .then((r) => { if (S.p.id === p.id) S.rev = r.rev; if (!pending) emit('saved'); }, async (e) => {
      if (e.status === 409 && S.p.id === p.id) { pending = null; clearTimeout(timer); return takeNewer(true); }
      pending ||= p; emit('unsaved'); console.error(e);
    });
}
/** Load the copy saved by the other device. This device's version stays one Undo away. */
async function takeNewer(clash) {
  const id = S.p.id, p = await api('projects/' + id), media = await api('media');
  if (S.p.id !== id) return;
  past.push(JSON.stringify(S.p)); future = []; lastKey = null;
  S.media = new Map(media.map((m) => [m.id, m])); S.p = p; S.rev = p.rev || 0;
  if (S.sel && !find(S.sel)) S.sel = null;
  forgetChunks(); emit('all'); emit('saved'); emit(clash ? 'clash' : 'synced');
}
/** Pick up edits made on the other device. Skipped while this one is busy. */
export async function poll() {
  if (!S.p || pending || S.busy || S.playing || document.hidden || document.querySelector('#dialog').open) return;
  if (document.activeElement?.matches('input:not([type=range],[type=checkbox]),textarea')) return;
  const id = S.p.id, { rev } = await api(`projects/${id}/rev`);
  if (S.p.id === id && !pending && !S.busy && rev !== null && rev > S.rev) await takeNewer(false);
}
export const unsaved = () => !!pending;

export async function open(p) {
  await flush();
  S.p = p; S.rev = p.rev || 0; S.sel = null; S.t = 0; past = []; future = []; lastKey = null;
  localStorage.setItem('reel-last', p.id); forgetChunks(); emit('open'); emit('all');
}
export async function openNew(p) {
  // New reels start with the avatar you used last; null means it was switched off on purpose.
  if (p.avatar === undefined) { try { p.avatar = JSON.parse(localStorage.getItem('reel-avatar')); } catch { p.avatar = null; } }
  await open(p); save();
}
export function setAvatar(look, opts) {
  localStorage.setItem('reel-avatar', JSON.stringify(look)); change((p) => { p.avatar = look; }, opts);
}

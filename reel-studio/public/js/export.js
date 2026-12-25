import { S, api, flush } from './store.js';
import { duration, FPS, W, H } from './model.js';
import { drawFrame } from './compositor.js';
import { pause, url } from './player.js';
import { check } from './advice.js';
import { h, button, dialog, closeDialog, toast, act } from './ui.js';
import { heightOf } from './panels.js';

const blob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The browser could not save a frame.'))), type, q));
async function bitmap(src, signal) {
  const r = await fetch(src, { signal });
  if (!r.ok) throw new Error('A source frame could not be loaded.');
  return createImageBitmap(await r.blob());
}
export function save(href, name) { const a = h('a', { href, download: name }); document.body.append(a); a.click(); a.remove(); }

export function exportDialog() {
  pause();
  const issues = check(S.p, S.media, heightOf).filter((c) => !c.ok);
  dialog(h('h2', {}, 'Export reel'), h('p', {}, `MP4, 1080 × 1920, 30 fps, ${duration(S.p).toFixed(1)} seconds. Keep this tab open while it renders.`),
    issues.length ? h('p', {}, `Reel check has ${issues.length} open ${issues.length === 1 ? 'item' : 'items'}: ${issues.map((i) => i.title.toLowerCase()).join('; ')}.`) : null,
    h('div', { class: 'row' }, button('Cancel', closeDialog, 'quiet'), button(issues.length ? 'Export anyway' : 'Export', act(run), 'main')));
}

async function run() {
  const ac = new AbortController(), bar = h('progress', { max: 1, value: 0 }), msg = h('p', {}, 'Preparing your clips…');
  const d = dialog(h('h2', {}, 'Exporting'), msg, bar, h('div', { class: 'row' }, button('Stop', () => ac.abort())));
  d.oncancel = (e) => { e.preventDefault(); ac.abort(); };
  let job;
  try {
    await flush();
    const p = structuredClone(S.p), media = new Map(S.media), total = duration(p), n = Math.max(1, Math.round(total * FPS)), started = performance.now();
    job = await api('render', { method: 'POST', body: { project: p, duration: n / FPS, fps: FPS }, signal: ac.signal });
    const stills = new Map();
    for (const c of [...p.main, ...p.broll]) { const m = media.get(c.mediaId); if (m?.kind === 'image' && !stills.has(m.id)) stills.set(m.id, await bitmap(url(m), ac.signal)); }
    const cv = h('canvas', { width: W, height: H }), ctx = cv.getContext('2d'), held = new Map();
    let parts = [], sending = Promise.resolve();
    for (let i = 0; i < n; i++) {
      ac.signal.throwIfAborted();
      const t = i / FPS, now = new Map();
      // Include clips that ended a moment ago: a transition may still show their last frame.
      await Promise.all([...p.main, ...p.broll].filter((c) => t >= c.start - 1e-6 && t < c.end + 0.35).map(async (c) => {
        const m = media.get(c.mediaId); if (!m) return;
        if (m.kind === 'image') return now.set(c.id, stills.get(m.id));
        const count = job.clips[c.id]; if (!count) return;
        const k = Math.min(count, Math.max(1, Math.round((t - c.start) * FPS) + 1)), old = held.get(c.id);
        if (old?.k === k) return now.set(c.id, old.img);
        const img = await bitmap(`/api/render/${job.id}/frame/${c.id}/${k}`, ac.signal);
        old?.img.close(); held.set(c.id, { k, img }); now.set(c.id, img);
      }));
      for (const [id, v] of held) if (!now.has(id)) { v.img.close(); held.delete(id); }
      drawFrame(ctx, p, t, (c) => now.get(c.id) || null, { exporting: true });
      parts.push(await blob(cv, 'image/jpeg', 0.95));
      if (parts.length === 10 || i === n - 1) {
        await sending; // at most one batch in flight, always in order
        const body = new Blob(parts); parts = [];
        sending = api(`render/${job.id}/frames`, { method: 'POST', raw: body, signal: ac.signal }); sending.catch(() => {});
        bar.value = (i + 1) / n * 0.95;
        const left = (performance.now() - started) / (i + 1) * (n - i - 1) / 1000;
        msg.textContent = `Frame ${i + 1} of ${n}` + (i > 40 ? `, about ${Math.ceil(left)} seconds left` : '');
      }
    }
    await sending;
    msg.textContent = 'Mixing sound…';
    const out = await api(`render/${job.id}/finish`, { method: 'POST', signal: ac.signal });
    job = null; bar.value = 1;
    d.oncancel = null; save(out.url, out.file);
    dialog(h('h2', {}, 'Your reel is ready'), h('p', {}, `${out.file}, ${(out.bytes / 1e6).toFixed(1)} MB. If the download didn't start, use the link.`), h('a', { href: out.url, download: out.file }, 'Download the MP4'),
      h('div', { class: 'row' }, button('Save cover image', act(cover)), button('Done', closeDialog, 'main')));
  } catch (e) {
    if (job) api('render/' + job.id, { method: 'DELETE' }).catch(() => {});
    closeDialog();
    if (ac.signal.aborted) toast('Export stopped.'); else throw e;
  }
}

/** The frame under the playhead, as a PNG for the reel cover. */
export async function cover() {
  const { source } = await import('./player.js');
  const cv = h('canvas', { width: W, height: H });
  drawFrame(cv.getContext('2d'), S.p, S.t, source, { exporting: true });
  const u = URL.createObjectURL(await blob(cv, 'image/png')); save(u, 'cover.png'); setTimeout(() => URL.revokeObjectURL(u), 5000);
}

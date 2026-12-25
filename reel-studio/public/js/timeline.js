import { S, on, emit, change, select, find } from './store.js';
import { duration, splitClip, clamp, uid } from './model.js';
import { chunk } from './words.js';
import { GRAPHICS } from './graphics.js';
import { h, $, button, toast, act } from './ui.js';
import { seek } from './player.js';

let zoom = 0, inner, head, lanes, dragging = null; // zoom: pixels per second, 0 = fit
const MIN = 0.2;
const px = () => dragging?.k || zoom || Math.max(12, ((lanes?.clientWidth || 800) - 40) / duration(S.p));

function label(track, c) {
  if (track === 'graphics') return (c.props.title || c.props.label || c.props.text || GRAPHICS[c.type].name).replaceAll('*', '');
  return S.media.get(c.mediaId)?.name || (c.mediaId ? 'Missing file' : 'Add: ' + (c.cue || 'b-roll'));
}
/** Rows so that overlapping clips never hide each other. */
function rows(clips) {
  const out = [];
  for (const c of [...clips].sort((a, b) => a.start - b.start)) {
    const r = out.find((row) => row.at(-1).end <= c.start + 0.01);
    if (r) r.push(c); else out.push([c]);
  }
  return out.length ? out : [[]];
}
function wave(m, c, width) {
  const cv = h('canvas', { width: Math.min(2000, Math.round(width)), height: 27 }), x = cv.getContext('2d');
  x.fillStyle = '#fff';
  for (let i = 0; i < cv.width; i += 3) {
    const v = m.peaks[Math.floor((c.in + (i / cv.width) * (c.end - c.start)) * 25)] || 0, hh = Math.max(1, v * 0.26);
    x.fillRect(i, 13.5 - hh / 2, 2, hh);
  }
  return cv;
}

function drag(e, track, c, edge) {
  // By touch, a first tap selects; only a selected clip drags, so swiping still scrolls the timeline.
  if (e.pointerType === 'touch' && S.sel !== c.id) return;
  e.preventDefault(); e.stopPropagation(); select(c.id);
  const x0 = e.clientX, k = px(), orig = structuredClone(c), m = S.media.get(c.mediaId), key = 'drag' + uid();
  const speed = c.speed || 1, limit = m && m.kind !== 'image' ? m.duration : Infinity;
  const marks = [0, S.t, ...['main', 'broll', 'graphics'].flatMap((tr) => S.p[tr].filter((o) => o.id !== c.id).flatMap((o) => [o.start, o.end]))];
  const snap = (v) => marks.find((s) => Math.abs(s - v) * k < 7) ?? v;
  dragging = { k, id: c.id };
  const move = (ev) => {
    const d = (ev.clientX - x0) / k;
    if (Math.abs(ev.clientX - x0) < 3 && !moved) return;
    moved = true;
    change(() => {
      const cl = find(c.id)?.clip; if (!cl) return;
      if (edge === 'l') {
        const lo = Math.max(0, 'in' in orig ? orig.start - orig.in / speed : 0);
        cl.start = clamp(snap(orig.start + d), lo, orig.end - MIN);
        if ('in' in orig) cl.in = Math.max(0, orig.in + (cl.start - orig.start) * speed);
      } else if (edge === 'r') cl.end = clamp(snap(orig.end + d), orig.start + MIN, orig.start + ((limit - (orig.in || 0)) / speed));
      else {
        const len = orig.end - orig.start; let s = snap(orig.start + d);
        if (s === orig.start + d) s = snap(orig.end + d) - len;
        cl.start = Math.max(0, s); cl.end = cl.start + len;
      }
    }, { key, kind: 'edit' });
  };
  let moved = false;
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); dragging = null; if (moved) emit('select'); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function clipEl(track, c) {
  const k = px(), w = (c.end - c.start) * k, m = S.media.get(c.mediaId), name = label(track, c);
  return h('div', {
    class: `clip ${track === 'main' ? 'main-c' : track} ${S.sel === c.id ? 'on' : ''} ${track === 'broll' && !c.mediaId ? 'empty' : ''}`, tabindex: 0, role: 'button', 'aria-label': `${name}, ${c.start.toFixed(1)} to ${c.end.toFixed(1)} seconds`, title: name,
    style: { left: c.start * k + 'px', width: Math.max(4, w - 1) + 'px' }, onpointerdown: (e) => { if (e.pointerType !== 'touch') e.currentTarget.focus({ preventScroll: true }); drag(e, track, c); }, onclick: () => select(c.id), onfocus: () => select(c.id),
  }, track === 'main' && m?.peaks && wave(m, c, w), h('span', {}, name), h('i', { onpointerdown: (e) => drag(e, track, c, 'l') }), h('i', { onpointerdown: (e) => drag(e, track, c, 'r') }));
}

export function scrub(el, toTime) {
  el.addEventListener('pointerdown', (e) => {
    const go = (ev) => seek(toTime(ev)), up = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', up); };
    go(e); addEventListener('pointermove', go); addEventListener('pointerup', up);
  });
}

export function render() {
  if (!S.p) return;
  const keep = lanes?.scrollLeft || 0, p = S.p, total = duration(p), names = h('div', { class: 'names' }, h('div'));
  inner = h('div', { class: 'inner' }); lanes = h('div', { class: 'lanes' }, inner);
  $('#timeline').replaceChildren(
    h('div', { class: 'tools' },
      button('Split', split, '', { title: 'Split the selected clip at the playhead (S)' }), button('Duplicate', duplicate, '', { title: 'Ctrl or Cmd + D' }), button('Delete', del, '', { title: 'Delete key' }), button(S.sel ? 'Edit' : 'Reel settings', () => S.openSettings(), 'phone'), button('Save cover', act(async () => (await import('./export.js')).cover()), 'phone'),
      h('label', {}, 'Zoom', h('input', { type: 'range', min: 0, max: 160, step: 4, value: zoom, oninput: (e) => { zoom = +e.target.value; draw(); } }))),
    h('div', { class: 'scroll' }, names, lanes));
  draw(); lanes.scrollLeft = keep;

  function draw() {
    const k = px(), step = [0.5, 1, 2, 5, 10, 30, 60].find((s) => s * k >= 46) || 120;
    names.replaceChildren(h('div'));
    const ruler = h('div', { class: 'ruler' });
    for (let t = 0; t <= total + 0.01; t += step) ruler.append(h('span', { style: { left: t * k + 'px' } }, `${+t.toFixed(1)}s`));
    scrub(ruler, (e) => (e.clientX - inner.getBoundingClientRect().left) / px());
    inner.style.width = total * k + 40 + 'px'; inner.replaceChildren(ruler);
    const lane = (name, ...kids) => { names.append(h('div', {}, name)); inner.append(h('div', { class: 'lane', onpointerdown: (e) => { if (e.target === e.currentTarget) select(null); } }, kids)); };
    rows(p.graphics).toReversed().forEach((r, i) => lane(i ? '' : 'Graphics', r.map((c) => clipEl('graphics', c))));
    rows(p.broll).toReversed().forEach((r, i) => lane(i ? '' : 'B-roll', r.map((c) => clipEl('broll', c))));
    lane('Footage', p.main.map((c) => clipEl('main', c)));
    lane('Subtitles', chunk(p.captions.words, p.captions.style.maxWords).map((c) => h('div', {
      class: 'clip cap', style: { left: c.start * k + 'px', width: Math.max(3, (c.end - c.start) * k - 1) + 'px' }, onclick: () => { seek(c.start); S.openTab('subtitles'); },
    }, h('span', {}, c.words.map((w) => w.w).join(' ')))));
    if (p.music) lane('Music', h('div', { class: `clip music ${S.sel === 'music' ? 'on' : ''}`, tabindex: 0, role: 'button', style: { left: 0, width: total * k - 1 + 'px', cursor: 'pointer' }, onclick: () => select('music'), onfocus: () => select('music') }, h('span', {}, label('music', p.music))));
    inner.append(head = h('div', { class: 'head' })); tick();
  }
}
function tick() {
  if (!head) return;
  const x = S.t * px(); head.style.transform = `translateX(${x}px)`;
  if (S.playing && (x < lanes.scrollLeft || x > lanes.scrollLeft + lanes.clientWidth - 30)) lanes.scrollLeft = x - 60;
}

export function split() {
  // With nothing selected, cut whatever footage is under the playhead.
  const f = (S.sel && find(S.sel)) || (() => { const c = S.p.main.find((m) => S.t > m.start && S.t < m.end); return c && { track: 'main', clip: c }; })();
  const parts = f && f.track !== 'music' && splitClip(f.clip, S.t);
  if (!parts) return toast('Put the playhead inside a clip to split it.');
  change((p) => { p[f.track].splice(p[f.track].findIndex((c) => c.id === f.clip.id), 1, ...parts); });
}
export function del() {
  const f = S.sel && find(S.sel); if (!f) return;
  S.sel = null;
  change((p) => { if (f.track === 'music') p.music = null; else p[f.track] = p[f.track].filter((c) => c.id !== f.clip.id); });
}
export function duplicate() {
  const f = S.sel && find(S.sel); if (!f || f.track === 'music') return;
  const c = { ...structuredClone(f.clip), id: uid(), start: f.clip.end, end: f.clip.end * 2 - f.clip.start };
  S.sel = c.id; change((p) => { p[f.track].push(c); });
}
on((k) => {
  if (k === 'time') tick(); else if (k === 'edit' && dragging) {
    const el = $('#timeline .clip.on'), c = find(dragging.id)?.clip;
    if (el && c) { el.style.left = c.start * dragging.k + 'px'; el.style.width = Math.max(4, (c.end - c.start) * dragging.k - 1) + 'px'; }
  } else if (['all', 'edit', 'select', 'media'].includes(k)) {
    const had = document.activeElement?.closest('.clip'); render();
    if (had && S.sel) $('#timeline .clip.on')?.focus({ preventScroll: true });
  }
});
addEventListener('resize', () => render());

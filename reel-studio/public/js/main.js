import { S, on, emit, api, open, openNew, change, undo, redo, canUndo, canRedo, flush, unsaved, select, find } from './store.js';
import { FONTS, duration, uid, W, H } from './model.js';
import { TEMPLATES, fromTemplate } from './templates.js';
import { forgetHeights, graphicHeight } from './graphics.js';
import { THEMES, activeAt } from './model.js';
import { h, $, button, act, toast, time, dialog, closeDialog } from './ui.js';
import { play, pause, seek, redraw } from './player.js';
import { split, del, duplicate } from './timeline.js';
import { exportDialog, cover } from './export.js';
import { sheet } from './panels.js';
import { openRecorder } from './record.js';
import { poll } from './store.js';
import { lookDialog } from './look.js';

function header() {
  $('#top').replaceChildren(...[
    h('input', { value: S.p.name, 'aria-label': 'Reel name', oninput: (e) => change((p) => { p.name = e.target.value; }, { key: 'name', kind: 'edit' }) }),
    button('My reels', act(library), 'quiet'), !onPhone && button('Use on phone', act(phoneDialog), 'quiet wide'), button('Theme', lookDialog, 'quiet wide'), h('span', { class: 'saved', id: 'saved' }), h('span', { class: 'grow' }),
    button('Undo', undo, 'quiet', { id: 'undo', disabled: !canUndo() }), button('Redo', redo, 'quiet wide', { id: 'redo', disabled: !canRedo() }),
    button('Export', exportDialog, 'main')].filter(Boolean));
}
const onPhone = location.protocol === 'https:';
async function phoneDialog() {
  const st = await api('phone', { method: 'POST' });
  const qr = h('div', { class: 'qr' }); qr.innerHTML = st.qr;
  dialog(h('h2', {}, 'Use Reel Studio on your phone'), qr,
    h('ol', {}, h('li', {}, 'Put your phone on the same Wi-Fi as this computer.'), h('li', {}, 'Scan the code with your phone camera.'),
      h('li', {}, 'Your phone will warn that the connection is not private, because the page comes from your own computer. On iPhone choose Show Details, then visit this website. On Android choose Advanced, then Proceed.')),
    h('p', {}, 'Keep this computer awake while you use your phone. Only share this code with people you trust: it opens all your reels.'),
    st.urls.length > 1 && h('details', {}, h('summary', {}, "Doesn't open?"), h('p', {}, 'Allow Node.js through your firewall if asked, or type one of these addresses instead:'), st.urls.slice(1).map((u) => h('p', { class: 'addr' }, u))),
    h('div', { class: 'row' }, button('Turn off phone access', act(async () => { await api('phone', { method: 'DELETE' }); closeDialog(); toast('Phone access is off. Phones need to scan a new code.'); }), 'quiet danger'), button('Done', closeDialog, 'main')));
}
async function library() {
  await flush();
  const all = await api('projects');
  dialog(h('h2', {}, 'My reels'), h('div', { class: 'list' }, all.map((p) => h('button', { type: 'button', onclick: act(async () => { const full = await api('projects/' + p.id); closeDialog(); await open(full); }) }, p.name || 'Untitled reel', h('small', {}, new Date(p.updated).toLocaleDateString())))),
    h('div', { class: 'row' }, button('Delete this reel', act(async () => {
      if (!confirm(`Delete "${S.p.name}"? This can't be undone.`)) return;
      const id = S.p.id, next = all.find((p) => p.id !== id), full = next ? await api('projects/' + next.id) : fromTemplate('waiting');
      closeDialog(); if (next) await open(full); else await openNew(full); await api('projects/' + id, { method: 'DELETE' });
    }), 'quiet danger'), button('Make a copy', act(async () => { const c = structuredClone(S.p); c.id = uid(); c.name += ' copy'; closeDialog(); await openNew(c); })), button('Theme', lookDialog, 'phone'), button('Close', closeDialog)));
}
function transport() {
  $('#transport').replaceChildren(button(S.p.avatar ? 'Record voice' : 'Record', () => openRecorder(), 'rec', { title: S.p.avatar ? 'Record your voice with the script on screen' : 'Film yourself with the script and visuals on screen' }), button('Start', () => seek(0), 'quiet wide'), button(S.playing ? 'Pause' : 'Play', () => (S.playing ? pause() : play()), 'main', { style: { minWidth: '76px' }, title: 'Space' }), h('output', { id: 'clock' }),
    button('Guides', () => { S.guides = !S.guides; transport(); redraw(); }, '', { 'aria-pressed': String(S.guides), title: "Shade the areas Instagram's own buttons and text can cover" }), button('Save cover', act(cover), 'quiet wide', { title: 'Save this frame as a PNG' }));
  clock();
}
const clock = () => { const c = $('#clock'); if (c) c.textContent = `${time(S.t)} / ${time(duration(S.p))}`; };

on((k) => {
  if (k === 'open') { header(); transport(); }
  if (k === 'all') transport();
  if (k === 'all' || k === 'edit') { $('#undo').disabled = !canUndo(); $('#redo').disabled = !canRedo(); const n = $('#top input'); if (n !== document.activeElement) n.value = S.p.name; }
  if (k === 'playing') transport();
  if (k === 'time') clock();
  if (k === 'clash') toast('This reel was changed on your other device, so the newer version is open. Undo brings yours back.');
  if (k === 'synced') toast('Updated from your other device.');
  const s = $('#saved'); if (s) { if (k === 'saving') s.textContent = 'Saving…'; if (k === 'saved') s.textContent = 'Saved'; if (k === 'unsaved') s.textContent = 'Not saved. Is Reel Studio still running?'; s.classList.toggle('alert', k === 'unsaved' || (k !== 'saved' && s.classList.contains('alert'))); }
});

// Click a graphic or clip in the preview to select it; drag graphics and subtitles up or down.
const view = $('#view');
view.addEventListener('pointerdown', (e) => {
  const box = view.getBoundingClientRect(), y = (e.clientY - box.top) / box.height * H, st = S.p.captions.style, t = S.t;
  const g = activeAt(S.p.graphics, t).findLast((x) => Math.abs(y - x.y) < graphicHeight(x, THEMES[S.p.theme]) * x.scale / 2);
  const cap = !g && Math.abs(y - st.y) < st.size * 1.2 && S.p.captions.words.some((w) => Math.abs(w.s - t) < 2);
  const under = activeAt(S.p.broll, t).at(-1) || activeAt(S.p.main, t).at(-1);
  if (cap) S.openTab('subtitles'); else select(g?.id || under?.id || null);
  if (!g && !cap) return;
  const y0 = g ? g.y : st.y, key = 'move' + uid();
  const move = (ev) => {
    const d = (ev.clientY - e.clientY) / box.height * H; if (Math.abs(d) < 8) return;
    const v = Math.round(Math.min(1700, Math.max(250, y0 + d)) / 10) * 10;
    change((p) => { if (g) { const x = find(g.id)?.clip; if (x) x.y = v; } else p.captions.style.y = v; }, { key, kind: 'edit' });
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); emit('all'); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
});

addEventListener('keydown', (e) => {
  if ($('#dialog').open) return;
  const typing = e.target.matches('input:not([type=range],[type=checkbox]),textarea,select'), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (typing) return;
  const go = (fn) => { e.preventDefault(); fn(); };
  if (mod && k === 'z') return go(e.shiftKey ? redo : undo);
  if (mod && k === 'y') return go(redo);
  if (mod && k === 'd') return go(duplicate);
  if (mod || e.altKey) return;
  if (k === ' ' && !e.target.matches('button,input')) go(() => (S.playing ? pause() : play()));
  else if (k === 's') go(split);
  else if (k === 'delete' || k === 'backspace') go(del);
  else if ((k === 'arrowleft' || k === 'arrowright') && !e.target.matches('input')) go(() => seek(S.t + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)));
});
addEventListener('beforeunload', (e) => { if (unsaved()) { flush(); e.preventDefault(); } });
// A file dropped outside a drop zone would otherwise replace the page.
for (const ev of ['dragover', 'drop']) addEventListener(ev, (e) => e.preventDefault());

setInterval(() => poll().catch(() => {}), 4000);
$('#close-sheet').onclick = () => sheet(null);

try {
  // Canvas text needs its fonts loaded before the first measurement.
  await Promise.all([...Object.entries(FONTS).map(([f, w]) => `${w} 40px "${f}"`), '800 40px Montserrat', ...[500, 600, 700].map((w) => `${w} 40px Inter`)].map((f) => document.fonts.load(f)));
  forgetHeights();
  for (const m of await api('media')) S.media.set(m.id, m);
  const all = await api('projects'), last = all.find((p) => p.id === localStorage.getItem('reel-last')) || all[0];
  if (last) await open(await api('projects/' + last.id)); else await openNew(fromTemplate(TEMPLATES[0].id));
} catch (e) { console.error(e); toast(e.message, true); }

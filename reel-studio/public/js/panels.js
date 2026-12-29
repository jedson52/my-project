// Left-hand tool panels and the right-hand settings for whatever is selected.
import { S, on, change, setAvatar, select, find, api, openNew, emit } from './store.js';
import { THEMES, FONTS, CAPTION_PRESETS, captionStyle, LAYOUTS, MOTIONS, TRANSITIONS, newBroll, newMain, newGraphic, newProject, duration, tighten, clamp, W, H } from './model.js';
import { chunk, useWords, retext, spread, toSrt, fromSrt } from './words.js';
import { GRAPHICS, graphicHeight, drawGraphic, place } from './graphics.js';
import { TEMPLATES, fromTemplate } from './templates.js';
import { check, suggest } from './advice.js';
import { drawFrame } from './compositor.js';
import { seek } from './player.js';
import { PRESETS, HAIR, BEARDS, TOPS, GLASSES, newAvatar, drawAvatar } from './avatar.js';
import { listen } from './speech.js';
import { openRecorder, addTake } from './record.js';
import { h, $, button, act, toast, text, area, number, color, range, pick, toggle, time } from './ui.js';

export const heightOf = (g) => graphicHeight(g, THEMES[S.p.theme]);
const TABS = {
  formats: ['Formats', 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z'], media: ['Media', 'M4 5h16v14H4zM10 9l5 3-5 3z'],
  avatar: ['Avatar', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'],
  graphics: ['Infographics', 'M5 20V11M12 20V4M19 20v-6'], subtitles: ['Subtitles', 'M4 5h16v14H4zM7 15h6M15 15h2M7 11h3M12 11h5'],
  ideas: ['Suggestions', 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3 11v1h6v-1a6 6 0 0 0-3-11z'], check: ['Reel check', 'M4 12l5 5L20 6'],
};
const icon = (d, size = 22, color = 'currentColor') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`; return s;
};
// On phones the panels are sheets that slide over the timeline; `sheet` says which one is open.
export const sheet = (name) => { if (name) document.body.dataset.sheet = name; else delete document.body.dataset.sheet; dispatchEvent(new Event('resize')); };
S.openTab = (id) => { if (S.tab !== id) { S.tab = id; tabs(); panel(); } sheet('panel'); };
S.openSettings = () => sheet('settings');

function tabs() {
  const n = check(S.p, S.media, heightOf).filter((c) => !c.ok).length;
  $('#tabs').replaceChildren(...Object.entries(TABS).map(([id, [name, d]]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(S.tab === id), onclick: () => (S.tab === id && document.body.dataset.sheet === 'panel' ? sheet(null) : S.openTab(id)) }, icon(d), name, id === 'check' && n > 0 && h('span', { class: 'count' }, n))));
}

/* ---------- media ---------- */
let uploading = 0;
export async function upload(files) {
  const out = [];
  for (const f of files) {
    uploading++; renderIf('media');
    try {
      const m = await api('media?name=' + encodeURIComponent(f.name), { method: 'POST', raw: f });
      S.media.set(m.id, m); out.push(m);
    } catch (e) { toast(e.message, true); } finally { uploading--; }
    emit('media');
  }
  return out;
}
function dropZone(label, accept, done) {
  const input = h('input', { type: 'file', accept, multiple: true, onchange: act(async () => { const f = [...input.files]; input.value = ''; done(await upload(f)); }) });
  const el = h('label', { class: 'drop', ondragover: (e) => { e.preventDefault(); el.classList.add('over'); }, ondragleave: () => el.classList.remove('over'), ondrop: act(async (e) => { e.preventDefault(); el.classList.remove('over'); done(await upload([...e.dataTransfer.files])); }) }, input, label);
  return el;
}
const mainEnd = () => Math.max(0, ...S.p.main.map((c) => c.end));
function addMain(m) {
  const start = mainEnd(), c = newMain({ mediaId: m.id, start, end: start + (m.kind === 'image' ? 4 : m.duration) });
  change((p) => { p.main.push(c); }); select(c.id);
}
function addBroll(m) {
  const sel = S.sel && find(S.sel);
  const target = sel?.track === 'broll' && !sel.clip.mediaId ? sel.clip : S.p.broll.find((b) => !b.mediaId && S.t >= b.start && S.t < b.end);
  if (target) {
    change((p) => { const b = p.broll.find((x) => x.id === target.id); b.mediaId = m.id; if (m.kind === 'video') b.end = Math.min(b.end, b.start + m.duration); });
    return select(target.id);
  }
  const c = newBroll({ mediaId: m.id, start: S.t, end: S.t + (m.kind === 'image' ? 3 : Math.min(3, m.duration)) });
  change((p) => { p.broll.push(c); }); select(c.id);
}
const usedBy = (id) => [...S.p.main, ...S.p.broll].some((c) => c.mediaId === id) || S.p.music?.mediaId === id;
function mediaPanel() {
  const all = [...S.media.values()].sort((a, b) => b.added - a.added);
  return [h('h2', {}, 'Media'), h('p', {}, 'Record yourself or add your talking clip as footage, then lay b-roll over it.'),
    h('div', { class: 'row' }, button('Record yourself', () => openRecorder(false), 'main'), button('Record voice only', () => { if (!S.p.avatar) setAvatar(newAvatar()); openRecorder(true); })),
    dropZone(uploading ? 'Converting your file…' : 'Drop videos, photos or music here, or click to choose', 'video/*,image/*,audio/*', () => {}),
    h('div', { class: 'cards' }, all.map((m) => h('div', { class: 'media' },
      h('div', { class: 'pic', style: m.thumb ? { backgroundImage: `url(/media/${m.thumb})` } : {} }, m.thumb ? '' : 'Audio'),
      h('div', {}, h('b', { title: m.name }, m.name), h('small', {}, m.kind === 'image' ? 'Photo' : time(m.duration) + (m.audio ? '' : ', no sound'))),
      h('div', { class: 'row' }, button('Footage', () => addMain(m), '', { title: 'Add to the end of the main footage' }),
        m.kind !== 'audio' && button('B-roll', () => addBroll(m), '', { title: 'Fill the selected slot, or add at the playhead' }),
        m.audio && button('Music', () => { change((p) => { p.music = { mediaId: m.id, volume: 0.2, duck: true, in: 0 }; }); select('music'); }),
        button('Delete', act(async () => {
          if (usedBy(m.id)) throw new Error('This file is used in the current reel. Remove it from the timeline first.');
          if (!confirm(`Delete ${m.name} from your library? Other reels that use it will lose it.`)) return;
          await api('media/' + m.id, { method: 'DELETE' }); S.media.delete(m.id); emit('media');
        }), 'quiet danger')))))];
}

/* ---------- formats ---------- */
function thumb(p, t) { const c = h('canvas', { width: 270, height: 480 }), x = c.getContext('2d'); x.scale(0.25, 0.25); drawFrame(x, p, t, () => null, { exporting: true }); return c; }
function formatsPanel() {
  return [h('h2', {}, 'Formats'), h('p', {}, 'Each one opens as a new reel with a script, graphics and b-roll slots. Swap in your own numbers.'),
    h('div', { class: 'cards duo' }, TEMPLATES.map((t) => h('button', { type: 'button', class: 'card pick', onclick: act(async () => { await openNew(fromTemplate(t.id)); sheet(null); }) }, thumb(fromTemplate(t.id), 1.2), t.name, h('small', {}, t.about))),
      h('button', { type: 'button', class: 'card pick', onclick: act(async () => { await openNew(newProject()); S.openTab('media'); }) }, thumb(newProject(), 0), 'Blank', h('small', {}, 'Start from your own footage.')))];
}

/* ---------- avatar ---------- */
let hearing = '';
async function voiceFile([f]) {
  if (!f || hearing) return;
  if (S.p.main.length && !confirm('Use this recording in place of the footage already in this reel?')) return;
  if (!S.p.avatar) setAvatar(newAvatar());
  hearing = 'Preparing your voice…'; renderIf('avatar');
  try { await addTake(f, (m) => { hearing = m; renderIf('avatar'); }, 'split'); sheet(null); } finally { hearing = ''; renderIf('avatar'); }
}
function face(look) { const c = h('canvas', { width: 260, height: 250 }), x = c.getContext('2d'); x.scale(0.36, 0.36); x.translate(-179, -210); drawAvatar(x, look, THEMES[S.p.theme], 1, { open: 0, shape: 0, hiss: 0, stress: 0 }); return c; }
function avatarPanel() {
  const a = S.p.avatar, is = (id) => a && Object.entries(newAvatar(id)).every(([k, v]) => a[k] === v);
  // Typing in a colour keeps the panel still; other choices redraw it.
  const set = (k, kind) => (v) => setAvatar({ ...S.p.avatar, [k]: v }, { key: 'avatar' + k, kind });
  const input = h('input', { type: 'file', accept: 'audio/*,.m4a,.mp3,.wav,.aac', onchange: act(async () => { const f = [...input.files]; input.value = ''; await voiceFile(f); }) });
  const drop = h('label', { class: 'drop', ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: act(async (e) => { e.preventDefault(); drop.classList.remove('over'); await voiceFile([...e.dataTransfer.files]); }) }, input, hearing || 'Or drop in a voice memo');
  return [h('h2', {}, 'Avatar'), h('p', {}, 'A drawn presenter that speaks with your recorded voice, so you never have to be on camera.'),
    h('div', { class: 'row' }, button('Record your voice', () => { if (!S.p.avatar) setAvatar(newAvatar()); openRecorder(true); }, 'main', { disabled: !!hearing })), drop,
    h('h3', {}, 'Character'),
    h('div', { class: 'cards duo' }, Object.entries(PRESETS).map(([id, p]) => h('button', { type: 'button', class: 'card pick', 'aria-pressed': String(!!is(id)), onclick: () => setAvatar(newAvatar(id)) }, face(p), p.name))),
    a && h('h3', {}, 'Make it your own'),
    a && h('div', { class: 'two' }, pick('Hair', a.hair, set('hair'), HAIR), color('Hair color', a.hairColor, set('hairColor', 'edit')), pick('Beard', a.beard, set('beard'), BEARDS), color('Skin', a.skin, set('skin', 'edit')),
      pick('Outfit', a.top, set('top'), TOPS), color('Outfit color', a.topColor, set('topColor', 'edit')), pick('Glasses', a.glasses, set('glasses'), GLASSES)),
    a && h('p', {}, 'New reels start with this character.'), a && button('Turn off avatar', () => setAvatar(null), 'quiet danger')];
}

/* ---------- infographics ---------- */
function graphicsPanel() {
  const th = THEMES[S.p.theme];
  return [h('h2', {}, 'Infographics'), h('p', {}, 'Adds at the playhead. Edit the numbers on the right.'),
    h('div', { class: 'cards' }, Object.entries(GRAPHICS).map(([type, G]) => {
      const g = newGraphic(type, structuredClone(G.defaults), { start: 0, end: 99, animation: 'none' }), hh = graphicHeight(g, th), c = h('canvas', { width: 540, height: Math.round((hh + 60) / 2) }), x = c.getContext('2d');
      x.fillStyle = th.bg[1]; x.fillRect(0, 0, 540, c.height); x.scale(0.5, 0.5); drawGraphic(x, th, { ...g, y: hh / 2 + 30 }, 50);
      return h('button', { type: 'button', class: 'card pick', onclick: () => {
        const n = newGraphic(type, structuredClone(G.defaults), { start: S.t, end: S.t + (type === 'text' ? 2.5 : 4) });
        change((p) => { p.graphics.push(S.p.stage ? place(n, th, S.p.stage, !!S.p.avatar) : n); }); select(n.id); seek(n.start + 1.9); S.openSettings();
      } }, c, G.name, h('small', {}, G.hint));
    }))];
}

/* ---------- subtitles ---------- */
const style = (k, v, kind = 'edit') => change((p) => { p.captions.style[k] = v; }, { key: 'style' + k, kind });
let busy = '';
async function transcribe() {
  const clips = S.p.main.filter((c) => S.media.get(c.mediaId)?.audio);
  if (!clips.length) throw new Error('Record yourself or add footage with sound first.');
  const id = S.p.id; let words;
  try { words = await listen(clips, (msg) => { busy = msg; renderIf('subtitles'); }); } finally { busy = ''; renderIf('subtitles'); }
  if (S.p.id !== id) return;
  if (!words.length) throw new Error('No speech was found in this clip.');
  const { project, matched } = useWords(S.p, words);
  change(() => project); if (S.sel && !find(S.sel)) select(null);
  toast(`Added ${S.p.captions.words.length} words${matched ? ' and lined your visuals up with your voice' : ''}. Check names and numbers before you post.`);
}
function subtitlesPanel() {
  const words = S.p.captions.words, st = S.p.captions.style, chunks = chunk(words, st.maxWords);
  const script = h('textarea', { placeholder: 'Paste your script', 'aria-label': 'Script' }); script.value = words.map((w) => w.w).join(' ');
  const srt = h('input', { type: 'file', accept: '.srt,.vtt', hidden: true, onchange: act(async () => { const w = fromSrt(await srt.files[0].text()); if (!w.length) throw new Error('No subtitles found in that file.'); change((p) => { p.captions.words = w; }); }) });
  return [h('h2', {}, 'Subtitles'), h('p', {}, busy || 'Listens to your footage on this computer. English only. The first use downloads a 103 MB speech model.'),
    h('div', { class: 'row' }, button('Transcribe footage', act(transcribe), 'main', { disabled: !!busy }),
      button('Cut pauses', () => {
        const r = tighten(S.p, { hasAudio: (c) => S.media.get(c.mediaId)?.audio });
        if (!r.cuts) return toast(words.length ? 'No long pauses found in your footage.' : 'Transcribe your footage first.');
        S.sel = null; change(() => r.project); toast(`Cut ${r.cuts} ${r.cuts === 1 ? 'pause' : 'pauses'}, ${r.removed.toFixed(1)} seconds shorter.`);
      }, '', { title: 'Removes silences longer than about half a second' })),
    h('h3', {}, 'Style'),
    h('div', { class: 'cards duo' }, Object.entries(CAPTION_PRESETS).map(([id, pr]) => {
      const p = { ...newProject(), theme: S.p.theme, progress: false, disclaimer: { on: false }, captions: { style: { ...captionStyle(id), y: 120, size: Math.min(110, pr.size * 1.35) }, words: spread(id === 'oneword' ? '$500' : 'save $500 now', 0, 3) } };
      const c = h('canvas', { width: 270, height: 60 }), x = c.getContext('2d'); x.scale(0.25, 0.25); drawFrame(x, p, 0.9, () => null, { exporting: true });
      return h('button', { type: 'button', class: 'card pick', 'aria-pressed': String(st.preset === id), onclick: () => change((q) => { q.captions.style = { ...captionStyle(id), y: q.captions.style.y }; }) }, c, pr.name);
    })),
    h('h3', {}, 'Customize'),
    h('div', { class: 'two' }, pick('Font', st.font, (v) => style('font', v), Object.fromEntries(Object.keys(FONTS).map((f) => [f, f]))),
      pick('Current word', st.mode, (v) => style('mode', v), { color: 'Change color', box: 'Color box', scale: 'Grow', none: 'No effect' })),
    range('Size', st.size, (v) => style('size', v), 36, 200), range('Height on screen', st.y, (v) => style('y', v), 250, 1700, 10, (v) => Math.round(v / H * 100) + '%'),
    range('Words at a time', st.maxWords, (v) => style('maxWords', v), 1, 10),
    h('div', { class: 'two' }, color('Text', st.color, (v) => style('color', v)), color('Highlight', st.highlight, (v) => style('highlight', v)),
      color('Outline', st.outlineColor, (v) => style('outlineColor', v)), pick('Entrance', st.animation, (v) => style('animation', v), { pop: 'Pop', rise: 'Rise', none: 'None' })),
    range('Outline width', st.outline, (v) => style('outline', v), 0, 24),
    toggle('All caps', st.upper, (v) => style('upper', v)), toggle('Color money and percentages', st.numbers, (v) => style('numbers', v)), toggle('Keep punctuation', st.punctuation, (v) => style('punctuation', v)), toggle('Shadow', st.shadow, (v) => style('shadow', v)),
    toggle('Background box', st.box, (v) => style('box', v, 'all')),
    st.box && h('div', { class: 'two' }, color('Box color', st.boxColor, (v) => style('boxColor', v)), range('Box opacity', st.boxOpacity, (v) => style('boxOpacity', v), 0.1, 1, 0.05, (v) => Math.round(v * 100) + '%')),
    h('h3', {}, 'Words'), !words.length && h('p', {}, 'Nothing here yet. Transcribe your footage or paste a script below.'),
    h('div', { id: 'lines' }, chunks.map((c) => h('div', { class: 'line', 'data-s': c.start, 'data-e': c.end }, button(time(c.start), () => seek(c.start), '', { title: 'Go to this line' }),
      h('input', { value: c.words.map((w) => w.w).join(' '), 'aria-label': `Subtitle at ${time(c.start)}`, onfocus: () => { if (S.t < c.start || S.t >= c.end) seek(c.start + 0.01); }, onchange: (e) => change((p) => { p.captions.words = retext(p.captions.words, c.from, c.words.length, e.target.value); }) })))),
    words.length > 0 && h('h3', {}, 'Always highlight'), words.length > 0 && h('div', { class: 'words' }, words.map((w, i) => button(w.w, () => change((p) => { p.captions.words[i].em = !p.captions.words[i].em; }), '', { 'aria-pressed': String(!!w.em) }))),
    h('h3', {}, 'Script and files'), script,
    h('div', { class: 'row', style: { marginTop: '8px' } }, button('Spread script over reel', () => {
      const n = script.value.split(/\s+/).filter(Boolean).length; if (!n) return toast('Paste a script first.');
      const has = S.p.main.length + S.p.graphics.length + S.p.broll.length; change((p) => { p.captions.words = []; p.captions.words = spread(script.value, 0, has ? duration(p) : n / 2.6); });
    }), button('Import SRT', () => srt.click()), button('Export SRT', () => { const u = URL.createObjectURL(new Blob([toSrt(words, st.maxWords)])); const a = h('a', { href: u, download: 'subtitles.srt' }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }, '', { disabled: !words.length }), srt)];
}

/* ---------- ideas and check ---------- */
const stock = (q) => h('span', {}, 'Find free clips: ', h('a', { href: `https://www.pexels.com/search/videos/${encodeURIComponent(q)}/?orientation=portrait`, target: '_blank', rel: 'noreferrer' }, 'Pexels'), ' or ', h('a', { href: `https://pixabay.com/videos/search/${encodeURIComponent(q)}/`, target: '_blank', rel: 'noreferrer' }, 'Pixabay'));
function ideasPanel() {
  const list = suggest(S.p);
  return [h('h2', {}, 'Suggestions'), h('p', {}, S.p.captions.words.length ? 'Based on your subtitles and where the screen sits still.' : 'Add subtitles first. Suggestions come from what you say.'),
    list.length ? h('div', { class: 'cards' }, list.map((s) => h('div', { class: 'card' }, `${time(s.start)}  ${s.kind === 'broll' ? 'B-roll: ' + s.cue : GRAPHICS[s.type].name}`, h('small', {}, s.why), s.kind === 'broll' && h('small', {}, stock(s.cue)),
      h('div', { class: 'row', style: { margin: '10px 0 0' } }, button('Add', () => {
        const c = s.kind === 'broll' ? newBroll({ cue: s.cue, start: s.start, end: s.end, transition: 'slide' }) : place(newGraphic(s.type, { ...GRAPHICS[s.type].defaults, ...s.props }, { start: s.start, end: s.end }), THEMES[S.p.theme], S.p.stage, !!S.p.avatar);
        change((p) => { p[s.kind === 'broll' ? 'broll' : 'graphics'].push(c); }); select(c.id); seek(s.start + 0.6); sheet(null);
      }), button('Show', () => seek(s.start), 'quiet'))))) : S.p.captions.words.length ? h('p', {}, 'Nothing to add right now.') : null];
}
function checkPanel() {
  const list = check(S.p, S.media, heightOf);
  return [h('h2', {}, 'Reel check'), h('p', {}, "Editing habits that help people keep watching. It can't predict views."),
    ...list.toSorted((a, b) => a.ok - b.ok).map((c) => h('div', { class: 'check' }, icon(c.ok ? 'M4 12l5 5L20 6' : 'M12 4v10M12 19v.5', 18, c.ok ? 'var(--accent)' : 'var(--warn)'), h('b', {}, c.title), !c.ok && h('p', {}, c.tip), !c.ok && c.at != null && button(`Go to ${time(c.at)}`, () => seek(c.at + 0.01))))];
}

export const STAGES = { front: 'Low, in front of you', split: 'Split screen, above you', middle: 'Middle of the screen' };
const PANELS = { formats: formatsPanel, media: mediaPanel, avatar: avatarPanel, graphics: graphicsPanel, subtitles: subtitlesPanel, ideas: ideasPanel, check: checkPanel };
let shown = null;
function panel() {
  if (!S.p) return;
  const el = $('#panel'), top = shown === S.tab ? el.scrollTop : 0;
  el.replaceChildren(...PANELS[S.tab]().flat().filter(Boolean)); el.scrollTop = top; shown = S.tab;
}
const renderIf = (id) => { if (S.tab === id) panel(); };

/* ---------- inspector ---------- */
function inspector() {
  if (!S.p) return;
  const f = S.sel && find(S.sel), el = $('#inspector');
  if (!f) return el.replaceChildren(...reelSettings().filter(Boolean));
  const { track, clip: c } = f, m = S.media.get(c.mediaId);
  const set = (k, kind = 'edit') => (v) => change(() => { const x = find(S.sel)?.clip; if (x) x[k] = v; }, { key: k + S.sel, kind });
  const prop = (k) => (v) => change(() => { const x = find(S.sel)?.clip; if (x) x.props[k] = v; }, { key: k + S.sel, kind: 'edit' });
  const pct = (v) => Math.round(v * 100) + '%';
  const timing = () => h('div', { class: 'two' }, number('Starts (s)', +c.start.toFixed(2), (v) => change(() => { const x = find(c.id)?.clip; if (x) { const len = x.end - x.start; x.start = Math.max(0, v); x.end = x.start + len; } }, { key: 'st' + c.id, kind: 'edit' }), { min: 0, step: 0.1 }),
    number('Lasts (s)', +(c.end - c.start).toFixed(2), (v) => change(() => { const x = find(c.id)?.clip; if (x) x.end = x.start + clamp(v, 0.2, m && m.kind !== 'image' ? (m.duration - (x.in || 0)) / (x.speed || 1) : 600); }, { key: 'ln' + c.id, kind: 'edit' }), { min: 0.2, step: 0.1 }));
  const framing = () => [range('Zoom', c.zoom, set('zoom'), 1, 3, 0.05, (v) => v.toFixed(2) + 'x'), range('Focus left to right', c.x, set('x'), -1, 1, 0.05, pct), range('Focus up and down', c.y, set('y'), -1, 1, 0.05, pct)];
  let kids;
  if (track === 'graphics') {
    const G = GRAPHICS[c.type];
    kids = [h('h2', {}, G.name), h('p', {}, G.hint), ...G.fields.map(([k, name, type, a, b, step]) => {
      const v = c.props[k];
      if (type === 'textarea') return area(name, v, prop(k));
      if (type === 'number') return number(name, v, prop(k));
      if (type === 'range') return range(name, v, prop(k), a, b, step || 1);
      if (type === 'select') return pick(name, v, prop(k), a);
      return text(name, v, prop(k));
    }), h('h3', {}, 'Placement'), timing(), range('Height on screen', c.y, set('y'), 250, 1700, 10, (v) => Math.round(v / H * 100) + '%'), range('Size', c.scale, set('scale'), 0.4, 1.15, 0.05, pct),
      pick('Entrance', c.animation, set('animation'), { rise: 'Rise', pop: 'Pop', fade: 'Fade', none: 'None' }), toggle('Card behind it', c.card, set('card'))];
  } else if (track === 'broll') {
    const q = c.cue || m?.name || 'money';
    kids = [h('h2', {}, 'B-roll'), h('p', {}, m ? m.name : 'This slot needs a clip or photo.'),
      dropZone(m ? 'Replace clip' : 'Drop a clip or photo', 'video/*,image/*', ([n]) => { if (!n || n.kind === 'audio') return; change(() => { const x = find(c.id)?.clip; if (!x) return; x.mediaId = n.id; x.in = 0; if (n.kind === 'video') x.end = Math.min(x.end, x.start + n.duration / x.speed); }); }),
      text('What to show', c.cue, set('cue')), h('p', {}, stock(q)),
      pick('Layout', c.layout, set('layout'), LAYOUTS), pick('Movement', c.motion, set('motion'), MOTIONS), pick('Entrance', c.transition, set('transition'), TRANSITIONS), timing(),
      m?.kind === 'video' && range('Start clip at', c.in, set('in'), 0, Math.max(0, +(m.duration - (c.end - c.start) * c.speed).toFixed(2)), 0.05, (v) => v.toFixed(1) + 's'),
      m?.kind === 'video' && range('Speed', c.speed, (v) => change(() => { const x = find(c.id)?.clip; if (x) { x.speed = v; x.end = Math.min(x.end, x.start + (m.duration - x.in) / v); } }, { key: 'sp' + c.id, kind: 'edit' }), 0.5, 3, 0.25, (v) => v + 'x'),
      range('Darken', c.dim, set('dim'), 0, 0.8, 0.05, pct), ...framing()];
  } else if (track === 'main') {
    kids = [h('h2', {}, m?.kind === 'audio' ? 'Voice' : 'Footage'), h('p', {}, m?.name || 'This file is missing from your library.'), m?.audio && range('Volume', c.volume, set('volume'), 0, 2, 0.05, pct), timing(), ...framing(), h('p', {}, 'Split at a key phrase, then zoom one side to about 1.15x for a punch-in.')];
  } else {
    kids = [h('h2', {}, 'Music'), h('p', {}, `${m?.name || 'Missing file'}. Loops to fit and fades out. Use music you have the rights to, or add a trending sound in Instagram after you upload.`), range('Volume', c.volume, set('volume'), 0, 1, 0.02, pct), m && range('Start track at', c.in || 0, set('in'), 0, Math.floor(m.duration), 0.5, (v) => v + 's'), toggle('Lower under your voice', c.duck, set('duck'))];
  }
  el.replaceChildren(...kids.flat().filter(Boolean));
}
function reelSettings() {
  const p = S.p, top = (k) => (v) => change((q) => { q[k] = v; }, { key: k, kind: 'edit' });
  return [h('h2', {}, 'Reel settings'), h('p', {}, 'Select anything on the timeline to edit it here.'),
    h('div', { class: 'cards duo' }, Object.entries(THEMES).map(([id, t]) => {
      const c = h('canvas', { width: 220, height: 90 }), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 220, 90); g.addColorStop(0, t.bg[0]); g.addColorStop(1, t.bg[1]);
      x.fillStyle = g; x.fillRect(0, 0, 220, 90); x.fillStyle = t.card; x.beginPath(); x.roundRect(24, 18, 172, 54, 8); x.fill(); x.fillStyle = t.accent; x.fillRect(38, 34, 60, 22); x.fillStyle = t.ink; x.fillRect(106, 34, 30, 22); x.fillStyle = t.muted; x.fillRect(144, 34, 38, 22);
      return h('button', { type: 'button', class: 'card pick', 'aria-pressed': String(p.theme === id), onclick: () => change((q) => {
        // Follow the new accent unless the highlight was changed by hand.
        if (Object.values(THEMES).some((o) => o.accent === q.captions.style.highlight)) q.captions.style.highlight = id === 'paper' ? '#4be3a0' : t.accent;
        q.theme = id;
      }) }, c, t.name);
    })),
    p.main.length > 0 && pick('Where visuals go', p.stage || 'middle', (v) => change((q) => { q.stage = v; q.graphics = q.graphics.map((g) => place(g, THEMES[q.theme], v, !!q.avatar)); }), STAGES),
    h('h3', {}, 'On every frame'), text('Your handle', p.handle, top('handle'), { placeholder: '@yourname' }), toggle('Progress bar', p.progress, top('progress')),
    toggle('Disclaimer', p.disclaimer.on, (v) => change((q) => { q.disclaimer.on = v; }, { kind: 'edit' })), text('Disclaimer text', p.disclaimer.text, (v) => change((q) => { q.disclaimer.text = v; }, { key: 'disc', kind: 'edit' }))];
}

let lastS = -1;
on((k) => {
  if (k === 'all' || k === 'media') { tabs(); panel(); inspector(); }
  if (k === 'edit') { tabs(); if (S.tab === 'check' || S.tab === 'ideas') panel(); }
  if (k === 'select') { inspector(); if (S.tab === 'graphics' || S.tab === 'media') return; }
  if (k === 'time' && S.tab === 'subtitles' && Math.abs(S.t - lastS) > 0.03) { lastS = S.t; for (const l of document.querySelectorAll('#lines .line')) l.classList.toggle('now', S.t >= +l.dataset.s && S.t < +l.dataset.e); }
});

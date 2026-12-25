// Project data and pure operations on it. No DOM here: tests import this file directly.
export const W = 1080, H = 1920, FPS = 30;
// Fractions of the frame Meta advises keeping clear of text on Reels (profile bar, caption, buttons).
export const SAFE = { top: 0.14, bottom: 0.35, side: 0.06 };

export const uid = () => Math.random().toString(36).slice(2, 10);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'];
const LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
export const THEMES = {
  midnight: { name: 'Midnight', bg: ['#0d1118', '#172236'], card: '#151a24', ink: '#ffffff', muted: '#a3adbd', line: '#2c3546', accent: '#4be3a0', onAccent: '#06251a', series: DARK },
  ledger: { name: 'Ledger', bg: ['#0c2a21', '#0f1f1a'], card: '#12211b', ink: '#fbf6e6', muted: '#a9bab0', line: '#2b4238', accent: '#f0c75e', onAccent: '#2b2000', series: DARK },
  ticker: { name: 'Ticker', bg: ['#0a0a0a', '#1b1714'], card: '#191919', ink: '#ffffff', muted: '#adadad', line: '#343434', accent: '#ff9b3d', onAccent: '#2a1300', series: DARK },
  paper: { name: 'Paper', bg: ['#f3efe4', '#e3ddcd'], card: '#ffffff', ink: '#171a18', muted: '#5f6661', line: '#dcdcd6', accent: '#0b7a53', onAccent: '#ffffff', series: LIGHT },
};

export const FONTS = {
  Montserrat: 900, Poppins: 800, Inter: 800, Anton: 400, 'Bebas Neue': 400,
};

const CAPTION_BASE = {
  font: 'Montserrat', size: 76, color: '#ffffff', highlight: '#4be3a0', mode: 'color', outline: 10, outlineColor: '#000000',
  shadow: true, box: false, boxColor: '#000000', boxOpacity: 0.7, upper: true, y: 1105, maxWords: 4, animation: 'pop',
  numbers: true, punctuation: false,
};
export const CAPTION_PRESETS = {
  highlight: { name: 'Highlight', ...CAPTION_BASE },
  marker: { name: 'Marker', ...CAPTION_BASE, mode: 'box', highlight: '#4be3a0', outline: 8 },
  oneword: { name: 'One word', ...CAPTION_BASE, font: 'Anton', size: 150, maxWords: 1, mode: 'none', outline: 12 },
  boxed: { name: 'Boxed', ...CAPTION_BASE, font: 'Inter', size: 58, upper: false, outline: 0, shadow: false, box: true, boxOpacity: 0.85, maxWords: 6, animation: 'none', punctuation: true },
  clean: { name: 'Clean', ...CAPTION_BASE, font: 'Poppins', size: 62, upper: false, outline: 0, mode: 'none', maxWords: 6, animation: 'rise', punctuation: true },
  ticker: { name: 'Headline', ...CAPTION_BASE, font: 'Bebas Neue', size: 112, highlight: '#ff9b3d', maxWords: 4, outline: 8 },
};
export function captionStyle(preset) {
  const { name, ...style } = CAPTION_PRESETS[preset];
  return { ...style, preset };
}

export const LAYOUTS = { full: 'Full screen', top: 'Top half', bottom: 'Bottom half', card: 'Floating card', pip: 'Full, speaker in corner' };
export const MOTIONS = { in: 'Slow zoom in', out: 'Slow zoom out', left: 'Pan left', right: 'Pan right', none: 'Still' };
export const TRANSITIONS = { cut: 'Hard cut', fade: 'Fade', slide: 'Slide', zoom: 'Zoom', wipe: 'Wipe' };

export function newProject(name = 'Untitled reel') {
  return {
    id: uid(), name, theme: 'midnight', main: [], broll: [], graphics: [],
    captions: { words: [], style: captionStyle('highlight') }, music: null,
    handle: '', disclaimer: { on: true, text: 'Education only, not financial advice.' }, progress: true,
  };
}
export const newBroll = (o) => ({ id: uid(), mediaId: null, cue: '', in: 0, speed: 1, layout: 'full', motion: 'in', transition: 'cut', dim: 0.15, zoom: 1, x: 0, y: 0, ...o });
export const newMain = (o) => ({ id: uid(), in: 0, zoom: 1, x: 0, y: 0, volume: 1, ...o });
export const newGraphic = (type, props, o) => ({ id: uid(), type, props, y: 660, scale: 1, card: type !== 'text', animation: type === 'text' ? 'pop' : 'rise', ...o });

export function duration(p) {
  const ends = [...p.main, ...p.broll, ...p.graphics].map((c) => c.end);
  const last = p.captions.words.at(-1);
  if (last) ends.push(last.e + 0.2);
  return ends.length ? Math.max(1, ...ends) : 5;
}

export const activeAt = (clips, t) => clips.filter((c) => t >= c.start && t < c.end);

/** Split a clip at t. Returns [left, right], or null when t is not comfortably inside it. */
export function splitClip(c, t) {
  if (t < c.start + 0.1 || t > c.end - 0.1) return null;
  const right = { ...structuredClone(c), id: uid(), start: t };
  if ('in' in c) right.in = c.in + (t - c.start) * (c.speed || 1);
  return [{ ...c, end: t }, right];
}

/**
 * Cut the pauses between spoken words out of the talking footage and pull everything
 * after each cut earlier, so captions, graphics and b-roll stay lined up with the voice.
 */
export function tighten(project, { gap = 0.45, pad = 0.12, hasAudio = () => true } = {}) {
  const words = [...project.captions.words].sort((a, b) => a.s - b.s);
  if (!words.length) return { project, removed: 0, cuts: 0 };
  const speech = [];
  for (const w of words) {
    const last = speech.at(-1);
    if (last && w.s - last[1] <= gap) last[1] = Math.max(last[1], w.e);
    else speech.push([w.s, w.e]);
  }
  const keep = speech.map(([a, b]) => [a - pad, b + pad]);
  const cuts = [];
  for (const c of project.main) {
    if (!hasAudio(c)) continue;
    // Footage with no transcribed words is left alone: we can't tell a pause from a missing transcript.
    if (!speech.some(([a, b]) => b > c.start && a < c.end)) continue;
    let at = c.start;
    for (const [a, b] of keep) {
      if (b <= c.start || a >= c.end) continue;
      if (a - at > 0.05) cuts.push([at, a]);
      at = Math.max(at, b);
    }
    if (c.end - at > 0.05) cuts.push([at, c.end]);
  }
  cuts.sort((a, b) => a[0] - b[0]);
  const shift = (t) => cuts.reduce((acc, [a, b]) => acc - clamp(t - a, 0, b - a), t);
  const move = (c) => ({ ...c, start: shift(c.start), end: shift(c.end) });
  const main = [];
  for (const c of project.main) {
    let at = c.start;
    const push = (a, b) => {
      if (b - a > 0.05) main.push({ ...c, id: a === c.start ? c.id : uid(), start: shift(a), end: shift(b), in: c.in + (a - c.start) });
    };
    for (const [a, b] of cuts) {
      if (b <= c.start || a >= c.end) continue;
      push(at, a); at = b;
    }
    push(at, c.end);
  }
  const out = {
    ...project, main,
    broll: project.broll.map(move).filter((c) => c.end - c.start > 0.15),
    graphics: project.graphics.map(move).filter((c) => c.end - c.start > 0.15),
    captions: { ...project.captions, words: words.map((w) => ({ ...w, s: shift(w.s), e: shift(w.e) })) },
  };
  return { project: out, removed: cuts.reduce((n, [a, b]) => n + b - a, 0), cuts: cuts.length };
}

/** Month-by-month balance with contributions at the end of each month. Returns one value per year, 0..years. */
export function compound({ start = 0, monthly = 0, rate = 0, years = 10, delay = 0 }) {
  const r = rate / 100 / 12, out = [];
  let bal = delay > 0 ? 0 : start;
  out.push(bal);
  for (let m = 1; m <= years * 12; m++) {
    if (m > delay * 12) bal = bal * (1 + r) + monthly;
    if (delay > 0 && m === delay * 12) bal = start;
    if (m % 12 === 0) out.push(bal);
  }
  return out;
}

/** "Rent: 1,200" lines to [{label, value}]. */
export function parseItems(text = '') {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.*?)[:|]\s*[^\d.-]*(-?[\d,]*\.?\d+).*$/);
    return m ? { label: m[1].trim(), value: +m[2].replace(/,/g, '') } : { label: l, value: 0 };
  });
}
export const parseRows = (text = '') => text.split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((r) => r[0]);

export function fmt(v, { prefix = '', suffix = '', decimals = 0, compact = false } = {}) {
  const neg = v < 0 ? '-' : '';
  v = Math.abs(v);
  if (compact && v >= 999500) return `${neg}${prefix}${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}M${suffix}`;
  if (compact && v >= 10000) return `${neg}${prefix}${Math.round(v / 1e3)}K${suffix}`;
  return neg + prefix + v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
}

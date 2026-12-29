// Draws one frame of a project. Preview and export both call drawFrame, so they always match.
import { W, H, THEMES, FONTS, SAFE, clamp, duration, activeAt } from './model.js';
import { chunk, isFigure } from './words.js';
import { avatarFrame, mouthAt, voices } from './avatar.js';
import { drawGraphic, roundRect, ease, back } from './graphics.js';

const FULL = [0, 0, W, H];
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function background(ctx, th, t) {
  const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, th.bg[0]); g.addColorStop(1, th.bg[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.strokeStyle = th.ink; ctx.globalAlpha = 0.05; ctx.lineWidth = 2; ctx.beginPath();
  const step = 120, off = (t * 18) % step;
  for (let x = -step + off; x < W + step; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = -step + off; y < H + step; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke(); ctx.restore();
}

/** Cover-fit an image or video into rect, with extra zoom and a focus offset of -1..1. */
function cover(ctx, src, [x, y, w, h], zoom = 1, fx = 0, fy = 0, radius = 0) {
  const iw = src.videoWidth || src.naturalWidth || src.width, ih = src.videoHeight || src.naturalHeight || src.height;
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih) * zoom, dw = iw * s, dh = ih * s;
  ctx.save(); roundRect(ctx, x, y, w, h, radius); ctx.clip();
  ctx.drawImage(src, x + (w - dw) / 2 * (1 + clamp(fx, -1, 1)), y + (h - dh) / 2 * (1 + clamp(fy, -1, 1)), dw, dh);
  ctx.restore();
}

function slot(ctx, th, clip, rect, radius) {
  const [x, y, w, h] = rect;
  ctx.save(); roundRect(ctx, x, y, w, h, radius); ctx.clip();
  ctx.fillStyle = th.card; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = th.muted; ctx.lineWidth = 4; ctx.setLineDash([22, 16]);
  roundRect(ctx, x + 40, y + 40, w - 80, h - 80, 24); ctx.stroke();
  // Label sits low in full-screen slots so a graphic over the middle doesn't hide it.
  const ty = h > 1200 ? y + 1400 : y + h / 2;
  ctx.fillStyle = th.ink; ctx.textAlign = 'center'; ctx.font = '700 42px Inter, sans-serif'; ctx.fillText('B-roll goes here', x + w / 2, ty);
  ctx.fillStyle = th.muted; ctx.font = '500 34px Inter, sans-serif'; ctx.fillText(clip.cue || 'Add a clip or photo', x + w / 2, ty + 54, w - 120);
  ctx.restore();
}

function brollRect(layout) {
  if (layout === 'top') return [0, 0, W, H / 2];
  if (layout === 'bottom') return [0, H / 2, W, H / 2];
  if (layout === 'card') return [65, 300, W - 130, 700];
  return FULL;
}

function drawBroll(ctx, th, clip, t, src, k, exporting) {
  const rect = brollRect(clip.layout), len = clip.end - clip.start, p = clamp((t - clip.start) / len);
  const radius = clip.layout === 'card' ? 36 : 0;
  let zoom = clip.zoom, fx = clip.x, fy = clip.y;
  if (clip.motion === 'in') zoom *= 1 + 0.12 * p;
  if (clip.motion === 'out') zoom *= 1.12 - 0.12 * p;
  if (clip.motion === 'left' || clip.motion === 'right') { zoom *= 1.18; fx = clamp(fx + (clip.motion === 'left' ? 1 : -1) * (p * 1.4 - 0.7), -1, 1); }
  ctx.save();
  const [x, y, w, h] = rect;
  if (clip.transition === 'fade') ctx.globalAlpha = k;
  if (clip.transition === 'slide') ctx.translate((1 - k) * W, 0);
  if (clip.transition === 'zoom') { ctx.globalAlpha = clamp(k * 1.6); const s = 1.35 - 0.35 * k; ctx.translate(x + w / 2, y + h / 2); ctx.scale(s, s); ctx.translate(-x - w / 2, -y - h / 2); }
  if (clip.transition === 'wipe') { ctx.beginPath(); ctx.rect(x, y, w * k, h); ctx.clip(); }
  if (src) {
    cover(ctx, src, rect, zoom, fx, fy, radius);
    if (clip.dim) { ctx.fillStyle = `rgba(0,0,0,${clip.dim})`; roundRect(ctx, ...rect, radius); ctx.fill(); }
  } else if (!clip.mediaId && !exporting) slot(ctx, th, clip, rect, radius);
  ctx.restore();
}

const SPLIT = 960;
/** 0..1: how far the speaker has moved aside for a card. Stays put between cards that touch. */
function beside(p, t, drawn) {
  // Headlines sit over a filmed speaker, but would hide a drawn face, so those count too.
  const cards = p.graphics.filter((g) => g.card || drawn);
  return Math.max(0, ...activeAt(cards, t).map((g) => Math.min(
    cards.some((o) => o !== g && Math.abs(o.end - g.start) < 0.05) ? 1 : ease((t - g.start) / TR),
    cards.some((o) => o !== g && Math.abs(o.start - g.end) < 0.05) ? 1 : ease((g.end - t) / TR))));
}
const TR = 0.3;
let cache = { words: null, max: 0, chunks: [] };
function chunksOf(words, max) {
  if (cache.words !== words || cache.max !== max || cache.n !== words.length) cache = { words, max, n: words.length, chunks: chunk(words, max) };
  return cache.chunks;
}
export const forgetChunks = () => { cache = {}; };

export function captionBox(ctx, st, c) {
  const clean = (w) => { const s = st.punctuation ? w : w.replace(/[.,;:]+$/, ''); return st.upper ? s.toUpperCase() : s; };
  const setSize = (s) => { ctx.font = `${FONTS[st.font] || 800} ${s}px "${st.font}", sans-serif`; };
  let size = st.size, lines, space;
  const max = W * (1 - SAFE.side * 2) - (st.box ? 56 : 0) - st.outline;
  for (;;) {
    setSize(size); space = ctx.measureText(' ').width + size * 0.06; lines = [[]];
    let x = 0, widest = 0;
    for (const w of c.words) {
      const text = clean(w.w), width = ctx.measureText(text).width;
      if (x && x + width > max) { lines.push([]); x = 0; }
      lines.at(-1).push({ w, text, x, width }); x += width; widest = Math.max(widest, x); x += space;
    }
    if ((lines.length <= 2 && widest <= max) || size < 30) break;
    size *= 0.92;
  }
  return { size, lines, lh: size * 1.2, space };
}

function captions(ctx, p, t) {
  const st = p.captions.style, c = chunksOf(p.captions.words, st.maxWords).find((x) => t >= x.start && t < x.end);
  if (!c) return;
  const { size, lines, lh } = captionBox(ctx, st, c), h = lines.length * lh, a = t - c.start;
  // The current word stays lit until the next one begins.
  const now = c.words.findLast((w) => t >= w.s) || c.words[0];
  ctx.save(); ctx.translate(W / 2, st.y);
  if (st.animation === 'pop') { const s = 0.82 + 0.18 * back(a / 0.18); ctx.scale(s, s); }
  if (st.animation === 'rise') { ctx.globalAlpha = clamp(a / 0.15); ctx.translate(0, (1 - ease(a / 0.25)) * 36); }
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const width = (l) => l.at(-1).x + l.at(-1).width;
  if (st.box) {
    const w = Math.max(...lines.map(width)) + 56;
    ctx.save(); ctx.globalAlpha *= st.boxOpacity; ctx.fillStyle = st.boxColor; roundRect(ctx, -w / 2, -h / 2 - 16, w, h + 32, 20); ctx.fill(); ctx.restore();
  }
  lines.forEach((l, i) => {
    const y = -h / 2 + lh * (i + 0.5) + size * 0.04, x0 = -width(l) / 2;
    for (const { w, text, x, width: ww } of l) {
      const on = w === now && c.words.length > 1, hot = w.em || (st.numbers && isFigure(w.w));
      ctx.save();
      if (st.mode === 'scale' && on) { ctx.translate(x0 + x + ww / 2, y); ctx.scale(1.14, 1.14); ctx.translate(-(x0 + x + ww / 2), -y); }
      if (st.mode === 'box' && on) { ctx.fillStyle = st.highlight; roundRect(ctx, x0 + x - 14, y - size * 0.6, ww + 28, size * 1.12, 14); ctx.fill(); }
      else if (st.outline) {
        if (st.shadow) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6; }
        ctx.strokeStyle = st.outlineColor; ctx.lineWidth = st.outline * 2; ctx.strokeText(text, x0 + x, y); ctx.shadowColor = 'transparent';
      } else if (st.shadow) { ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 4; }
      const lit = hot || (on && (st.mode === 'color' || st.mode === 'scale'));
      ctx.fillStyle = st.mode === 'box' && on ? ink(st.highlight) : lit ? st.highlight : st.color;
      ctx.fillText(text, x0 + x, y);
      ctx.restore();
    }
  });
  ctx.restore();
}
/** Black or white, whichever reads better on hex. */
export function ink(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#0a0a0a' : '#ffffff';
}

/**
 * source(clip) returns the drawable for a clip at the current time, or null.
 * exporting hides editor-only drawing such as empty b-roll slots.
 */
export function drawFrame(ctx, p, t, source, { exporting = false, guides = false } = {}) {
  const th = THEMES[p.theme] || THEMES.midnight, total = duration(p);
  ctx.save(); ctx.textBaseline = 'alphabetic';
  background(ctx, th, t);

  const main = activeAt(p.main, t).at(-1);
  let src = main && source(main);
  // The avatar speaks for voice-only recordings, and waits quietly where there is no footage at all.
  if (!src && p.avatar && (!main || voices.has(main.mediaId))) src = avatarFrame(p.avatar, th, t, main && mouthAt(voices.get(main.mediaId), main.in + t - main.start));
  const drawn = !!src?.drawn;
  // An empty slot must never hide or move the speaker.
  const slots = activeAt(p.broll, t), broll = slots.filter((c) => c.mediaId || (!exporting && !src)).at(-1);
  // Clips that touch hand over directly: the earlier one stays underneath while the next one enters.
  const before = broll && p.broll.find((c) => c !== broll && Math.abs(c.end - broll.start) < 0.05);
  const after = broll && p.broll.some((c) => c !== broll && Math.abs(c.start - broll.end) < 0.05);
  let k = 0;
  if (broll) {
    const cut = broll.transition === 'cut';
    k = cut ? 1 : ease((t - broll.start) / TR);
    if (!cut && !after) k = Math.min(k, ease((broll.end - t) / TR));
  }
  let rect = FULL;
  if ((p.stage === 'split' || drawn) && src && !broll) rect = lerp(FULL, [0, SPLIT, W, H - SPLIT], beside(p, t, drawn));
  if (broll?.layout === 'top') rect = lerp(FULL, [0, H / 2, W, H / 2], k);
  if (broll?.layout === 'bottom') rect = lerp(FULL, [0, 0, W, H / 2], k);
  // In a half-height frame, show the top of the shot, where the recorder asks for your face.
  const lean = rect[3] < H ? -0.95 * (H - rect[3]) / (H / 2) : 0;
  const drawMain = (r, radius) => src && cover(ctx, src, r, main?.zoom, main?.x, clamp((main?.y || 0) + lean, -1, 1), radius);
  drawMain(rect, 0);
  if (broll) {
    if (before && k < 1 && t - broll.start < TR) drawBroll(ctx, th, before, before.end, source(before), 1, exporting);
    drawBroll(ctx, th, broll, t, source(broll), k, exporting);
    if (broll.layout === 'pip' && src) drawMain([65, 780, 300, 380], 32);
  }

  if (!exporting && src && !broll && slots.length) {
    ctx.font = '600 30px Inter, sans-serif'; ctx.textAlign = 'left';
    const text = `Add b-roll: ${slots.at(-1).cue || 'any clip'}`, w = ctx.measureText(text).width + 48;
    ctx.fillStyle = 'rgba(0,0,0,.7)'; roundRect(ctx, 65, 150, w, 64, 32); ctx.fill(); ctx.fillStyle = '#ffb454'; ctx.fillText(text, 89, 192);
  }
  for (const g of activeAt(p.graphics, t)) drawGraphic(ctx, th, g, t);
  captions(ctx, p, t);

  ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 10;
  const plain = !src && !broll; // on the bare background use theme ink; over footage white is safest
  ctx.fillStyle = plain ? th.muted : '#ffffff';
  if (plain) ctx.shadowColor = 'transparent';
  if (p.handle) { ctx.font = '700 32px Inter, sans-serif'; ctx.fillText('@' + p.handle.replace(/^@/, ''), W / 2, H * SAFE.top + 4); }
  if (p.disclaimer.on && p.disclaimer.text) { ctx.font = '500 26px Inter, sans-serif'; ctx.fillText(p.disclaimer.text, W / 2, H * (1 - SAFE.bottom), W * 0.86); }
  ctx.shadowColor = 'transparent';
  if (p.progress) { ctx.fillStyle = th.accent; ctx.fillRect(0, 0, W * clamp(t / total), 12); }

  if (guides) {
    ctx.fillStyle = 'rgba(255,80,80,.16)';
    const top = H * SAFE.top, bot = H * (1 - SAFE.bottom), s = W * SAFE.side;
    ctx.fillRect(0, 0, W, top); ctx.fillRect(0, bot, W, H - bot); ctx.fillRect(0, top, s, bot - top); ctx.fillRect(W - s, top, s, bot - top);
    ctx.strokeStyle = 'rgba(255,120,120,.9)'; ctx.lineWidth = 3; ctx.setLineDash([14, 10]); ctx.strokeRect(s, top, W - s * 2, bot - top);
  }
  ctx.restore();
}

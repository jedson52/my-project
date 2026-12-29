// The animated presenter: an original drawn character that stands in for a face when a reel only has a voice.
// It is a pure function of time and mouth data, so preview and export draw exactly the same thing.
import { W, H, clamp } from './model.js';

export const HAIR = { quiff: 'Quiff', crop: 'Short crop', curls: 'Curls', bob: 'Bob', long: 'Long', bun: 'Bun', none: 'Shaved' };
export const BEARDS = { none: 'None', stubble: 'Stubble', full: 'Full beard' };
export const TOPS = { hoodie: 'Hoodie', blazer: 'Blazer', tee: 'T-shirt' };
export const GLASSES = { none: 'None', round: 'Round', square: 'Square' };
export const PRESETS = {
  sol: { name: 'Sol', skin: '#c98a5e', hair: 'curls', hairColor: '#2b1d18', beard: 'none', top: 'hoodie', topColor: '#1f7a5c', glasses: 'round' },
  remy: { name: 'Remy', skin: '#f0c3a0', hair: 'quiff', hairColor: '#6b3f22', beard: 'stubble', top: 'blazer', topColor: '#26344f', glasses: 'none' },
  noor: { name: 'Noor', skin: '#a86f48', hair: 'long', hairColor: '#1d1614', beard: 'none', top: 'blazer', topColor: '#7a3148', glasses: 'none' },
  kit: { name: 'Kit', skin: '#7a4a30', hair: 'crop', hairColor: '#17110f', beard: 'full', top: 'tee', topColor: '#d7dbe2', glasses: 'square' },
};
export const newAvatar = (id = 'sol') => { const { name, ...look } = PRESETS[id]; return { ...look }; };

/** Mouth data by media id, for voice-only recordings. An empty list means it is still loading. */
export const voices = new Map();
const FPS = 30, STILL = { open: 0, shape: 0, hiss: 0, stress: 0 };
/** Mouth position at `at` seconds into a recording, blended between frames. */
export function mouthAt(frames, at) {
  // The mouth leads the sound slightly, as real lips do.
  const x = (at + 0.03) * FPS - 0.5, n = (frames?.length || 0) / 4;
  if (!n || x < 0 || x > n - 1) return STILL;
  const i = Math.floor(x), k = x - i, j = Math.min(n - 1, i + 1), v = (o) => (frames[i * 4 + o] * (1 - k) + frames[j * 4 + o] * k) / 100;
  return { open: v(0), shape: v(1), hiss: v(2), stress: v(3) };
}

const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
/** Slow wandering between -1 and 1 that never visibly repeats. */
function drift(t, every, seed) { const i = Math.floor(t / every), k = smooth((t / every - i) * 2.2); return (hash(i + seed) * (1 - k) + hash(i + 1 + seed) * k) * 2 - 1; }
function blink(t) {
  const every = 3.1, i = Math.floor(t / every), a = t - i * every - 0.5 - hash(i) * 2;
  const one = (x) => (x < 0 || x > 0.2 ? 0 : x < 0.07 ? x / 0.07 : 1 - (x - 0.07) / 0.13);
  return Math.max(one(a), hash(i + 50) > 0.8 ? one(a - 0.28) : 0);
}

/** Mix a hex colour towards black (k < 0) or white (k > 0). */
export function shade(hex, k) {
  const to = k < 0 ? 0 : 255, a = Math.abs(k);
  return '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - a) + to * a).toString(16).padStart(2, '0')).join('');
}
const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

const X = W / 2, Y = 545; // middle of the face

function path(ctx, fill, draw) { ctx.beginPath(); draw(ctx); ctx.fillStyle = fill; ctx.fill(); }
function oval(ctx, fill, x, y, rx, ry, rot = 0) { path(ctx, fill, (c) => c.ellipse(x, y, rx, ry, rot, 0, 7)); }
function line(ctx, color, width, draw) { ctx.beginPath(); draw(ctx); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(); }
function vertical(ctx, y0, y1, ...stops) { const g = ctx.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; }

function backdrop(ctx, th) {
  ctx.fillStyle = vertical(ctx, 0, H, th.bg[1], th.bg[0]); ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(X, 560, 60, X, 560, 780);
  g.addColorStop(0, alpha(th.accent, 0.34)); g.addColorStop(0.55, alpha(th.accent, 0.1)); g.addColorStop(1, alpha(th.accent, 0));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

const faceShape = (c) => {
  c.moveTo(X - 178, Y - 70);
  c.bezierCurveTo(X - 182, Y - 250, X + 182, Y - 250, X + 178, Y - 70);
  c.bezierCurveTo(X + 180, Y + 60, X + 150, Y + 140, X + 78, Y + 196);
  c.bezierCurveTo(X + 34, Y + 226, X - 34, Y + 226, X - 78, Y + 196);
  c.bezierCurveTo(X - 150, Y + 140, X - 180, Y + 60, X - 178, Y - 70);
};

function hairBack(ctx, a) {
  const dark = shade(a.hairColor, -0.28);
  if (a.hair === 'long') path(ctx, dark, (c) => {
    c.moveTo(X - 200, Y - 90); c.bezierCurveTo(X - 230, Y - 330, X + 230, Y - 330, X + 200, Y - 90);
    c.bezierCurveTo(X + 250, Y + 120, X + 236, Y + 330, X + 262, Y + 440); c.bezierCurveTo(X + 160, Y + 490, X - 160, Y + 490, X - 262, Y + 440);
    c.bezierCurveTo(X - 236, Y + 330, X - 250, Y + 120, X - 200, Y - 90);
  });
  if (a.hair === 'bob') path(ctx, dark, (c) => {
    c.moveTo(X - 200, Y - 90); c.bezierCurveTo(X - 230, Y - 330, X + 230, Y - 330, X + 200, Y - 90);
    c.bezierCurveTo(X + 244, Y + 60, X + 240, Y + 150, X + 214, Y + 206); c.bezierCurveTo(X + 120, Y + 240, X - 120, Y + 240, X - 214, Y + 206);
    c.bezierCurveTo(X - 240, Y + 150, X - 244, Y + 60, X - 200, Y - 90);
  });
  if (a.hair === 'bun') { oval(ctx, dark, X, Y - 262, 92, 84); oval(ctx, a.hairColor, X - 6, Y - 270, 80, 70); }
  if (a.hair === 'curls') for (let i = 0; i < 9; i++) { const r = Math.PI * (1.02 + (i / 8) * 0.96); oval(ctx, dark, X + Math.cos(r) * 190, Y - 80 + Math.sin(r) * 160, 62, 62); }
}
function hairFront(ctx, a, dx) {
  const base = a.hairColor, lit = shade(base, 0.16), x = X + dx;
  const cap = (low, dip) => (c) => {
    c.moveTo(X - 190, Y + low); c.bezierCurveTo(X - 216, Y - 304, X + 216, Y - 304, X + 190, Y + low);
    c.bezierCurveTo(X + 172, Y - 60, x + 158, Y - 112, x + 118, Y - 128); c.bezierCurveTo(x + 40, Y - 128 - dip, x - 40, Y - 128 - dip, x - 118, Y - 128);
    c.bezierCurveTo(x - 158, Y - 112, X - 172, Y - 60, X - 190, Y + low);
  };
  if (a.hair === 'crop') { path(ctx, base, cap(-34, 18)); line(ctx, alpha(lit, 0.6), 10, (c) => c.arc(X, Y - 50, 158, Math.PI * 1.25, Math.PI * 1.5)); }
  if (a.hair === 'quiff') {
    path(ctx, base, cap(-24, 8));
    path(ctx, base, (c) => {
      c.moveTo(X - 178, Y - 110); c.bezierCurveTo(X - 214, Y - 240, X - 120, Y - 306, X + 10, Y - 292); c.bezierCurveTo(X + 150, Y - 316, X + 238, Y - 220, X + 180, Y - 104);
      c.bezierCurveTo(x + 130, Y - 160, x + 20, Y - 150, x - 60, Y - 132); c.bezierCurveTo(x - 110, Y - 120, X - 150, Y - 120, X - 178, Y - 110);
    });
    for (const [o, w] of [[0, 11], [46, 8], [-52, 8]]) line(ctx, alpha(lit, 0.75), w, (c) => { c.moveTo(X - 96 + o, Y - 176); c.bezierCurveTo(X - 40 + o, Y - 250, X + 50 + o, Y - 262, X + 104 + o * 0.6, Y - 226); });
  }
  if (a.hair === 'curls') {
    path(ctx, base, cap(-30, 0));
    for (let i = 0; i < 9; i++) { const r = Math.PI * (1.06 + (i / 8) * 0.88); oval(ctx, base, X + Math.cos(r) * 164, Y - 92 + Math.sin(r) * 128, 56, 56); }
    for (let i = 0; i < 6; i++) oval(ctx, base, x - 124 + i * 50, Y - 138 - (i % 2) * 12, 40, 36);
    for (let i = 0; i < 7; i++) { const r = Math.PI * (1.12 + (i / 6) * 0.7); line(ctx, alpha(lit, 0.7), 8, (c) => c.arc(X + Math.cos(r) * 150, Y - 104 + Math.sin(r) * 112, 25, Math.PI * 0.95, Math.PI * 1.75)); }
  }
  if (a.hair === 'bob' || a.hair === 'long') {
    path(ctx, base, (c) => {
      c.moveTo(X - 204, Y + 70); c.bezierCurveTo(X - 246, Y - 352, X + 246, Y - 352, X + 204, Y + 70);
      c.bezierCurveTo(X + 186, Y - 20, x + 172, Y - 90, x + 96, Y - 142); c.bezierCurveTo(x + 60, Y - 166, x - 10, Y - 178, x - 48, Y - 186);
      c.bezierCurveTo(x - 90, Y - 120, X - 178, Y - 80, X - 204, Y + 70);
    });
    for (const o of [0, 34]) line(ctx, alpha(lit, 0.65), 9, (c) => { c.moveTo(X + 10 + o, Y - 222 + o * 0.2); c.bezierCurveTo(X + 90 + o, Y - 210, X + 150 + o * 0.6, Y - 150, X + 172 + o * 0.3, Y - 60); });
  }
  if (a.hair === 'bun') { path(ctx, base, cap(-20, 30)); for (const o of [-70, 0, 70]) line(ctx, alpha(lit, 0.55), 8, (c) => { c.moveTo(X + o, Y - 160); c.quadraticCurveTo(X + o * 0.7, Y - 200, X + o * 0.35, Y - 226); }); }
  if (a.hair === 'none') { ctx.save(); ctx.beginPath(); faceShape(ctx); ctx.clip(); ctx.globalAlpha = 0.22; path(ctx, base, cap(-60, 10)); ctx.restore(); }
}

function body(ctx, a, th, lift) {
  const c0 = a.topColor, dark = shade(c0, -0.3), y = 850 + lift;
  const torso = (c) => {
    c.moveTo(X - 120, y - 40); c.bezierCurveTo(X - 230, y + 10, X - 370, y + 20, X - 420, y + 150); c.bezierCurveTo(X - 480, y + 420, X - 500, y + 760, X - 510, H + 40);
    c.lineTo(X + 510, H + 40); c.bezierCurveTo(X + 500, y + 760, X + 480, y + 420, X + 420, y + 150); c.bezierCurveTo(X + 370, y + 20, X + 230, y + 10, X + 120, y - 40); c.closePath();
  };
  path(ctx, vertical(ctx, y, H, shade(c0, 0.1), c0, dark), torso);
  for (const s of [-1, 1]) line(ctx, alpha(dark, 0.75), 9, (c) => { c.moveTo(X + s * 322, y + 330); c.bezierCurveTo(X + s * 330, y + 560, X + s * 338, y + 800, X + s * 340, H + 20); });
  const skin = vertical(ctx, y - 160, y + 90, shade(a.skin, -0.26), shade(a.skin, -0.08));
  const neck = (drop) => path(ctx, skin, (c) => { c.moveTo(X - 88, y - 190); c.lineTo(X + 88, y - 190); c.bezierCurveTo(X + 88, y - 70, X + 100, y - 40, X + 142, y - 22); c.quadraticCurveTo(X, y + drop, X - 142, y - 22); c.bezierCurveTo(X - 100, y - 40, X - 88, y - 70, X - 88, y - 190); });
  if (a.top === 'hoodie') {
    path(ctx, dark, (c) => { c.moveTo(X - 196, y - 6); c.bezierCurveTo(X - 214, y - 128, X + 214, y - 128, X + 196, y - 6); c.closePath(); });
    neck(110);
    path(ctx, shade(c0, 0.16), (c) => { c.moveTo(X - 150, y - 66); c.bezierCurveTo(X - 120, y + 40, X - 50, y + 96, X, y + 128); c.bezierCurveTo(X + 50, y + 96, X + 120, y + 40, X + 150, y - 66); c.bezierCurveTo(X + 226, y - 40, X + 232, y + 20, X + 200, y + 66); c.bezierCurveTo(X + 130, y + 140, X + 50, y + 172, X, y + 186); c.bezierCurveTo(X - 50, y + 172, X - 130, y + 140, X - 200, y + 66); c.bezierCurveTo(X - 232, y + 20, X - 226, y - 40, X - 150, y - 66); });
    for (const s of [-1, 1]) { line(ctx, '#f4f1ea', 10, (c) => { c.moveTo(X + s * 54, y + 136); c.quadraticCurveTo(X + s * 70, y + 230, X + s * 58, y + 318); }); line(ctx, th.accent, 14, (c) => { c.moveTo(X + s * 58, y + 318); c.lineTo(X + s * 57, y + 346); }); }
    path(ctx, alpha(dark, 0.6), (c) => { c.moveTo(X - 200, y + 620); c.lineTo(X + 200, y + 620); c.lineTo(X + 270, y + 860); c.lineTo(X - 270, y + 860); c.closePath(); });
  } else if (a.top === 'blazer') {
    path(ctx, '#f6f3ec', (c) => { c.moveTo(X - 150, y - 36); c.lineTo(X, y + 470); c.lineTo(X + 150, y - 36); c.closePath(); });
    neck(150);
    for (const s of [-1, 1]) {
      path(ctx, '#ffffff', (c) => { c.moveTo(X + s * 138, y - 44); c.lineTo(X + s * 166, y + 20); c.lineTo(X + s * 76, y + 118); c.lineTo(X + s * 34, y + 52); c.quadraticCurveTo(X + s * 110, y + 16, X + s * 138, y - 44); });
      path(ctx, shade(c0, 0.17), (c) => { c.moveTo(X + s * 150, y - 40); c.lineTo(X + s * 252, y + 130); c.lineTo(X + s * 196, y + 168); c.lineTo(X + s * 226, y + 204); c.lineTo(X + s * 2, y + 520); c.closePath(); });
    }
    for (const dy of [590, 720]) oval(ctx, dark, X + 26, y + dy, 13, 13);
    path(ctx, th.accent, (c) => { c.moveTo(X + 214, y + 300); c.lineTo(X + 306, y + 288); c.lineTo(X + 296, y + 334); c.lineTo(X + 262, y + 304); c.lineTo(X + 226, y + 338); c.closePath(); });
  } else {
    neck(96);
    line(ctx, shade(c0, -0.14), 24, (c) => { c.moveTo(X - 146, y - 28); c.quadraticCurveTo(X, y + 116, X + 146, y - 28); });
  }
  // The head's shadow on the neck.
  ctx.save(); ctx.globalAlpha = 0.2; oval(ctx, shade(a.skin, -0.7), X, y - 92, 92, 44); ctx.restore();
}

function eyes(ctx, a, m, t, dx, dy) {
  const shut = Math.max(blink(t), 0), look = [drift(t, 1.9, 7) * 7, drift(t, 2.6, 31) * 3], raise = m.stress * 15 + Math.max(0, drift(t, 2.3, 90)) * 7;
  for (const s of [-1, 1]) {
    const x = X + s * 80 + dx, y = Y - 8 + dy, h = 35 * (1 - shut);
    if (h > 4) {
      ctx.save(); ctx.beginPath(); ctx.ellipse(x, y, 38, h, 0, 0, 7); ctx.clip();
      ctx.fillStyle = '#fffdf8'; ctx.fillRect(x - 40, y - 40, 80, 80);
      oval(ctx, '#3a2418', x + look[0], y + look[1], 23, 25); oval(ctx, '#120b08', x + look[0], y + look[1], 13, 14); oval(ctx, '#ffffff', x + look[0] + 8, y + look[1] - 9, 7, 7);
      ctx.fillStyle = 'rgba(40,20,10,.16)'; ctx.fillRect(x - 40, y - h, 80, 11);
      ctx.restore();
    }
    line(ctx, '#21130d', 8, (c) => c.ellipse(x, y + (1 - h / 35) * 10, 39, Math.max(3, h), 0, Math.PI * 1.06, Math.PI * 1.94));
    if (h <= 4) line(ctx, '#21130d', 8, (c) => { c.moveTo(x - 36, y + 8); c.quadraticCurveTo(x, y + 20, x + 36, y + 8); });
    line(ctx, shade(a.hair === 'none' ? '#2b1d18' : a.hairColor, -0.2), 15, (c) => { c.moveTo(x - s * 40, y - 60 - raise * 0.8); c.quadraticCurveTo(x + s * 6, y - 82 - raise, x + s * 46, y - 62 - raise * 0.6); });
    if (a.glasses !== 'none') {
      ctx.save(); ctx.beginPath(); if (a.glasses === 'round') ctx.ellipse(x, y + 4, 62, 60, 0, 0, 7); else ctx.roundRect(x - 64, y - 48, 128, 102, 24);
      ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill(); ctx.strokeStyle = '#1b1b1f'; ctx.lineWidth = 10; ctx.stroke(); ctx.restore();
      line(ctx, 'rgba(255,255,255,.35)', 6, (c) => { c.moveTo(x - 34, y - 22); c.lineTo(x - 16, y - 38); });
      line(ctx, '#1b1b1f', 10, (c) => { c.moveTo(x + s * 62, y - 6); c.lineTo(X + s * 176, y - 14); });
    }
  }
  if (a.glasses !== 'none') line(ctx, '#1b1b1f', 10, (c) => { c.moveTo(X + dx - 20, Y + dy - 8); c.quadraticCurveTo(X + dx, Y + dy - 20, X + dx + 20, Y + dy - 8); });
}

function mouth(ctx, a, m, dx, dy) {
  const x = X + dx, y = Y + 122 + dy, open = clamp(m.open * 1.1), wide = Math.max(0, m.shape), round = Math.max(0, -m.shape) * Math.min(1, open * 3);
  const w = 64 + wide * 14 - round * 26 - open * 5, up = 5 + open * 13, down = open * 66 * (1 - wide * 0.25) + m.hiss * 9, gap = open > 0.05 || m.hiss > 0.25;
  const lip = shade(a.skin, -0.36), corner = -7 * (1 - open);
  if (!gap) {
    line(ctx, shade(a.skin, -0.58), 9, (c) => { c.moveTo(x - w, y + corner); c.quadraticCurveTo(x, y + 20, x + w, y + corner); });
    line(ctx, alpha(shade(a.skin, -0.3), 0.7), 7, (c) => { c.moveTo(x - 24, y + 32); c.quadraticCurveTo(x, y + 38, x + 24, y + 32); });
    return;
  }
  const hole = (c) => { c.moveTo(x - w, y + corner); c.bezierCurveTo(x - w * 0.5, y - up, x + w * 0.5, y - up, x + w, y + corner); c.bezierCurveTo(x + w * 0.72, y + down * 1.25 + 9, x - w * 0.72, y + down * 1.25 + 9, x - w, y + corner); };
  ctx.save(); ctx.beginPath(); hole(ctx); ctx.clip();
  ctx.fillStyle = '#4a1218'; ctx.fillRect(x - 120, y - 60, 240, 200);
  oval(ctx, '#d9626b', x, y + down * 0.95 + 26, w * 0.62, 30);
  ctx.fillStyle = '#fffaf2'; ctx.beginPath(); ctx.roundRect(x - w * 0.82, y - up - 12, w * 1.64, 24 + up * 0.55 + m.hiss * 8, 9); ctx.fill();
  if (m.hiss > 0.3) { ctx.globalAlpha = clamp((m.hiss - 0.3) * 3); ctx.beginPath(); ctx.roundRect(x - w * 0.7, y + down * 0.6 + 5, w * 1.4, 40, 8); ctx.fill(); }
  ctx.restore();
  line(ctx, lip, 9, hole);
}

/** Draw the presenter on a 1080 x 1920 canvas. m is a mouth position; t drives blinks and idle movement. */
export function drawAvatar(ctx, a, th, t, m = STILL) {
  backdrop(ctx, th);
  const breath = Math.sin(t * 1.7) * 4, dx = drift(t, 2.1, 3) * 13, dy = m.stress * 9 + drift(t, 1.7, 60) * 4 - m.open * 3;
  const tilt = drift(t, 2.7, 17) * 0.035 + Math.sin(t * 0.8) * 0.008, sway = drift(t, 3.4, 44) * 9;
  const head = (fn) => { ctx.save(); ctx.translate(X, Y + 230); ctx.rotate(tilt); ctx.translate(-X + dx * 0.5, -Y - 230 + breath * 0.6 + m.stress * 5); fn(); ctx.restore(); };
  ctx.save(); ctx.translate(sway, 0);
  head(() => hairBack(ctx, a));
  body(ctx, a, th, breath);
  head(() => {
    const skin = a.skin, dark = shade(skin, -0.2);
    for (const s of [-1, 1]) { oval(ctx, shade(skin, -0.08), X + s * 182 - dx * 0.5, Y + 8, 33, 46); line(ctx, alpha(dark, 0.9), 7, (c) => c.ellipse(X + s * 184 - dx * 0.5, Y + 8, 15, 24, 0, Math.PI * (s < 0 ? 0.6 : 1.5), Math.PI * (s < 0 ? 1.5 : 2.4))); }
    // The jaw drops a little as the mouth opens.
    ctx.save(); ctx.translate(0, Y - 100); ctx.scale(1, 1 + m.open * 0.03); ctx.translate(0, -Y + 100);
    path(ctx, vertical(ctx, Y - 220, Y + 220, shade(skin, 0.1), skin, shade(skin, -0.07)), faceShape);
    ctx.save(); ctx.beginPath(); faceShape(ctx); ctx.clip();
    if (a.beard !== 'none') {
      ctx.globalAlpha = a.beard === 'full' ? 1 : 0.24;
      path(ctx, a.hairColor, (c) => {
        c.moveTo(X - 200, Y + 6); c.bezierCurveTo(X - 156, Y + 50, X - 150, Y + 92, X + dx - 92, Y + 88); c.bezierCurveTo(X + dx - 50, Y + 66, X + dx + 50, Y + 66, X + dx + 92, Y + 88);
        c.bezierCurveTo(X + 150, Y + 92, X + 156, Y + 50, X + 200, Y + 6); c.lineTo(X + 200, Y + 260); c.lineTo(X - 200, Y + 260); c.closePath();
      });
      ctx.globalAlpha = 1;
      if (a.beard === 'full') oval(ctx, shade(skin, -0.05), X + dx, Y + 128 + dy + m.open * 20, 82, 26 + m.open * 34);
    }
    ctx.globalAlpha = 0.17; for (const s of [-1, 1]) oval(ctx, '#e0524a', X + s * 118 + dx, Y + 66 + dy, 40, 26);
    ctx.restore(); ctx.restore();
    line(ctx, alpha(shade(skin, -0.32), 0.85), 9, (c) => { c.moveTo(X + dx * 1.5 - 4, Y + 18 + dy); c.bezierCurveTo(X + dx * 1.5 + 18, Y + 48 + dy, X + dx * 1.5 + 26, Y + 64 + dy, X + dx * 1.5 - 14, Y + 66 + dy); });
    mouth(ctx, a, m, dx, dy);
    hairFront(ctx, a, dx * 0.5);
    eyes(ctx, a, m, t, dx, dy);
  });
  ctx.restore();
}

let sheet;
/** The presenter as a picture the compositor can crop and place like footage. */
export function avatarFrame(a, th, t, m) {
  sheet ||= Object.assign(document.createElement('canvas'), { width: W, height: H, drawn: true });
  drawAvatar(sheet.getContext('2d'), a, th, t, m); return sheet;
}

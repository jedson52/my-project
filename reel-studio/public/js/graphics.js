// Animated infographics, drawn on a 1080-wide canvas. Every type returns its height so cards fit their content.
import { W, clamp, compound, parseItems, parseRows, fmt } from './model.js';

const HEAD = 'Montserrat', BODY = 'Inter';
const CW = 930, PAD = 56, IW = CW - PAD * 2;
export const ease = (x) => 1 - (1 - clamp(x)) ** 3;
export const back = (x) => { x = clamp(x) - 1; return 1 + 2.4 * x ** 3 + 1.4 * x ** 2; };
const setFont = (ctx, size, weight = 700, fam = BODY) => { ctx.font = `${weight} ${size}px "${fam}", sans-serif`; };

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r);
}
export function wrap(ctx, text, max) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) {
      const next = line ? line + ' ' + w : w;
      if (line && ctx.measureText(next).width > max) { lines.push(line); line = w; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}
/** Largest size up to `size` at which text fits on one line. */
function fit(ctx, text, max, size, weight, fam) {
  setFont(ctx, size, weight, fam);
  const w = ctx.measureText(text).width;
  if (w > max) setFont(ctx, size = Math.floor(size * max / w), weight, fam);
  return size;
}
// Digits in equal cells while counting, so the number doesn't shake; `settle` 0..1 eases to natural spacing.
function drawNumber(ctx, text, cx, y, settle) {
  const cell = Math.max(...'0123456789'.split('').map((d) => ctx.measureText(d).width));
  const ws = [...text].map((c) => { const w = ctx.measureText(c).width; return /\d/.test(c) ? cell + (w - cell) * settle : w; });
  let x = cx - ws.reduce((a, b) => a + b, 0) / 2;
  ctx.textAlign = 'center';
  [...text].forEach((c, i) => { ctx.fillText(c, x + ws[i] / 2, y); x += ws[i]; });
}
function title(ctx, th, text, y) {
  if (!text) return y;
  setFont(ctx, 48, 800, HEAD); ctx.textAlign = 'left'; ctx.fillStyle = th.ink;
  for (const l of wrap(ctx, text, IW)) { ctx.fillText(l, PAD, y + 44); y += 58; }
  return y + 26;
}
function note(ctx, th, text, y) {
  if (!text) return y;
  setFont(ctx, 26, 500); ctx.textAlign = 'left'; ctx.fillStyle = th.muted;
  y += 18;
  for (const l of wrap(ctx, text, IW)) { ctx.fillText(l, PAD, y + 24); y += 34; }
  return y;
}
const LINES = 'textarea';

export const GRAPHICS = {
  text: {
    name: 'Headline', hint: 'Big hook text. Put *stars* around words to color them.',
    fields: [['text', 'Text', LINES], ['size', 'Size', 'range', 48, 160]],
    defaults: { text: 'You are losing *$360* a year', size: 104 },
    draw(ctx, th, p, a, g) {
      setFont(ctx, p.size, 900, HEAD);
      const lines = wrap(ctx, p.text, g.card ? IW : CW), lh = p.size * 1.14;
      let hot = false, y = g.card ? PAD : 0;
      ctx.textAlign = 'left'; ctx.lineJoin = 'round';
      for (const l of lines) {
        let x = CW / 2 - ctx.measureText(l.replaceAll('*', '')).width / 2;
        l.split('*').forEach((part, i) => {
          if (i) hot = !hot;
          if (!part) return;
          if (!g.card) { ctx.strokeStyle = th.bg[0]; ctx.lineWidth = p.size * 0.16; ctx.strokeText(part, x, y + p.size * 0.88); }
          ctx.fillStyle = hot ? th.accent : th.ink;
          ctx.fillText(part, x, y + p.size * 0.88);
          x += ctx.measureText(part).width;
        });
        y += lh;
      }
      return y + (g.card ? PAD : 0);
    },
  },
  stat: {
    name: 'Big number', hint: 'One figure that counts up.',
    fields: [['label', 'Label'], ['value', 'Number', 'number'], ['prefix', 'Before'], ['suffix', 'After'], ['decimals', 'Decimals', 'range', 0, 2], ['note', 'Small print']],
    defaults: { label: 'Average credit card APR', value: 21, prefix: '', suffix: '%', decimals: 0, note: '' },
    draw(ctx, th, p, a) {
      let y = PAD;
      setFont(ctx, 42, 700); ctx.fillStyle = th.muted; ctx.textAlign = 'center';
      for (const l of wrap(ctx, p.label, IW)) { ctx.fillText(l, CW / 2, y + 38); y += 52; }
      const size = fit(ctx, fmt(p.value, p), IW, 210, 900, HEAD);
      ctx.fillStyle = th.accent;
      drawNumber(ctx, fmt(p.value * ease(a / 1.1), p), CW / 2, y + 10 + size * 0.9, ease((a - 0.9) / 0.3));
      return note(ctx, th, p.note, y + 20 + size) + PAD - 10;
    },
  },
  growth: {
    name: 'Growth curve', hint: 'Works out compound growth for you.',
    fields: [['title', 'Title'], ['monthly', 'Added each month ($)', 'number'], ['start', 'Starting amount ($)', 'number'], ['rate', 'Yearly return (%)', 'number'], ['years', 'Years', 'range', 2, 50], ['delay', 'Compare with waiting (years)', 'range', 0, 30], ['age', 'Starting age (0 hides)', 'range', 0, 80]],
    defaults: { title: '$500 a month at 7%', monthly: 500, start: 0, rate: 7, years: 40, delay: 10, age: 25 },
    draw(ctx, th, p, a) {
      const n = Math.max(1, Math.round(p.years)), delay = Math.min(p.delay, n - 1);
      const one = compound({ ...p, years: n, delay: 0 });
      const two = delay > 0 ? compound({ ...p, years: n, delay }) : one.map((_, i) => p.start + p.monthly * 12 * i);
      let y = title(ctx, th, p.title, PAD);
      const x0 = PAD, x1 = CW - PAD - 220, top = y + 20, bot = top + 360, max = Math.max(...one, ...two, 1);
      const X = (i) => x0 + (i / n) * (x1 - x0), Y = (v) => bot - (v / max) * (bot - top);
      ctx.lineWidth = 2; ctx.strokeStyle = th.line;
      for (const f of [0, 0.5, 1]) { ctx.beginPath(); ctx.moveTo(x0, Y(max * f)); ctx.lineTo(x1, Y(max * f)); ctx.stroke(); }
      setFont(ctx, 28, 600); ctx.fillStyle = th.muted;
      ctx.textAlign = 'left'; ctx.fillText(p.age ? `Age ${p.age}` : 'Today', x0, bot + 42);
      ctx.textAlign = 'right'; ctx.fillText(p.age ? `Age ${p.age + n}` : `Year ${n}`, x1, bot + 42);
      const k = ease(a / 1.8) * n, series = [[one, 'Start now', th.accent], [two, delay > 0 ? `Wait ${delay} years` : 'You put in', th.muted]];
      const at = (d) => { const i = Math.min(n - 1, Math.floor(k)); return d[i] + (d[i + 1] - d[i]) * (k - i); };
      let ys = series.map(([d]) => Y(at(d)));
      let ly = ys.map((v) => clamp(v, top + 20, bot - 26));
      if (ly[1] - ly[0] < 92) { ly[1] = Math.min(bot - 26, ly[0] + 92); ly[0] = Math.min(ly[0], ly[1] - 92); }
      series.toReversed().forEach(([d, name, color], r) => {
        const s = 1 - r;
        ctx.beginPath(); ctx.moveTo(X(0), Y(d[0]));
        for (let i = 1; i <= Math.floor(k); i++) ctx.lineTo(X(i), Y(d[i]));
        ctx.lineTo(X(k), ys[s]);
        ctx.strokeStyle = color; ctx.lineWidth = s ? 6 : 9; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke();
        ctx.beginPath(); ctx.arc(X(k), ys[s], 13, 0, 7); ctx.fillStyle = color; ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = th.card; ctx.stroke();
        ctx.textAlign = 'left'; ctx.fillStyle = th.ink;
        const v = fmt(at(d), { prefix: '$', compact: true });
        setFont(ctx, 48, 900, HEAD); ctx.fillText(v, x1 + 30, ly[s] + 8);
        setFont(ctx, 27, 600); ctx.fillStyle = th.muted; ctx.fillText(name, x1 + 30, ly[s] + 42);
      });
      return note(ctx, th, `Hypothetical. Assumes ${p.rate}% a year compounded monthly, before fees, tax and inflation.`, bot + 56) + PAD - 10;
    },
  },
  bars: {
    name: 'Compare bars', hint: 'One line each, like "Big bank: 40".',
    fields: [['title', 'Title'], ['items', 'Bars', LINES], ['prefix', 'Before'], ['suffix', 'After'], ['highlight', 'Highlight bar number', 'range', 0, 6], ['note', 'Small print']],
    defaults: { title: 'Interest on $10,000 in a year', items: 'Big bank savings: 40\nHigh-yield savings: 400', prefix: '$', suffix: '', highlight: 2, note: 'Example rates: 0.4% and 4%.' },
    draw(ctx, th, p, a) {
      const items = parseItems(p.items).slice(0, 6), max = Math.max(1e-9, ...items.map((i) => i.value));
      let y = title(ctx, th, p.title, PAD);
      const decimals = items.some((i) => i.value % 1) ? 1 : 0;
      items.forEach((it, i) => {
        const k = ease((a - i * 0.18) / 0.9), hot = p.highlight === i + 1 || !p.highlight;
        setFont(ctx, 34, 600); ctx.textAlign = 'left'; ctx.fillStyle = th.ink; ctx.fillText(it.label, PAD, y + 32);
        setFont(ctx, 46, 900, HEAD);
        const room = ctx.measureText(fmt(max, { ...p, decimals })).width + 24;
        const w = Math.max(6, (IW - room) * Math.max(0, it.value) / max * k);
        roundRect(ctx, PAD, y + 48, w, 52, [0, 8, 8, 0]); ctx.fillStyle = hot ? th.accent : th.muted; ctx.fill();
        ctx.fillStyle = th.ink; ctx.fillText(fmt(it.value * k, { ...p, decimals }), PAD + w + 20, y + 91);
        y += 130;
      });
      return note(ctx, th, p.note, y - 10) + PAD - 10;
    },
  },
  donut: {
    name: 'Budget split', hint: 'One line each, like "Needs: 50".',
    fields: [['title', 'Title'], ['items', 'Slices', LINES], ['center', 'Middle text'], ['prefix', 'Before'], ['suffix', 'After'], ['note', 'Small print']],
    defaults: { title: 'Where each paycheck goes', items: 'Needs: 50\nWants: 30\nSavings: 20', center: '100%', prefix: '', suffix: '%', note: '' },
    draw(ctx, th, p, a) {
      let items = parseItems(p.items).filter((i) => i.value > 0);
      if (items.length > 6) items = [...items.slice(0, 5), { label: 'Other', value: items.slice(5).reduce((n, i) => n + i.value, 0) }];
      const sum = items.reduce((n, i) => n + i.value, 0) || 1;
      let y = title(ctx, th, p.title, PAD);
      const h = Math.max(400, items.length * 84), cx = PAD + 195, cy = y + h / 2, R = 190, r = 116;
      const limit = ease(a / 1.3) * Math.PI * 2;
      let ang = 0;
      items.forEach((it, i) => {
        const to = Math.min(limit, ang + (it.value / sum) * Math.PI * 2);
        if (to > ang) {
          ctx.beginPath(); ctx.arc(cx, cy, R, ang - Math.PI / 2, to - Math.PI / 2); ctx.arc(cx, cy, r, to - Math.PI / 2, ang - Math.PI / 2, true); ctx.closePath();
          ctx.fillStyle = th.series[i]; ctx.fill();
          if (items.length > 1) { ctx.strokeStyle = th.card; ctx.lineWidth = 5; ctx.stroke(); }
        }
        ang += (it.value / sum) * Math.PI * 2;
        const ry = cy - (items.length * 84) / 2 + i * 84 + 42, k = ease((a - 0.2 - i * 0.2) / 0.5);
        ctx.globalAlpha *= k;
        roundRect(ctx, PAD + 440, ry - 14, 28, 28, 6); ctx.fillStyle = th.series[i]; ctx.fill();
        ctx.textAlign = 'right'; ctx.fillStyle = th.ink; setFont(ctx, 42, 900, HEAD);
        const v = fmt(it.value, { ...p, decimals: it.value % 1 ? 1 : 0 }), vw = ctx.measureText(v).width;
        ctx.fillText(v, CW - PAD, ry + 15);
        ctx.textAlign = 'left'; fit(ctx, it.label, IW - 440 - 48 - vw - 16, 36, 600, BODY); ctx.fillText(it.label, PAD + 488, ry + 13);
        ctx.globalAlpha /= k || 1;
      });
      if (p.center) { ctx.fillStyle = th.ink; ctx.textAlign = 'center'; const s = fit(ctx, p.center, r * 1.65, 58, 900, HEAD); ctx.fillText(p.center, cx, cy + s * 0.35); }
      return note(ctx, th, p.note, y + h + 6) + PAD - 10;
    },
  },
  list: {
    name: 'Steps', hint: 'One step per line. They appear one at a time.',
    fields: [['title', 'Title'], ['items', 'Steps', LINES], ['mark', 'Marker', 'select', { number: 'Numbers', check: 'Ticks', cross: 'Crosses' }], ['every', 'Seconds between steps', 'range', 0, 6, 0.1]],
    defaults: { title: 'Do these first', items: 'Build a starter emergency fund\nPay off high-interest debt\nTake the full employer match', mark: 'number', every: 0.4 },
    draw(ctx, th, p, a) {
      let y = title(ctx, th, p.title, PAD);
      p.items.split('\n').filter((s) => s.trim()).slice(0, 7).forEach((it, i) => {
        const k = ease((a - 0.2 - i * p.every) / 0.4);
        setFont(ctx, 40, 700);
        const lines = wrap(ctx, it, IW - 96), h = Math.max(72, lines.length * 50);
        ctx.save(); ctx.globalAlpha *= k; ctx.translate((1 - k) * -40, 0);
        ctx.beginPath(); ctx.arc(PAD + 34, y + 36, 34, 0, 7); ctx.fillStyle = p.mark === 'cross' ? th.muted : th.accent; ctx.fill();
        ctx.fillStyle = ctx.strokeStyle = p.mark === 'cross' ? th.card : th.onAccent;
        if (p.mark === 'number') { setFont(ctx, 38, 900, HEAD); ctx.textAlign = 'center'; ctx.fillText(i + 1, PAD + 34, y + 50); }
        else {
          ctx.lineWidth = 8; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath();
          const m = p.mark === 'check' ? [[19, 38], [30, 49], [50, 25]] : [[23, 25], [45, 47]];
          m.forEach(([mx, my], j) => ctx[j ? 'lineTo' : 'moveTo'](PAD + mx, y + my));
          if (p.mark === 'cross') { ctx.moveTo(PAD + 45, y + 25); ctx.lineTo(PAD + 23, y + 47); }
          ctx.stroke();
        }
        setFont(ctx, 40, 700); ctx.textAlign = 'left'; ctx.fillStyle = th.ink;
        lines.forEach((l, j) => ctx.fillText(l, PAD + 96, y + (h - lines.length * 50) / 2 + 39 + j * 50));
        ctx.restore();
        y += h + 26;
      });
      return y + PAD - 26;
    },
  },
  versus: {
    name: 'This vs that', hint: 'One row per line: "Fees | 1% | 0.03%".',
    fields: [['title', 'Title'], ['left', 'Left name'], ['right', 'Right name'], ['rows', 'Rows', LINES], ['winner', 'Highlight', 'select', { none: 'Neither', left: 'Left', right: 'Right' }], ['note', 'Small print']],
    defaults: { title: '', left: 'Active fund', right: 'Index fund', rows: 'Yearly fee | 1% | 0.03%\nFee on $10,000 | $100 | $3', winner: 'right', note: 'Example fees. Check each fund.' },
    draw(ctx, th, p, a) {
      let y = title(ctx, th, p.title, PAD);
      const rows = parseRows(p.rows).slice(0, 6), cw = IW / 2 - 10, xs = [PAD, PAD + cw + 20], names = [p.left, p.right];
      const h = 104 + rows.length * 128;
      ['left', 'right'].forEach((side, i) => {
        const win = p.winner === side;
        roundRect(ctx, xs[i], y, cw, h, 20);
        ctx.strokeStyle = win ? th.accent : th.line; ctx.lineWidth = win ? 6 : 3; ctx.stroke();
        ctx.textAlign = 'center'; ctx.fillStyle = win ? th.accent : th.ink;
        fit(ctx, names[i], cw - 40, 42, 800, HEAD); ctx.fillText(names[i], xs[i] + cw / 2, y + 64);
        rows.forEach((r, j) => {
          const k = ease((a - 0.3 - j * 0.35) / 0.4); ctx.save(); ctx.globalAlpha *= k;
          ctx.fillStyle = th.muted; fit(ctx, r[0], cw - 36, 28, 600, BODY); ctx.fillText(r[0], xs[i] + cw / 2, y + 128 + j * 128);
          ctx.fillStyle = th.ink; fit(ctx, r[i + 1] || '', cw - 36, 54, 900, HEAD); ctx.fillText(r[i + 1] || '', xs[i] + cw / 2, y + 186 + j * 128);
          ctx.restore();
        });
      });
      return note(ctx, th, p.note, y + h + 6) + PAD - 10;
    },
  },
};

const heights = new Map(); // content height by props: measured once on a scratch canvas
let scratch;
export function graphicHeight(g, th) {
  const key = g.type + g.card + JSON.stringify(g.props);
  if (!heights.has(key)) {
    scratch ||= (globalThis.OffscreenCanvas ? new OffscreenCanvas(8, 8) : document.createElement('canvas')).getContext('2d');
    if (heights.size > 500) heights.clear();
    heights.set(key, GRAPHICS[g.type].draw(scratch, th, g.props, 99, g));
  }
  return heights.get(key);
}
/** Where a graphic sits: 'front' low over your chest, 'split' above you, otherwise mid-screen. */
/** drawn: the speaker is the avatar, which makes room for headlines as well as cards. */
export function place(g, th, stage, drawn = false) {
  const h = graphicHeight(g, th), front = stage === 'front' || (stage === 'split' && !g.card && !drawn);
  const scale = Math.floor(Math.min(1, (front ? 430 : stage === 'split' ? 640 : 710) / h) * 100) / 100;
  return { ...g, scale, y: Math.round(front ? 1010 - h * scale / 2 : stage === 'split' ? 625 : 660) };
}
export const forgetHeights = () => heights.clear(); // after fonts load, measurements change

export function drawGraphic(ctx, th, g, t) {
  const a = t - g.start, left = g.end - t, h = graphicHeight(g, th);
  const k = g.animation === 'none' ? 1 : ease(a / 0.45), out = g.animation === 'none' ? 1 : clamp(left / 0.2);
  ctx.save();
  ctx.globalAlpha = (g.animation === 'none' ? 1 : clamp(a / 0.2)) * out;
  ctx.translate(W / 2, g.y + (g.animation === 'rise' ? (1 - k) * 90 : 0));
  const s = g.scale * (g.animation === 'pop' ? 0.7 + 0.3 * back(a / 0.4) : 1);
  ctx.scale(s, s); ctx.translate(-CW / 2, -h / 2);
  if (g.card) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
    roundRect(ctx, 0, 0, CW, h, 36); ctx.fillStyle = th.card; ctx.fill(); ctx.restore();
  }
  GRAPHICS[g.type].draw(ctx, th, g.props, a, g);
  ctx.restore();
}

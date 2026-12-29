// Suggestions from what is being said, and a pre-export check. These are editing rules of thumb, not a view forecast.
import { duration, SAFE, H } from './model.js';
import { chunk, isFigure } from './words.js';

const BROLL = [
  [/\b(rent|mortgage|house|home|property)\b/i, 'house keys'], [/\b(stocks?|market|invest\w*|index|etfs?|s&p)\b/i, 'stock chart on screen'],
  [/\b(bank|savings?|transfer|deposit)\b/i, 'banking app on phone'], [/\b(credit|cards?|debt|loans?|interest)\b/i, 'paying with credit card'],
  [/\b(budget\w*|spend\w*|groceries|food)\b/i, 'grocery shopping'], [/\b(retire\w*|65|pension)\b/i, 'older couple walking'],
  [/\b(tax\w*|irs|refund)\b/i, 'tax paperwork'], [/\b(job|salary|paycheck|employer|boss|401\(k\))\b/i, 'office worker laptop'],
  [/\b(car|insurance)\b/i, 'driving a car'], [/\b(crypto|bitcoin)\b/i, 'crypto price screen'], [/\b(time|years?|wait\w*|decade)\b/i, 'clock time lapse'],
  [/\b(cash|money|dollars?|\$\S*)/i, 'counting cash'],
];
export const cueFor = (text) => BROLL.find(([re]) => re.test(text))?.[1] || 'person using laptop';
export const parseFigure = (w) => {
  const m = w.match(/^([$€£]?)([\d,]*\.?\d+)([%¢KMB]?)/i);
  return m ? { prefix: m[1], value: +m[2].replace(/,/g, ''), suffix: m[3], decimals: Math.min(2, (m[2].split('.')[1] || '').length) } : null;
};
const covered = (clips, s, e) => clips.some((c) => c.start < e && c.end > s);

/** Moments where a graphic or b-roll would help. */
export function suggest(p) {
  const out = [], words = p.captions.words, total = duration(p), busy = [...p.graphics];
  for (const s of chunk(words, 99)) {
    const text = s.words.map((w) => w.w).join(' '), i = s.words.findIndex((w) => /[$€£%]/.test(w.w) && isFigure(w.w));
    if (i < 0) continue;
    const money = text.match(/\$([\d,]+)\s+(?:a|per|every|each)\s+month/i), pct = text.match(/([\d.]+)%/);
    const start = Math.max(0, s.words[i].s - 0.2), end = Math.min(total, Math.max(s.end, start + 2.5));
    if (covered(busy, start, end)) continue;
    let g;
    if (money && /invest|return|grow|compound|market/i.test(text)) {
      const monthly = +money[1].replace(/,/g, ''), rate = pct ? +pct[1] : 7;
      g = { type: 'growth', props: { title: `$${money[1]} a month at ${rate}%`, monthly, start: 0, rate, years: 30, delay: 0, age: 0 }, why: 'You mention monthly investing, so show it growing. Check the years.' };
    } else {
      const f = parseFigure(s.words[i].w), scale = /^(thousand|million|billion|trillion)/i.exec(s.words[i + 1]?.w || '');
      if (!f) continue;
      if (scale) f.suffix = ' ' + scale[1].toLowerCase();
      const near = s.words.slice(Math.max(0, i - 4), i).map((w) => w.w).join(' ').replace(/[.,!?]+$/, '');
      g = { type: 'stat', props: { label: near || 'The number', ...f, note: '' }, why: `Put ${s.words[i].w}${scale ? ' ' + scale[1] : ''} on screen as you say it.` };
    }
    const item = { kind: 'graphic', start, end, text, ...g };
    out.push(item); busy.push(item);
  }
  // Stretches with nothing new to look at.
  for (const [a, b] of stills(p, out)) {
    const start = a + Math.min(2, (b - a) / 2), end = Math.min(b, start + 2.5);
    const text = words.filter((w) => w.e > start - 0.5 && w.s < end + 0.5).map((w) => w.w).join(' '), cue = cueFor(text);
    out.push({ kind: 'broll', start, end, cue, text, why: `Nothing changes on screen for ${(b - a).toFixed(1)} seconds.` });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Gaps longer than 4 seconds between visual changes. */
export function stills(p, extra = []) {
  const total = duration(p), marks = [0, total];
  for (const c of [...p.main, ...p.broll, ...p.graphics, ...extra]) marks.push(c.start, c.end);
  // A list keeps changing as its steps arrive.
  for (const g of p.graphics) if (g.type === 'list') g.props.items.split('\n').forEach((_, i) => marks.push(Math.min(g.end, g.start + i * g.props.every)));
  // Curves and charts animate for their first two seconds.
  for (const g of p.graphics) if (['growth', 'bars', 'donut', 'versus'].includes(g.type)) marks.push(Math.min(g.end, g.start + 2));
  const m = [...new Set(marks.filter((x) => x >= 0 && x <= total))].sort((a, b) => a - b), out = [];
  for (let i = 1; i < m.length; i++) if (m[i] - m[i - 1] > 4) out.push([m[i - 1], m[i]]);
  return out;
}

const PROMISE = /guarantee(?!d by the)|risk[- ]free|can(?:no|')?t lose|get rich|will double|easy money|no risk|sure thing|free money/i;

export function check(p, media, graphicHeight = () => 0) {
  const out = [], total = duration(p), words = p.captions.words;
  const add = (ok, title, tip, at) => out.push({ ok, title, tip, at });
  const said = words.map((w) => w.w).join(' ');
  const texts = p.graphics.map((g) => Object.values(g.props).filter((v) => typeof v === 'string').join(' '));

  const hook = p.graphics.some((g) => g.start <= 0.5);
  add(hook, 'Hook on screen in the first half second', 'Open with a headline that names a number or a loss. Many people watch without sound.', 0);
  add(total <= 60, `Length: ${total.toFixed(0)} seconds`, 'Shorter reels are easier to finish and rewatch. Try to get under 60 seconds.');
  const gaps = stills(p);
  add(!gaps.length, 'Something changes every 4 seconds', `Longest still stretch starts at ${gaps[0]?.[0].toFixed(1)}s. Add b-roll, a graphic or a jump cut.`, gaps[0]?.[0]);
  add(words.length > 0, 'Subtitles added', 'Transcribe your clip or paste your script in Subtitles.');

  const st = p.captions.style, low = H * (1 - SAFE.bottom), topY = H * SAFE.top;
  const capHalf = st.size * 1.2;
  let safe = !words.length || (st.y + capHalf / 2 <= low && st.y - capHalf / 2 >= topY), at;
  for (const g of p.graphics) { const h = graphicHeight(g) * g.scale; if (g.y - h / 2 < topY - 40 || g.y + h / 2 > low + 20) { safe = false; at ??= g.start; } }
  add(safe, "Clear of Instagram's buttons and caption", 'Something sits in the red guide area. Turn on Guides and move or shrink it.', at);
  const clash = words.length && p.graphics.find((g) => { const h = graphicHeight(g) * g.scale; return covered(words.map((w) => ({ start: w.s, end: w.e })), g.start, g.end) && g.y - h / 2 < st.y + capHalf / 2 && g.y + h / 2 > st.y - capHalf / 2 + 4; });
  add(!clash, "Graphics don't cover subtitles", 'Move the graphic up, make it smaller, or lower the subtitles.', clash?.start);

  const bold = PROMISE.exec([said, ...texts].join(' \n '));
  add(!bold, 'No promised returns', `"${bold?.[0]}" can read as a promise. Regulators and Instagram both act on misleading money claims.`);
  const claims = /\breturn|invest|stock|crypto|interest|\d%/i.test([said, ...texts].join(' '));
  add(!claims || (p.disclaimer.on && !!p.disclaimer.text.trim()), 'Disclaimer shown', 'This reel talks about returns or investing. Turn the disclaimer on in Reel settings.');
  const lastWords = words.filter((w) => w.s > total - 6).map((w) => w.w).join(' ') + ' ' + p.graphics.filter((g) => g.end > total - 5).map((g) => Object.values(g.props).join(' ')).join(' ');
  add(/follow|save|share|send|comment|tell me|link|try|today|which/i.test(lastWords.replaceAll('*', '')), 'Ends by asking for one thing', 'Finish with a single ask: save, share, comment or follow.', Math.max(0, total - 4));
  const empty = p.broll.find((b) => !b.mediaId);
  add(!empty, 'All b-roll slots filled', `"${empty?.cue}" has no clip yet. Empty slots export as plain background.`, empty?.start);
  const lost = [...p.main, ...p.broll, ...(p.music ? [p.music] : [])].find((c) => c.mediaId && !media.has(c.mediaId));
  if (lost) add(false, 'Media file missing', 'A file used here was deleted from the library. Replace or remove the clip.', lost.start);
  return out;
}

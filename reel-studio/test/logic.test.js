import { analyse } from '../server/mouth.js';
import { mouthAt } from '../public/js/avatar.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { compound, tighten, newProject, newMain, newGraphic, parseItems, fmt, splitClip, duration } from '../public/js/model.js';
import { figures, chunk, spread, retext, toSrt, fromSrt, useTake, useWords } from '../public/js/words.js';
import { TEMPLATES, fromTemplate } from '../public/js/templates.js';
import { check, suggest, parseFigure } from '../public/js/advice.js';
import { audioArgs } from '../server/render.js';

const W = (s) => s.split(' ').map((w, i) => ({ w, s: i, e: i + 0.9 }));
const fig = (s) => figures(W(s)).map((x) => x.w).join(' ');

test('spoken numbers become figures', () => {
  for (const [a, b] of [
    ['invest five hundred dollars a month', 'invest $500 a month'],
    ['invest dollar five hundred a month', 'invest $500 a month'],
    ['from age twenty five, you', 'from age 25, you'],
    ['a seven percent return', 'a 7% return'],
    ['seven point five percent.', '7.5%.'],
    ['one point three million dollars', '$1.3 million'],
    ['over a million dollars by', 'over $1 million by'],
    ['twelve thousand five hundred dollars', '$12,500'],
    ['two hundred and fifty dollars', '$250'],
    ['in twenty twenty four we', 'in 2024 we'],
    ['in nineteen ninety nine', 'in 1999'],
    ['twenty twenty-six', '2026'],
    ['your four oh one k is', 'your 401(k) is'],
    ['your 401 K and your 401k.', 'your 401(k) and your 401(k).'],
    ['room 401. K is', 'room 401. K is'],
    ['the S and P five hundred', 'the S&P 500'],
    ['one of three ways', 'one of three ways'],
    ['every ten years', 'every 10 years'],
    ['a hundred and I', 'a hundred and I'],
    ['a hundred percent', '100%'],
    ['fifty, thirty, twenty', '50, 30, 20'],
    ['plain words stay', 'plain words stay'],
    ['dollar for dollar', 'dollar for dollar'],
    ['the point is', 'the point is'],
  ]) assert.equal(fig(a), b);
});
test('merged figures keep the full time span', () => {
  const [w] = figures(W('five hundred dollars'));
  assert.deepEqual([w.s, w.e], [0, 2.9]);
});
test('compound growth matches the closed formula', () => {
  const r = 0.07 / 12, fv = (y) => 500 * ((1 + r) ** (y * 12) - 1) / r;
  assert.ok(Math.abs(compound({ monthly: 500, rate: 7, years: 40 }).at(-1) - fv(40)) < 1);
  assert.ok(Math.abs(compound({ monthly: 500, rate: 7, years: 40, delay: 10 }).at(-1) - fv(30)) < 1);
  assert.ok(Math.abs(compound({ start: 1000, rate: 12, years: 1 }).at(-1) - 1000 * 1.01 ** 12) < 1e-6);
  assert.equal(compound({ monthly: 100, rate: 0, years: 2 }).at(-1), 2400);
});
test('figures quoted in templates are right', () => {
  const a = compound({ monthly: 500, rate: 7, years: 40 }).at(-1), b = compound({ monthly: 500, rate: 7, years: 40, delay: 10 }).at(-1);
  assert.equal((a / 1e6).toFixed(1), '1.3'); assert.equal(Math.round(b / a * 100), 46); assert.ok(a - b >= 700000);
  assert.equal(Math.round(compound({ monthly: 50, rate: 7, years: 30 }).at(-1) / 1000), 61);
  assert.equal(Math.round(compound({ monthly: 200, rate: 7, years: 20 }).at(-1) / 1000), 104);
});
test('chunks break at sentences, pauses and length', () => {
  assert.deepEqual(chunk(W('One two. Three four five six'), 3).map((c) => c.words.length), [2, 3, 1]);
  assert.equal(chunk([{ w: 'a', s: 0, e: 1 }, { w: 'b', s: 3, e: 4 }], 5).length, 2);
});
test('retext keeps timing when word count matches', () => {
  const out = retext(W('a b c d'), 1, 2, 'x y');
  assert.deepEqual(out.map((w) => w.w), ['a', 'x', 'y', 'd']); assert.equal(out[1].s, 1);
  const more = retext(W('a b c d'), 1, 2, 'x y z'); assert.equal(more[1].s, 1); assert.equal(more[3].e, 2.9);
  assert.equal(retext(W('a b c'), 1, 1, '').length, 2);
});
test('SRT round trip', () => {
  const back = fromSrt(toSrt(spread('Hello there. General money.', 0, 4), 4));
  assert.equal(back.map((w) => w.w).join(' '), 'Hello there. General money.'); assert.equal(back[0].s, 0);
});
test('tighten removes pauses and shifts everything together', () => {
  const p = newProject();
  p.main = [newMain({ mediaId: 'm', start: 0, end: 10, in: 5 })];
  p.captions.words = [{ w: 'a', s: 1, e: 2 }, { w: 'b', s: 5, e: 6 }];
  p.graphics = [newGraphic('stat', {}, { start: 5, end: 6 })];
  const r = tighten(p, { gap: 0.5, pad: 0.1 }), q = r.project;
  assert.equal(q.main.length, 2);
  assert.ok(Math.abs(duration(q) - 2.4) < 1e-9 || Math.abs(q.main.at(-1).end - 2.4) < 1e-9);
  // Every spoken word must still sit over the same moment of source footage.
  for (const [i, src] of [[0, 6], [1, 10]]) {
    const w = q.captions.words[i], c = q.main.find((c) => w.s >= c.start && w.s < c.end);
    assert.ok(Math.abs(c.in + w.s - c.start - src) < 1e-9);
  }
  assert.equal(q.graphics[0].start, q.captions.words[1].s);
  assert.equal(tighten({ ...p, captions: { ...p.captions, words: [] } }).cuts, 0);
});
test('split keeps source position, including speed', () => {
  const [a, b] = splitClip({ id: 'x', start: 1, end: 5, in: 2, speed: 2 }, 3);
  assert.equal(a.end, 3); assert.equal(b.in, 6); assert.equal(splitClip({ start: 0, end: 1 }, 0.05), null);
});
test('item parsing and formatting', () => {
  assert.deepEqual(parseItems('Rent: $1,200\nFun | 30%\nJust text'), [{ label: 'Rent', value: 1200 }, { label: 'Fun', value: 30 }, { label: 'Just text', value: 0 }]);
  assert.equal(fmt(1312407, { prefix: '$', compact: true }), '$1.31M'); assert.equal(fmt(-5, { prefix: '$' }), '-$5');
  assert.deepEqual(parseFigure('$1,250.50,'), { prefix: '$', value: 1250.5, suffix: '', decimals: 2 });
});
test('every template passes its own check apart from b-roll to film', () => {
  for (const t of TEMPLATES) {
    const bad = check(fromTemplate(t.id), new Map()).filter((c) => !c.ok).map((c) => c.title);
    assert.deepEqual(bad.filter((x) => x !== 'All b-roll slots filled'), [], t.id);
  }
});
test('check flags promises, suggestions pick up figures', () => {
  const p = newProject(); p.captions.words = spread('This is a guaranteed return of 12% on $500 a month when you invest in stocks and hold them for a long time.', 0, 12);
  assert.ok(check(p, new Map()).some((c) => !c.ok && c.title === 'No promised returns'));
  const s = suggest(p);
  assert.equal(s.find((x) => x.kind === 'graphic').props.monthly, 500); assert.ok(s.some((x) => x.kind === 'broll'));
});
test('audio graph handles each mix', () => {
  assert.equal(audioArgs([], null, 5), null);
  const v = { file: 'a', clip: { start: 0, end: 2, in: 0, volume: 1 } };
  assert.match(audioArgs([v], { file: 'm', volume: 0.2, duck: true }, 5).at(-1), /sidechaincompress/);
  assert.match(audioArgs([v, v], null, 5).at(-1), /amix=inputs=2/);
});
test('visuals follow the voice when a script is read at a different pace', () => {
  const p = fromTemplate('system'), was = duration(p);
  // Read 30% slower, starting 2 s in, with an ad-lib, and "for" heard as "four".
  const heard = p.captions.words.map((w) => ({ w: w.w, s: w.s * 1.3 + 2, e: w.e * 1.3 + 2 }));
  heard.splice(5, 0, { w: 'um', s: heard[5].s - 0.05, e: heard[5].s });
  const r = useTake(p, { id: 'm', duration: was * 1.3 + 6 }, heard), q = r.project;
  assert.ok(r.matched > 0.9); assert.equal(q.graphics.length, p.graphics.length); assert.equal(q.graphics[0].start, 0);
  assert.ok(Math.abs(q.main[0].in - (heard[0].s - 0.25)) < 1e-9); assert.ok(duration(q) < was * 1.3 + 1.5, 'dead air trimmed');
  // Each graphic must appear at the first word of its own line.
  p.graphics.forEach((g, i) => {
    if (!i) return;
    const k = p.captions.words.findIndex((w) => w.s >= g.start - 0.01), at = heard[k + (k >= 5 ? 1 : 0)].s - q.main[0].in;
    assert.ok(Math.abs(q.graphics[i].start - at) < 0.4, `${g.type}: ${q.graphics[i].start} vs ${at}`);
  });
  assert.ok(q.graphics.every((g) => g.end <= q.main[0].end + 1e-9));
});
test('a take that ignores the script still gets visuals; a silent one keeps timing', () => {
  const p = fromTemplate('versus'), was = duration(p);
  const r = useTake(p, { id: 'm', duration: 10 }, spread('completely unrelated talk about gardening', 0.25, 9.4));
  assert.ok(r.matched < 0.35); assert.equal(r.project.graphics.length, p.graphics.length); assert.ok(r.project.graphics.every((g) => g.end <= 10.001));
  assert.equal(duration(useTake(p, { id: 'm', duration: 5 }, []).project), was);
});
test('skipped lines drop their visuals', () => {
  const p = fromTemplate('system'), w = p.captions.words, cut = w.filter((x) => x.s < 6.3 || x.s > 9.4);
  const heard = cut.map((x) => (x.s > 9.4 ? { ...x, s: x.s - 3, e: x.e - 3 } : x));
  assert.ok(!useTake(p, { id: 'm', duration: 40 }, heard).project.graphics.some((g) => g.type === 'stat'));
});
test('transcribing imported footage lines the visuals up, and leaves them alone without a script match', () => {
  const p = fromTemplate('waiting'), heard = p.captions.words.map((w) => ({ w: w.w, s: w.s * 1.3 + 2, e: w.e * 1.3 + 2 }));
  p.main = [{ id: 'f', mediaId: 'm', start: 0, end: duration(p) * 1.3 + 5, in: 0 }];
  const { matched, project: q } = useWords(p, heard);
  assert.ok(matched > 0.9); assert.equal(q.graphics.length, p.graphics.length); assert.deepEqual(q.main, p.main);
  p.graphics.forEach((g, i) => {
    if (!i) return;
    const at = heard[p.captions.words.findIndex((w) => w.s >= g.start - 0.01)].s;
    assert.ok(Math.abs(q.graphics[i].start - at) < 0.4, `${g.type}: ${q.graphics[i].start} vs ${at}`);
  });
  // Transcribing again must not move anything.
  useWords(q, heard).project.graphics.forEach((g, i) => assert.ok(Math.abs(g.start - q.graphics[i].start) < 0.05 && Math.abs(g.end - q.graphics[i].end) < 0.05));
  const other = useWords(p, spread('completely unrelated talk about gardening', 1, 9)).project;
  assert.deepEqual(other.graphics, p.graphics); assert.equal(other.captions.words[0].w, 'completely');
  assert.deepEqual(useWords({ ...p, captions: { ...p.captions, words: [] } }, heard).project.graphics, p.graphics);
});

// A buzzing voice shaped by two resonances, which is what tells vowels apart.
const vowel = (f1, f2, secs = 0.6) => Float32Array.from({ length: 16000 * secs }, (_, i) => {
  let v = 0; for (let h = 1; h * 120 < 4000; h++) { const f = h * 120; v += Math.sin(2 * Math.PI * f * i / 16000) * (1 / (1 + ((f - f1) / 90) ** 2) + 0.5 / (1 + ((f - f2) / 120) ** 2)); }
  return v * 0.15;
});
test('the mouth opens for "ah", spreads for "ee", rounds for "oo" and closes in silence', () => {
  const gap = new Float32Array(8000), parts = [vowel(750, 1200), gap, vowel(300, 2400), gap, vowel(320, 850), gap];
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  const m = analyse(all), mid = (s) => mouthAt(m, s), ah = mid(0.3), ee = mid(1.4), oo = mid(2.5);
  assert.ok(ah.open > ee.open && ah.open > oo.open, `ah ${ah.open} ee ${ee.open} oo ${oo.open}`);
  assert.ok(ee.shape > 0.4 && oo.shape < 0, `ee ${ee.shape} oo ${oo.shape}`);
  assert.ok(mid(0.95).open < 0.03 && mid(3.1).open < 0.03);
  assert.equal(mouthAt(m, 99).open, 0); assert.equal(mouthAt([], 0).open, 0);
});
test('mouth movement does not depend on how loud the recording is, and noise alone stays shut', () => {
  const v = vowel(750, 1200), quiet = v.map((x) => x * 0.1);
  assert.ok(Math.abs(mouthAt(analyse(v), 0.3).open - mouthAt(analyse(quiet), 0.3).open) < 0.05);
  const hum = Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i * 0.37) * 0.0003);
  assert.ok(Math.max(...analyse(hum).filter((_, i) => i % 4 === 0)) < 5);
});

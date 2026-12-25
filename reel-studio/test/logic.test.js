import test from 'node:test';
import assert from 'node:assert/strict';
import { compound, tighten, newProject, newMain, newGraphic, parseItems, fmt, splitClip, duration } from '../public/js/model.js';
import { figures, chunk, spread, retext, toSrt, fromSrt } from '../public/js/words.js';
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

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOOKS } from '../public/js/look.js';

const css = fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
const colors = (id) => Object.fromEntries([...css.match(new RegExp(`${id === 'studio' ? ':root,[^{}]*' : `\\n\\[data-look=${id}\\]`}\\{(color-scheme[^}]*)\\}`))[1].matchAll(/--([\w-]+):(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('every app theme sets every color and stays readable', () => {
  const names = Object.keys(colors('studio'));
  for (const id of Object.keys(LOOKS)) {
    const c = colors(id); assert.deepEqual(Object.keys(c), names, id);
    const pairs = [['on', 'accent'], ['bg', 'warn'], ['bg', 'bad'], ['bg', 'ink']];
    for (const back of ['bg', 'raise', 'field']) for (const text of ['ink', 'dim', 'accent', 'bad']) pairs.push([text, back]);
    for (const [a, b] of pairs) assert.ok(contrast(c[a], c[b]) >= 4.5, `${id}: ${a} on ${b} is ${contrast(c[a], c[b]).toFixed(2)}`);
    for (const clip of names.filter((n) => n.startsWith('c-'))) assert.ok(contrast('#ffffff', c[clip]) >= 4.5, `${id}: white on ${clip} is ${contrast('#ffffff', c[clip]).toFixed(2)}`);
  }
});

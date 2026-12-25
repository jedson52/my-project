// Caption text handling: spoken numbers to figures, grouping into on-screen chunks, SRT, retiming.
const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const bare = (w) => w.toLowerCase().replace(/[^a-z0-9.%$&-]/g, '').replace(/[.]+$/, '');
const tail = (w) => (w.match(/[.,!?;:]+$/) || [''])[0];

// Reads one number starting at i. Returns {value, text, next} or null.
function readNumber(ws, i) {
  let total = 0, cur = 0, n = 0, last = null, scaleWord = '', year = null, decimals = '';
  let j = i;
  for (; j < ws.length; j++) {
    const raw = ws[j].w, b = bare(raw);
    const parts = b.split('-');
    if (parts.length === 2 && parts[0] in TENS && UNITS[parts[1]] < 10) {
      if (last === 'unit' || last === 'tens') { if (canYear(total, cur, n, last)) { year = cur * 100 + TENS[parts[0]] + UNITS[parts[1]]; n++; j++; } break; }
      cur += TENS[parts[0]] + UNITS[parts[1]]; last = 'unit';
    } else if (b in UNITS) {
      const u = UNITS[b];
      if (last === 'unit' || (last === 'tens' && (u >= 10 || u === 0))) break;
      cur += u; last = 'unit';
    } else if (b in TENS) {
      if (last === 'unit' || last === 'tens') {
        // "twenty twenty-four", "nineteen ninety nine"
        if (canYear(total, cur, n, last)) {
          year = cur * 100 + TENS[b]; j++; n++;
          if (!tail(raw) && ws[j] && UNITS[bare(ws[j].w)] > 0 && UNITS[bare(ws[j].w)] < 10) { year += UNITS[bare(ws[j].w)]; j++; }
        }
        break;
      }
      cur += TENS[b]; last = 'tens';
    } else if (b === 'hundred' && n && cur) { cur *= 100; last = 'hundred'; }
    else if (b in SCALE && n && (cur || total)) {
      total += cur * SCALE[b]; cur = 0; last = 'scale'; scaleWord = b;
    } else if (b === 'point' && n && ws[j + 1] && UNITS[bare(ws[j + 1].w)] < 10) {
      let k = j + 1;
      while (ws[k] && UNITS[bare(ws[k].w)] < 10) { decimals += UNITS[bare(ws[k].w)]; k++; if (tail(ws[k - 1].w)) break; }
      if (ws[k] && bare(ws[k].w) in SCALE && !tail(ws[k - 1].w)) {
        return { value: +`${total + cur}.${decimals}` * SCALE[bare(ws[k].w)], text: `${total + cur}.${decimals} ${bare(ws[k].w)}`, next: k + 1 };
      }
      return { value: +`${total + cur}.${decimals}`, text: `${total + cur}.${decimals}`, next: k };
    } else if (b === 'and' && last === 'hundred' && ws[j + 1] && (bare(ws[j + 1].w) in UNITS || bare(ws[j + 1].w).split('-')[0] in TENS)) continue;
    else break;
    n++;
    if (tail(raw)) { j++; break; }
  }
  if (!n) return null;
  if (year) return { value: year, text: String(year), next: j };
  const value = total + cur;
  // Round millions read better as "$1 million" than "$1,000,000".
  const big = scaleWord && scaleWord !== 'thousand' && cur === 0 && value % SCALE[scaleWord] === 0;
  return { value, text: big ? `${value / SCALE[scaleWord]} ${scaleWord}` : value.toLocaleString('en-US'), next: j };
}
const canYear = (total, cur, n, last) => total === 0 && (cur === 19 || cur === 20) && (last === 'unit' || last === 'tens');

/** "five hundred dollars" → "$500", "seven percent" → "7%", "four oh one k" → "401(k)". */
export function figures(words) {
  const out = [];
  for (let i = 0; i < words.length;) {
    const b = bare(words[i].w), at = (k) => (words[i + k] ? bare(words[i + k].w) : '');
    const emit = (text, next) => {
      const end = words[next - 1];
      out.push({ ...words[i], w: text + tail(end.w), e: end.e }); i = next;
    };
    if (b === 'four' && ['oh', 'o', 'zero'].includes(at(1)) && ['one', 'onek'].includes(at(2)) && (at(2) === 'onek' || /^ks?$/.test(at(3)))) {
      emit('401(k)', i + (at(2) === 'onek' ? 3 : 4)); continue;
    }
    if (/^s$/.test(b) && ['and', '&'].includes(at(1)) && at(2) === 'p') { emit('S&P', i + 3); continue; }
    const lead = (b === 'dollar' || b === 'dollars') && !tail(words[i].w) ? 1 : 0; // "dollar five hundred"
    const article = b === 'a' && (at(1) in SCALE || at(1) === 'hundred');
    const list = article ? [...words.slice(0, i), { ...words[i], w: 'one' }, ...words.slice(i + 1)] : words;
    const num = readNumber(list, i + lead);
    if (!num) { out.push(words[i]); i++; continue; }
    const ended = tail(words[num.next - 1].w);
    const unit = !ended && words[num.next] ? bare(words[num.next].w) : '';
    if (lead) { emit('$' + num.text, num.next); continue; }
    if (unit === 'dollars' || unit === 'dollar' || unit === 'bucks') { emit('$' + num.text, num.next + 1); continue; }
    if (unit === 'percent') { emit(num.text + '%', num.next + 1); continue; }
    if (unit === 'cents') { emit(num.text + '¢', num.next + 1); continue; }
    // Small bare numbers ("one of the best", "three steps") read better as words.
    if (!article && num.value >= 10) { emit(num.text, num.next); continue; }
    while (i < num.next) out.push(words[i++]);
  }
  return out;
}

export const isFigure = (w) => /[$€£%¢]|\d/.test(w);

/** Group words into the chunks shown together. Breaks at sentence ends, pauses and maxWords. */
export function chunk(words, maxWords = 4) {
  const out = [];
  let cur = null;
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (!cur || cur.words.length >= maxWords || /[.!?]$/.test(prev.w) || w.s - prev.e > 0.6) out.push(cur = { from: i, words: [] });
    cur.words.push(w);
  });
  out.forEach((c, i) => {
    c.start = c.words[0].s;
    const end = c.words.at(-1).e, next = out[i + 1]?.words[0].s ?? Infinity;
    c.end = next - end < 0.35 ? next : end + 0.2; // hold through tiny gaps so captions don't flicker
  });
  return out;
}

/** Spread text over [start, end], giving longer words and sentence ends more time. */
export function spread(text, start, end) {
  const toks = text.split(/\s+/).filter(Boolean);
  const weight = (w) => 2 + w.length + (/[.!?]$/.test(w) ? 4 : /[,;:]$/.test(w) ? 2 : 0);
  const total = toks.reduce((n, w) => n + weight(w), 0);
  let t = start;
  return toks.map((w) => { const s = t; t += (weight(w) / total) * (end - start); return { w, s, e: t }; });
}

/** Replace the words of one chunk, keeping their timing when the count is unchanged. */
export function retext(words, from, count, text) {
  const old = words.slice(from, from + count);
  const toks = text.split(/\s+/).filter(Boolean);
  const next = toks.length === old.length ? old.map((w, i) => ({ ...w, w: toks[i] }))
    : toks.length ? spread(text, old[0].s, old.at(-1).e) : [];
  return [...words.slice(0, from), ...next, ...words.slice(from + count)];
}

const stamp = (t) => {
  const ms = Math.round(t * 1000), p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
export const toSrt = (words, maxWords) => chunk(words, maxWords)
  .map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.words.map((w) => w.w).join(' ')}\n`).join('\n');

/** Reads SRT or WebVTT. */
export function fromSrt(text) {
  const sec = (s) => s.replace(',', '.').split(':').reduce((n, x) => n * 60 + +x, 0);
  const words = [];
  for (const block of text.replace(/\r/g, '').split(/\n\s*\n/)) {
    const m = block.match(/([\d:]+[.,]\d+)\s*-->\s*([\d:]+[.,]\d+)[^\n]*\n([\s\S]+)/);
    if (m) words.push(...spread(m[3].replace(/<[^>]+>/g, ' '), sec(m[1]), sec(m[2])));
  }
  return words;
}

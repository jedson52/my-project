export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'value' || k === 'checked' || k === 'htmlFor') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return el;
}
export const $ = (s) => document.querySelector(s);
export const time = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

let toastTimer;
export function toast(msg, bad = false) {
  const el = $('#toast'); el.textContent = msg; el.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.className = ''; }, bad ? 8000 : 3200);
}
/** Wrap an async action: errors reach the user, and the button can't be pressed twice. */
export const act = (fn) => async (e) => {
  const b = e?.currentTarget instanceof HTMLButtonElement ? e.currentTarget : null;
  if (b) b.disabled = true;
  try { await fn(e); } catch (err) { console.error(err); toast(err.message, true); } finally { if (b) b.disabled = false; }
};

export function field(label, input, out) { return h('label', { class: 'field' }, h('span', {}, label, out), input); }
export const text = (label, value, set, attrs = {}) => field(label, h('input', { value: value ?? '', oninput: (e) => set(e.target.value), ...attrs }));
export const area = (label, value, set) => field(label, h('textarea', { value: value ?? '', oninput: (e) => set(e.target.value) }));
export const number = (label, value, set, attrs = {}) => field(label, h('input', { type: 'number', step: 'any', value, oninput: (e) => { if (e.target.value !== '' && Number.isFinite(+e.target.value)) set(+e.target.value); }, ...attrs }));
export const color = (label, value, set) => field(label, h('input', { type: 'color', value, oninput: (e) => set(e.target.value) }));
export function range(label, value, set, min, max, step = 1, show = (v) => v) {
  const out = h('output', {}, show(value));
  return field(label, h('input', { type: 'range', min, max, step, value, oninput: (e) => { out.textContent = show(+e.target.value); set(+e.target.value); } }), out);
}
export function pick(label, value, set, options) {
  const s = h('select', { onchange: (e) => set(e.target.value) }, Object.entries(options).map(([k, v]) => h('option', { value: k }, v)));
  s.value = value; return field(label, s);
}
export const toggle = (label, value, set) => h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: !!value, onchange: (e) => set(e.target.checked) }), label);
export const button = (label, onclick, cls = '', attrs = {}) => h('button', { type: 'button', class: cls, onclick, ...attrs }, label);

export function dialog(...kids) {
  const d = $('#dialog'); d.oncancel = null; d.replaceChildren(...kids.flat().filter(Boolean)); if (!d.open) d.showModal(); return d;
}
export const closeDialog = () => $('#dialog').close();

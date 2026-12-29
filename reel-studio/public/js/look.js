// Colors of the app itself. They never touch a reel: reel backgrounds are THEMES in model.js.
// The colors live in app.css under the same names. Each device remembers its own choice.
import { h, button, dialog, closeDialog } from './ui.js';

export const LOOKS = {
  studio: ['Studio', 'The original dark green'], ocean: ['Ocean', 'Deep navy and sky blue'], vault: ['Vault', 'Bottle green and gold'],
  sunset: ['Sunset', 'Dark plum and coral'], daylight: ['Daylight', 'Crisp white and blue'], linen: ['Linen', 'Warm cream and terracotta'],
};
export const look = () => (Object.hasOwn(LOOKS, document.documentElement.dataset.look) ? document.documentElement.dataset.look : 'studio');
function wear(id) {
  document.documentElement.dataset.look = id;
  try { localStorage.setItem('reel-look', id); } catch { /* storage is blocked: the theme lasts until the page closes */ }
}
/** Each card carries its own data-look, so its little screen is drawn in that theme's real colors. */
export function lookDialog() {
  const cards = Object.entries(LOOKS).map(([id, [name, about]]) => h('button', { type: 'button', class: 'card pick look', 'data-look': id, 'aria-pressed': String(look() === id), onclick: () => {
    wear(id); for (const c of cards) c.setAttribute('aria-pressed', String(c.dataset.look === id));
  } }, h('span', { class: 'mini', 'aria-hidden': 'true' }, ['top', 'side', 'view', 'one', 'two', 'three'].map((c) => h('i', { class: c }))), name, h('small', {}, about)));
  dialog(h('h2', {}, 'Theme'), h('p', {}, 'Changes how Reel Studio looks on this device. Your reels stay the same.'), h('div', { class: 'cards duo' }, cards),
    h('div', { class: 'row' }, button('Done', closeDialog, 'main')));
}

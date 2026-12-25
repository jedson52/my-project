// Reel formats. Each is a list of beats: what to say, what graphic shows, and which b-roll to film or find.
import { newProject, newBroll, newGraphic, captionStyle, THEMES } from './model.js';
import { spread } from './words.js';

export const TEMPLATES = [
  {
    id: 'system', name: 'Nobody shows you how', theme: 'midnight', caption: 'highlight',
    about: 'Name the gap, reveal one system part by part, save the best for last, then ask for a comment.',
    beats: [
      { len: 3, say: 'Everyone tells you to automate your money.', g: ['text', { text: 'Everyone says *automate your money*', size: 104 }] },
      { len: 3.4, say: 'But nobody shows you how. So here is every step.', broll: 'person confused at laptop', g: ['text', { text: 'Nobody shows you *how*', size: 112 }] },
      { len: 3, say: 'It is one system with four transfers.', g: ['stat', { label: 'One payday system', value: 4, prefix: '', suffix: ' transfers', decimals: 0, note: '' }] },
      { len: 10.4, say: 'The first pays your bills. The second fills your emergency fund. The third goes to investing. And the last one is yours to spend, guilt free.', g: ['list', { title: 'Every payday', items: 'Bills account\nEmergency fund\nInvesting\nFun money', mark: 'number', every: 2.5 }] },
      { len: 3.8, say: 'But here is the best part. The third one keeps growing.', broll: 'phone notification close up' },
      { len: 5.6, say: '$200 a month at 7% is about $104,000 in 20 years. You put in $48,000.', g: ['growth', { title: '$200 a month at 7%', monthly: 200, start: 0, rate: 7, years: 20, delay: 0, age: 0 }] },
      { len: 3.4, say: 'Setup takes one evening in your banking app.', broll: 'banking app on phone' },
      { len: 3.6, say: 'Follow and comment PLAN, and I will send you the checklist.', g: ['text', { text: 'Comment *PLAN*', size: 132 }] },
    ],
  },
  {
    id: 'waiting', name: 'Cost of waiting', theme: 'midnight', caption: 'highlight',
    about: 'Hook with a loss, prove it with a curve, end on one small action.',
    beats: [
      { len: 3.2, say: 'Waiting ten years to invest could cost you $700,000.', g: ['text', { text: 'Waiting 10 years could cost *$700,000*', size: 104 }] },
      { len: 7.5, say: 'Put away $500 a month from age 25 at a 7% return, and you reach about $1.3 million by 65.', broll: 'young person at first job', after: 3.6, g: ['growth', { title: '$500 a month at 7%', monthly: 500, start: 0, rate: 7, years: 40, delay: 10, age: 25 }] },
      { len: 4, say: 'Start at 35 instead, and you end up with less than half.', broll: 'calendar pages turning', g: ['stat', { label: 'Start 10 years later', value: 46, prefix: '', suffix: '%', decimals: 0, note: 'of the balance you would have had' }] },
      { len: 3.6, say: 'The difference is not talent. It is time in the market.', broll: 'city commuters time lapse' },
      { len: 3.9, say: 'Set up one automatic transfer today. Follow for more simple money math.', g: ['text', { text: 'Automate it *today*', size: 112 }] },
    ],
  },
  {
    id: 'versus', name: 'This vs that', theme: 'ledger', caption: 'marker',
    about: 'Two options, one number that settles it. Easy to save and share.',
    beats: [
      { len: 3, say: 'Your savings account might be costing you $360 a year.', g: ['text', { text: 'You are losing *$360* a year', size: 112 }] },
      { len: 5.5, say: 'Say you keep $10,000 at a big bank paying 0.4%. You earn $40.', g: ['bars', { title: 'Interest on $10,000 in a year', items: 'Big bank savings: 40\nHigh-yield savings: 400', prefix: '$', suffix: '', highlight: 2, note: 'Example rates: 0.4% and 4%. Check current rates.' }] },
      { len: 3.6, say: 'At 4%, the same money earns $400.', broll: 'person checking bank app on phone' },
      { len: 5, say: 'Same cash. Same insurance limits. One transfer.', g: ['versus', { title: '', left: 'Big bank', right: 'High-yield', rows: 'Rate | 0.4% | 4%\nEarned in a year | $40 | $400\nFDIC insured | Yes | Yes', winner: 'right', note: 'Example rates. Confirm the bank is an FDIC member.' }] },
      { len: 3.2, say: 'Save this and check your rate tonight.', g: ['text', { text: '*Save this* and check your rate', size: 104 }] },
    ],
  },
  {
    id: 'steps', name: 'Three steps', theme: 'ticker', caption: 'ticker',
    about: 'A promise, then a checklist that fills in. The open list keeps people watching.',
    beats: [
      { len: 3, say: 'Do these three things before you buy a single stock.', g: ['text', { text: 'Before you buy *one stock*', size: 116 }] },
      { len: 10.5, say: 'First, build a starter emergency fund so a car repair does not become debt. Second, pay off anything charging you high interest. Third, take the full match if your employer offers one.', g: ['list', { title: 'Do these first', items: 'Build a starter emergency fund\nPay off high-interest debt\nTake the full employer match', mark: 'number', every: 3.6 }] },
      { len: 3.8, say: 'A 21% credit card beats almost any investment. Against you.', broll: 'cutting up a credit card', g: ['stat', { label: 'Example credit card APR', value: 21, prefix: '', suffix: '%', decimals: 0, note: '' }] },
      { len: 3.6, say: 'Which one are you on? Tell me in the comments.', g: ['text', { text: 'Which step are *you* on?', size: 112 }] },
    ],
  },
  {
    id: 'budget', name: 'Budget breakdown', theme: 'paper', caption: 'boxed',
    about: 'Shows a whole paycheck in one chart. Swap in a real salary for more comments.',
    beats: [
      { len: 3, say: 'Here is where a $4,000 paycheck should go.', g: ['text', { text: 'Where *$4,000* a month should go', size: 104 }] },
      { len: 7, say: 'Half goes to needs, 30% to wants, and 20% to savings and debt.', broll: 'opening a paycheck', after: 3.4, g: ['donut', { title: 'The 50/30/20 split', items: 'Needs: 2000\nWants: 1200\nSavings: 800', center: '$4,000', prefix: '$', suffix: '', note: 'A starting point. High-rent cities may need a different split.' }] },
      { len: 3.6, say: 'Needs means rent, food, insurance and getting to work.', broll: 'grocery shopping cart' },
      { len: 3.6, say: 'Move the savings part first, on payday, before you can spend it.', broll: 'phone bank transfer' },
      { len: 3.2, say: 'Follow for a budget that works on your salary.', g: ['text', { text: 'Pay yourself *first*', size: 116 }] },
    ],
  },
  {
    id: 'myth', name: 'Myth check', theme: 'midnight', caption: 'oneword',
    about: 'Say what people believe, then break it. Works well for replying to comments.',
    beats: [
      { len: 2.8, say: 'You need thousands to start investing. Wrong.', g: ['text', { text: '"You need *thousands* to invest"', size: 100 }] },
      { len: 4, say: 'Some brokers sell slices of a share from $1.', g: ['stat', { label: 'Smallest buy at some brokers', value: 1, prefix: '$', suffix: '', decimals: 0, note: 'Fractional shares. Minimums vary by broker.' }] },
      { len: 6, say: '$50 a month at 7% grows to about $61,000 in 30 years.', g: ['growth', { title: '$50 a month at 7%', monthly: 50, start: 0, rate: 7, years: 30, delay: 0, age: 0 }] },
      { len: 3.2, say: 'You would have put in $18,000 of that.', broll: 'coins stacking' },
      { len: 3, say: 'Send this to someone still waiting.', g: ['text', { text: '*Send this* to a friend', size: 112 }] },
    ],
  },
];

export function fromTemplate(id) {
  const t = TEMPLATES.find((x) => x.id === id), p = newProject(t.name);
  p.theme = t.theme; p.captions.style = captionStyle(t.caption);
  if (t.theme !== 'paper') p.captions.style.highlight = THEMES[t.theme].accent; // paper's dark green is too dim on a black box
  let at = 0;
  for (const b of t.beats) {
    const end = +(at + b.len).toFixed(2);
    p.captions.words.push(...spread(b.say, at + 0.1, end - 0.1));
    if (b.g) p.graphics.push(newGraphic(b.g[0], { ...b.g[1] }, { start: at, end }));
    if (b.broll) p.broll.push(newBroll({ cue: b.broll, start: +(at + (b.after || 0)).toFixed(2), end, transition: b.after ? 'fade' : 'slide' }));
    at = end;
  }
  return p;
}

import { api } from './store.js';
/** Transcribe clips and place their words at the clips' positions. Reports progress through say(). */
export async function listen(clips, say = () => {}) {
  let poll; const words = [];
  try {
    if (!(await api('speech')).ready) poll = setInterval(async () => {
      try { const s = await api('speech'); say(s.ready ? 'Listening to your voice…' : `Downloading the speech model (first time only): ${Math.round(s.progress * 100)}%`); } catch { /* the main request reports errors */ }
    }, 1000);
    say('Listening to your voice…');
    for (const c of clips) {
      const r = await api('transcribe', { method: 'POST', body: { mediaId: c.mediaId, from: c.in, length: c.end - c.start } });
      words.push(...r.words.map((w) => ({ ...w, s: w.s + c.start, e: Math.min(c.end, w.e + c.start) })));
    }
  } finally { clearInterval(poll); }
  return words.sort((a, b) => a.s - b.s);
}

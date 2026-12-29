// Child process: recognize.cjs <model folder> <16 kHz mono wav>. Prints "WORDS [{w,s,e}]".
const os = require('node:os');
const sherpa = require('sherpa-onnx-node');
const [dir, file] = process.argv.slice(2);
const rec = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    transducer: { encoder: `${dir}/encoder.int8.onnx`, decoder: `${dir}/decoder.int8.onnx`, joiner: `${dir}/joiner.int8.onnx` },
    tokens: `${dir}/tokens.txt`, modelType: 'nemo_transducer', numThreads: Math.min(4, os.cpus().length), debug: 0,
  },
});
const { samples, sampleRate } = sherpa.readWave(file);

// Long audio goes in pieces of about 30 s, each cut at the quietest moment nearby.
const pieces = [];
for (let a = 0; a < samples.length;) {
  let b = Math.min(samples.length, a + 30 * sampleRate);
  if (b < samples.length) {
    const win = sampleRate / 10; let best = Infinity, at = b;
    for (let i = b - 6 * sampleRate; i + win <= b; i += win) {
      let e = 0; for (let j = i; j < i + win; j++) e += samples[j] * samples[j];
      if (e < best) { best = e; at = i + win / 2; }
    }
    b = Math.floor(at);
  }
  pieces.push([a, b]); a = b;
}
const words = [];
for (const [a, b] of pieces) {
  const st = rec.createStream();
  st.acceptWaveform({ samples: samples.slice(a, b), sampleRate });
  rec.decode(st);
  const r = rec.getResult(st), off = a / sampleRate;
  let fresh = true;
  r.tokens.forEach((tok, i) => {
    const s = off + r.timestamps[i], e = s + (r.durations?.[i] || 0.08);
    const isNew = fresh || /^[ \u2581]/.test(tok), text = tok.replace(/[ \u2581]/g, '');
    fresh = false;
    if (isNew) words.push({ w: text, s, e });
    else { const w = words[words.length - 1]; w.w += text; if (!/^[.,!?]$/.test(text)) w.e = e; }
  });
}
const out = words.filter((w) => w.w);
// Token times mark onsets; let a word run up to the next one when they are close.
out.forEach((w, i) => { const n = out[i + 1]; w.e = Math.max(w.e, Math.min(n ? n.s : w.e + 0.15, w.e + 0.25)); });
console.log('WORDS ' + JSON.stringify(out.map((w) => ({ w: w.w, s: +w.s.toFixed(3), e: +w.e.toFixed(3) }))));

// Film yourself with the script scrolling and the reel's visuals drawn in front of you.
// Only the camera is recorded, so every visual stays editable afterwards.
import { S, api, change, emit } from './store.js';
import { W, H, THEMES, duration } from './model.js';
import { drawFrame } from './compositor.js';
import { avatarFrame } from './avatar.js';
import { place } from './graphics.js';
import { spread, retime, useTake } from './words.js';
import { listen } from './speech.js';
import { pause, seek } from './player.js';
import { sheet } from './panels.js';
import { h, $, button, act, toast, time } from './ui.js';

const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const VOICE_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
const root = $('#record');
let cam, stream, facing = 'user', pace = 1, visuals = true, stage, state, raf, rec, startAt = 0, lock, preview, lineEls = [], ses = 0, src, voice = false, ear, heard, live = { open: 0, shape: 0, hiss: 0, stress: 0 };

/** voiceOnly: microphone only, with the avatar standing in for the camera. */
export function openRecorder(voiceOnly = !!S.p.avatar) {
  voice = voiceOnly; pause(); sheet(null); S.busy = true; stage = S.p.stage === 'split' || voice ? 'split' : 'front';
  root.hidden = false; build();
  navigator.wakeLock?.request('screen').then((l) => { if (root.hidden) l.release(); else lock = l; }, () => {});
  startCamera();
}
function close() {
  ses++; cancelAnimationFrame(raf); if (rec?.state === 'recording') { rec.onstop = null; rec.stop(); }
  stopCamera(); lock?.release(); lock = null; if (src) URL.revokeObjectURL(src); src = null;
  root.hidden = true; root.replaceChildren(); S.busy = false;
}
const stopCamera = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; ear?.close(); ear = null; };

async function startCamera() {
  const mine = ++ses;
  stopCamera(); setState('starting');
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error(), { name: 'Unsupported' });
    const got = await navigator.mediaDevices.getUserMedia({
      video: !voice && { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
    if (mine !== ses) return got.getTracks().forEach((t) => t.stop()); // closed or flipped while asking
    stream = got; if (voice) listenLive(); else { cam.srcObject = stream; await cam.play(); } setState('ready');
  } catch (e) {
    if (mine !== ses) return;
    console.error(e);
    setState('blocked', voice ? { NotAllowedError: 'The microphone is blocked. Allow it for this page in your browser settings, then try again.', NotFoundError: 'No microphone was found.', NotReadableError: 'Another app is using the microphone. Close it and try again.' }[e.name] || "This browser can't record here. Record a voice memo and choose it below." : { NotAllowedError: 'The camera is blocked. Allow camera and microphone for this page in your browser settings, then try again.', NotFoundError: 'No camera or microphone was found.', NotReadableError: 'Another app is using the camera. Close it and try again.' }[e.name] || "This browser can't record here. Film with your camera app instead.");
  }
}

function build() {
  cam = h('video', { muted: true, playsinline: true }); cam.muted = true;
  preview = h('canvas', { width: W / 2, height: H / 2, 'aria-label': voice ? 'Avatar preview' : 'Camera preview' });
  root.replaceChildren(h('div', { id: 'prompt', 'aria-label': 'Script' }), h('div', { id: 'lens' }, preview, h('div', { id: 'count', role: 'status' })), h('div', { id: 'controls' }));
  script(); cancelAnimationFrame(raf); draw();
}
function script() {
  lineEls = S.p.captions.words.map((w) => h('span', {}, w.w + ' '));
  $('#prompt').replaceChildren(...(lineEls.length ? lineEls : [h('span', { class: 'none' }, 'No script yet. Talk freely, or tap Edit script.')])); $('#prompt').scrollTop = 0;
}

const filePick = (label, camera) => {
  const input = h('input', { type: 'file', accept: voice ? 'audio/*,.m4a,.mp3,.wav,.aac' : 'video/*', capture: camera && 'user', hidden: true, onchange: () => { if (input.files[0]) review(input.files[0]); } });
  return [button(label, () => input.click()), input];
};
function setState(next, msg) {
  state = next; root.dataset.state = next;
  const c = $('#controls'); if (!c) return;
  const pick = (v, options, set, label) => { const s = h('select', { 'aria-label': label, onchange: (e) => set(e.target.value) }, Object.entries(options).map(([k, n]) => h('option', { value: k }, n))); s.value = v; return s; };
  if (next === 'recording' || next === 'counting') return c.replaceChildren(h('div', { class: 'row' }, h('button', { type: 'button', class: 'shutter on', 'aria-label': 'Stop recording', onclick: stop })), h('p', { id: 'elapsed' }, next === 'counting' ? 'Get ready' : '0:00.0'));
  c.replaceChildren(...[
    msg && h('p', { class: 'problem', role: 'alert' }, msg),
    next === 'starting' && h('p', {}, voice ? 'Allow the microphone when asked.' : 'Allow camera and microphone when asked.'),
    h('div', { class: 'opts' },
      pick(String(pace), { 0.75: 'Slow pace', 1: 'Normal pace', 1.25: 'Fast pace' }, (v) => { pace = +v; }, 'Script speed'),
      pick(visuals ? stage : 'off', { ...(!voice && { front: 'Visuals in front' }), split: 'Visuals above', off: 'No visuals' }, (v) => { visuals = v !== 'off'; if (visuals) stage = v; }, 'Visuals'),
      button('Edit script', editScript)),
    h('div', { class: 'row' }, button('Close', close, 'quiet'), next === 'blocked' ? button('Try again', startCamera, 'main') : h('button', { type: 'button', class: 'shutter', 'aria-label': 'Start recording', disabled: next !== 'ready', onclick: count }), !voice && button('Flip', () => { facing = facing === 'user' ? 'environment' : 'user'; startCamera(); }, 'quiet', { disabled: next !== 'ready', title: 'Switch between front and back camera' })),
    h('div', { class: 'row small' }, ...(voice ? filePick('Choose a voice memo') : [...filePick('Use camera app', true), ...filePick('Choose a video')])),
  ].filter(Boolean));
}

function editScript() {
  const box = h('textarea', { 'aria-label': 'Script' }); box.value = S.p.captions.words.map((w) => w.w).join(' ');
  setState('script'); $('#controls').replaceChildren(box, h('div', { class: 'row' }, button('Cancel', back, 'quiet'), button('Save script', () => {
    const text = box.value.trim(), n = text.split(/\s+/).filter(Boolean).length, old = S.p.captions.words;
    if (text !== old.map((w) => w.w).join(' ')) change((p) => {
      if (!n) { p.captions.words = []; return; }
      const end = Math.max(2, n / 2.6), words = spread(text, 0.1, end);
      return p.graphics.length || p.broll.length ? retime(p, words, end + 0.2).project : { ...p, captions: { ...p.captions, words } };
    });
    script(); back();
  }, 'main')));
  box.focus();
  function back() { setState(stream ? 'ready' : 'blocked', stream ? null : voice ? 'The microphone is off.' : 'The camera is off.'); }
}

// The live view: you, mirrored like a selfie camera, with the real renderer on top.
const mirror = document.createElement('canvas');
let laid = { p: null, stage: null };
function draw() {
  raf = requestAnimationFrame(draw);
  if (state === 'review' || state === 'working') return;
  const on = state === 'recording', el = on ? (performance.now() - startAt) / 1000 : 0, total = duration(S.p), t = Math.min(el * pace, total - 0.05);
  if (laid.src !== S.p || laid.stage !== stage) laid = { src: S.p, stage, p: { ...S.p, stage, main: [{ id: 'cam', start: 0, end: 1e6, zoom: 1, x: 0, y: 0 }], broll: [], captions: { ...S.p.captions, words: [] }, progress: false, graphics: S.p.graphics.map((g) => place(g, THEMES[S.p.theme], stage, voice)) } };
  const p = visuals ? laid.p : { ...laid.p, graphics: [] }, vw = cam.videoWidth, vh = cam.videoHeight;
  if (vw && (mirror.width !== vw || mirror.height !== vh)) { mirror.width = vw; mirror.height = vh; }
  if (voice) hearLive();
  if (vw) { const m = mirror.getContext('2d'); m.save(); if (facing === 'user') { m.translate(vw, 0); m.scale(-1, 1); } m.drawImage(cam, 0, 0); m.restore(); }
  const x = preview.getContext('2d'); x.save(); x.scale(0.5, 0.5);
  // Before recording, show the opening visual as it will look once it has landed.
  drawFrame(x, p, on ? t : 1.2, () => (voice ? avatarFrame(S.p.avatar, THEMES[S.p.theme], performance.now() / 1000, live) : vw && stream ? mirror : null), { exporting: true });
  if (!on && stream && !voice) {
    x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 5; x.setLineDash([20, 16]); x.beginPath(); x.ellipse(W / 2, 400, 175, 225, 0, 0, 7); x.stroke();
    x.setLineDash([]); x.fillStyle = '#fff'; x.shadowColor = '#000'; x.shadowBlur = 12; x.font = '600 34px Inter, sans-serif'; x.textAlign = 'center'; x.fillText('Keep your face here', W / 2, 160);
  }
  x.restore();
  if (on) {
    $('#elapsed').textContent = time(el) + (el * pace > total ? ' · Script finished. Tap to stop.' : '');
    const i = S.p.captions.words.findLastIndex((w) => t >= w.s);
    lineEls.forEach((s, j) => { const c = j < i ? 'past' : j === i ? 'now' : ''; if (s.className !== c) s.className = c; });
    if (lineEls[i]) { const box = $('#prompt'), y = lineEls[i].offsetTop - box.clientHeight * 0.35; box.scrollTop += (y - box.scrollTop) * 0.12; }
  }
}

// A rough live mouth so the avatar answers while you talk. The finished reel uses the full analysis instead.
function listenLive() {
  ear = new (window.AudioContext || window.webkitAudioContext)(); ear.resume().catch(() => {});
  const node = ear.createAnalyser(); node.fftSize = 1024; node.smoothingTimeConstant = 0.3;
  ear.createMediaStreamSource(stream).connect(node); heard = { node, buf: new Float32Array(1024), peak: 0.05 };
}
function hearLive() {
  let want = 0;
  if (ear && heard) {
    heard.node.getFloatTimeDomainData(heard.buf); let e = 0; for (const v of heard.buf) e += v * v;
    const level = Math.sqrt(e / heard.buf.length); heard.peak = Math.max(0.03, heard.peak * 0.998, level); want = Math.max(0, level / heard.peak - 0.08);
  }
  live = { ...live, open: live.open + (want - live.open) * 0.5, stress: live.stress + (want - live.stress) * 0.08 };
}

async function count() {
  const mine = ses; setState('counting');
  for (const n of [3, 2, 1]) {
    $('#count').textContent = n; await new Promise((r) => setTimeout(r, 800));
    if (mine !== ses || state !== 'counting') { const c = $('#count'); if (c) c.textContent = ''; return; }
  }
  $('#count').textContent = '';
  try {
    const type = (voice ? VOICE_TYPES : TYPES).find((t) => MediaRecorder.isTypeSupported(t)), parts = [];
    rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 192e3, ...(!voice && { videoBitsPerSecond: 12e6 }) });
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    // The camera can end by itself, for example when a call comes in: keep what was filmed.
    rec.onstop = () => { const kind = rec.mimeType || type || (voice ? 'audio/mp4' : 'video/mp4'); review(new File(parts, `${voice ? 'Voice' : 'Take'} ${new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}.${kind.includes('mp4') ? (voice ? 'm4a' : 'mp4') : kind.includes('ogg') ? 'ogg' : 'webm'}`, { type: kind })); };
    rec.onstart = () => { startAt = performance.now(); setState('recording'); };
    rec.start(1000);
  } catch (e) { console.error(e); setState('blocked', "Recording couldn't start. " + (voice ? 'Record a voice memo and choose it below.' : 'Film with your camera app instead.')); }
}
function stop() { if (state === 'counting') setState('ready'); else if (rec?.state === 'recording') rec.stop(); }

function review(file) {
  ses++; stopCamera(); setState('review');
  if (src) URL.revokeObjectURL(src); src = URL.createObjectURL(file);
  const v = h(voice ? 'audio' : 'video', { src, controls: true, playsinline: true, class: voice ? 'listen' : 'take' }), msg = h('p', { role: 'status' }, 'Your visuals will line up with your voice after this step.');
  $('#lens').querySelector('.take,.listen')?.remove(); $('#lens').append(v);
  const again = () => { v.remove(); script(); startCamera(); };
  const buttons = h('div', { class: 'row' }, button('Record again', again, 'quiet'), button('Use this take', () => {
    v.pause(); buttons.hidden = true; root.dataset.state = state = 'working';
    addTake(file, (m) => { msg.textContent = m; }, stage).then(close).catch((e) => {
      console.error(e); if (root.hidden) return;
      // The take is still here, so a dropped connection never loses it.
      msg.textContent = e.message + ' Your take is safe on this screen. Try again.'; buttons.hidden = false; root.dataset.state = state = 'review';
    });
  }, 'main'));
  $('#controls').replaceChildren(msg, buttons);
}
let sent = { file: null, media: null };
/** Put a recording into the open reel, with subtitles and visuals timed to its words. */
export async function addTake(file, say, stage) {
  const id = S.p.id;
  if (sent.file !== file) {
    say(location.protocol === 'https:' ? 'Sending your recording to your computer…' : 'Preparing your recording…');
    sent = { file, media: await api('media?name=' + encodeURIComponent(file.name), { method: 'POST', raw: file }) };
  }
  const m = sent.media; S.media.set(m.id, m);
  const words = m.audio ? await listen([{ mediaId: m.id, in: 0, start: 0, end: m.duration }], say) : [];
  if (S.p.id !== id) return; // another reel was opened meanwhile
  const { project, matched } = useTake(S.p, m, words), had = S.p.graphics.length;
  project.stage = stage; project.graphics = project.graphics.map((g) => place(g, THEMES[project.theme], stage, !!project.avatar && m.kind === 'audio'));
  S.sel = null; change(() => project); emit('media'); seek(0); sent = { file: null, media: null };
  toast(!words.length ? 'Take added. No speech was found, so the visuals kept their timing.'
    : had && matched < 0.35 ? 'Take added. It didn\'t match the script, so the visuals are spread evenly. Drag them into place.'
      : had ? 'Take added. Subtitles and visuals now follow your voice.' : 'Take added with subtitles. Open Suggestions to add visuals.');
}

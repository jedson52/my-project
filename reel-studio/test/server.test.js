// Runs the real server against a temporary data folder: upload, frames, encode, mix.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'reel-test-'));
process.env.REEL_DATA = dir; process.env.PORT = '0'; process.env.PHONE_PORT = '0';
const { server } = await import('../server/index.js');
const { cancelAll } = await import('../server/render.js');
const { run } = await import('../server/ffmpeg.js');
if (!server.listening) await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const phone = await import('../server/phone.js');
after(async () => { await cancelAll(); await phone.stop(); server.closeAllConnections(); server.close(); await fsp.rm(dir, { recursive: true, force: true }); });
const api = async (p, method = 'GET', body) => { const r = await fetch(base + p, { method, body }); return [r.status, await r.json()]; };
const make = async (name, args) => { const f = path.join(dir, name); await run([...args, f]); return fsp.readFile(f); };

test('upload, export and download', async () => {
  const clip = await make('a.mp4', ['-f', 'lavfi', '-i', 'testsrc=s=360x640:r=25:d=2', '-f', 'lavfi', '-i', 'sine=f=440:d=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac']);
  const song = await make('m.mp3', ['-f', 'lavfi', '-i', 'sine=f=200:d=1']);
  const jpeg = await make('f.jpg', ['-f', 'lavfi', '-i', 'color=red:s=1080x1920', '-frames:v', '1']);
  const [, m] = await api('/api/media?name=a.mp4', 'POST', clip), [, s] = await api('/api/media?name=m.mp3', 'POST', song);
  assert.equal(m.kind, 'video'); assert.ok(m.audio && Math.abs(m.duration - 2) < 0.1 && m.peaks.length >= 48);
  assert.equal(s.kind, 'audio');
  const main = [{ id: 'one', mediaId: m.id, start: 0, end: 1, in: 0, volume: 1 }, { id: 'two', mediaId: m.id, start: 1, end: 1.5, in: 1.5, volume: 1 }];
  const broll = [{ id: 'fast', mediaId: m.id, start: 0, end: 1, in: 0, speed: 2 }];
  const project = { name: 'T/e st', main, broll, music: { mediaId: s.id, volume: 0.3, duck: true, in: 0.5 } };
  const [code, job] = await api('/api/render', 'POST', JSON.stringify({ project, duration: 2, fps: 30 }));
  assert.equal(code, 200, job.error);
  for (const [id, n] of [['one', 30], ['two', 15], ['fast', 30]]) assert.ok(Math.abs(job.clips[id] - n) <= 1, `${id}: ${job.clips[id]}`);
  assert.equal((await fetch(`${base}/api/render/${job.id}/frame/one/1`)).status, 200);
  assert.equal((await fetch(`${base}/api/render/${job.id}/frame/one/..%2f1`)).status, 404);
  for (let i = 0; i < 6; i++) assert.equal((await api(`/api/render/${job.id}/frames`, 'POST', Buffer.concat(Array(10).fill(jpeg))))[0], 200);
  const [status, out] = await api(`/api/render/${job.id}/finish`, 'POST');
  assert.equal(status, 200, out.error); assert.match(out.file, /^t-e-st-/);
  const { log } = await run(['-i', path.join(dir, 'exports', out.file)], { allowFail: true });
  assert.match(log, /h264.*1080x1920/); assert.match(log, /aac/); assert.match(log, /Duration: 00:00:02\.0/);
  assert.deepEqual(await fsp.readdir(path.join(dir, 'tmp')), []);
});
test('a voice recording gets mouth movement, kept until it is deleted', async () => {
  const wav = await make('v.wav', ['-f', 'lavfi', '-i', 'sine=f=300:d=1', '-af', 'apad=pad_dur=1']);
  const [, m] = await api('/api/media?name=v.wav', 'POST', wav), [code, frames] = await api(`/api/media/${m.id}/mouth`);
  assert.equal(m.kind, 'audio'); assert.equal(code, 200); assert.ok(Math.abs(frames.length / 4 - m.duration * 30) <= 1);
  assert.ok(frames[15 * 4] > 30, 'open while sounding'); assert.equal(frames[50 * 4], 0, 'shut in silence');
  assert.ok((await api('/api/media'))[1].every((x) => x.kind), 'the library lists only media');
  await api('/api/media/' + m.id, 'DELETE');
  assert.ok(!(await fsp.readdir(path.join(dir, 'media'))).some((f) => f.startsWith(m.id)));
  assert.equal((await api('/api/media/none/mouth'))[0], 404);
});
test('bad uploads are refused with a reason', async () => {
  const [status, body] = await api('/api/media?name=x.txt', 'POST', 'hello');
  assert.equal(status, 415); assert.match(body.error, /can read/);
  // A playlist must not be able to pull in other files.
  assert.ok((await api('/api/media?name=x.m3u8', 'POST', '#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1:1/x.ts\n'))[0] >= 400);
});
test('only this app can call the server, and files stay inside their folders', async () => {
  assert.equal((await fetch(base + '/api/projects', { headers: { origin: 'https://evil.example' } })).status, 403);
  const raw = (p, host) => new Promise((ok) => http.get({ port: server.address().port, host: '127.0.0.1', path: p, headers: { host } }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(await raw('/', 'evil.example'), 403);
  for (const p of ['/media/..%2fprojects', '/..%2fpackage.json', '/media/%2e%2e/%2e%2e/etc/passwd', '/%zz']) assert.ok([400, 404].includes(await raw(p, 'localhost')), p);
  assert.equal((await api('/api/projects/..%2fx', 'PUT', '{"id":"../x"}'))[0], 400);
});
test('projects save and load', async () => {
  assert.equal((await api('/api/projects/abcd', 'PUT', '{"id":"abcd","name":"Hi"}'))[0], 200);
  assert.equal((await api('/api/projects/abcd'))[1].name, 'Hi'); assert.equal((await api('/api/projects'))[1].length, 1);
  assert.equal((await api('/api/projects/none'))[0], 404);
});
test('an older copy cannot overwrite a newer one', async () => {
  const put = (rev, name) => api('/api/projects/sync', 'PUT', JSON.stringify({ id: 'sync', rev, name }));
  assert.equal((await put(0, 'a'))[1].rev, 1); assert.equal((await put(1, 'b'))[1].rev, 2);
  assert.equal((await put(1, 'stale'))[0], 409); assert.equal((await api('/api/projects/sync'))[1].name, 'b');
  const both = await Promise.all([put(2, 'x'), put(2, 'y')]);
  assert.deepEqual(both.map(([c]) => c).sort(), [200, 409]);
  assert.equal((await api('/api/projects/sync/rev'))[1].rev, 3);
});
test('phone access needs the paired key and ends when switched off', async () => {
  const [code, st] = await api('/api/phone', 'POST');
  if (code === 409) return; // no network on this machine
  const url = new URL(st.urls[0]), go = (p, headers = {}, method = 'GET') => new Promise((ok, no) => https.request({ host: '127.0.0.1', port: url.port, path: p, method, headers: { host: url.host, ...headers }, rejectUnauthorized: false, agent: false }, (r) => { r.resume(); ok(r); }).on('error', no).end());
  assert.match(st.qr, /<svg/);
  assert.equal((await go('/api/projects')).statusCode, 401); assert.equal((await go('/')).statusCode, 401);
  assert.equal((await go('/pair?key=wrong')).statusCode, 403);
  const paired = await go(url.pathname + url.search), cookie = paired.headers['set-cookie'][0].split(';')[0];
  assert.match(paired.headers['set-cookie'][0], /HttpOnly; Secure/);
  assert.equal((await go('/api/projects', { cookie })).statusCode, 200);
  assert.equal((await go('/api/projects', { cookie, host: 'evil.example' })).statusCode, 403);
  assert.equal((await go('/api/projects', { cookie, origin: 'https://evil.example' })).statusCode, 403);
  assert.equal((await go('/api/phone', { cookie })).statusCode, 404, 'a phone cannot hand out access');
  await api('/api/phone', 'DELETE'); await assert.rejects(go('/api/projects', { cookie }));
  const again = (await api('/api/phone', 'POST'))[1]; assert.notEqual(new URL(again.urls[0]).search, url.search);
});
test('recordings without a length, and iPhone HDR, are converted', async () => {
  const webm = await make('p.webm', ['-f', 'lavfi', '-i', 'testsrc=s=360x640:r=30:d=1.5', '-c:v', 'libvpx', '-deadline', 'realtime', '-live', '1', '-f', 'webm']);
  const [, m] = await api('/api/media?name=rec.webm', 'POST', webm);
  assert.ok(Math.abs(m.duration - 1.5) < 0.1, `length ${m.duration}`); assert.ok(m.small);
  const hlg = await make('h.mp4', ['-f', 'lavfi', '-i', 'color=0x808080:s=360x640:r=30:d=0.5', '-pix_fmt', 'yuv420p10le', '-c:v', 'libx264', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc']);
  const [code, h] = await api('/api/media?name=h.mp4', 'POST', hlg);
  assert.equal(code, 200, h.error);
  const { log } = await run(['-i', path.join(dir, 'media', h.file)], { allowFail: true });
  assert.match(log, /Video: h264/); assert.doesNotMatch(log, /arib-std-b67|yuv420p10/);
});

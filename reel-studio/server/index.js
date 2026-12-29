import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as media from './media.js';
import { mouth } from './mouth.js';
import * as asr from './transcribe.js';
import * as render from './render.js';
import * as phone from './phone.js';

const ROOT = path.join(import.meta.dirname, '..'), PORT = +(process.env.PORT ?? 4400);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.svg': 'image/svg+xml' };
const fail = (msg, status) => Object.assign(new Error(msg), { status });
const projectFile = (id) => { if (!media.ID.test(id)) throw fail('Bad project id.', 400); return path.join(media.DATA, 'projects', id + '.json'); };

function send(res, body, status = 200) {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(s) }).end(s);
}
async function json(req) {
  const parts = []; let n = 0;
  for await (const b of req) { if ((n += b.length) > 2e7) throw fail('Request too large.', 413); parts.push(b); }
  try { return JSON.parse(Buffer.concat(parts)); } catch { throw fail('Invalid JSON.', 400); }
}
async function file(req, res, base, rel, headers = {}) {
  const full = path.resolve(base, '.' + path.sep + rel);
  if (!full.startsWith(path.resolve(base) + path.sep)) throw fail('Not found.', 404);
  const st = await fsp.stat(full).catch(() => null);
  if (!st?.isFile()) throw fail('Not found.', 404);
  headers = { 'content-type': TYPES[path.extname(full)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache', ...headers };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let from = 0, to = st.size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    from = m[1] ? +m[1] : Math.max(0, st.size - +m[2]); if (m[1] && m[2]) to = Math.min(to, +m[2]);
    if (from > to) return res.writeHead(416, { 'content-range': `bytes */${st.size}` }).end();
    status = 206; headers['content-range'] = `bytes ${from}-${to}/${st.size}`;
  }
  res.writeHead(status, { ...headers, 'content-length': st.size ? to - from + 1 : 0 });
  if (req.method === 'HEAD' || !st.size) return res.end();
  fs.createReadStream(full, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
}

async function route(req, res, local) {
  const url = new URL(req.url, 'http://localhost'), parts = decodeURIComponent(url.pathname).split('/').filter(Boolean);
  const [top, name, id, sub, ...rest] = parts, is = (m, n) => req.method === m && name === n;
  if (top !== 'api') {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail('Not found.', 404);
    const under = parts.slice(1).join('/');
    if (top === 'media') return file(req, res, path.join(media.DATA, 'media'), under, { 'cache-control': 'max-age=31536000, immutable' });
    if (top === 'exports') return file(req, res, path.join(media.DATA, 'exports'), under, { 'content-disposition': `attachment; filename="${path.basename(under)}"` });
    if (top === 'fonts') return file(req, res, path.join(ROOT, 'node_modules/@fontsource'), under, { 'cache-control': 'max-age=86400' });
    return file(req, res, path.join(ROOT, 'public'), parts.join('/') || 'index.html');
  }
  if (name === 'projects') {
    if (req.method === 'GET' && !id) {
      const dir = path.join(media.DATA, 'projects');
      const all = await Promise.all((await fsp.readdir(dir)).filter((f) => f.endsWith('.json')).map(async (f) => {
        const [p, st] = await Promise.all([fsp.readFile(path.join(dir, f), 'utf8').then(JSON.parse), fsp.stat(path.join(dir, f))]);
        return { id: p.id, name: p.name, updated: st.mtimeMs };
      }));
      return send(res, all.sort((a, b) => b.updated - a.updated));
    }
    const f = projectFile(id || '');
    if (req.method === 'GET' && sub === 'rev') return send(res, { rev: await revision(f) });
    if (req.method === 'GET') return send(res, JSON.parse(await fsp.readFile(f, 'utf8').catch(() => { throw fail('Reel not found.', 404); })));
    if (req.method === 'PUT') {
      const body = await json(req);
      if (body.id !== id) throw fail('Project id mismatch.', 400);
      return send(res, { rev: await locked(id, async () => {
        const now = await revision(f);
        // The computer and phone can have the same reel open; never let an old copy overwrite a newer one.
        if (now !== null && now !== (body.rev || 0)) throw fail('This reel was changed on another device.', 409);
        body.rev = (now || 0) + 1;
        const tmp = `${f}.${process.hrtime.bigint()}.tmp`; // write then rename, so a crash can't leave half a project
        await fsp.writeFile(tmp, JSON.stringify(body)); await fsp.rename(tmp, f);
        return body.rev;
      }) });
    }
    if (req.method === 'DELETE') { await fsp.rm(f, { force: true }); return send(res, { ok: true }); }
  }
  if (name === 'phone' && local) {
    if (req.method === 'GET') return send(res, await phone.status());
    if (req.method === 'POST') return send(res, await phone.start(+(process.env.PHONE_PORT ?? PORT + 1)));
    if (req.method === 'DELETE') return send(res, await phone.stop());
  }
  if (is('POST', 'media')) return send(res, await media.add(req, url.searchParams.get('name') || 'file'));
  if (is('GET', 'media') && sub === 'mouth') {
    const m = await media.get(id);
    if (!m?.audio) throw fail('That file has no sound.', 404);
    return send(res, await mouth(m));
  }
  if (is('GET', 'media')) return send(res, await media.list());
  if (is('DELETE', 'media')) { await media.remove(id); return send(res, { ok: true }); }
  if (is('GET', 'speech')) return send(res, asr.status());
  if (is('POST', 'transcribe')) {
    const b = await json(req), m = await media.get(b.mediaId);
    if (!m?.audio) throw fail('That clip has no sound to transcribe.', 400);
    return send(res, { words: await asr.transcribe(m, Math.max(0, +b.from || 0), Math.min(600, +b.length || m.duration)) });
  }
  if (name === 'render') {
    if (req.method === 'POST' && !id) return send(res, await render.begin(await json(req)));
    if (req.method === 'GET' && sub === 'frame') { const f = render.framePath(id, rest[0], rest[1]); return file(req, res, path.dirname(f), path.basename(f)); }
    if (req.method === 'POST' && sub === 'frames') { await render.frames(id, req); return send(res, { ok: true }); }
    if (req.method === 'POST' && sub === 'finish') return send(res, await render.finish(id));
    if (req.method === 'DELETE') { await render.cancel(id); return send(res, { ok: true }); }
  }
  throw fail('Not found.', 404);
}

const revision = (f) => fsp.readFile(f, 'utf8').then((s) => JSON.parse(s).rev || 0, () => null);
const locks = new Map(); // one save at a time per reel
function locked(id, fn) {
  const next = (locks.get(id) || Promise.resolve()).then(fn), tail = next.catch(() => {});
  locks.set(id, tail); tail.then(() => { if (locks.get(id) === tail) locks.delete(id); });
  return next;
}

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
export const server = http.createServer((req, res) => {
  // Only this computer's own pages may talk to the app: blocks other websites and DNS rebinding.
  const origin = req.headers.origin;
  if (!LOCAL.test(req.headers.host || '') || (origin && origin !== `http://${req.headers.host}`)) return send(res, { error: 'Forbidden.' }, 403);
  handle(req, res, true);
});
function handle(req, res, local) {
  route(req, res, local).catch((e) => {
    if (!e.status) console.error(e);
    if (res.headersSent) res.destroy(); else send(res, { error: e instanceof URIError ? 'Bad address.' : e.message }, e.status || (e instanceof URIError ? 400 : 500));
  });
}
phone.setHandler((req, res) => handle(req, res, false));
server.requestTimeout = 0; // large uploads

await media.setup();
// Leftovers from an interrupted run.
for (const f of await fsp.readdir(path.join(media.DATA, 'tmp'))) await fsp.rm(path.join(media.DATA, 'tmp', f), { recursive: true, force: true });
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try: PORT=${PORT + 1} npm start` : e.message); process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Reel Studio is running at http://localhost:${server.address().port}`));

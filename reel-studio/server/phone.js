// Phone access over the home network. Off until switched on from the computer; every request needs the paired key.
// HTTPS is required: phones only give a web page the camera on a secure address.
import https from 'node:https';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, timingSafeEqual, X509Certificate } from 'node:crypto';
import QRCode from 'qrcode';
import selfsigned from 'selfsigned';
import { DATA } from './media.js';

const FILE = path.join(DATA, 'phone.json');
let server = null, conf = null, handler;
export const setHandler = (fn) => { handler = fn; };

/** This computer's addresses on local networks, most likely first. Virtual adapters go last. */
export function addresses(ifaces = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifaces)) for (const a of list) {
    if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
    const virtual = /docker|veth|br-|vmnet|vbox|virtual|vethernet|utun|tun|tap|wsl|tailscale/i.test(name);
    out.push({ ip: a.address, rank: (virtual ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2) });
  }
  return out.sort((a, b) => a.rank - b.rank).map((x) => x.ip);
}

async function configure(ips) {
  conf ||= await fsp.readFile(FILE, 'utf8').then(JSON.parse, () => ({}));
  conf.key ||= randomBytes(18).toString('base64url');
  const cert = conf.cert && new X509Certificate(conf.cert);
  if (!cert || ips.some((ip) => !cert.checkIP(ip)) || new Date(cert.validTo) < Date.now() + 864e5) {
    const made = await selfsigned.generate([{ name: 'commonName', value: 'Reel Studio' }], {
      keySize: 2048, algorithm: 'sha256', notAfterDate: new Date(Date.now() + 800 * 864e5),
      extensions: [{ name: 'basicConstraints', cA: false }, { name: 'extKeyUsage', serverAuth: true }, { name: 'subjectAltName', altNames: ips.map((ip) => ({ type: 7, ip })) }],
    });
    conf.cert = made.cert; conf.priv = made.private;
  }
  await fsp.writeFile(FILE, JSON.stringify(conf), { mode: 0o600 });
}

const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const page = (res, status, body, headers = {}) => res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...headers })
  .end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Reel Studio</title><body style="font:17px/1.5 system-ui;padding:32px;background:#111312;color:#f1f4f2">${body}`);

function gate(req, res) {
  const host = (req.headers.host || '').replace(/:\d+$/, '');
  if (!addresses().includes(host) && host !== '127.0.0.1') return page(res, 403, 'Forbidden.');
  const url = new URL(req.url, 'https://phone');
  if (url.pathname === '/pair') {
    if (!same(url.searchParams.get('key') || '', conf.key)) return page(res, 403, 'This code has expired. Scan the new one on your computer.');
    // A page rather than a redirect, so the key leaves the address bar and the cookie is stored first.
    return page(res, 200, 'Opening Reel Studio…<script>location.replace("/")</script>', { 'set-cookie': `reel=${conf.key}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`, 'referrer-policy': 'no-referrer' });
  }
  const cookie = /(?:^|;\s*)reel=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '';
  if (!same(cookie, conf.key)) return page(res, 401, 'This phone isn\'t connected yet. On your computer, press <b>Use on phone</b> and scan the code.');
  if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) return page(res, 403, 'Forbidden.');
  handler(req, res);
}

export async function status() {
  if (!server) return { on: false };
  const port = server.address().port, urls = addresses().map((ip) => `https://${ip}:${port}/pair?key=${conf.key}`);
  return { on: true, urls, qr: urls[0] && await QRCode.toString(urls[0], { type: 'svg', margin: 2 }) };
}
export async function start(port) {
  if (!server) {
    const ips = addresses();
    if (!ips.length) throw Object.assign(new Error("This computer isn't on a network. Connect it to the same Wi-Fi as your phone and try again."), { status: 409 });
    await configure(ips);
    const s = https.createServer({ key: conf.priv, cert: conf.cert }, gate);
    s.requestTimeout = 0;
    await new Promise((ok, no) => { s.once('error', (e) => no(e.code === 'EADDRINUSE' ? Object.assign(new Error(`Port ${port} is in use by another program.`), { status: 409 }) : e)); s.listen(port, '0.0.0.0', ok); });
    server = s;
  }
  return status();
}
/** Turns access off and forgets every paired phone. */
export async function stop() {
  if (server) { const s = server; server = null; s.close(); s.closeAllConnections(); }
  if (conf) { conf.key = null; await fsp.writeFile(FILE, JSON.stringify(conf), { mode: 0o600 }); }
  return { on: false };
}

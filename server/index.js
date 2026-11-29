'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '127.0.0.1';
const KEY = process.env.MAILPULSE_KEY || '';
const FILE = process.env.DATA_FILE || path.join(__dirname, 'events.json');
const TTL = 7 * 24 * 60 * 60 * 1000;
const MAX_RECORDS = 1000;
const notice = fs.readFileSync(path.join(__dirname, 'notice.png'));
if (!['127.0.0.1', '::1'].includes(HOST) && KEY.length < 24) {
  throw new Error('Set MAILPULSE_KEY to a random secret of at least 24 characters for public hosting.');
}
let records = new Map(fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : []);

// Commit to disk before publishing the updated in-memory state.
function commit(next) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify([...next], null, 2), { mode: 0o600 });
  fs.renameSync(FILE + '.tmp', FILE);
  records = next;
}
function update(id, value) {
  const next = new Map(records);
  if (value === null) next.delete(id); else next.set(id, value);
  commit(next);
}
function prune() {
  const next = new Map([...records].filter(([, r]) => Date.now() - r.created < TTL));
  if (next.size !== records.size) commit(next);
}
function equal(a, b) {
  const x = Buffer.from(a || ''), y = Buffer.from(b || '');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(value === undefined ? undefined : JSON.stringify(value));
}
function summary(r) {
  return { sentAt: r.sentAt, draftLoads: r.draftLoads, first: r.first, count: r.count };
}
function handle(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const method = req.method;
  prune();

  if (method === 'GET' && ['/', '/health'].includes(pathname)) {
    return send(res, 200, { service: 'MailPulse', version: '4.0.0', status: 'online' });
  }
  if (method === 'POST' && pathname === '/events') {
    if (KEY && !equal(req.headers.authorization, `Bearer ${KEY}`)) return send(res, 401, { error: 'Invalid setup key' });
    if (records.size >= MAX_RECORDS) return send(res, 429, { error: 'Receipt limit reached' });
    const id = crypto.randomUUID(), secret = crypto.randomBytes(32).toString('hex');
    const r = { secret, created: Date.now(), sentAt: null, draftLoads: 0, first: null, count: 0 };
    update(id, r);
    return send(res, 201, { id, secret, ...summary(r) });
  }
  const image = pathname.match(/^\/image\/([a-f0-9-]{36})$/);
  if (image && ['GET', 'HEAD'].includes(method)) {
    const id = image[1], r = records.get(id);
    // Only count GETs. Never call a draft image load an email open.
    if (r && method === 'GET') {
      const next = r.sentAt
        ? { ...r, first: r.first || new Date().toISOString(), count: r.count + 1 }
        : { ...r, draftLoads: r.draftLoads + 1 };
      update(id, next);
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': notice.length });
    return res.end(method === 'HEAD' ? undefined : notice);
  }
  const event = pathname.match(/^\/events\/([a-f0-9-]{36})(\/sent)?$/);
  if (event) {
    const id = event[1], r = records.get(id);
    if (!r || !equal(req.headers.authorization, `Bearer ${r.secret}`)) return send(res, 404, { error: 'Receipt unavailable' });
    if (event[2] && method === 'POST') {
      // The sender explicitly marks the actual send; this is not delivery verification.
      if (!r.sentAt) update(id, { ...r, sentAt: new Date().toISOString() });
      return send(res, 200, summary(records.get(id)));
    }
    if (!event[2] && method === 'GET') return send(res, 200, summary(r));
    if (!event[2] && method === 'DELETE') { update(id, null); return send(res, 204); }
  }
  return send(res, 404, { error: 'Route not found' });
}
const server = http.createServer((req, res) => {
  try { handle(req, res); }
  catch (error) {
    console.error('Request failed:', error.code || error.name);
    if (!res.headersSent) send(res, 500, { error: 'Server error' }); else res.end();
  }
});
setInterval(() => { try { prune(); } catch { console.error('Cleanup failed'); } }, 60000).unref();
server.listen(PORT, HOST, () => console.log(`MailPulse V4 online at http://${HOST}:${server.address().port}`));

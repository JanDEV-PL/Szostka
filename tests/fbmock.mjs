// Minimal Firebase RTDB REST imitation for tests (GET/PUT/PATCH/POST/DELETE on /path.json).
import http from 'http';
const root = {};
const seg = (url) => decodeURIComponent(new URL(url, 'http://x').pathname).replace(/\.json$/, '').split('/').filter(Boolean);
const get = (p) => p.reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), root) ?? null;
function set(p, v) {
  let n = root;
  for (const k of p.slice(0, -1)) n = n[k] ??= {};
  if (v === null) delete n[p.at(-1)]; else n[p.at(-1)] = v;
}
const writeOnce = (p) => (p.length === 3 && p[0] === 'classes' && p[2] === 'info') || (p.length === 4 && p[2] === 'sets');
let seq = 0;
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,PATCH,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.end();
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const p = seg(req.url);
    const send = (code, v) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (req.method === 'GET') return send(200, get(p));
    if (req.method === 'POST') { const id = '-N' + (++seq).toString().padStart(6, '0'); return send(200, set([...p, id], JSON.parse(body)) ?? { name: id }); }
    if (writeOnce(p) && get(p) !== null) return send(401, { error: 'Permission denied' });
    if (req.method === 'PUT') { set(p, JSON.parse(body)); return send(200, JSON.parse(body)); }
    if (req.method === 'PATCH') { set(p, { ...(get(p) || {}), ...JSON.parse(body) }); return send(200, JSON.parse(body)); }
    if (req.method === 'DELETE') { set(p, null); return send(200, null); }
    send(405, {});
  });
}).listen(9876, () => console.log('mock on 9876'));

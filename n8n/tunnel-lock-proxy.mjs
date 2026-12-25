import http from 'node:http';
import crypto from 'node:crypto';

const LISTEN_PORT = 5679;
const TARGET_HOST = '127.0.0.1';
const TARGET_PORT = 5678;
const SECRET = process.env.N8N_WEBHOOK_SECRET || '';
if (SECRET.length < 16) {
  console.error('N8N_WEBHOOK_SECRET must be set to at least 16 characters. Refusing to start.');
  process.exit(1);
}
const ALLOWED_PATHS = new Set([
  '/webhook/force-racing-lead',
  '/webhook/force-racing-social-publish'
]);

function secretMatches(provided) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(SECRET, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '').split('?')[0];
  if (req.method !== 'POST' || !ALLOWED_PATHS.has(urlPath) || !secretMatches(req.headers['x-force-webhook-secret'])) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
    return;
  }

  const proxyReq = http.request(
    {
      hostname: TARGET_HOST,
      port: TARGET_PORT,
      path: req.url,
      method: req.method,
      headers: req.headers
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'n8n unreachable' }));
  });

  req.pipe(proxyReq, { end: true });
});

server.listen(LISTEN_PORT, '127.0.0.1', () => {
  console.log(`Tunnel hard-lock proxy listening on http://127.0.0.1:${LISTEN_PORT} -> http://${TARGET_HOST}:${TARGET_PORT}`);
});

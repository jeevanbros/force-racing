import { HttpError, json, secure, background } from './core.js';
import { publicConfig } from './settings.js';
import { submit, googleForm } from './submissions.js';
import { webhook, housekeeping } from './telegram.js';
import { adminApi, adminPage } from './admin.js';
import { botApi } from './bot.js';
import { chatApi } from './chat.js';
import { handleTrackAnalytics } from './analytics.js';

export function formatDriveUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (url.startsWith('data:image/')) return url;
  const matchFile = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchFile && matchFile[1]) {
    return `https://drive.google.com/thumbnail?id=${matchFile[1]}&sz=w1200`;
  }
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId && matchId[1]) {
    return `https://drive.google.com/thumbnail?id=${matchId[1]}&sz=w1200`;
  }
  return url;
}

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>404 — Page Not Found | Force Racing</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #090b10; color: #f4f6fa; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; padding: 24px; }
    main { max-width: 560px; width: 100%; border: 1px solid rgba(255,255,255,0.14); border-radius: 12px; padding: 36px 28px; background: #10141d; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
    .eyebrow { font-size: 0.78rem; letter-spacing: 0.16em; text-transform: uppercase; color: #ff1801; font-weight: 700; margin: 0 0 12px; }
    h1 { font-size: clamp(2rem, 5vw, 3rem); line-height: 1.05; margin: 0 0 14px; }
    p { color: #b7c0d1; line-height: 1.6; margin: 0 0 24px; }
    a { display: inline-block; padding: 12px 20px; border-radius: 8px; background: #ff1801; color: #ffffff; text-decoration: none; font-weight: 700; }
    a:hover { background: #d90429; }
  </style>
</head>
<body>
  <main>
    <p class="eyebrow">Error 404 // Off Track</p>
    <h1>Page Not Found</h1>
    <p>The telemetry route or page you requested does not exist or has been moved.</p>
    <a href="/">Return to Force Racing Home</a>
  </main>
</body>
</html>`;

async function notFoundResponse(request, env) {
  try {
    const notFoundUrl = new URL('/404.html', request.url);
    const asset = await env.ASSETS.fetch(new Request(notFoundUrl, { method: request.method, headers: request.headers }));
    if (asset && asset.status === 200) {
      return new Response(request.method === 'HEAD' ? null : asset.body, {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
  } catch {}
  return new Response(request.method === 'HEAD' ? null : NOT_FOUND_HTML, {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}

export async function route(request, env, ctx) {
  const url = new URL(request.url), path = url.pathname;
  if (path === '/admin' || path.startsWith('/admin/')) return adminPage(request, env);
  if (path.startsWith('/api/admin/')) return adminApi(request, env, ctx);
  if (path.startsWith('/api/bot/')) { const res = await botApi(request, env, ctx); res.headers.set('Cache-Control', 'no-store'); res.headers.set('X-Robots-Tag', 'noindex, nofollow'); return res; }
  if (path === '/api/chat' || path.startsWith('/api/chat/')) { const res = await chatApi(request, env, ctx); res.headers.set('Cache-Control', 'no-store'); return res; }
  if (path === '/api/public/config' && request.method === 'GET') return json(await publicConfig(env, request));

  // Real-Time Visitor & Engagement Analytics
  if (path === '/api/analytics/track') return handleTrackAnalytics(request, env, ctx);

  if (path === '/api/submissions' && request.method === 'POST') return submit(request, env, ctx);
  if (path === '/api/integrations/google-forms' && request.method === 'POST') return googleForm(request, env, ctx);
  if (path === '/api/telegram/webhook' && request.method === 'POST') return webhook(request, env, ctx);
  if (path.startsWith('/api/')) throw new HttpError(404, 'API route not found.');
  if (!['GET', 'HEAD'].includes(request.method)) throw new HttpError(405, 'Method not allowed.', { Allow: 'GET, HEAD' });
  const assetResponse = await env.ASSETS.fetch(request);
  if (assetResponse.status === 404) return notFoundResponse(request, env);
  return assetResponse;
}
export default {
  async fetch(request, env, ctx) {
    let response;
    try { response = await route(request, env, ctx); }
    catch (error) {
      if (error instanceof HttpError) response = json({ ok: false, error: error.message }, error.status, error.headers);
      else {
        // Never log requests, passwords, Telegram URLs, upstream errors or PII.
        console.error('The service could not complete a request.');
        response = json({ ok: false, error: 'The service is temporarily unavailable. Please retry; do not assume your request was received.' }, 503);
      }
    }
    const pathname = new URL(request.url).pathname;
    return secure(response, request, { admin: pathname.startsWith('/admin') || pathname.startsWith('/api/admin/'), env });
  },
  scheduled(event, env, ctx) { background(ctx, housekeeping(env)); }
};

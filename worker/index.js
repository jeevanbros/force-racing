import { HttpError, json, secure, background } from './core.js';
import { publicConfig } from './settings.js';
import { submit, googleForm } from './submissions.js';
import { webhook, housekeeping } from './telegram.js';
import { adminApi, adminPage } from './admin.js';
import { 
  requestCheckerAccess, 
  handleCheckerStatus,
  handleCheckerDiag,
  handleAdminDecision, 
  handleCheckerLogin, 
  handleCheckerLogout, 
  handleTrackAnalytics 
} from './checker-auth.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400'
};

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
  if (path === '/api/public/config' && request.method === 'GET') return json(await publicConfig(env, request));
  if (path === '/api/verify') {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'GET') {
      return json({ ok: false, error: 'Method not allowed.' }, 405, { ...CORS_HEADERS, Allow: 'GET, OPTIONS' });
    }
    const rawInput = (url.searchParams.get('pass') || '').trim();
    if (!rawInput) return json({ ok: false, error: 'Pass parameter required.' }, 400, CORS_HEADERS);

    // Normalize input: strip leading #, "pass", "id", punctuation, and spaces around dashes
    let clean = rawInput.replace(/^(pass\s*#?|id\s*#?|#)\s*/i, '').replace(/[.,;:!?]+$/, '').trim();
    clean = clean.replace(/\s*-\s*/g, '-');
    const upperClean = clean.toUpperCase();
    const withSimPrefix = upperClean.startsWith('FR26-SIM-') ? upperClean : ('FR26-SIM-' + upperClean);
    const withFrPrefix = upperClean.startsWith('FR-') ? upperClean : ('FR-' + upperClean);
    const phoneDigits = rawInput.replace(/\D/g, '');
    const emailLower = rawInput.toLowerCase();

    let row = null;
    try {
      // Comprehensive match in D1 database:
      // 1. Exact raw reference
      // 2. Cleaned uppercase reference
      // 3. Prepend FR26-SIM-
      // 4. Prepend FR-
      // 5. Partial wildcard match
      // 6. External ID
      // 7. Email address
      // 8. Phone number digits
      row = await env.DB.prepare(`
        SELECT reference AS passId, name, organization, email, phone, answers_json, created_at 
        FROM submissions 
        WHERE UPPER(reference) = ? 
           OR UPPER(reference) = ? 
           OR UPPER(reference) = ? 
           OR UPPER(reference) = ?
           OR UPPER(reference) LIKE ?
           OR UPPER(external_id) = ?
           OR LOWER(email) = ?
           OR (length(?) >= 7 AND replace(replace(replace(replace(phone, ' ', ''), '-', ''), '+', ''), '(', '') LIKE ?)
        ORDER BY created_at DESC LIMIT 1
      `).bind(
        rawInput.toUpperCase(),
        upperClean,
        withSimPrefix,
        withFrPrefix,
        upperClean.length >= 6 ? ('%' + upperClean + '%') : '__NO_SHORT_WILDCARD__',
        upperClean,
        emailLower,
        phoneDigits,
        '%' + (phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits) + '%'
      ).first();

      if (row && row.answers_json) {
        try {
          const ans = JSON.parse(row.answers_json);
          Object.assign(row, ans);
          if (ans.screenshotBase64 && !row.screenshotUrl) {
            row.screenshotUrl = ans.screenshotBase64;
          }
        } catch(e) {}
      }
    } catch (e) {}

    // Check Google Apps Script for live Google Sheet / Drive proof & full registration details
    const queryPass = row ? row.passId : (upperClean.startsWith('FR') ? upperClean : withSimPrefix);
    try {
      const scriptUrl = 'https://script.google.com/macros/s/AKfycbyD9CNFpiQo41pQn1KARMFg1G03iMlkfumR6hFYWBZpCDDAahlCFej90HHjMrojlwtw/exec?action=verify&pass=' + encodeURIComponent(queryPass);
      const scriptRes = await fetch(scriptUrl, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
      if (scriptRes.ok) {
        const scriptData = await scriptRes.json();
        if (scriptData && scriptData.status === 'found') {
          const merged = Object.assign({}, row || {}, scriptData);
          if (merged.driveUrl) merged.driveUrl = formatDriveUrl(merged.driveUrl);
          if (merged.screenshotUrl) merged.screenshotUrl = formatDriveUrl(merged.screenshotUrl);
          return json({ ok: true, status: 'found', record: merged }, 200, CORS_HEADERS);
        }
      }
    } catch (err) {}

    // Fallback: If not found yet and rawInput is different from queryPass, try rawInput with Google Apps Script
    if (!row && rawInput.trim() !== queryPass) {
      try {
        const scriptUrl2 = 'https://script.google.com/macros/s/AKfycbyD9CNFpiQo41pQn1KARMFg1G03iMlkfumR6hFYWBZpCDDAahlCFej90HHjMrojlwtw/exec?action=verify&pass=' + encodeURIComponent(rawInput.trim());
        const scriptRes2 = await fetch(scriptUrl2, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
        if (scriptRes2.ok) {
          const scriptData2 = await scriptRes2.json();
          if (scriptData2 && scriptData2.status === 'found') {
            if (scriptData2.driveUrl) scriptData2.driveUrl = formatDriveUrl(scriptData2.driveUrl);
            if (scriptData2.screenshotUrl) scriptData2.screenshotUrl = formatDriveUrl(scriptData2.screenshotUrl);
            return json({ ok: true, status: 'found', record: scriptData2 }, 200, CORS_HEADERS);
          }
        }
      } catch (err) {}
    }

    if (row) {
      if (row.driveUrl) row.driveUrl = formatDriveUrl(row.driveUrl);
      if (row.screenshotUrl) row.screenshotUrl = formatDriveUrl(row.screenshotUrl);
      return json({ ok: true, status: 'found', record: row }, 200, CORS_HEADERS);
    }
    return json({ ok: false, status: 'not_found' }, 404, CORS_HEADERS);
  }
  // Pass Checker Access Control & Authentication
  if (path === '/api/checker/request-access') return requestCheckerAccess(request, env, ctx);
  if (path === '/api/checker/status') return handleCheckerStatus(request, env, ctx);
  if (path === '/api/checker/diag') return handleCheckerDiag(request, env, ctx);
  if (path === '/api/checker/decision') return handleAdminDecision(request, env, ctx);
  if (path === '/api/checker/login') return handleCheckerLogin(request, env, ctx);
  if (path === '/api/checker/logout') return handleCheckerLogout(request, env, ctx);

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

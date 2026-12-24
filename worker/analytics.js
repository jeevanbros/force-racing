import { json, readBody, parseJSON, now } from './core.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400'
};

export async function handleTrackAnalytics(request, env, ctx) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405, CORS_HEADERS);
  let body = {};
  try { body = parseJSON(await readBody(request, 2048, false)); } catch {}

  const ip = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '127.0.0.1';
  const country = request.headers.get('cf-ipcountry') || '';
  const userAgent = request.headers.get('user-agent') || '';
  const path = String(body.path || '/').slice(0, 200);
  const duration = Math.min(86400, Math.max(0, parseInt(body.durationSeconds, 10) || 0));
  const scroll = Math.min(100, Math.max(0, parseInt(body.maxScrollPercent, 10) || 0));
  const time = now();

  if (env.DB && typeof env.DB.prepare === 'function') {
    try {
      await env.DB.prepare(`
        INSERT INTO site_analytics (id, ip, path, country, user_agent, duration_seconds, max_scroll_percent, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(crypto.randomUUID(), ip, path, country, userAgent, duration, scroll, time).run();
    } catch (dbErr) {
      console.warn('Analytics DB insert warning:', dbErr);
    }
  }

  return json({ ok: true }, 200, CORS_HEADERS);
}

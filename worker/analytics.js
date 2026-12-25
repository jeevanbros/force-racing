import { json, readBody, parseJSON, now, rate, sha } from './core.js';

const ALLOWED_ORIGINS = new Set(['https://forceracing.in', 'https://force-racing.force-racing.workers.dev']);

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allow = ALLOWED_ORIGINS.has(origin) ? origin : 'https://forceracing.in';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

export async function handleTrackAnalytics(request, env, ctx) {
  const headers = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405, headers);
  await rate(env, request, 'analytics', 60, 60);
  let body = {};
  try { body = parseJSON(await readBody(request, 2048, false)); } catch {}

  const rawIp = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '127.0.0.1';
  const ipHash = (await sha(`${rawIp}:${new Date().toISOString().slice(0, 10)}`)).slice(0, 24);
  const country = request.headers.get('cf-ipcountry') || '';
  const userAgent = (request.headers.get('user-agent') || '').slice(0, 200);
  const path = String(body.path || '/').slice(0, 200);
  const duration = Math.min(86400, Math.max(0, parseInt(body.durationSeconds, 10) || 0));
  const scroll = Math.min(100, Math.max(0, parseInt(body.maxScrollPercent, 10) || 0));
  const time = now();

  if (env.DB && typeof env.DB.prepare === 'function') {
    try {
      await env.DB.prepare(`
        INSERT INTO site_analytics (id, ip, path, country, user_agent, duration_seconds, max_scroll_percent, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(crypto.randomUUID(), ipHash, path, country, userAgent, duration, scroll, time).run();
    } catch (dbErr) {
      console.warn('Analytics DB insert warning:', dbErr);
    }
  }

  return json({ ok: true }, 200, headers);
}

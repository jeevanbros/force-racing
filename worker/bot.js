import { HttpError, now, hmac, equal, sha, stmt, rows, random, string, email, readBody, parseJSON, sameOrigin, rate, json } from './core.js';
import { settings, saveSettings } from './settings.js';
import { WHATSAPP_COMMUNITY_URL, isRecruitmentSubmission, parseAnswersObj, buildWhatsAppLeadLink } from './whatsapp.js';

const REPLY_KB = [
  ['/status', '/settings', '/submissions'],
  ['/whatsapp', '/email', '/help']
];

async function hashPass(password, saltHex) {
  const salt = saltHex || random().slice(0, 16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  const hex = Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hex}`;
}

async function verifyPass(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt] = stored.split(':');
  return equal(await hashPass(password, salt), stored);
}

async function signJwt(env, payload, ttlSeconds) {
  const iat = now();
  const body = btoa(JSON.stringify({ ...payload, iat, exp: iat + ttlSeconds })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const hdr = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9';
  const sig = await hmac(env.SESSION_SECRET || 'dev-secret-change-me', `${hdr}.${body}`);
  return `${hdr}.${body}.${sig}`;
}

async function verifyJwt(env, token, expectedType = 'access') {
  if (!token) throw new HttpError(401, 'Authentication required.');
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new HttpError(401, 'Invalid token.');
  const expectedSig = await hmac(env.SESSION_SECRET || 'dev-secret-change-me', `${parts[0]}.${parts[1]}`);
  if (!await equal(parts[2], expectedSig)) throw new HttpError(401, 'Invalid token signature.');
  const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const payload = JSON.parse(atob(b64));
  if (payload.type !== expectedType || (payload.exp || 0) < now()) throw new HttpError(401, 'Token expired.');
  return payload;
}

async function authUser(request, env) {
  const hdr = request.headers.get('Authorization') || '';
  const token = hdr.startsWith('Bearer ') ? hdr.slice(7).trim() : '';
  const payload = await verifyJwt(env, token, 'access');
  const user = await stmt(env, 'SELECT * FROM bot_users WHERE id=?', payload.sub).first();
  if (!user || user.token_version !== payload.tv) throw new HttpError(401, 'Session revoked.');
  return user;
}

function publicUser(u, teamRole = '') {
  return { id: u.id, email: u.email, username: u.username, display_name: u.display_name, avatar_color: u.avatar_color, role: u.role, team_role: teamRole || u.team_role || '', is_guest: Boolean(u.is_guest), created_at: u.created_at };
}

async function getTeamRole(env, userId) {
  try {
    await ensurePushSchema(env);
    const r = await stmt(env, 'SELECT value FROM bot_settings WHERE key=?', `team_role:${userId}`).first();
    return r?.value || '';
  } catch { return ''; }
}

async function setTeamRole(env, userId, teamRole) {
  if (!teamRole) return;
  await ensurePushSchema(env);
  await stmt(env, 'INSERT INTO bot_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',
    `team_role:${userId}`, teamRole, now()).run();
}

async function getTeamRoleMap(env) {
  try {
    await ensurePushSchema(env);
    const list = await rows(env, "SELECT key, value FROM bot_settings WHERE key LIKE 'team_role:%'");
    const map = {};
    for (const r of (list || [])) map[r.key.slice(10)] = r.value;
    return map;
  } catch { return {}; }
}

async function issueTokens(env, user, teamRole) {
  const tr = teamRole !== undefined ? teamRole : await getTeamRole(env, user.id);
  return {
    access_token: await signJwt(env, { sub: user.id, role: user.role, tv: user.token_version, type: 'access' }, 900),
    refresh_token: await signJwt(env, { sub: user.id, tv: user.token_version, type: 'refresh' }, 315360000),
    user: publicUser(user, tr)
  };
}

async function ensureDefaultThread(env, userId, isAdmin = false) {
  let th = await stmt(env, 'SELECT * FROM bot_threads WHERE user_id=? ORDER BY created_at ASC LIMIT 1', userId).first();
  if (!th) {
    const id = crypto.randomUUID(), t = now();
    await stmt(env, 'INSERT INTO bot_threads(id,user_id,title,created_at,updated_at) VALUES(?,?,?,?,?)', id, userId, 'Force Racing Feed', t, t).run();
    const welcomeText = isAdmin
      ? 'Welcome to **Force Racing Bot**.\nAll website submissions (Recruitment, Sponsors, Inquiries) arrive here in real time.\n\nType `/` or tap a command below to get started.'
      : 'Welcome to **Force Racing Bot**.\nSaved updates and team announcements appear here. Commands and deletion are restricted to admin.';
    await stmt(env, 'INSERT INTO bot_messages(id,thread_id,sender,text,reply_keyboard,created_at) VALUES(?,?,?,?,?,?)',
      crypto.randomUUID(), id, 'bot',
      welcomeText,
      isAdmin ? JSON.stringify(REPLY_KB) : null, t).run();
    th = await stmt(env, 'SELECT * FROM bot_threads WHERE id=?', id).first();
  }
  return th;
}

function formatBotSubmission(sub, statusLabel = 'New') {
  const isRec = isRecruitmentSubmission(sub);
  const ans = parseAnswersObj(sub.answers_json);
  const recInfo = sub.recInfo || (ans.forceRacingId ? ans : null);
  let text = '';

  if (isRec) {
    const branchYear = recInfo?.year ? `${recInfo.branch || ''} (${recInfo.year})`.trim() : (recInfo?.branch || sub.organization || 'N/A');
    text = [
      `**NEW RECRUITMENT APPLICATION**`,
      `• **Force Racing ID:** \`${recInfo?.forceRacingId || sub.reference || 'N/A'}\``,
      `• **Ref ID:** \`${sub.reference || 'N/A'}\``,
      `• **Name:** ${sub.name || 'N/A'}`,
      `• **Roll No:** ${recInfo?.rollNo || sub.organization || 'N/A'}`,
      `• **Branch / Year:** ${branchYear}`,
      `• **Role Applied:** ${recInfo?.role || sub.tier || ans.tier || 'N/A'}`,
      `• **Phone:** ${sub.phone || 'N/A'}`,
      `• **Email:** ${sub.email || 'N/A'}`,
      `• **Statement:** ${sub.message || 'N/A'}`,
      `• **Status:** ${statusLabel}`
    ].join('\n');
  } else if (sub.type === 'sponsor' || sub.type === 'donate') {
    const orgRaw = String(sub.organization || '').trim();
    const parts = orgRaw.split(/\s*[·|,/\-]+\s*/).map(p => p.trim()).filter(Boolean);
    const company = parts[0] || orgRaw || 'N/A';
    const designation = parts[1] ? ` (${parts[1]})` : '';
    text = [
      `**NEW SPONSORSHIP ENQUIRY**`,
      `• **Ref ID:** \`${sub.reference || 'N/A'}\``,
      `• **Contact:** ${sub.name || 'N/A'}${designation}`,
      `• **Company:** ${company}`,
      `• **Tier:** ${sub.tier || ans.tier || 'General'}`,
      `• **Phone:** ${sub.phone || 'N/A'}`,
      `• **Email:** ${sub.email || 'N/A'}`,
      `• **Details:** ${sub.message || 'N/A'}`,
      `• **Status:** ${statusLabel}`
    ].join('\n');
  } else {
    const subjectVal = sub.organization || sub.tier || ans.tier;
    text = [
      `**NEW CONTACT MESSAGE**`,
      `• **Ref ID:** \`${sub.reference || 'N/A'}\``,
      `• **Name:** ${sub.name || 'N/A'}`,
      `• **Phone:** ${sub.phone || 'N/A'}`,
      `• **Email:** ${sub.email || 'N/A'}`,
      ...(subjectVal ? [`• **Subject:** ${subjectVal}`] : []),
      `• **Message:** ${sub.message || 'N/A'}`,
      `• **Status:** ${statusLabel}`
    ].join('\n');
  }

  const inline = [];
  const waUrl = buildWhatsAppLeadLink(sub);
  if (waUrl) inline.push([{ text: 'Send WhatsApp Invitation', url: waUrl }]);
  if (isRec) {
    inline.push([
      { text: statusLabel === 'Shortlisted' ? '✓ Shortlisted' : 'Shortlist', callback_data: `sub_status:${sub.id}:shortlisted` },
      { text: statusLabel === 'Selected' ? '✓ Selected' : 'Select', callback_data: `sub_status:${sub.id}:selected` },
      { text: statusLabel === 'Rejected' ? '✓ Rejected' : 'Reject', callback_data: `sub_status:${sub.id}:rejected` }
    ]);
  } else {
    inline.push([
      { text: statusLabel === 'In Progress' ? '✓ In Progress' : 'Mark In Progress', callback_data: `sub_status:${sub.id}:in_progress` },
      { text: statusLabel === 'Resolved' ? '✓ Resolved' : 'Mark Resolved', callback_data: `sub_status:${sub.id}:resolved` }
    ]);
  }
  return { text, inline };
}

function b64url(bytes) {
  let s = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function ensurePushSchema(env) {
  await stmt(env, 'CREATE TABLE IF NOT EXISTS bot_push_subscriptions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT, auth TEXT, created_at INTEGER NOT NULL)').run();
  await stmt(env, 'CREATE TABLE IF NOT EXISTS bot_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
}

async function ensureResetSchema(env) {
  await stmt(env, 'CREATE TABLE IF NOT EXISTS bot_password_resets (id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)').run();
}

async function ensureFcmSchema(env) {
  await stmt(env, 'CREATE TABLE IF NOT EXISTS bot_fcm_tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)').run();
}

async function getOrCreateVapidKeys(env) {
  await ensurePushSchema(env);
  const row = await stmt(env, "SELECT value FROM bot_settings WHERE key='bot_vapid_keys'").first();
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value);
      if (parsed?.publicKey && parsed?.privateJwk) return parsed;
    } catch {}
  }
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const x = b64urlDecode(publicJwk.x);
  const y = b64urlDecode(publicJwk.y);
  const rawPub = new Uint8Array(65);
  rawPub[0] = 0x04;
  rawPub.set(x, 1);
  rawPub.set(y, 33);
  const keys = { publicKey: b64url(rawPub), publicJwk, privateJwk };
  await stmt(env, 'INSERT INTO bot_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',
    'bot_vapid_keys', JSON.stringify(keys), now()).run();
  return keys;
}

async function signVapidJwt(vapidKeys, endpoint) {
  const aud = new URL(endpoint).origin;
  const hdr = b64url(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64url(new TextEncoder().encode(JSON.stringify({ aud, exp: now() + 43200, sub: 'mailto:team.force.racing.kitsw@gmail.com' })));
  const signingInput = `${hdr}.${body}`;
  const key = await crypto.subtle.importKey('jwk', vapidKeys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${b64url(sig)}`;
}

async function sendWebPushAlerts(env, adminIds) {
  try {
    if (!adminIds.length) return;
    const doFetch = env.__fetch || globalThis.fetch;
    if (typeof doFetch !== 'function') return;
    const placeholders = adminIds.map(() => '?').join(',');
    const subs = await rows(env, `SELECT id, endpoint FROM bot_push_subscriptions WHERE user_id IN (${placeholders})`, ...adminIds);
    if (!subs || !subs.length) return;
    const vapid = await getOrCreateVapidKeys(env);
    await Promise.allSettled(subs.map(async (sub) => {
      try {
        const jwt = await signVapidJwt(vapid, sub.endpoint);
        const res = await doFetch(sub.endpoint, {
          method: 'POST',
          headers: {
            TTL: '86400',
            Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
            'Crypto-Key': `p256ecdsa=${vapid.publicKey}`,
            'Content-Length': '0'
          }
        });
        if (res && (res.status === 404 || res.status === 410)) {
          await stmt(env, 'DELETE FROM bot_push_subscriptions WHERE id=?', sub.id).run();
        }
      } catch {}
    }));
  } catch {}
}

async function sendFcmAlerts(env, adminIds, title, body) {
  try {
    if (!env.FCM_SERVER_KEY || !adminIds.length) return;
    const doFetch = env.__fetch || globalThis.fetch;
    if (typeof doFetch !== 'function') return;
    await ensureFcmSchema(env);
    const placeholders = adminIds.map(() => '?').join(',');
    const tokenRows = await rows(env, `SELECT token FROM bot_fcm_tokens WHERE user_id IN (${placeholders})`, ...adminIds);
    const tokens = (tokenRows || []).map(r => r.token).filter(Boolean);
    if (!tokens.length) return;
    await doFetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        Authorization: `key=${env.FCM_SERVER_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        registration_ids: tokens,
        priority: 'high',
        notification: { title, body }
      })
    });
  } catch {}
}

export async function dispatchToOwnBot(env, record) {
  try {
    const users = await rows(env, "SELECT id, role FROM bot_users ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END, created_at ASC");
    if (!users.length) return;
    const { text, inline } = formatBotSubmission(record);
    const t = now();
    const adminIds = [];
    for (const u of users) {
      const isAdmin = u.role === 'admin';
      if (isAdmin) adminIds.push(u.id);
      const th = await ensureDefaultThread(env, u.id, isAdmin);
      await stmt(env, 'INSERT INTO bot_messages(id,thread_id,sender,text,inline_keyboard,reply_keyboard,created_at) VALUES(?,?,?,?,?,?,?)',
        crypto.randomUUID(), th.id, 'bot', text, isAdmin ? JSON.stringify(inline) : null, isAdmin ? JSON.stringify(REPLY_KB) : null, t).run();
      await stmt(env, 'UPDATE bot_threads SET updated_at=? WHERE id=?', t, th.id).run();
    }
    if (adminIds.length) {
      await sendWebPushAlerts(env, adminIds);
      await sendFcmAlerts(env, adminIds, 'Force Racing Bot', text.replace(/[*`]/g, '').slice(0, 140));
    }
  } catch (err) {
    console.error('OwnBot dispatch failed:', err && err.message ? err.message : err);
  }
}

export async function dispatchDeploymentToBot(env, details = {}) {
  try {
    const targets = await rows(env, "SELECT id FROM bot_users WHERE role='admin'");
    if (!targets.length) return;
    const service = details.service || 'Force Racing Platform';
    const version = details.version || details.tag || 'latest';
    const environment = details.environment || details.env || 'production';
    const status = details.status || 'deployed';
    const url = details.url || 'N/A';
    const notes = details.notes || details.message || 'No additional notes';
    const time = details.time || new Date().toISOString();
    const text = [
      '**DEPLOYMENT NOTIFICATION**',
      `• Service: **${service}**`,
      `• Version / Tag: \`${version}\``,
      `• Environment: **${environment}**`,
      `• Status: **${status}**`,
      `• URL: ${url}`,
      `• Notes: ${notes}`,
      `• Time: ${time}`
    ].join('\n');
    const t = now();
    for (const target of targets) {
      const th = await ensureDefaultThread(env, target.id, true);
      await stmt(env, 'INSERT INTO bot_messages(id,thread_id,sender,text,inline_keyboard,reply_keyboard,created_at) VALUES(?,?,?,?,?,?,?)',
        crypto.randomUUID(), th.id, 'bot', text, null, JSON.stringify(REPLY_KB), t).run();
      await stmt(env, 'UPDATE bot_threads SET updated_at=? WHERE id=?', t, th.id).run();
    }
    await sendWebPushAlerts(env, targets.map(u => u.id));
    await sendFcmAlerts(env, targets.map(u => u.id), 'Force Racing Bot', text.replace(/[*`]/g, '').slice(0, 140));
  } catch (err) {
    console.error('Deployment bot dispatch failed:', err && err.message ? err.message : err);
  }
}

async function buildSettingsReply(env) {
  const c = await settings(env);
  const text = `**Force Racing Control Panel**\n• Forms Enabled: **${c.formsEnabled ? 'ON' : 'OFF'}**\n• Email Dispatch: **${c.gmailEnabled ? 'ON' : 'OFF'}**\n• Campaign: **${c.campaign?.enabled ? 'ON' : 'OFF'}**\n• Team Email: \`${c.contact?.email || 'N/A'}\``;
  const inline = [
    [
      { text: `Forms: ${c.formsEnabled ? 'ON' : 'OFF'}`, callback_data: 'toggle_forms' },
      { text: `Email: ${c.gmailEnabled ? 'ON' : 'OFF'}`, callback_data: 'toggle_gmail' }
    ],
    [
      { text: `Campaign: ${c.campaign?.enabled ? 'ON' : 'OFF'}`, callback_data: 'toggle_campaign' },
      { text: 'Refresh', callback_data: 'refresh_settings' }
    ]
  ];
  return { text, inline };
}

async function processBotTurn(env, user, threadId, userText) {
  const t = now();
  const state = await stmt(env, 'SELECT * FROM bot_user_states WHERE user_id=?', user.id).first();
  const cmd = userText.trim();
  const lower = cmd.toLowerCase();

  // Admin has utmost priority: all bot commands are restricted to admin only
  if (user.role !== 'admin') {
    if (state) {
      await stmt(env, 'DELETE FROM bot_user_states WHERE user_id=?', user.id).run();
    }
    if (cmd.startsWith('/')) {
      return { text: 'Admin role required. Commands can only be used by an admin.', inline: null };
    }
    return { text: 'Message saved. Only admin can run bot commands or delete saved chats.', inline: null };
  }

  // FSM: /email flow
  if (state?.flow === 'awaiting_email' && !cmd.startsWith('/')) {
    try {
      const nextEmail = email(cmd);
      const c = await settings(env);
      await saveSettings(env, { ...c, contact: { ...c.contact, email: nextEmail } });
      await stmt(env, 'DELETE FROM bot_user_states WHERE user_id=?', user.id).run();
      return { text: `Team email updated to \`${nextEmail}\`.`, inline: null };
    } catch (e) {
      return { text: `Invalid email address. Please enter a valid email or send \`/clear\` to cancel.`, inline: null };
    }
  }

  if (lower === '/start' || lower === '/help') {
    await stmt(env, 'DELETE FROM bot_user_states WHERE user_id=?', user.id).run();
    return {
      text: '**Available Commands**\n• `/status` — System & D1 submission summary\n• `/settings` — Toggle Forms, Email & Campaign\n• `/submissions` — Latest 5 submissions\n• `/members` — Registered members list\n• `/recruitment` · `/sponsors` · `/contact` — Filter by form\n• `/whatsapp` — Open Force Racing WhatsApp Community\n• `/email <addr>` — Update team email\n• `/clear` — Clear active state',
      inline: null
    };
  }

  if (lower === '/whatsapp') {
    return {
      text: '**WhatsApp Integration**\nUse the buttons below to open the **Force Racing Community** or compose a direct WhatsApp message:',
      inline: [[
        { text: 'Open Force Racing Community', url: WHATSAPP_COMMUNITY_URL },
        { text: 'WhatsApp Web', url: 'https://web.whatsapp.com' }
      ]]
    };
  }

  if (lower === '/clear') {
    await stmt(env, 'DELETE FROM bot_user_states WHERE user_id=?', user.id).run();
    return { text: 'State cleared. Ready for commands.', inline: null };
  }

  if (lower === '/status') {
    const c = await settings(env);
    const cnt = await stmt(env, 'SELECT COUNT(*) AS n FROM submissions').first();
    return {
      text: `**System Status**\n• Account: @${user.username} (${user.role})\n• Total Submissions: **${cnt?.n || 0}**\n• Forms: **${c.formsEnabled ? 'ON' : 'OFF'}** | Email: **${c.gmailEnabled ? 'ON' : 'OFF'}**\n• Dispatch Email: \`${c.contact?.email}\``,
      inline: null
    };
  }

  if (lower === '/settings') {
    if (user.role !== 'admin') return { text: 'Admin role required to change settings.', inline: null };
    return await buildSettingsReply(env);
  }

  if (['/recruitment', '/sponsors', '/contact'].includes(lower)) {
    if (user.role !== 'admin') return { text: 'Admin role required to filter submissions.', inline: null };
    const filterSql = lower === '/recruitment' ? "type='recruitment'" : lower === '/sponsors' ? "type IN ('sponsor','donate')" : "type='contact'";
    const list = await rows(env, `SELECT * FROM submissions WHERE ${filterSql} ORDER BY created_at DESC LIMIT 10`);
    if (!list.length) return { text: `No ${lower.slice(1)} submissions yet.`, inline: null };
    const summary = list.map(s => `• \`${s.reference}\` — **${s.name || 'N/A'}** (${s.status}) · ${s.phone || 'N/A'}`).join('\n');
    return { text: `**Latest ${lower.slice(1).toUpperCase()} (${list.length})**\n${summary}`, inline: null };
  }
  if (lower === '/submissions') {
    if (user.role !== 'admin') return { text: 'Admin role required to view submissions.', inline: null };
    const list = await rows(env, 'SELECT * FROM submissions ORDER BY created_at DESC LIMIT 5');
    if (!list.length) return { text: 'No submissions in database yet.', inline: null };
    const summary = list.map(s => `• \`${s.reference}\` — **${s.name || 'N/A'}** (${s.status})`).join('\n');
    return { text: `**Latest 5 Submissions**\n${summary}`, inline: null };
  }

  if (lower === '/members') {
    const list = await rows(env, "SELECT id, username, email, role, created_at FROM bot_users WHERE is_guest=0 ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END, created_at DESC");
    if (!list.length) return { text: 'No registered members yet.', inline: null };
    const roleMap = await getTeamRoleMap(env);
    const summary = list.map(u => {
      const tr = roleMap[u.id] ? ` · ${roleMap[u.id]}` : '';
      return `• @${u.username} (**${String(u.role || 'user').toUpperCase()}**${tr}) · ${u.email || 'N/A'}`;
    }).join('\n');
    return { text: `**Registered Members (${list.length})**\n${summary}`, inline: null };
  }

  if (lower.startsWith('/email')) {
    if (user.role !== 'admin') return { text: 'Admin role required.', inline: null };
    const arg = cmd.slice(6).trim();
    if (!arg) {
      await stmt(env, 'INSERT INTO bot_user_states(user_id,flow,step,data_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET flow=excluded.flow,step=excluded.step,updated_at=excluded.updated_at',
        user.id, 'awaiting_email', 'input', '{}', t).run();
      return { text: 'Reply with the new team email address to receive form dispatches:', inline: null };
    }
    try {
      const nextEmail = email(arg);
      const c = await settings(env);
      await saveSettings(env, { ...c, contact: { ...c.contact, email: nextEmail } });
      return { text: `Team email updated to \`${nextEmail}\`.`, inline: null };
    } catch {
      return { text: 'Please provide a valid email address: `/email name@domain.com`', inline: null };
    }
  }

  return { text: `Received: "${cmd}"\nUse \`/status\`, \`/settings\`, or \`/submissions\` to manage Force Racing.`, inline: null };
}

export async function botApi(request, env) {
  const url = new URL(request.url), path = url.pathname, m = request.method;
  const noStore = { 'Cache-Control': 'no-store' };

  if (path === '/api/bot/notify' && m === 'POST') {
    const secret = String(env.N8N_WEBHOOK_SECRET || '');
    const provided = request.headers.get('X-Force-Webhook-Secret') || '';
    if (!secret || !await equal(provided, secret)) throw new HttpError(401, 'Invalid webhook secret.');
    const d = parseJSON(await readBody(request, 16384));
    const text = string(d.text, 'Notification text', 4000, true);
    const title = string(d.title || 'Force Racing Bot', 'Title', 120, false);
    const targets = await rows(env, "SELECT id FROM bot_users WHERE role='admin'");
    const t = now();
    for (const target of targets) {
      const th = await ensureDefaultThread(env, target.id, true);
      await stmt(env, 'INSERT INTO bot_messages(id,thread_id,sender,text,inline_keyboard,reply_keyboard,created_at) VALUES(?,?,?,?,?,?,?)',
        crypto.randomUUID(), th.id, 'bot', text, null, JSON.stringify(REPLY_KB), t).run();
      await stmt(env, 'UPDATE bot_threads SET updated_at=? WHERE id=?', t, th.id).run();
    }
    if (targets.length) {
      const ids = targets.map(u => u.id);
      await sendWebPushAlerts(env, ids);
      await sendFcmAlerts(env, ids, title, text.replace(/[*`]/g, '').slice(0, 140));
    }
    return json({ ok: true, notified: targets.length }, 200, noStore);
  }

  if (['POST', 'PATCH', 'DELETE'].includes(m)) sameOrigin(request);

  // Auth: Signup / Login / Guest / Refresh / Logout-all / Me (rate-limited)
  if (path === '/api/bot/auth/signup' && m === 'POST') {
    await rate(env, request, 'bot-auth', 10, 300);
    const d = parseJSON(await readBody(request, 8192));
    const addr = email(d.email).trim().toLowerCase();
    const pass = string(d.password, 'Password', 128, true);
    if (pass.length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');
    const uname = string(d.username || addr.split('@')[0], 'Username', 32, true).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const teamRole = string(d.team_role || '', 'Subsystem / Role', 64, true);
    const name = string(d.display_name || uname, 'Display name', 64, true);
    const exists = await stmt(env, 'SELECT id FROM bot_users WHERE LOWER(email)=? OR LOWER(username)=?', addr, uname).first();
    if (exists) throw new HttpError(409, 'Email or username already registered.');
    const countRow = await stmt(env, 'SELECT COUNT(*) AS n FROM bot_users WHERE is_guest=0').first();
    const role = (countRow?.n || 0) === 0 ? 'admin' : 'user';
    const id = crypto.randomUUID(), t = now();
    await stmt(env, 'INSERT INTO bot_users(id,email,username,display_name,password_hash,avatar_color,role,is_guest,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      id, addr, uname, name, await hashPass(pass), '#ff1801', role, 0, t).run();
    await setTeamRole(env, id, teamRole);
    const user = await stmt(env, 'SELECT * FROM bot_users WHERE id=?', id).first();
    await ensureDefaultThread(env, id, role === 'admin');
    return json(await issueTokens(env, user, teamRole), 201);
  }

  if (path === '/api/bot/auth/login' && m === 'POST') {
    await rate(env, request, 'bot-auth', 10, 300);
    const d = parseJSON(await readBody(request, 8192));
    const rawId = d.username ?? d.email;
    const ident = string(rawId, 'Username', 254, true).trim().toLowerCase();
    const pass = string(d.password, 'Password', 128, true);
    const user = await stmt(env, 'SELECT * FROM bot_users WHERE LOWER(username)=? OR LOWER(email)=?', ident, ident).first();
    if (!user) throw new HttpError(401, 'No account found with this username.');
    if (!(await verifyPass(pass, user.password_hash))) throw new HttpError(401, 'Password is incorrect');
    await ensureDefaultThread(env, user.id, user.role === 'admin');
    return json(await issueTokens(env, user));
  }

  if (path === '/api/bot/auth/verify-code' && m === 'POST') {
    await rate(env, request, 'bot-reset', 10, 300);
    await ensureResetSchema(env);
    const d = parseJSON(await readBody(request, 4096));
    const addr = email(d.email).trim().toLowerCase();
    const code = string(d.code, 'Verification code', 12, true).trim();
    const row = await stmt(env, 'SELECT * FROM bot_password_resets WHERE LOWER(email)=? AND used=0 ORDER BY created_at DESC LIMIT 1', addr).first();
    if (!row || row.expires_at < now()) throw new HttpError(400, 'Reset code expired or invalid. Request a new code.');
    if (row.attempts >= 5) throw new HttpError(429, 'Too many invalid attempts. Request a new code.');
    if (!(await equal(await sha(`${addr}:${code}`), row.code_hash))) {
      await stmt(env, 'UPDATE bot_password_resets SET attempts=attempts+1 WHERE id=?', row.id).run();
      throw new HttpError(400, 'Invalid verification code.');
    }
    return json({ ok: true });
  }

  if (path === '/api/bot/auth/forgot' && m === 'POST') {
    await rate(env, request, 'bot-forgot', 5, 300);
    await ensureResetSchema(env);
    const d = parseJSON(await readBody(request, 8192));
    const addr = email(d.email).trim().toLowerCase();
    const user = await stmt(env, 'SELECT id, email, display_name, username FROM bot_users WHERE LOWER(email)=? AND is_guest=0', addr).first();
    if (!user) throw new HttpError(404, 'No registered account found with this email.');
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000;
    const code = String(n);
    const codeHash = await sha(`${addr}:${code}`);
    const t = now();
    await stmt(env, 'UPDATE bot_password_resets SET used=1 WHERE LOWER(email)=? AND used=0', addr).run();
    await stmt(env, 'INSERT INTO bot_password_resets(id,email,code_hash,expires_at,attempts,used,created_at) VALUES(?,?,?,?,0,0,?)',
      crypto.randomUUID(), addr, codeHash, t + 900, t).run();
    const subject = 'Force Racing Bot — Password Reset Code';
    const textMsg = 'Your Force Racing Bot password reset code is: ' + code + ' (valid for 15 minutes).';
    const htmlBody = '<div style="font-family:Arial,sans-serif;padding:20px;background:#090b10;color:#fff;border-radius:10px"><h2 style="color:#ff1801;margin:0 0 10px">Force Racing Bot</h2><p>Use this verification code to reset your password (valid for 15 minutes):</p><div style="font-size:28px;font-weight:800;letter-spacing:6px;padding:14px 18px;background:#141822;border:1px solid #ff1801;border-radius:8px;display:inline-block">' + code + '</div></div>';
    const doFetch = env.__fetch || globalThis.fetch;
    if (typeof doFetch === 'function') {
      let sent = false;
      if (env.RESEND_API_KEY) {
        try {
          const resendRes = await doFetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${env.RESEND_API_KEY}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              from: env.EMAIL_FROM || 'Force Racing <onboarding@resend.dev>',
              to: [user.email],
              subject,
              html: htmlBody,
              text: textMsg
            })
          });
          sent = Boolean(resendRes && resendRes.ok);
        } catch {}
      }
      if (!sent) {
        const webhookUrl = env.GOOGLE_SHEETS_WEBHOOK_URL || 'https://script.google.com/macros/s/AKfycby_SUGD_DUlRus8vwu0opZ328vmvMI1tD4-Cu0HASQ5T5UWe4lCnnwVCvW8dJ1hn4re/exec';
        const res = await doFetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send_email',
            sendEmail: true,
            recipientEmail: user.email,
            subject,
            message: textMsg,
            htmlBody
          })
        });
        if (!res.ok) throw new HttpError(502, 'Failed to send verification email.');
      }
    }
    return json({ ok: true, message: 'Verification code sent to your registered email.' });
  }

  if (path === '/api/bot/auth/reset' && m === 'POST') {
    await rate(env, request, 'bot-reset', 10, 300);
    await ensureResetSchema(env);
    const d = parseJSON(await readBody(request, 8192));
    const addr = email(d.email).trim().toLowerCase();
    const code = string(d.code, 'Verification code', 12, true).trim();
    const newPass = string(d.new_password, 'New password', 128, true);
    const confirmPass = string(d.confirm_password, 'Confirm password', 128, true);
    if (newPass.length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');
    if (newPass !== confirmPass) throw new HttpError(400, 'Passwords do not match.');
    const row = await stmt(env, 'SELECT * FROM bot_password_resets WHERE LOWER(email)=? AND used=0 ORDER BY created_at DESC LIMIT 1', addr).first();
    if (!row || row.expires_at < now()) throw new HttpError(400, 'Reset code expired or invalid. Request a new code.');
    if (row.attempts >= 5) throw new HttpError(429, 'Too many invalid attempts. Request a new code.');
    if (!(await equal(await sha(`${addr}:${code}`), row.code_hash))) {
      await stmt(env, 'UPDATE bot_password_resets SET attempts=attempts+1 WHERE id=?', row.id).run();
      throw new HttpError(400, 'Invalid verification code.');
    }
    await stmt(env, 'UPDATE bot_users SET password_hash=?, token_version=token_version+1 WHERE LOWER(email)=?', await hashPass(newPass), addr).run();
    await stmt(env, 'UPDATE bot_password_resets SET used=1 WHERE id=?', row.id).run();
    return json({ ok: true, message: 'Password updated successfully. Please sign in.' });
  }

  if (path === '/api/bot/auth/refresh' && m === 'POST') {
    await rate(env, request, 'bot-auth', 20, 300);
    const d = parseJSON(await readBody(request, 4096));
    const payload = await verifyJwt(env, d.refresh_token, 'refresh');
    const user = await stmt(env, 'SELECT * FROM bot_users WHERE id=?', payload.sub).first();
    if (!user || user.token_version !== payload.tv) throw new HttpError(401, 'Refresh token revoked.');
    return json(await issueTokens(env, user));
  }

  if (path === '/api/bot/push/vapid-key' && m === 'GET') {
    const keys = await getOrCreateVapidKeys(env);
    return json({ publicKey: keys.publicKey });
  }

  if (path === '/api/bot/push/latest' && m === 'GET') {
    let pushUser = null;
    const authHdr = request.headers.get('Authorization') || '';
    if (authHdr.startsWith('Bearer ')) {
      pushUser = await authUser(request, env);
    } else {
      const cookieHdr = request.headers.get('Cookie') || '';
      const match = cookieHdr.match(/(?:^|;\s*)fr_bot_sw=([^;]+)/);
      const swToken = match ? decodeURIComponent(match[1]) : '';
      const payload = await verifyJwt(env, swToken, 'push_sw');
      const u = await stmt(env, 'SELECT * FROM bot_users WHERE id=?', payload.sub).first();
      if (!u || u.token_version !== payload.tv) throw new HttpError(401, 'Session revoked.');
      pushUser = u;
    }
    if (pushUser.role !== 'admin') {
      return json({ id: '', title: '', body: '', reference: '' });
    }
    const th = await ensureDefaultThread(env, pushUser.id, true);
    const latest = await stmt(env, "SELECT id, text FROM bot_messages WHERE thread_id=? AND sender='bot' AND (text LIKE '**NEW %' OR text LIKE '**DEPLOYMENT%') ORDER BY created_at DESC LIMIT 1", th.id).first();
    if (!latest || !latest.text) {
      return json({ id: '', title: '', body: '', reference: '' });
    }
    const rawText = latest.text;
    const refMatch = rawText.match(/\*\*([A-Z0-9-]+)\*\*/);
    const summary = rawText.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180);
    return json({ id: latest.id, title: 'Force Racing Bot', body: summary, reference: refMatch ? refMatch[1] : '' });
  }

  if (path === '/api/bot/deploy-notify' && m === 'POST') {
    const secretHdr = request.headers.get('X-Deploy-Secret') || '';
    const candidates = [env.DEPLOY_NOTIFY_SECRET, env.ADMIN_PASSWORD, env.SESSION_SECRET].filter(Boolean);
    let authorized = false;
    for (const candidate of candidates) {
      if (secretHdr && await equal(secretHdr, String(candidate))) {
        authorized = true;
        break;
      }
    }
    if (!authorized) {
      const authHdr = request.headers.get('Authorization') || '';
      if (authHdr.startsWith('Bearer ')) {
        try {
          const jwtUser = await authUser(request, env);
          if (jwtUser && jwtUser.role === 'admin') authorized = true;
        } catch {}
      }
    }
    if (!authorized) throw new HttpError(401, 'Unauthorized deploy notification.');
    const d = parseJSON(await readBody(request, 16384));
    await dispatchDeploymentToBot(env, d);
    return json({ ok: true });
  }

  // Authenticated routes
  const user = await authUser(request, env);

  if (path === '/api/bot/push/subscribe' && m === 'POST') {
    await ensurePushSchema(env);
    const d = parseJSON(await readBody(request, 8192));
    const endpoint = string(d.endpoint, 'Endpoint', 2048, true);
    let parsedUrl;
    try { parsedUrl = new URL(endpoint); } catch { throw new HttpError(400, 'Invalid push endpoint.'); }
    if (parsedUrl.protocol !== 'https:') throw new HttpError(400, 'Push endpoint must use HTTPS.');
    const p256dh = string(d.keys?.p256dh ?? d.p256dh ?? '', 'p256dh', 512, false);
    const auth = string(d.keys?.auth ?? d.auth ?? '', 'auth', 512, false);
    await stmt(env,
      'INSERT INTO bot_push_subscriptions(id,user_id,endpoint,p256dh,auth,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,created_at=excluded.created_at',
      crypto.randomUUID(), user.id, endpoint, p256dh, auth, now()
    ).run();
    const swToken = await signJwt(env, { sub: user.id, tv: user.token_version, type: 'push_sw' }, 2592000);
    return json({ ok: true }, 200, {
      'Set-Cookie': `fr_bot_sw=${swToken}; Path=/api/bot/push; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`
    });
  }

  if (path === '/api/bot/push/fcm-register' && m === 'POST') {
    await ensureFcmSchema(env);
    const d = parseJSON(await readBody(request, 4096));
    const token = string(d.token, 'FCM token', 4096, true).trim();
    await stmt(env,
      'INSERT INTO bot_fcm_tokens(id,user_id,token,created_at) VALUES(?,?,?,?) ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id,created_at=excluded.created_at',
      crypto.randomUUID(), user.id, token, now()
    ).run();
    return json({ ok: true });
  }

  if (path === '/api/bot/push/unsubscribe' && m === 'POST') {
    await ensurePushSchema(env);
    const d = parseJSON(await readBody(request, 4096));
    const endpoint = string(d.endpoint || '', 'Endpoint', 2048, false);
    if (endpoint) {
      await stmt(env, 'DELETE FROM bot_push_subscriptions WHERE user_id=? AND endpoint=?', user.id, endpoint).run();
    } else {
      await stmt(env, 'DELETE FROM bot_push_subscriptions WHERE user_id=?', user.id).run();
    }
    return json({ ok: true });
  }

  if (path === '/api/bot/auth/me' && m === 'GET') return json({ user: publicUser(user, await getTeamRole(env, user.id)) });

  if (path === '/api/bot/auth/logout-all' && m === 'POST') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin role required.');
    await stmt(env, 'UPDATE bot_users SET token_version=token_version+1 WHERE id=?', user.id).run();
    return json({ ok: true });
  }

  if (path === '/api/bot/auth/profile' && m === 'PATCH') {
    const d = parseJSON(await readBody(request, 8192));
    const name = string(d.display_name || user.display_name, 'Display name', 64, true);
    const color = /^#[0-9a-fA-F]{6}$/.test(d.avatar_color || '') ? d.avatar_color : user.avatar_color;
    await stmt(env, 'UPDATE bot_users SET display_name=?,avatar_color=? WHERE id=?', name, color, user.id).run();
    const updated = await stmt(env, 'SELECT * FROM bot_users WHERE id=?', user.id).first();
    return json({ user: publicUser(updated) });
  }

  if (path === '/api/bot/auth/upgrade' && m === 'POST') {
    if (!user.is_guest) throw new HttpError(400, 'Already a full account.');
    const d = parseJSON(await readBody(request, 8192));
    const addr = email(d.email).trim().toLowerCase();
    const pass = string(d.password, 'Password', 128, true);
    if (pass.length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');
    const exists = await stmt(env, 'SELECT id FROM bot_users WHERE LOWER(email)=?', addr).first();
    if (exists) throw new HttpError(409, 'Email already in use.');
    const countRow = await stmt(env, 'SELECT COUNT(*) AS n FROM bot_users WHERE is_guest=0').first();
    const role = (countRow?.n || 0) === 0 ? 'admin' : 'user';
    await stmt(env, 'UPDATE bot_users SET email=?,password_hash=?,is_guest=0,role=? WHERE id=?', addr, await hashPass(pass), role, user.id).run();
    const updated = await stmt(env, 'SELECT * FROM bot_users WHERE id=?', user.id).first();
    return json(await issueTokens(env, updated));
  }

  if (path === '/api/bot/auth/account' && m === 'DELETE') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin role required.');
    await stmt(env, 'DELETE FROM bot_users WHERE id=?', user.id).run();
    return json({ ok: true });
  }

  // Threads & Messages
  if (path === '/api/bot/threads' && m === 'GET') {
    await ensureDefaultThread(env, user.id, user.role === 'admin');
    const list = await rows(env, 'SELECT * FROM bot_threads WHERE user_id=? ORDER BY updated_at DESC', user.id);
    return json({ threads: list });
  }

  if (path === '/api/bot/threads' && m === 'POST') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin role required to create chats.');
    const existing = await stmt(env, 'SELECT COUNT(*) AS n FROM bot_threads WHERE user_id=?', user.id).first();
    if ((existing?.n || 0) >= 1) throw new HttpError(400, 'Only one chat is allowed.');
    const d = parseJSON(await readBody(request, 2048));
    const title = string(d.title || 'New Topic', 'Title', 80, true);
    const id = crypto.randomUUID(), t = now();
    await stmt(env, 'INSERT INTO bot_threads(id,user_id,title,created_at,updated_at) VALUES(?,?,?,?,?)', id, user.id, title, t, t).run();
    return json({ thread: await stmt(env, 'SELECT * FROM bot_threads WHERE id=?', id).first() }, 201);
  }

  if (path === '/api/bot/threads' && m === 'DELETE') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin role required to delete chats.');
    const tid = url.searchParams.get('thread_id');
    if (!tid) throw new HttpError(400, 'thread_id required.');
    await stmt(env, 'DELETE FROM bot_threads WHERE id=? AND user_id=?', tid, user.id).run();
    const next = await ensureDefaultThread(env, user.id, true);
    return json({ ok: true, thread: next });
  }

  if (path === '/api/bot/messages' && m === 'DELETE') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin role required to delete saved messages.');
    const mid = url.searchParams.get('message_id');
    if (!mid) throw new HttpError(400, 'message_id required.');
    await stmt(env, 'DELETE FROM bot_messages WHERE id=? AND thread_id IN (SELECT id FROM bot_threads WHERE user_id=?)', mid, user.id).run();
    return json({ ok: true });
  }

  if (path === '/api/bot/messages' && m === 'GET') {
    const tid = url.searchParams.get('thread_id');
    const th = tid
      ? await stmt(env, 'SELECT * FROM bot_threads WHERE id=? AND user_id=?', tid, user.id).first()
      : await ensureDefaultThread(env, user.id, user.role === 'admin');
    if (!th) throw new HttpError(404, 'Thread not found.');
    const msgs = await rows(env, 'SELECT * FROM bot_messages WHERE thread_id=? ORDER BY created_at ASC LIMIT 150', th.id);
    const isAdmin = user.role === 'admin';
    return json({
      thread: th,
      messages: msgs.map(x => ({
        ...x,
        inline_keyboard: isAdmin && x.inline_keyboard ? JSON.parse(x.inline_keyboard) : null,
        reply_keyboard: isAdmin && x.reply_keyboard ? JSON.parse(x.reply_keyboard) : null
      }))
    });
  }

  if (path === '/api/bot/messages' && m === 'POST') {
    const d = parseJSON(await readBody(request, 16384));
    const text = string(d.text, 'Message', 4000, true);
    const th = d.thread_id
      ? await stmt(env, 'SELECT * FROM bot_threads WHERE id=? AND user_id=?', d.thread_id, user.id).first()
      : await ensureDefaultThread(env, user.id, user.role === 'admin');
    if (!th) throw new HttpError(404, 'Thread not found.');
    const t = now();
    const userMsgId = crypto.randomUUID();
    await stmt(env, 'INSERT INTO bot_messages(id,thread_id,sender,text,created_at) VALUES(?,?,?,?,?)',
      userMsgId, th.id, 'user', text, t).run();
    const reply = await processBotTurn(env, user, th.id, text);
    const botMsgId = crypto.randomUUID();
    const rkb = user.role === 'admin' ? JSON.stringify(REPLY_KB) : null;
    await stmt(env, 'INSERT INTO bot_messages(id,thread_id,sender,text,inline_keyboard,reply_keyboard,created_at) VALUES(?,?,?,?,?,?,?)',
      botMsgId, th.id, 'bot', reply.text, reply.inline ? JSON.stringify(reply.inline) : null, rkb, t + 1).run();
    await stmt(env, 'UPDATE bot_threads SET updated_at=? WHERE id=?', t + 1, th.id).run();
    return json({
      ok: true,
      appended: [
        { id: userMsgId, thread_id: th.id, sender: 'user', text, inline_keyboard: null, created_at: t },
        { id: botMsgId, thread_id: th.id, sender: 'bot', text: reply.text, inline_keyboard: reply.inline, created_at: t + 1 }
      ]
    });
  }

  if (path === '/api/bot/callback' && m === 'POST') {
    const d = parseJSON(await readBody(request, 4096));
    const cb = String(d.callback_data || '');
    const msgId = String(d.message_id || '');
    if (user.role !== 'admin') throw new HttpError(403, 'Admin role required.');
    if (['toggle_forms', 'toggle_gmail', 'toggle_campaign', 'refresh_settings'].includes(cb)) {
      const c = await settings(env);
      if (cb === 'toggle_forms') await saveSettings(env, { ...c, formsEnabled: !c.formsEnabled });
      if (cb === 'toggle_gmail') await saveSettings(env, { ...c, gmailEnabled: !c.gmailEnabled });
      if (cb === 'toggle_campaign') await saveSettings(env, { ...c, campaign: { ...c.campaign, enabled: !c.campaign.enabled } });
      const updated = await buildSettingsReply(env);
      if (msgId) {
        await stmt(env, 'UPDATE bot_messages SET text=?,inline_keyboard=? WHERE id=?', updated.text, JSON.stringify(updated.inline), msgId).run();
      }
      return json({ ok: true, ...updated });
    }
    if (cb.startsWith('sub_status:')) {
      const [, subId, nextStatus] = cb.split(':');
      const labels = { in_progress: 'In Progress', shortlisted: 'Shortlisted', selected: 'Selected', rejected: 'Rejected', resolved: 'Resolved' };
      if (subId && labels[nextStatus]) {
        await stmt(env, 'UPDATE submissions SET status=?,updated_at=? WHERE id=?', nextStatus, now(), subId).run();
        const sub = await stmt(env, 'SELECT * FROM submissions WHERE id=?', subId).first();
        if (sub && msgId) {
          let tier = '';
          try { tier = JSON.parse(sub.answers_json || '{}').tier || ''; } catch {}
          const formatted = formatBotSubmission({ ...sub, tier }, labels[nextStatus]);
          await stmt(env, 'UPDATE bot_messages SET text=?,inline_keyboard=? WHERE id=?', formatted.text, JSON.stringify(formatted.inline), msgId).run();
        }
        if (sub && env.N8N_WEBHOOK_URL) {
          try {
            const hdrs = { 'Content-Type': 'application/json' };
            if (env.N8N_WEBHOOK_SECRET) hdrs['X-Force-Webhook-Secret'] = String(env.N8N_WEBHOOK_SECRET);
            const doFetch = env.__fetch || fetch;
            await doFetch(String(env.N8N_WEBHOOK_URL).trim(), {
              method: 'POST',
              headers: hdrs,
              body: JSON.stringify({
                event: 'submission.status_updated',
                id: sub.id,
                reference: sub.reference || '',
                type: sub.type || '',
                name: sub.name || '',
                email: sub.email || '',
                phone: sub.phone || '',
                organization: sub.organization || '',
                status: labels[nextStatus],
                updatedAt: new Date().toISOString()
              }),
              signal: AbortSignal.timeout(8000)
            });
          } catch {}
        }
        return json({ ok: true, status: nextStatus });
      }
    }
    throw new HttpError(400, 'Unknown callback.');
  }

  // Members list (viewable by any authenticated member; admin prioritized first)
  if (path === '/api/bot/members' && m === 'GET') {
    const list = await rows(env, "SELECT id,username,display_name,role,is_guest,created_at FROM bot_users WHERE is_guest=0 ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END, created_at DESC");
    const roleMap = await getTeamRoleMap(env);
    return json({ users: list.map(u => ({ ...u, team_role: roleMap[u.id] || '' })) });
  }

  // Admin: list users & broadcast announcement (admin prioritized first)
  if (path === '/api/bot/admin/users' && m === 'GET') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin required.');
    const list = await rows(env, "SELECT id,email,username,display_name,role,is_guest,created_at FROM bot_users ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END, created_at DESC");
    const roleMap = await getTeamRoleMap(env);
    return json({ users: list.map(u => ({ ...u, team_role: roleMap[u.id] || '' })) });
  }

  if (path === '/api/bot/admin/broadcast' && m === 'POST') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin required.');
    const d = parseJSON(await readBody(request, 8192));
    const msg = string(d.text, 'Broadcast', 4000, true);
    const users = await rows(env, "SELECT id, role FROM bot_users ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END, created_at ASC");
    const t = now();
    for (const u of users) {
      const th = await ensureDefaultThread(env, u.id, u.role === 'admin');
      await stmt(env, 'INSERT INTO bot_messages(id,thread_id,sender,text,created_at) VALUES(?,?,?,?,?)',
        crypto.randomUUID(), th.id, 'system', `**Announcement:** ${msg}`, t).run();
    }
    return json({ ok: true, sent: users.length });
  }

  if (path === '/api/bot/admin/export-csv' && m === 'GET') {
    if (user.role !== 'admin') throw new HttpError(403, 'Admin required.');
    const list = await rows(env, 'SELECT reference,type,name,email,phone,organization,status,submitted_at FROM submissions ORDER BY created_at DESC');
    const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Reference', 'Type', 'Name', 'Email', 'Phone', 'Organization', 'Status', 'Submitted At'].join(',');
    const body = list.map(r => [r.reference, r.type, r.name, r.email, r.phone, r.organization, r.status, r.submitted_at].map(csvCell).join(',')).join('\n');
    return new Response(`${header}\n${body}`, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="force-racing-submissions.csv"',
        'Cache-Control': 'no-store'
      }
    });
  }

  // Export chat JSON
  if (path === '/api/bot/export' && m === 'GET') {
    const ths = await rows(env, 'SELECT * FROM bot_threads WHERE user_id=?', user.id);
    const msgs = await rows(env, 'SELECT m.* FROM bot_messages m JOIN bot_threads t ON t.id=m.thread_id WHERE t.user_id=? ORDER BY m.created_at ASC', user.id);
    return json({ user: publicUser(user), threads: ths, messages: msgs });
  }

  throw new HttpError(404, 'Not found.');
}

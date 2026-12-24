import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { botApi, dispatchToOwnBot } from '../worker/bot.js';
import { hmac } from '../worker/core.js';

const SECRET = 'test-session-secret-that-is-at-least-32-chars';

async function makeAccessToken(user) {
  const iat = Math.floor(Date.now() / 1000);
  const hdr = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9';
  const body = btoa(JSON.stringify({ sub: user.id, role: user.role, tv: user.token_version, type: 'access', iat, exp: iat + 900 }))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sig = await hmac(SECRET, `${hdr}.${body}`);
  return `${hdr}.${body}.${sig}`;
}

function createMockEnv({ users = [], threads = [], messages = [], submissions = [] } = {}) {
  const db = { users: [...users], threads: [...threads], messages: [...messages], submissions: [...submissions], deletedMsgs: [], settings: new Map() };
  const env = {
    SESSION_SECRET: SECRET,
    N8N_WEBHOOK_SECRET: 'test-n8n-secret',
    CACHE: { async get() { return null; }, async put() {} },
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              async first() {
                if (sql.includes('INTO rate_limits')) return { count: 1 };
                if (sql.includes('FROM bot_users WHERE id=?')) return db.users.find(u => u.id === args[0]) || null;
                if (sql.includes('FROM bot_users WHERE LOWER(email)=?')) return db.users.find(u => u.email === args[0] || u.username === args[1]) || null;
                if (sql.includes('COUNT(*) AS n FROM bot_users')) return { n: db.users.filter(u => !u.is_guest).length };
                if (sql.includes('FROM bot_settings WHERE key=?')) return db.settings.has(args[0]) ? { value: db.settings.get(args[0]) } : null;
                if (sql.includes('FROM bot_threads WHERE user_id=?')) return db.threads.find(t => t.user_id === args[0]) || null;
                if (sql.includes('FROM bot_threads WHERE id=? AND user_id=?')) return db.threads.find(t => t.id === args[0] && t.user_id === args[1]) || null;
                if (sql.includes('FROM bot_threads WHERE id=?')) return db.threads.find(t => t.id === args[0]) || null;
                if (sql.includes('FROM bot_user_states')) return null;
                if (sql.includes('FROM bot_messages WHERE thread_id=?') && sql.includes("LIKE '**NEW %'")) {
                  return db.messages.find(m => m.thread_id === args[0] && m.sender === 'bot' && (m.text.startsWith('**NEW ') || m.text.startsWith('**DEPLOYMENT'))) || null;
                }
                if (sql.includes('COUNT(*) AS n FROM submissions')) return { n: db.submissions.length || 3 };
                if (sql.includes('FROM submissions WHERE id=?')) return db.submissions.find(s => s.id === args[0]) || null;
                return null;
              },
              async all() {
                if (sql.includes('FROM bot_threads WHERE user_id=?')) return { results: db.threads.filter(t => t.user_id === args[0]) };
                if (sql.includes('FROM bot_users')) return { results: db.users };
                if (sql.includes('FROM submissions')) {
                  if (sql.includes("type IN ('sponsor','donate')")) return { results: db.submissions.filter(s => s.type === 'sponsor' || s.type === 'donate') };
                  if (sql.includes("type='contact'")) return { results: db.submissions.filter(s => s.type === 'contact') };
                  return { results: db.submissions };
                }
                if (sql.includes("FROM bot_settings WHERE key LIKE 'team_role:%'")) {
                  return { results: Array.from(db.settings.entries()).filter(([k]) => k.startsWith('team_role:')).map(([key, value]) => ({ key, value })) };
                }
                return { results: [] };
              },
              async run() {
                if (sql.startsWith('INSERT INTO bot_users')) {
                  db.users.push({ id: args[0], email: args[1], username: args[2], display_name: args[3], password_hash: args[4], avatar_color: args[5], role: args[6], is_guest: args[7], token_version: 1, created_at: args[8] });
                } else if (sql.startsWith('INSERT INTO bot_settings')) {
                  db.settings.set(args[0], args[1]);
                } else if (sql.startsWith('INSERT INTO bot_threads')) {
                  db.threads.push({ id: args[0], user_id: args[1], title: args[2], created_at: args[3], updated_at: args[4] });
                } else if (sql.startsWith('INSERT INTO bot_messages')) {
                  if (sql.includes('inline_keyboard')) {
                    db.messages.push({ id: args[0], thread_id: args[1], sender: args[2], text: args[3], inline_keyboard: args[4], reply_keyboard: args[5], created_at: args[6] });
                  } else {
                    db.messages.push({ id: args[0], thread_id: args[1], sender: args[2], text: args[3], inline_keyboard: null, reply_keyboard: null, created_at: args[4] });
                  }
                } else if (sql.startsWith('UPDATE submissions SET status=?')) {
                  const s = db.submissions.find(x => x.id === args[2]);
                  if (s) { s.status = args[0]; s.updated_at = args[1]; }
                } else if (sql.startsWith('DELETE FROM bot_messages')) {
                  db.deletedMsgs.push(args[0]);
                  db.messages = db.messages.filter(m => m.id !== args[0]);
                }
                return { success: true };
              }
            };
          }
        };
      }
    },
    __db: db
  };
  return env;
}

test('Non-admin users cannot execute bot commands', async () => {
  const regularUser = { id: 'u-1', username: 'member1', role: 'user', token_version: 1, is_guest: 0 };
  const env = createMockEnv({
    users: [regularUser],
    threads: [{ id: 'th-1', user_id: 'u-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 }]
  });
  const token = await makeAccessToken(regularUser);

  for (const cmd of ['/start', '/help', '/status', '/whatsapp', '/settings', '/submissions', '/recruitment', '/sponsors', '/contact']) {
    const req = new Request('https://force-racing.force-racing.workers.dev/api/bot/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'https://force-racing.force-racing.workers.dev',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ thread_id: 'th-1', text: cmd })
    });
    const res = await botApi(req, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    const botReply = data.appended.find(m => m.sender === 'bot');
    assert.match(botReply.text, /Admin role required/i, `Expected admin denial for ${cmd}`);
  }
});

test('Admin users can execute bot commands', async () => {
  const adminUser = { id: 'a-1', username: 'boss', role: 'admin', token_version: 1, is_guest: 0 };
  const env = createMockEnv({
    users: [adminUser],
    threads: [{ id: 'th-a1', user_id: 'a-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 }]
  });
  const token = await makeAccessToken(adminUser);

  const req = new Request('https://force-racing.force-racing.workers.dev/api/bot/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Origin': 'https://force-racing.force-racing.workers.dev',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ thread_id: 'th-a1', text: '/help' })
  });
  const res = await botApi(req, env);
  assert.equal(res.status, 200);
  const data = await res.json();
  const botReply = data.appended.find(m => m.sender === 'bot');
  assert.match(botReply.text, /Available Commands/);
});

test('Only admin can delete saved chat messages', async () => {
  const regularUser = { id: 'u-1', username: 'member1', role: 'user', token_version: 1, is_guest: 0 };
  const adminUser = { id: 'a-1', username: 'boss', role: 'admin', token_version: 1, is_guest: 0 };
  const env = createMockEnv({
    users: [regularUser, adminUser],
    threads: [
      { id: 'th-u1', user_id: 'u-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 },
      { id: 'th-a1', user_id: 'a-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 }
    ],
    messages: [{ id: 'm-1', thread_id: 'th-u1', sender: 'bot', text: 'Saved message', created_at: 10 }]
  });

  const userToken = await makeAccessToken(regularUser);
  const userDelReq = new Request('https://force-racing.force-racing.workers.dev/api/bot/messages?message_id=m-1', {
    method: 'DELETE',
    headers: {
      'Origin': 'https://force-racing.force-racing.workers.dev',
      'Authorization': `Bearer ${userToken}`
    }
  });
  await assert.rejects(() => botApi(userDelReq, env), err => err.status === 403);
  assert.equal(env.__db.deletedMsgs.length, 0);

  const adminToken = await makeAccessToken(adminUser);
  const adminDelReq = new Request('https://force-racing.force-racing.workers.dev/api/bot/messages?message_id=m-1', {
    method: 'DELETE',
    headers: {
      'Origin': 'https://force-racing.force-racing.workers.dev',
      'Authorization': `Bearer ${adminToken}`
    }
  });
  const res = await botApi(adminDelReq, env);
  assert.equal(res.status, 200);
  assert.deepEqual(env.__db.deletedMsgs, ['m-1']);
});

test('/api/bot/push/latest suppresses unnecessary notifications for non-admin and non-dispatch messages', async () => {
  const regularUser = { id: 'u-1', username: 'member1', role: 'user', token_version: 1, is_guest: 0 };
  const adminUser = { id: 'a-1', username: 'boss', role: 'admin', token_version: 1, is_guest: 0 };
  const env = createMockEnv({
    users: [regularUser, adminUser],
    threads: [
      { id: 'th-u1', user_id: 'u-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 },
      { id: 'th-a1', user_id: 'a-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 }
    ],
    messages: [
      { id: 'm-cmd', thread_id: 'th-a1', sender: 'bot', text: 'State cleared. Ready for commands.', created_at: 10 }
    ]
  });

  const userToken = await makeAccessToken(regularUser);
  const rUser = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/push/latest', {
    headers: { 'Authorization': `Bearer ${userToken}` }
  }), env);
  const dUser = await rUser.json();
  assert.equal(dUser.body, '');

  const adminToken = await makeAccessToken(adminUser);
  const rAdmin = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/push/latest', {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  }), env);
  const dAdmin = await rAdmin.json();
  assert.equal(dAdmin.body, '');
});

test('Frontend bot.js, bot.css, and bot-sw.js enforce menu, themes, and notification rules', async () => {
  const js = await readFile(new URL('../site/bot.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../site/bot.css', import.meta.url), 'utf8');
  const sw = await readFile(new URL('../site/bot-sw.js', import.meta.url), 'utf8');

  assert.ok(!js.includes('id="notif-btn"'), 'Menu must not contain Alerts button');
  assert.ok(js.includes("st.modal === 'themes'"), 'UI themes modal must exist');
  assert.ok(js.includes('midnight') && js.includes('emerald') && js.includes('amber') && js.includes('frost') && js.includes('sand'), 'More neat UI themes must be present');
  assert.ok(css.includes('[data-wallpaper="midnight"]') && css.includes('[data-wallpaper="frost"]'), 'CSS theme tokens must exist');
  assert.ok(js.includes("isAdmin ? `<button class=\"msg-del\""), 'Only admin can see message delete button');
  assert.ok(js.includes("isAdmin ? '<div class=\"slash\""), 'Only admin can access slash commands UI');
  assert.ok(js.includes('(isAdmin && m.inline_keyboard)'), 'Only admin can see inline controls');
  assert.ok(sw.includes('if (!data || !data.body) return;'), 'Service worker must not show fallback unnecessary notification');
});

test('dispatchToOwnBot notifies all members of new application but gives WhatsApp & status controls only to admin', async () => {
  const adminUser = { id: 'a-1', username: 'boss', role: 'admin', token_version: 1, is_guest: 0 };
  const memberUser = { id: 'u-1', username: 'member1', role: 'user', token_version: 1, is_guest: 0 };
  const env = createMockEnv({
    users: [adminUser, memberUser],
    threads: [
      { id: 'th-a1', user_id: 'a-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 },
      { id: 'th-u1', user_id: 'u-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 }
    ]
  });

  await dispatchToOwnBot(env, {
    id: 'sub-1',
    type: 'recruitment',
    reference: 'FR-2026-001',
    name: 'Aarav',
    phone: '9876543210',
    email: 'aarav@example.com',
    message: 'Aero team',
    answers_json: JSON.stringify({ forceRacingId: 'FR-001', rollNo: '2201', branch: 'ME', year: '3rd', role: 'Aero' })
  });

  const adminMsg = env.__db.messages.find(m => m.thread_id === 'th-a1');
  const memberMsg = env.__db.messages.find(m => m.thread_id === 'th-u1');
  assert.ok(adminMsg && adminMsg.text.includes('NEW RECRUITMENT APPLICATION'));
  assert.ok(memberMsg && memberMsg.text.includes('NEW RECRUITMENT APPLICATION'));
  assert.ok(adminMsg.inline_keyboard && adminMsg.inline_keyboard.includes('Send WhatsApp Invitation'), 'Admin gets WhatsApp & status controls');
  assert.equal(memberMsg.inline_keyboard, null, 'Member gets no inline controls');
  assert.equal(memberMsg.reply_keyboard, null, 'Member gets no command reply keyboard');
});

test('Admin can view registered members list via /members and UI modal', async () => {
  const adminUser = { id: 'a-1', username: 'boss', email: 'boss@fr.in', role: 'admin', token_version: 1, is_guest: 0 };
  const memberUser = { id: 'u-1', username: 'member1', email: 'm1@fr.in', role: 'user', token_version: 1, is_guest: 0 };
  const env = createMockEnv({
    users: [adminUser, memberUser],
    threads: [{ id: 'th-a1', user_id: 'a-1', title: 'Force Racing Dispatch', created_at: 1, updated_at: 1 }]
  });
  const token = await makeAccessToken(adminUser);

  const req = new Request('https://force-racing.force-racing.workers.dev/api/bot/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Origin': 'https://force-racing.force-racing.workers.dev',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ thread_id: 'th-a1', text: '/members' })
  });
  const res = await botApi(req, env);
  assert.equal(res.status, 200);
  const data = await res.json();
  const botReply = data.appended.find(m => m.sender === 'bot');
  assert.match(botReply.text, /Registered Members \(2\)/);
  assert.match(botReply.text, /@boss/);
  assert.match(botReply.text, /@member1/);

  const js = await readFile(new URL('../site/bot.js', import.meta.url), 'utf8');
  assert.ok(js.includes('id="members-btn"') && js.includes("st.modal === 'members'"), 'Admin Registered Members modal must exist');
  assert.ok(js.includes('name="team_role"') && js.includes('Subsystem / Role:'), 'Signup must ask for subsystem role and Account modal must display it');
});

test('Signup stores team_role and Account (/api/bot/auth/me) returns it', async () => {
  const env = createMockEnv();
  const signupReq = new Request('https://force-racing.force-racing.workers.dev/api/bot/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Origin': 'https://force-racing.force-racing.workers.dev' },
    body: JSON.stringify({ username: 'aero_lead', email: 'aero@fr.in', password: 'password123', team_role: 'Aerodynamics' })
  });
  const signupRes = await botApi(signupReq, env);
  assert.equal(signupRes.status, 201);
  const signupData = await signupRes.json();
  assert.equal(signupData.user.team_role, 'Aerodynamics');

  const meRes = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/auth/me', {
    headers: { 'Authorization': `Bearer ${signupData.access_token}` }
  }), env);
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.user.team_role, 'Aerodynamics');
});

test('Any authenticated member can view /api/bot/members while /api/bot/admin/users stays admin-only', async () => {
  const adminUser = { id: 'a-1', username: 'boss', email: 'boss@fr.in', role: 'admin', token_version: 1, is_guest: 0 };
  const memberUser = { id: 'u-1', username: 'member1', email: 'm1@fr.in', role: 'user', token_version: 1, is_guest: 0 };
  const env = createMockEnv({ users: [adminUser, memberUser] });
  const memberToken = await makeAccessToken(memberUser);

  const mRes = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/members', {
    headers: { 'Authorization': `Bearer ${memberToken}` }
  }), env);
  assert.equal(mRes.status, 200);
  const mData = await mRes.json();
  assert.equal(mData.users.length, 2);

  await assert.rejects(() => botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/admin/users', {
    headers: { 'Authorization': `Bearer ${memberToken}` }
  }), env), err => err.status === 403);
});

test('Recruitment cards only show Shortlist and Select (no Reject), and /clear is removed', async () => {
  const adminUser = { id: 'a-1', username: 'boss', role: 'admin', token_version: 1, is_guest: 0 };
  const env = createMockEnv({
    users: [adminUser],
    threads: [{ id: 'th-a1', user_id: 'a-1', title: 'Force Racing', created_at: 1, updated_at: 1 }]
  });
  await dispatchToOwnBot(env, {
    id: 'sub-rec-1',
    type: 'recruitment',
    reference: 'FR-REC-2026-001',
    name: 'Kiran',
    phone: '9876543210',
    email: 'kiran@example.com',
    message: 'Aero',
    answers_json: JSON.stringify({ forceRacingId: 'FR-MEY3-AERO-3210', role: 'Aerodynamics' })
  });
  const msg = env.__db.messages.find(m => m.thread_id === 'th-a1');
  assert.ok(msg.inline_keyboard.includes('Shortlist') && msg.inline_keyboard.includes('Select'));
  assert.ok(!msg.inline_keyboard.includes('Reject'), 'Reject button must be removed');

  const js = await readFile(new URL('../site/bot.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../site/bot.html', import.meta.url), 'utf8');
  const manifest = await readFile(new URL('../site/bot-manifest.json', import.meta.url), 'utf8');
  assert.ok(!js.includes("'/clear'"), '/clear must be removed from CMDS');
  assert.ok(!html.includes('Force Racing Bot'), 'Title must be Force Racing');
  assert.ok(!manifest.includes('Force Racing Bot'), 'Manifest name must be Force Racing');
  assert.ok(!js.includes('Force Racing Bot'), 'UI must use Force Racing instead of Force Racing Bot');
});

test('Admin commands /recruitment, /shortlist, /select, /sponsors, /contact, /submissions work as expected', async () => {
  const adminUser = { id: 'a-1', username: 'boss', role: 'admin', token_version: 1, is_guest: 0 };
  const submissions = [
    { id: 's1', reference: 'FR-REC-2026-AAA111', type: 'contact', name: 'Aarav', email: 'aarav@fr.in', phone: '9876543210', organization: '22ME01', status: 'shortlisted', answers_json: JSON.stringify({ forceRacingId: 'FR-MEY3-AERO-3210', role: 'Aerodynamics', rollNo: '22ME01', branch: 'ME', year: '3rd' }), created_at: 10 },
    { id: 's2', reference: 'FR-REC-2026-BBB222', type: 'contact', name: 'Diya', email: 'diya@fr.in', phone: '9123456789', organization: '22CS02', status: 'selected', answers_json: JSON.stringify({ forceRacingId: 'FR-CSEY3-ELEC-6789', role: 'Electronics', rollNo: '22CS02', branch: 'CSE', year: '3rd' }), created_at: 9 },
    { id: 's3', reference: 'FR-SPN-2026-CCC333', type: 'sponsor', name: 'Vikram', email: 'vikram@acme.com', phone: '9988776655', organization: 'Acme Motors', status: 'in_progress', answers_json: JSON.stringify({ tier: 'Title Partner' }), created_at: 8 },
    { id: 's4', reference: 'FR-CNT-2026-DDD444', type: 'contact', name: 'Neha', email: 'neha@example.com', phone: '9000011111', organization: 'Workshop Visit', status: 'new', answers_json: null, created_at: 7 }
  ];
  const env = createMockEnv({
    users: [adminUser],
    threads: [{ id: 'th-a1', user_id: 'a-1', title: 'Force Racing', created_at: 1, updated_at: 1 }],
    submissions
  });
  const token = await makeAccessToken(adminUser);
  const runCmd = async (text) => {
    const res = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Origin': 'https://force-racing.force-racing.workers.dev', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ thread_id: 'th-a1', text })
    }), env);
    const data = await res.json();
    return data.appended.find(m => m.sender === 'bot');
  };

  const recReply = await runCmd('/recruitment');
  assert.match(recReply.text, /Total Recruitments: 2/);
  assert.equal(recReply.inline_keyboard[0].length, 2);

  const shortReply = await runCmd('/shortlist');
  assert.match(shortReply.text, /Shortlisted Candidates \(1\)/);
  assert.match(shortReply.text, /Aarav/);

  const selReply = await runCmd('/select');
  assert.match(selReply.text, /Selected Candidates \(1\)/);
  assert.match(selReply.text, /Diya/);

  const spnReply = await runCmd('/sponsors');
  assert.match(spnReply.text, /Sponsorship Enquiries · Total: 1/);
  assert.match(spnReply.text, /Acme Motors/);

  const cntReply = await runCmd('/contact');
  assert.match(cntReply.text, /Contact Enquiries · Total: 1/);
  assert.match(cntReply.text, /Neha/);

  const subReply = await runCmd('/submissions');
  assert.match(subReply.text, /Total Submissions: 4/);
});

test('N8N candidates endpoint and QR cross-check endpoint return expected data', async () => {
  const adminUser = { id: 'a-1', username: 'boss', email: 'boss@fr.in', role: 'admin', token_version: 1, is_guest: 0 };
  const memberUser = { id: 'u-1', username: 'diya_elec', email: 'diya@fr.in', display_name: 'Diya', role: 'user', token_version: 1, is_guest: 0 };
  const submissions = [
    { id: 's1', reference: 'FR-REC-2026-AAA111', type: 'contact', name: 'Aarav', email: 'aarav@fr.in', phone: '9876543210', organization: '22ME01', status: 'shortlisted', answers_json: JSON.stringify({ forceRacingId: 'FR-MEY3-AERO-3210', role: 'Aerodynamics', rollNo: '22ME01', branch: 'ME', year: '3rd' }), created_at: 10 },
    { id: 's2', reference: 'FR-REC-2026-BBB222', type: 'contact', name: 'Diya', email: 'diya@fr.in', phone: '9123456789', organization: '22CS02', status: 'selected', answers_json: JSON.stringify({ forceRacingId: 'FR-CSEY3-ELEC-6789', role: 'Electronics', rollNo: '22CS02', branch: 'CSE', year: '3rd' }), created_at: 9 }
  ];
  const env = createMockEnv({ users: [adminUser, memberUser], submissions });

  const n8nRes = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/n8n/candidates?status=shortlisted,selected', {
    headers: { 'X-Force-Webhook-Secret': 'test-n8n-secret' }
  }), env);
  assert.equal(n8nRes.status, 200);
  const n8nData = await n8nRes.json();
  assert.equal(n8nData.count, 2);
  assert.ok(n8nData.candidates[0].emailHtml.includes('FORCE RACING'));
  assert.ok(n8nData.candidates[0].emailHtml.includes('Shortlisted'));
  assert.equal(n8nData.candidates[0].whatsappPhone, '919876543210');

  const csvRes = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/n8n/candidates?format=csv', {
    headers: { 'X-Force-Webhook-Secret': 'test-n8n-secret' }
  }), env);
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.match(csvText, /FR-MEY3-AERO-3210/);
  assert.match(csvText, /FR-CSEY3-ELEC-6789/);

  const token = await makeAccessToken(adminUser);
  const qrHit = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/verify-qr?code=FR-CSEY3-ELEC-6789', {
    headers: { 'Authorization': `Bearer ${token}` }
  }), env);
  const hitData = await qrHit.json();
  assert.equal(hitData.verified, true);
  assert.equal(hitData.existsInTeam, true);
  assert.equal(hitData.record.name, 'Diya');
  assert.equal(hitData.member.username, 'diya_elec');

  const qrMiss = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/verify-qr?code=FR-FAKE-9999', {
    headers: { 'Authorization': `Bearer ${token}` }
  }), env);
  const missData = await qrMiss.json();
  assert.equal(missData.verified, false);
  assert.equal(missData.existsInTeam, false);
});

test('Clicking Shortlist directly dispatches shortlisted email (with resume & previous work requirements) and returns WhatsApp invitation', async () => {
  const adminUser = { id: 'a-1', username: 'boss', email: 'boss@fr.in', role: 'admin', token_version: 1, is_guest: 0 };
  const submissions = [
    { id: 's1', reference: 'FR-REC-2026-AAA111', type: 'contact', name: 'Aarav', email: 'aarav@fr.in', phone: '9876543210', organization: '22ME01', message: 'Built Go-Kart chassis in 2nd year', status: 'new', answers_json: JSON.stringify({ forceRacingId: 'FR-MEY3-AERO-3210', role: 'Aerodynamics', rollNo: '22ME01', branch: 'ME', year: '3rd' }), created_at: 10 }
  ];
  const fetchCalls = [];
  const env = createMockEnv({ users: [adminUser], submissions });
  env.__fetch = async (url, opts) => {
    fetchCalls.push({ url, body: opts?.body ? JSON.parse(opts.body) : null });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const token = await makeAccessToken(adminUser);
  const cbRes = await botApi(new Request('https://force-racing.force-racing.workers.dev/api/bot/callback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Origin': 'https://force-racing.force-racing.workers.dev', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ callback_data: 'sub_status:s1:shortlisted' })
  }), env);
  assert.equal(cbRes.status, 200);
  const cbData = await cbRes.json();
  assert.equal(cbData.ok, true);
  assert.equal(cbData.emailDispatched, true);
  assert.ok(cbData.whatsappUrl.includes('wa.me/919876543210'));
  assert.ok(decodeURIComponent(cbData.whatsappUrl).includes('Updated Resume / CV'));

  const emailCall = fetchCalls.find(c => c.body?.action === 'send_email');
  assert.ok(emailCall, 'Shortlist must directly dispatch send_email');
  assert.equal(emailCall.body.recipientEmail, 'aarav@fr.in');
  assert.ok(emailCall.body.htmlBody.includes('Required Things to Bring for the Interview'));
  assert.ok(emailCall.body.htmlBody.includes('Updated Resume / CV'));
  assert.ok(emailCall.body.htmlBody.includes('Previous Work'));
  assert.ok(emailCall.body.htmlBody.includes('Built Go-Kart chassis in 2nd year'));
});

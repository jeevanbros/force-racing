import test from 'node:test';
import assert from 'node:assert/strict';
import { route } from '../worker/index.js';
import { botApi } from '../worker/bot.js';
import { fakeDB, req, baseEnv } from './helpers.mjs';

test('botApi enforces authentication and same-origin confidentiality', async () => {
  const env = baseEnv({}, fakeDB([]));
  await assert.rejects(
    () => botApi(req('https://force-racing.force-racing.workers.dev/api/bot/threads'), env),
    err => err.status === 401
  );

  const badOrigin = new Request('https://force-racing.force-racing.workers.dev/api/bot/auth/login', {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'a@b.com', password: 'password123' })
  });
  await assert.rejects(() => botApi(badOrigin, env), err => err.status === 403);
});

test('route sets no-store and noindex headers on /api/bot/ responses', async () => {
  let userRow = null;
  const db = fakeDB([
    { match: 'DELETE FROM rate_limits', run: 0 },
    { match: 'INSERT INTO rate_limits', first: { count: 1 } },
    { match: 'SELECT id FROM bot_users WHERE email=? OR username=?', first: null },
    { match: 'SELECT COUNT(*) AS n FROM bot_users', first: { n: 0 } },
    { match: 'INSERT INTO bot_users', run: args => { userRow = { id: args[0], email: args[1], username: args[2], display_name: args[3], password_hash: args[4], avatar_color: args[5], role: args[6], is_guest: args[7], token_version: 1, created_at: args[8] }; return 1; } },
    { match: 'SELECT * FROM bot_users WHERE id=?', first: () => userRow },
    { match: 'SELECT * FROM bot_threads WHERE user_id=?', first: { id: 'th-1', title: 'Force Racing Dispatch' } }
  ]);
  const env = baseEnv({}, db);
  const res = await route(req('https://force-racing.force-racing.workers.dev/api/bot/auth/signup', { 'Content-Type': 'application/json' }, JSON.stringify({
    email: 'lead@forceracing.in',
    password: 'StrongPassword1!',
    username: 'lead',
    display_name: 'Force Lead'
  })), env, { waitUntil() {} });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const body = await res.json();
  assert.equal(body.user.role, 'admin');
  assert.ok(body.access_token && body.refresh_token);
});

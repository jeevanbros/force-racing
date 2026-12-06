import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecruitmentRef, buildSubmissionEmail, submit } from '../worker/submissions.js';
import { notificationText, deliverDue } from '../worker/telegram.js';
import { buildWhatsAppLeadLink, isRecruitmentSubmission, WHATSAPP_COMMUNITY_URL } from '../worker/whatsapp.js';
import { fakeDB, req, baseEnv } from './helpers.mjs';

test('buildRecruitmentRef encodes branch, year, and subsystem', () => {
  assert.equal(buildRecruitmentRef('B2XME000 · ME 2nd Yr', 'Chassis & Aerodynamics', '4K9A'), 'FR-ME-2Y-AER-4K9A');
  assert.equal(buildRecruitmentRef('ECE 3rd Year', 'Powertrain & Engine', '9B2C'), 'FR-ECE-3Y-PWR-9B2C');
  assert.equal(buildRecruitmentRef('CSE 4th Yr', 'Electronics & DAQ', '7F1D'), 'FR-CSE-4Y-ELC-7F1D');
  assert.equal(buildRecruitmentRef('IT 1st Year', 'Corporate PR & Media', '1A2B'), 'FR-IT-1Y-PRM-1A2B');
});

test('buildSubmissionEmail generates logo-watermarked per-type emails with WhatsApp links for recruitment', () => {
  const rec = buildSubmissionEmail({
    type: 'recruitment',
    reference: 'FR-ME-2Y-AER-4K9A',
    name: 'Ananya Sharma',
    organization: 'B2XME000 · ME 2nd Yr',
    tier: 'Chassis & Aerodynamics',
    email: 'ananya@example.com',
    phone: '9876543210',
    message: 'ANSYS CFD and CFRP layup experience.'
  });
  assert.equal(rec.subject, 'Force Racing — New Recruitment');
  assert.doesNotMatch(rec.subject, /RECRUITMENT DOSSIER/);
  assert.doesNotMatch(rec.subject, /FR-ME-2Y-AER-4K9A/);
  assert.doesNotMatch(rec.html, /Force Racing Bot/);
  assert.match(rec.html, /Official Team ID/);
  assert.match(rec.html, /FR-ME-2Y-AER-4K9A/);
  assert.match(rec.html, /force-racing-logo-white-1x1\.png/);
  for (const label of ['Type', 'Name', 'Organization', 'Subsystem', 'Phone', 'Email', 'Description']) {
    assert.match(rec.html, new RegExp(`>${label}<`));
  }
  assert.match(rec.html, /https:\/\/wa\.me\/919876543210\?text=/);
  assert.match(rec.html, /Send WhatsApp Welcome/);
  assert.match(rec.html, /Join WhatsApp community/);
  assert.match(rec.html, /LMIlZGkAP4D9Oz36WfA4bn/);

  const appRec = buildSubmissionEmail({
    type: 'recruitment',
    reference: 'FR-ME-2Y-AER-4K9A',
    name: 'Ananya Sharma',
    organization: 'B2XME000 · ME 2nd Yr',
    tier: 'Chassis & Aerodynamics',
    email: 'ananya@example.com',
    phone: '9876543210',
    message: 'ANSYS CFD and CFRP layup experience.'
  }, { forApplicant: true });
  assert.equal(appRec.subject, 'Force Racing — New Recruitment');
  assert.match(appRec.html, /Join WhatsApp community/);
  assert.doesNotMatch(appRec.html, /Send WhatsApp Welcome/);
  assert.doesNotMatch(appRec.html, /Send WhatsApp invitation/);

  const spn = buildSubmissionEmail({
    type: 'sponsor',
    reference: 'FR26-SPN-AABBCCDD',
    name: 'Ravi Kumar',
    organization: 'Apex Bearings',
    tier: 'Gold Partner',
    email: 'ravi@apex.example',
    phone: '9123456789',
    message: 'Interested in Gold tier.'
  });
  assert.equal(spn.subject, 'Force Racing — Sponsorship & Collaboration Proposal');
  assert.match(spn.html, /Reference ID/);
  assert.doesNotMatch(spn.html, /Send WhatsApp Welcome/);
  assert.doesNotMatch(spn.html, /Join WhatsApp community/);
});

test('Telegram notificationText & deliverDue attach WhatsApp inline buttons for recruitment', async () => {
  const sub = {
    id: 'sub-1',
    reference: 'FR-ME-2Y-AER-4K9A',
    type: 'contact',
    source: 'website',
    name: 'Ananya Sharma',
    email: 'ananya@example.com',
    phone: '9876543210',
    organization: 'B2XME000 · ME 2nd Yr',
    message: 'CFD wing design',
    answers_json: JSON.stringify({ tier: 'Chassis & Aerodynamics' }),
    submitted_at: '2026-12-06T15:00:00Z'
  };
  assert.equal(isRecruitmentSubmission(sub), true);
  const text = notificationText(sub);
  assert.match(text, /Type: recruitment/);
  assert.match(text, /Subsystem: Chassis & Aerodynamics/);

  const waUrl = buildWhatsAppLeadLink(sub);
  assert.ok(waUrl.startsWith('https://wa.me/919876543210?text='));

  const sentPayloads = [];
  const db = fakeDB([
    { match: 'SELECT j.id FROM notification_jobs', all: [{ id: 'job-1' }] },
    { match: "UPDATE notification_jobs SET status='sending'", first: { id: 'job-1', submission_id: 'sub-1', recipient_id: '12345', next_part: 0, attempts: 1 } },
    { match: 'SELECT * FROM submissions WHERE id=?', first: sub },
    { match: "SELECT chat_id FROM recipients WHERE chat_id=? AND status='approved'", first: { chat_id: '12345' } },
    { match: "UPDATE notification_jobs SET next_part=", run: { meta: { changes: 1 } } },
    { match: "UPDATE notification_jobs SET status='sent'", run: { meta: { changes: 1 } } }
  ]);
  const env = baseEnv({
    TELEGRAM_BOT_TOKEN: '123456:TESTTOKEN_0123456789abcdef0123456789',
    __fetch: async (_url, init) => {
      sentPayloads.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }), { status: 200 });
    }
  }, db);

  await deliverDue(env);
  assert.equal(sentPayloads.length, 1);
  const kb = sentPayloads[0].reply_markup?.inline_keyboard?.[0];
  assert.equal(kb.length, 2);
  assert.equal(kb[0].text, 'Send WhatsApp Welcome');
  assert.equal(kb[0].url, waUrl);
  assert.equal(kb[1].url, WHATSAPP_COMMUNITY_URL);
});

test('submit() dispatches sync email for new submission and skips email on idempotent retry', async () => {
  const fetchCalls = [];
  let savedRow = null;
  const db = fakeDB([
    { match: 'DELETE FROM rate_limits', run: { meta: { changes: 0 } } },
    { match: 'INSERT INTO rate_limits', first: { count: 1 } },
    { match: 'SELECT id,reference,payload_hash FROM submissions', first: () => savedRow },
    { match: 'SELECT value FROM settings', first: { value: JSON.stringify({ formsEnabled: true, gmailEnabled: true, contact: { email: 'team@example.com' } }) } },
    { match: 'SELECT COUNT(*) AS count FROM bot_users', first: { count: 1 } },
    { match: 'SELECT id FROM bot_users WHERE role', all: [{ id: 'admin-1' }] },
    { match: 'SELECT * FROM bot_threads WHERE user_id=?', first: { id: 'th-1', title: 'Force Racing Dispatch' } },
    {
      match: 'INSERT INTO submissions',
      run: (args) => {
        savedRow = { id: args[0], reference: args[1], payload_hash: args[13] };
        return 1;
      }
    }
  ]);

  const env = baseEnv({
    TELEGRAM_BOT_TOKEN: '123456:TESTTOKEN_0123456789abcdef0123456789',
    TELEGRAM_WEBHOOK_SECRET: 'b'.repeat(64),
    GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/test/exec',
    __fetch: async (url, init) => {
      fetchCalls.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
    }
  }, db);

  const pending = [];
  const ctx = { waitUntil: p => pending.push(p) };
  const payload = {
    type: 'recruitment',
    name: 'Ananya Sharma',
    email: 'ananya@example.com',
    phone: '9876543210',
    organization: 'B2XME000 · ME 2nd Yr',
    tier: 'Chassis & Aerodynamics',
    message: 'Aerodynamics and CFD modeling experience.',
    consent: true,
    idempotencyKey: 'key_1234567890abcdef'
  };

  // First submission: dispatches email & bot notification in parallel (awaited via ctx.waitUntil)
  const res1 = await submit(req('https://force-racing.force-racing.workers.dev/api/submissions', { 'Content-Type': 'application/json' }, JSON.stringify(payload)), env, ctx);
  await Promise.all(pending);
  assert.equal(res1.status, 201);
  assert.equal(fetchCalls.length, 2);
  assert.equal(fetchCalls[0].body.sendEmail, true);
  assert.equal(fetchCalls[0].body.recipientEmail, 'team@example.com');
  assert.equal(fetchCalls[1].body.recipientEmail, 'ananya@example.com');
  assert.equal(fetchCalls[0].body.subject, 'Force Racing — New Recruitment');

  // Idempotent retry with matching payload_hash: skips duplicate email
  savedRow.payload_hash = (await import('../worker/core.js').then(m => m.sha(JSON.stringify({
    type: payload.type, name: payload.name, email: payload.email, phone: payload.phone,
    organization: payload.organization, tier: payload.tier, message: payload.message, consent: true
  }))));
  const res2 = await submit(req('https://force-racing.force-racing.workers.dev/api/submissions', { 'Content-Type': 'application/json' }, JSON.stringify(payload)), env, ctx);
  assert.equal(res2.status, 201);
  assert.equal(fetchCalls.length, 2);
});

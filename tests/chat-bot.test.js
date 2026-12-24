import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatApi } from '../worker/chat.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function makeMockEnv({ aiReply = 'Mock Force Racing reply.', logs = [] } = {}) {
  const captured = { aiCalls: [], fetchCalls: [] };
  const env = {
    ADMIN_PASSWORD: 'F2026',
    SESSION_SECRET: 'e460a105693083b8c354778f2abf94f278393c0988d02084d8fc96b7ad43963b',
    GOOGLE_SHEETS_WEBHOOK_URL: 'https://example.com/webhook',
    __fetch: async (url, init) => {
      captured.fetchCalls.push({ url, init });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              async first() {
                if (sql.includes('rate_limits')) return { count: 1 };
                return null;
              },
              async all() { return { results: [] }; },
              async run() {
                if (sql.startsWith('INSERT INTO chat_unanswered_logs')) logs.push(args);
                return { success: true };
              }
            };
          }
        };
      }
    },
    AI: {
      async run(model, input) {
        captured.aiCalls.push({ model, input });
        if (model.includes('bge')) {
          return { data: [new Array(768).fill(0.01)] };
        }
        return { response: aiReply };
      }
    },
    VECTORIZE: {
      async query() {
        return {
          matches: [
            { id: 'support-0', metadata: { url: '/support', title: 'Support', text: 'Gold Partner up to 1.25 lakh' } },
            { id: 'recruitment-0', metadata: { url: '/recruitment', title: 'Recruitment', text: 'Join Force Racing' } },
            { id: 'contact-0', metadata: { url: '/contact', title: 'Contact', text: 'Md. Sohail +91 80083 91525' } }
          ]
        };
      }
    }
  };
  return { env, captured };
}

test('chatApi rejects messages over 500 characters', async () => {
  const { env } = makeMockEnv();
  const req = new Request('https://example.com/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'a'.repeat(501) }] })
  });
  await assert.rejects(() => chatApi(req, env), err => err.status === 400);
});

test('chatApi sends top 3 chunks and last 4 messages to Workers AI and logs unanswered questions', async () => {
  const logs = [];
  const { env, captured } = makeMockEnv({
    aiReply: "I don't have that information right now. Please contact our team manager, Md. Sohail (+91 80083 91525), or email team.force.racing.kitsw@gmail.com.",
    logs
  });
  const history = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `msg-${i}`
  }));
  history.push({ role: 'user', content: 'What is the weather today?' });

  const req = new Request('https://example.com/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
    body: JSON.stringify({ messages: history, lang: 'en', pageUrl: '/' })
  });

  const res = await chatApi(req, env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.sources.length, 3);

  const llmCall = captured.aiCalls.find(c => c.model.includes('llama'));
  assert.ok(llmCall, 'LLM model was called');
  // 1 system prompt + last 4 conversation messages = 5
  assert.equal(llmCall.input.messages.length, 5);
  assert.equal(logs.length, 1, 'Unanswered question was logged');
});

test('chatApi /api/chat/lead sends lead email to team.force.racing.kitsw@gmail.com', async () => {
  const { env, captured } = makeMockEnv();
  const req = new Request('https://example.com/api/chat/lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
    body: JSON.stringify({
      source: 'lead',
      name: 'Ravi Kumar',
      organization: 'Acme Corp',
      email: 'ravi@acme.com',
      phone: '+91 9876543210'
    })
  });

  const res = await chatApi(req, env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(captured.fetchCalls.length, 1);
  const sentBody = JSON.parse(captured.fetchCalls[0].init.body);
  assert.equal(sentBody.recipientEmail, 'team.force.racing.kitsw@gmail.com');
});

test('all public HTML pages load /modules/chatbot/chatbot.js', async () => {
  const pages = ['index.html', 'cars.html', 'team.html', 'recruitment.html', 'support.html', 'contact.html', 'alumni.html', 'trail.html', 'privacy.html', '404.html'];
  for (const p of pages) {
    const html = await readFile(join(ROOT, 'site', p), 'utf8');
    assert.match(html, /<script src="\/modules\/chatbot\/chatbot\.js" defer><\/script>/, `${p} includes chatbot.js`);
  }
});

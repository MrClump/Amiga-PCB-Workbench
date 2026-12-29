#!/usr/bin/env node
'use strict';
// The feedback Worker (#323), run in Node with stand-ins for its email and rate limit bindings. Nothing is
// sent and Cloudflare is not contacted, so this does not show that an email arrives.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const folder = path.join(root, 'workers/feedback');
const [PUBLIC, DEVELOPMENT] = ['https://amigapcbworkbench.app', 'https://dev.amigapcbworkbench.app'];
const good = { type: 'bug', message: 'It does not work.', version: 'v0.30.00+dev', board: 'Amiga 500 — Rev 8A' };

async function main() {
  // Someone hosting their own copy may delete the Worker.
  if (!fs.existsSync(folder)) return console.log('No feedback Worker here; nothing to check.');
  const module = await import(pathToFileURL(path.join(folder, 'feedback.mjs')).href);
  const worker = module.default;

  function setup({ allow = true, fail = false, secrets = true } = {}) {
    const sent = [], keys = [];
    const env = {
      EMAIL: { send: async mail => { if (fail) throw new Error('refused'); sent.push(mail); } },
      RATE_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: allow }; } },
      ...(secrets ? { FEEDBACK_FROM: 'sender@example.org', FEEDBACK_TO: 'owner@example.net' } : {})
    };
    return { env, sent, keys };
  }
  async function send(body, { env = setup().env, origin = PUBLIC, method = 'POST', type = 'application/json', url = 'https://api.amigapcbworkbench.app/feedback' } = {}) {
    const headers = { 'CF-Connecting-IP': '192.0.2.7' };
    if (origin) headers.Origin = origin;
    if (type) headers['Content-Type'] = type;
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    const response = await worker.fetch(new Request(url, { method, headers, ...(method === 'POST' ? { body: text } : {}) }), env);
    return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
  }

  // A message from each website is sent, to the fixed recipient.
  for (const origin of [PUBLIC, DEVELOPMENT]) {
    const { env, sent, keys } = setup();
    const result = await send(good, { env, origin });
    assert.deepEqual([result.status, result.body], [200, { ok: true }]);
    assert.equal(result.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(sent, [{ from: 'sender@example.org', to: 'owner@example.net', subject: 'Feedback: Bug', text: 'From: no address given\nApp version: v0.30.00+dev\nBoard: Amiga 500 — Rev 8A\n\nIt does not work.\n' }]);
    assert.deepEqual(keys, ['192.0.2.7']);
  }

  // No board, a reply address, another type and Windows line ends; extra fields cannot redirect the email.
  const full = setup();
  await send({ type: 'idea', message: ' One\r\nTwo\u0007\tthree ', version: 'v1.2.3', board: '', email: ' visitor@example.com ', to: 'else@example.com', from: 'else@example.com', subject: 'Mine' }, { env: full.env });
  assert.deepEqual(full.sent, [{ from: 'sender@example.org', to: 'owner@example.net', subject: 'Feedback: Idea', text: 'From: visitor@example.com\nApp version: v1.2.3\nBoard: Not applicable\n\nOne\nTwo\tthree\n', replyTo: 'visitor@example.com' }]);

  // The browser's question before sending, and other methods and addresses.
  const asked = await send('', { method: 'OPTIONS' });
  assert.equal(asked.status, 204);
  assert.equal(asked.headers.get('Access-Control-Allow-Methods'), 'POST');
  assert.equal(asked.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
  assert.equal((await send('', { method: 'GET' })).status, 405);
  assert.equal((await send(good, { url: 'https://api.amigapcbworkbench.app/other' })).status, 404);

  // Only the two websites; the others are told nothing they can read.
  for (const origin of ['https://example.com', 'https://www.amigapcbworkbench.app', 'http://amigapcbworkbench.app', 'null', null]) {
    const { env, sent } = setup();
    const result = await send(good, { env, origin });
    assert.equal(result.status, 403, String(origin));
    assert.equal(result.headers.get('Access-Control-Allow-Origin'), null);
    assert.equal(sent.length, 0);
  }

  // What is refused is not sent.
  const refused = async (body, status, expected, options = {}) => {
    const { env, sent } = setup(options);
    const result = await send(body, { env, ...options.request });
    assert.deepEqual([result.status, result.body], [status, expected], JSON.stringify(body).slice(0, 80));
    assert.equal(sent.length, 0);
  };
  await refused(good, 415, { error: 'type' }, { request: { type: 'text/plain' } });
  await refused(good, 429, { error: 'rate-limited' }, { allow: false });
  // A refused message is not counted against the visitor.
  const uncounted = setup();
  await send({ ...good, message: '' }, { env: uncounted.env });
  assert.deepEqual(uncounted.keys, []);
  await refused({ ...good, message: 'x'.repeat(module.LIMITS.body) }, 413, { error: 'too-long' });
  await refused('{', 400, { error: 'invalid', field: 'body' });
  await refused('[1]', 400, { error: 'invalid', field: 'body' });
  await refused('null', 400, { error: 'invalid', field: 'body' });
  const wrong = {
    type: [undefined, 'spam', 'toString', 1],
    message: [undefined, '', '  \n ', 'x'.repeat(5001), ['a']],
    version: [undefined, '', '0.30.00', 'v1.0', 'v1.2.3\nBoard: x'],
    board: ['x'.repeat(81), 'A\nB', 'A\u2028B', null],
    email: ['nobody', 'a@b', 'a@example.com\r\nBcc: else@example.com', 'a@example.com\n', 'a@example.com, else@example.com', 'Name <a@example.com>', `${'a'.repeat(250)}@example.com`, 7]
  };
  for (const [field, values] of Object.entries(wrong)) {
    for (const value of values) await refused({ ...good, [field]: value }, 400, { error: 'invalid', field });
  }
  assert.equal((await send({ ...good, message: 'x'.repeat(5000) })).status, 200, 'the longest message is sent');

  // The trap field: said to be sent, and dropped.
  const trapped = setup();
  assert.equal((await send({ ...good, website: 'https://spam.example' }, { env: trapped.env })).status, 200);
  assert.equal(trapped.sent.length, 0);

  // A failure says nothing about its cause, and nothing is logged.
  const logged = [], console_ = { ...console };
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) console[name] = (...words) => logged.push(words);
  try {
    await refused(good, 502, { error: 'send-failed' }, { fail: true });
    await refused(good, 502, { error: 'send-failed' }, { secrets: false });
  } finally { Object.assign(console, console_); }
  assert.deepEqual(logged, []);
  assert.doesNotMatch(fs.readFileSync(path.join(folder, 'feedback.mjs'), 'utf8'), /console\./);

  // The websites it accepts are the app's own, and the committed configuration keeps no logs and no address.
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js/site-config.js'), 'utf8'), context);
  assert.deepEqual([...module.ALLOWED_ORIGINS], [...context.window.PCB_SITE_CONFIG.approvedOnlineOrigins]);
  const config = JSON.parse(fs.readFileSync(path.join(folder, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.deepEqual(config.observability, { enabled: false });
  assert.equal(config.workers_dev, false);
  assert.deepEqual(config.ratelimits[0].simple, { limit: 1, period: 60 });
  assert.equal(config.preview_urls, false);
  assert.deepEqual(config.send_email, [{ name: 'EMAIL' }]);
  assert.equal(config.vars, undefined);
  assert.doesNotMatch(JSON.stringify(config), /@/);

  console.log('Feedback Worker checks passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });

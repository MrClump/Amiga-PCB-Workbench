// The website's feedback form sends here (#323). A Cloudflare Worker: it checks one message and emails it to
// one fixed recipient. It is no part of the application, and is in neither the offline ZIP nor the website's
// files. It stores nothing and logs nothing, so that no message or visitor address is kept by it.
//
// Bindings, in wrangler.jsonc: EMAIL (send_email) and RATE_LIMITER. Secrets, set where it runs and never in
// the repository: FEEDBACK_TO (the recipient) and FEEDBACK_FROM (the sender, on the project's own domain).
//
// POST /feedback, as application/json: { type, message, version, board?, email?, website? }. The answer is
// { ok: true } or { error: <code> }. Everything sent is untrusted.

// The websites that may send; the same as approvedOnlineOrigins in js/site-config.js, which the test checks.
export const ALLOWED_ORIGINS = Object.freeze(['https://amigapcbworkbench.app', 'https://dev.amigapcbworkbench.app']);
export const PATH = '/feedback';
export const TYPES = Object.freeze({ bug: 'Bug', idea: 'Idea', other: 'Other' });
export const LIMITS = Object.freeze({ body: 32 * 1024, message: 5000, email: 254, board: 80 });

// Characters that could end a line or hide text. A message may keep its tabs and line breaks.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const CONTROL_IN_MESSAGE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g;
const ADDRESS = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;
const VERSION = /^v\d{1,4}\.\d{1,4}\.\d{1,4}(\+dev)?$/;

function answer(status, body, origin, headers = {}) {
  const all = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin', ...headers };
  if (origin) all['Access-Control-Allow-Origin'] = origin;
  if (body) all['Content-Type'] = 'application/json';
  return new Response(body ? JSON.stringify(body) : null, { status, headers: all });
}

// The body as text, or null if it is longer than the limit. It is not read past the limit.
async function readBody(request) {
  if (!request.body) return '';
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let text = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > LIMITS.body) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
}

// The fields, checked: { type, message, version, board, email } or { invalid: <field> }.
export function checkFields(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { invalid: 'body' };
  const { type, message, version, board = '', email = '' } = data;
  if (typeof type !== 'string' || !Object.hasOwn(TYPES, type)) return { invalid: 'type' };
  if (typeof message !== 'string') return { invalid: 'message' };
  const text = message.replace(/\r\n?/g, '\n').replace(CONTROL_IN_MESSAGE, '').trim();
  if (!text || text.length > LIMITS.message) return { invalid: 'message' };
  if (typeof version !== 'string' || !VERSION.test(version)) return { invalid: 'version' };
  if (typeof board !== 'string' || board.length > LIMITS.board || CONTROL.test(board)) return { invalid: 'board' };
  // The only field that goes into an email header, so a line break anywhere in it is refused, not removed.
  if (typeof email !== 'string' || CONTROL.test(email)) return { invalid: 'email' };
  const address = email.trim();
  if (address && (address.length > LIMITS.email || !ADDRESS.test(address))) return { invalid: 'email' };
  return { type, message: text, version, board: board.trim(), email: address };
}

// The email. The subject has no text of the visitor's, because Cloudflare records it. The sender and the
// recipient are the project's; a visitor's address, if given, is only where a reply goes.
export function composeEmail({ type, message, version, board, email }, { from, to }) {
  const mail = {
    from, to,
    subject: `Feedback: ${TYPES[type]}`,
    // The address is written out too, because a mail program may not show where a reply will go.
    text: `From: ${email || 'no address given'}\nApp version: ${version}\nBoard: ${board || 'Not applicable'}\n\n${message}\n`
  };
  if (email) mail.replyTo = email;
  return mail;
}

async function receive(request, env, origin) {
  if (request.method === 'OPTIONS') {
    return answer(204, null, origin, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
  }
  if (request.method !== 'POST') return answer(405, { error: 'method' }, origin, { Allow: 'POST, OPTIONS' });
  // Asking for this type makes a browser ask permission first (OPTIONS) before another site's page can send.
  if ((request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') return answer(415, { error: 'type' }, origin);
  const body = await readBody(request);
  if (body === null) return answer(413, { error: 'too-long' }, origin);
  let data;
  try { data = JSON.parse(body); } catch { return answer(400, { error: 'invalid', field: 'body' }, origin); }
  // A field that the form hides from people. A program that fills it is told that all went well.
  if (data && data.website) return answer(200, { ok: true }, origin);
  const fields = checkFields(data);
  if (fields.invalid) return answer(400, { error: 'invalid', field: fields.invalid }, origin);
  // Counted only now, so that a refused message does not use up the visitor's turn.
  // The visitor's IP address is used to count their requests, and for nothing else.
  const { success } = await env.RATE_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
  if (!success) return answer(429, { error: 'rate-limited' }, origin, { 'Retry-After': '60' });
  if (!env.FEEDBACK_FROM || !env.FEEDBACK_TO) throw new Error('not configured');
  await env.EMAIL.send(composeEmail(fields, { from: env.FEEDBACK_FROM, to: env.FEEDBACK_TO }));
  return answer(200, { ok: true }, origin);
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== PATH) return answer(404, { error: 'not-found' });
    // Stops other websites' pages. A program can claim any origin, which is why requests are also limited.
    const origin = request.headers.get('Origin');
    if (!ALLOWED_ORIGINS.includes(origin)) return answer(403, { error: 'origin' });
    try {
      return await receive(request, env, origin);
    } catch {
      return answer(502, { error: 'send-failed' }, origin); // Not logged: an error can quote the message.
    }
  }
};

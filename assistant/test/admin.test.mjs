// The admin API: login, access control, and what the public pages are allowed to see.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.OPENAI_API_KEY ||= 'test';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'novi-test-'));
const { hashPassword } = await import('../server/auth.mjs');
process.env.ADMIN_PASSWORD_HASH = await hashPassword('test-password');
const { server } = await import('../server/index.mjs');
const { buildRequest } = await import('../server/quote.mjs');
const store = await import('../server/store.mjs');
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}`;
let token = '';
const call = async (method, p, body, headers = {}) => {
  const res = await fetch(url + p, { method, headers: { origin: 'https://novifaro.ca', ...(token && { authorization: `Bearer ${token}` }), ...headers }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
test.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(process.env.DATA_DIR, { recursive: true }); });

test('admin: nothing works without logging in', async () => {
  for (const [m, p] of [['GET', 'state'], ['GET', 'messages'], ['PUT', 'projects/01'], ['PUT', 'articles/x'], ['DELETE', 'articles/x'], ['POST', 'images']]) assert.equal((await call(m, `/api/admin/${p}`, m === 'GET' ? undefined : {})).status, 401, p);
  assert.equal((await call('GET', '/api/admin/state', undefined, { authorization: `Bearer ${Date.now() + 1e9}.forged` })).status, 401);
});
test('admin: right password logs in, other origins are refused', async () => {
  assert.equal((await call('POST', '/api/admin/login', { password: 'nope' })).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { password: 'test-password' }, { origin: 'https://evil.example' })).status, 403);
  const r = await call('POST', '/api/admin/login', { password: 'test-password' });
  assert.equal(r.status, 200); token = r.body.token;
});
test('projects: hiding one reaches the public pages', async () => {
  await call('PUT', '/api/admin/projects/03', { hidden: true });
  assert.deepEqual((await call('GET', '/api/site')).body.hiddenProjects, ['03']);
  await call('PUT', '/api/admin/projects/03', { hidden: false });
  assert.deepEqual((await call('GET', '/api/site')).body.hiddenProjects, []);
});
test('articles: drafts stay private, published ones are public, slugs are safe', async () => {
  const a = { create: true, title: 'Hello', body: '<p>Text</p>', status: 'draft', date: '2026-01-02' };
  assert.equal((await call('PUT', '/api/admin/articles/hello', a)).status, 200);
  assert.equal((await call('GET', '/api/articles/hello')).status, 404);
  assert.equal((await call('GET', '/api/site')).body.articles.length, 0);
  assert.equal((await call('PUT', '/api/admin/articles/hello', a)).status, 400, 'create must not overwrite');
  await call('PUT', '/api/admin/articles/hello', { ...a, create: false, status: 'published' });
  assert.equal((await call('GET', '/api/articles/hello')).body.body, '<p>Text</p>');
  for (const slug of ['__proto__', '..%2Fx', 'A']) assert.notEqual((await call('PUT', `/api/admin/articles/${slug}`, a)).status, 200);
  assert.equal((await call('GET', '/api/articles/constructor')).status, 404);
  assert.equal((await call('DELETE', '/api/admin/articles/hello')).status, 200);
});
test('images: only real picture types, served back', async () => {
  assert.equal((await call('POST', '/api/admin/images', { data: 'data:image/svg+xml;base64,AAAA' })).status, 400);
  const { body } = await call('POST', '/api/admin/images', { data: `data:image/png;base64,${Buffer.from('x').toString('base64')}` });
  assert.equal((await fetch(`${url}/media/${body.name}`)).headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${url}/media/..%2Fstore.json`)).status, 404);
});
test('messages: saved, handled and deleted', async () => {
  const m = store.addInbox('order', { name: 'Dana' }, null);
  assert.equal((await call('PUT', `/api/admin/inbox/${m.id}`, { done: true })).status, 200);
  assert.equal((await call('GET', '/api/admin/messages')).body.inbox[0].done, true);
  assert.equal((await call('DELETE', `/api/admin/inbox/${m.id}`)).status, 200);
  const turns = (n) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: String(i) }));
  store.saveConversation('c1', '', turns(41)); store.saveConversation('c1', '', turns(41));
  assert.equal(store.messages().conversations[0].messages.length, 43, 'a cut-off history is appended, not swapped in');
});
test('requests: contact details must be typed by the visitor', () => {
  const r = { kind: 'callback', name: 'Dana', email: 'Not provided', phone: '416-555-0100', company: 'Not provided', details: 'Call about a shop', preferred_time: 'Not discussed' };
  assert.equal(buildRequest(r, 'call me at 416 555 0100').fields.phone, '416-555-0100');
  assert.ok(buildRequest(r, 'call me').error);
  assert.ok(buildRequest({ ...r, phone: 'Not provided' }, 'hi').error);
});
test('admin: repeated wrong passwords are blocked, even the right one after that', async () => {
  for (let i = 0; i < 5; i++) await call('POST', '/api/admin/login', { password: 'nope' });
  assert.equal((await call('POST', '/api/admin/login', { password: 'test-password' })).status, 429);
});

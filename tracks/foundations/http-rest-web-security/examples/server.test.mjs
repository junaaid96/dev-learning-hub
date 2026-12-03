// node --test: spins the API up on a random port and checks HTTP semantics and security behaviour.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './server.mjs';
import { signJwt, verifyJwt, hashPassword, verifyPassword, createRateLimiter } from './security.mjs';

const SECRET = 'test-secret';
let server, base;
before(async () => {
  server = createApp({ jwtSecret: SECRET, allowedOrigins: ['https://shop.example.com'] });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = (path, opts = {}) => fetch(base + path, opts);
const login = async (password = 'correct horse battery staple') =>
  call('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'rahim@example.com', password }) });
const adminToken = () => signJwt({ sub: '1', role: 'admin' }, SECRET);

test('GET /products returns a page, a cursor and security headers', async () => {
  const res = await call('/products');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.data.map((p) => p.name), ['Pixel 10', 'Galaxy A57']);
  assert.equal(body.next, '/products?limit=2&after=2');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const page2 = await (await call(body.next)).json();
  assert.deepEqual(page2.data.map((p) => p.id), [3, 4]);
  assert.equal(page2.next, null);
});

test('conditional GET: If-None-Match with the ETag returns 304 and no body', async () => {
  const first = await call('/products/1');
  const etag = first.headers.get('etag');
  assert.equal(etag, '"v1"');
  const second = await call('/products/1', { headers: { 'If-None-Match': etag } });
  assert.equal(second.status, 304);
  assert.equal(await second.text(), '');
});

test('unknown resources and methods use problem+json with the right status', async () => {
  const nf = await call('/products/999');
  assert.equal(nf.status, 404);
  assert.equal(nf.headers.get('content-type'), 'application/problem+json');
  assert.equal((await nf.json()).title, 'Not Found');
  const put = await call('/products', { method: 'PUT' });
  assert.equal(put.status, 405);
  assert.equal(put.headers.get('allow'), 'GET, POST');
});

test('login: wrong password → 401 with a generic message; right password → JWT', async () => {
  const bad = await login('wrong');
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).detail, 'Invalid email or password');
  const ok = await login();
  assert.equal(ok.status, 200);
  const { access_token } = await ok.json();
  assert.equal(verifyJwt(access_token, SECRET).role, 'admin');
});

test('writes need a valid token (401) and the right role (403)', async () => {
  const headers = { 'Content-Type': 'application/json' };
  const body = JSON.stringify({ name: 'Mouse', price: 900 });
  assert.equal((await call('/products', { method: 'POST', headers, body })).status, 401);
  const forged = adminToken().slice(0, -2) + 'xx';
  assert.equal((await call('/products', { method: 'POST', headers: { ...headers, Authorization: `Bearer ${forged}` }, body })).status, 401);
  const customer = signJwt({ sub: '2', role: 'customer' }, SECRET);
  assert.equal((await call('/products', { method: 'POST', headers: { ...headers, Authorization: `Bearer ${customer}` }, body })).status, 403);
});

test('POST validates input (415, 400, 422, 409) and rejects mass assignment', async () => {
  const auth = { Authorization: `Bearer ${adminToken()}` };
  assert.equal((await call('/products', { method: 'POST', headers: { ...auth, 'Content-Type': 'text/plain' }, body: 'x' })).status, 415);
  assert.equal((await call('/products', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{oops' })).status, 400);
  const invalid = await call('/products', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'X', price: -5, role: 'admin' }) });
  assert.equal(invalid.status, 422);
  assert.deepEqual((await invalid.json()).errors.map((e) => e.field), ['name', 'price', 'role']);
  const dup = await call('/products', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'pixel 10', price: 1 }) });
  assert.equal(dup.status, 409);
});

test('POST creates with 201 + Location, and an Idempotency-Key makes retries safe', async () => {
  const headers = { Authorization: `Bearer ${adminToken()}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'abc-123' };
  const body = JSON.stringify({ name: 'USB-C Hub', price: 3500 });
  const first = await call('/products', { method: 'POST', headers, body });
  assert.equal(first.status, 201);
  const created = await first.json();
  assert.equal(first.headers.get('location'), `/products/${created.id}`);
  const retry = await call('/products', { method: 'POST', headers, body });
  assert.equal(retry.status, 201);
  assert.equal(retry.headers.get('idempotent-replayed'), 'true');
  assert.equal((await retry.json()).id, created.id); // no duplicate created
});

test('PATCH uses optimistic concurrency: 428 without If-Match, 412 with a stale ETag', async () => {
  const headers = { Authorization: `Bearer ${adminToken()}`, 'Content-Type': 'application/json' };
  const body = JSON.stringify({ price: 2500 });
  assert.equal((await call('/products/3', { method: 'PATCH', headers, body })).status, 428);
  const ok = await call('/products/3', { method: 'PATCH', headers: { ...headers, 'If-Match': '"v1"' }, body });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('etag'), '"v2"');
  const stale = await call('/products/3', { method: 'PATCH', headers: { ...headers, 'If-Match': '"v1"' }, body });
  assert.equal(stale.status, 412);
});

test('body size is limited (413)', async () => {
  const headers = { Authorization: `Bearer ${adminToken()}`, 'Content-Type': 'application/json' };
  const res = await call('/products', { method: 'POST', headers, body: JSON.stringify({ name: 'x'.repeat(20_000), price: 1 }) });
  assert.equal(res.status, 413);
});

test('CORS: allow-listed origin gets headers, others do not', async () => {
  const ok = await call('/products', { method: 'OPTIONS', headers: { Origin: 'https://shop.example.com', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://shop.example.com');
  const evil = await call('/products', { headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
});

test('login is rate limited after 5 attempts per minute (429 + Retry-After)', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await login('nope');
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get('retry-after')) > 0);
});

test('unit: JWT rejects tampering, expiry and alg confusion', () => {
  const t = signJwt({ sub: '1' }, SECRET, { expiresInSec: 60, now: 0 });
  assert.equal(verifyJwt(t, SECRET, { now: 1000 }).sub, '1');
  assert.throws(() => verifyJwt(t, SECRET, { now: 61_000 }), /expired/);
  assert.throws(() => verifyJwt(t, 'other-secret', { now: 1000 }), /signature/);
  const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${t.split('.')[1]}.`;
  assert.throws(() => verifyJwt(none, SECRET, { now: 1000 }), /alg/);
});

test('unit: password hashes are salted and verifiable', () => {
  const a = hashPassword('s3cret');
  const b = hashPassword('s3cret');
  assert.notEqual(a, b); // different salts
  assert.ok(verifyPassword('s3cret', a));
  assert.ok(!verifyPassword('S3cret', a));
});

test('unit: token bucket refills over time', () => {
  let t = 0;
  const take = createRateLimiter({ capacity: 2, refillPerSec: 1, now: () => t });
  assert.ok(take('ip').allowed);
  assert.ok(take('ip').allowed);
  assert.ok(!take('ip').allowed);
  t = 1000;
  assert.ok(take('ip').allowed);
});

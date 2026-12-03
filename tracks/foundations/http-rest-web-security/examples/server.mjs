// A dependency-free REST API that demonstrates HTTP semantics and web-security basics:
// status codes, Location, ETag/304, problem+json errors (RFC 9457), pagination, CORS allow-list,
// security headers, JWT auth, password hashing, rate limiting, idempotency keys and body limits.
// Run: node server.mjs   (PORT=3000 JWT_SECRET=... optional)
import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword, signJwt, verifyJwt, createRateLimiter, securityHeaders } from './security.mjs';

export function createApp({ jwtSecret = process.env.JWT_SECRET ?? 'dev-only-secret-change-me', allowedOrigins = ['http://localhost:5173'], now = () => Date.now() } = {}) {
  const users = new Map([['rahim@example.com', { id: 1, email: 'rahim@example.com', role: 'admin', password: hashPassword('correct horse battery staple') }]]);
  const products = new Map();
  let nextId = 1;
  for (const [name, price] of [['Pixel 10', 89999], ['Galaxy A57', 42999], ['Clean Code', 2800], ['Desk Lamp', 1500]]) {
    const id = nextId++;
    products.set(id, { id, name, price, version: 1 });
  }
  const idempotency = new Map(); // Idempotency-Key -> { status, body }
  const loginLimiter = createRateLimiter({ capacity: 5, refillPerSec: 5 / 60, now }); // 5 attempts/minute

  // ---------- helpers ----------
  const json = (res, status, body, headers = {}) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { ...securityHeaders, ...(payload && { 'Content-Type': 'application/json; charset=utf-8' }), ...headers });
    res.end(payload);
  };
  // RFC 9457 Problem Details: one machine-readable error shape for every failure
  const problem = (res, status, title, detail, extra = {}, headers = {}) => {
    res.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/problem+json', ...headers });
    res.end(JSON.stringify({ type: `https://example.com/problems/${title.toLowerCase().replace(/\s+/g, '-')}`, title, status, detail, ...extra }));
  };
  const etagOf = (body) => `"${createHash('sha256').update(JSON.stringify(body)).digest('base64url').slice(0, 16)}"`;

  async function readJson(req, limit = 10_000) {
    const type = req.headers['content-type'] ?? '';
    if (!type.startsWith('application/json')) throw Object.assign(new Error('Send Content-Type: application/json'), { status: 415, title: 'Unsupported Media Type' });
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) throw Object.assign(new Error(`Body larger than ${limit} bytes`), { status: 413, title: 'Content Too Large' });
      chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
    catch { throw Object.assign(new Error('Body is not valid JSON'), { status: 400, title: 'Bad Request' }); }
  }

  function validateProduct(body, { partial = false } = {}) {
    const errors = [];
    if (!partial || 'name' in body) {
      if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.length > 100) errors.push({ field: 'name', message: 'must be 2-100 characters' });
    }
    if (!partial || 'price' in body) {
      if (!Number.isInteger(body.price) || body.price < 0) errors.push({ field: 'price', message: 'must be a non-negative integer (minor units)' });
    }
    const unknown = Object.keys(body).filter((k) => !['name', 'price'].includes(k)); // reject mass-assignment of e.g. "id" or "role"
    if (unknown.length) errors.push({ field: unknown.join(','), message: 'unknown field' });
    return errors;
  }

  function authenticate(req) {
    const auth = req.headers.authorization ?? '';
    const [scheme, token] = auth.split(' ');
    if (scheme !== 'Bearer' || !token) return null;
    try { return verifyJwt(token, jwtSecret, { now: now() }); } catch { return null; }
  }

  function cors(req, res) {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) { // allow-list, never reflect arbitrary origins
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key, If-Match');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE');
      res.setHeader('Access-Control-Max-Age', '600');
    }
  }

  // ---------- routes ----------
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const ip = req.socket.remoteAddress ?? 'unknown';
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204, securityHeaders); return res.end(); } // CORS preflight
    try {
      if (url.pathname === '/health' && req.method === 'GET') return json(res, 200, { status: 'ok' });

      if (url.pathname === '/auth/login') {
        if (req.method !== 'POST') return problem(res, 405, 'Method Not Allowed', 'Use POST', {}, { Allow: 'POST' });
        const limit = loginLimiter(ip);
        if (!limit.allowed) return problem(res, 429, 'Too Many Requests', 'Too many login attempts', {}, { 'Retry-After': String(limit.retryAfterSec) });
        const { email, password } = await readJson(req);
        const user = users.get(String(email).toLowerCase());
        // same message for unknown user and wrong password: no account enumeration
        if (!user || !verifyPassword(String(password), user.password)) return problem(res, 401, 'Unauthorized', 'Invalid email or password', {}, { 'WWW-Authenticate': 'Bearer' });
        const token = signJwt({ sub: String(user.id), role: user.role }, jwtSecret, { expiresInSec: 900, now: now() });
        return json(res, 200, { access_token: token, token_type: 'Bearer', expires_in: 900 });
      }

      if (url.pathname === '/products') {
        if (req.method === 'GET') {
          const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 2) || 2, 1), 100);
          const after = Number(url.searchParams.get('after') ?? 0) || 0; // cursor = last seen id (keyset pagination)
          const all = [...products.values()].filter((p) => p.id > after).sort((a, b) => a.id - b.id);
          const page = all.slice(0, limit).map(({ version, ...p }) => p);
          const body = { data: page, next: all.length > limit ? `/products?limit=${limit}&after=${page.at(-1).id}` : null };
          const etag = etagOf(body);
          if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ...securityHeaders, ETag: etag }); return res.end(); }
          return json(res, 200, body, { ETag: etag, 'Cache-Control': 'private, max-age=0, must-revalidate' });
        }
        if (req.method === 'POST') {
          const user = authenticate(req);
          if (!user) return problem(res, 401, 'Unauthorized', 'Missing or invalid bearer token', {}, { 'WWW-Authenticate': 'Bearer' });
          if (user.role !== 'admin') return problem(res, 403, 'Forbidden', 'Admins only');
          const key = req.headers['idempotency-key'];
          if (key && idempotency.has(key)) { const prev = idempotency.get(key); return json(res, prev.status, prev.body, { Location: `/products/${prev.body.id}`, 'Idempotent-Replayed': 'true' }); }
          const body = await readJson(req);
          const errors = validateProduct(body);
          if (errors.length) return problem(res, 422, 'Unprocessable Content', 'Validation failed', { errors });
          if ([...products.values()].some((p) => p.name.toLowerCase() === body.name.trim().toLowerCase())) return problem(res, 409, 'Conflict', 'A product with this name exists');
          const product = { id: nextId++, name: body.name.trim(), price: body.price, version: 1 };
          products.set(product.id, product);
          const { version, ...out } = product;
          if (key) idempotency.set(key, { status: 201, body: out });
          return json(res, 201, out, { Location: `/products/${product.id}` });
        }
        return problem(res, 405, 'Method Not Allowed', `${req.method} is not supported here`, {}, { Allow: 'GET, POST' });
      }

      const m = url.pathname.match(/^\/products\/(\d+)$/);
      if (m) {
        const product = products.get(Number(m[1]));
        if (!product) return problem(res, 404, 'Not Found', `No product ${m[1]}`);
        const etag = `"v${product.version}"`;
        if (req.method === 'GET') {
          if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ...securityHeaders, ETag: etag }); return res.end(); }
          const { version, ...out } = product;
          return json(res, 200, out, { ETag: etag });
        }
        if (req.method === 'PATCH' || req.method === 'DELETE') {
          const user = authenticate(req);
          if (!user) return problem(res, 401, 'Unauthorized', 'Missing or invalid bearer token', {}, { 'WWW-Authenticate': 'Bearer' });
          if (user.role !== 'admin') return problem(res, 403, 'Forbidden', 'Admins only');
          if (req.method === 'DELETE') { products.delete(product.id); res.writeHead(204, securityHeaders); return res.end(); }
          // optimistic concurrency: the client must prove it edits the version it read
          if (!req.headers['if-match']) return problem(res, 428, 'Precondition Required', 'Send If-Match with the ETag you read');
          if (req.headers['if-match'] !== etag) return problem(res, 412, 'Precondition Failed', 'The product changed since you read it');
          const body = await readJson(req);
          const errors = validateProduct(body, { partial: true });
          if (errors.length) return problem(res, 422, 'Unprocessable Content', 'Validation failed', { errors });
          Object.assign(product, body, { version: product.version + 1 });
          const { version, ...out } = product;
          return json(res, 200, out, { ETag: `"v${product.version}"` });
        }
        return problem(res, 405, 'Method Not Allowed', `${req.method} is not supported here`, {}, { Allow: 'GET, PATCH, DELETE' });
      }
      return problem(res, 404, 'Not Found', `No route for ${url.pathname}`);
    } catch (err) {
      if (err.status) return problem(res, err.status, err.title, err.message);
      const id = randomUUID();
      console.error(id, err); // log details server-side, never leak stack traces to clients
      return problem(res, 500, 'Internal Server Error', 'Something went wrong', { correlation_id: id });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`API on http://localhost:${port}  (try: curl -i localhost:${port}/products)`));
}

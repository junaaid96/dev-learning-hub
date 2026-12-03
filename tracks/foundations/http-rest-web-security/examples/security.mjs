// Small, dependency-free security helpers used by server.mjs.
// In real projects prefer audited libraries (jose, argon2/bcrypt, helmet), but seeing the
// mechanics once makes JWTs, password hashing and rate limiting much less magical.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// ---------- Password hashing (scrypt: slow + salted, so leaked hashes resist brute force) ----------
export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N: 2 ** 14, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64url');
  const actual = scryptSync(password, Buffer.from(saltB64, 'base64url'), expected.length, { N: 2 ** 14, r: 8, p: 1 });
  return timingSafeEqual(actual, expected); // constant-time: no timing side channel
}

// ---------- JWT (HS256) ----------
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

export function signJwt(payload, secret, { expiresInSec = 900, now = Date.now() } = {}) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const iat = Math.floor(now / 1000);
  const body = { ...payload, iat, exp: iat + expiresInSec };
  const data = `${b64url(header)}.${b64url(body)}`;
  const sig = createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyJwt(token, secret, { now = Date.now() } = {}) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('malformed token');
  const [h, p, s] = parts;
  const header = JSON.parse(Buffer.from(h, 'base64url'));
  if (header.alg !== 'HS256') throw new Error('unexpected alg'); // never trust alg from the token ("alg: none" attack)
  const expected = createHmac('sha256', secret).update(`${h}.${p}`).digest();
  const given = Buffer.from(s, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new Error('bad signature');
  const payload = JSON.parse(Buffer.from(p, 'base64url'));
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now) throw new Error('token expired');
  return payload;
}

// ---------- Token-bucket rate limiter (per key, e.g. client IP) ----------
export function createRateLimiter({ capacity, refillPerSec, now = () => Date.now() }) {
  const buckets = new Map();
  return function take(key) {
    const t = now();
    const b = buckets.get(key) ?? { tokens: capacity, last: t };
    b.tokens = Math.min(capacity, b.tokens + ((t - b.last) / 1000) * refillPerSec);
    b.last = t;
    const allowed = b.tokens >= 1;
    if (allowed) b.tokens -= 1;
    buckets.set(key, b);
    const retryAfterSec = allowed ? 0 : Math.ceil((1 - b.tokens) / refillPerSec);
    return { allowed, remaining: Math.floor(b.tokens), retryAfterSec };
  };
}

// ---------- Security headers (what helmet sets, minus the legacy ones) ----------
export const securityHeaders = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cache-Control': 'no-store',
};

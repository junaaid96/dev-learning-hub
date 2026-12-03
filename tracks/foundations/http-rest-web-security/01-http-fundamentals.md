# 1. HTTP fundamentals

HTTP is a **request/response**, **stateless** protocol: each request carries everything the server needs, and the server does not remember previous requests (state lives in cookies, tokens and databases).

## Anatomy of a request and response

```http
POST /products HTTP/1.1
Host: api.shop.com
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json
Accept: application/json
Idempotency-Key: 7f9c2b1e
Content-Length: 37

{"name":"USB-C Hub","price":3500}
```

```http
HTTP/1.1 201 Created
Location: /products/5
Content-Type: application/json; charset=utf-8
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Cache-Control: no-store

{"id":5,"name":"USB-C Hub","price":3500}
```

Request = method + target + headers + optional body. Response = status code + reason + headers + optional body. In HTTP/2 and HTTP/3 the same semantics are sent as compressed binary frames, but you reason about them identically.

## Methods: safe and idempotent

| Method | Purpose | Safe (no side effects)? | Idempotent (repeat = same effect)? | Body |
|---|---|---|---|---|
| `GET` | read a resource | ✅ | ✅ | no |
| `HEAD` | GET without body (check existence, size, ETag) | ✅ | ✅ | no |
| `OPTIONS` | capabilities, CORS preflight | ✅ | ✅ | no |
| `POST` | create / trigger a process | ❌ | ❌ (make it so with an Idempotency-Key) | yes |
| `PUT` | replace a resource entirely (or create at a known URL) | ❌ | ✅ | yes |
| `PATCH` | partial update | ❌ | not necessarily | yes |
| `DELETE` | remove | ❌ | ✅ (second call: 404 or 204, but the state is the same) | rarely |

Why it matters: browsers, proxies and HTTP clients **retry** idempotent requests automatically after network errors, crawlers follow `GET` links, and caches store `GET` responses. Never change state on `GET` (`GET /delete?id=5` will be triggered by a link-prefetcher one day).

## Status codes

| Class | Meaning | The ones you actually use |
|---|---|---|
| **1xx** | informational | `101 Switching Protocols` (WebSocket), `103 Early Hints` |
| **2xx** | success | `200 OK`, `201 Created` (+ `Location`), `202 Accepted` (async job queued), `204 No Content` |
| **3xx** | redirection | `301` / `308` permanent, `302` / `307` temporary (307/308 keep the method), `304 Not Modified` |
| **4xx** | client error | `400` malformed, `401` not authenticated, `403` authenticated but not allowed, `404`, `405` (+ `Allow`), `409 Conflict`, `412 Precondition Failed`, `413 Content Too Large`, `415 Unsupported Media Type`, `422 Unprocessable Content` (validation), `428 Precondition Required`, `429 Too Many Requests` (+ `Retry-After`) |
| **5xx** | server error | `500` bug, `502 Bad Gateway` (upstream failed), `503 Service Unavailable` (overloaded/maintenance, + `Retry-After`), `504 Gateway Timeout` |

**401 vs 403:** 401 = "who are you?" (missing/invalid credentials, send `WWW-Authenticate`). 403 = "I know who you are, and no." Some APIs return **404 instead of 403** for resources the user may not even know exist (to avoid leaking existence).

Every one of these is exercised in [`examples/server.test.mjs`](examples/server.test.mjs).

## Headers you should know

| Header | Direction | Purpose |
|---|---|---|
| `Host` | req | which site (virtual hosting); required in HTTP/1.1 |
| `Content-Type` / `Accept` | both / req | body format (`application/json`) / formats the client accepts |
| `Content-Length` / `Transfer-Encoding: chunked` | both | body size / streaming |
| `Authorization` | req | `Bearer <token>`, `Basic <base64>` |
| `Cookie` / `Set-Cookie` | req / res | session state |
| `Cache-Control`, `ETag`, `Last-Modified`, `If-None-Match`, `If-Modified-Since` | both | caching and revalidation |
| `If-Match` | req | optimistic concurrency for writes |
| `Location` | res | URL of a created resource or redirect target |
| `Retry-After` | res | when to retry (429/503) |
| `Vary` | res | which request headers change the response (caches must key on them) |
| `Origin`, `Access-Control-*` | both | CORS (chapter 5) |
| `User-Agent`, `Referer` | req | client info, previous page |
| `X-Request-ID` / `traceparent` | both | request correlation and distributed tracing (W3C Trace Context) |
| `Forwarded` / `X-Forwarded-For` | req | original client IP behind proxies (trust only your own proxies!) |

## Caching

```mermaid
flowchart LR
  C[Client] -->|1 GET| CDN[CDN / proxy cache]
  CDN -->|2 miss| O[Origin server]
  O -->|"3 200 + ETag + Cache-Control: max-age=60"| CDN
  CDN -->|4 200| C
  C -->|"5 later: If-None-Match: ETag"| CDN
  CDN -->|"6 304 Not Modified (tiny)"| C
```

| `Cache-Control` directive | Meaning |
|---|---|
| `max-age=3600` | fresh for 1 hour in any cache |
| `s-maxage=600` | shared caches (CDN) only |
| `public` / `private` | may be stored by shared caches / only by the browser |
| `no-cache` | store, but **revalidate** every time (ETag → 304) |
| `no-store` | never store (sensitive data: account pages, tokens) |
| `immutable` | never revalidate (versioned assets like `app.3f9a1c.js`) |
| `stale-while-revalidate=30` | serve stale while refreshing in the background |

Best practice: fingerprinted static assets get `max-age=31536000, immutable`; HTML gets `no-cache`; APIs default to `no-store` or short `private` caching with ETags.

## Cookies

```http
Set-Cookie: session=7f2c…; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400
```

| Attribute | Effect |
|---|---|
| `Secure` | only sent over HTTPS |
| `HttpOnly` | invisible to JavaScript (`document.cookie`): limits XSS token theft |
| `SameSite=Lax` (browser default) / `Strict` / `None` | controls sending on cross-site requests (CSRF defence); `None` requires `Secure` |
| `Domain`, `Path` | scope |
| `Max-Age` / `Expires` | persistence; without them it is a session cookie |
| `__Host-` name prefix | forces `Secure`, `Path=/`, no `Domain`: strongest scoping |

## HTTP/1.1 vs HTTP/2 vs HTTP/3

| | HTTP/1.1 (1997) | HTTP/2 (2015) | HTTP/3 (2022) |
|---|---|---|---|
| Transport | TCP | TCP | **QUIC over UDP** |
| Format | text | binary frames | binary frames |
| Requests per connection | one at a time (browsers open ~6 connections) | many **multiplexed streams** | multiplexed, independent streams |
| Head-of-line blocking | at HTTP level | at TCP level (one lost packet stalls all streams) | none across streams |
| Header compression | none | HPACK | QPACK |
| Handshake | TCP + TLS (2–3 RTT) | same | TLS 1.3 built into QUIC: **1 RTT**, 0-RTT on resumption |
| Connection migration (Wi-Fi → 4G) | ❌ | ❌ | ✅ (connection IDs) |

Most CDNs and browsers support HTTP/3 today; your app server can stay on HTTP/1.1 or HTTP/2 behind the proxy.

## TLS in one diagram

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: ClientHello (TLS 1.3, cipher suites, key share, SNI: api.shop.com)
  S-->>C: ServerHello (key share) + certificate + signature + Finished (encrypted)
  Note over C: verify certificate chain → trusted CA,<br/>hostname matches, not expired
  C->>S: Finished + first HTTP request (encrypted)
```

TLS gives **confidentiality** (encryption), **integrity** (tamper detection) and **authentication** (the certificate proves the server's identity). Use TLS 1.2+ (prefer 1.3), HSTS to stop downgrade attacks, and automate certificates (Let's Encrypt/ACME).

## Exercises

1. Which status code for: (a) a valid request to create an order that is queued for async processing; (b) updating a product with a stale ETag; (c) a JSON body that fails validation; (d) calling `DELETE /products` (collection)?
2. Your API returns user profiles. Which caching headers do you send and why?
3. Why does HTTP/2 multiplexing still suffer from head-of-line blocking on lossy mobile networks?

::: details Solutions
1. (a) `202 Accepted` with a `Location` to a status resource; (b) `412 Precondition Failed`; (c) `422 Unprocessable Content` (or `400`, by convention) with field errors; (d) `405 Method Not Allowed` with `Allow: GET, POST`.
2. `Cache-Control: private, no-cache` plus an `ETag` (browser may store it but must revalidate; shared caches must not), or `no-store` if it contains sensitive data. Add `Vary: Authorization` if any shared cache could see it.
3. All streams share one TCP connection, and TCP delivers bytes in order: one lost packet blocks every stream until it is retransmitted. HTTP/3 on QUIC loses only the affected stream.
:::

## Interview questions

::: details What does stateless mean in HTTP?
Each request is independent and self-contained; the server keeps no client session state between requests at the protocol level. State is carried in tokens/cookies and stored in databases or caches.
:::

::: details PUT vs PATCH vs POST?
PUT replaces the resource at a known URL (idempotent). PATCH partially updates it (not necessarily idempotent). POST creates a subordinate resource or triggers processing (not idempotent).
:::

::: details 401 vs 403?
401 Unauthorized means not authenticated (missing or invalid credentials). 403 Forbidden means authenticated but lacking permission.
:::

::: details What is an ETag?
An opaque version identifier for a representation. Clients send it back in If-None-Match (to get 304 when unchanged) or If-Match (to update only if unchanged, preventing lost updates).
:::

::: details What happens when you type a URL into the browser?
URL parsing and HSTS check → DNS lookup (caches, resolver, root/TLD/authoritative) → TCP/QUIC connection → TLS handshake and certificate validation → HTTP request with cookies → server (load balancer, app, DB) → response with caching headers → parse HTML, fetch CSS/JS/images (often from a CDN), build DOM/CSSOM, layout, paint, run JS.
:::

# HTTP, REST & Web Security

Every web and mobile app talks HTTP. This track explains the protocol properly (methods, status codes, headers, caching, HTTP/2 and HTTP/3), how to design REST APIs people enjoy using, how authentication and authorization really work (sessions, JWT, OAuth 2.1/OIDC, passkeys), and how to defend against the **OWASP Top 10 (2025)** and browser attacks (XSS, CSRF, CORS mistakes).

The [`examples/`](examples) folder contains a **dependency-free Node.js REST API** that demonstrates almost every concept in the track: correct status codes, `Location`, ETags and `304`, Problem Details errors (RFC 9457), keyset pagination, an Idempotency-Key, optimistic concurrency with `If-Match`, JWT auth with role checks, scrypt password hashing, a token-bucket rate limiter, a CORS allow-list and security headers. **14 tests** (`node --test`) prove each behaviour.

```mermaid
sequenceDiagram
  participant B as Browser / client
  participant D as DNS
  participant S as Server (TLS)
  B->>D: api.shop.com?
  D-->>B: 203.0.113.10
  B->>S: TCP + TLS 1.3 handshake (1 RTT)
  B->>S: GET /products?limit=2  (Authorization, If-None-Match)
  S-->>B: 200 OK  (ETag, Cache-Control, CSP, JSON body)
  B->>S: GET /products?limit=2  (If-None-Match: "abc")
  S-->>B: 304 Not Modified (no body)
```

## Chapters

| # | Chapter | You will learn |
|---|---|---|
| 1 | [HTTP fundamentals](01-http-fundamentals.md) | requests/responses, methods, safety & idempotency, status codes, headers, caching, cookies, HTTP/1.1 vs 2 vs 3, TLS |
| 2 | [REST API design](02-rest-api-design.md) | resources & URLs, status codes in practice, errors (RFC 9457), pagination, filtering, versioning, idempotency, concurrency, OpenAPI; REST vs GraphQL vs gRPC |
| 3 | [Authentication & authorization](03-authentication-authorization.md) | password storage, sessions vs JWT, refresh tokens, OAuth 2.1 + PKCE, OIDC, passkeys, MFA, RBAC/ABAC |
| 4 | [OWASP Top 10 (2025)](04-owasp-top-10.md) | each risk with vulnerable vs fixed code |
| 5 | [Browser security](05-browser-security.md) | same-origin policy, CORS, cookies (`SameSite`, `HttpOnly`), XSS, CSRF, CSP, clickjacking, security headers |
| 6 | [Interview questions](06-interview-qa.md) | 30 questions with answers + design scenarios |

## Run the example API

```bash
cd tracks/foundations/http-rest-web-security/examples
node --test                  # 14 tests
node server.mjs              # http://localhost:3000

curl -i localhost:3000/products
curl -i localhost:3000/products/1 -H 'If-None-Match: "v1"'          # 304
TOKEN=$(curl -s localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"rahim@example.com","password":"correct horse battery staple"}' | jq -r .access_token)
curl -i localhost:3000/products -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 7f9c' -d '{"name":"USB-C Hub","price":3500}'    # 201 + Location
```

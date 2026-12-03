# 6. Interview questions & design scenarios

## Protocol

::: details 1. Is HTTP stateful or stateless? How do apps keep login state?
Stateless. State is carried by cookies (session id) or tokens (JWT in the Authorization header) and stored server-side or in the token.
:::

::: details 2. What is idempotency? Which methods are idempotent?
Repeating the request has the same effect as doing it once. GET, HEAD, OPTIONS, PUT, DELETE are idempotent; POST isn't (use idempotency keys); PATCH may or may not be.
:::

::: details 3. 301 vs 302 vs 307 vs 308?
301/308 permanent, 302/307 temporary; 307/308 guarantee the method and body are preserved, while 301/302 may be changed to GET by clients.
:::

::: details 4. What is the difference between 400 and 422?
400: the request is malformed (invalid JSON, wrong types at the syntax level). 422: well-formed but semantically invalid (validation errors). Many APIs use 400 for both; be consistent.
:::

::: details 5. What does 429 mean and how should clients react?
Too Many Requests: back off, honour `Retry-After`, retry with exponential backoff and jitter.
:::

::: details 6. Explain Cache-Control no-cache vs no-store.
no-cache: may be stored but must be revalidated before use. no-store: must not be stored at all.
:::

::: details 7. What problems does HTTP/2 solve, and what does HTTP/3 add?
HTTP/2: multiplexing many requests over one connection, header compression, binary framing. HTTP/3: runs over QUIC (UDP) to remove TCP head-of-line blocking, faster handshakes and connection migration.
:::

::: details 8. How does TLS protect a connection?
Certificate-based server authentication, key exchange for a shared secret (forward secrecy), then authenticated encryption for confidentiality and integrity.
:::

## API design

::: details 9. Design URLs for users, their orders and order items.
`/users/{id}`, `/users/{id}/orders` (or `/orders?user_id=`), `/orders/{id}`, `/orders/{id}/items`.
:::

::: details 10. How do you handle errors in a REST API?
Correct status codes plus a consistent body (RFC 9457 Problem Details) with type, title, status, detail and field errors; no internal details; correlation id.
:::

::: details 11. How would you implement pagination for an infinite-scroll feed?
Cursor/keyset pagination on (created_at, id) with an opaque `next` cursor and a capped limit.
:::

::: details 12. How do you prevent lost updates in a REST API?
ETag + If-Match (412 on mismatch) or a version field checked on update.
:::

::: details 13. What is HATEOAS?
Hypermedia as the engine of application state: responses include links to related resources and possible actions, so clients navigate by links rather than hard-coded URLs.
:::

::: details 14. REST vs GraphQL?
REST: multiple resource endpoints, HTTP caching, simple. GraphQL: single endpoint, clients query exactly the fields they need, strongly typed schema, harder caching/rate limiting.
:::

## Security

::: details 15. Authentication vs authorization?
Who you are vs what you may do.
:::

::: details 16. How should you store passwords?
Argon2id/bcrypt/scrypt with per-user salts, constant-time comparison.
:::

::: details 17. What is a JWT and what are its risks?
A signed (optionally encrypted) token with claims. Risks: not verifying signature/alg, long lifetimes without revocation, storing secrets in the readable payload, theft via XSS when stored in localStorage.
:::

::: details 18. Explain OAuth 2.1 Authorization Code with PKCE.
Client redirects to the authorization server with a code challenge; user authenticates; client receives a code and exchanges it with the code verifier for tokens.
:::

::: details 19. What is CSRF and how do you prevent it?
Forged cross-site requests riding on cookies. Prevent with SameSite cookies, CSRF tokens, Origin checks, and no state changes on GET.
:::

::: details 20. What is XSS and how do you prevent it?
Injected script running in your origin. Prevent with output encoding, sanitization, CSP, HttpOnly cookies.
:::

::: details 21. What is CORS?
A browser mechanism using `Access-Control-*` headers to allow specific other origins to read responses.
:::

::: details 22. What is SQL injection?
Untrusted input changing the structure of a SQL query. Prevent with parameterized queries.
:::

::: details 23. What is clickjacking?
Framing your site invisibly and tricking users into clicking. Prevent with `frame-ancestors` in CSP.
:::

::: details 24. What security headers would you add to a web app?
HSTS, CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, COOP/CORP, plus secure cookie attributes.
:::

::: details 25. How do you protect a login endpoint?
Rate limiting per IP and per account, generic error messages, breached-password checks, MFA/passkeys, CAPTCHA/bot detection after failures, logging and alerting.
:::

::: details 26. What is the principle of least privilege?
Give every user, service and process only the permissions required, for only as long as needed.
:::

::: details 27. How do you handle secrets in applications?
Never in code or images; inject from a secrets manager/KMS or environment at runtime; rotate; restrict access; scan repos for leaks.
:::

::: details 28. What is SSRF and why is it dangerous in the cloud?
The server can be tricked into requesting internal URLs, including metadata endpoints that return credentials. Use allow-lists, block private ranges, IMDSv2.
:::

::: details 29. What is defence in depth?
Multiple independent layers of controls (validation, encoding, CSP, WAF, least privilege, monitoring) so one failure doesn't mean a breach.
:::

::: details 30. Where should input validation happen?
On the server, at the boundary, always (client-side validation is UX only); validate type, length, format and range, and prefer allow-lists.
:::

## Design scenarios

**D1. Design login for a web app and a mobile app sharing one backend.**

::: details Sketch
Central identity provider (Keycloak/Auth0/Cognito or your own OIDC server). Web: BFF with an HttpOnly, Secure, SameSite session cookie; the BFF holds tokens. Mobile: Authorization Code + PKCE via the system browser, short-lived access tokens (10–15 min), rotating refresh tokens stored in the Keychain/Keystore. Passkeys + TOTP MFA, rate limits, breached-password checks, device/session list with "log out everywhere", audit logs and anomaly alerts.
:::

**D2. Make a public payments API safe to retry and safe from abuse.**

::: details Sketch
Idempotency-Key required on POST (stored with request hash and response, 24 h TTL), 409 on concurrent use of the same key, ETags for updates, API keys/OAuth client credentials with scopes, per-client rate limits returning 429 + Retry-After, request size limits, HMAC-signed webhooks with retries and replay protection (timestamp + nonce), Problem Details errors, full audit logs.
:::

**D3. A security scan says your site lacks CSP and HSTS. How do you roll them out without breaking it?**

::: details Sketch
HSTS: start with a short max-age (300 s) on HTTPS-only domains, verify all subdomains serve HTTPS, then increase to 2 years with includeSubDomains (and preload when sure). CSP: deploy in Report-Only with a reporting endpoint, inventory violations (inline scripts, third-party domains), refactor inline scripts to nonces/external files, tighten, then enforce; keep monitoring reports.
:::

# 3. Authentication & authorization

- **Authentication (AuthN):** *who are you?* Proving identity: password, passkey, OTP, SSO.
- **Authorization (AuthZ):** *what may you do?* Checking permissions for a specific action on a specific resource.

Most real breaches are authorization bugs (OWASP's #1 risk), not broken crypto.

## Storing passwords

Never store passwords, encrypted or plain. Store a **slow, salted hash** so a leaked database cannot be brute-forced cheaply.

| Algorithm | Verdict (2026) |
|---|---|
| MD5, SHA-1, SHA-256 (plain or salted) | ❌ far too fast: billions of guesses/second on GPUs |
| PBKDF2 (≥ 600 000 iterations SHA-256) | ⚠️ acceptable where FIPS compliance requires it |
| bcrypt (cost ≥ 10–12) | ✅ widely available (72-byte input limit) |
| scrypt | ✅ memory-hard (used in the example) |
| **Argon2id** | ✅ recommended first choice (OWASP) |

```js
// examples/security.mjs: salted scrypt + constant-time comparison
export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N: 2 ** 14, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}
```

Also: allow long passphrases (64+ chars), check against breached-password lists (Have I Been Pwned k-anonymity API), no arbitrary complexity rules or forced periodic rotation (NIST SP 800-63B), rate-limit logins, and return the **same error** for unknown user and wrong password.

## Sessions vs tokens

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant R as Session store (Redis/DB)
  Note over B,R: Server-side session
  B->>S: POST /login (email, password)
  S->>R: create session 7f2c → (user 1, role admin)
  S-->>B: Set-Cookie: sid=7f2c #59; HttpOnly #59; Secure #59; SameSite=Lax
  B->>S: GET /orders (Cookie: sid=7f2c)
  S->>R: look up 7f2c
  S-->>B: 200 orders
```

```mermaid
sequenceDiagram
  participant C as Client (SPA / mobile)
  participant A as Auth server
  participant API as API
  Note over C,API: Stateless access token (JWT)
  C->>A: login
  A-->>C: access token (15 min) + refresh token (days, rotated)
  C->>API: GET /orders  Authorization: Bearer eyJ...
  API->>API: verify signature + exp + aud locally (no DB lookup)
  API-->>C: 200 orders
```

| | Server-side session (cookie) | JWT access token |
|---|---|---|
| State | in a store (Redis, DB) | in the token itself (signed claims) |
| Revocation | instant (delete the session) | hard until expiry → keep it short (5–15 min) + revocable refresh tokens |
| Scaling | needs a shared store | verify anywhere with the key; great across services |
| Size | tiny cookie | 0.5–2 KB on every request |
| Best for | classic web apps, BFF pattern | APIs consumed by mobile apps, service-to-service, SSO |

For browser SPAs the current recommendation is the **Backend-for-Frontend (BFF)** pattern: the SPA talks to its own backend with an `HttpOnly` session cookie, and the backend holds OAuth tokens. Avoid storing tokens in `localStorage` where any XSS can read them.

## JWT anatomy

```text
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 . eyJzdWIiOiIxIiwicm9sZSI6ImFkbWluIiwiaWF0IjoxNzY0NzQ2MDAwLCJleHAiOjE3NjQ3NDY5MDB9 . 3q2-7w…
        header (base64url)                                   payload (base64url, NOT encrypted)                                signature
{"alg":"HS256","typ":"JWT"}            {"sub":"1","role":"admin","iat":1764746000,"exp":1764746900}               HMAC-SHA256(header.payload, secret)
```

JWT rules that prevent real vulnerabilities (all demonstrated in [`examples/security.mjs`](examples/security.mjs)):

1. **Pin the algorithm** on the server; never trust the token's `alg` (the `alg: none` and RS256→HS256 confusion attacks).
2. Verify signature, `exp`, `nbf`, `iss` and `aud` on every request.
3. The payload is only **encoded**: never put secrets or personal data in it.
4. Short expiry for access tokens; rotate refresh tokens on each use and detect reuse (a reused old refresh token = theft → revoke the family).
5. Use asymmetric keys (RS256/ES256/EdDSA) when many services verify tokens, publishing public keys via a JWKS endpoint; HS256 only when one service both signs and verifies.
6. Use a vetted library (`jose`, Spring Security, PyJWT) in production.

## OAuth 2.1 and OpenID Connect

**OAuth** is about *delegated authorization*: "let this app access my calendar" without giving it my password. **OpenID Connect (OIDC)** adds *authentication* on top: an **ID token** saying who the user is ("Sign in with Google").

OAuth 2.1 consolidates best practices: **Authorization Code + PKCE** for every client (the implicit and password grants are removed), exact redirect URI matching, refresh-token rotation for public clients.

```mermaid
sequenceDiagram
  participant U as User
  participant App as App (client)
  participant AS as Authorization server (Google, Keycloak, Auth0)
  participant API as Resource server (API)
  App->>App: create code_verifier (random) + code_challenge = SHA256(verifier)
  App->>AS: redirect: /authorize?response_type=code&client_id&redirect_uri&scope=openid profile&state&code_challenge
  U->>AS: logs in, consents
  AS-->>App: redirect back with ?code=xyz&state
  App->>AS: POST /token (code, code_verifier)
  AS-->>App: access_token (+ refresh_token, + id_token for OIDC)
  App->>API: GET /me  Authorization: Bearer access_token
  API-->>App: 200
```

- `state` protects against CSRF on the redirect; PKCE stops a stolen `code` from being exchanged by an attacker.
- Machine-to-machine: the **client credentials** grant.
- Devices without a browser (TVs, CLIs): the **device authorization** grant (`gh auth login` uses it).

## Passkeys, MFA and account recovery

- **Passkeys (WebAuthn/FIDO2):** public-key credentials bound to the site's origin, unlocked with biometrics or a PIN and synced by the platform. Phishing-resistant by design (a fake site gets nothing usable). Offer them as the primary sign-in where possible.
- **MFA:** TOTP apps (RFC 6238) or security keys; SMS codes are better than nothing but vulnerable to SIM swapping.
- **Recovery** is often the weakest link: one-time recovery codes, re-verification, delays and notifications on sensitive changes (email, password, MFA).

## Authorization models

| Model | Rule | Example |
|---|---|---|
| **RBAC** (roles) | permissions attached to roles, roles to users | `admin` can manage products |
| **ABAC** (attributes) | policy over user, resource, action, context | managers approve expenses < 50 000 BDT in their department during working hours |
| **ReBAC** (relationships) | permission follows a graph | "can edit a document if member of a team that owns its folder" (Google Zanzibar, OpenFGA, SpiceDB) |
| **Ownership checks** | resource.owner_id == user.id | a customer can only read their own orders |

Enforce authorization **on the server, for every request, on the specific object**:

```python
# FastAPI: object-level check (prevents IDOR / BOLA)
@app.get("/orders/{order_id}")
def get_order(order_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if order is None or (order.customer_id != user.id and not user.is_staff):
        raise HTTPException(status_code=404)      # 404, not 403: don't reveal it exists
    return order
```

```java
// Spring Security: method-level authorization
@PreAuthorize("hasRole('ADMIN') or @orderSecurity.isOwner(#orderId, authentication)")
@GetMapping("/orders/{orderId}")
public OrderDto get(@PathVariable long orderId) { ... }
```

Hiding a button in the UI is not authorization. Neither is an unguessable ID.

## Exercises

1. A JWT has `"role": "customer"`. An attacker edits the payload to `"admin"` and re-encodes it. What stops them? What if the server accepted `alg: none`?
2. Your mobile app stores a 30-day JWT. A user's phone is stolen. How do you revoke access? How would you redesign?
3. List the checks for `DELETE /stores/12/products/99` in a multi-tenant marketplace.

::: details Solutions
1. The signature no longer matches (the attacker doesn't know the secret/private key), so verification fails with 401 (see the "forged" token test). If the server accepted `alg: none`, it would skip verification and the attacker becomes admin, which is why the algorithm must be pinned server-side.
2. You can't revoke a stateless 30-day token without a deny-list checked on every request. Redesign: 10-minute access tokens plus a refresh token stored server-side (rotated, bound to the device); revoke the refresh token/session on "log out all devices".
3. Authenticated? Token valid for this audience? User is a member of store 12 with a role allowed to delete products? Product 99 belongs to store 12 (not just "exists")? Store/product not locked (e.g. pending orders)? Audit-log the deletion; consider soft delete.
:::

## Interview questions

::: details Authentication vs authorization?
Authentication verifies identity; authorization decides what that identity can do. AuthN happens first, AuthZ on every protected action.
:::

::: details How should passwords be stored?
With a slow, salted, memory-hard hash (Argon2id, scrypt or bcrypt), compared in constant time; never encrypted or with fast hashes.
:::

::: details Sessions vs JWT: pros and cons?
Sessions are easy to revoke and small but need a shared store. JWTs are self-contained and scale across services without lookups but are hard to revoke, larger, and dangerous if misconfigured; keep them short-lived.
:::

::: details What is PKCE and why is it needed?
Proof Key for Code Exchange: the client sends a hash of a random verifier with the authorization request and the verifier with the token request, so an intercepted authorization code is useless to an attacker. OAuth 2.1 requires it for all clients.
:::

::: details OAuth vs OIDC?
OAuth 2 delegates authorization (access tokens for APIs). OIDC is an identity layer on top that adds the ID token and userinfo endpoint for authentication.
:::

::: details What is IDOR/BOLA?
Insecure Direct Object Reference / Broken Object Level Authorization: the API trusts a client-supplied ID without checking that the user may access that object, e.g. `/orders/1002` returning someone else's order.
:::

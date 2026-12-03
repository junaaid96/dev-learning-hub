# 4. OWASP Top 10 (2025)

The [OWASP Top 10](https://owasp.org/Top10/) is the industry's shared list of the most critical web application security risks, based on data from hundreds of thousands of applications and a practitioner survey. The 2025 edition:

| # | Risk | One-line summary | Changed from 2021 |
|---|---|---|---|
| A01 | **Broken Access Control** | users act outside their permissions (IDOR, missing checks, SSRF) | still #1; SSRF merged in |
| A02 | **Security Misconfiguration** | unsafe defaults, verbose errors, open buckets, debug mode | up from #5 |
| A03 | **Software Supply Chain Failures** | vulnerable or malicious dependencies, compromised build pipelines | new, expands "vulnerable components" |
| A04 | **Cryptographic Failures** | sensitive data unencrypted, weak algorithms, bad key handling | down from #2 |
| A05 | **Injection** | untrusted input interpreted as code: SQL, OS command, XSS | down from #3 |
| A06 | **Insecure Design** | missing security controls by design (no rate limit, no threat model) | |
| A07 | **Authentication Failures** | credential stuffing, weak sessions, missing MFA | renamed |
| A08 | **Software or Data Integrity Failures** | unsigned updates, insecure deserialization, untrusted CI artefacts | |
| A09 | **Security Logging & Alerting Failures** | attacks not detected or not acted upon | renamed ("alerting") |
| A10 | **Mishandling of Exceptional Conditions** | failing open, leaking errors, unhandled edge cases | new |

Each section below shows a vulnerable example and its fix.

## A01 Broken Access Control

```js
// ❌ IDOR: any logged-in user can read any order by changing the id
app.get('/api/orders/:id', requireLogin, async (req, res) => {
  res.json(await db.orders.findById(req.params.id));
});

// ✅ scope every query by the caller's identity (or check a policy)
app.get('/api/orders/:id', requireLogin, async (req, res) => {
  const order = await db.orders.findOne({ id: req.params.id, customerId: req.user.id });
  if (!order) return res.status(404).end();
  res.json(order);
});
```

Other forms: changing `role` in a request body (**mass assignment**: the example API rejects unknown fields with 422), accessing admin pages by URL, CORS `*` with credentials, missing checks on `PUT/DELETE` while `GET` is checked, path traversal (`../../etc/passwd`), and **SSRF**:

```python
# ❌ SSRF: "fetch this image URL for me" lets attackers reach internal services
requests.get(request.json["image_url"])          # http://169.254.169.254/latest/meta-data/ → cloud credentials!

# ✅ allow-list schemes/hosts, resolve and block private/link-local IPs, no redirects, use a sandboxed fetcher
```

**Defences:** deny by default, centralised authorization (policies, middleware), object-level checks in every handler, tests that try other users' IDs, and rate-limiting enumeration.

## A02 Security Misconfiguration

- Debug mode in production (`DEBUG=True` in Django shows settings and stack traces).
- Default credentials (`admin/admin`), sample apps, open admin consoles (`/actuator/env`, `/phpmyadmin`).
- Public cloud storage buckets, overly broad IAM roles.
- Missing security headers (chapter 5), directory listing enabled, verbose error pages.

```yaml
# ✅ Spring Boot: expose only safe actuator endpoints
management:
  endpoints.web.exposure.include: health,info,prometheus
  endpoint.health.show-details: when-authorized
```

**Defences:** hardened, repeatable configuration as code (Terraform, Helm), separate configs per environment, automated scanning (Trivy, Checkov, ScoutSuite), minimal images and services.

## A03 Software Supply Chain Failures

Your app is mostly other people's code: a typical Node or Java service pulls in hundreds of transitive dependencies. Attacks include known CVEs (Log4Shell, 2021), **malicious packages** (typosquatting, hijacked maintainer accounts injecting credential stealers into popular npm packages, as seen in several 2025 incidents) and compromised build systems (SolarWinds, the xz backdoor attempt in 2024).

**Defences:**

- Lockfiles committed; install with `npm ci` / `uv sync --locked` / pinned Maven versions.
- Automated updates and alerts (Dependabot, Renovate) plus `npm audit`, `pip-audit`, OWASP Dependency-Check, Trivy, Grype in CI.
- Generate an **SBOM** (CycloneDX/SPDX) for every build; sign artefacts and record provenance (Sigstore cosign, SLSA, GitHub artifact attestations).
- Pin GitHub Actions to commit SHAs, give workflows least-privilege `permissions:`, use OIDC instead of long-lived cloud keys.
- Prefer well-maintained packages; review new dependencies; disable install scripts where possible (`npm ci --ignore-scripts`).

## A04 Cryptographic Failures

| ❌ | ✅ |
|---|---|
| HTTP, or TLS 1.0/1.1 | TLS 1.2+ (prefer 1.3), HSTS |
| MD5/SHA-1 for passwords | Argon2id / bcrypt / scrypt (chapter 3) |
| AES-ECB, home-made crypto | AES-GCM or ChaCha20-Poly1305 via a high-level library (libsodium, Tink) |
| keys in source code | a secrets manager / KMS, rotation |
| `Math.random()` for tokens | `crypto.randomBytes`, `secrets.token_urlsafe` |
| sensitive data stored "just in case" | data minimisation, encryption at rest, field-level encryption for the crown jewels |

## A05 Injection

```python
# ❌ SQL injection: name = "x' OR '1'='1" returns every row; "x'; DROP TABLE users;--" worse
cursor.execute(f"SELECT * FROM users WHERE name = '{name}'")

# ✅ parameterized query: the driver sends data separately from SQL
cursor.execute("SELECT * FROM users WHERE name = %s", (name,))
```

```js
// ❌ OS command injection: filename = "a.png; rm -rf ~"
exec(`convert ${filename} out.jpg`);
// ✅ no shell, arguments as an array, and validate the input
execFile('convert', [filename, 'out.jpg']);
```

Also: NoSQL injection (`{"$ne": null}` in MongoDB queries), LDAP, template injection (SSTI), log injection, and **XSS**, which is injection into HTML (chapter 5). ORMs protect you until you build raw strings; dynamic identifiers (sort columns) must be allow-listed.

**LLM prompt injection** is the new cousin: treat model output as untrusted input and never give an LLM tool access beyond what the current user could do themselves.

## A06 Insecure Design

Security that is missing from the design cannot be added by careful coding. Examples: no rate limit on OTP verification (a 6-digit code falls to 1 000 000 guesses), password reset tokens that never expire, business logic that lets you apply the same coupon 50 times, trusting client-side price calculations.

**Defences:** threat modelling (STRIDE) for new features, abuse cases next to user stories, secure design patterns (rate limits, idempotency, server-side price calculation), security requirements in the definition of done.

## A07 Authentication Failures

- Credential stuffing (reused passwords from other breaches) → MFA/passkeys, breached-password checks, rate limiting and bot detection.
- Weak session handling → regenerate the session ID after login, `HttpOnly; Secure; SameSite` cookies, idle and absolute timeouts, server-side logout.
- User enumeration through different errors or timing → identical responses (`Invalid email or password`).
- See chapter 3 for passwords, JWT and OAuth details.

## A08 Software or Data Integrity Failures

```java
// ❌ insecure deserialization of untrusted bytes can execute code (gadget chains)
Object o = new ObjectInputStream(request.getInputStream()).readObject();
// ✅ accept a data format (JSON) into a specific DTO, with a schema; never native serialization from clients
OrderRequest req = objectMapper.readValue(body, OrderRequest.class);
```

Also: auto-update without signature checks, CI pipelines that run untrusted PR code with secrets (`pull_request_target` misuse), loading scripts from CDNs without **Subresource Integrity**:

```html
<script src="https://cdn.example.com/lib.min.js"
        integrity="sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC"
        crossorigin="anonymous"></script>
```

## A09 Security Logging & Alerting Failures

Breaches typically go unnoticed for months. Log security-relevant events (logins, failed logins, permission denials, password/MFA changes, admin actions, input validation failures at scale) with user, IP, request id and timestamp, in a tamper-resistant central store, and **alert** on patterns (100 failed logins/minute, a user downloading 10 000 records). Never log passwords, tokens, full card numbers or personal data you don't need.

## A10 Mishandling of Exceptional Conditions

```python
# ❌ fails open: if the permission service times out, everyone is allowed
try:
    allowed = authz.check(user, "refund", order)
except Exception:
    allowed = True

# ✅ fail closed, log, and return a safe error
try:
    allowed = authz.check(user, "refund", order)
except AuthzUnavailable:
    log.exception("authz unavailable", extra={"order": order.id})
    raise ServiceUnavailable(retry_after=5)
```

Also: stack traces and SQL errors returned to clients (the example API returns a generic 500 with a correlation id), unchecked return values, race conditions (double-spend), resource exhaustion on unexpected input (huge JSON: the example enforces a 10 KB limit → 413), and transactions left half-applied after an exception.

## Security in the development lifecycle

```mermaid
flowchart LR
  A[Design<br/>threat model] --> B[Code<br/>secure defaults, review]
  B --> C[CI<br/>SAST, SCA, secrets scan, tests]
  C --> D[Build<br/>SBOM, signing, image scan]
  D --> E[Deploy<br/>IaC scan, least privilege]
  E --> F[Run<br/>WAF, monitoring, alerting, patching]
  F --> A
```

## Exercises

1. Find the vulnerabilities: `GET /api/invoices/download?file=invoice_1023.pdf` streams `fs.readFile('/data/invoices/' + req.query.file)`.
2. A coupon endpoint `POST /cart/apply-coupon` checks the code and subtracts 10%. Users apply it repeatedly. Which category, and how do you fix it?
3. Which three CI checks give the biggest supply-chain win for a Node project?

::: details Solutions
1. Path traversal (`file=../../etc/passwd`, A01) and missing authorization (anyone can fetch any invoice id, A01). Fix: look up the invoice by id **scoped to the current user**, store files under generated names, resolve the path and verify it stays inside the base directory, never use raw user input in paths.
2. A06 Insecure Design (business logic). Track applied coupons per cart/order with a unique constraint, recompute totals server-side from scratch, define stacking rules, rate-limit.
3. `npm ci` with a committed lockfile (+ `--ignore-scripts` where possible), dependency vulnerability scanning (`npm audit --audit-level=high` / Dependabot / Trivy) and secret scanning; then SBOM + provenance for releases and SHA-pinned actions.
:::

## Interview questions

::: details What is the OWASP Top 10?
A regularly updated awareness document listing the ten most critical web application security risks, used as a baseline for secure development and testing. The current edition is 2025, led by Broken Access Control.
:::

::: details How do you prevent SQL injection?
Parameterized queries/prepared statements (or an ORM used correctly), allow-listing for dynamic identifiers, least-privilege database accounts, and input validation as defence in depth.
:::

::: details What is SSRF?
Server-Side Request Forgery: tricking the server into making requests to internal or cloud-metadata endpoints. Prevent with allow-lists, blocking private IP ranges after DNS resolution, disabling redirects and isolating the fetcher.
:::

::: details What is a software supply chain attack and how do you defend against it?
Compromising software through its dependencies, build or distribution (malicious packages, hijacked maintainers, tampered CI). Defend with lockfiles, scanning, SBOMs, signing/provenance, pinned CI actions, least-privilege pipelines and careful dependency selection.
:::

::: details What does "fail closed" mean?
When a security control errors (timeout, exception), deny the action rather than allow it, log it, and return a safe error.
:::

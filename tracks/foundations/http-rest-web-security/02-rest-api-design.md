# 2. REST API design

REST (Representational State Transfer) is an architectural style: you expose **resources** (nouns) identified by URLs and manipulate them through a **uniform interface** (HTTP methods), exchanging **representations** (usually JSON). A good REST API is predictable: once you have used one endpoint you can guess the rest.

## Resources and URLs

| Action | Method & URL | Success response |
|---|---|---|
| List products | `GET /products?category=phones&limit=20` | `200` + page |
| Get one | `GET /products/42` | `200` (or `404`) |
| Create | `POST /products` | `201` + `Location: /products/43` |
| Replace | `PUT /products/42` | `200` / `204` |
| Partial update | `PATCH /products/42` | `200` |
| Delete | `DELETE /products/42` | `204` |
| Sub-resource | `GET /orders/9/items` | `200` |
| Action that is not CRUD | `POST /orders/9/cancellation` or `POST /orders/9:cancel` | `200` / `202` |

Guidelines:

- **Nouns, plural, lowercase, hyphens**: `/order-items`, not `/getOrderItems` or `/OrderItem`.
- Nesting at most one or two levels (`/customers/7/orders`); beyond that use filters (`/orders?customer_id=7`).
- Model actions as resources when you can (`POST /payments/55/refunds` creates a refund).
- Use the same field naming everywhere (`snake_case` or `camelCase`), ISO 8601 timestamps in UTC (`2026-12-03T08:15:00Z`), money as integer minor units or decimal strings with a currency.

## Consistent errors: RFC 9457 Problem Details

One error format for the whole API, with a machine-readable type and human-readable details:

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://example.com/problems/unprocessable-content",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Validation failed",
  "errors": [
    { "field": "name", "message": "must be 2-100 characters" },
    { "field": "price", "message": "must be a non-negative integer (minor units)" }
  ]
}
```

Spring Boot (`ProblemDetail`), ASP.NET Core and FastAPI (with a handler) support it natively. Never leak stack traces or SQL errors; log them server-side with a correlation id and return that id (`examples/server.mjs` does exactly this for 500s).

## Pagination

| Style | Request | Pros | Cons |
|---|---|---|---|
| Offset | `?limit=20&offset=40` | simple, jump to page N | slow for deep pages, rows shift when data changes |
| **Cursor / keyset** | `?limit=20&after=eyJpZCI6NDJ9` | constant cost, stable under inserts | no random access |
| Page number | `?page=3&size=20` | user friendly | same problems as offset |

```json
{
  "data": [ { "id": 1, "name": "Pixel 10" }, { "id": 2, "name": "Galaxy A57" } ],
  "next": "/products?limit=2&after=2"
}
```

Return the `next` link (or an opaque cursor) so clients never build cursors themselves. Cap `limit` (the example caps at 100). See the SQL track for the keyset query behind it.

## Filtering, sorting, field selection

```text
GET /orders?status=paid&created_after=2026-11-01&sort=-created_at,id&fields=id,total&limit=50
```

- Filters as query parameters; validate and allow-list them (never pass them into SQL directly).
- `sort` with `-` for descending; always include a unique tiebreaker for stable pagination.
- Search: `GET /products?q=phone`, backed by full-text search.

## Versioning

| Approach | Example | Notes |
|---|---|---|
| URL path | `/v1/products` | most common, explicit, easy to route and cache |
| Header | `Accept: application/vnd.shop.v2+json` or `API-Version: 2026-12-01` | clean URLs; date-based versions (Stripe style) work well |
| No versioning, evolve compatibly | | best when you control all clients |

Avoid breaking changes in the first place. **Compatible:** adding optional fields/endpoints. **Breaking:** removing or renaming fields, changing types or meanings, new required inputs. Deprecate with the `Deprecation` and `Sunset` headers and give clients time.

## Idempotency for POST

Mobile networks drop responses. If a client retries `POST /payments`, it must not charge twice. The client sends a unique key; the server stores the first result and replays it:

```mermaid
sequenceDiagram
  participant App
  participant API
  participant DB
  App->>API: POST /payments  Idempotency-Key: 7f9c  {amount: 5000}
  API->>DB: insert payment + store key 7f9c → result
  API--xApp: 201 (response lost on the network)
  App->>API: retry: POST /payments  Idempotency-Key: 7f9c
  API->>DB: key 7f9c exists
  API-->>App: 201 same body, Idempotent-Replayed: true (no second charge)
```

Store keys with an expiry (e.g. 24 h), scope them per user, and reject reuse with a different body (`422`). The example API implements the replay ([test](examples/server.test.mjs): "an Idempotency-Key makes retries safe").

## Concurrency control with ETags

Two admins edit the same product. Without protection, the second save silently overwrites the first (lost update). With **optimistic concurrency**:

1. `GET /products/3` → `ETag: "v1"`
2. `PATCH /products/3` with `If-Match: "v1"` → `200`, `ETag: "v2"`
3. The other admin's `PATCH` with `If-Match: "v1"` → **`412 Precondition Failed`**: reload and retry.

Require `If-Match` on updates (`428 Precondition Required` if missing). Same idea as the `version` column in the SQL transactions chapter.

## Long-running operations

```http
POST /reports            → 202 Accepted, Location: /reports/jobs/81
GET  /reports/jobs/81    → 200 {"status":"running","progress":0.4}
GET  /reports/jobs/81    → 303 See Other, Location: /reports/81   (when done)
```

Or push completion with webhooks (signed with HMAC, retried with backoff, idempotent on the receiver) or Server-Sent Events.

## Rate limiting

Return `429 Too Many Requests` with `Retry-After`, and communicate limits with headers (`RateLimit-Policy` / `RateLimit` from the IETF draft, or the common `X-RateLimit-Limit/Remaining/Reset`). Algorithms (token bucket, sliding window) are covered in the System Design track; the example implements a token bucket on `/auth/login`.

## Documentation: OpenAPI

Describe the API in **OpenAPI 3.1** (generated from code with springdoc, FastAPI, NestJS, or written first), publish interactive docs (Swagger UI, Redoc, Scalar), generate typed clients, and run contract tests against it.

```yaml
openapi: 3.1.0
info: { title: Shop API, version: "1.0" }
paths:
  /products/{id}:
    get:
      parameters:
        - { name: id, in: path, required: true, schema: { type: integer } }
      responses:
        "200":
          description: The product
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Product" }
        "404":
          description: Not found
          content:
            application/problem+json:
              schema: { $ref: "#/components/schemas/Problem" }
```

## REST vs GraphQL vs gRPC vs WebSockets

| | REST | GraphQL | gRPC | WebSocket / SSE |
|---|---|---|---|---|
| Shape | resources + HTTP verbs | one endpoint, client-specified queries | RPC methods from `.proto` | persistent connection |
| Payload | JSON | JSON | Protobuf (binary) | any |
| Strengths | simple, cacheable, universal | no over/under-fetching, one round trip for nested data, strong schema | fast, streaming, typed contracts, great between services | real-time push |
| Weaknesses | over/under-fetching, many round trips | caching and rate limiting harder, N+1 on the server, complex | not browser-native (needs gRPC-Web/Connect), less human-readable | stateful, scaling connections |
| Use for | public APIs, CRUD | complex UIs with many views (mobile + web) | internal microservice calls | chat, live dashboards, notifications |

## Checklist for a new endpoint

- [ ] Resource-oriented URL, correct method, correct success status (`201` + `Location` for creates)
- [ ] Input validated (types, ranges, lengths), unknown fields rejected
- [ ] AuthN required? AuthZ checked **for this specific object** (not just "logged in")
- [ ] Errors as Problem Details with the right 4xx/5xx
- [ ] Pagination + limits on lists; filters allow-listed
- [ ] Idempotency for non-idempotent operations that clients may retry
- [ ] Concurrency control (ETag/If-Match or version) on updates
- [ ] Rate limits; request size limits; timeouts
- [ ] Logs with correlation id, metrics, tracing
- [ ] Documented in OpenAPI; contract/integration tests

## Exercises

1. Design the endpoints for a hotel booking API: search availability, create a booking, cancel it, list a guest's bookings.
2. A client calls `POST /orders` and times out. What could have happened, and how should both sides handle it?
3. Rename the field `fullname` to `display_name` without breaking existing mobile apps.

::: details Solutions
1. `GET /hotels/{id}/availability?check_in=2026-12-20&check_out=2026-12-22&guests=2` → `200`; `POST /bookings` (with Idempotency-Key) → `201` + `Location`; `POST /bookings/{id}/cancellation` (or `DELETE /bookings/{id}` if cancellation means removal) → `200` with refund info; `GET /guests/{id}/bookings?status=upcoming&limit=20` (or `GET /me/bookings`).
2. The order may or may not have been created (request lost, processing failed, or response lost). The client retries with the **same Idempotency-Key**; the server returns the original result if it exists, otherwise processes it once.
3. Expand/contract: return both `fullname` and `display_name`, accept both on input, mark `fullname` deprecated in docs and with a `Deprecation` header, wait until analytics show old clients are gone (or force-update), then remove it in a new version.
:::

## Interview questions

::: details What makes an API RESTful?
Resource-based URLs, uniform interface via HTTP methods with correct semantics, stateless requests, representations (JSON), standard status codes, cacheability, and ideally links between resources (HATEOAS, rarely fully implemented).
:::

::: details How do you version an API?
URL path (`/v1`), header/media type, or date-based versions; prefer additive, backwards-compatible changes and deprecate with notice.
:::

::: details Offset vs cursor pagination?
Offset is simple but slow for deep pages and unstable when data changes; cursor (keyset) pagination is constant-time and stable but can't jump to arbitrary pages.
:::

::: details How do you make POST requests safe to retry?
Idempotency keys: the client sends a unique key, the server stores the outcome keyed by it and returns the stored result for repeats.
:::

::: details When would you choose gRPC or GraphQL over REST?
gRPC for low-latency, strongly typed service-to-service calls and streaming. GraphQL when many different clients need flexible, nested data in one round trip. REST for public, cacheable, simple CRUD APIs.
:::

# 04 · Servlet Basics (Jakarta Servlet 6)

Everything in Spring MVC runs on top of this. Learn the raw request lifecycle first.

| File | Concepts |
|---|---|
| `HelloServlet.java` | `@WebServlet`, `doGet`, query params, writing a response |
| `CounterServlet.java` | `HttpSession`, `JSESSIONID`, why servlets must be stateless (one instance, many threads) |
| `LoggingFilter.java` | `@WebFilter`, filter chain, timing a request (the same idea as Spring Security's filter chain) |

Run tests: `./mvnw -pl 04-servlet-basics test` (Mockito fakes the request/response).
Package: `./mvnw -pl 04-servlet-basics package` → deploy `target/*.war` to Tomcat 11+ / Jetty 12+.

## Request lifecycle
`client → container (Tomcat) → Filter chain → Servlet.service() → doGet/doPost → response`
Lifecycle methods: `init()` once → `service()` per request (on a pool thread) → `destroy()` on shutdown.

## Most asked interview questions
1. Servlet lifecycle (`init` / `service` / `destroy`) — who calls them?
2. Is a servlet thread-safe? (No — one instance shared by all request threads; avoid instance fields.)
3. `forward` vs `sendRedirect` — server-side, same request vs new client request (URL changes).
4. `GET` vs `POST`; idempotent and safe methods.
5. Session tracking: cookies, URL rewriting, `HttpSession`; session vs stateless JWT.
6. Filter vs Servlet vs Listener; where does Spring Security plug in? (`DelegatingFilterProxy`).
7. `javax.*` → `jakarta.*` migration — why did the namespace change? (Java EE moved to Eclipse Foundation.)
8. `ServletContext` vs `ServletConfig`.

## Best practices
- Keep servlets stateless; put state in the session/DB.
- Use filters for cross-cutting concerns (logging, auth, CORS, compression).
- Always set content type and character encoding.

## Common pitfalls
- Mutable instance fields in servlets (race conditions).
- Writing to the response after it has been committed.
- Mixing `javax.servlet` and `jakarta.servlet` jars.

## The request lifecycle, visualised

```mermaid
sequenceDiagram
  participant C as Client
  participant T as Tomcat connector
  participant F as Filter chain (LoggingFilter, security…)
  participant S as HelloServlet (single instance)
  C->>T: GET /hello?name=Rahim
  T->>T: take a thread from the pool, parse into HttpServletRequest
  T->>F: doFilter(request, response, chain)
  F->>S: chain.doFilter → service() → doGet()
  S-->>F: write "Hello, Rahim" to response
  F-->>T: log "GET /hello 200 in 3 ms"
  T-->>C: 200 OK
```

Spring MVC replaces "one servlet per URL" with **one** `DispatcherServlet` that routes to `@Controller` methods (module 05), and Spring Security is a filter in this same chain.

## Answers to the interview questions

::: details 1. Servlet lifecycle
The container instantiates the servlet once and calls `init()` (at first request or at startup with `loadOnStartup`), calls `service()` for every request on a pool thread (which dispatches to `doGet`/`doPost`…), and calls `destroy()` once at shutdown/undeploy.
:::

::: details 2. Is a servlet thread-safe?
No. One instance serves all concurrent requests, so instance fields are shared across threads. Keep servlets stateless; use local variables, the session, or thread-safe/concurrent structures for shared state (as `CounterServlet` shows with `AtomicInteger`-style counters in the session).
:::

::: details 3. forward vs sendRedirect
`RequestDispatcher.forward` hands the same request to another resource inside the server (URL unchanged, one round trip). `sendRedirect` returns 302/303 with a `Location` header and the browser makes a new request (URL changes; use after POST to avoid resubmission: Post/Redirect/Get).
:::

::: details 5. Session tracking
`HttpSession` stores state server-side, identified by the `JSESSIONID` cookie (or URL rewriting if cookies are disabled). Stateless JWTs carry claims in a signed token instead, trading easy revocation for no server lookup; see the [HTTP & security track](../../../foundations/http-rest-web-security/03-authentication-authorization.md).
:::

::: details 6. Filter vs Servlet vs Listener
Servlets produce responses; filters wrap requests/responses for cross-cutting concerns; listeners react to lifecycle events (context started, session created). Spring Security registers `DelegatingFilterProxy`, which delegates to its `SecurityFilterChain` beans.
:::

::: details 8. ServletContext vs ServletConfig
`ServletContext` is one per web application (shared attributes, init parameters, resources); `ServletConfig` is per servlet (its name and init parameters).
:::

## Exercises

1. Add a `/time` servlet returning the server time as JSON with `Content-Type: application/json; charset=UTF-8`, and a Mockito test for it.
2. Add a filter that rejects requests without an `X-Api-Key` header with 401, except `/health`.

::: details Hints
1. `resp.setContentType("application/json"); resp.setCharacterEncoding("UTF-8"); resp.getWriter().write("{\"now\":\"" + Instant.now() + "\"}");` and in the test, mock `HttpServletResponse` to return a `PrintWriter` over a `StringWriter`, then assert on its content.
2. In `doFilter`, cast to `HttpServletRequest`, check `getRequestURI()` and `getHeader("X-Api-Key")`; on failure call `((HttpServletResponse) res).sendError(401)` and return without calling `chain.doFilter`.
:::

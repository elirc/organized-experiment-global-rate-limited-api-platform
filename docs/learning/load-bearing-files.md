# Load-Bearing Files

## src/services/gateway/gateway-execution-service.ts
- What it does: Runs the live gateway pipeline for every proxied request.
- What calls it: `src/app/api/gateway/[routeKey]/route.ts`.
- What it calls: `src/repositories/gateway-route-repository.ts`, `src/repositories/gateway-client-repository.ts`, `src/services/gateway/rate-limit-service.ts`, `src/services/gateway/circuit-breaker-service.ts`, `src/services/gateway/load-balancer-service.ts`, `src/services/gateway/upstream-proxy-service.ts`, and `src/repositories/gateway-metrics-repository.ts`.
- What would break or become insecure if this file were wrong: Auth bypass, missing validation, weak rate limiting, no circuit protection, or missing audit-quality telemetry.
- What a junior engineer would likely miswrite here: Putting some of the checks in route handlers or helper files until no one can see the full request policy in one place.
- Verified detail: The ordering is auth → scope → body parse → contract → rate limit → breaker → nodes → cache → proxy (lines 90-345). The file has 14 explicit exit sites. Five of them throw without writing a log row (lines 93, 159, 227, 266, 272). Several post-probe exits skip breaker bookkeeping (see the half-open leak in `docs/architecture/request-lifecycle.md`).

## src/lib/middleware/with-admin-access.ts
- What it does: Central admin API auth and capability enforcement.
- What calls it: `src/app/api/admin/services/route.ts`, `src/app/api/admin/routes/route.ts`, `src/app/api/admin/routes/[routeId]/status/route.ts`, `src/app/api/admin/clients/route.ts`, and `src/app/api/admin/metrics/route.ts`.
- What it calls: `src/services/auth/auth-service.ts`, `src/lib/auth/permissions.ts`, and `src/lib/http/api-response.ts`.
- What would break or become insecure if this file were wrong: Any admin route could become callable without a valid session or with the wrong role.
- What a junior engineer would likely miswrite here: Parsing and acting on request payloads before the auth gate has even run.

## src/services/auth/auth-service.ts
- What it does: Login plus current-actor resolution.
- What calls it: `src/app/api/auth/login/route.ts`, `src/lib/middleware/with-admin-access.ts`, and `src/lib/auth/page-guard.ts`.
- What it calls: `src/repositories/user-repository.ts`, `src/lib/auth/password.ts`, `src/lib/auth/session.ts`, and `src/lib/auth/access-scope.ts`.
- What would break or become insecure if this file were wrong: Sessions would not map cleanly to the current user and role, or revoked memberships would stay effective.
- What a junior engineer would likely miswrite here: Returning the cookie role blindly instead of reloading the user and scope.

## src/lib/auth/access-scope.ts
- What it does: Builds the service allow-list that non-admin actors carry through the backend.
- What calls it: `src/services/auth/auth-service.ts`.
- What it calls: `src/repositories/service-membership-repository.ts`.
- What would break or become insecure if this file were wrong: Restricted users could query all services or, worse, empty scope could be treated like full access.
- What a junior engineer would likely miswrite here: Using `null` and `[]` interchangeably.

## src/repositories/upstream-service-repository.ts
- What it does: Scope-aware queries for services and active nodes.
- What calls it: `src/services/admin/upstream-service-service.ts` and `src/services/gateway/gateway-execution-service.ts`.
- What it calls: Prisma through `src/lib/prisma.ts`.
- What would break or become insecure if this file were wrong: A restricted user could see or mutate services outside their membership set.
- What a junior engineer would likely miswrite here: Adding scope filters to one query but forgetting them on the detail query or a future list variant.

## src/repositories/gateway-route-repository.ts
- What it does: Admin route queries plus the live gateway route lookup.
- What calls it: `src/services/admin/gateway-route-service.ts` and `src/services/gateway/gateway-execution-service.ts`.
- What it calls: Prisma through `src/lib/prisma.ts`.
- What would break or become insecure if this file were wrong: The gateway could route requests to paused routes, or admin users could see route config they do not own.
- What a junior engineer would likely miswrite here: Reusing an admin-shaped query in the gateway hot path.

## src/services/gateway/rate-limit-service.ts
- What it does: Implements per-policy rate-limit algorithms.
- What calls it: `src/services/gateway/gateway-execution-service.ts`.
- What it calls: `src/repositories/rate-limit-counter-repository.ts` and Prisma transactions.
- What would break or become insecure if this file were wrong: Abuse protection would under-enforce under load or throttle the wrong subject.
- What a junior engineer would likely miswrite here: Forgetting transaction boundaries around mutable counters.
- Verified detail: The transaction boundaries are present (`rate-limit-service.ts:30`, `71`), but they are not sufficient. Inside each one, the code reads with `findUnique` and writes an absolute value with `upsert`, without a row lock. At Postgres's default isolation level, two concurrent transactions for the same `(policyId, subjectKey)` can both read the same row before either writes. The more senior mistake is believing that `$transaction` alone makes a read-modify-write atomic.

## src/services/admin/gateway-route-service.ts
- What it does: Route creation and lifecycle enforcement.
- What calls it: `src/app/api/admin/routes/route.ts` and `src/app/api/admin/routes/[routeId]/status/route.ts`.
- What it calls: `src/repositories/gateway-route-repository.ts`, `src/repositories/upstream-service-repository.ts`, and Prisma transactions.
- What would break or become insecure if this file were wrong: Operators could activate invalid routes or skip rollout constraints.
- What a junior engineer would likely miswrite here: Letting the UI decide which status changes are legal.
- Verified detail: The route is read outside the transaction (`gateway-route-service.ts:84`), and only the write runs inside it (`gateway-route-service.ts:102-104`). Two concurrent transitions can both validate against the same old status. For example, ACTIVE → PAUSED and ACTIVE → DEGRADED can both pass, leaving whichever wrote last. The SENIOR NOTE at lines 100-101 warns about concurrent writes, but the code does not guard against them. The UI offers `ACTIVE`, `PAUSED`, and `DEGRADED` buttons (`src/components/forms/route-status-control.tsx:16`), so a `DRAFT` route can be moved to `DEGRADED` from the UI only to be rejected with 409, which is correct server behaviour.

## src/app/api/gateway/[routeKey]/route.ts
- What it does: Exposes `GET`/`POST`/`PUT`/`PATCH`/`DELETE` for every gateway route and maps errors to HTTP (`route.ts:8-43`).
- What calls it: External gateway clients.
- What it calls: `executeGatewayRequest()`.
- What would break or become insecure if this file were wrong: This is the case today. The un-awaited return at line 11 bypasses the `catch` at lines 12-22, so all thrown gateway errors become generic 500s. Clients cannot distinguish auth failures from outages, and retry logic in clients will retry 401/403/404 responses.
- What a junior engineer would likely miswrite here: Exactly this, `return promiseReturningFn()` inside `try`.

## src/services/gateway/circuit-breaker-service.ts
- What it does: Pure guard (`assertCircuitAllowsRequest`, lines 17-35) plus four state writers (lines 37-99), each wrapping a single `update` in a transaction.
- What calls it: `gateway-execution-service.ts:226-261`, `317-321`, `346-347`.
- What it calls: `updateCircuitBreaker()` (`circuit-breaker-repository.ts:21-36`).
- What would break or become insecure if this file were wrong: Failing upstreams get hammered, or healthy routes stay blocked. Both can happen today. Concurrent failures undercount (line 60 reads from the request snapshot), and a leaked half-open probe blocks the route indefinitely (lines 32-34 have no time bound).
- What a junior engineer would likely miswrite here: Computing the next state in application code from a stale read, instead of expressing the transition as a conditional SQL update. Note also that the one-statement transactions (`prisma.$transaction` around a single `update`, for example at lines 40-48) add a round trip without adding any atomicity.

## src/services/gateway/upstream-proxy-service.ts
- What it does: `fetch` with an `AbortController` timeout (`upstream-proxy-service.ts:20-41`). It reads the whole body as text (line 32) and returns status, headers, and body.
- What calls it: `gateway-execution-service.ts:309-315`.
- What it calls: Global `fetch`.
- What would break or become insecure if this file were wrong: Hung upstreams would pin requests. Today the inbound headers are forwarded unchanged (line 26), which leaks gateway credentials and cookies to upstreams. Bodies are buffered fully as strings, so binary responses are not preserved byte-for-byte.
- What a junior engineer would likely miswrite here: Forwarding the incoming `Headers` object wholesale. Forwarding hop-by-hop and auth headers is a common proxy bug.

## src/services/gateway/cache-service.ts and load-balancer-service.ts
- What they do: Hold per-process state in module-level `Map`s (`cache-service.ts:20`, `load-balancer-service.ts:15`).
- Why they are load-bearing despite being small: They are the only gateway state that is **not** shared across instances. Any multi-instance deployment changes their behaviour: each instance has its own cache hit rate and its own rotation.
- What a junior engineer would likely miswrite here: Assuming a module-level `Map` survives across serverless invocations, or that it is shared between instances.

## Findings index (gateway hot path)
| Finding | Evidence | Verified how |
| --- | --- | --- |
| Gateway errors become 500s | `route.ts:11` | read and pattern reproduced with `node --test` |
| Limiter lost update | `rate-limit-service.ts:33`, `52-61` | read and modelled with `node --test` |
| Stale previous window | `rate-limit-service.ts:39-46` | extracted with `node --test` |
| Partial quota consumption across policies | `rate-limit-service.ts:118-135` | read |
| Breaker lost update | `circuit-breaker-service.ts:60`, `64-74` | read and modelled with `node --test` |
| Half-open probe leak | `gateway-execution-service.ts:258-303` | read |
| Credentials forwarded upstream | `gateway-execution-service.ts:312`, `upstream-proxy-service.ts:26` | read |
| Cache key omits end user | `gateway-execution-service.ts:46-48` | read |
| Contract validator gaps | `gateway-contract.ts:19-41` | extracted with `node --test` |
| `weight` ignored | `load-balancer-service.ts:17-28` | extracted with `node --test` |
| Unauthenticated routes are unthrottled | `gateway-execution-service.ts:188` | read |
| Hot-path query loads unused client rows | `gateway-route-repository.ts:146-150` | read |
| `SESSION_SECRET` has a committed default | `src/lib/env.ts:5` | read |

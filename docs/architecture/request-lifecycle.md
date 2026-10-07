# Request Lifecycle

Request: Admin creates an upstream service
1. `src/app/api/admin/services/route.ts` — the exported `POST` is the `withAdminAccess("services:write", ...)` wrapper, so auth runs first.
2. `src/lib/middleware/with-admin-access.ts` — `withAdminAccess("services:write", ...)` verifies session and role capability (`with-admin-access.ts:24-28`) before calling the handler.
3. `src/services/auth/auth-service.ts` — `requireCurrentAdmin()` rebuilds the actor and service scope from the signed cookie.
4. `src/app/api/admin/services/route.ts` — the inner handler reads JSON with `readJsonBody()` and validates it with `createServiceSchema.parse()` (`services/route.ts:15-16`).
5. `src/services/admin/upstream-service-service.ts` — `createService()` applies the write permission rule and opens a transaction.
6. `src/repositories/upstream-service-repository.ts` — `createUpstreamService()` writes the service row and nested upstream nodes.
7. Returns `201` with the created service and node payload.

(Correction: an earlier version listed JSON parsing as step 1. The code authenticates before parsing.)

Request: Gateway client calls a live route
1. `src/app/api/gateway/[routeKey]/route.ts` — the method handler forwards the request to `executeGatewayRequest()`.
2. `src/services/gateway/gateway-execution-service.ts` — `findGatewayRouteForExecution()` loads the route, policies, circuit breaker, and entitled clients.
3. `src/repositories/gateway-client-repository.ts` — `findGatewayClientForAuth()` confirms the client is active and entitled to the route.
4. `src/services/gateway/gateway-execution-service.ts` — `verifyPassword()` checks the API key hash, `validateGatewayContract()` enforces the request contract, and `enforceRateLimits()` evaluates policy counters.
5. `src/services/gateway/circuit-breaker-service.ts` — `assertCircuitAllowsRequest()` blocks if the route is still open-circuited.
6. `src/repositories/upstream-service-repository.ts` — `listActiveNodesForService()` returns active nodes for load balancing.
7. `src/services/gateway/load-balancer-service.ts` — `selectRoundRobinNode()` chooses the next upstream node.
8. `src/services/gateway/upstream-proxy-service.ts` — `proxyToUpstream()` issues the outbound fetch with timeout protection.
9. `src/services/gateway/circuit-breaker-service.ts` — `recordCircuitSuccess()` or `recordCircuitFailure()` updates resilience state from the outcome.
10. `src/repositories/gateway-metrics-repository.ts` — `createGatewayRequestLog()` appends an operational log entry.
11. Returns upstream status with upstream body and headers.

Request: Analyst tries to create a service and is rejected
1. `src/app/api/admin/services/route.ts` — the `POST` handler is wrapped in `withAdminAccess("services:write", ...)`.
2. `src/lib/middleware/with-admin-access.ts` — `requireCurrentAdmin()` loads the analyst session.
3. `src/lib/auth/permissions.ts` — `roleHasCapability("ANALYST", "services:write")` returns false.
4. `src/lib/middleware/with-admin-access.ts` — the middleware returns the rejection response without calling `createService()`.
5. Returns `403` with `{ error: { message } }`.

Request: Gateway request is rejected at the validation boundary
1. `src/app/api/gateway/[routeKey]/route.ts` — forwards the request to `executeGatewayRequest()`.
2. `src/services/gateway/gateway-execution-service.ts` — authenticates the client and reads the request body.
3. `src/lib/validation/gateway-contract.ts` — `validateGatewayContract()` checks configured body/query/header requirements.
4. `src/services/gateway/gateway-execution-service.ts` — `logGatewayOutcome()` records a `VALIDATION_FAILED` request log with `statusCode: 400`.
5. Intended: `400` with the validation error message. **Actual:** the `AppError(400, ...)` thrown at `gateway-execution-service.ts:185` escapes the `catch` in `route.ts`, because `route.ts:11` returns the promise without `await`. The caller gets Next.js's generic 500, while the log row says 400.

## The gateway hot path, line by line

All line numbers refer to `src/services/gateway/gateway-execution-service.ts` unless another file is named. The "Client sees" column accounts for the un-awaited return in `src/app/api/gateway/[routeKey]/route.ts:11`. Anything *thrown* bypasses `fail()` and becomes a generic 500. Anything *returned* reaches the client as written.

| # | Step | Lines | Exit on failure | Logged? | Client sees |
| --- | --- | --- | --- | --- | --- |
| 1 | Load route by `routeKey` + method, status in ACTIVE/DEGRADED | 90-94 (`gateway-route-repository.ts:133-153`) | throw 404 | no | 500 |
| 2 | Require `x-client-key` and `x-api-key` when `requiresAuth` | 96-113 | throw 401 | yes, `UNAUTHORIZED` | 500 |
| 3 | Load ACTIVE, entitled client; scrypt-verify key | 115-133 | throw 401 | yes, `UNAUTHORIZED` | 500 |
| 4 | Route/client scope overlap | 135-151 | throw 403 | yes, `UNAUTHORIZED` (status 403) | 500 |
| 5 | Read body for non-GET/DELETE; JSON.parse | 153-162 | throw 400 | **no** | 500 |
| 6 | Contract validation (body, query, headers) | 163-186 | throw 400 | yes, `VALIDATION_FAILED` | 500 |
| 7 | Rate limits, only when a client exists | 188-224 | **return** 429 + `Retry-After` | yes, `RATE_LIMITED` | 429 |
| 8 | Breaker row must exist | 226-228 | throw 500 | no | 500 |
| 9 | OPEN and `nextRetryAt` passed → HALF_OPEN (DB write) | 230-234 | n/a | n/a | n/a |
| 10 | `assertCircuitAllowsRequest()` | 236-256 (`circuit-breaker-service.ts:17-35`) | rethrow 503 | yes, `SHORT_CIRCUITED` | 500 |
| 11 | Consume half-open probe (DB write) | 258-261 | n/a | n/a | n/a |
| 12 | Active nodes + round-robin pick | 263-273 | throw 503 | **no** | 500 |
| 13 | Cache lookup (client-authenticated routes only) | 275-304 | **return** cached body | yes, `SUCCESS`, `cacheHit: true` | cached status |
| 14 | Proxy to upstream with node timeout | 306-315 | see 16 | | |
| 15 | Record breaker outcome; populate cache on < 500 | 317-325 | n/a | n/a | n/a |
| 16 | Log and return upstream response | 327-345 | **return** upstream status | yes, `SUCCESS` or `UPSTREAM_ERROR` | upstream status |
| 17 | Fetch threw (timeout, DNS, refused) | 346-364 | record failure, throw 502 | yes, `UPSTREAM_ERROR` (status 502) | 500 |

Things the table makes visible:

- **Ordering of rate limiting vs auth cost.** Steps 2-4 (including a synchronous scrypt at `src/lib/auth/password.ts:19`) and step 6 run before the limiter. Rejected and invalid traffic is not throttled.
- **Rate limiting runs before the breaker check and before the cache.** A request that is short-circuited (step 10) or served from cache (step 13) has already consumed a rate-limit slot. That is a defensible policy choice, but the code does not document it.
- **Partial consumption across policies.** `enforceRateLimits()` evaluates policies in order and returns at the first rejection (`rate-limit-service.ts:118-135`). Earlier policies that admitted the request have already written their increment, so a request rejected by policy 2 still used a slot in policy 1.
- **Half-open probe leaks.** Steps 12 and 13 can exit after step 11 has set `halfOpenProbeUsed = true`, without calling `recordCircuitSuccess()` or `recordCircuitFailure()`. The breaker then stays HALF_OPEN with its probe spent, and step 10 rejects every later request.
- **Cache-hit log lies about the upstream.** On a cache hit, `upstreamUrl` is built from the round-robin pick (line 290), but that node was never called. The pick still advanced the cursor (step 12 ran first).
- **Cached headers are replayed verbatim.** `setCachedResponse()` stores `Object.fromEntries(response.headers.entries())` from the upstream (`upstream-proxy-service.ts:36`), including any `set-cookie`. The cache key is `routeKey:method:clientId:path:search` (lines 46-48). `x-end-user-id` is not part of it, so two end users of the same client can receive each other's cached responses.

## Debugging scenarios grounded in these paths

1. **"Every gateway error is a 500, but the dashboard shows 401s and 403s."** The log rows are written before the throw (steps 2-4, 6, 10, 17), so `GatewayRequestLog.statusCode` holds the intended code. The HTTP response is a 500 because of `route.ts:11`. Fix: `return await executeGatewayRequest(routeKey, request);`. Confirm the fix by sending a request without `x-api-key` to `/api/gateway/billing-list-invoices` and expecting a JSON 401.
2. **"Route is permanently unavailable after an upstream outage, even though the upstream recovered."** Query `CircuitBreakerState` for the route. If you see `state = HALF_OPEN` and `halfOpenProbeUsed = true` with `nextRetryAt = null`, the probe leaked through step 12 or 13. Recovery today requires a manual DB update to `CLOSED`, or setting `halfOpenProbeUsed = false`.
3. **"The limiter lets through more than `maxRequests` under load."** Look for concurrent requests for the same subject in `GatewayRequestLog` within one window. The read at `rate-limit-service.ts:33` and the absolute write at lines 52-61 are not serialized. Expect overshoot roughly proportional to concurrency.
4. **"A client got 429 ten minutes after its last burst."** The sliding window treats the stored `currentWindowStart` as the previous window whenever it differs from now's window (`rate-limit-service.ts:39-42`). It never checks that the stored window is *adjacent*. A counter left at 120 from ten minutes ago is weighted as if it were the last window. Right after a window boundary, that weight is near 1.0, so the request is rejected.
5. **"The seeded analytics route returns 500 right after seeding."** The seed creates its breaker `OPEN` with `nextRetryAt` 30 seconds in the future (`prisma/seed.ts:178-185`). Within that window, step 10 throws 503, which surfaces as 500. After 30 seconds, step 9 moves it to HALF_OPEN, and the next request is the probe. Seed base URLs such as `https://analytics.internal` are not resolvable, so the probe will normally fail at step 17 and reopen the breaker.

# Concepts Demonstrated

## Service layer
Where to look: `src/services/admin/gateway-route-service.ts` — `createRoute()` and `transitionRouteStatus()` own business rules instead of route handlers.
Also see: `src/services/admin/gateway-client-service.ts` for another service-layer mutation boundary.
Risk if wrong: Route lifecycle and entitlement logic will leak into controllers and become inconsistent.

## Repository pattern
Where to look: `src/repositories/upstream-service-repository.ts` — `listAccessibleServices()` and `findAccessibleServiceById()` isolate Prisma queries.
Also see: `src/repositories/gateway-route-repository.ts` for a separate admin read model vs hot-path lookup.
Risk if wrong: Data scope filters get duplicated, skipped, or drift over time.

## Zod validation boundary
Where to look: `src/app/api/admin/routes/route.ts` — `createRouteSchema.parse()` rejects malformed route config before the service layer runs.
Also see: `src/lib/validation/gateway-contract.ts` for runtime validation of live gateway requests against route config.
Risk if wrong: Broken config or malformed requests leak deeper into the system and fail unpredictably.
As implemented (runtime contract, `gateway-contract.ts:19-41`): Zod validates the *contract definition*, but request *values* are checked by hand-written rules with gaps. An extracted `node --test` check confirmed four of them. (1) `type: "string"` is never checked, so a number passes. (2) JSON `null` satisfies `required`, because only `undefined` and `""` count as missing (line 23). (3) `true` passes a `number` field, because `Number(true)` is 1 (line 31). (4) Header names must be written in lower case in the contract, because `normalizeHeaders()` copies keys from `Headers`, which lower-cases them (`gateway-execution-service.ts:36-44`). A contract field named `X-Client-Key` always fails as "required". Because string fields are never type-checked, a nested object or array also passes a `string` field. Undeclared fields are not rejected and are forwarded upstream in the raw body (`gateway-execution-service.ts:313`).

## Auth/session flow
Where to look: `src/services/auth/auth-service.ts` — `loginAdmin()` and `requireCurrentAdmin()` connect password verification to signed session cookies.
Also see: `src/lib/auth/session.ts` for cookie signing and verification.
Risk if wrong: Session spoofing or stale user state compromises every admin route.

## Role-based access control
Where to look: `src/lib/middleware/with-admin-access.ts` — `withAdminAccess()` calls `roleHasCapability()` before handlers run.
Also see: `src/lib/auth/permissions.ts` for the capability matrix itself.
Risk if wrong: Low-privilege users can mutate platform configuration.

## Data isolation without multi-tenancy
Where to look: `src/lib/auth/access-scope.ts` — `buildAdminAccessScope()` computes `accessibleServiceIds`.
Also see: `src/repositories/upstream-service-repository.ts` where `scopedServiceWhere()` turns that scope into a query filter.
Risk if wrong: Restricted users can read another team’s services and routes.

## Status and state transitions
Where to look: `src/services/admin/gateway-route-service.ts` — `allowedTransitions` and `transitionRouteStatus()` define legal route status changes.
Also see: `src/services/gateway/circuit-breaker-service.ts` for a second state machine on the runtime side.
Risk if wrong: Invalid releases or silent bad state changes reach production.

## Caching layer integration
Where to look: `src/services/gateway/gateway-execution-service.ts` — `buildCacheKey()` plus `getCachedResponse()` and `setCachedResponse()` decide when GET responses are cached.
Also see: `src/services/gateway/cache-service.ts` for the current in-memory adapter.
Risk if wrong: Stale or cross-client responses can leak data.
As implemented: Cross-*client* leakage is prevented, because `clientId` is in the key (`gateway-execution-service.ts:47`). Cross-*end-user* leakage within one client is not prevented: `x-end-user-id` is not in the key. Upstream response headers are cached and replayed as-is (`gateway-execution-service.ts:323-325`, `299-302`). Expired entries are deleted only when read (`cache-service.ts:29-32`), so the `Map` grows without bound for keys that are never requested again.

## Load balancing
Where to look: `src/services/gateway/load-balancer-service.ts` — `selectRoundRobinNode()` keeps a per-service cursor.
Also see: `src/repositories/upstream-service-repository.ts` for `listActiveNodesForService()`.
Risk if wrong: Traffic hot-spots one node and failover becomes ineffective.
As implemented: Selection is strict rotation over active nodes. `weight` is ignored. A `node --test` check with weights 100 and 1 picked them alternately. There is no failover: a node that times out is not skipped on the next request, and the breaker is per route, not per node.

## Circuit breaker
Where to look: `src/services/gateway/circuit-breaker-service.ts` — `assertCircuitAllowsRequest()` (lines 17-35), `recordCircuitSuccess()` (37-49), `recordCircuitFailure()` (51-75), `moveCircuitToHalfOpen()` (77-87), and `consumeHalfOpenProbe()` (89-99). (An earlier version of this doc named `markHalfOpenProbe()`. No function by that name exists.)
Also see: `src/repositories/circuit-breaker-repository.ts` for persistence of breaker state, and `gateway-execution-service.ts:226-261`, where the orchestrator drives the OPEN → HALF_OPEN → probe sequence.
Risk if wrong: The gateway either hammers failing upstreams or stays open forever.
As implemented: The breaker does trip. With the default threshold of 5, the fifth consecutive failure (status >= 500 or a thrown fetch) sets `OPEN` and `nextRetryAt = now + circuitRecoveryWindowSec` (`circuit-breaker-service.ts:60-71`). A scratch `node --test` check of the decision logic confirmed the trip at exactly the threshold. The weaknesses are concurrency (failures computed from a stale snapshot collapse; probe consumption is not exclusive) and the "stays open forever" risk itself: the probe can leak and leave the route stuck in HALF_OPEN. See `docs/architecture/request-lifecycle.md`.

## Metrics and operational read models
Where to look: `src/repositories/gateway-metrics-repository.ts` — `createGatewayRequestLog()`, `getDashboardSnapshot()`, and `getMetricSnapshots()`.
Also see: `src/app/metrics/page.tsx` for how the admin UI consumes that read model.
Risk if wrong: Operators make decisions on incomplete or misleading runtime data.

## API key issuance and storage
Where to look: `src/services/admin/gateway-client-service.ts` — `issueGatewayClient()` generates the one-time key and stores only `apiKeyHash`.
Also see: `src/lib/auth/password.ts` for the shared hashing and verification helpers.
Risk if wrong: Plaintext credential storage or route entitlement mistakes expand blast radius immediately.
As implemented: Keys are `gway_` + 24 random bytes in hex (`gateway-client-service.ts:27-29`), hashed with scrypt plus a 16-byte random salt (`password.ts:6-10`). The same slow hash used for admin passwords runs on every gateway request (`gateway-execution-service.ts:119`). For a random 192-bit key, a fast keyed hash (an HMAC with a server pepper) would give the same protection without the per-request CPU cost. There is no rotation or revocation endpoint. `status` can only be changed in the database.

## Sliding-window rate limiting (weighted two-window approximation)
Where to look: `src/services/gateway/rate-limit-service.ts:29-68`.
How it works here: The window start is `floor(now / windowMs) * windowMs` (`rate-limit-service.ts:19-22`), so windows are aligned to the Unix epoch, not to the first request. The estimate is `currentCount + previousCount * (1 - elapsedRatio)` (line 48), and the request is admitted if that estimate is `< maxRequests` (line 50). Only admitted requests increment `currentCount` (line 56), so rejected retries do not extend a client's penalty. `Retry-After` is always the full `windowSeconds` (line 65), even when a slot would free up sooner.
Window-boundary behaviour (checked with `node --test` on an extracted copy): 120 requests at second 59 of window N, followed by a request at the first millisecond of window N+1, is **rejected**, because the previous count is weighted at ~1.0. Halfway through window N+1, the weighted count is 60 and requests are admitted again. This is the property that distinguishes the weighted window from a fixed window, which would reset to 0 at the boundary.
Gap: The stored window is treated as "previous" whenever it differs from the current window (lines 39-46), even if it is many windows old. The extracted check confirms that a counter idle for ten minutes still blocks.
Risk if wrong: Stale counts block idle clients. Missing increments let bursts through.

## Token-bucket rate limiting
Where to look: `src/services/gateway/rate-limit-service.ts:70-99`.
How it works here: The bucket starts full (`tokenCount ?? capacity`, line 77), refills continuously at `refillRatePerSec` (line 79), is capped at `burstCapacity` (line 79), and admits a request when at least one token remains (line 80). `Retry-After` is `ceil((1 - remaining) / refillRate)` (line 96). With the seeded `end-user-burst` policy (capacity 10, 1 token/s, `prisma/seed.ts:131-139`), the extracted check admitted exactly 10 of 15 same-instant requests, reported `Retry-After: 1`, and admitted again one second later.
Note: `lastRefillAt` is set to `now` even when the request is rejected (line 91). This is correct, because the refilled amount is persisted too.

## Lost updates (read-modify-write under concurrency)
Where to look: `rate-limit-service.ts:33` → `52-61`; `circuit-breaker-service.ts:60` → `64-74`.
How it shows up here: Both write *absolute* values computed from a prior read. Wrapping the pair in `prisma.$transaction` at default isolation does not serialize two requests, because neither takes a row lock. The fix is an atomic expression in SQL (`SET x = x + 1 ... RETURNING`), an explicit row lock, or serializable isolation with retry.
Risk if wrong: The "global" limit is global in storage but not in enforcement.

## Error normalization at the HTTP boundary
Where to look: `src/lib/middleware/with-admin-access.ts:22-42` (correct: `return await handler(...)` at line 30) versus `src/app/api/gateway/[routeKey]/route.ts:8-23` (incorrect: `return executeGatewayRequest(...)` at line 11).
Why it matters: In an `async` function, `return promise` inside `try` hands the rejection to the caller after the `try` has already exited. Only `return await` keeps the rejection inside the `catch`. This repo contains both versions, which makes it a good side-by-side lesson.

## Per-process state vs shared state
Where to look: `cache-service.ts:20` and `load-balancer-service.ts:15` (per process), versus `RateLimitCounter` and `CircuitBreakerState` (shared).
Consequence: With N instances, each runs its own round-robin rotation starting at index 0, and each warms its own cache. The round-robin cursor stores `(index + 1) % nodes.length` (`load-balancer-service.ts:25`). If the node count changes between calls, the next pick is `cursor % newLength`, which skips or repeats a node once and then settles.

# Architecture Overview

PulseGate is a Next.js full-stack control plane and gateway runtime. The admin UI lives in `src/app/*` and stays thin by calling service-layer read models such as `src/services/admin/dashboard-service.ts` and `src/services/admin/metrics-service.ts`. Admin API routes in `src/app/api/admin/**/route.ts` enforce auth through `src/lib/middleware/with-admin-access.ts` before they hand validated input to service-layer mutations.

The core backend layers are split deliberately:

- `src/lib/*`
  Reusable boundaries such as session verification in `src/lib/auth/session.ts`, role checks in `src/lib/auth/permissions.ts`, request helpers in `src/lib/http/request.ts`, and gateway contract validation in `src/lib/validation/gateway-contract.ts`.
- `src/services/admin/*`
  Business logic for admin operations. For example, `src/services/admin/gateway-route-service.ts` owns route lifecycle rules and `src/services/admin/gateway-client-service.ts` owns one-time API key issuance.
- `src/services/gateway/*`
  The hot path for live traffic. `src/services/gateway/gateway-execution-service.ts` orchestrates lookup, auth, validation, rate limiting, circuit breaking, caching, load balancing, proxying, and metrics writes.
- `src/repositories/*`
  Database boundaries. `src/repositories/upstream-service-repository.ts` and `src/repositories/gateway-route-repository.ts` are where service-scope filters are applied so restricted users do not see every service.
- `prisma/*`
  Persistence schema in `prisma/schema.prisma` and runnable demo data in `prisma/seed.ts`.

The top-level folder relationship is:

- `src/app`
  Request entry points and pages.
- `src/components`
  Presentation-only React components such as `src/components/forms/route-create-form.tsx`.
- `src/hooks`
  Client-side mutation/query wrappers like `src/hooks/use-transition-route.ts`.
- `src/services`
  Business rules and orchestration.
- `src/repositories`
  Prisma queries and transactional persistence.
- `docs`
  Flow-oriented learning material anchored to the code above.

## Where runtime state actually lives

The project name says "global rate-limited", so the first question a reviewer should ask is which pieces of gateway state are shared by every app instance and which live inside one Node process. The answer is split:

| State | Where it lives | Code | Shared across instances? |
| --- | --- | --- | --- |
| Rate-limit counters (sliding window and token bucket) | Postgres `RateLimitCounter` rows, one per `(policyId, subjectKey)` | `src/services/gateway/rate-limit-service.ts:29-99`, `src/repositories/rate-limit-counter-repository.ts:15-66`, `prisma/schema.prisma:168-183` | Yes (same database) |
| Circuit-breaker state | Postgres `CircuitBreakerState`, one row per route | `src/services/gateway/circuit-breaker-service.ts:37-99`, `prisma/schema.prisma:213-224` | Yes |
| Response cache | Module-level `Map` | `src/services/gateway/cache-service.ts:20` | No, per process |
| Round-robin cursor | Module-level `Map` | `src/services/gateway/load-balancer-service.ts:15` | No, per process |
| "Now" used for window and refill math | `new Date()` on the app server | `rate-limit-service.ts:31`, `rate-limit-service.ts:72` | No, each instance uses its own clock |

So the limiter and the breaker are global in the sense that every instance reads and writes the same rows. They are **not** race-free, though. Both use a read-compute-write sequence with no row lock and no conditional update (see "Verified gaps" below). The cache and the load-balancer cursor are explicitly per-process. The header comment at `cache-service.ts:9` admits this for the cache.

## Verified gaps between the design story and the code

Each item below was checked by reading the cited lines. Where a check could run without dependencies, it was run as a pure-function extraction under `node --test` (see `docs/learning/testing-rationale.md` for the list and results).

1. **Gateway errors are not normalized.** `src/app/api/gateway/[routeKey]/route.ts:11` does `return executeGatewayRequest(routeKey, request);` inside `try` without `await`. A rejected promise returned this way skips the `catch` at lines 12-22, so the `AppError` → `fail()` mapping never runs for gateway errors. Every thrown gateway rejection (404 route not found, 401, 403, 400, 503 short-circuit, 502 upstream failure) falls through to Next.js's generic 500 handling. Only the 429 path works as intended, because it *returns* a `NextResponse` (`gateway-execution-service.ts:210-222`) instead of throwing. Compare `src/lib/middleware/with-admin-access.ts:30`, which uses `return await handler(...)` and does normalize errors. The pattern was reproduced in a scratch `node --test` check: the un-awaited version rejects past the `catch`, the awaited version returns the normalized object.
2. **Rate limiting is not atomic.** `evaluateSlidingWindow()` reads the counter at `rate-limit-service.ts:33` and writes an absolute value at lines 52-61 inside `prisma.$transaction` (`rate-limit-service.ts:30`). The transaction uses Prisma's default isolation level and takes no row lock, so two concurrent requests can both read the same count, both be admitted, and both write `count + 1`. One increment is lost. The token bucket has the same shape (`rate-limit-service.ts:71-92`). The comment at `rate-limit-counter-repository.ts:9` implies a transaction is enough to stop the race, but it is not.
3. **The circuit breaker is not atomic either.** `recordCircuitFailure()` computes `failureCount + 1` from the route snapshot loaded at request start (`circuit-breaker-service.ts:60`) and writes it back as an absolute value (`circuit-breaker-service.ts:64-74`). N simultaneous upstream failures can collapse into one increment. The OPEN → HALF_OPEN move (`gateway-execution-service.ts:230-234`) and probe consumption (`gateway-execution-service.ts:258-261`) are unconditional writes, so several concurrent requests can each act as "the" half-open probe.
4. **The breaker can get stuck in HALF_OPEN.** After the probe is consumed at `gateway-execution-service.ts:258-261`, three paths return or throw without recording success or failure: no active nodes (lines 263-267), node selection failure (lines 271-273), and a cache hit (lines 280-303). The row then stays `HALF_OPEN` with `halfOpenProbeUsed = true`, and `assertCircuitAllowsRequest()` rejects every later request (`circuit-breaker-service.ts:32-34`). Nothing in the code expires that state, and no admin endpoint resets it.
5. **Some declared knobs are inert.** `UpstreamNode.weight` is used only for ordering (`upstream-service-repository.ts:117`). The round-robin selector ignores it (`load-balancer-service.ts:17-28`). `UpstreamNode.consecutiveFailures` and `lastFailureAt` (`prisma/schema.prisma:114-115`) are never written. `updateServiceHealth()` (`upstream-service-repository.ts:104-109`) has no caller, so `healthStatus` changes only through the seed. Route status `DEGRADED` is a manual admin transition and is not linked to breaker state.

None of this changes the layering described above. The service/repository split is real. The gaps are in what the hot path guarantees.

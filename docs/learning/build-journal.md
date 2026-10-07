# Build Journal

## Stage 1
Built the core project direction and chose a Next.js full-stack monolith. The reason was learning clarity: `src/app/api/*` gives us real HTTP boundaries, while `src/services/*` and `src/repositories/*` still preserve backend separation of concerns.

## Stage 2
Chose Prisma over Drizzle and modeled the domain in `prisma/schema.prisma`. Prisma fit better here because the project needs a lot of relational shape quickly: users, memberships, services, routes, policies, counters, clients, breakers, and request logs.

## Stage 3
Added auth, RBAC, and service-scope isolation through `src/services/auth/auth-service.ts`, `src/lib/middleware/with-admin-access.ts`, and `src/lib/auth/access-scope.ts`. The main decision was to keep single-tenancy and make service ownership the first isolation boundary instead of inventing tenants the prompt did not require.

## Stage 4
Built the live gateway path in `src/services/gateway/gateway-execution-service.ts` plus its helper services. This stage covered configurable request validation, rate limiting, caching, load balancing, circuit breaking, and metrics logging.

## Stage 5
Built admin-facing pages, mutation hooks, and read models in `src/app/*`, `src/components/*`, and `src/hooks/*`. The UI intentionally delegates almost everything meaningful to backend services so the project teaches backend-oriented product engineering rather than form wiring.

## Stage 6
Added purposeful tests and documentation. The tests in `src/lib/middleware/with-admin-access.test.ts`, `src/lib/validation/admin-route-schemas.test.ts`, `src/services/admin/gateway-route-service.test.ts`, and `src/repositories/upstream-service-repository.test.ts` protect the critical failure modes.

## Major Decisions

### Decision: Next.js monolith vs separate gateway service
Why it matters: This changes how many deployment units you teach and where backend boundaries live.
Options:
- Next.js monolith with route handlers. Faster to learn, fewer moving parts, easier to trace end-to-end. Pain later: gateway hot path may need to split if scale or runtime isolation demands it.
- Separate Next.js admin app plus Express/Fastify gateway service. Cleaner runtime isolation. Pain now: much more scaffolding and duplicated auth/config wiring.
- Worker-heavy evented design with separate control plane. Great for scale. Pain now: too many concepts for the first version.
Choice: Next.js monolith.
Why this won: It keeps the request path and admin surface in one repo while still teaching clean services and repositories.
What junior/mid/senior engineers notice:
- Junior: “Nice, one app.”
- Mid: “The service/repository split means we can peel the gateway out later.”
- Senior: “The hot path is isolated enough in `src/services/gateway/*` that runtime separation remains an option.”

### Decision: Prisma vs Drizzle
Why it matters: The ORM choice changes schema ergonomics, query readability, and how quickly the relational model becomes concrete.
Options:
- Prisma. Fast schema modeling, good for teaching relations, generated client is easy to read. Pain: less SQL-first control.
- Drizzle. Excellent SQL adjacency and migrations. Pain: more code up front for a project with many related entities.
- Raw SQL. Most explicit. Pain: too much incidental complexity for this learning-focused build.
Choice: Prisma.
Why this won: The project has many related entities and benefits from a single readable schema file in `prisma/schema.prisma`.
What junior/mid/senior engineers notice:
- Junior: “The schema is understandable.”
- Mid: “Repository functions stay concise.”
- Senior: “The domain can still migrate later if tighter SQL control becomes necessary.”

### Decision: Single-tenant service-scope isolation vs first-class multi-tenancy
Why it matters: Tenant boundaries are expensive to retrofit if they are truly required, but premature tenancy adds real complexity too.
Options:
- Single-tenant with explicit service-scope access. Simple and realistic for an internal platform. Pain: future tenant support requires schema and actor changes.
- Full multi-tenancy from day one. Strong isolation model. Pain: higher complexity in every query and permission path.
- No ownership scoping at all. Simple now. Pain: unrealistic and insecure.
Choice: Single-tenant with explicit service-scope isolation.
Why this won: The prompt did not call for tenants, but it did call for explicit auth and permissions. `ServiceMembership` is a realistic middle ground.
What junior/mid/senior engineers notice:
- Junior: “Roles are enough.”
- Mid: “Role plus ownership are separate concerns.”
- Senior: “The repository filters and actor shape leave room for `tenantId` later.”

### Decision: Persist rate-limit and breaker state in the database vs memory only
Why it matters: Resilience and throttle behavior depend on state that outlives a single request.
Options:
- Database-backed counters and breaker state. Durable and inspectable. Pain: slower than Redis for high scale.
- In-memory only. Very simple. Pain: breaks across instances and restarts.
- Redis-backed shared state. Better production path. Pain: extra infra and setup beyond this prompt.
Choice: Database-backed state with swappable in-memory cache only for response caching.
Why this won: It teaches durable state transitions and lets the code stay runnable without adding another service dependency.
What junior/mid/senior engineers notice:
- Junior: “Everything is in one stack.”
- Mid: “Counters and breaker state are consistent across requests.”
- Senior: “Cache can stay in memory for the demo, but resilience state cannot if you want correctness.”

## PR Slices

### Slice 1
Purpose in one sentence: Establish the domain model and runtime boundaries.
Only the files containing novel logic:
- `prisma/schema.prisma`
- `src/lib/auth/session.ts`
- `src/lib/auth/permissions.ts`
- `src/lib/auth/access-scope.ts`
For the 2–3 most important files in the slice: what a reviewer should verify and approximately where in the file to look
- `prisma/schema.prisma`: Verify `GatewayRoute`, `RateLimitPolicy`, `RateLimitCounter`, and `CircuitBreakerState` relationships in the middle and lower half of the file.
- `src/lib/auth/session.ts`: Verify cookie signing and expiration checks around `encode()`, `decode()`, and `getSession()`.
- `src/lib/auth/access-scope.ts`: Verify that restricted roles always return a concrete `accessibleServiceIds` array in `buildAdminAccessScope()`.
One thing a junior reviewer would approve without questioning that a stronger reviewer would flag: Using `null` for restricted empty scope, which would accidentally mean full access downstream.

### Slice 2
Purpose in one sentence: Build admin auth and capability enforcement.
Only the files containing novel logic:
- `src/services/auth/auth-service.ts`
- `src/lib/middleware/with-admin-access.ts`
- `src/services/admin/upstream-service-service.ts`
- `src/services/admin/gateway-route-service.ts`
For the 2–3 most important files in the slice: what a reviewer should verify and approximately where in the file to look
- `src/services/auth/auth-service.ts`: Verify that `requireCurrentAdmin()` reloads the user and recomputes scope near the bottom of the file.
- `src/lib/middleware/with-admin-access.ts`: Verify the capability check runs before the handler invocation in `wrappedHandler()`.
- `src/services/admin/gateway-route-service.ts`: Verify `allowedTransitions` and the `ACTIVE` status guard in `transitionRouteStatus()`.
One thing a junior reviewer would approve without questioning that a stronger reviewer would flag: A route handler doing “just one extra permission check” instead of keeping the pattern centralized.

### Slice 3
Purpose in one sentence: Implement the live gateway request pipeline.
Only the files containing novel logic:
- `src/services/gateway/gateway-execution-service.ts`
- `src/services/gateway/rate-limit-service.ts`
- `src/services/gateway/circuit-breaker-service.ts`
- `src/services/gateway/load-balancer-service.ts`
- `src/services/gateway/cache-service.ts`
- `src/services/gateway/upstream-proxy-service.ts`
For the 2–3 most important files in the slice: what a reviewer should verify and approximately where in the file to look
- `src/services/gateway/gateway-execution-service.ts`: Verify auth, validation, rate limiting, and metrics logging order through the middle of the file.
- `src/services/gateway/rate-limit-service.ts`: Verify the sliding-window weight math and token refill math in the two algorithm functions.
- `src/services/gateway/circuit-breaker-service.ts`: Verify the open, half-open, and close transitions in all three exported functions.
One thing a junior reviewer would approve without questioning that a stronger reviewer would flag: A missing log write on rejection paths because “the request never reached upstream anyway.”

### Slice 4
Purpose in one sentence: Add route handlers, pages, and client-side admin mutations.
Only the files containing novel logic:
- `src/app/api/admin/services/route.ts`
- `src/app/api/admin/routes/route.ts`
- `src/app/api/admin/clients/route.ts`
- `src/app/api/gateway/[routeKey]/route.ts`
- `src/app/page.tsx`
- `src/app/services/page.tsx`
- `src/app/routes/page.tsx`
- `src/app/clients/page.tsx`
- `src/app/metrics/page.tsx`
For the 2–3 most important files in the slice: what a reviewer should verify and approximately where in the file to look
- `src/app/api/gateway/[routeKey]/route.ts`: Verify `AppError` and `ZodError` are normalized into HTTP responses in `handle()`.
- `src/app/routes/page.tsx`: Verify route status controls remain a thin UI wrapper around backend transitions.
- `src/hooks/use-admin-metrics.ts`: Verify the query uses the admin API instead of recreating persistence logic in the client.
One thing a junior reviewer would approve without questioning that a stronger reviewer would flag: A page component directly importing Prisma or repository code into the client path.

### Slice 5
Purpose in one sentence: Add tests, seed data, and learning docs.
Only the files containing novel logic:
- `prisma/seed.ts`
- `src/lib/middleware/with-admin-access.test.ts`
- `src/lib/validation/admin-route-schemas.test.ts`
- `src/services/admin/gateway-route-service.test.ts`
- `src/repositories/upstream-service-repository.test.ts`
- `docs/architecture/*`
- `docs/learning/*`
For the 2–3 most important files in the slice: what a reviewer should verify and approximately where in the file to look
- `prisma/seed.ts`: Verify the seeded users, memberships, services, routes, and logs create realistic read paths throughout the file.
- `src/services/admin/gateway-route-service.test.ts`: Verify the invalid transition rejection proves the service layer owns the lifecycle rules.
- `docs/learning/flow-traces.md`: Verify the traces name real files and functions that exist in the repo.
One thing a junior reviewer would approve without questioning that a stronger reviewer would flag: Docs that describe an architecture the code does not actually implement.

## Post-build review addendum

The Slice 5 warning above turned out to apply to this repo's own docs. A later line-by-line review checked the journal's claims against the code. This section records what held and what did not. It does not rewrite the history above.

### Claims that held
- **Restricted scope is never `null`.** `buildAdminAccessScope()` returns `null` only for `PLATFORM_ADMIN` (`src/lib/auth/access-scope.ts:22-28`). Every other role gets the membership list, which may be empty (`access-scope.ts:30-38`). This is the Slice 1 reviewer point, and it is satisfied.
- **The capability check runs before the handler.** `with-admin-access.ts:24-30` (Slice 2).
- **`requireCurrentAdmin()` reloads the user and recomputes scope.** `auth-service.ts:55-61` (Slice 2).
- **Route transitions are enforced in the service layer.** `allowedTransitions` (`gateway-route-service.ts:27-32`) plus the policy guard (`gateway-route-service.ts:96-98`) (Slice 2).
- **Rejection paths are logged.** Mostly true; see the exceptions under "Domain Model / GatewayRequestLog" (Slice 3).

### Claims that did not hold
- **"Counters and breaker state are consistent across requests"** (Decision: Persist rate-limit and breaker state). They are durable and shared, but not consistent under concurrency. Both are read-then-write with absolute values: `rate-limit-service.ts:33` → `52-61` and `circuit-breaker-service.ts:60` → `64-74`. A transaction at default isolation without `SELECT ... FOR UPDATE` or an atomic increment does not serialize two requests for the same subject. A JS model of the sliding-window math, run under `node --test`, shows two evaluations from the same snapshot both admitted at count 119 of 120, with both writing 120.
- **Slice 3: "Verify the open, half-open, and close transitions in all three exported functions."** `circuit-breaker-service.ts` exports five functions: `assertCircuitAllowsRequest`, `recordCircuitSuccess`, `recordCircuitFailure`, `moveCircuitToHalfOpen`, `consumeHalfOpenProbe` (lines 17, 37, 51, 77, 89). The half-open move and probe consumption are called from the orchestrator (`gateway-execution-service.ts:230-234`, `258-261`), not from inside the breaker service. A reviewer who looks only inside the breaker file will miss the probe leak described in `docs/architecture/request-lifecycle.md`.
- **Slice 4: "Verify `AppError` and `ZodError` are normalized into HTTP responses in `handle()`."** They are not. `route.ts:11` returns the promise without `await`, so the `catch` at lines 12-22 never sees a rejection. This is exactly the kind of thing that "looks right" in review: the try/catch is present and correctly shaped.
- **Decision: Database-backed state, "Cache can stay in memory for the demo."** True, but the cache key omits the end-user header (`gateway-execution-service.ts:46-48`) and replays upstream headers verbatim. For routes with `END_USER` policies, per-user responses can be served to other users of the same client.

### What a Slice 6 would have added
Each item maps one-to-one to a gap above and is small enough for one PR:
1. `return await` in `src/app/api/gateway/[routeKey]/route.ts:11`, plus a route-level test that asserts a JSON 401 for a missing key.
2. An atomic counter update: either `UPDATE ... SET currentCount = currentCount + 1 WHERE ... AND currentCount < $max RETURNING`, or a `SELECT ... FOR UPDATE` on the counter row before computing.
3. An atomic breaker transition: `UPDATE ... SET failureCount = failureCount + 1`, and a conditional `UPDATE ... WHERE state = 'OPEN' AND nextRetryAt <= now()` so that exactly one request wins the probe.
4. A probe timeout (store `halfOpenSince`), or record an outcome on every exit after probe consumption.
5. An adjacency check in the sliding window: treat the stored count as "previous" only if `counter.currentWindowStart` equals `currentWindowStart - windowMs`. Otherwise use 0.
6. Strip `x-api-key`, `x-client-key`, `cookie`, and `host` before proxying.

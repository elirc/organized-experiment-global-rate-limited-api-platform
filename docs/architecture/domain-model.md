# Domain Model

```mermaid
erDiagram
  User ||--o{ ServiceMembership : assigned_to
  UpstreamService ||--o{ ServiceMembership : grants_scope
  UpstreamService ||--o{ UpstreamNode : has
  UpstreamService ||--o{ GatewayRoute : owns
  GatewayRoute ||--o{ RateLimitPolicy : applies
  RateLimitPolicy ||--o{ RateLimitCounter : tracks
  GatewayRoute ||--|| CircuitBreakerState : protects
  GatewayRoute ||--o{ GatewayRequestLog : records
  GatewayClient ||--o{ GatewayClientRoute : entitles
  GatewayRoute ||--o{ GatewayClientRoute : allows
  GatewayClient ||--o{ GatewayRequestLog : sends
  User ||--o{ GatewayClient : owns
```

## User
Schema/model file: `prisma/schema.prisma` (`model User`)
Primary service file: `src/services/auth/auth-service.ts`
Role: Admin login identity for the control plane. `requireCurrentAdmin()` in `src/services/auth/auth-service.ts` turns a signed cookie into an application actor with service scope.

## ServiceMembership
Schema/model file: `prisma/schema.prisma` (`model ServiceMembership`)
Primary service file: `src/lib/auth/access-scope.ts`
Role: Restricts non-admin users to specific `UpstreamService` records. `buildAdminAccessScope()` computes the allow-list that repositories reuse.

## UpstreamService
Schema/model file: `prisma/schema.prisma` (`model UpstreamService`)
Primary service file: `src/services/admin/upstream-service-service.ts`
Role: Parent entity for upstream nodes, routes, and memberships. `createService()` owns creation and `listServices()` shapes scoped reads.

## UpstreamNode
Schema/model file: `prisma/schema.prisma` (`model UpstreamNode`)
Primary service file: `src/services/gateway/gateway-execution-service.ts`
Role: Concrete upstream destination selected at runtime. `listActiveNodesForService()` in `src/repositories/upstream-service-repository.ts` feeds the load balancer.

## GatewayRoute
Schema/model file: `prisma/schema.prisma` (`model GatewayRoute`)
Primary service file: `src/services/admin/gateway-route-service.ts`
Role: Gateway-facing route definition including contract, cache policy, and circuit-breaker settings. `transitionRouteStatus()` enforces legal lifecycle moves.

## RateLimitPolicy
Schema/model file: `prisma/schema.prisma` (`model RateLimitPolicy`)
Primary service file: `src/services/gateway/rate-limit-service.ts`
Role: Per-route throttle definition. `enforceRateLimits()` evaluates both sliding-window and token-bucket policies.

## RateLimitCounter
Schema/model file: `prisma/schema.prisma` (`model RateLimitCounter`)
Primary service file: `src/services/gateway/rate-limit-service.ts`
Role: Mutable algorithm state. `upsertCounter()` in `src/repositories/rate-limit-counter-repository.ts` persists hot-path counters.

## GatewayClient
Schema/model file: `prisma/schema.prisma` (`model GatewayClient`)
Primary service file: `src/services/admin/gateway-client-service.ts`
Role: Machine-to-machine consumer identity. `issueGatewayClient()` generates the one-time API key and stores only its hash.

## GatewayClientRoute
Schema/model file: `prisma/schema.prisma` (`model GatewayClientRoute`)
Primary service file: `src/services/admin/gateway-client-service.ts`
Role: Route entitlement join table. `findGatewayClientForAuth()` in `src/repositories/gateway-client-repository.ts` checks it during gateway auth.

## CircuitBreakerState
Schema/model file: `prisma/schema.prisma` (`model CircuitBreakerState`)
Primary service file: `src/services/gateway/circuit-breaker-service.ts`
Role: Persistent resilience state. `recordCircuitFailure()` and `recordCircuitSuccess()` mutate it after upstream outcomes.

## GatewayRequestLog
Schema/model file: `prisma/schema.prisma` (`model GatewayRequestLog`)
Primary service file: `src/services/gateway/gateway-execution-service.ts`
Role: Append-only operational log. `logGatewayOutcome()` writes a record for success, validation failure, auth failure, rate limiting, and upstream errors.
Correction: some rejection paths are **not** logged. These throw before any `logGatewayOutcome()` call: route not found (`gateway-execution-service.ts:92-94`), invalid JSON body (`gateway-execution-service.ts:156-161`), missing breaker row (`gateway-execution-service.ts:226-228`), no active nodes (`gateway-execution-service.ts:265-267`), and node-selection failure (`gateway-execution-service.ts:271-273`). Metrics built from this table undercount those failures.

## Field-level notes (verified against `prisma/schema.prisma`)

### GatewayRoute (`schema.prisma:123-148`)
- `routeKey` is globally `@unique` (line 127), but the gateway looks routes up by `routeKey` **and** `method` (`gateway-route-repository.ts:133-141`). Since a key is unique, each key can serve only one HTTP method. A request with any other method gets "Gateway route not found".
- `status` defaults to `DRAFT` (line 130). Only `ACTIVE` and `DEGRADED` routes are served (`gateway-route-repository.ts:138-140`). `DEGRADED` is set only through `transitionRouteStatus()` or the seed. The breaker never sets it.
- `requestSchema` is untyped `Json` (line 133). It is re-parsed with Zod on every gateway request (`gateway-contract.ts:49`). A row written outside the admin API with a malformed contract makes `routeContractSchema.parse` throw a `ZodError` on every call. Because of the route-handler bug (see `README.md`, "Verified gaps", item 1), that error surfaces as a 500.
- `cacheMethods` is `String[]` (line 135). The admin schema restricts it to HTTP verbs and defaults it to `["GET"]` (`admin-route-schemas.ts:25`).
- `circuitFailureThreshold` and `circuitRecoveryWindowSec` default to 5 and 30 (lines 136-137). Zod bounds them to 1-20 and 5-600 (`admin-route-schemas.ts:26-27`).

### RateLimitPolicy (`schema.prisma:150-166`)
- `algorithm` selects `evaluateSlidingWindow()` or `evaluateTokenBucket()` (`rate-limit-service.ts:125-128`).
- For token buckets, `refillRatePerSec` and `burstCapacity` are nullable. If they are null, the code falls back to `maxRequests / windowSeconds` and `maxRequests` (`rate-limit-service.ts:74-75`).
- Sliding windows ignore both fields.

### RateLimitCounter (`schema.prisma:168-183`)
One row per `(policyId, subjectKey)` (line 182). The two algorithms use disjoint columns:

| Column | Sliding window | Token bucket |
| --- | --- | --- |
| `currentWindowStart`, `currentCount` | read and written (`rate-limit-service.ts:32-56`) | copied through unchanged (`rate-limit-service.ts:86-87`) |
| `previousWindowStart`, `previousCount` | read and written (`rate-limit-service.ts:39-58`) | copied through (`rate-limit-service.ts:88-89`) |
| `tokenCount`, `lastRefillAt` | copied through (`rate-limit-service.ts:59-60`) | read and written (`rate-limit-service.ts:76-91`) |

`subjectKey` is either the client id or the end-user header value (`rate-limit-service.ts:101-111`). Counters are keyed by policy too, so a `CLIENT` policy and an `END_USER` policy never share a row. Within one `END_USER` policy, however, end users of different clients share a counter if they send the same `x-end-user-id`, because the client id is not part of the key (`rate-limit-service.ts:106-108`).

### CircuitBreakerState (`schema.prisma:213-224`)
- One per route (`routeId @unique`, line 215). It is created with the route (`gateway-route-repository.ts:111-113`). If it is missing at request time, the gateway throws 500 (`gateway-execution-service.ts:226-228`).
- `failureCount` counts consecutive failures. Any upstream status below 500 resets it to 0 (`circuit-breaker-service.ts:37-49`). A 4xx upstream response therefore counts as success.
- `halfOpenProbeUsed` gates the single probe in `HALF_OPEN` (`circuit-breaker-service.ts:32-34`). It has no timestamp. See `README.md`, "Verified gaps", item 4, for how it can stick at `true`.

### UpstreamNode (`schema.prisma:106-121`)
- `weight` (line 111) only orders the node list (`upstream-service-repository.ts:117`). Selection is plain round-robin.
- `timeoutMs` (line 113) becomes the `AbortController` deadline (`upstream-proxy-service.ts:21`, `gateway-execution-service.ts:314`). Note that `clearTimeout` runs in a `finally` after `response.text()` (`upstream-proxy-service.ts:32-40`), so the deadline covers the body read too.
- `consecutiveFailures` and `lastFailureAt` (lines 114-115) are never written anywhere in `src/`. Node-level health is not tracked. The breaker is per route, not per node.

### UpstreamService (`schema.prisma:91-104`)
- `healthStatus` (line 97) is displayed in lists, but no runtime path updates it. `updateServiceHealth()` has no caller.
- `loadBalancingStrategy` (line 98) defaults to `"ROUND_ROBIN"` and is never read. Round-robin is hard-coded.

### GatewayClient (`schema.prisma:185-200`)
- `ownerUserId` has `onDelete: Restrict` (line 195). A user who owns clients cannot be deleted until those clients are reassigned or removed.
- `apiKeyHash` stores `salt:derivedKey` from `hashPassword()` (`password.ts:6-10`). The plaintext key `gway_<48 hex chars>` is generated once (`gateway-client-service.ts:27-29`) and returned once (`gateway-client-service.ts:72-75`).

### Migrations
There is no `prisma/migrations/` directory in the repo. `npm run prisma:migrate` (`package.json:13`) runs `prisma migrate dev`, which creates the first migration locally from `schema.prisma`.

## Exercises

- **Goal:** Predict which counter columns change for each policy type. **Check:** Using the table above, write down the row state after three calls to the seeded `end-user-burst` token-bucket policy (`prisma/seed.ts:131-139`) at the same instant. Expected: `tokenCount` goes 10 → 9 → 8 → 7, `lastRefillAt` equals that instant, and `currentCount` stays 0.
- **Goal:** Find every unused schema field. **Check:** Search `src/` for `consecutiveFailures`, `loadBalancingStrategy`, and `updateServiceHealth(`. The first two have no matches in `src/` (they appear only in `prisma/schema.prisma`). The third matches only its own definition.

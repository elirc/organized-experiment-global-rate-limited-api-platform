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

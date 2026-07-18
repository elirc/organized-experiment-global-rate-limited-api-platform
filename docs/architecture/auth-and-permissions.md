# Auth And Permissions

Admin session auth starts in `src/app/api/auth/login/route.ts`, where `loginSchema.parse()` validates credentials before `loginAdmin()` in `src/services/auth/auth-service.ts` verifies the password hash and writes the signed cookie via `createSessionCookie()` in `src/lib/auth/session.ts`. Session verification happens later in `getSession()` inside `src/lib/auth/session.ts`, and `requireCurrentAdmin()` in `src/services/auth/auth-service.ts` turns that cookie into an actor object with `userId`, `role`, and `accessibleServiceIds`.

Route-level admin authorization is centralized in `src/lib/middleware/with-admin-access.ts`. `withAdminAccess()` calls `requireCurrentAdmin()`, checks `roleHasCapability()` from `src/lib/auth/permissions.ts`, and rejects before the handler runs if the actor lacks the requested capability. Example: `src/app/api/admin/services/route.ts` uses `withAdminAccess("services:write", ...)`, so an `ANALYST` is rejected in the middleware before `createService()` can run.

Service-scope authorization is explicit and separate from role checks. `buildAdminAccessScope()` in `src/lib/auth/access-scope.ts` resolves `ServiceMembership` rows through `listServiceIdsForUser()` in `src/repositories/service-membership-repository.ts`. Repositories then reuse that scope. `listAccessibleServices()` in `src/repositories/upstream-service-repository.ts` adds a `where.id.in` filter for restricted users, and `listAccessibleRoutes()` in `src/repositories/gateway-route-repository.ts` filters by `serviceId`. This keeps “can this role do X?” separate from “which service records may this actor touch?”

Gateway client auth is intentionally separate from admin auth. `executeGatewayRequest()` in `src/services/gateway/gateway-execution-service.ts` reads `x-client-key` and `x-api-key`, looks up the entitled client through `findGatewayClientForAuth()` in `src/repositories/gateway-client-repository.ts`, and verifies the hashed key with `verifyPassword()` from `src/lib/auth/password.ts`. Route scopes are enforced in the same service by checking that the client’s `allowedScopes` overlap with the route’s `allowedScopes`.

Multi-tenancy is not first-class in this codebase. The realistic boundary here is service ownership rather than tenant isolation. To add tenants later, you would:

- Add `tenantId` to tenant-owned models in `prisma/schema.prisma`, especially `UpstreamService`, `GatewayRoute`, `GatewayClient`, and `GatewayRequestLog`.
- Extend `AdminActor` in `src/services/auth/auth-service.ts` and `AdminAccessScope` in `src/lib/auth/access-scope.ts` with tenant context.
- Update repository filters such as `listAccessibleServices()` in `src/repositories/upstream-service-repository.ts` and `listAccessibleRoutes()` in `src/repositories/gateway-route-repository.ts` to scope every query by both `tenantId` and service membership.
- Revisit gateway auth in `src/services/gateway/gateway-execution-service.ts` so client lookup and rate-limit counters carry tenant-aware keys.

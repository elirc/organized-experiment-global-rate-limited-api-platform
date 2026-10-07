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

## Admin session details as implemented

- **Cookie format.** `encode()` (`src/lib/auth/session.ts:30-35`) base64url-encodes `{ userId, role, expiresAt }` and appends an HMAC-SHA256 signature keyed by `env.SESSION_SECRET`. `decode()` (`session.ts:37-62`) compares signatures with `timingSafeEqual` after a length check, then rejects expired payloads at line 57.
- **Lifetime.** `SESSION_TTL_MS` is 8 hours (`session.ts:18`). The cookie is `httpOnly`, `sameSite: "lax"`, and `secure` only when `NODE_ENV === "production"` (`session.ts:72-78`).
- **The role in the cookie is not trusted for authorization.** `requireCurrentAdmin()` reloads the user by id (`src/services/auth/auth-service.ts:55`) and rebuilds scope from that row's role (`auth-service.ts:61`). A role change or membership removal therefore takes effect on the next request. Deleting the user produces a 401 at `auth-service.ts:57-59`.
- **No server-side revocation.** Logout only deletes the cookie (`session.ts:81-84`). A copied cookie value stays valid until `expiresAt` as long as the user row exists. The comment at `session.ts:96-97` acknowledges this.
- **The secret has a development default.** `SESSION_SECRET` falls back to a hard-coded 36-character string (`src/lib/env.ts:5`). A deployment that forgets to set it boots normally and signs cookies with a value published in this repo. `DATABASE_URL` has a default as well (`env.ts:4`).
- **Malformed signed payloads.** `JSON.parse` at `session.ts:55` runs only after the signature has verified, so it cannot be reached with attacker-controlled data unless the attacker has the secret.

## Capability matrix (verified against `src/lib/auth/permissions.ts:13-32`)

| Capability | PLATFORM_ADMIN | OPERATIONS_ENGINEER | ANALYST |
| --- | --- | --- | --- |
| services:read / routes:read / clients:read / metrics:read | yes | yes | yes |
| services:write / routes:write | yes | yes | no |
| clients:write | yes | no | no |

Capabilities are checked twice on write paths. `withAdminAccess()` checks first (`with-admin-access.ts:26-28`), and then the service checks again: `createService()` at `upstream-service-service.ts:51-53`, `createRoute()` at `gateway-route-service.ts:56-58`, `transitionRouteStatus()` at `gateway-route-service.ts:80-82`, and `issueGatewayClient()` at `gateway-client-service.ts:45-47`. The second check is defence in depth for callers that skip the wrapper, such as server-rendered pages.

## Service-scope isolation: where it holds and where it does not

Holds:
- Lists and lookups filter by `accessibleServiceIds`: `scopedServiceWhere()` (`upstream-service-repository.ts:20-30`), `scopedRouteWhere()` (`gateway-route-repository.ts:19-29`), `scopedClientWhere()` (`gateway-client-repository.ts:17-33`), and the dashboard and metrics filters (`gateway-metrics-repository.ts:42-73`, `134-142`).
- Route creation verifies that the target service is in scope (`gateway-route-service.ts:60-64`). Status transitions load the route through the scoped finder (`gateway-route-service.ts:84`). Client issuance checks every requested route id against scope (`gateway-client-service.ts:55-61`).

Does not hold:
- **User directory.** `src/app/clients/page.tsx:11` calls `listUsers()` (`src/repositories/user-repository.ts:31-41`) for every logged-in role, including ANALYST, with no scope. The page passes only `id` and `name` to the form, but the server query selects email and role too.
- **Client route counts.** `listAccessibleClients()` returns a client if *any* of its routes is in scope (`gateway-client-repository.ts:22-31`). The `routeCount` it shows counts all routes, including out-of-scope ones (`gateway-client-repository.ts:44-48`, `59`).
- **Unused helper.** `scopeCanAccessService()` (`src/lib/auth/access-scope.ts:41-43`) is exported but never called. Scope is enforced only through repository filters.

## Gateway client auth: details and findings

1. **Credential lookup.** `findGatewayClientForAuth()` (`gateway-client-repository.ts:93-105`) requires `status: "ACTIVE"` and a `GatewayClientRoute` row for the route. `SUSPENDED` and `REVOKED` clients get the same 401 as an unknown key (`gateway-execution-service.ts:119-133`).
2. **Key verification cost.** API keys are verified with `scryptSync` (`src/lib/auth/password.ts:19`) on every gateway request. This is synchronous CPU work on the event loop, done before rate limiting. A flood of requests with a valid `x-client-key` and a wrong `x-api-key` costs a scrypt derivation each, and the limiter never sees them. Failed auth is logged (`gateway-execution-service.ts:120-130`) but not throttled.
3. **Scope overlap.** `route.allowedScopes.some(scope => client.allowedScopes.includes(scope))` (`gateway-execution-service.ts:135`) requires one shared scope, not all. With an empty `route.allowedScopes`, `some()` returns false and every client gets 403. The admin schema blocks that case with `.min(1)` (`admin-route-schemas.ts:22`).
4. **`requiresAuth: false` routes bypass more than auth.** With no client, rate limiting is skipped (`gateway-execution-service.ts:188`, `if (client)`), and caching is disabled because the cache key requires a client (`gateway-execution-service.ts:276`). An unauthenticated route is therefore also an unthrottled route.
5. **Credentials are forwarded upstream.** `proxyToUpstream()` receives `request.headers` unchanged (`gateway-execution-service.ts:312`) and passes them straight to `fetch` (`upstream-proxy-service.ts:26`). The upstream service sees the caller's `x-api-key`, `x-client-key`, and any `cookie` header. If an admin calls a gateway route from the same browser, that includes the `gateway_admin_session` cookie.
6. **`END_USER` identity is caller-asserted.** The end-user subject key is the raw `x-end-user-id` header (`rate-limit-service.ts:106-108`). A client can rotate that header to get a fresh bucket per request. Requests without the header share one `anonymous:<clientId>` bucket (`rate-limit-service.ts:107`).
7. **Errors reach callers as 500s.** See `docs/architecture/README.md`, "Verified gaps", item 1. Because of the missing `await` in `src/app/api/gateway/[routeKey]/route.ts:11`, a gateway caller cannot tell a 401 from a 403 from a 404 by status code.

## Exercises

- **Goal:** Show that the cookie role is not trusted. **Check:** In `requireCurrentAdmin()`, find the line where `role` comes from the database row and not from `session.role` (`auth-service.ts:61` and `67`).
- **Goal:** Show that an ANALYST can read the full user list. **Check:** Follow `src/app/clients/page.tsx:10-11` and confirm that no capability or scope check sits between `requirePageAdmin()` and `listUsers()`.
- **Goal:** Close the credential-forwarding hole. **Check:** Write down which headers you would strip before `upstream-proxy-service.ts:24-30`. At minimum: `x-api-key`, `x-client-key`, `cookie`, `host`. Say where the strip belongs: in the proxy (`upstream-proxy-service.ts`) or in the orchestrator (`gateway-execution-service.ts:312`).
- **Goal:** Make missing configuration fail fast. **Check:** Rewrite `env.ts:5` so that `SESSION_SECRET` has no default when `NODE_ENV === "production"`, and describe what the process does at boot with the variable unset.

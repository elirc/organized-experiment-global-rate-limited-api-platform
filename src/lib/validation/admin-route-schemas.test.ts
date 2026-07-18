import { describe, expect, it } from "vitest";

import { createRouteSchema } from "@/lib/validation/admin-route-schemas";

describe("createRouteSchema", () => {
  it("rejects malformed route definitions at the validation boundary", () => {
    // Why this test exists:
    // Bad config should fail before it reaches the service layer, otherwise broken route keys or empty policy sets become runtime outages.
    const result = createRouteSchema.safeParse({
      serviceId: "not-a-cuid",
      name: "x",
      routeKey: "Bad Key",
      pathTemplate: "invoices",
      method: "GET",
      requiresAuth: true,
      allowedScopes: [],
      requestSchema: { body: [], query: [], headers: [] },
      cacheTtlSeconds: null,
      cacheMethods: ["GET"],
      circuitFailureThreshold: 0,
      circuitRecoveryWindowSec: 2,
      policies: []
    });

    expect(result.success).toBe(false);
  });
});

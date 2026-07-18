import { describe, expect, it, vi } from "vitest";

import { withAdminAccess } from "@/lib/middleware/with-admin-access";

const requireCurrentAdmin = vi.fn();

vi.mock("@/services/auth/auth-service", () => ({
  requireCurrentAdmin
}));

describe("withAdminAccess", () => {
  it("rejects a role without the required capability", async () => {
    // Why this test exists:
    // A missing capability gate here would let read-only analysts mutate platform config through any route that forgot its own check.
    requireCurrentAdmin.mockResolvedValue({
      userId: "user_1",
      role: "ANALYST",
      email: "analyst@pulsegate.dev",
      name: "Analyst",
      accessibleServiceIds: ["svc_1"]
    });

    const handler = withAdminAccess("services:write", async () => {
      throw new Error("handler should not run");
    });

    const response = await handler({} as never);
    const payload = await response.json();

    expect(response.status).toBe(403);
    expect(payload.error.message).toContain("cannot perform services:write");
  });
});

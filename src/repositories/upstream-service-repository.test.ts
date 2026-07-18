import { describe, expect, it, vi } from "vitest";

import { listAccessibleServices } from "@/repositories/upstream-service-repository";

const findMany = vi.fn().mockResolvedValue([]);

vi.mock("@/lib/prisma", () => ({
  prisma: {
    upstreamService: {
      findMany
    }
  }
}));

describe("listAccessibleServices", () => {
  it("applies service-scope filters for restricted users", async () => {
    // Why this test exists:
    // The UI may only show allowed services, but the real leak happens if the repository query forgets the scope and returns another team's data.
    await listAccessibleServices({
      userId: "user_2",
      role: "ANALYST",
      accessibleServiceIds: ["svc_billing"]
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: {
            in: ["svc_billing"]
          }
        }
      })
    );
  });
});

import { describe, expect, it } from "vitest";
import { buildDemoCompanySeed } from "@/lib/demoWorkspace";

describe("buildDemoCompanySeed", () => {
  it("assigns the expected company-scoped role for each demo account", () => {
    const cases = [
      { email: "societe.demo@vtcmanager.demo", expected: "company" },
      { email: "proprietaire.demo@vtcmanager.demo", expected: "owner" },
      { email: "manager.demo@vtcmanager.demo", expected: "manager" },
      { email: "superviseur.demo@vtcmanager.demo", expected: "supervisor" },
      { email: "comptable.demo@vtcmanager.demo", expected: "accountant" },
      { email: "conducteur.demo@vtcmanager.demo", expected: "driver" },
    ] as const;

    for (const c of cases) {
      const seed = buildDemoCompanySeed("user-uuid-123", c.email);
      expect(seed).not.toBeNull();
      expect(seed?.role).toBe(c.expected);
      expect(seed?.company.plan_code).toBe("flotte");
      const matched = seed?.members.find((m) => m.invited_email === c.email);
      expect(matched?.user_id).toBe("user-uuid-123");
      expect(matched?.role).toBe(c.expected);
    }
  });

  it("never grants demo workspace elevation to admin or unknown emails", () => {
    expect(buildDemoCompanySeed("u1", "admin.demo@vtcmanager.demo")).toBeNull();
    expect(buildDemoCompanySeed("u2", "someone@example.com")).toBeNull();
    expect(buildDemoCompanySeed("u3", null)).toBeNull();
  });
});

import { describe, it, expect } from "vitest";
import { computeBalances, computeSettlement } from "@/lib/balances";
import { DEMO, demoLedger, isDemoEmail } from "@/lib/demo";

describe("demo fixture", () => {
  it("has valid weights for each split mode", () => {
    for (const e of DEMO.expenses) {
      const sum = Object.values(e.weights).reduce((a, b) => a + b, 0);
      if (e.splitMode === "EXACT") expect(sum).toBe(e.amount);
      if (e.splitMode === "PERCENT") expect(sum).toBe(10_000);
    }
  });

  it("shows every split mode and a foreign currency", () => {
    expect(new Set(DEMO.expenses.map((e) => e.splitMode)).size).toBe(4);
    expect(DEMO.expenses.some((e) => e.currency !== "RON")).toBe(true);
  });

  it("balances to zero and leaves something to settle", () => {
    const { members, expenses, payments } = demoLedger();
    const balances = computeBalances(members, expenses, payments);
    expect(balances.reduce((s, b) => s + b.net, 0)).toBe(0);
    expect(computeSettlement(balances).length).toBeGreaterThan(0);
  });
});

describe("isDemoEmail", () => {
  it("matches only the reserved demo domain", () => {
    expect(isDemoEmail("x@demo.invalid")).toBe(true);
    expect(isDemoEmail("x@demo.invalid.com")).toBe(false);
    expect(isDemoEmail("ana@example.com")).toBe(false);
  });
});

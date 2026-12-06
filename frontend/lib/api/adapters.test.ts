import { describe, expect, it } from "vitest";
import { limitTitle, scopeLabel, sum, topNWithOther } from "./adapters";

describe("adapters", () => {
  it("labels scopes and limits", () => {
    expect(scopeLabel("position:AAPL")).toBe("AAPL");
    expect(scopeLabel("portfolio")).toBe("Portfolio");
    expect(
      limitTitle({
        limit_id: "sector_max_gross",
        scope: "sector:Energy",
        value: 1,
        limit: 1,
        utilization: 1,
        status: "ok",
      }),
    ).toBe("Sector gross · Energy");
  });
  it("topNWithOther keeps totals", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      key: `T${i}`,
      sector: null,
      weight: 0.01,
      mctr: 0.1,
      ctr: 0.005,
      pctr: 0.05,
    }));
    const out = topNWithOther(rows, 15, (rest) => ({
      ...rest[0],
      key: `Other (${rest.length})`,
      pctr: sum(rest, (r) => r.pctr),
    }));
    expect(out).toHaveLength(16);
    expect(out.at(-1)!.key).toBe("Other (5)");
    expect(out.reduce((s, r) => s + r.pctr, 0)).toBeCloseTo(1, 12);
  });
});

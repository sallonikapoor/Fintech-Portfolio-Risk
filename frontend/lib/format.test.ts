import { describe, expect, it } from "vitest";
import { count, date, money, pct, price, ratio, signedPct } from "./format";

describe("format", () => {
  it("money scales to B/M/K", () => {
    expect(money(1.234e9)).toBe("$1.23B");
    expect(money(45.6e6)).toBe("$45.6M");
    expect(money(-6_940_029)).toBe("-$6.9M");
    expect(money(12_345)).toBe("$12.3K");
    expect(money(950)).toBe("$950");
  });
  it("pct treats inputs as decimals", () => {
    expect(pct(0.123)).toBe("12.3%");
    expect(pct(1.66, 0)).toBe("166%");
    expect(pct(-0.0644, 2)).toBe("-6.44%");
    expect(signedPct(0.0123)).toBe("+1.2%");
    expect(signedPct(-0.0123)).toBe("-1.2%");
  });
  it("ratio, count, price", () => {
    expect(ratio(0.15927)).toBe("0.16");
    expect(count(1234567.8)).toBe("1,234,568");
    expect(price(271.5)).toBe("$271.50");
  });
  it("missing values render as a dash, never zero", () => {
    for (const f of [money, pct, signedPct, ratio, count, price]) {
      expect(f(null)).toBe("—");
      expect(f(undefined)).toBe("—");
      expect(f(Number.NaN)).toBe("—");
    }
    expect(date(null)).toBe("—");
  });
  it("date has no timezone shift", () => {
    expect(date("2026-12-04")).toBe("Dec 4, 2026");
  });
});

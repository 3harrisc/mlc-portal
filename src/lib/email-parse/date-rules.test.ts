import { describe, it, expect } from "vitest";
import { dateRule, nearestYear } from "./date-rules";

describe("nearestYear", () => {
  it("puts January in next year when read in late December", () => {
    expect(nearestYear(1, "2026-12-29")).toBe(2027);
    expect(nearestYear(12, "2026-12-29")).toBe(2026);
  });

  it("leaves December in last year when read in early January", () => {
    expect(nearestYear(12, "2027-01-04")).toBe(2026);
    expect(nearestYear(1, "2027-01-04")).toBe(2027);
  });

  it("stays in the current year mid-year", () => {
    for (let month = 1; month <= 12; month++) {
      expect(nearestYear(month, "2027-07-01")).toBe(2027);
    }
  });

  it("gets every month within two months of today right, all year round", () => {
    for (let day = 0; day < 730; day++) {
      const today = new Date(Date.UTC(2026, 0, 1 + day));
      for (const offset of [-60, -30, -1, 0, 1, 30, 60]) {
        const meant = new Date(today.getTime() + offset * 86_400_000);
        expect(nearestYear(meant.getUTCMonth() + 1, today.toISOString().slice(0, 10))).toBe(
          meant.getUTCFullYear(),
        );
      }
    }
  });
});

describe("dateRule", () => {
  it("tells the model today's date and the year for each month", () => {
    const rule = dateRule("2026-12-29");
    expect(rule).toContain("today is 2026-12-29");
    expect(rule).toContain("January 2027");
    expect(rule).toContain("December 2026");
    expect(rule).toContain('If no date found, use "2026-12-29"');
  });
});

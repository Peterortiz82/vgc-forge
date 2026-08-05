import { describe, expect, it } from "vitest";

import { formatCount, formatDate } from "@/lib/format";

/**
 * These exist because `toLocaleDateString()` and `Number#toLocaleString()` depend
 * on the runtime's locale and time zone. A server component rendering one string
 * and the browser rehydrating another makes React discard the whole subtree — a
 * real hydration failure this app hit on the saved-team page.
 */

describe("formatDate", () => {
  it("is stable regardless of the host time zone", () => {
    expect(formatDate("2026-07-04T23:30:00.000Z")).toBe("4 Jul 2026");
    expect(formatDate(new Date("2026-01-01T00:00:00.000Z"))).toBe("1 Jan 2026");
    expect(formatDate("2026-12-31T12:00:00.000Z")).toBe("31 Dec 2026");
  });

  it("says so rather than rendering an invalid date", () => {
    expect(formatDate("not a date")).toBe("unknown date");
  });
});

describe("formatCount", () => {
  it("groups thousands the same way everywhere", () => {
    expect(formatCount(200850)).toBe("200,850");
    expect(formatCount(1000)).toBe("1,000");
    expect(formatCount(999)).toBe("999");
    expect(formatCount(1234567)).toBe("1,234,567");
  });

  it("handles zero, negatives and fractions", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(-4200)).toBe("-4,200");
    expect(formatCount(1499.6)).toBe("1,500");
  });

  it("does not crash on a non-finite value", () => {
    expect(formatCount(Number.NaN)).toBe("0");
    expect(formatCount(Number.POSITIVE_INFINITY)).toBe("0");
  });
});

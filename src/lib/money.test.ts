import { describe, expect, it } from "vitest";
import {
  compareAmounts,
  formatPercent,
  formatPeso,
  formatPesoCompact,
  lineTotal,
  parseAmount,
  saleTotals,
  toCentavos,
} from "./money";

describe("line totals", () => {
  it("multiplies without floating point drift", () => {
    expect(lineTotal(3, 0.1)).toBe(0.3);
    expect(lineTotal(3, 19.99)).toBe(59.97);
    expect(lineTotal(7, 110)).toBe(770);
  });

  it("rounds half up to the centavo, like the database", () => {
    expect(lineTotal(1.5, 33.33)).toBe(50); // 49.995
    expect(lineTotal(0.25, 0.1)).toBe(0.03); // 0.025
    expect(lineTotal(2.5, 99.99)).toBe(249.98); // 249.975
  });

  it("treats junk as zero", () => {
    expect(lineTotal(Number.NaN, 100)).toBe(0);
    expect(toCentavos("abc")).toBe(0);
    expect(toCentavos("1,250.50")).toBe(125050);
  });
});

describe("sale totals", () => {
  const lines = [
    { quantity: 2, unit_price: 420 },
    { quantity: 1, unit_price: 160 },
    { quantity: 3, unit_price: 110 },
  ];

  it("sums lines with no discount", () => {
    expect(saleTotals(lines, "none", 0)).toEqual({ subtotal: 1330, discountAmount: 0, total: 1330 });
  });

  it("applies a percentage discount to the subtotal", () => {
    expect(saleTotals(lines, "percent", 10)).toEqual({ subtotal: 1330, discountAmount: 133, total: 1197 });
    expect(saleTotals([{ quantity: 1, unit_price: 333.33 }], "percent", 12.5)).toEqual({
      subtotal: 333.33,
      discountAmount: 41.67, // 41.66625
      total: 291.66,
    });
  });

  it("applies a fixed discount, never below zero", () => {
    expect(saleTotals(lines, "amount", 130)).toEqual({ subtotal: 1330, discountAmount: 130, total: 1200 });
    expect(saleTotals(lines, "amount", 5000)).toEqual({ subtotal: 1330, discountAmount: 1330, total: 0 });
  });

  it("clamps a percentage to 0–100", () => {
    expect(saleTotals(lines, "percent", 150).total).toBe(0);
    expect(saleTotals(lines, "percent", -5).total).toBe(1330);
  });

  it("returns zeros for an empty sale", () => {
    expect(saleTotals([], "percent", 10)).toEqual({ subtotal: 0, discountAmount: 0, total: 0 });
  });
});

describe("formatting", () => {
  it("formats pesos", () => {
    expect(formatPeso(1234.5)).toBe("₱1,234.50");
    expect(formatPeso(0)).toBe("₱0.00");
    expect(formatPeso(1234.5, { whole: true })).toBe("₱1,235");
  });

  it("shows a dash, not zero, when there is no value", () => {
    expect(formatPeso(null)).toBe("—");
    expect(formatPeso(undefined)).toBe("—");
    expect(formatPeso("")).toBe("—");
  });

  it("compacts large amounts", () => {
    expect(formatPesoCompact(950)).toBe("₱950");
    expect(formatPesoCompact(12_900)).toBe("₱12.9K");
    expect(formatPesoCompact(4_200_000)).toBe("₱4.2M");
    expect(formatPesoCompact(185_000)).toBe("₱185K");
  });

  it("parses typed amounts", () => {
    expect(parseAmount("1,250.50")).toBe(1250.5);
    expect(parseAmount("₱ 300")).toBe(300);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("12abc")).toBeNull();
  });
});

describe("period comparison", () => {
  it("reports a percentage change", () => {
    const up = compareAmounts(1200, 1000);
    expect(up.direction).toBe("up");
    expect(formatPercent(up.ratio)).toBe("20.0%");

    const down = compareAmounts(750, 1000);
    expect(down.direction).toBe("down");
    expect(formatPercent(down.ratio)).toBe("−25.0%");
  });

  it("has no percentage when the earlier period was zero", () => {
    expect(compareAmounts(500, 0)).toEqual({ ratio: null, direction: "up", fromZero: true });
    expect(compareAmounts(0, 0)).toEqual({ ratio: 0, direction: "flat", fromZero: false });
  });

  it("has nothing to compare when there is no earlier period", () => {
    expect(compareAmounts(500, null).direction).toBe("none");
  });
});

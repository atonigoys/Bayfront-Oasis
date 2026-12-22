import { describe, expect, it } from "vitest";
import { type FormState, type LineDraft, parseQuantity, validate } from "./form";

const today = "2026-12-21";

function line(overrides: Partial<LineDraft> = {}): LineDraft {
  return {
    key: crypto.randomUUID(),
    id: null,
    product_id: null,
    package_id: null,
    description: "Grilled fish",
    quantity: "2",
    unit_price: "350.00",
    hint: null,
    ...overrides,
  };
}

function state(overrides: Partial<FormState> = {}): FormState {
  return {
    customer: null,
    category: "restaurant",
    saleDate: today,
    lines: [line()],
    discountType: "none",
    discountValue: "",
    notes: "",
    ...overrides,
  };
}

describe("parseQuantity", () => {
  it("accepts positive numbers with up to two decimals", () => {
    expect(parseQuantity("3")).toBe(3);
    expect(parseQuantity("1.5")).toBe(1.5);
    expect(parseQuantity(".25")).toBe(0.25);
    expect(parseQuantity("1,000")).toBe(1000);
  });
  it("rejects zero, negatives, three decimals and text", () => {
    for (const bad of ["0", "-1", "1.234", "two", ""]) expect(parseQuantity(bad)).toBeNull();
  });
});

describe("validate", () => {
  it("builds the save input for a valid form", () => {
    const result = validate(state({ discountType: "percent", discountValue: "10" }), null, today);
    expect(result.valid).toBe(true);
    expect(result.input?.items).toEqual([
      { id: null, product_id: null, package_id: null, description: "Grilled fish", quantity: 2, unit_price: 350 },
    ]);
    expect(result.input?.discountValue).toBe(10);
  });

  it("requires at least one line and rejects future dates", () => {
    const result = validate(state({ lines: [], saleDate: "2026-12-22" }), null, today);
    expect(result.valid).toBe(false);
    expect(result.errors.lines).toBeTruthy();
    expect(result.errors.saleDate).toBeTruthy();
  });

  it("reports problems per line", () => {
    const bad = line({ description: " ", quantity: "0", unit_price: "" });
    const result = validate(state({ lines: [bad] }), null, today);
    expect(result.errors.line[bad.key]).toMatchObject({
      description: expect.any(String),
      quantity: expect.any(String),
      unit_price: expect.any(String),
    });
  });

  it("rejects a percentage above 100", () => {
    const result = validate(state({ discountType: "percent", discountValue: "120" }), null, today);
    expect(result.errors.discount).toBeTruthy();
  });

  it("blocks an edit that would drop the total below what was collected", () => {
    const sale = { id: "s1", amount_paid: 700 } as Parameters<typeof validate>[1];
    const result = validate(state({ lines: [line({ quantity: "1" })] }), sale, today);
    expect(result.valid).toBe(false);
    expect(result.errors.total).toMatch(/already collected/);
  });
});

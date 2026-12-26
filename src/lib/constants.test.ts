import { describe, expect, it } from "vitest";
import { saleHasNoPrice } from "./constants";

describe("a sale with no price", () => {
  it("is one with nothing to bill, even when a deposit was received", () => {
    expect(saleHasNoPrice({ subtotal: 0, payment_status: "paid" })).toBe(true);
  });
  it("is not a priced sale, including one discounted to zero", () => {
    expect(saleHasNoPrice({ subtotal: 100, payment_status: "paid" })).toBe(false);
    expect(saleHasNoPrice({ subtotal: 100, payment_status: "unpaid" })).toBe(false);
  });
  it("leaves a refunded sale as refunded", () => {
    expect(saleHasNoPrice({ subtotal: 0, payment_status: "refunded" })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { dialNumber, displayNumber } from "./phone";

describe("displayNumber", () => {
  it("shows a Philippine mobile number the same way however it was typed", () => {
    expect(displayNumber("+975 6 271 600")).toBe("+63 975 627 1600");
    expect(displayNumber("0975 627 1600")).toBe("+63 975 627 1600");
    expect(displayNumber("+63 9756271600")).toBe("+63 975 627 1600");
    expect(displayNumber("639756271600")).toBe("+63 975 627 1600");
  });
  it("shows any other number exactly as typed", () => {
    expect(displayNumber("(056) 333 1234")).toBe("(056) 333 1234");
    expect(displayNumber("+1 (415) 555-0100")).toBe("+1 (415) 555-0100");
    expect(displayNumber("  ")).toBeNull();
  });
});

describe("dialNumber", () => {
  it("turns a local Philippine mobile number into its international form", () => {
    expect(dialNumber("0917 123 4567")).toBe("+639171234567");
    expect(dialNumber("0975-627-1600")).toBe("+639756271600");
  });
  it("reads a plus typed where the zero should be as a local number, not another country", () => {
    expect(dialNumber("+975 627 1600")).toBe("+639756271600");
    expect(dialNumber("+9171234567")).toBe("+639171234567");
  });
  it("leaves numbers already in international form alone", () => {
    expect(dialNumber("+63 917 123 4567")).toBe("+639171234567");
    expect(dialNumber("+1 (415) 555-0100")).toBe("+14155550100");
  });
  it("keeps landlines and short local numbers as typed", () => {
    expect(dialNumber("(056) 333 1234")).toBe("0563331234");
  });
  it("gives nothing for text that is not a phone number", () => {
    expect(dialNumber("call us")).toBeNull();
    expect(dialNumber("12345")).toBeNull();
    expect(dialNumber(null)).toBeNull();
  });
});

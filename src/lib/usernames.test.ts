import { describe, expect, it } from "vitest";
import { displayUsername, toSignInId, usernameProblem } from "./usernames";

describe("usernames", () => {
  it("accepts ordinary usernames in any case", () => {
    for (const name of ["admin", "Owner", " maria.santos ", "front-desk_2", "abc"]) {
      expect(usernameProblem(name)).toBeNull();
    }
  });

  it("rejects names that cannot be stored or are easily mistyped", () => {
    for (const name of ["", "ab", "a".repeat(31), "two words", "me@example.com", ".admin", "admin-", "a..b", "josé"]) {
      expect(usernameProblem(name)).not.toBeNull();
    }
  });

  it("round-trips a username, ignoring case and spaces", () => {
    expect(displayUsername(toSignInId(" Maria.Santos "))).toBe("maria.santos");
    expect(toSignInId("ADMIN")).toBe(toSignInId("admin"));
  });

  it("keeps older email sign-ins working", () => {
    expect(toSignInId(" Owner@Example.com ")).toBe("owner@example.com");
    expect(displayUsername("owner@example.com")).toBe("owner@example.com");
    expect(displayUsername(undefined)).toBe("");
  });
});

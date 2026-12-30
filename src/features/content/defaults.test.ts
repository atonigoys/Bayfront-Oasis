import { describe, expect, it } from "vitest";
import { defaultSiteContent, mergeContent } from "./defaults";

describe("mergeContent", () => {
  it("shows the current label where the stored one is an earlier built-in label", () => {
    const hero = mergeContent("home_hero", { secondary_label: "Reserve Your Experience" });
    expect(hero.secondary_label).toBe(defaultSiteContent.home_hero.secondary_label);
  });
  it("keeps a label the business wrote itself", () => {
    const hero = mergeContent("home_hero", { secondary_label: "Book your table" });
    expect(hero.secondary_label).toBe("Book your table");
  });
  it("fills fields that are not stored from the built-in text", () => {
    const dining = mergeContent("dining_intro", { heading: "Our kitchen" });
    expect(dining.heading).toBe("Our kitchen");
    expect(dining.body).toBe(defaultSiteContent.dining_intro.body);
  });
});

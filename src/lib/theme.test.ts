import { describe, expect, it } from "vitest";
import { isDashboardPath } from "./theme";

describe("isDashboardPath", () => {
  it("covers the dashboard", () => {
    for (const path of ["/admin", "/admin/", "/admin/sales/new", "/admin/settings"]) expect(isDashboardPath(path)).toBe(true);
  });
  it("leaves out sign-in, setup, the time clock and the website", () => {
    for (const path of ["/", "/reserve", "/time-clock", "/admin/login", "/admin/setup", "/administration"]) expect(isDashboardPath(path)).toBe(false);
  });
});

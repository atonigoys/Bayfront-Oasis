import { describe, expect, it } from "vitest";
import { mapLinks } from "./maps";

const place = "https://www.google.com/maps/place/Bayfront/@12.0081327,123.5295158,11z/data=!4m10!1m2!2m1!1ssan+francisco!3m6!1s0x33a709d35a552d79:0x76c4dfd3b94b50c5!8m2!3d11.9952423!4d123.9949542!16s";

describe("mapLinks", () => {
  it("uses the listing and its own position, not the map's centre", () => {
    const links = mapLinks(place, "Bayfront & Co")!;
    expect(links.embedUrl).toContain("!2d123.9949542!3d11.9952423");
    expect(links.embedUrl).toContain("!1s0x33a709d35a552d79%3A0x76c4dfd3b94b50c5!2sBayfront%20%26%20Co");
    expect(links.directionsUrl).toBe("https://www.google.com/maps/dir/?api=1&destination=11.9952423,123.9949542");
  });
  it("shows no map when the link gives no position or is not Google Maps", () => {
    for (const url of [null, "https://maps.app.goo.gl/abc", "https://www.google.com/maps", place.replace("www.google.com", "google.com.evil.test")]) {
      expect(mapLinks(url, "Bayfront")).toBeNull();
    }
  });
});

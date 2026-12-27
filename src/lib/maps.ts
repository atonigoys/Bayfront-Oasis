export interface MapLinks {
  /** Address of the map shown inside the page. */
  embedUrl: string;
  /** Opens Google Maps with directions to the venue. */
  directionsUrl: string;
}

function isGoogleMaps(url: string): boolean {
  try {
    const { hostname, pathname } = new URL(url);
    return /^((www|maps)\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(hostname) && (hostname.startsWith("maps.") || pathname.startsWith("/maps"));
  } catch {
    return false;
  }
}

/**
 * The map for the link saved in the dashboard. A full Google Maps place link names the
 * listing and its position, so the map shows the venue's own card. Other links (a short
 * share link, another service) give no position, and searching by address lands in the
 * wrong place, so they show no map; the page still links to them.
 */
export function mapLinks(mapUrl: string | null, name: string): MapLinks | null {
  if (!mapUrl || !isGoogleMaps(mapUrl)) return null;
  const id = /!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i.exec(mapUrl)?.[1];
  const position = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(mapUrl);
  if (!id || !position) return null;
  const [, lat, lng] = position;
  const pb =
    `!1m18!1m12!1m3!1d3000!2d${lng}!3d${lat}!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1` +
    `!3m3!1m2!1s${encodeURIComponent(id)}!2s${encodeURIComponent(name)}!5e0!3m2!1sen!2sph`;
  return {
    embedUrl: `https://www.google.com/maps/embed?pb=${pb}`,
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  };
}

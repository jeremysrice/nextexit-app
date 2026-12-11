// Loads real places near a point from OpenStreetMap data.
// First choice: Overpass at overpass.private.coffee (keyless, allows browser calls).
// Fallback: Photon at photon.komoot.io (keyless, allows browser calls).

// The same type names the server uses for saved stops.
export type PlaceKind =
  | "gas"
  | "fast_food"
  | "restaurant"
  | "restroom"
  | "rest_area"
  | "travel_center";

export type Place = {
  id: string;
  name: string;
  kind: PlaceKind;
  /** Street address, if OpenStreetMap has one. */
  address?: string;
  latitude: number;
  longitude: number;
  /** Straight-line distance from the search point, in km. */
  distanceKm: number;
};

export const KIND_LABELS: Record<PlaceKind, string> = {
  gas: "Gas",
  fast_food: "Fast food",
  restaurant: "Restaurant",
  restroom: "Restroom",
  rest_area: "Rest area",
  travel_center: "Travel center",
};

/** A fixed point on I-95 on the north side of Richmond, VA. */
export const NEXT_EXIT = {
  label: "I-95 near Richmond, VA",
  lat: 37.588,
  lon: -77.458,
};

const RADIUS_METERS = 5000;
const TIMEOUT_MS = 10_000;
const MAX_PLACES = 20;

const OVERPASS_URL = "https://overpass.private.coffee/api/interpreter";
const PHOTON_URL = "https://photon.komoot.io/reverse";

// OSM tag (key=value) for each kind of place.
const TAG_KINDS: Record<string, PlaceKind> = {
  "amenity=toilets": "restroom",
  "highway=rest_area": "rest_area",
  "highway=services": "travel_center",
  "amenity=fuel": "gas",
  "amenity=fast_food": "fast_food",
  "amenity=restaurant": "restaurant",
};

/** Fetch that gives up after TIMEOUT_MS. */
async function fetchWithTimeout(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("The request timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads a JSON body. Throws if the server sent an error page instead. */
async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) {
    throw new Error(`Server responded with HTTP ${response.status}.`);
  }
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Server sent something other than JSON.");
  }
}

function distanceKm(lat: number, lon: number) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat - NEXT_EXIT.lat);
  const dLon = toRad(lon - NEXT_EXIT.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(NEXT_EXIT.lat)) *
      Math.cos(toRad(lat)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function nearestFirst(places: Place[]) {
  return [...places]
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, MAX_PLACES);
}

function placeName(name: string | undefined, kind: PlaceKind) {
  return name?.trim() || `Unnamed ${KIND_LABELS[kind].toLowerCase()}`;
}

/** Joins the address parts OpenStreetMap has, e.g. "123 Main St, Richmond, VA 23227". */
function formatAddress(parts: {
  housenumber?: string;
  street?: string;
  city?: string;
  state?: string;
  postcode?: string;
}) {
  const street = [parts.housenumber, parts.street].filter(Boolean).join(" ");
  const stateZip = [parts.state, parts.postcode].filter(Boolean).join(" ");
  return [street, parts.city, stateZip].filter(Boolean).join(", ") || undefined;
}

type OverpassElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

async function fromOverpass(): Promise<Place[]> {
  const { lat, lon } = NEXT_EXIT;
  const around = `(around:${RADIUS_METERS},${lat},${lon})`;
  const query = `[out:json][timeout:8];
(
  nwr["amenity"~"^(toilets|fuel|fast_food|restaurant)$"]${around};
  nwr["highway"~"^(rest_area|services)$"]${around};
);
out center;`;

  // A form-encoded POST is a "simple" request, so browsers skip the CORS preflight.
  const response = await fetchWithTimeout(OVERPASS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `data=${encodeURIComponent(query)}`,
  });
  const json = (await readJson(response)) as {
    elements?: OverpassElement[];
    remark?: string;
  };
  // Overpass reports query errors (such as its own timeout) in "remark".
  if (!Array.isArray(json.elements) || json.remark?.includes("error")) {
    throw new Error(json.remark ?? "Unexpected Overpass response.");
  }

  const places: Place[] = [];
  for (const el of json.elements) {
    const tags = el.tags ?? {};
    const kind =
      TAG_KINDS[`amenity=${tags.amenity}`] ??
      TAG_KINDS[`highway=${tags.highway}`];
    const pLat = el.lat ?? el.center?.lat;
    const pLon = el.lon ?? el.center?.lon;
    if (!kind || pLat === undefined || pLon === undefined) continue;
    places.push({
      id: `osm-${el.type}-${el.id}`,
      name: placeName(tags.name, kind),
      kind,
      address: formatAddress({
        housenumber: tags["addr:housenumber"],
        street: tags["addr:street"],
        city: tags["addr:city"],
        state: tags["addr:state"],
        postcode: tags["addr:postcode"],
      }),
      latitude: pLat,
      longitude: pLon,
      distanceKm: distanceKm(pLat, pLon),
    });
  }
  return nearestFirst(places);
}

type PhotonFeature = {
  properties: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    city?: string;
    state?: string;
    postcode?: string;
  };
  geometry: { coordinates: [number, number] };
};

async function fromPhoton(): Promise<Place[]> {
  const params = new URLSearchParams({
    lat: String(NEXT_EXIT.lat),
    lon: String(NEXT_EXIT.lon),
    radius: String(RADIUS_METERS / 1000), // Photon takes km
    limit: "50",
    // Comma-separated categories match if any one is present.
    include: Object.keys(TAG_KINDS)
      .map((tag) => `osm.${tag.replace("=", ".")}`)
      .join(","),
  });
  const response = await fetchWithTimeout(`${PHOTON_URL}?${params}`);
  const json = (await readJson(response)) as { features?: PhotonFeature[] };
  if (!Array.isArray(json.features)) {
    throw new Error("Unexpected Photon response.");
  }

  const places: Place[] = [];
  for (const feature of json.features) {
    const p = feature.properties;
    const kind = TAG_KINDS[`${p.osm_key}=${p.osm_value}`];
    if (!kind) continue;
    const [pLon, pLat] = feature.geometry.coordinates;
    places.push({
      id: `osm-${p.osm_type}-${p.osm_id}`,
      name: placeName(p.name, kind),
      kind,
      address: formatAddress(p),
      latitude: pLat,
      longitude: pLon,
      distanceKm: distanceKm(pLat, pLon),
    });
  }
  return nearestFirst(places);
}

/** Nearest places to NEXT_EXIT. Tries Overpass, then Photon. */
export async function fetchNearbyPlaces(): Promise<Place[]> {
  try {
    return await fromOverpass();
  } catch (overpassError) {
    console.warn("Overpass failed, trying Photon", overpassError);
    return await fromPhoton();
  }
}

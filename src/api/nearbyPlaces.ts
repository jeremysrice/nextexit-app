// Loads real places near the user's location.
// First choice: this app's server (API_URL + /api/nearby), which looks places up with Geoapify.
// Fallback: Overpass at overpass.private.coffee (keyless, allows browser calls).

import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { API_URL } from "@/constants/api";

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
  /** Distance from the search point, in km, or null if the server didn't send one. */
  distanceKm: number | null;
  /** Highway exit number as text (e.g. "84B"), or null if there isn't one. */
  exit: string | null;
};

export const KIND_LABELS: Record<PlaceKind, string> = {
  gas: "Gas",
  fast_food: "Fast food",
  restaurant: "Restaurant",
  restroom: "Restroom",
  rest_area: "Rest area",
  travel_center: "Travel center",
};

/** Where to search from. */
export type SearchPoint = { lat: number; lon: number };

const TIMEOUT_MS = 10_000;
const MAX_PLACES = 20;
const METERS_PER_MILE = 1609.344;
// Ahead-only filter: how far you must move between two fixes before a direction counts.
const MIN_TRAVEL_KM = (0.1 * METERS_PER_MILE) / 1000;
// A stop closer than this (about 30 ft) is treated as "here", so it always stays in the list.
const HERE_KM = 0.01;

const OVERPASS_URL = "https://overpass.private.coffee/api/interpreter";

// Search distance, saved on this device (no login needed), the same way the login token is saved.
const DISTANCE_KEY = "distanceMiles";
export const MIN_DISTANCE_MILES = 1;
export const MAX_DISTANCE_MILES = 10;
export const DEFAULT_DISTANCE_MILES = 3;

/** A whole number of miles from 1 to 10. */
function clampDistance(miles: number) {
  return Math.min(MAX_DISTANCE_MILES, Math.max(MIN_DISTANCE_MILES, Math.round(miles)));
}

/** The saved search distance in miles, or 3 if none is saved (or it can't be read). */
export async function getDistanceMiles(): Promise<number> {
  try {
    const stored =
      Platform.OS === "web"
        ? localStorage.getItem(DISTANCE_KEY)
        : await SecureStore.getItemAsync(DISTANCE_KEY);
    const miles = Number(stored);
    return stored !== null && Number.isInteger(miles) &&
      miles >= MIN_DISTANCE_MILES && miles <= MAX_DISTANCE_MILES
      ? miles
      : DEFAULT_DISTANCE_MILES;
  } catch {
    return DEFAULT_DISTANCE_MILES;
  }
}

/** Saves the search distance as a whole number of miles from 1 to 10. */
export async function setDistanceMiles(miles: number): Promise<void> {
  const value = String(clampDistance(miles));
  if (Platform.OS === "web") {
    localStorage.setItem(DISTANCE_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(DISTANCE_KEY, value);
}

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

function distanceKm(from: SearchPoint, lat: number, lon: number) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat - from.lat);
  const dLon = toRad(lon - from.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) *
      Math.cos(toRad(lat)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function nearestFirst(places: Place[]) {
  return [...places]
    .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
    .slice(0, MAX_PLACES);
}

/** Compass direction in degrees (0 = north, 90 = east) from one spot to another. */
function bearingDegrees(from: SearchPoint, to: SearchPoint) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLon = toRad(to.lon - from.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The smaller angle between two compass directions, 0 to 180 degrees. */
function angleBetween(a: number, b: number) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Direction of travel from the previous GPS fix to the current one,
 * or null if you've moved less than 0.1 mile (no direction yet).
 */
export function travelDirection(previous: SearchPoint, current: SearchPoint): number | null {
  if (distanceKm(previous, current.lat, current.lon) < MIN_TRAVEL_KM) return null;
  return bearingDegrees(previous, current);
}

/**
 * Hides stops behind you: more than 90 degrees off your direction of travel,
 * measured from where you are now. Stops ahead and off to the side stay, in the same order.
 */
export function aheadOnly(places: Place[], current: SearchPoint, direction: number): Place[] {
  return places.filter((place) => {
    if (distanceKm(current, place.latitude, place.longitude) < HERE_KM) return true;
    const toPlace = bearingDegrees(current, { lat: place.latitude, lon: place.longitude });
    return angleBetween(direction, toPlace) <= 90;
  });
}

/** A place with no name is called by its type, e.g. "Restroom", so it can still be saved. */
function placeName(name: string | undefined, kind: PlaceKind) {
  return name?.trim() || KIND_LABELS[kind];
}

function isPlaceKind(value: unknown): value is PlaceKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(KIND_LABELS, value);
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

type ServerPlace = {
  name?: unknown;
  type?: unknown;
  address?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  distanceKm?: unknown;
  exit?: unknown;
} | null;

/** Places from this app's server, in the order it sends them. */
/** Rounds to 3 decimals (about 100 m) as plain text like "37.588", which the server accepts. */
function roundCoordinate(value: number) {
  return value.toFixed(3);
}

async function fromServer(point: SearchPoint, miles: number): Promise<Place[]> {
  if (!API_URL) {
    throw new Error("EXPO_PUBLIC_API_URL is not set.");
  }
  const lat = roundCoordinate(point.lat);
  const lon = roundCoordinate(point.lon);
  const response = await fetchWithTimeout(`${API_URL}/api/nearby?lat=${lat}&lon=${lon}&miles=${miles}`);
  const json = await readJson(response);
  if (!Array.isArray(json)) {
    throw new Error("Unexpected server response.");
  }

  const places: Place[] = [];
  json.forEach((item: ServerPlace, index) => {
    const { name, type, address, latitude, longitude, distanceKm, exit } = item ?? {};
    if (!isPlaceKind(type) || typeof latitude !== "number" || typeof longitude !== "number") {
      return;
    }
    places.push({
      // The server sends no id, so make one that's unique within this list.
      id: `server-${index}-${latitude},${longitude}`,
      name: placeName(typeof name === "string" ? name : undefined, type),
      kind: type,
      address: typeof address === "string" && address ? address : undefined,
      latitude,
      longitude,
      distanceKm: typeof distanceKm === "number" ? distanceKm : null,
      exit: typeof exit === "string" && exit.trim() ? exit.trim() : null,
    });
  });
  return places;
}

type OverpassElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

async function fromOverpass(point: SearchPoint, miles: number): Promise<Place[]> {
  const lat = roundCoordinate(point.lat);
  const lon = roundCoordinate(point.lon);
  const radiusMeters = Math.round(miles * METERS_PER_MILE);
  const around = `(around:${radiusMeters},${lat},${lon})`;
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
      distanceKm: distanceKm(point, pLat, pLon),
      exit: null,
    });
  }
  return nearestFirst(places);
}

/** Nearest places to a point, within the saved search distance. Tries this app's server, then Overpass. */
export async function fetchNearbyPlaces(point: SearchPoint): Promise<Place[]> {
  const miles = await getDistanceMiles();
  try {
    return await fromServer(point, miles);
  } catch (serverError) {
    console.warn("Server nearby lookup failed, trying Overpass", serverError);
    return await fromOverpass(point, miles);
  }
}

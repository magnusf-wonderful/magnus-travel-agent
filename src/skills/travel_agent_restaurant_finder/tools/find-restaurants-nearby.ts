import { s, w } from "@wonderful/types/schema";

const DEFAULT_RADIUS_METERS = 1500;
const MIN_RADIUS_METERS = 100;
const MAX_RADIUS_METERS = 3000;
const DEFAULT_LIMIT = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 30;
const DEFAULT_TIMEOUT_SECONDS = 10;
const DEFAULT_OVERPASS_API_URLS = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];

const params = s.object({
  latitude: s.number().describe("Center latitude"),
  longitude: s.number().describe("Center longitude"),
  radiusMeters: s
    .number()
    .describe("Search radius in meters. Defaults to 1500.")
    .optional(),
  limit: s
    .number()
    .describe("Maximum restaurants to return. Defaults to 20.")
    .optional(),
});

type OverpassElement = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: {
    lat?: number;
    lon?: number;
  };
  tags?: Record<string, string>;
};

type Restaurant = {
  id: string;
  osmType: "node" | "way" | "relation";
  osmId: number;
  name: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  cuisine?: string;
  address?: string;
  city?: string;
  country?: string;
  phone?: string;
  website?: string;
  openingHours?: string;
  tags: Record<string, string>;
};

function clampInteger(value: number | undefined, fallback: number, min: number, max: number) {
  const normalized = Number.isFinite(value) ? Math.floor(value as number) : fallback;
  return Math.min(Math.max(normalized, min), max);
}

function validateCoordinate(label: string, value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) {
    return `${label} must be a number between ${min} and ${max}.`;
  }

  return undefined;
}

export function normalizeRestaurantSearchParams(input: {
  latitude: number;
  longitude: number;
  radiusMeters?: number;
  limit?: number;
}) {
  const coordinateError =
    validateCoordinate("Latitude", input.latitude, -90, 90) ??
    validateCoordinate("Longitude", input.longitude, -180, 180);

  if (coordinateError) {
    return { error: coordinateError };
  }

  return {
    latitude: input.latitude,
    longitude: input.longitude,
    radiusMeters: clampInteger(
      input.radiusMeters,
      DEFAULT_RADIUS_METERS,
      MIN_RADIUS_METERS,
      MAX_RADIUS_METERS,
    ),
    limit: clampInteger(input.limit, DEFAULT_LIMIT, MIN_LIMIT, MAX_LIMIT),
    timeoutSeconds: DEFAULT_TIMEOUT_SECONDS,
  };
}

export function buildOverpassRestaurantQuery(input: {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  timeoutSeconds?: number;
}) {
  const radius = Math.floor(input.radiusMeters);
  const timeout = Math.floor(input.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS);

  return [
    `[out:json][timeout:${timeout}];`,
    "(",
    `  node["amenity"="restaurant"](around:${radius},${input.latitude},${input.longitude});`,
    `  way["amenity"="restaurant"](around:${radius},${input.latitude},${input.longitude});`,
    `  relation["amenity"="restaurant"](around:${radius},${input.latitude},${input.longitude});`,
    ");",
    "out center tags;",
  ].join("\n");
}

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}

export function getDistanceMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
) {
  const earthRadiusMeters = 6371000;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(earthRadiusMeters * c);
}

function firstTag(tags: Record<string, string>, keys: string[]) {
  for (const key of keys) {
    const value = tags[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function buildAddress(tags: Record<string, string>) {
  const street = firstTag(tags, ["addr:street"]);
  const houseNumber = firstTag(tags, ["addr:housenumber"]);
  const postcode = firstTag(tags, ["addr:postcode"]);
  const city = firstTag(tags, ["addr:city", "addr:town", "addr:village"]);
  const country = firstTag(tags, ["addr:country"]);

  const streetLine = [street, houseNumber].filter(Boolean).join(" ");
  const cityLine = [postcode, city].filter(Boolean).join(" ");
  const address = [streetLine, cityLine, country].filter(Boolean).join(", ");

  return address || undefined;
}

function normalizeWebsite(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(value)) {
    return `https://${value}`;
  }

  return value;
}

function getElementCoordinate(element: OverpassElement) {
  const latitude = element.lat ?? element.center?.lat;
  const longitude = element.lon ?? element.center?.lon;

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude === undefined ||
    longitude === undefined
  ) {
    return undefined;
  }

  return { latitude, longitude };
}

function isKnownOsmType(value: string | undefined): value is "node" | "way" | "relation" {
  return value === "node" || value === "way" || value === "relation";
}

export function mapOverpassElementsToRestaurants(
  elements: OverpassElement[],
  center: { latitude: number; longitude: number },
  limit: number,
): Restaurant[] {
  const seen = new Set<string>();
  const restaurants: Restaurant[] = [];

  for (const element of elements) {
    if (!isKnownOsmType(element.type) || !Number.isFinite(element.id)) {
      continue;
    }

    const tags = element.tags ?? {};
    const name = firstTag(tags, ["name", "name:en"]);
    if (!name) {
      continue;
    }

    const coordinate = getElementCoordinate(element);
    if (!coordinate) {
      continue;
    }

    const id = `${element.type}:${element.id}`;
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);

    restaurants.push({
      id,
      osmType: element.type,
      osmId: element.id as number,
      name,
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      distanceMeters: getDistanceMeters(center, coordinate),
      cuisine: firstTag(tags, ["cuisine"]),
      address: buildAddress(tags),
      city: firstTag(tags, ["addr:city", "addr:town", "addr:village"]),
      country: firstTag(tags, ["addr:country"]),
      phone: firstTag(tags, ["contact:phone", "phone"]),
      website: normalizeWebsite(
        firstTag(tags, ["website", "contact:website", "url"]),
      ),
      openingHours: firstTag(tags, ["opening_hours"]),
      tags,
    });
  }

  return restaurants
    .sort((left, right) => left.distanceMeters - right.distanceMeters)
    .slice(0, limit);
}

function parseJsonText(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export function extractOverpassElements(response: any): OverpassElement[] | undefined {
  if (Array.isArray(response?.elements)) {
    return response.elements;
  }

  if (Array.isArray(response?.data?.elements)) {
    return response.data.elements;
  }

  if (typeof response?.text === "string") {
    const parsed = parseJsonText(response.text);
    if (Array.isArray(parsed?.elements)) {
      return parsed.elements;
    }
  }

  if (Array.isArray(response?.content)) {
    for (const item of response.content) {
      if (typeof item?.text === "string") {
        const parsed = parseJsonText(item.text);
        if (Array.isArray(parsed?.elements)) {
          return parsed.elements;
        }
      }
    }
  }

  return undefined;
}

function formatThrownError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function normalizeApiUrls(value: unknown) {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];

  return values
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function uniqueUrls(urls: string[]) {
  return Array.from(new Set(urls));
}

function getGlobal(ctx: any, name: string) {
  try {
    return ctx.globals.get(name);
  } catch {
    return undefined;
  }
}

function getOverpassApiUrls(ctx: any) {
  const configuredList = normalizeApiUrls(getGlobal(ctx, "OVERPASS_API_URLS"));
  if (configuredList.length > 0) {
    return uniqueUrls(configuredList);
  }

  const configured = normalizeApiUrls(getGlobal(ctx, "OVERPASS_API_URL"));
  if (configured.length > 0) {
    return uniqueUrls([...configured, ...DEFAULT_OVERPASS_API_URLS]);
  }

  return DEFAULT_OVERPASS_API_URLS;
}

function getOverpassErrorMessage(data: any, fallback: string) {
  const message = data?.remark ?? data?.error ?? data?.message;
  return typeof message === "string" && message.trim() ? message.trim() : fallback;
}

async function callOverpassUrl(apiUrl: string, query: string, timeoutSeconds: number) {
  const body = new URLSearchParams({ data: query }).toString();
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : undefined;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), (timeoutSeconds + 5) * 1000)
    : undefined;

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "wonderful-travel-agent/1.0",
      },
      body,
      signal: controller?.signal,
    });
    const text = await response.text();
    const parsed = parseJsonText(text);

    if (!response.ok) {
      return {
        error: getOverpassErrorMessage(
          parsed,
          `Overpass request failed with ${response.status} ${response.statusText}`,
        ),
        rawResponse: parsed ?? text.slice(0, 1000),
      };
    }

    const elements = extractOverpassElements(parsed ?? { text });
    if (!elements) {
      return {
        error: "Overpass returned an unexpected response.",
        rawResponse: parsed ?? text.slice(0, 1000),
      };
    }

    return { elements, source: "api" as const, apiUrl };
  } catch (error) {
    return {
      error: `Overpass request failed: ${formatThrownError(error)}`,
    };
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

export async function callOverpass(ctx: any, query: string, timeoutSeconds: number) {
  const apiUrls = getOverpassApiUrls(ctx);
  let firstEmptyResult:
    | { elements: OverpassElement[]; source: "api"; apiUrl: string }
    | undefined;
  const errors: string[] = [];

  for (const apiUrl of apiUrls) {
    const result = await callOverpassUrl(apiUrl, query, timeoutSeconds);

    if ("error" in result) {
      errors.push(`${apiUrl}: ${result.error}`);
      continue;
    }

    if (result.elements.length > 0) {
      return { ...result, attemptedApiUrls: apiUrls };
    }

    firstEmptyResult ??= result;
  }

  if (firstEmptyResult) {
    return { ...firstEmptyResult, attemptedApiUrls: apiUrls };
  }

  return {
    error: `Overpass request failed for all configured endpoints: ${errors.join("; ")}`,
    attemptedApiUrls: apiUrls,
  };
}

export default w.tool({
  name: "find-restaurants-nearby",
  description:
    "Find nearby restaurants from OpenStreetMap by querying Overpass",
  params,
  handler: async (ctx, params) => {
    const normalized = normalizeRestaurantSearchParams(params);
    if ("error" in normalized) {
      return normalized;
    }

    const query = buildOverpassRestaurantQuery(normalized);
    const overpass = await callOverpass(ctx, query, normalized.timeoutSeconds);

    if ("error" in overpass) {
      return overpass;
    }

    const center = {
      latitude: normalized.latitude,
      longitude: normalized.longitude,
    };

    const restaurants = mapOverpassElementsToRestaurants(
      overpass.elements,
      center,
      normalized.limit,
    );

    return {
      center,
      radiusMeters: normalized.radiusMeters,
      count: restaurants.length,
      restaurants,
      query,
      source: overpass.source,
      apiUrl: overpass.apiUrl,
      attemptedApiUrls: overpass.attemptedApiUrls,
      attribution:
        "Restaurant data from OpenStreetMap contributors via Overpass.",
    };
  },
});

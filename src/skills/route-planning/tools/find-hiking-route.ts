import { s, w } from "@wonderful/types/schema";

const params = s.object({
  start: s
    .object({
      latitude: s.number().describe("Start latitude, if known").optional(),
      longitude: s.number().describe("Start longitude, if known").optional(),
      name: s
        .string()
        .describe("Start place name, address, landmark, or trailhead to resolve with Nominatim")
        .optional(),
    })
    .describe("Starting location as either latitude/longitude or a place name"),
  finish: s
    .object({
      latitude: s.number().describe("Finish latitude, if known").optional(),
      longitude: s.number().describe("Finish longitude, if known").optional(),
      name: s
        .string()
        .describe("Finish place name, address, landmark, or trailhead to resolve with Nominatim")
        .optional(),
    })
    .describe("Finish location as either latitude/longitude or a place name"),
});

type Coordinate = {
  latitude: number;
  longitude: number;
};

type RouteEndpointInput = {
  latitude?: number;
  longitude?: number;
  name?: string;
};

type FindHikingRouteParams = {
  start: RouteEndpointInput;
  finish: RouteEndpointInput;
};

type ResolvedEndpoint = Coordinate & {
  source: "coordinates" | "nominatim";
  inputName?: string;
  displayName?: string;
  confirmationLabel?: string;
  osmType?: string;
  osmId?: number;
};

const OPEN_ROUTE_SERVICE_SECRET_NAMES = [
  "OPEN_ROUTE_SERVICE_KEY",
  "WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY",
];

function formatThrownError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function logDebug(message: string, details?: Record<string, unknown>) {
  if (details) {
    console.log(`[find-hiking-route] ${message}`, details);
    return;
  }

  console.log(`[find-hiking-route] ${message}`);
}

function describeSecretValue(value: unknown) {
  if (value === undefined) {
    return "undefined";
  }

  if (value === null) {
    return "null";
  }

  if (Array.isArray(value)) {
    return "array";
  }

  return typeof value;
}

function normalizeSecretValue(value: unknown) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const candidateKeys = [
      "value",
      "key",
      "apiKey",
      "token",
      "OPEN_ROUTE_SERVICE_KEY",
      "WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY",
    ];

    for (const key of candidateKeys) {
      const normalized = normalizeSecretValue(record[key]);
      if (normalized) {
        return normalized;
      }
    }
  }

  return undefined;
}

function getSecret(ctx: any, name: string) {
  if (typeof ctx?.secrets?.get !== "function") {
    logDebug("Secret service is unavailable on context", { secretName: name });
    return undefined;
  }

  try {
    const value = ctx.secrets.get(name);
    logDebug("Secret lookup completed", {
      secretName: name,
      valueType: describeSecretValue(value),
      hasUsableValue: Boolean(normalizeSecretValue(value)),
    });
    return value;
  } catch (error) {
    logDebug("Secret lookup threw", {
      secretName: name,
      error: formatThrownError(error),
    });
    return undefined;
  }
}

function getOpenRouteServiceKey(ctx: any) {
  logDebug("Looking up OpenRouteService API key", {
    attemptedSecretNames: OPEN_ROUTE_SERVICE_SECRET_NAMES,
  });

  for (const name of OPEN_ROUTE_SERVICE_SECRET_NAMES) {
    const apiKey = normalizeSecretValue(getSecret(ctx, name));
    if (apiKey) {
      logDebug("OpenRouteService API key found", { secretName: name });
      return apiKey;
    }
  }

  logDebug("OpenRouteService API key was not found", {
    attemptedSecretNames: OPEN_ROUTE_SERVICE_SECRET_NAMES,
  });
  return undefined;
}

function getErrorMessage(data: any, fallback: string) {
  return data?.error?.message ?? data?.message ?? data?.reason ?? fallback;
}

function getCity(address: Record<string, string> | undefined, fallbackName: string) {
  return (
    address?.city ??
    address?.town ??
    address?.village ??
    address?.municipality ??
    fallbackName
  );
}

async function readJsonResponse(response: Response) {
  const text = await response.text();

  if (!text) {
    return undefined;
  }

  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function hasCoordinate(endpoint: RouteEndpointInput) {
  return endpoint.latitude !== undefined || endpoint.longitude !== undefined;
}

function hasCompleteCoordinate(endpoint: RouteEndpointInput) {
  return endpoint.latitude !== undefined && endpoint.longitude !== undefined;
}

function validateCoordinate(label: string, coordinate: Coordinate) {
  if (
    !Number.isFinite(coordinate.latitude) ||
    coordinate.latitude < -90 ||
    coordinate.latitude > 90
  ) {
    return `${label} latitude must be a number between -90 and 90.`;
  }

  if (
    !Number.isFinite(coordinate.longitude) ||
    coordinate.longitude < -180 ||
    coordinate.longitude > 180
  ) {
    return `${label} longitude must be a number between -180 and 180.`;
  }

  return undefined;
}

function validateEndpointInput(label: string, endpoint: RouteEndpointInput) {
  const name = endpoint.name?.trim();

  if (hasCoordinate(endpoint) && !hasCompleteCoordinate(endpoint)) {
    return `${label} must include both latitude and longitude when using coordinates.`;
  }

  if (hasCompleteCoordinate(endpoint)) {
    return validateCoordinate(label, {
      latitude: endpoint.latitude as number,
      longitude: endpoint.longitude as number,
    });
  }

  if (!name) {
    return `${label} must include either a place name or both latitude and longitude.`;
  }

  return undefined;
}

function normalizeNominatimPlace(place: any, inputName: string): ResolvedEndpoint | undefined {
  const latitude = Number(place?.lat);
  const longitude = Number(place?.lon);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return undefined;
  }

  const address = place.address;
  const fallbackName = typeof place.name === "string" ? place.name : inputName;
  const city = getCity(address, fallbackName);
  const country = address?.country;
  const osmId = Number(place?.osm_id);

  return {
    latitude,
    longitude,
    source: "nominatim",
    inputName,
    displayName: place.display_name,
    confirmationLabel: country ? `${city}, ${country}` : city,
    osmType: place.osm_type,
    osmId: Number.isFinite(osmId) ? osmId : undefined,
  };
}

export async function resolveRouteEndpoint(
  label: string,
  endpoint: RouteEndpointInput,
): Promise<ResolvedEndpoint | { error: string }> {
  const inputError = validateEndpointInput(label, endpoint);
  if (inputError) {
    return { error: inputError };
  }

  if (hasCompleteCoordinate(endpoint)) {
    return {
      latitude: endpoint.latitude as number,
      longitude: endpoint.longitude as number,
      source: "coordinates",
      ...(endpoint.name?.trim() ? { inputName: endpoint.name.trim() } : {}),
    };
  }

  const name = endpoint.name?.trim() ?? "";
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", name);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "User-Agent": "wonderful-travel-agent/1.0",
    },
  });
  const data = await readJsonResponse(response);

  if (!response.ok) {
    return {
      error: `Nominatim request failed for ${label.toLowerCase()} "${name}" with ${response.status} ${response.statusText}`,
    };
  }

  if (!Array.isArray(data)) {
    return {
      error: `Nominatim returned an unexpected response for ${label.toLowerCase()} "${name}".`,
    };
  }

  if (data.length === 0) {
    return {
      error: `Could not find a location for ${label.toLowerCase()} "${name}".`,
    };
  }

  const resolved = normalizeNominatimPlace(data[0], name);
  if (!resolved) {
    return {
      error: `Nominatim returned invalid coordinates for ${label.toLowerCase()} "${name}".`,
    };
  }

  return resolved;
}

export async function runFindHikingRoute(ctx: any, params: FindHikingRouteParams) {
  const startInputError = validateEndpointInput("Start", params.start);
  const finishInputError = validateEndpointInput("Finish", params.finish);
  const endpointInputError = startInputError ?? finishInputError;
  if (endpointInputError) {
    return {
      error: endpointInputError,
    };
  }

  const apiKey = getOpenRouteServiceKey(ctx);
  if (!apiKey) {
    return {
      error:
        "Missing OpenRouteService API key. In deployed environments, create a Wonderful secret named OPEN_ROUTE_SERVICE_KEY. For local .env runs, use WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY as the env var prefix.",
    };
  }

  const start = await resolveRouteEndpoint("Start", params.start);
  if ("error" in start) {
    return start;
  }

  const finish = await resolveRouteEndpoint("Finish", params.finish);
  if ("error" in finish) {
    return finish;
  }

  const response = await fetch(
    "https://api.openrouteservice.org/v2/directions/foot-hiking/geojson",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        coordinates: [
          [start.longitude, start.latitude],
          [finish.longitude, finish.latitude],
        ],
        instructions: true,
        elevation: true,
      }),
    },
  );
  const data = await readJsonResponse(response);

  if (!response.ok) {
    return {
      error: getErrorMessage(
        data,
        `OpenRouteService route request failed with ${response.status} ${response.statusText}`,
      ),
      start,
      finish,
    };
  }

  const feature = data?.features?.[0];
  const properties = feature?.properties;
  const summary = properties?.summary;
  const segments = Array.isArray(properties?.segments)
    ? properties.segments
    : [];
  const geometry = feature?.geometry;
  const coordinates = Array.isArray(geometry?.coordinates)
    ? geometry.coordinates
    : [];

  if (!summary || !geometry || coordinates.length === 0) {
    return {
      error: "OpenRouteService returned an unexpected route response.",
      start,
      finish,
    };
  }

  const steps = segments.flatMap((segment: any) =>
    Array.isArray(segment.steps)
      ? segment.steps.map((step: any) => ({
          instruction: step.instruction,
          name: step.name,
          distanceMeters: step.distance,
          durationSeconds: step.duration,
          type: step.type,
          wayPoints: step.way_points,
        }))
      : [],
  );

  return {
    start,
    finish,
    route: {
      distanceMeters: summary.distance,
      distanceKilometers:
        typeof summary.distance === "number"
          ? Math.round((summary.distance / 1000) * 10) / 10
          : undefined,
      durationSeconds: summary.duration,
      durationMinutes:
        typeof summary.duration === "number"
          ? Math.round(summary.duration / 60)
          : undefined,
      ascentMeters: summary.ascent,
      descentMeters: summary.descent,
      bbox: data.bbox,
      coordinateCount: coordinates.length,
      geometry,
      steps,
    },
    attribution: data?.metadata?.attribution,
  };
}

export default w.tool({
  name: "find-hiking-route",
  description:
    "Find a possible hiking route between start and finish locations using Nominatim and OpenRouteService",
  params,
  handler: async (ctx, params) => {
    return runFindHikingRoute(ctx, params);
  },
});

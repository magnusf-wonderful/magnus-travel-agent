import { s, w } from "@wonderful/types/schema";

const params = s.object({
  start: s
    .object({
      latitude: s.number().describe("Start latitude"),
      longitude: s.number().describe("Start longitude"),
    })
    .describe("Starting coordinate as latitude and longitude"),
  finish: s
    .object({
      latitude: s.number().describe("Finish latitude"),
      longitude: s.number().describe("Finish longitude"),
    })
    .describe("Finish coordinate as latitude and longitude"),
});

type Coordinate = {
  latitude: number;
  longitude: number;
};

function getOpenRouteServiceKey(ctx: any) {
  let apiKey: unknown;

  try {
    apiKey = ctx.secrets.get("OPEN_ROUTE_SERVICE_KEY");
  } catch {
    return undefined;
  }

  if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
    return undefined;
  }

  return apiKey.trim();
}

function getErrorMessage(data: any, fallback: string) {
  return data?.error?.message ?? data?.message ?? data?.reason ?? fallback;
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

export default w.tool({
  name: "find-hiking-route",
  description:
    "Find a possible hiking route between start and finish coordinates using OpenRouteService",
  params,
  handler: async (ctx, params) => {
    const coordinateError =
      validateCoordinate("Start", params.start) ??
      validateCoordinate("Finish", params.finish);
    if (coordinateError) {
      return {
        error: coordinateError,
      };
    }

    const apiKey = getOpenRouteServiceKey(ctx);
    if (!apiKey) {
      return {
        error:
          "Missing OpenRouteService API key. Set WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY in the environment.",
      };
    }

    const start = params.start;
    const finish = params.finish;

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
  },
});

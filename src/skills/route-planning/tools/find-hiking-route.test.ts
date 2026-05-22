import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveRouteEndpoint, runFindHikingRoute } from "./find-hiking-route";

describe("find-hiking-route", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("resolves a named endpoint with Nominatim", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify([
          {
            name: "Marienplatz",
            display_name: "Marienplatz, München, Bayern, Deutschland",
            lat: "48.137154",
            lon: "11.576124",
            osm_type: "node",
            osm_id: 123,
            address: {
              city: "München",
              country: "Deutschland",
            },
          },
        ]),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await resolveRouteEndpoint("Start", {
      name: "Marienplatz Munich",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("https://nominatim.openstreetmap.org/search"),
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: "application/json",
        }),
      }),
    );
    expect(result).toMatchObject({
      latitude: 48.137154,
      longitude: 11.576124,
      source: "nominatim",
      inputName: "Marienplatz Munich",
      displayName: "Marienplatz, München, Bayern, Deutschland",
      confirmationLabel: "München, Deutschland",
      osmType: "node",
      osmId: 123,
    });
  });

  it("looks up named start and finish locations before routing", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              name: "Marienplatz",
              display_name: "Marienplatz, München, Bayern, Deutschland",
              lat: "48.137154",
              lon: "11.576124",
              address: { city: "München", country: "Deutschland" },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              name: "Englischer Garten",
              display_name: "Englischer Garten, München, Bayern, Deutschland",
              lat: "48.164232",
              lon: "11.605552",
              address: { city: "München", country: "Deutschland" },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            bbox: [11.576124, 48.137154, 11.605552, 48.164232],
            metadata: { attribution: "OpenRouteService" },
            features: [
              {
                properties: {
                  summary: {
                    distance: 4200,
                    duration: 3600,
                    ascent: 12,
                    descent: 8,
                  },
                  segments: [
                    {
                      steps: [
                        {
                          instruction: "Head north",
                          name: "Marienplatz",
                          distance: 200,
                          duration: 180,
                          type: 11,
                          way_points: [0, 1],
                        },
                      ],
                    },
                  ],
                },
                geometry: {
                  type: "LineString",
                  coordinates: [
                    [11.576124, 48.137154],
                    [11.605552, 48.164232],
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await runFindHikingRoute(
      {
        secrets: { get: vi.fn(() => "ors-test-key") },
      },
      {
        start: { name: "Marienplatz Munich" },
        finish: { name: "English Garden Munich" },
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const routeRequest = fetchMock.mock.calls[2][1];
    expect(JSON.parse(routeRequest.body)).toMatchObject({
      coordinates: [
        [11.576124, 48.137154],
        [11.605552, 48.164232],
      ],
      instructions: true,
      elevation: true,
    });
    expect(result).toMatchObject({
      start: {
        source: "nominatim",
        inputName: "Marienplatz Munich",
        latitude: 48.137154,
        longitude: 11.576124,
      },
      finish: {
        source: "nominatim",
        inputName: "English Garden Munich",
        latitude: 48.164232,
        longitude: 11.605552,
      },
      route: {
        distanceMeters: 4200,
        distanceKilometers: 4.2,
        durationMinutes: 60,
        steps: [
          expect.objectContaining({
            instruction: "Head north",
          }),
        ],
      },
    });
  });

  it("requires a name or complete coordinate pair for each endpoint", async () => {
    await expect(
      runFindHikingRoute(
        {
          secrets: { get: vi.fn(() => "ors-test-key") },
        },
        {
          start: { latitude: 48.137154 },
          finish: { name: "English Garden Munich" },
        },
      ),
    ).resolves.toEqual({
      error: "Start must include both latitude and longitude when using coordinates.",
    });
  });

  it("accepts the local env-style OpenRouteService secret name", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                summary: {
                  distance: 1000,
                  duration: 900,
                },
                segments: [],
              },
              geometry: {
                type: "LineString",
                coordinates: [
                  [11.576124, 48.137154],
                  [11.605552, 48.164232],
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runFindHikingRoute(
      {
        secrets: {
          get: vi.fn((name) => {
            if (name === "WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY") {
              return "prefixed-test-key";
            }
            throw new Error(`Missing secret ${name}`);
          }),
        },
      },
      {
        start: { latitude: 48.137154, longitude: 11.576124 },
        finish: { latitude: 48.164232, longitude: 11.605552 },
      },
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.openrouteservice.org/v2/directions/foot-hiking/geojson",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "prefixed-test-key",
        }),
      }),
    );
    expect(result).toMatchObject({
      route: {
        distanceMeters: 1000,
        durationMinutes: 15,
      },
    });
  });

  it("accepts object-shaped OpenRouteService secret values", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                summary: {
                  distance: 1000,
                  duration: 900,
                },
                segments: [],
              },
              geometry: {
                type: "LineString",
                coordinates: [
                  [11.576124, 48.137154],
                  [11.605552, 48.164232],
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runFindHikingRoute(
      {
        secrets: {
          get: vi.fn((name) => {
            if (name === "OPEN_ROUTE_SERVICE_KEY") {
              return { value: "object-test-key" };
            }
            throw new Error(`Missing secret ${name}`);
          }),
        },
      },
      {
        start: { latitude: 48.137154, longitude: 11.576124 },
        finish: { latitude: 48.164232, longitude: 11.605552 },
      },
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.openrouteservice.org/v2/directions/foot-hiking/geojson",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "object-test-key",
        }),
      }),
    );
    expect(result).toMatchObject({
      route: {
        distanceMeters: 1000,
        durationMinutes: 15,
      },
    });
  });

  it("logs secret lookup failures without assuming a local env file exists", async () => {
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(
      runFindHikingRoute(
        {},
        {
          start: { latitude: 48.137154, longitude: 11.576124 },
          finish: { latitude: 48.164232, longitude: 11.605552 },
        },
      ),
    ).resolves.toEqual({
      error:
        "Missing OpenRouteService API key. In deployed environments, create a Wonderful secret named OPEN_ROUTE_SERVICE_KEY. For local .env runs, use WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY as the env var prefix.",
    });

    expect(consoleLog).toHaveBeenCalledWith(
      "[find-hiking-route] Looking up OpenRouteService API key",
      {
        attemptedSecretNames: [
          "OPEN_ROUTE_SERVICE_KEY",
          "WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY",
        ],
      },
    );
    expect(consoleLog).toHaveBeenCalledWith(
      "[find-hiking-route] Secret service is unavailable on context",
      {
        secretName: "OPEN_ROUTE_SERVICE_KEY",
      },
    );
    expect(consoleLog).toHaveBeenCalledWith(
      "[find-hiking-route] OpenRouteService API key was not found",
      {
        attemptedSecretNames: [
          "OPEN_ROUTE_SERVICE_KEY",
          "WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY",
        ],
      },
    );
  });
});

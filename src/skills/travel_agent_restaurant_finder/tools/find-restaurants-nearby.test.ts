import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildOverpassRestaurantQuery,
  callOverpass,
  extractOverpassElements,
  mapOverpassElementsToRestaurants,
  normalizeRestaurantSearchParams,
} from "./find-restaurants-nearby";

describe("find-restaurants-nearby helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("builds an Overpass restaurant query for nodes, ways, and relations", () => {
    const query = buildOverpassRestaurantQuery({
      latitude: 52.52,
      longitude: 13.405,
      radiusMeters: 1000,
      timeoutSeconds: 10,
    });

    expect(query).toContain('[out:json][timeout:10]');
    expect(query).toContain('node["amenity"="restaurant"](around:1000,52.52,13.405)');
    expect(query).toContain('way["amenity"="restaurant"](around:1000,52.52,13.405)');
    expect(query).toContain('relation["amenity"="restaurant"](around:1000,52.52,13.405)');
    expect(query).toContain("out center tags");
  });

  it("validates coordinates and clamps radius and limit", () => {
    expect(
      normalizeRestaurantSearchParams({
        latitude: 91,
        longitude: 13.405,
      }),
    ).toEqual({ error: "Latitude must be a number between -90 and 90." });

    expect(
      normalizeRestaurantSearchParams({
        latitude: 52.52,
        longitude: 13.405,
        radiusMeters: 9000,
        limit: 100,
      }),
    ).toMatchObject({
      radiusMeters: 3000,
      limit: 30,
      timeoutSeconds: 10,
    });
  });

  it("maps Overpass elements to nearest-first restaurants", () => {
    const restaurants = mapOverpassElementsToRestaurants(
      [
        {
          type: "node",
          id: 1,
          lat: 52.53,
          lon: 13.405,
          tags: {
            name: "Far Place",
            cuisine: "italian",
            website: "far.example",
          },
        },
        {
          type: "way",
          id: 2,
          center: { lat: 52.5202, lon: 13.405 },
          tags: {
            name: "Near Place",
            "addr:street": "Main Street",
            "addr:housenumber": "7",
            "addr:city": "Berlin",
            "addr:country": "DE",
            "contact:phone": "+49 123",
            "opening_hours": "Mo-Fr 10:00-20:00",
          },
        },
        {
          type: "way",
          id: 2,
          center: { lat: 52.5202, lon: 13.405 },
          tags: { name: "Duplicate Near Place" },
        },
        {
          type: "node",
          id: 3,
          lat: 52.52,
          lon: 13.405,
          tags: {},
        },
      ],
      { latitude: 52.52, longitude: 13.405 },
      10,
    );

    expect(restaurants).toHaveLength(2);
    expect(restaurants[0]).toMatchObject({
      id: "way:2",
      name: "Near Place",
      city: "Berlin",
      country: "DE",
      phone: "+49 123",
      openingHours: "Mo-Fr 10:00-20:00",
    });
    expect(restaurants[0].address).toContain("Main Street 7");
    expect(restaurants[1]).toMatchObject({
      id: "node:1",
      website: "https://far.example",
    });
  });

  it("extracts elements from common Overpass response wrappers", () => {
    expect(extractOverpassElements({ elements: [{ id: 1 }] })).toEqual([
      { id: 1 },
    ]);
    expect(extractOverpassElements({ data: { elements: [{ id: 2 }] } })).toEqual([
      { id: 2 },
    ]);
    expect(
      extractOverpassElements({
        content: [{ text: JSON.stringify({ elements: [{ id: 3 }] }) }],
      }),
    ).toEqual([{ id: 3 }]);
  });

  it("uses the direct Overpass API", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ elements: [{ id: 4 }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callOverpass(
      {
        globals: { get: vi.fn(() => undefined) },
      },
      "[out:json];node(1);out;",
      10,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://overpass.openstreetmap.fr/api/interpreter",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("data="),
      }),
    );
    expect(result).toMatchObject({
      source: "api",
      apiUrl: "https://overpass.openstreetmap.fr/api/interpreter",
      elements: [{ id: 4 }],
    });
  });

  it("falls back when the first Overpass endpoint returns no elements", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ elements: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ elements: [{ id: 5 }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await callOverpass(
      {
        globals: {
          get: vi.fn((key) => {
            if (key === "OVERPASS_API_URL") {
              return "https://regional.example/api";
            }
            throw new Error(`Missing global ${key}`);
          }),
        },
      },
      "[out:json];node(1);out;",
      10,
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://regional.example/api",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://overpass.openstreetmap.fr/api/interpreter",
      expect.any(Object),
    );
    expect(result).toMatchObject({
      source: "api",
      apiUrl: "https://overpass.openstreetmap.fr/api/interpreter",
      elements: [{ id: 5 }],
      attemptedApiUrls: [
        "https://regional.example/api",
        "https://overpass.openstreetmap.fr/api/interpreter",
        "https://overpass-api.de/api/interpreter",
      ],
    });
  });
});

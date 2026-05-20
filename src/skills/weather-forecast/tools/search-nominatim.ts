import { s, w } from "@wonderful/types/schema";

const params = s.object({
  query: s.string().describe("Place name, city, landmark, or address to search for"),
  limit: s
    .number()
    .describe("Maximum number of matching places to return. Defaults to 1.")
    .optional(),
});

function getCity(address: Record<string, string> | undefined, fallbackName: string) {
  return (
    address?.city ??
    address?.town ??
    address?.village ??
    address?.municipality ??
    fallbackName
  );
}

export default w.tool({
  name: "search-nominatim",
  description: "Search OpenStreetMap Nominatim for a place and return its coordinates",
  params,
  handler: async (_ctx, params) => {
    const limit = Math.min(Math.max(Math.floor(params.limit ?? 1), 1), 5);
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", params.query);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("addressdetails", "1");

    const response = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "wonderful-travel-agent/1.0",
      },
    });

    if (!response.ok) {
      return {
        error: `Nominatim request failed with ${response.status} ${response.statusText}`,
      };
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
      return {
        error: "Nominatim returned an unexpected response.",
      };
    }

    if (data.length === 0) {
      return {
        error: `Could not find a location for "${params.query}".`,
      };
    }

    return {
      query: params.query,
      count: data.length,
      results: data.map((place: any) => {
        const address = place.address;
        const city = getCity(address, place.name);
        const country = address?.country;

        return {
          name: place.name,
          city,
          country,
          confirmationLabel: country ? `${city}, ${country}` : place.display_name,
          displayName: place.display_name,
          latitude: Number(place.lat),
          longitude: Number(place.lon),
          boundingBox: place.boundingbox,
          osmType: place.osm_type,
          osmId: place.osm_id,
          category: place.class,
          type: place.type,
          importance: place.importance,
        };
      }),
    };
  },
});

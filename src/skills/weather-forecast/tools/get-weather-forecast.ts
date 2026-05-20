import { s, w } from "@wonderful/types/schema";

const params = s.object({
  latitude: s.number().describe("Latitude of the location to forecast"),
  longitude: s.number().describe("Longitude of the location to forecast"),
});

const weatherCodeDescriptions: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snow fall",
  73: "Moderate snow fall",
  75: "Heavy snow fall",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

export default w.tool({
  name: "get-weather-forecast",
  description: "Get a 7-day daily weather forecast from Open-Meteo for latitude and longitude",
  params,
  handler: async (_ctx, params) => {
    if (
      !Number.isFinite(params.latitude) ||
      params.latitude < -90 ||
      params.latitude > 90
    ) {
      return {
        error: "Latitude must be a number between -90 and 90.",
      };
    }

    if (
      !Number.isFinite(params.longitude) ||
      params.longitude < -180 ||
      params.longitude > 180
    ) {
      return {
        error: "Longitude must be a number between -180 and 180.",
      };
    }

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(params.latitude));
    url.searchParams.set("longitude", String(params.longitude));
    url.searchParams.set(
      "daily",
      "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weathercode",
    );
    url.searchParams.set("timezone", "auto");

    const response = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
      },
    });
    const data = await response.json();

    if (!response.ok) {
      return {
        error:
          data?.reason ??
          `Open-Meteo request failed with ${response.status} ${response.statusText}`,
      };
    }

    const daily = data.daily;
    if (!daily || !Array.isArray(daily.time)) {
      return {
        error: "Open-Meteo returned an unexpected response.",
      };
    }

    return {
      latitude: data.latitude,
      longitude: data.longitude,
      timezone: data.timezone,
      timezoneAbbreviation: data.timezone_abbreviation,
      elevation: data.elevation,
      units: {
        temperatureMax: data.daily_units?.temperature_2m_max,
        temperatureMin: data.daily_units?.temperature_2m_min,
        precipitationProbability: data.daily_units?.precipitation_probability_max,
        weatherCode: data.daily_units?.weathercode,
      },
      forecast: daily.time.map((date: string, index: number) => {
        const weatherCode = daily.weathercode?.[index];

        return {
          date,
          temperatureMax: daily.temperature_2m_max?.[index],
          temperatureMin: daily.temperature_2m_min?.[index],
          precipitationProbabilityMax:
            daily.precipitation_probability_max?.[index],
          weatherCode,
          weather: weatherCodeDescriptions[weatherCode] ?? "Unknown",
        };
      }),
    };
  },
});

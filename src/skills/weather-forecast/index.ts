import { w } from "@wonderful/types/schema";
import getWeatherForecast from "./tools/get-weather-forecast";
import searchNominatim from "./tools/search-nominatim";

export const weatherForecast = w.skill({
  name: "weather_forecast",
  description: "Sequential city validation and rain forecast workflow for travel planning",
  prompt: "src/skills/weather-forecast/prompt.md",
  tools: [searchNominatim, getWeatherForecast],
});

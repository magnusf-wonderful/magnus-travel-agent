import { w, s } from "@wonderful/types/schema";
import search_nominatim from "../../src/skills/weather-forecast/tools/search-nominatim";
import get_weather_forecast from "../../src/skills/weather-forecast/tools/get-weather-forecast";

export default w.skill({
	name: "weather_forecast",
	description: "Sequential city validation and rain forecast workflow for travel planning",
	prompt: "agents/skills/weather_forecast_prompt.md",
	tools: [
		search_nominatim,
		get_weather_forecast,
	],
});

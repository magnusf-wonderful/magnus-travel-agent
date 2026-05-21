import { w } from "@wonderful/types/schema";
import route_planning from "./skills/route-planning";
import weather_forecast from "./skills/weather-forecast";

export default w.agent({
	name: "magnus_travel_agent",
	description: "Answers travel weather questions by validating a city and checking rain likelihood for a date",
	prompt: "agents/magnus_travel_agent_prompt.md",
	skills: [
		weather_forecast,
		route_planning,
	],
});

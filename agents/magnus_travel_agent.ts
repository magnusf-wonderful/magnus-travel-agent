import { w } from "@wonderful/types/schema";
import weather_forecast from "./skills/weather_forecast";
import route_planning from "./skills/route-planning";

export default w.agent({
	name: "magnus_travel_agent",
	prompt: "agents/magnus_travel_agent_prompt.md",
	skills: [
		weather_forecast,
		route_planning,
	],
});

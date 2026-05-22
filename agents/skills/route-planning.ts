import { w } from "@wonderful/types/schema";
import search_nominatim from "../../src/skills/weather-forecast/tools/search-nominatim";
import find_hiking_route from "../../src/skills/route-planning/tools/find-hiking-route";

export default w.skill({
	name: "route_planning",
	description: "Find a potential hiking route between two coordinate or named locations",
	prompt: "agents/skills/route-planning_prompt.md",
	tools: [
		search_nominatim,
		find_hiking_route,
	],
});

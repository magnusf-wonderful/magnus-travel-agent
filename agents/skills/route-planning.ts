import { w } from "@wonderful/types/schema";
import find_hiking_route from "../../src/skills/route-planning/tools/find-hiking-route";

export default w.skill({
	name: "route_planning",
	description: "Find a potential hiking route between two coordinate locations",
	prompt: "agents/skills/route-planning_prompt.md",
	tools: [
		find_hiking_route,
	],
});

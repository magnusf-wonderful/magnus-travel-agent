import { w } from "@wonderful/types/schema";
import search_nominatim from "../../src/skills/weather-forecast/tools/search-nominatim";
import find_restaurant_menu from "../../src/skills/travel_agent_restaurant_finder/tools/find-restaurant-menu";
import find_restaurants_nearby from "../../src/skills/travel_agent_restaurant_finder/tools/find-restaurants-nearby";

export default w.skill({
	name: "travel_agent_restaurant_finder",
	description: "Find nearby restaurants and verify menu evidence against hard user requirements",
	prompt: "agents/skills/travel_agent_restaurant_finder_prompt.md",
	tools: [
		search_nominatim,
		find_restaurants_nearby,
		find_restaurant_menu,
	],
});

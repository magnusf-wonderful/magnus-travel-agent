import { w } from "@wonderful/types/schema";
import searchNominatim from "../weather-forecast/tools/search-nominatim";
import findRestaurantMenu from "./tools/find-restaurant-menu";
import findRestaurantsNearby from "./tools/find-restaurants-nearby";

export const travelAgentRestaurantFinder = w.skill({
  name: "travel_agent_restaurant_finder",
  description:
    "Find nearby restaurants and verify menu evidence against hard user requirements",
  prompt: "src/skills/travel_agent_restaurant_finder/prompt.md",
  tools: [searchNominatim, findRestaurantsNearby, findRestaurantMenu],
});

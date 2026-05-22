import { w } from "@wonderful/types/schema";
import searchNominatim from "../weather-forecast/tools/search-nominatim";
import findHikingRoute from "./tools/find-hiking-route";

export const routePlanning = w.skill({
  name: "route_planning",
  description: "Find a potential hiking route between two coordinate or named locations",
  prompt: "src/skills/route-planning/prompt.md",
  tools: [searchNominatim, findHikingRoute],
});

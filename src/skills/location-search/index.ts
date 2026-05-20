import { w } from "@wonderful/types/schema";
import searchNominatim from "./tools/search-nominatim";

export const locationSearch = w.skill({
  name: "location-search",
  description: "Find travel destinations and places using OpenStreetMap Nominatim",
  prompt: "src/skills/location-search/prompt.md",
  tools: [searchNominatim],
});
